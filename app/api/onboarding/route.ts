import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { payments, platformSettings, professionals, users } from '@/src/db/schema.ts';
import { hasActivePlatformAccess, requireAuthenticatedUser } from '@/src/lib/auth-server.ts';
import { isProviderSupportedForCurrency } from '@/src/lib/currencies.ts';
import { ACCESS_PLANS, PROVINCES, PROFESSIONAL_PLANS } from '@/src/lib/locations.ts';
import { getPaymentAdapter } from '@/src/lib/payment-adapter.ts';
import { recordKeilaCommissionNotification } from '@/src/lib/gemini.ts';

const onboardingSchema = z.object({
  accountType: z.enum(['client', 'professional', 'candidate']),
  fullName: z.string().trim().min(3).max(100),
  phone: z.string().trim().min(7).max(30),
  province: z.string().trim().min(2).max(60),
  municipality: z.string().trim().min(2).max(60),
  planId: z.enum(['access_candidate', 'access_client', 'access_pro', 'access_enterprise']),
  currency: z.enum(['AOA', 'USD', 'EUR', 'BRL']).default('AOA'),
  provider: z
    .enum([
      'multicaixa_express',
      'bank_reference',
      'card_gateway',
      'sepa_mbway_eur',
      'pix_brl',
      'wire_usd',
      'wise_paypal_intl',
    ])
    .default('multicaixa_express'),
  payerReference: z.string().trim().max(80).optional(),
});

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            'Preencha todos os dados obrigatórios do cadastro (nome completo, telefone, localização e plano de acesso).',
        },
        { status: 400 },
      );
    }

    const data = parsed.data;

    if (!PROVINCES.includes(data.province)) {
      return NextResponse.json(
        { error: 'Selecione uma província de Angola ou região da Diáspora válida.' },
        { status: 400 },
      );
    }

    if (!isProviderSupportedForCurrency(data.provider, data.currency)) {
      return NextResponse.json(
        { error: 'O método de pagamento selecionado não é compatível com a moeda escolhida.' },
        { status: 400 },
      );
    }

    // Server-authoritative plan lookup — never trust any client-supplied price or duration
    const plan = ACCESS_PLANS.find((p) => p.id === data.planId);
    if (!plan) {
      return NextResponse.json({ error: 'Plano de acesso inválido.' }, { status: 400 });
    }

    // Strict binding between Candidato a Vagas role and Plano Acesso Candidato
    if (
      (data.accountType === 'candidate' && data.planId !== 'access_candidate') ||
      (data.planId === 'access_candidate' && data.accountType !== 'candidate')
    ) {
      return NextResponse.json(
        {
          error:
            'O perfil Candidato a Vagas deve ser ativado exclusivamente com o Plano Acesso Candidato.',
        },
        { status: 400 },
      );
    }

    const adapter = getPaymentAdapter(data.provider);
    const charge = await adapter.charge({
      provider: data.provider,
      currency: data.currency,
      grossAmountKz: plan.priceKz,
      commissionRateBps: 10000,
      description: `Cadastro e ativação: ${plan.name} (${plan.durationDays} dias)`,
      payerEmail: ctx.user.email,
      phoneNumber: data.payerReference || data.phone,
    });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
    // Preserve 'admin' role if already admin; never allow non-admin to escalate to admin
    const resolvedRole = ctx.user.role === 'admin' ? 'admin' : data.accountType;

    const { updatedUser, paymentId } = await db.transaction(async (tx) => {
      const insertedPay = await tx
        .insert(payments)
        .values({
          transactionRef: charge.transactionRef,
          contractId: null,
          payerUserId: ctx.user.id,
          payeeProfessionalId: ctx.professional?.id ?? null,
          paymentType: 'access_plan',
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

      const updatedUsers = await tx
        .update(users)
        .set({
          fullName: data.fullName,
          phone: data.phone,
          province: data.province,
          municipality: data.municipality,
          role: resolvedRole,
          registrationCompleted: true,
          accessPlanTier: plan.id,
          accessPlanStatus: 'active',
          accessPlanPaidAt: now,
          accessPlanExpiresAt: expiresAt,
        })
        .where(eq(users.id, ctx.user.id))
        .returning();

      // If the user already has a professional profile and purchased a Pro/Enterprise access plan, sync tier benefits
      if (ctx.professional && plan.professionalPlanTier !== 'free') {
        const proPlanMeta = PROFESSIONAL_PLANS.find((p) => p.id === plan.professionalPlanTier);
        if (proPlanMeta) {
          const settingsRows = await tx.select().from(platformSettings);
          const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));
          const activeBps =
            plan.professionalPlanTier === 'enterprise'
              ? Number(settingsMap.get('enterprise_commission_bps') ?? proPlanMeta.commissionRateBps)
              : Number(settingsMap.get('pro_commission_bps') ?? proPlanMeta.commissionRateBps);

          await tx
            .update(professionals)
            .set({
              planTier: plan.professionalPlanTier,
              commissionRateBps: activeBps,
              isFeatured: proPlanMeta.featuredBoostIncluded ? true : ctx.professional.isFeatured,
            })
            .where(eq(professionals.id, ctx.professional.id));
        }
      }

      return {
        updatedUser: updatedUsers[0],
        paymentId: insertedPay[0]?.id ?? null,
      };
    });

    await recordKeilaCommissionNotification({
      recipientUserId: ctx.user.id,
      paymentId,
      transactionRef: charge.transactionRef,
      paymentType: 'access_plan',
      currency: charge.currency,
      grossAmountKz: charge.grossAmountKz,
      commissionRateBps: 10000,
      commissionAmountKz: charge.grossAmountKz,
      professionalNetKz: 0,
      subjectLabel: `Cadastro e ${plan.name} (${data.fullName})`,
    });

    return NextResponse.json(
      {
        user: {
          ...updatedUser,
          hasActiveAccess: hasActivePlatformAccess(updatedUser),
        },
        plan: {
          id: plan.id,
          name: plan.name,
          durationDays: plan.durationDays,
          priceKz: plan.priceKz,
        },
        payment: {
          transactionRef: charge.transactionRef,
          currency: charge.currency,
          originalAmount: charge.originalAmount,
          provider: charge.provider,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('POST /api/onboarding failed:', error);
    return NextResponse.json(
      { error: 'Não foi possível concluir o cadastro e o pagamento do plano de acesso.' },
      { status: 500 },
    );
  }
}
