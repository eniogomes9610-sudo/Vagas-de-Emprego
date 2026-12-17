import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  contracts,
  payments,
  platformSettings,
  professionals,
  proposals,
  serviceRequests,
  users,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { calculateCommissionSplit, getPaymentAdapter } from '@/src/lib/payment-adapter.ts';
import { recordKeilaCommissionNotification } from '@/src/lib/gemini.ts';
import { recordFraudEvent, scanForOffPlatformBypass } from '@/src/lib/anti-fraud.ts';

const createProposalSchema = z.object({
  requestId: z.number().int().positive(),
  proposedPriceKz: z.number().int().min(1000).max(200000000),
  estimatedDays: z.number().int().min(1).max(365),
  scopeMessage: z.string().min(15).max(2000),
  validUntil: z.string().max(40).optional(),
  paymentProvider: z
    .enum([
      'multicaixa_express',
      'bank_reference',
      'card_gateway',
      'sepa_mbway_eur',
      'pix_brl',
      'wire_usd',
      'wise_paypal_intl',
    ])
    .optional(),
  currency: z.enum(['AOA', 'USD', 'EUR', 'BRL']).optional(),
});

const patchProposalSchema = z.object({
  proposalId: z.number().int().positive(),
  action: z.enum(['accept', 'reject', 'withdraw']),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    if (!ctx.professional) {
      return NextResponse.json({ proposals: [] });
    }

    const rows = await db
      .select({
        id: proposals.id,
        proposalCode: proposals.proposalCode,
        requestId: proposals.requestId,
        requestCode: serviceRequests.requestCode,
        requestTitle: serviceRequests.title,
        requestProvince: serviceRequests.province,
        requestMunicipality: serviceRequests.municipality,
        clientId: serviceRequests.clientId,
        clientName: users.fullName,
        proposedPriceKz: proposals.proposedPriceKz,
        estimatedDays: proposals.estimatedDays,
        scopeMessage: proposals.scopeMessage,
        validUntil: proposals.validUntil,
        leadFeePaidKz: proposals.leadFeePaidKz,
        status: proposals.status,
        createdAt: proposals.createdAt,
      })
      .from(proposals)
      .innerJoin(serviceRequests, eq(proposals.requestId, serviceRequests.id))
      .innerJoin(users, eq(serviceRequests.clientId, users.id))
      .where(eq(proposals.professionalId, ctx.professional.id))
      .orderBy(desc(proposals.createdAt));

    return NextResponse.json({ proposals: rows });
  } catch (error) {
    console.error('GET /api/proposals failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar propostas.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (!ctx.professional) {
    return NextResponse.json(
      { error: 'Crie primeiro o seu perfil profissional para enviar propostas.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = createProposalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Preencha corretamente o valor, prazo e descrição da proposta.' },
        { status: 400 },
      );
    }

    const reqRows = await db
      .select()
      .from(serviceRequests)
      .where(eq(serviceRequests.id, parsed.data.requestId))
      .limit(1);

    const requestRecord = reqRows[0];
    if (!requestRecord) {
      return NextResponse.json({ error: 'Pedido de serviço não encontrado.' }, { status: 404 });
    }
    if (requestRecord.clientId === ctx.user.id) {
      return NextResponse.json(
        { error: 'Não pode enviar proposta ao seu próprio pedido.' },
        { status: 400 },
      );
    }
    if (requestRecord.status === 'contracted' || requestRecord.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Este pedido já não se encontra aberto para propostas.' },
        { status: 400 },
      );
    }

    if (ctx.user.role !== 'admin') {
      const scan = scanForOffPlatformBypass(parsed.data.scopeMessage);
      if (scan.blocked) {
        const audit = await recordFraudEvent({
          userId: ctx.user.id,
          relatedUserId: requestRecord.clientId,
          channel: 'proposal',
          eventType: scan.eventType ?? 'contact_bypass_attempt',
          severity: scan.severity ?? 'medium',
          detectedPattern: scan.patternLabel ?? 'Tentativa de desvio em proposta',
          excerptRedacted: scan.redactedExcerpt ?? '[PROPOSTA BLOQUEADA]',
        });
        return NextResponse.json(
          {
            error: audit.autoBlocked
              ? 'Conta suspensa automaticamente após 3 tentativas de desvio fora da plataforma.'
              : `${scan.userMessage} (Alerta ${audit.eventCode} · Infração ${audit.strikes}/3)`,
            fraudBlocked: true,
          },
          { status: 403 },
        );
      }
    }

    const existing = await db
      .select()
      .from(proposals)
      .where(
        and(
          eq(proposals.requestId, requestRecord.id),
          eq(proposals.professionalId, ctx.professional.id),
        ),
      )
      .limit(1);

    if (existing[0]) {
      return NextResponse.json(
        { error: 'Já enviou uma proposta para este pedido.' },
        { status: 409 },
      );
    }

    let leadFeePaidKz = 0;
    if (ctx.professional.leadCredits > 0) {
      await db
        .update(professionals)
        .set({ leadCredits: ctx.professional.leadCredits - 1 })
        .where(eq(professionals.id, ctx.professional.id));
    } else {
      const adapter = getPaymentAdapter(parsed.data.paymentProvider ?? 'multicaixa_express');
      const charge = await adapter.charge({
        provider: parsed.data.paymentProvider ?? 'multicaixa_express',
        currency: parsed.data.currency ?? 'AOA',
        grossAmountKz: requestRecord.leadFeeKz,
        commissionRateBps: 10000,
        description: `Taxa de oportunidade qualificada ${requestRecord.requestCode}`,
        payerEmail: ctx.user.email,
      });
      leadFeePaidKz = requestRecord.leadFeeKz;

      const insertedPay = await db
        .insert(payments)
        .values({
          transactionRef: charge.transactionRef,
          contractId: null,
          payerUserId: ctx.user.id,
          payeeProfessionalId: ctx.professional.id,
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

      await recordKeilaCommissionNotification({
        recipientUserId: ctx.user.id,
        paymentId: insertedPay[0]?.id ?? null,
        transactionRef: charge.transactionRef,
        paymentType: 'qualified_lead_fee',
        currency: charge.currency,
        grossAmountKz: charge.grossAmountKz,
        commissionRateBps: 10000,
        commissionAmountKz: charge.grossAmountKz,
        professionalNetKz: 0,
        subjectLabel: `Taxa de oportunidade qualificada (${requestRecord.requestCode})`,
      });
    }

    const code = `PROP-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Date.now().toString().slice(-2)}`;

    const inserted = await db
      .insert(proposals)
      .values({
        proposalCode: code,
        requestId: requestRecord.id,
        professionalId: ctx.professional.id,
        proposedPriceKz: parsed.data.proposedPriceKz,
        estimatedDays: parsed.data.estimatedDays,
        scopeMessage: parsed.data.scopeMessage,
        validUntil: parsed.data.validUntil ?? null,
        leadFeePaidKz,
        status: 'submitted',
      })
      .returning();

    if (requestRecord.status === 'open') {
      await db
        .update(serviceRequests)
        .set({ status: 'proposals_received' })
        .where(eq(serviceRequests.id, requestRecord.id));
    }

    return NextResponse.json({ proposal: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/proposals failed:', error);
    return NextResponse.json({ error: 'Erro ao submeter proposta.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchProposalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Ação sobre proposta inválida.' }, { status: 400 });
    }

    const propRows = await db
      .select()
      .from(proposals)
      .where(eq(proposals.id, parsed.data.proposalId))
      .limit(1);

    const proposalRecord = propRows[0];
    if (!proposalRecord) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 });
    }

    const reqRows = await db
      .select()
      .from(serviceRequests)
      .where(eq(serviceRequests.id, proposalRecord.requestId))
      .limit(1);
    const requestRecord = reqRows[0];
    if (!requestRecord) {
      return NextResponse.json({ error: 'Pedido associado não encontrado.' }, { status: 404 });
    }

    if (parsed.data.action === 'withdraw') {
      if (!ctx.professional || proposalRecord.professionalId !== ctx.professional.id) {
        return NextResponse.json({ error: 'Sem permissão para retirar esta proposta.' }, { status: 403 });
      }
      const updated = await db
        .update(proposals)
        .set({ status: 'withdrawn' })
        .where(eq(proposals.id, proposalRecord.id))
        .returning();
      return NextResponse.json({ proposal: updated[0] });
    }

    // Only the request's client can accept or reject
    if (requestRecord.clientId !== ctx.user.id) {
      return NextResponse.json(
        { error: 'Apenas o cliente autor do pedido pode aceitar ou recusar propostas.' },
        { status: 403 },
      );
    }

    if (parsed.data.action === 'reject') {
      const updated = await db
        .update(proposals)
        .set({ status: 'rejected' })
        .where(eq(proposals.id, proposalRecord.id))
        .returning();
      return NextResponse.json({ proposal: updated[0] });
    }

    // ACCEPT PROPOSAL -> Atomically creates a distinct CONTRACT!
    if (proposalRecord.status !== 'submitted') {
      return NextResponse.json(
        { error: 'Apenas propostas submetidas podem ser aceites.' },
        { status: 400 },
      );
    }

    const proRows = await db
      .select()
      .from(professionals)
      .where(eq(professionals.id, proposalRecord.professionalId))
      .limit(1);
    const proRecord = proRows[0];
    if (!proRecord) {
      return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    }

    // Ensure commission rate always reflects the active tier rate in platform_settings
    const settingKey =
      proRecord.planTier === 'enterprise'
        ? 'enterprise_commission_bps'
        : proRecord.planTier === 'pro'
          ? 'pro_commission_bps'
          : 'default_commission_bps';

    const settingRow = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, settingKey))
      .limit(1);

    const activeBps = settingRow[0]
      ? Number(settingRow[0].value)
      : proRecord.commissionRateBps;

    const split = calculateCommissionSplit(
      proposalRecord.proposedPriceKz,
      Number.isFinite(activeBps) && activeBps > 0 ? activeBps : proRecord.commissionRateBps,
    );

    const contractCode = `CTR-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Date.now().toString().slice(-2)}`;

    const result = await db.transaction(async (tx) => {
      await tx
        .update(proposals)
        .set({ status: 'accepted' })
        .where(eq(proposals.id, proposalRecord.id));

      await tx
        .update(proposals)
        .set({ status: 'rejected' })
        .where(
          and(
            eq(proposals.requestId, requestRecord.id),
            ne(proposals.id, proposalRecord.id),
          ),
        );

      await tx
        .update(serviceRequests)
        .set({ status: 'contracted' })
        .where(eq(serviceRequests.id, requestRecord.id));

      const createdContract = await tx
        .insert(contracts)
        .values({
          contractCode,
          requestId: requestRecord.id,
          proposalId: proposalRecord.id,
          clientId: requestRecord.clientId,
          professionalId: proposalRecord.professionalId,
          agreedPriceKz: split.grossAmountKz,
          commissionRateBps: split.commissionRateBps,
          platformCommissionKz: split.commissionAmountKz,
          professionalNetKz: split.netAmountKz,
          status: 'pending_payment',
        })
        .returning();

      return createdContract[0];
    });

    return NextResponse.json({ contract: result }, { status: 201 });
  } catch (error) {
    console.error('PATCH /api/proposals failed:', error);
    return NextResponse.json({ error: 'Erro ao processar decisão sobre a proposta.' }, { status: 500 });
  }
}
