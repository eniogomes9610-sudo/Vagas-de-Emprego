import { NextRequest, NextResponse } from 'next/server';
import { desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  candidateProfiles,
  commissionNotifications,
  contracts,
  cvDispatches,
  disputes,
  employerApplications,
  employerOpportunities,
  messages,
  payments,
  platformSettings,
  portfolioItems,
  professionals,
  proposals,
  reviews,
  securityFraudEvents,
  serviceCategories,
  serviceRequests,
  services,
  socialInviteCampaigns,
  sponsoredAds,
  users,
} from '@/src/db/schema.ts';
import { requireAuthenticatedUser } from '@/src/lib/auth-server.ts';
import { getPaymentAdapter } from '@/src/lib/payment-adapter.ts';

const MONTH_LABELS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function startOfDayUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function startOfWeekUtc(date: Date): Date {
  const d = startOfDayUtc(date);
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

function formatDayShort(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

interface CommissionBucket {
  key: string;
  label: string;
  grossGmvKz: number;
  contractCommissionKz: number;
  monetizationKz: number;
  totalCommissionKz: number;
  transactionsCount: number;
}

function buildCommissionPeriod(
  validPayments: Array<{
    paymentType: string;
    grossAmountKz: number;
    commissionAmountKz: number;
    createdAt: Date;
  }>,
  granularity: 'daily' | 'weekly' | 'monthly' | 'annual',
) {
  const now = new Date();
  const buckets: CommissionBucket[] = [];
  const bucketMap = new Map<string, CommissionBucket>();

  if (granularity === 'daily') {
    const today = startOfDayUtc(now);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const b: CommissionBucket = {
        key,
        label: formatDayShort(d),
        grossGmvKz: 0,
        contractCommissionKz: 0,
        monetizationKz: 0,
        totalCommissionKz: 0,
        transactionsCount: 0,
      };
      buckets.push(b);
      bucketMap.set(key, b);
    }
  } else if (granularity === 'weekly') {
    const thisWeek = startOfWeekUtc(now);
    for (let i = 7; i >= 0; i--) {
      const d = new Date(thisWeek);
      d.setUTCDate(thisWeek.getUTCDate() - i * 7);
      const key = d.toISOString().slice(0, 10);
      const b: CommissionBucket = {
        key,
        label: `Sem ${formatDayShort(d)}`,
        grossGmvKz: 0,
        contractCommissionKz: 0,
        monetizationKz: 0,
        totalCommissionKz: 0,
        transactionsCount: 0,
      };
      buckets.push(b);
      bucketMap.set(key, b);
    }
  } else if (granularity === 'monthly') {
    const curYear = now.getUTCFullYear();
    const curMonth = now.getUTCMonth();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(curYear, curMonth - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const b: CommissionBucket = {
        key,
        label: `${MONTH_LABELS_PT[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(-2)}`,
        grossGmvKz: 0,
        contractCommissionKz: 0,
        monetizationKz: 0,
        totalCommissionKz: 0,
        transactionsCount: 0,
      };
      buckets.push(b);
      bucketMap.set(key, b);
    }
  } else {
    const curYear = now.getUTCFullYear();
    for (let i = 3; i >= 0; i--) {
      const yr = curYear - i;
      const key = String(yr);
      const b: CommissionBucket = {
        key,
        label: key,
        grossGmvKz: 0,
        contractCommissionKz: 0,
        monetizationKz: 0,
        totalCommissionKz: 0,
        transactionsCount: 0,
      };
      buckets.push(b);
      bucketMap.set(key, b);
    }
  }

  for (const p of validPayments) {
    const created = new Date(p.createdAt);
    let key = '';
    if (granularity === 'daily') {
      key = startOfDayUtc(created).toISOString().slice(0, 10);
    } else if (granularity === 'weekly') {
      key = startOfWeekUtc(created).toISOString().slice(0, 10);
    } else if (granularity === 'monthly') {
      key = `${created.getUTCFullYear()}-${String(created.getUTCMonth() + 1).padStart(2, '0')}`;
    } else {
      key = String(created.getUTCFullYear());
    }

    const bucket = bucketMap.get(key);
    if (!bucket) continue;

    bucket.transactionsCount += 1;
    if (p.paymentType === 'contract_escrow') {
      bucket.grossGmvKz += p.grossAmountKz;
      bucket.contractCommissionKz += p.commissionAmountKz;
      bucket.totalCommissionKz += p.commissionAmountKz;
    } else {
      bucket.monetizationKz += p.commissionAmountKz;
      bucket.totalCommissionKz += p.commissionAmountKz;
    }
  }

  const grossGmvKz = buckets.reduce((a, b) => a + b.grossGmvKz, 0);
  const contractCommissionKz = buckets.reduce((a, b) => a + b.contractCommissionKz, 0);
  const monetizationKz = buckets.reduce((a, b) => a + b.monetizationKz, 0);
  const totalCommissionKz = buckets.reduce((a, b) => a + b.totalCommissionKz, 0);
  const transactionsCount = buckets.reduce((a, b) => a + b.transactionsCount, 0);
  const effectiveRatePct =
    grossGmvKz > 0 ? Number(((contractCommissionKz / grossGmvKz) * 100).toFixed(2)) : 0;

  return {
    summary: {
      totalCommissionKz,
      contractCommissionKz,
      monetizationKz,
      grossGmvKz,
      transactionsCount,
      effectiveRatePct,
    },
    series: buckets,
  };
}

const adminActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('verify_professional'),
    professionalId: z.number().int().positive(),
    status: z.enum(['verified', 'rejected', 'pending']),
  }),
  z.object({
    action: z.literal('toggle_block_user'),
    userId: z.number().int().positive(),
    isBlocked: z.boolean(),
    blockReason: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal('resolve_dispute'),
    disputeId: z.number().int().positive(),
    resolution: z.enum(['resolved_refund_client', 'resolved_release_pro', 'closed']),
    notes: z.string().min(5).max(1000),
  }),
  z.object({
    action: z.literal('update_commission'),
    defaultBps: z.number().int().min(100).max(2500),
    proBps: z.number().int().min(100).max(2000),
    enterpriseBps: z.number().int().min(100).max(1500),
  }),
  z.object({
    action: z.literal('control_payment'),
    paymentId: z.number().int().positive(),
    nextStatus: z.enum(['released', 'refunded']),
  }),
  z.object({
    action: z.literal('toggle_employer_auto_scan'),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal('manage_user_access'),
    userId: z.number().int().positive(),
    accessPlanStatus: z.enum(['active', 'pending_payment', 'expired']),
    accessPlanTier: z
      .enum(['access_candidate', 'access_client', 'access_pro', 'access_enterprise'])
      .optional(),
  }),
  z.object({
    action: z.literal('resolve_fraud_event'),
    eventId: z.number().int().positive(),
    status: z.enum(['reviewed', 'resolved']),
    adminNotes: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal('reset_simulation_data'),
  }),
]);

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Acesso restrito a administradores da plataforma.' },
      { status: 403 },
    );
  }

  try {
    const [
      allUsers,
      allPros,
      allDisputes,
      allPayments,
      allRequests,
      allProposals,
      allContracts,
      allAds,
      allCategories,
      allServices,
      allReviews,
      allMessages,
      settingsRows,
      allCandidates,
      allCvDispatches,
      allSecurityEvents,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db
        .select({
          id: professionals.id,
          userId: professionals.userId,
          ownerName: users.fullName,
          ownerEmail: users.email,
          ownerBlocked: users.isBlocked,
          businessName: professionals.businessName,
          headline: professionals.headline,
          primaryCategoryId: professionals.primaryCategoryId,
          categoryName: serviceCategories.name,
          country: professionals.country,
          province: professionals.province,
          municipality: professionals.municipality,
          servesDiaspora: professionals.servesDiaspora,
          yearsExperience: professionals.yearsExperience,
          verificationStatus: professionals.verificationStatus,
          planTier: professionals.planTier,
          isFeatured: professionals.isFeatured,
          commissionRateBps: professionals.commissionRateBps,
          ratingAvg: professionals.ratingAvg,
          completedContracts: professionals.completedContracts,
          createdAt: professionals.createdAt,
        })
        .from(professionals)
        .innerJoin(users, eq(professionals.userId, users.id))
        .innerJoin(serviceCategories, eq(professionals.primaryCategoryId, serviceCategories.id))
        .orderBy(desc(professionals.createdAt)),
      db
        .select({
          id: disputes.id,
          disputeCode: disputes.disputeCode,
          contractId: disputes.contractId,
          contractCode: contracts.contractCode,
          agreedPriceKz: contracts.agreedPriceKz,
          openedByName: users.fullName,
          professionalName: professionals.businessName,
          reason: disputes.reason,
          description: disputes.description,
          status: disputes.status,
          adminResolutionNotes: disputes.adminResolutionNotes,
          createdAt: disputes.createdAt,
          resolvedAt: disputes.resolvedAt,
        })
        .from(disputes)
        .innerJoin(contracts, eq(disputes.contractId, contracts.id))
        .innerJoin(users, eq(disputes.openedByUserId, users.id))
        .innerJoin(professionals, eq(contracts.professionalId, professionals.id))
        .orderBy(desc(disputes.createdAt)),
      db
        .select({
          id: payments.id,
          transactionRef: payments.transactionRef,
          contractId: payments.contractId,
          payeeProfessionalId: payments.payeeProfessionalId,
          payerName: users.fullName,
          paymentType: payments.paymentType,
          provider: payments.provider,
          currency: payments.currency,
          originalAmount: payments.originalAmount,
          exchangeRateToKz: payments.exchangeRateToKz,
          grossAmountKz: payments.grossAmountKz,
          commissionAmountKz: payments.commissionAmountKz,
          netAmountKz: payments.netAmountKz,
          status: payments.status,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .innerJoin(users, eq(payments.payerUserId, users.id))
        .orderBy(desc(payments.createdAt)),
      db.select().from(serviceRequests).orderBy(desc(serviceRequests.createdAt)),
      db.select().from(proposals).orderBy(desc(proposals.createdAt)),
      db.select().from(contracts).orderBy(desc(contracts.createdAt)),
      db.select().from(sponsoredAds),
      db.select().from(serviceCategories),
      db.select().from(services),
      db.select().from(reviews),
      db.select({ id: messages.id }).from(messages),
      db.select().from(platformSettings),
      db.select({ id: candidateProfiles.id }).from(candidateProfiles),
      db.select({ id: cvDispatches.id }).from(cvDispatches),
      db
        .select({
          id: securityFraudEvents.id,
          eventCode: securityFraudEvents.eventCode,
          userId: securityFraudEvents.userId,
          userName: users.fullName,
          userEmail: users.email,
          userRole: users.role,
          userStrikes: users.fraudStrikes,
          userBlocked: users.isBlocked,
          contractId: securityFraudEvents.contractId,
          channel: securityFraudEvents.channel,
          eventType: securityFraudEvents.eventType,
          severity: securityFraudEvents.severity,
          detectedPattern: securityFraudEvents.detectedPattern,
          excerptRedacted: securityFraudEvents.excerptRedacted,
          status: securityFraudEvents.status,
          adminNotes: securityFraudEvents.adminNotes,
          createdAt: securityFraudEvents.createdAt,
          resolvedAt: securityFraudEvents.resolvedAt,
        })
        .from(securityFraudEvents)
        .innerJoin(users, eq(securityFraudEvents.userId, users.id))
        .orderBy(desc(securityFraudEvents.createdAt)),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const s of settingsRows) {
      settingsMap[s.key] = s.value;
    }

    const validPayments = allPayments.filter(
      (p) => p.status !== 'refunded' && p.status !== 'failed',
    );

    const totalGmvKz = validPayments
      .filter((p) => p.paymentType === 'contract_escrow')
      .reduce((acc, p) => acc + p.grossAmountKz, 0);

    const totalCommissionRevenueKz = validPayments.reduce(
      (acc, p) => acc + p.commissionAmountKz,
      0,
    );

    const contractCommissionTotalKz = validPayments
      .filter((p) => p.paymentType === 'contract_escrow')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const accessPlanRevenueKz = validPayments
      .filter((p) => p.paymentType === 'access_plan')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const subscriptionRevenueKz = validPayments
      .filter((p) => p.paymentType === 'plan_subscription')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const boostRevenueKz = validPayments
      .filter((p) => p.paymentType === 'profile_boost')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const leadFeeRevenueKz = validPayments
      .filter((p) => p.paymentType === 'qualified_lead_fee')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const adRevenueKz = validPayments
      .filter((p) => p.paymentType === 'sponsored_ad')
      .reduce((acc, p) => acc + p.commissionAmountKz, 0);

    const boostAndAdsRevenueKz = boostRevenueKz + leadFeeRevenueKz + adRevenueKz;

    // Revenue channels breakdown
    const channelDefs = [
      { id: 'access_plan', label: 'Cadastro e Planos de Acesso', amountKz: accessPlanRevenueKz },
      { id: 'contract_escrow', label: 'Comissões de Contratos', amountKz: contractCommissionTotalKz },
      { id: 'plan_subscription', label: 'Planos Profissionais', amountKz: subscriptionRevenueKz },
      { id: 'sponsored_ad', label: 'Publicidade Patrocinada', amountKz: adRevenueKz },
      { id: 'qualified_lead_fee', label: 'Oportunidades Qualificadas', amountKz: leadFeeRevenueKz },
      { id: 'profile_boost', label: 'Destaque de Perfis', amountKz: boostRevenueKz },
    ];
    const revenueChannels = channelDefs.map((ch) => ({
      ...ch,
      count: validPayments.filter((p) => p.paymentType === ch.id).length,
      sharePct:
        totalCommissionRevenueKz > 0
          ? Number(((ch.amountKz / totalCommissionRevenueKz) * 100).toFixed(1))
          : 0,
    }));

    // Province distribution
    const provinceNames = Array.from(
      new Set([...allPros.map((p) => p.province), ...allRequests.map((r) => r.province)]),
    );
    const byProvince = provinceNames
      .map((province) => {
        const reqIds = new Set(
          allRequests.filter((r) => r.province === province).map((r) => r.id),
        );
        return {
          province,
          professionalsCount: allPros.filter((p) => p.province === province).length,
          requestsCount: reqIds.size,
          contractsCount: allContracts.filter((c) => reqIds.has(c.requestId)).length,
        };
      })
      .sort((a, b) => b.professionalsCount + b.requestsCount - (a.professionalsCount + a.requestsCount));

    // Category distribution
    const byCategory = allCategories
      .map((cat) => ({
        name: cat.name,
        professionalsCount: allPros.filter((p) => p.primaryCategoryId === cat.id).length,
        servicesCount: allServices.filter((s) => s.categoryId === cat.id).length,
        requestsCount: allRequests.filter((r) => r.categoryId === cat.id).length,
      }))
      .sort((a, b) => b.professionalsCount + b.servicesCount - (a.professionalsCount + a.servicesCount));

    // Unified recent platform activity
    const recentActivity = [
      ...allPayments.slice(0, 6).map((p) => ({
        id: `pay-${p.id}`,
        kind: 'payment' as const,
        code: p.transactionRef,
        title: `${p.payerName} · ${p.paymentType}`,
        amountKz: p.grossAmountKz,
        commissionKz: p.commissionAmountKz,
        status: p.status,
        createdAt: p.createdAt,
      })),
      ...allDisputes.slice(0, 4).map((d) => ({
        id: `disp-${d.id}`,
        kind: 'dispute' as const,
        code: d.disputeCode,
        title: `${d.reason} (${d.professionalName})`,
        amountKz: d.agreedPriceKz,
        commissionKz: 0,
        status: d.status,
        createdAt: d.createdAt,
      })),
      ...allRequests.slice(0, 4).map((r) => ({
        id: `req-${r.id}`,
        kind: 'request' as const,
        code: r.requestCode,
        title: `${r.title} (${r.province})`,
        amountKz: r.budgetMaxKz ?? r.budgetMinKz ?? 0,
        commissionKz: 0,
        status: r.status,
        createdAt: r.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 10);

    // Commissions by period (Diário, Semanal, Mensal, Anual) + Multi-Currency & All Payment Channels
    const allProviderIds = [
      'multicaixa_express',
      'bank_reference',
      'card_gateway',
      'sepa_mbway_eur',
      'pix_brl',
      'wire_usd',
      'wise_paypal_intl',
    ] as const;

    const allCurrencyCodes = ['AOA', 'USD', 'EUR', 'BRL'] as const;

    const commissions = {
      daily: buildCommissionPeriod(validPayments, 'daily'),
      weekly: buildCommissionPeriod(validPayments, 'weekly'),
      monthly: buildCommissionPeriod(validPayments, 'monthly'),
      annual: buildCommissionPeriod(validPayments, 'annual'),
      byCurrency: allCurrencyCodes.map((cur) => {
        const items = validPayments.filter((p) => (p.currency || 'AOA') === cur);
        return {
          currency: cur,
          count: items.length,
          nativeVolume: Number(
            items
              .reduce(
                (acc, p) => acc + (p.originalAmount > 0 ? p.originalAmount : p.grossAmountKz),
                0,
              )
              .toFixed(cur === 'AOA' ? 0 : 2),
          ),
          grossGmvKz: items
            .filter((p) => p.paymentType === 'contract_escrow')
            .reduce((a, b) => a + b.grossAmountKz, 0),
          commissionKz: items.reduce((a, b) => a + b.commissionAmountKz, 0),
        };
      }),
      byProvider: allProviderIds.map((prov) => {
        const items = validPayments.filter((p) => p.provider === prov);
        return {
          provider: prov,
          count: items.length,
          grossGmvKz: items
            .filter((p) => p.paymentType === 'contract_escrow')
            .reduce((a, b) => a + b.grossAmountKz, 0),
          commissionKz: items.reduce((a, b) => a + b.commissionAmountKz, 0),
        };
      }),
      byPlanTier: (['free', 'pro', 'enterprise'] as const).map((tier) => {
        const tierPros = allPros.filter((p) => p.planTier === tier);
        const proIdSet = new Set(tierPros.map((p) => p.id));
        const tierCommissionKz = validPayments
          .filter(
            (p) =>
              p.paymentType === 'contract_escrow' &&
              p.payeeProfessionalId !== null &&
              proIdSet.has(p.payeeProfessionalId),
          )
          .reduce((a, b) => a + b.commissionAmountKz, 0);
        return {
          tier,
          professionalsCount: tierPros.length,
          commissionRateBps:
            tier === 'free'
              ? Number(settingsMap['default_commission_bps'] ?? 1000)
              : tier === 'pro'
                ? Number(settingsMap['pro_commission_bps'] ?? 600)
                : Number(settingsMap['enterprise_commission_bps'] ?? 400),
          contractCommissionKz: tierCommissionKz,
        };
      }),
    };

    const foreignPayments = validPayments.filter((p) => (p.currency || 'AOA') !== 'AOA');
    const diasporaProfessionals = allPros.filter((p) => p.country !== 'Angola').length;
    const diasporaRequestsCount = allRequests.filter(
      (r) => r.isDiasporaOrder || r.country !== 'Angola',
    ).length;

    const avgPlatformRating =
      allReviews.length > 0
        ? Number(
            (
              allReviews.reduce((acc, r) => acc + r.rating, 0) / allReviews.length
            ).toFixed(2),
          )
        : 0;

    const escrowLockedTotalKz = allContracts
      .filter(
        (c) =>
          c.payoutStatus === 'locked_in_escrow' ||
          ['funded_in_escrow', 'in_progress', 'delivered'].includes(c.status),
      )
      .reduce((acc, c) => acc + c.agreedPriceKz, 0);

    const escrowFrozenTotalKz = allContracts
      .filter((c) => c.payoutStatus === 'frozen_dispute' || c.status === 'disputed')
      .reduce((acc, c) => acc + c.agreedPriceKz, 0);

    const openFraudEventsCount = allSecurityEvents.filter((e) => e.status === 'open').length;
    const totalFraudEventsCount = allSecurityEvents.length;
    const flaggedUsersCount = allUsers.filter(
      (u) => u.fraudStrikes > 0 || u.isBlocked,
    ).length;

    return NextResponse.json({
      stats: {
        totalUsers: allUsers.length,
        blockedUsers: allUsers.filter((u) => u.isBlocked).length,
        totalProfessionals: allPros.length,
        verifiedProfessionals: allPros.filter((p) => p.verificationStatus === 'verified').length,
        diasporaProfessionals,
        diasporaRequestsCount,
        foreignPaymentsCount: foreignPayments.length,
        foreignCurrencyCommissionKz: foreignPayments.reduce((a, b) => a + b.commissionAmountKz, 0),
        pendingVerifications: allPros.filter((p) => p.verificationStatus === 'pending').length,
        totalRequests: allRequests.length,
        totalProposals: allProposals.length,
        totalContracts: allContracts.length,
        activeContracts: allContracts.filter((c) =>
          ['pending_payment', 'funded_in_escrow', 'in_progress', 'delivered'].includes(c.status),
        ).length,
        completedContracts: allContracts.filter((c) => c.status === 'completed').length,
        openDisputes: allDisputes.filter((d) => ['open', 'under_review'].includes(d.status)).length,
        activeAds: allAds.filter((a) => a.isActive).length,
        servicesCount: allServices.length,
        reviewsCount: allReviews.length,
        avgPlatformRating,
        messagesCount: allMessages.length,
        totalGmvKz,
        totalCommissionRevenueKz,
        contractCommissionTotalKz,
        accessPlanRevenueKz,
        subscriptionRevenueKz: subscriptionRevenueKz + accessPlanRevenueKz,
        boostAndAdsRevenueKz,
        activeAccessMembers: allUsers.filter(
          (u) =>
            u.role === 'admin' ||
            (u.registrationCompleted && u.accessPlanStatus === 'active'),
        ).length,
        candidatesCount: allCandidates.length,
        cvDispatchesCount: allCvDispatches.length,
        escrowLockedTotalKz,
        escrowFrozenTotalKz,
        openFraudEventsCount,
        totalFraudEventsCount,
        flaggedUsersCount,
      },
      overview: {
        funnel: {
          requestsTotal: allRequests.length,
          requestsOpen: allRequests.filter((r) =>
            ['open', 'proposals_received'].includes(r.status),
          ).length,
          proposalsTotal: allProposals.length,
          proposalsAccepted: allProposals.filter((p) => p.status === 'accepted').length,
          contractsTotal: allContracts.length,
          contractsCompleted: allContracts.filter((c) => c.status === 'completed').length,
          contractsDisputed: allContracts.filter((c) => c.status === 'disputed').length,
          conversionRatePct:
            allRequests.length > 0
              ? Number(((allContracts.length / allRequests.length) * 100).toFixed(1))
              : 0,
        },
        revenueChannels,
        byProvince,
        byCategory,
        recentActivity,
      },
      commissions,
      settings: {
        defaultCommissionBps: Number(settingsMap['default_commission_bps'] ?? 1000),
        proCommissionBps: Number(settingsMap['pro_commission_bps'] ?? 600),
        enterpriseCommissionBps: Number(settingsMap['enterprise_commission_bps'] ?? 400),
        employerAutoScanEnabled: (settingsMap['employer_auto_scan_enabled'] ?? 'false') === 'true',
      },
      professionals: allPros,
      users: allUsers,
      disputes: allDisputes,
      payments: allPayments,
      securityEvents: allSecurityEvents,
    });
  } catch (error) {
    console.error('GET /api/admin failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar painel de administração.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'admin') {
    return NextResponse.json({ error: 'Permissão administrativa necessária.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = adminActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Ação administrativa inválida.' }, { status: 400 });
    }

    const data = parsed.data;

    if (data.action === 'verify_professional') {
      const updated = await db
        .update(professionals)
        .set({
          verificationStatus: data.status,
          verifiedAt: data.status === 'verified' ? new Date() : null,
        })
        .where(eq(professionals.id, data.professionalId))
        .returning();

      return NextResponse.json({ professional: updated[0] });
    }

    if (data.action === 'toggle_block_user') {
      if (data.userId === ctx.user.id) {
        return NextResponse.json({ error: 'Não pode bloquear a sua própria conta de administrador.' }, { status: 400 });
      }
      const updated = await db
        .update(users)
        .set({
          isBlocked: data.isBlocked,
          blockReason: data.isBlocked ? data.blockReason || 'Atividade fraudulenta ou violação de termos.' : null,
        })
        .where(eq(users.id, data.userId))
        .returning();

      return NextResponse.json({ user: updated[0] });
    }

    if (data.action === 'resolve_dispute') {
      const disputeRows = await db
        .select()
        .from(disputes)
        .where(eq(disputes.id, data.disputeId))
        .limit(1);
      const dispute = disputeRows[0];
      if (!dispute) {
        return NextResponse.json({ error: 'Reclamação não encontrada.' }, { status: 404 });
      }

      const escrowRows = await db
        .select()
        .from(payments)
        .where(eq(payments.contractId, dispute.contractId))
        .orderBy(desc(payments.createdAt))
        .limit(1);
      const payment = escrowRows[0];

      if (payment) {
        const adapter = getPaymentAdapter(payment.provider);
        if (data.resolution === 'resolved_refund_client') {
          await adapter.refund(payment.transactionRef, payment.grossAmountKz);
        } else if (data.resolution === 'resolved_release_pro') {
          await adapter.releaseEscrow(payment.transactionRef, payment.netAmountKz);
        }
      }

      await db.transaction(async (tx) => {
        await tx
          .update(disputes)
          .set({
            status: data.resolution,
            adminResolutionNotes: data.notes,
            resolvedByUserId: ctx.user.id,
            resolvedAt: new Date(),
          })
          .where(eq(disputes.id, dispute.id));

        if (data.resolution === 'resolved_refund_client') {
          await tx
            .update(contracts)
            .set({ status: 'cancelled', payoutStatus: 'refunded_client' })
            .where(eq(contracts.id, dispute.contractId));
          if (payment) {
            await tx
              .update(payments)
              .set({ status: 'refunded', updatedAt: new Date() })
              .where(eq(payments.id, payment.id));
          }
        } else if (data.resolution === 'resolved_release_pro') {
          await tx
            .update(contracts)
            .set({
              status: 'completed',
              payoutStatus: 'released_to_pro',
              completedAt: new Date(),
            })
            .where(eq(contracts.id, dispute.contractId));
          if (payment) {
            await tx
              .update(payments)
              .set({ status: 'released', updatedAt: new Date() })
              .where(eq(payments.id, payment.id));
          }
        }
      });

      return NextResponse.json({ resolved: true });
    }

    if (data.action === 'update_commission') {
      await db.transaction(async (tx) => {
        const pairs = [
          { key: 'default_commission_bps', value: String(data.defaultBps) },
          { key: 'pro_commission_bps', value: String(data.proBps) },
          { key: 'enterprise_commission_bps', value: String(data.enterpriseBps) },
        ];
        for (const item of pairs) {
          await tx
            .insert(platformSettings)
            .values(item)
            .onConflictDoUpdate({
              target: platformSettings.key,
              set: { value: item.value, updatedAt: new Date() },
            });
        }

        await tx
          .update(professionals)
          .set({ commissionRateBps: data.defaultBps })
          .where(eq(professionals.planTier, 'free'));
        await tx
          .update(professionals)
          .set({ commissionRateBps: data.proBps })
          .where(eq(professionals.planTier, 'pro'));
        await tx
          .update(professionals)
          .set({ commissionRateBps: data.enterpriseBps })
          .where(eq(professionals.planTier, 'enterprise'));
      });

      return NextResponse.json({ updated: true });
    }

    if (data.action === 'control_payment') {
      const rows = await db
        .select()
        .from(payments)
        .where(eq(payments.id, data.paymentId))
        .limit(1);
      const payment = rows[0];
      if (!payment) {
        return NextResponse.json({ error: 'Pagamento não encontrado.' }, { status: 404 });
      }

      const adapter = getPaymentAdapter(payment.provider);
      if (data.nextStatus === 'released') {
        await adapter.releaseEscrow(payment.transactionRef, payment.netAmountKz);
      } else {
        await adapter.refund(payment.transactionRef, payment.grossAmountKz);
      }

      await db.transaction(async (tx) => {
        await tx
          .update(payments)
          .set({ status: data.nextStatus, updatedAt: new Date() })
          .where(eq(payments.id, payment.id));

        if (payment.contractId) {
          await tx
            .update(contracts)
            .set({
              payoutStatus:
                data.nextStatus === 'released' ? 'released_to_pro' : 'refunded_client',
              status: data.nextStatus === 'released' ? 'completed' : 'cancelled',
              ...(data.nextStatus === 'released' ? { completedAt: new Date() } : {}),
            })
            .where(eq(contracts.id, payment.contractId));
        }
      });

      return NextResponse.json({ status: data.nextStatus });
    }

    if (data.action === 'toggle_employer_auto_scan') {
      await db
        .insert(platformSettings)
        .values({
          key: 'employer_auto_scan_enabled',
          value: data.enabled ? 'true' : 'false',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value: data.enabled ? 'true' : 'false', updatedAt: new Date() },
        });
      return NextResponse.json({ employerAutoScanEnabled: data.enabled });
    }

    if (data.action === 'manage_user_access') {
      if (data.userId === ctx.user.id) {
        return NextResponse.json(
          { error: 'Não pode alterar o estado de acesso da conta de administrador principal.' },
          { status: 400 },
        );
      }
      const now = new Date();
      const isActivating = data.accessPlanStatus === 'active';
      const expiresAt = isActivating
        ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
        : null;

      const updated = await db
        .update(users)
        .set({
          registrationCompleted: isActivating,
          accessPlanStatus: data.accessPlanStatus,
          ...(data.accessPlanTier ? { accessPlanTier: data.accessPlanTier } : {}),
          ...(isActivating ? { accessPlanPaidAt: now, accessPlanExpiresAt: expiresAt } : {}),
        })
        .where(eq(users.id, data.userId))
        .returning();

      return NextResponse.json({ user: updated[0] });
    }

    if (data.action === 'resolve_fraud_event') {
      const updated = await db
        .update(securityFraudEvents)
        .set({
          status: data.status,
          adminNotes: data.adminNotes ?? null,
          resolvedAt: data.status === 'resolved' ? new Date() : null,
        })
        .where(eq(securityFraudEvents.id, data.eventId))
        .returning();

      if (!updated[0]) {
        return NextResponse.json({ error: 'Registo de segurança não encontrado.' }, { status: 404 });
      }
      return NextResponse.json({ event: updated[0] });
    }

    if (data.action === 'reset_simulation_data') {
      await db.transaction(async (tx) => {
        await tx.delete(securityFraudEvents);
        await tx.delete(cvDispatches);
        await tx.delete(candidateProfiles);
        await tx.delete(employerApplications);
        await tx.delete(employerOpportunities);
        await tx.delete(commissionNotifications);
        await tx.delete(socialInviteCampaigns);
        await tx.delete(messages);
        await tx.delete(disputes);
        await tx.delete(reviews);
        await tx.delete(payments);
        await tx.delete(contracts);
        await tx.delete(proposals);
        await tx.delete(serviceRequests);
        await tx.delete(sponsoredAds);
        await tx.delete(portfolioItems);
        await tx.delete(services);
        await tx.delete(professionals);
        await tx.delete(users).where(ne(users.role, 'admin'));
        await tx.update(users).set({ fraudStrikes: 0 }).where(eq(users.role, 'admin'));
        await tx.delete(platformSettings).where(eq(platformSettings.key, 'last_employer_auto_scan_at'));
        await tx
          .insert(platformSettings)
          .values({ key: 'employer_auto_scan_enabled', value: 'false', updatedAt: new Date() })
          .onConflictDoUpdate({
            target: platformSettings.key,
            set: { value: 'false', updatedAt: new Date() },
          });
      });

      return NextResponse.json({ reset: true });
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/admin failed:', error);
    return NextResponse.json({ error: 'Erro ao executar operação administrativa.' }, { status: 500 });
  }
}
