import { NextRequest, NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { payments, professionals, sponsoredAds } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { PROFESSIONAL_PLANS } from '@/src/lib/locations.ts';
import { getPaymentAdapter } from '@/src/lib/payment-adapter.ts';
import { isProviderSupportedForCurrency } from '@/src/lib/currencies.ts';
import { recordKeilaCommissionNotification } from '@/src/lib/gemini.ts';

const providerEnum = z.enum([
  'multicaixa_express',
  'bank_reference',
  'card_gateway',
  'sepa_mbway_eur',
  'pix_brl',
  'wire_usd',
  'wise_paypal_intl',
]);

const currencyEnum = z.enum(['AOA', 'USD', 'EUR', 'BRL']);

const monetizationSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('upgrade_plan'),
    planTier: z.enum(['free', 'pro', 'enterprise']),
    provider: providerEnum.default('multicaixa_express'),
    currency: currencyEnum.default('AOA'),
  }),
  z.object({
    type: z.literal('profile_boost'),
    days: z.number().int().min(7).max(90).default(14),
    provider: providerEnum.default('multicaixa_express'),
    currency: currencyEnum.default('AOA'),
  }),
  z.object({
    type: z.literal('buy_leads'),
    packSize: z.enum(['5', '15', '40']),
    provider: providerEnum.default('multicaixa_express'),
    currency: currencyEnum.default('AOA'),
  }),
  z.object({
    type: z.literal('create_ad'),
    title: z.string().min(6).max(120),
    tagline: z.string().min(10).max(200),
    province: z.string().min(2).max(60),
    dailyBudgetKz: z.number().int().min(3000).max(100000),
    provider: providerEnum.default('multicaixa_express'),
    currency: currencyEnum.default('AOA'),
  }),
]);

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx || !ctx.professional) {
    return NextResponse.json(
      { error: errorMessage ?? 'Apenas profissionais podem gerir planos e destaques.' },
      { status: errorStatus ?? 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = monetizationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Parâmetros de monetização inválidos.' }, { status: 400 });
    }

    const data = parsed.data;
    if (!isProviderSupportedForCurrency(data.provider, data.currency)) {
      return NextResponse.json(
        { error: 'O método de pagamento selecionado não suporta esta moeda.' },
        { status: 400 },
      );
    }
    const adapter = getPaymentAdapter(data.provider);

    if (data.type === 'upgrade_plan') {
      const plan = PROFESSIONAL_PLANS.find((p) => p.id === data.planTier)!;
      let transactionRef: string | null = null;

      if (plan.monthlyPriceKz > 0) {
        const charge = await adapter.charge({
          provider: data.provider,
          currency: data.currency,
          grossAmountKz: plan.monthlyPriceKz,
          commissionRateBps: 10000,
          description: `Subscrição Plano ${plan.name}`,
          payerEmail: ctx.user.email,
        });
        transactionRef = charge.transactionRef;

        const insertedPay = await db
          .insert(payments)
          .values({
            transactionRef: charge.transactionRef,
            contractId: null,
            payerUserId: ctx.user.id,
            payeeProfessionalId: ctx.professional.id,
            paymentType: 'plan_subscription',
            provider: charge.provider,
            currency: charge.currency,
            originalAmount: charge.originalAmount,
            exchangeRateToKz: charge.exchangeRateToKz,
            grossAmountKz: charge.grossAmountKz,
            commissionAmountKz: charge.grossAmountKz,
            netAmountKz: 0,
            status: charge.status,
            providerPayload: charge.providerPayload,
          })
          .returning({ id: payments.id });

        await recordKeilaCommissionNotification({
          recipientUserId: ctx.user.id,
          paymentId: insertedPay[0]?.id ?? null,
          transactionRef: charge.transactionRef,
          paymentType: 'plan_subscription',
          currency: charge.currency,
          grossAmountKz: charge.grossAmountKz,
          commissionRateBps: 10000,
          commissionAmountKz: charge.grossAmountKz,
          professionalNetKz: 0,
          subjectLabel: `Subscrição do Plano ${plan.name} (${ctx.professional.businessName})`,
        });
      }

      const updated = await db
        .update(professionals)
        .set({
          planTier: plan.id,
          commissionRateBps: plan.commissionRateBps,
          isFeatured: plan.featuredBoostIncluded ? true : ctx.professional.isFeatured,
          leadCredits: sql`${professionals.leadCredits} + ${plan.includedLeadCredits}`,
        })
        .where(eq(professionals.id, ctx.professional.id))
        .returning();

      return NextResponse.json({ professional: updated[0], transactionRef });
    }

    if (data.type === 'profile_boost') {
      const priceKz = Math.round((data.days / 14) * 12000);
      const charge = await adapter.charge({
        provider: data.provider,
        currency: data.currency,
        grossAmountKz: priceKz,
        commissionRateBps: 10000,
        description: `Destaque de perfil por ${data.days} dias`,
        payerEmail: ctx.user.email,
      });

      const featuredUntil = new Date(Date.now() + data.days * 86400 * 1000);

      const { updated, paymentId } = await db.transaction(async (tx) => {
        const insertedPay = await tx
          .insert(payments)
          .values({
            transactionRef: charge.transactionRef,
            contractId: null,
            payerUserId: ctx.user.id,
            payeeProfessionalId: ctx.professional!.id,
            paymentType: 'profile_boost',
            provider: charge.provider,
            currency: charge.currency,
            originalAmount: charge.originalAmount,
            exchangeRateToKz: charge.exchangeRateToKz,
            grossAmountKz: charge.grossAmountKz,
            commissionAmountKz: charge.grossAmountKz,
            netAmountKz: 0,
            status: charge.status,
            providerPayload: charge.providerPayload,
          })
          .returning({ id: payments.id });

        const rows = await tx
          .update(professionals)
          .set({ isFeatured: true, featuredUntil })
          .where(eq(professionals.id, ctx.professional!.id))
          .returning();

        return { updated: rows[0], paymentId: insertedPay[0]?.id ?? null };
      });

      await recordKeilaCommissionNotification({
        recipientUserId: ctx.user.id,
        paymentId,
        transactionRef: charge.transactionRef,
        paymentType: 'profile_boost',
        currency: charge.currency,
        grossAmountKz: charge.grossAmountKz,
        commissionRateBps: 10000,
        commissionAmountKz: charge.grossAmountKz,
        professionalNetKz: 0,
        subjectLabel: `Destaque de perfil por ${data.days} dias (${ctx.professional.businessName})`,
      });

      return NextResponse.json({ professional: updated, transactionRef: charge.transactionRef });
    }

    if (data.type === 'buy_leads') {
      const packMap: Record<'5' | '15' | '40', { credits: number; priceKz: number }> = {
        '5': { credits: 5, priceKz: 6500 },
        '15': { credits: 15, priceKz: 16500 },
        '40': { credits: 40, priceKz: 38000 },
      };
      const pack = packMap[data.packSize];

      const charge = await adapter.charge({
        provider: data.provider,
        currency: data.currency,
        grossAmountKz: pack.priceKz,
        commissionRateBps: 10000,
        description: `Pacote de ${pack.credits} oportunidades qualificadas`,
        payerEmail: ctx.user.email,
      });

      const { updated, paymentId } = await db.transaction(async (tx) => {
        const insertedPay = await tx
          .insert(payments)
          .values({
            transactionRef: charge.transactionRef,
            contractId: null,
            payerUserId: ctx.user.id,
            payeeProfessionalId: ctx.professional!.id,
            paymentType: 'qualified_lead_fee',
            provider: charge.provider,
            currency: charge.currency,
            originalAmount: charge.originalAmount,
            exchangeRateToKz: charge.exchangeRateToKz,
            grossAmountKz: charge.grossAmountKz,
            commissionAmountKz: charge.grossAmountKz,
            netAmountKz: 0,
            status: charge.status,
            providerPayload: charge.providerPayload,
          })
          .returning({ id: payments.id });

        const rows = await tx
          .update(professionals)
          .set({ leadCredits: sql`${professionals.leadCredits} + ${pack.credits}` })
          .where(eq(professionals.id, ctx.professional!.id))
          .returning();

        return { updated: rows[0], paymentId: insertedPay[0]?.id ?? null };
      });

      await recordKeilaCommissionNotification({
        recipientUserId: ctx.user.id,
        paymentId,
        transactionRef: charge.transactionRef,
        paymentType: 'qualified_lead_fee',
        currency: charge.currency,
        grossAmountKz: charge.grossAmountKz,
        commissionRateBps: 10000,
        commissionAmountKz: charge.grossAmountKz,
        professionalNetKz: 0,
        subjectLabel: `Pacote de ${pack.credits} oportunidades qualificadas`,
      });

      return NextResponse.json({ professional: updated, transactionRef: charge.transactionRef });
    }

    // Sponsored ad
    const charge = await adapter.charge({
      provider: data.provider,
      currency: data.currency,
      grossAmountKz: data.dailyBudgetKz * 7,
      commissionRateBps: 10000,
      description: `Campanha publicitária (7 dias): ${data.title}`,
      payerEmail: ctx.user.email,
    });

    const { createdAd, paymentId } = await db.transaction(async (tx) => {
      const insertedPay = await tx
        .insert(payments)
        .values({
          transactionRef: charge.transactionRef,
          contractId: null,
          payerUserId: ctx.user.id,
          payeeProfessionalId: ctx.professional!.id,
          paymentType: 'sponsored_ad',
          provider: charge.provider,
          currency: charge.currency,
          originalAmount: charge.originalAmount,
          exchangeRateToKz: charge.exchangeRateToKz,
          grossAmountKz: charge.grossAmountKz,
          commissionAmountKz: charge.grossAmountKz,
          netAmountKz: 0,
          status: charge.status,
          providerPayload: charge.providerPayload,
        })
        .returning({ id: payments.id });

      const rows = await tx
        .insert(sponsoredAds)
        .values({
          professionalId: ctx.professional!.id,
          title: data.title,
          tagline: data.tagline,
          province: data.province,
          dailyBudgetKz: data.dailyBudgetKz,
          isActive: true,
        })
        .returning();

      return { createdAd: rows[0], paymentId: insertedPay[0]?.id ?? null };
    });

    await recordKeilaCommissionNotification({
      recipientUserId: ctx.user.id,
      paymentId,
      transactionRef: charge.transactionRef,
      paymentType: 'sponsored_ad',
      currency: charge.currency,
      grossAmountKz: charge.grossAmountKz,
      commissionRateBps: 10000,
      commissionAmountKz: charge.grossAmountKz,
      professionalNetKz: 0,
      subjectLabel: `Campanha publicitária: ${data.title}`,
    });

    return NextResponse.json({ ad: createdAd, transactionRef: charge.transactionRef }, { status: 201 });
  } catch (error) {
    console.error('POST /api/monetization failed:', error);
    return NextResponse.json({ error: 'Erro ao processar subscrição ou destaque.' }, { status: 500 });
  }
}
