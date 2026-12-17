import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  contracts,
  disputes,
  payments,
  professionals,
  proposals,
  reviews,
  serviceRequests,
  users,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { getPaymentAdapter } from '@/src/lib/payment-adapter.ts';
import { isProviderSupportedForCurrency } from '@/src/lib/currencies.ts';
import { recordKeilaCommissionNotification } from '@/src/lib/gemini.ts';
import {
  computeContractReceiptHash,
  generateCompletionPin,
  recordFraudEvent,
} from '@/src/lib/anti-fraud.ts';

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

const patchContractSchema = z.object({
  contractId: z.number().int().positive(),
  action: z.enum(['pay_escrow', 'start_work', 'deliver_work', 'approve_completion']),
  provider: providerEnum.optional(),
  currency: currencyEnum.optional(),
  phoneNumber: z.string().max(60).optional(),
  completionPin: z.string().max(12).optional(),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const filterCond = ctx.professional
      ? or(
          eq(contracts.clientId, ctx.user.id),
          eq(contracts.professionalId, ctx.professional.id),
        )
      : eq(contracts.clientId, ctx.user.id);

    const rows = await db
      .select({
        id: contracts.id,
        contractCode: contracts.contractCode,
        requestId: contracts.requestId,
        requestCode: serviceRequests.requestCode,
        requestTitle: serviceRequests.title,
        province: serviceRequests.province,
        municipality: serviceRequests.municipality,
        proposalId: contracts.proposalId,
        proposalCode: proposals.proposalCode,
        estimatedDays: proposals.estimatedDays,
        scopeMessage: proposals.scopeMessage,
        clientId: contracts.clientId,
        clientName: users.fullName,
        professionalId: contracts.professionalId,
        professionalName: professionals.businessName,
        professionalUserId: professionals.userId,
        agreedPriceKz: contracts.agreedPriceKz,
        commissionRateBps: contracts.commissionRateBps,
        platformCommissionKz: contracts.platformCommissionKz,
        professionalNetKz: contracts.professionalNetKz,
        status: contracts.status,
        payoutStatus: contracts.payoutStatus,
        completionPin: contracts.completionPin,
        receiptHash: contracts.receiptHash,
        escrowLockedAt: contracts.escrowLockedAt,
        startedAt: contracts.startedAt,
        deliveredAt: contracts.deliveredAt,
        completedAt: contracts.completedAt,
        createdAt: contracts.createdAt,
      })
      .from(contracts)
      .innerJoin(serviceRequests, eq(contracts.requestId, serviceRequests.id))
      .innerJoin(proposals, eq(contracts.proposalId, proposals.id))
      .innerJoin(users, eq(contracts.clientId, users.id))
      .innerJoin(professionals, eq(contracts.professionalId, professionals.id))
      .where(filterCond)
      .orderBy(desc(contracts.createdAt));

    const ids = rows.map((r) => r.id);

    const contractPayments = ids.length
      ? await db
          .select()
          .from(payments)
          .where(inArray(payments.contractId, ids))
          .orderBy(desc(payments.createdAt))
      : [];

    const contractReviews = ids.length
      ? await db.select().from(reviews).where(inArray(reviews.contractId, ids))
      : [];

    const contractDisputes = ids.length
      ? await db
          .select()
          .from(disputes)
          .where(inArray(disputes.contractId, ids))
          .orderBy(desc(disputes.createdAt))
      : [];

    const enriched = rows.map((c) => ({
      ...c,
      completionPin: c.clientId === ctx.user.id ? c.completionPin : null,
      viewerRole:
        c.clientId === ctx.user.id
          ? 'client'
          : ctx.professional && c.professionalId === ctx.professional.id
            ? 'professional'
            : 'other',
      payments: contractPayments.filter((p) => p.contractId === c.id),
      review: contractReviews.find((r) => r.contractId === c.id) ?? null,
      disputes: contractDisputes.filter((d) => d.contractId === c.id),
    }));

    // Earnings summary if professional
    let earnings = null;
    if (ctx.professional) {
      const proContracts = enriched.filter((c) => c.professionalId === ctx.professional!.id);
      const completedNetKz = proContracts
        .filter((c) => c.status === 'completed')
        .reduce((acc, c) => acc + c.professionalNetKz, 0);
      const escrowPendingKz = proContracts
        .filter((c) => ['funded_in_escrow', 'in_progress', 'delivered'].includes(c.status))
        .reduce((acc, c) => acc + c.professionalNetKz, 0);
      const commissionsPaidKz = proContracts
        .filter((c) => c.status === 'completed')
        .reduce((acc, c) => acc + c.platformCommissionKz, 0);

      earnings = {
        completedNetKz,
        escrowPendingKz,
        commissionsPaidKz,
        completedCount: proContracts.filter((c) => c.status === 'completed').length,
      };
    }

    return NextResponse.json({ contracts: enriched, earnings });
  } catch (error) {
    console.error('GET /api/contracts failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar contratos.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchContractSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Ação de contrato inválida.' }, { status: 400 });
    }

    const rows = await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, parsed.data.contractId))
      .limit(1);

    const contract = rows[0];
    if (!contract) {
      return NextResponse.json({ error: 'Contrato não encontrado.' }, { status: 404 });
    }

    const isClient = contract.clientId === ctx.user.id;
    const isPro = Boolean(ctx.professional && contract.professionalId === ctx.professional.id);

    if (parsed.data.action === 'pay_escrow') {
      if (!isClient) {
        return NextResponse.json({ error: 'Apenas o cliente pode efetuar o pagamento do contrato.' }, { status: 403 });
      }
      if (contract.status !== 'pending_payment') {
        return NextResponse.json({ error: 'Este contrato já foi pago ou não aguarda pagamento.' }, { status: 400 });
      }

      const providerId = parsed.data.provider ?? 'multicaixa_express';
      const currency = parsed.data.currency ?? 'AOA';
      if (!isProviderSupportedForCurrency(providerId, currency)) {
        return NextResponse.json(
          { error: 'O método de pagamento escolhido não suporta a moeda selecionada.' },
          { status: 400 },
        );
      }

      const adapter = getPaymentAdapter(providerId);
      const charge = await adapter.charge({
        provider: providerId,
        currency,
        grossAmountKz: contract.agreedPriceKz,
        commissionRateBps: contract.commissionRateBps,
        description: `Garantia de serviço ${contract.contractCode}`,
        payerEmail: ctx.user.email,
        phoneNumber: parsed.data.phoneNumber,
      });

      const completionPin = generateCompletionPin();
      const receiptHash = computeContractReceiptHash({
        contractCode: contract.contractCode,
        agreedPriceKz: contract.agreedPriceKz,
        commissionRateBps: contract.commissionRateBps,
        platformCommissionKz: charge.commissionAmountKz,
        professionalNetKz: charge.netAmountKz,
        transactionRef: charge.transactionRef,
      });

      const txResult = await db.transaction(async (tx) => {
        const lockedContract = await tx
          .update(contracts)
          .set({
            status: 'funded_in_escrow',
            payoutStatus: 'locked_in_escrow',
            completionPin,
            receiptHash,
            escrowLockedAt: new Date(),
          })
          .where(
            and(
              eq(contracts.id, contract.id),
              eq(contracts.status, 'pending_payment'),
            ),
          )
          .returning({ id: contracts.id });

        if (lockedContract.length === 0) {
          return { conflict: true as const, paymentId: null };
        }

        const insertedPay = await tx
          .insert(payments)
          .values({
            transactionRef: charge.transactionRef,
            contractId: contract.id,
            payerUserId: ctx.user.id,
            payeeProfessionalId: contract.professionalId,
            paymentType: 'contract_escrow',
            provider: charge.provider,
            currency: charge.currency,
            originalAmount: charge.originalAmount,
            exchangeRateToKz: charge.exchangeRateToKz,
            grossAmountKz: charge.grossAmountKz,
            commissionAmountKz: charge.commissionAmountKz,
            netAmountKz: charge.netAmountKz,
            status: charge.status,
            providerPayload: charge.providerPayload,
          })
          .returning({ id: payments.id });

        return { conflict: false as const, paymentId: insertedPay[0]?.id ?? null };
      });

      if (txResult.conflict) {
        return NextResponse.json(
          { error: 'Este contrato já foi pago ou encontra-se sob custódia ativa.' },
          { status: 409 },
        );
      }

      const insertedPaymentId = txResult.paymentId;

      const proOwner = await db
        .select({ userId: professionals.userId, businessName: professionals.businessName })
        .from(professionals)
        .where(eq(professionals.id, contract.professionalId))
        .limit(1);

      await recordKeilaCommissionNotification({
        recipientUserId: proOwner[0]?.userId ?? ctx.user.id,
        paymentId: insertedPaymentId,
        contractCode: contract.contractCode,
        transactionRef: charge.transactionRef,
        paymentType: 'contract_escrow',
        currency: charge.currency,
        grossAmountKz: charge.grossAmountKz,
        commissionRateBps: contract.commissionRateBps,
        commissionAmountKz: charge.commissionAmountKz,
        professionalNetKz: charge.netAmountKz,
        subjectLabel: proOwner[0]?.businessName
          ? `Pagamento em garantia do contrato de ${proOwner[0].businessName}`
          : undefined,
      });

      return NextResponse.json({
        status: 'funded_in_escrow',
        payoutStatus: 'locked_in_escrow',
        completionPin,
        receiptHash,
        transactionRef: charge.transactionRef,
        currency: charge.currency,
        originalAmount: charge.originalAmount,
        commissionAmountKz: charge.commissionAmountKz,
        commissionRateBps: contract.commissionRateBps,
      });
    }

    if (parsed.data.action === 'start_work') {
      if (!isPro) {
        return NextResponse.json({ error: 'Apenas o profissional contratado pode iniciar a execução.' }, { status: 403 });
      }
      if (contract.status !== 'funded_in_escrow') {
        return NextResponse.json({ error: 'O pagamento em garantia deve estar confirmado antes do início.' }, { status: 400 });
      }

      await db
        .update(contracts)
        .set({ status: 'in_progress', startedAt: new Date() })
        .where(eq(contracts.id, contract.id));

      return NextResponse.json({ status: 'in_progress' });
    }

    if (parsed.data.action === 'deliver_work') {
      if (!isPro) {
        return NextResponse.json({ error: 'Apenas o profissional pode marcar o serviço como entregue.' }, { status: 403 });
      }
      if (!['funded_in_escrow', 'in_progress'].includes(contract.status)) {
        return NextResponse.json({ error: 'Estado atual do contrato não permite entrega.' }, { status: 400 });
      }

      await db
        .update(contracts)
        .set({ status: 'delivered', deliveredAt: new Date() })
        .where(eq(contracts.id, contract.id));

      return NextResponse.json({ status: 'delivered' });
    }

    if (parsed.data.action === 'approve_completion') {
      if (!isClient) {
        return NextResponse.json(
          { error: 'Apenas o cliente pode aprovar a conclusão e libertar o pagamento.' },
          { status: 403 },
        );
      }
      if (contract.payoutStatus === 'frozen_dispute' || contract.status === 'disputed') {
        return NextResponse.json(
          { error: 'Os fundos deste contrato estão congelados por reclamação em arbitragem.' },
          { status: 409 },
        );
      }
      if (!['in_progress', 'delivered', 'funded_in_escrow'].includes(contract.status)) {
        return NextResponse.json(
          { error: 'Este contrato não pode ser concluído no estado atual.' },
          { status: 400 },
        );
      }

      if (contract.completionPin) {
        const providedPin = parsed.data.completionPin?.trim();
        if (!providedPin) {
          return NextResponse.json(
            {
              error:
                'Introduza o PIN de Libertação de 6 dígitos para confirmar a entrega e autorizar a transferência líquida.',
              pinRequired: true,
            },
            { status: 400 },
          );
        }
        if (providedPin !== contract.completionPin) {
          const audit = await recordFraudEvent({
            userId: ctx.user.id,
            contractId: contract.id,
            channel: 'contract',
            eventType: 'invalid_pin_release',
            severity: 'high',
            detectedPattern: 'PIN de libertação de custódia incorreto',
            excerptRedacted: `Tentativa de libertação do contrato ${contract.contractCode} com PIN inválido.`,
          });
          return NextResponse.json(
            {
              error: `PIN de libertação incorreto. Verifique o seu código de 6 dígitos no cartão do contrato (Alerta ${audit.eventCode}).`,
              pinInvalid: true,
            },
            { status: 403 },
          );
        }
      }

      const escrowRows = await db
        .select()
        .from(payments)
        .where(eq(payments.contractId, contract.id))
        .orderBy(desc(payments.createdAt))
        .limit(1);

      const escrowPayment = escrowRows[0];
      if (!escrowPayment || escrowPayment.status !== 'captured') {
        return NextResponse.json(
          { error: 'Não existe pagamento confirmado em custódia (Escrow) disponível para libertação.' },
          { status: 400 },
        );
      }

      const adapter = getPaymentAdapter(escrowPayment.provider);
      await adapter.releaseEscrow(escrowPayment.transactionRef, contract.professionalNetKz);

      const releaseOutcome = await db.transaction(async (tx) => {
        const updatedContracts = await tx
          .update(contracts)
          .set({
            status: 'completed',
            payoutStatus: 'released_to_pro',
            completedAt: new Date(),
          })
          .where(
            and(
              eq(contracts.id, contract.id),
              ne(contracts.status, 'completed'),
              ne(contracts.status, 'disputed'),
            ),
          )
          .returning({ id: contracts.id });

        if (updatedContracts.length === 0) {
          return { conflict: true as const };
        }

        await tx
          .update(payments)
          .set({ status: 'released', updatedAt: new Date() })
          .where(eq(payments.id, escrowPayment.id));

        await tx
          .update(professionals)
          .set({ completedContracts: sql`${professionals.completedContracts} + 1` })
          .where(eq(professionals.id, contract.professionalId));

        return { conflict: false as const };
      });

      if (releaseOutcome.conflict) {
        return NextResponse.json(
          { error: 'Este contrato já foi concluído ou encontra-se bloqueado.' },
          { status: 409 },
        );
      }

      const proOwner = await db
        .select({ userId: professionals.userId, businessName: professionals.businessName })
        .from(professionals)
        .where(eq(professionals.id, contract.professionalId))
        .limit(1);

      await recordKeilaCommissionNotification({
        recipientUserId: proOwner[0]?.userId ?? ctx.user.id,
        paymentId: escrowPayment.id,
        contractCode: contract.contractCode,
        transactionRef: escrowPayment.transactionRef,
        paymentType: 'professional_payout',
        currency: escrowPayment.currency,
        grossAmountKz: contract.agreedPriceKz,
        commissionRateBps: contract.commissionRateBps,
        commissionAmountKz: contract.platformCommissionKz,
        professionalNetKz: contract.professionalNetKz,
        subjectLabel: `Conclusão verificada por PIN e libertação final do contrato ${contract.contractCode}`,
      });

      return NextResponse.json({
        status: 'completed',
        payoutStatus: 'released_to_pro',
        receiptHash: contract.receiptHash,
        commissionAmountKz: contract.platformCommissionKz,
        professionalNetKz: contract.professionalNetKz,
      });
    }

    return NextResponse.json({ error: 'Ação não suportada.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/contracts failed:', error);
    return NextResponse.json({ error: 'Erro ao atualizar estado do contrato.' }, { status: 500 });
  }
}
