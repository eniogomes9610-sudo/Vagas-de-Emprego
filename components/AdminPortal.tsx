'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Lock, Radar, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  ACCESS_PLAN_LABELS,
  DISPUTE_STATUS_LABELS,
  PAYMENT_PROVIDER_LABELS,
  PAYMENT_TYPE_LABELS,
  PROVINCE_LABELS,
} from '@/src/lib/locations.ts';
import {
  CURRENCIES,
  formatExactCurrency,
  type CurrencyCode,
} from '@/src/lib/currencies.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import { AdminCandidateDispatchTab } from './AdminCandidateDispatchTab.tsx';

type CommissionPeriodKey = 'daily' | 'weekly' | 'monthly' | 'annual';
type AdminTab =
  | 'dashboard'
  | 'security'
  | 'candidates'
  | 'commissions'
  | 'verifications'
  | 'disputes'
  | 'payments'
  | 'users';

interface CommissionBucket {
  key: string;
  label: string;
  grossGmvKz: number;
  contractCommissionKz: number;
  monetizationKz: number;
  totalCommissionKz: number;
  transactionsCount: number;
}

interface CommissionPeriodData {
  summary: {
    totalCommissionKz: number;
    contractCommissionKz: number;
    monetizationKz: number;
    grossGmvKz: number;
    transactionsCount: number;
    effectiveRatePct: number;
  };
  series: CommissionBucket[];
}

interface AdminPayload {
  stats: {
    totalUsers: number;
    blockedUsers: number;
    totalProfessionals: number;
    verifiedProfessionals: number;
    diasporaProfessionals: number;
    diasporaRequestsCount: number;
    foreignPaymentsCount: number;
    foreignCurrencyCommissionKz: number;
    pendingVerifications: number;
    totalRequests: number;
    totalProposals: number;
    totalContracts: number;
    activeContracts: number;
    completedContracts: number;
    openDisputes: number;
    activeAds: number;
    servicesCount: number;
    reviewsCount: number;
    avgPlatformRating: number;
    messagesCount: number;
    totalGmvKz: number;
    totalCommissionRevenueKz: number;
    contractCommissionTotalKz: number;
    subscriptionRevenueKz: number;
    boostAndAdsRevenueKz: number;
    candidatesCount?: number;
    cvDispatchesCount?: number;
    escrowLockedTotalKz?: number;
    escrowFrozenTotalKz?: number;
    openFraudEventsCount?: number;
    totalFraudEventsCount?: number;
    flaggedUsersCount?: number;
  };
  overview: {
    funnel: {
      requestsTotal: number;
      requestsOpen: number;
      proposalsTotal: number;
      proposalsAccepted: number;
      contractsTotal: number;
      contractsCompleted: number;
      contractsDisputed: number;
      conversionRatePct: number;
    };
    revenueChannels: Array<{
      id: string;
      label: string;
      amountKz: number;
      count: number;
      sharePct: number;
    }>;
    byProvince: Array<{
      province: string;
      professionalsCount: number;
      requestsCount: number;
      contractsCount: number;
    }>;
    byCategory: Array<{
      name: string;
      professionalsCount: number;
      servicesCount: number;
      requestsCount: number;
    }>;
    recentActivity: Array<{
      id: string;
      kind: 'payment' | 'dispute' | 'request';
      code: string;
      title: string;
      amountKz: number;
      commissionKz: number;
      status: string;
      createdAt: string;
    }>;
  };
  commissions: {
    daily: CommissionPeriodData;
    weekly: CommissionPeriodData;
    monthly: CommissionPeriodData;
    annual: CommissionPeriodData;
    byCurrency: Array<{
      currency: CurrencyCode;
      count: number;
      nativeVolume: number;
      grossGmvKz: number;
      commissionKz: number;
    }>;
    byProvider: Array<{
      provider: string;
      count: number;
      grossGmvKz: number;
      commissionKz: number;
    }>;
    byPlanTier: Array<{
      tier: string;
      professionalsCount: number;
      commissionRateBps: number;
      contractCommissionKz: number;
    }>;
  };
  settings: {
    defaultCommissionBps: number;
    proCommissionBps: number;
    enterpriseCommissionBps: number;
    employerAutoScanEnabled?: boolean;
  };
  professionals: Array<{
    id: number;
    userId: number;
    ownerName: string;
    ownerEmail: string;
    businessName: string;
    categoryName: string;
    country?: string;
    province: string;
    municipality: string;
    verificationStatus: string;
    planTier: string;
    commissionRateBps: number;
    completedContracts: number;
  }>;
  users: Array<{
    id: number;
    email: string;
    fullName: string;
    role: string;
    province: string | null;
    isBlocked: boolean;
    blockReason: string | null;
    fraudStrikes?: number;
    registrationCompleted?: boolean;
    accessPlanTier?: string | null;
    accessPlanStatus?: string;
    accessPlanExpiresAt?: string | null;
  }>;
  disputes: Array<{
    id: number;
    disputeCode: string;
    contractCode: string;
    agreedPriceKz: number;
    openedByName: string;
    professionalName: string;
    reason: string;
    description: string;
    status: string;
    adminResolutionNotes: string | null;
  }>;
  payments: Array<{
    id: number;
    transactionRef: string;
    payerName: string;
    paymentType: string;
    provider: string;
    currency: string;
    originalAmount: number;
    exchangeRateToKz: number;
    grossAmountKz: number;
    commissionAmountKz: number;
    netAmountKz: number;
    status: string;
    createdAt: string;
  }>;
  securityEvents?: Array<{
    id: number;
    eventCode: string;
    userId: number;
    userName: string;
    userEmail: string;
    userRole: string;
    userStrikes: number;
    userBlocked: boolean;
    contractId: number | null;
    channel: string;
    eventType: string;
    severity: string;
    detectedPattern: string;
    excerptRedacted: string;
    status: string;
    adminNotes: string | null;
    createdAt: string;
    resolvedAt: string | null;
  }>;
}

interface AdminPortalProps {
  onNotify: (msg: string) => void;
  onOpenAiHub?: (tab?: 'keila' | 'social') => void;
  onOpenEmployers?: () => void;
}

const PERIOD_META: Record<CommissionPeriodKey, { label: string; subtitle: string }> = {
  daily: { label: 'Diário', subtitle: 'Últimos 14 dias' },
  weekly: { label: 'Semanal', subtitle: 'Últimas 8 semanas' },
  monthly: { label: 'Mensal', subtitle: 'Últimos 12 meses' },
  annual: { label: 'Anual', subtitle: 'Últimos 4 anos' },
};

const TIER_LABELS: Record<string, string> = {
  free: 'Essencial',
  pro: 'Profissional',
  enterprise: 'Empresa',
};

export function AdminPortal({ onNotify, onOpenAiHub, onOpenEmployers }: AdminPortalProps) {
  const { formatPrice: formatKz } = useCurrency();
  const [data, setData] = useState<AdminPayload | null>(null);
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [commissionPeriod, setCommissionPeriod] = useState<CommissionPeriodKey>('monthly');
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [defaultPct, setDefaultPct] = useState('10');
  const [proPct, setProPct] = useState('6');
  const [entPct, setEntPct] = useState('4');
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>({});
  const [blockReasons, setBlockReasons] = useState<Record<number, string>>({});
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const loadAdmin = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await authFetch('/api/admin');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Acesso administrativo negado.');
      setData(json);
      setDefaultPct(String((json.settings.defaultCommissionBps / 100).toFixed(1)));
      setProPct(String((json.settings.proCommissionBps / 100).toFixed(1)));
      setEntPct(String((json.settings.enterpriseCommissionBps / 100).toFixed(1)));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar administração.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/admin');
        const json = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(json.error || 'Acesso administrativo negado.');
        setData(json);
        setDefaultPct(String((json.settings.defaultCommissionBps / 100).toFixed(1)));
        setProPct(String((json.settings.proCommissionBps / 100).toFixed(1)));
        setEntPct(String((json.settings.enterpriseCommissionBps / 100).toFixed(1)));
        setError(null);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar administração.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const sendAction = async (payload: Record<string, unknown>, message: string) => {
    setError(null);
    try {
      const res = await authFetch('/api/admin', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Falha ao executar ação administrativa.');
      onNotify(message);
      await loadAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro na operação administrativa.');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-4">
        <div className="h-24 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse" />
        <div className="h-64 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3">
        <h1 className="font-display text-2xl font-bold text-white">Acesso Restrito</h1>
        <p className="text-sm text-slate-400">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const activeCommissionReport = data.commissions[commissionPeriod];
  const maxSeriesValue = Math.max(
    1,
    ...activeCommissionReport.series.map((s) => s.totalCommissionKz),
  );
  const inspectedBucket =
    activeCommissionReport.series.find((b) => b.key === hoveredBucket) ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-mono text-sky-400">Consola de Administração</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Painel Executivo e Controlo Operacional
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Espelho completo da plataforma em tempo real: métricas financeiras, comissões, funil de
            serviços, validações, reclamações, radar empregador IA e antifraude.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAdmin()}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-900 border border-slate-700 hover:border-sky-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Atualizar dados
        </button>
      </div>

      {error && (
        <div className="p-4 text-sm text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl">
          {error}
        </div>
      )}

      {/* Primary Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg overflow-x-auto">
        {[
          { id: 'dashboard', label: 'Dashboard' },
          {
            id: 'security',
            label: `Segurança & Anti-Fraude (${data.stats.openFraudEventsCount ?? 0})`,
          },
          {
            id: 'candidates',
            label: `Candidatos & IA Keila (${data.stats.candidatesCount ?? 0})`,
          },
          { id: 'commissions', label: 'Comissões' },
          { id: 'verifications', label: `Validar Perfis (${data.stats.pendingVerifications})` },
          { id: 'disputes', label: `Reclamações (${data.stats.openDisputes})` },
          { id: 'payments', label: `Pagamentos (${data.payments.length})` },
          { id: 'users', label: `Contas e Fraude (${data.stats.totalUsers})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as AdminTab)}
            className={`px-4 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === item.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB: SEGURANÇA & ANTI-FRAUDE */}
      {tab === 'security' && (
        <div className="space-y-8">
          {/* 4-Column Hairline Security & Escrow KPI Bar */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Custódia Ativa (Escrow Retido)</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {formatKz(data.stats.escrowLockedTotalKz ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                Fundos vinculados à plataforma até validação por PIN
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Fundos Congelados em Disputa</p>
              <p className="font-mono text-2xl font-bold text-rose-400 tabular-nums">
                {formatKz(data.stats.escrowFrozenTotalKz ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {data.stats.openDisputes} reclamação(ões) em arbitragem
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Tentativas de Desvio / Burla</p>
              <p className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {data.stats.openFraudEventsCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {data.stats.totalFraudEventsCount ?? 0} ocorrência(s) auditadas no total
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Contas c/ Alertas ou Bloqueadas</p>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                {data.stats.flaggedUsersCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">
                {data.stats.blockedUsers} conta(s) suspensa(s) · Regra 3 infrações
              </p>
            </div>
          </div>

          {/* Active Binding Safeguards Architecture */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <h2 className="font-display text-base font-bold text-white">
                  Regras de Vínculo Financeiro e Proteção Anti-Fraude Ativas
                </h2>
              </div>
              <span className="font-mono text-[11px] text-emerald-400">
                Proteção em Produção · Retenção na Fonte
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.06] text-xs">
              <div className="p-5 space-y-1.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-sky-400" />
                  1. Retenção Automática de Comissões
                </p>
                <p className="text-slate-400 leading-relaxed">
                  Nenhuma comissão é cobrada manualmente após o serviço. A plataforma Vagas de emprego recebe 100% em
                  custódia, retém a comissão (10% / 6% / 4%) na fonte e liberta apenas o líquido.
                </p>
              </div>
              <div className="p-5 space-y-1.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  2. Escudo Anti-Bypass (Chat, Pedidos, Propostas, Perfis)
                </p>
                <p className="text-slate-400 leading-relaxed">
                  Telefones, WhatsApp, e-mails, IBAN/PIX/MB WAY e solicitações de pagamento por
                  fora são bloqueados no servidor e registados nesta tabela. À 3.ª infração a conta
                  é bloqueada automaticamente.
                </p>
              </div>
              <div className="p-5 space-y-1.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  3. PIN de 6 Dígitos + Selo SHA-256
                </p>
                <p className="text-slate-400 leading-relaxed">
                  Apenas o cliente recebe o PIN de entrega; libertação de saldo exige pagamento
                  capturado, PIN validado e ausência de disputa ativa.
                </p>
              </div>
            </div>
          </div>

          {/* Fraud Audit Log Table */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Registo de Ocorrências Anti-Fraude ({(data.securityEvents ?? []).length})
                </h2>
                <p className="text-xs text-slate-400">
                  Tentativas bloqueadas de partilha de contactos externos, desvios de pagamento ou
                  PIN de libertação inválido.
                </p>
              </div>
            </div>

            {(data.securityEvents ?? []).length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-white">
                  Nenhuma ocorrência de fraude ou tentativa de desvio registada.
                </p>
                <p className="text-xs text-slate-400">
                  O escudo anti-burla está ativo em todos os canais. Qualquer tentativa bloqueada
                  aparecerá imediatamente aqui com dados auditáveis.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.08] bg-[#0C1018] text-xs text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Código / Data</th>
                      <th className="py-3 px-4 font-semibold">Utilizador</th>
                      <th className="py-3 px-4 font-semibold">Canal / Severidade</th>
                      <th className="py-3 px-4 font-semibold">Padrão e Excerto Redigido</th>
                      <th className="py-3 px-4 font-semibold">Estado</th>
                      <th className="py-3 px-4 font-semibold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-slate-300">
                    {(data.securityEvents ?? []).map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                          <p className="text-sky-400 font-semibold">{ev.eventCode}</p>
                          <p className="text-[11px] text-slate-500">
                            {new Date(ev.createdAt).toLocaleString('pt-PT')}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs font-semibold text-white">{ev.userName}</p>
                          <p className="text-[11px] text-slate-400">{ev.userEmail}</p>
                          <p className="text-[11px] font-mono text-amber-400 mt-0.5">
                            Infrações: {ev.userStrikes}/3{' '}
                            {ev.userBlocked ? '· BLOQUEADA' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-mono uppercase text-slate-200">{ev.channel}</p>
                          <p
                            className={`text-[11px] font-semibold mt-0.5 ${
                              ev.severity === 'critical'
                                ? 'text-rose-400'
                                : ev.severity === 'high'
                                  ? 'text-amber-400'
                                  : 'text-sky-400'
                            }`}
                          >
                            {ev.severity === 'critical'
                              ? 'Crítica'
                              : ev.severity === 'high'
                                ? 'Alta'
                                : 'Média'}
                          </p>
                        </td>
                        <td className="py-3 px-4 max-w-sm">
                          <p className="text-xs font-semibold text-white">{ev.detectedPattern}</p>
                          <p className="text-xs text-slate-400 mt-0.5 break-words">
                            {ev.excerptRedacted}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span
                            className={
                              ev.status === 'resolved'
                                ? 'text-emerald-400'
                                : ev.status === 'reviewed'
                                  ? 'text-sky-400'
                                  : 'text-rose-400'
                            }
                          >
                            {ev.status === 'resolved'
                              ? 'Resolvido'
                              : ev.status === 'reviewed'
                                ? 'Em análise'
                                : 'Aberto'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                          {ev.status !== 'resolved' && (
                            <button
                              type="button"
                              onClick={() =>
                                void sendAction(
                                  {
                                    action: 'resolve_fraud_event',
                                    eventId: ev.id,
                                    status: 'resolved',
                                    adminNotes: 'Analisado e encerrado pela equipa de segurança.',
                                  },
                                  `Alerta ${ev.eventCode} marcado como resolvido.`,
                                )
                              }
                              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-300 border border-emerald-500/40 hover:bg-emerald-950/60 rounded-md cursor-pointer"
                            >
                              Resolver
                            </button>
                          )}
                          {!ev.userBlocked && ev.userRole !== 'admin' && (
                            <button
                              type="button"
                              onClick={() =>
                                void sendAction(
                                  {
                                    action: 'toggle_block_user',
                                    userId: ev.userId,
                                    isBlocked: true,
                                    blockReason: `Bloqueio preventivo após alerta ${ev.eventCode}: ${ev.detectedPattern}.`,
                                  },
                                  `Conta ${ev.userName} bloqueada por violação anti-fraude.`,
                                )
                              }
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
                            >
                              Bloquear Conta
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: CANDIDATOS & ENVIOS DE CV VIA IA KEILA */}
      {tab === 'candidates' && (
        <AdminCandidateDispatchTab
          onNotify={onNotify}
          onOpenEmployers={onOpenEmployers}
          onRefreshAdmin={loadAdmin}
        />
      )}

      {/* TAB 1: DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Volume Transacionado (GMV)</p>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                {formatKz(data.stats.totalGmvKz)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {data.stats.totalContracts} contratos · {data.stats.completedContracts} concluídos
              </p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Receita Total e Comissões</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {formatKz(data.stats.totalCommissionRevenueKz)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                Contratos: {formatKz(data.stats.contractCommissionTotalKz)} · Planos/Ads:{' '}
                {formatKz(data.stats.subscriptionRevenueKz + data.stats.boostAndAdsRevenueKz)}
              </p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Ecossistema (Angola + Diáspora)</p>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                {data.stats.totalUsers} contas
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {data.stats.verifiedProfessionals} validados · {data.stats.diasporaProfessionals} na
                Diáspora · {data.stats.servicesCount} serviços
              </p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-1">
              <p className="text-xs text-slate-400">Diáspora (USD · EUR · BRL) e Risco</p>
              <p className="font-mono text-2xl font-bold text-sky-400 tabular-nums">
                {formatKz(data.stats.foreignCurrencyCommissionKz)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {data.stats.foreignPaymentsCount} pgs moeda externa · {data.stats.openDisputes}{' '}
                disputas · {data.stats.pendingVerifications} pendentes
              </p>
            </div>
          </div>

          {/* Row 2: Funnel + Action Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Funil Operacional da Plataforma
                  </h2>
                  <p className="text-xs text-slate-400">
                    Separação integral de pedidos, propostas submetidas e contratos adjudicados.
                  </p>
                </div>
                <p className="font-mono text-xs font-semibold text-sky-400 tabular-nums">
                  Conversão Pedido → Contrato: {data.overview.funnel.conversionRatePct}%
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                <div className="p-4 bg-[#0C1018] border border-white/[0.07] rounded-lg space-y-1">
                  <p className="text-[11px] font-medium text-slate-400">01. Pedidos</p>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    {data.overview.funnel.requestsTotal}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {data.overview.funnel.requestsOpen} abertos
                  </p>
                </div>
                <div className="p-4 bg-[#0C1018] border border-white/[0.07] rounded-lg space-y-1">
                  <p className="text-[11px] font-medium text-slate-400">02. Propostas</p>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    {data.overview.funnel.proposalsTotal}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {data.overview.funnel.proposalsAccepted} aceites
                  </p>
                </div>
                <div className="p-4 bg-[#0C1018] border border-white/[0.07] rounded-lg space-y-1">
                  <p className="text-[11px] font-medium text-slate-400">03. Contratos</p>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    {data.overview.funnel.contractsTotal}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {data.stats.activeContracts} em curso
                  </p>
                </div>
                <div className="p-4 bg-[#0C1018] border border-white/[0.07] rounded-lg space-y-1">
                  <p className="text-[11px] font-medium text-slate-400">04. Concluídos</p>
                  <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                    {data.overview.funnel.contractsCompleted}
                  </p>
                  <p className="text-xs text-rose-400 tabular-nums">
                    {data.overview.funnel.contractsDisputed} em disputa
                  </p>
                </div>
              </div>

              <div className="border-t border-white/[0.08] pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-200">
                    Receita por Modelo de Monetização
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('commissions')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Abrir relatório de comissões
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-3">
                  {data.overview.revenueChannels.map((ch) => (
                    <div key={ch.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">
                          {ch.label}{' '}
                          <span className="text-slate-500 font-normal">({ch.count})</span>
                        </span>
                        <span className="font-mono font-semibold text-white tabular-nums">
                          {formatKz(ch.amountKz)}{' '}
                          <span className="text-slate-400 font-normal">({ch.sharePct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-sky-400 rounded-full"
                          style={{ width: `${Math.max(ch.sharePct, ch.amountKz > 0 ? 3 : 0)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <h2 className="font-display text-lg font-bold text-white">Pendências e Controlo</h2>
                <div className="divide-y divide-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setTab('security')}
                    className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-amber-300">
                        Alertas Anti-Fraude &amp; Custódia
                      </p>
                      <p className="text-xs text-slate-400">
                        Custódia ativa: {formatKz(data.stats.escrowLockedTotalKz ?? 0)}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-lg font-bold tabular-nums ${
                        (data.stats.openFraudEventsCount ?? 0) > 0
                          ? 'text-rose-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {data.stats.openFraudEventsCount ?? 0}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('candidates')}
                    className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-sky-300">
                        Candidatos &amp; Envios IA Keila
                      </p>
                      <p className="text-xs text-slate-400">
                        {data.stats.cvDispatchesCount ?? 0} CVs enviados às empresas
                      </p>
                    </div>
                    <span className="font-mono text-lg font-bold text-sky-400 tabular-nums">
                      {data.stats.candidatesCount ?? 0}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('verifications')}
                    className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">Perfis por validar</p>
                      <p className="text-xs text-slate-400">Aprovação de novos profissionais</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-amber-400 tabular-nums">
                      {data.stats.pendingVerifications}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('disputes')}
                    className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">Reclamações abertas</p>
                      <p className="text-xs text-slate-400">Mediação e arbitragem de garantia</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-rose-400 tabular-nums">
                      {data.stats.openDisputes}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('users')}
                    className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">Contas bloqueadas</p>
                      <p className="text-xs text-slate-400">Prevenção de fraude ativa</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-white tabular-nums">
                      {data.stats.blockedUsers}
                    </span>
                  </button>

                  {onOpenEmployers && (
                    <button
                      type="button"
                      onClick={onOpenEmployers}
                      className="w-full py-3.5 flex items-center justify-between text-left hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-sky-300 flex items-center gap-1.5">
                          <Radar className="w-3.5 h-3.5" />
                          Radar Empregador IA
                        </p>
                        <p className="text-xs text-slate-400">
                          Gerir pesquisa de empresas empregadoras
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-sky-400" />
                    </button>
                  )}

                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Pesquisa Automática IA (Empregadores)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {data.settings.employerAutoScanEnabled
                          ? 'Ativa (varredura automática 24h)'
                          : 'Desativada — apenas dados reais'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void sendAction(
                          {
                            action: 'toggle_employer_auto_scan',
                            enabled: !data.settings.employerAutoScanEnabled,
                          },
                          !data.settings.employerAutoScanEnabled
                            ? 'Pesquisa automática de empregadores ativada.'
                            : 'Pesquisa automática desativada. Apenas dados reais serão mantidos.',
                        )
                      }
                      className={`px-3 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                        data.settings.employerAutoScanEnabled
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 border border-slate-700 hover:border-sky-400'
                      }`}
                    >
                      {data.settings.employerAutoScanEnabled ? 'Ativa' : 'Desativada'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
                {!confirmResetOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="w-full py-2 px-3 text-xs font-semibold text-rose-300 bg-rose-950/35 hover:bg-rose-950/60 border border-rose-500/35 rounded-lg transition-colors cursor-pointer"
                  >
                    Zerar Dados de Teste / Simulação
                  </button>
                ) : (
                  <div className="p-3 bg-rose-950/50 border border-rose-500/45 rounded-lg space-y-2">
                    <p className="text-[11px] text-rose-200 leading-relaxed">
                      Limpa todos os registos operacionais e contas de teste, mantendo categorias,
                      taxas e a conta de administrador.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmResetOpen(false);
                          void sendAction(
                            { action: 'reset_simulation_data' },
                            'Sistema zerado com sucesso. Apenas dados reais e configurações foram mantidos.',
                          );
                        }}
                        className="flex-1 py-1.5 px-2.5 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
                      >
                        Confirmar Limpeza
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetOpen(false)}
                        className="py-1.5 px-2.5 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-white/[0.08] space-y-2">
                <p className="text-xs font-semibold text-slate-400">
                  Comissões acumuladas por janela
                </p>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {(
                    [
                      { key: 'daily', label: '14 dias' },
                      { key: 'weekly', label: '8 semanas' },
                      { key: 'monthly', label: '12 meses' },
                      { key: 'annual', label: '4 anos' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setCommissionPeriod(item.key);
                        setTab('commissions');
                      }}
                      className="p-2.5 bg-[#0C1018] hover:border-sky-500/50 border border-white/[0.08] rounded-lg text-left transition-colors cursor-pointer"
                    >
                      <p className="text-[11px] text-slate-400">{item.label}</p>
                      <p className="font-mono font-bold text-white tabular-nums mt-0.5">
                        {formatKz(data.commissions[item.key].summary.totalCommissionKz)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Row 3: Regional + Specialty Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08]">
                <h2 className="font-display text-base font-bold text-white">
                  Cobertura por Província e Diáspora
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Região / País</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Profissionais</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Pedidos</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Contratos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.overview.byProvince.map((row) => (
                    <tr key={row.province}>
                      <td className="py-2.5 px-5 font-medium text-white">
                        {PROVINCE_LABELS[row.province] ?? row.province}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {row.professionalsCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {row.requestsCount}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                        {row.contractsCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08]">
                <h2 className="font-display text-base font-bold text-white">
                  Distribuição por Especialidade
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Especialidade</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Profissionais</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Serviços</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Pedidos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.overview.byCategory.map((cat) => (
                    <tr key={cat.name}>
                      <td className="py-2.5 px-5 font-medium text-white">{cat.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {cat.professionalsCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {cat.servicesCount}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                        {cat.requestsCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Row 4: Unified Activity Feed */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08]">
              <h2 className="font-display text-base font-bold text-white">
                Atividade Recente da Plataforma
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-6 font-semibold">Referência</th>
                    <th className="py-2.5 px-4 font-semibold">Evento</th>
                    <th className="py-2.5 px-4 font-semibold">Estado</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Montante</th>
                    <th className="py-2.5 px-6 font-semibold text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.overview.recentActivity.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-3 px-6 font-mono font-semibold text-sky-400">{ev.code}</td>
                      <td className="py-3 px-4 text-white">{ev.title}</td>
                      <td className="py-3 px-4 font-medium text-slate-300">{ev.status}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {ev.amountKz > 0 ? formatKz(ev.amountKz) : '—'}
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-slate-400 tabular-nums">
                        {new Date(ev.createdAt).toLocaleDateString('pt-PT')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COMISSÕES (DIÁRIO, SEMANAL, MENSAL E ANUAL) */}
      {tab === 'commissions' && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Relatório de Comissões — {PERIOD_META[commissionPeriod].label}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {PERIOD_META[commissionPeriod].subtitle} · Comissões sobre contratos e receitas de
                monetização da plataforma.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg self-start">
              {(['daily', 'weekly', 'monthly', 'annual'] as const).map((periodKey) => (
                <button
                  key={periodKey}
                  type="button"
                  onClick={() => {
                    setCommissionPeriod(periodKey);
                    setHoveredBucket(null);
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    commissionPeriod === periodKey
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {PERIOD_META[periodKey].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-slate-400">
                Total de Comissões ({PERIOD_META[commissionPeriod].label})
              </p>
              <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                {formatKz(activeCommissionReport.summary.totalCommissionKz)}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {activeCommissionReport.summary.transactionsCount} transações válidas
              </p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-slate-400">Comissões de Contratos</p>
              <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                {formatKz(activeCommissionReport.summary.contractCommissionKz)}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Taxa efetiva média: {activeCommissionReport.summary.effectiveRatePct}%
              </p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-slate-400">Planos, Destaques, Leads e Ads</p>
              <p className="font-mono text-2xl font-bold text-sky-400 mt-1 tabular-nums">
                {formatKz(activeCommissionReport.summary.monetizationKz)}
              </p>
              <p className="text-xs text-slate-500 mt-1">Receita direta de monetização</p>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5">
              <p className="text-xs text-slate-400">Volume Bruto no Período (GMV)</p>
              <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                {formatKz(activeCommissionReport.summary.grossGmvKz)}
              </p>
              <p className="text-xs text-slate-500 mt-1">Valor total de serviços contratados</p>
            </div>
          </div>

          {/* Interactive Stacked Column Chart */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-blue-500 inline-block" />
                  Comissões de Contratos
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-3 h-3 rounded-xs bg-sky-400 inline-block" />
                  Planos, Destaques e Publicidade
                </span>
              </div>
              <div className="text-xs font-mono text-slate-200 tabular-nums">
                {inspectedBucket ? (
                  <span>
                    <strong className="text-sky-400">{inspectedBucket.label}</strong>: Total{' '}
                    {formatKz(inspectedBucket.totalCommissionKz)} (Contratos{' '}
                    {formatKz(inspectedBucket.contractCommissionKz)} · Monetização{' '}
                    {formatKz(inspectedBucket.monetizationKz)})
                  </span>
                ) : (
                  <span className="text-slate-500">
                    Passe o cursor sobre uma coluna para ver os valores exatos
                  </span>
                )}
              </div>
            </div>

            <div className="h-56 pt-4 flex items-end gap-2 sm:gap-3 border-b border-white/[0.08] pb-2 overflow-x-auto">
              {activeCommissionReport.series.map((bucket) => {
                const totalHeightPct = Math.round(
                  (bucket.totalCommissionKz / maxSeriesValue) * 100,
                );
                const contractPct =
                  bucket.totalCommissionKz > 0
                    ? Math.round((bucket.contractCommissionKz / bucket.totalCommissionKz) * 100)
                    : 0;
                const monetizationPct = 100 - contractPct;
                const isSelected = hoveredBucket === bucket.key;

                return (
                  <div
                    key={bucket.key}
                    onMouseEnter={() => setHoveredBucket(bucket.key)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    className="flex-1 min-w-[42px] h-full flex flex-col justify-end items-center gap-2 cursor-pointer group"
                  >
                    <div className="w-full max-w-[44px] h-44 flex flex-col justify-end">
                      {bucket.totalCommissionKz > 0 ? (
                        <div
                          className={`w-full rounded-t-md overflow-hidden flex flex-col justify-end transition-opacity ${
                            isSelected
                              ? 'opacity-100 ring-2 ring-sky-400/60'
                              : 'opacity-90 group-hover:opacity-100'
                          }`}
                          style={{ height: `${Math.max(totalHeightPct, 6)}%` }}
                        >
                          {monetizationPct > 0 && (
                            <div
                              className="w-full bg-sky-400"
                              style={{ height: `${monetizationPct}%` }}
                            />
                          )}
                          {contractPct > 0 && (
                            <div
                              className="w-full bg-blue-600"
                              style={{ height: `${contractPct}%` }}
                            />
                          )}
                        </div>
                      ) : (
                        <div className="w-full h-1 bg-slate-800 rounded-full" />
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                      {bucket.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Breakdown Table */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-white">
                Detalhamento {PERIOD_META[commissionPeriod].label} de Comissões
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="py-3 px-6 font-semibold">Período</th>
                    <th className="py-3 px-4 font-semibold text-right">Transações</th>
                    <th className="py-3 px-4 font-semibold text-right">Volume Bruto (GMV)</th>
                    <th className="py-3 px-4 font-semibold text-right">Comissões Contratos</th>
                    <th className="py-3 px-4 font-semibold text-right">Planos / Destaques / Ads</th>
                    <th className="py-3 px-6 font-semibold text-right">Receita Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {[...activeCommissionReport.series].reverse().map((row) => (
                    <tr key={row.key} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-6 font-mono text-xs font-semibold text-white">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-400 tabular-nums">
                        {row.transactionsCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {formatKz(row.grossGmvKz)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-sky-400 tabular-nums">
                        {formatKz(row.contractCommissionKz)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {formatKz(row.monetizationKz)}
                      </td>
                      <td className="py-2.5 px-6 text-right font-mono text-xs font-bold text-emerald-400 tabular-nums">
                        {formatKz(row.totalCommissionKz)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[#0C1018] border-t border-white/[0.08] font-semibold text-white">
                  <tr>
                    <td className="py-3 px-6 text-xs">
                      Total ({PERIOD_META[commissionPeriod].subtitle})
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {activeCommissionReport.summary.transactionsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {formatKz(activeCommissionReport.summary.grossGmvKz)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-sky-400 tabular-nums">
                      {formatKz(activeCommissionReport.summary.contractCommissionKz)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {formatKz(activeCommissionReport.summary.monetizationKz)}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs font-bold text-emerald-400 tabular-nums">
                      {formatKz(activeCommissionReport.summary.totalCommissionKz)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Multi-Currency Breakdown */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-white">
                Comissões e Volume por Moeda (AOA · USD · EUR · BRL)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Receita consolidada de pagamentos em Angola e remessas da diáspora.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-6 font-semibold">Moeda</th>
                    <th className="py-2.5 px-4 font-semibold">Mercado</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Transações</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Volume na Moeda Nativa</th>
                    <th className="py-2.5 px-4 font-semibold text-right">GMV Consolidado</th>
                    <th className="py-2.5 px-6 font-semibold text-right">Comissões Retidas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.commissions.byCurrency.map((row) => {
                    const meta = CURRENCIES[row.currency] ?? CURRENCIES.AOA;
                    return (
                      <tr key={row.currency}>
                        <td className="py-3 px-6 font-mono font-bold text-white">
                          {row.currency} ({meta.symbol})
                        </td>
                        <td className="py-3 px-4 text-slate-400">{meta.regionHint}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{row.count}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-white tabular-nums">
                          {formatExactCurrency(row.nativeVolume, row.currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatKz(row.grossGmvKz)}
                        </td>
                        <td className="py-3 px-6 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                          {formatKz(row.commissionKz)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Plan Tier + Payment Provider */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08]">
                <h3 className="font-display text-base font-bold text-white">
                  Comissões por Plano Profissional
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Plano</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Profissionais</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Taxa Atual</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Comissões Geradas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.commissions.byPlanTier.map((row) => (
                    <tr key={row.tier}>
                      <td className="py-3 px-5 font-semibold text-white">
                        {TIER_LABELS[row.tier] ?? row.tier}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {row.professionalsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {(row.commissionRateBps / 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatKz(row.contractCommissionKz)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08]">
                <h3 className="font-display text-base font-bold text-white">
                  Receita por Canal de Pagamento
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0C1018] border-b border-white/[0.08] text-slate-400">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold">Adaptador</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Transações</th>
                    <th className="py-2.5 px-4 font-semibold text-right">GMV</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Comissões</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-slate-300">
                  {data.commissions.byProvider.map((row) => (
                    <tr key={row.provider}>
                      <td className="py-3 px-5 font-semibold text-white">
                        {PAYMENT_PROVIDER_LABELS[row.provider] ?? row.provider}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{row.count}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatKz(row.grossGmvKz)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                        {formatKz(row.commissionKz)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Commission Rate Settings */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendAction(
                {
                  action: 'update_commission',
                  defaultBps: Math.round(Number(defaultPct) * 100),
                  proBps: Math.round(Number(proPct) * 100),
                  enterpriseBps: Math.round(Number(entPct) * 100),
                },
                'Taxas de comissão atualizadas na plataforma.',
              );
            }}
            className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col md:flex-row md:items-end justify-between gap-4"
          >
            <div className="space-y-3 flex-1">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Configuração de Taxas de Comissão
                </h3>
                <p className="text-xs text-slate-400">
                  Alterar as taxas abaixo aplica-se imediatamente aos planos profissionais ativos.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-xl">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-300">
                    Plano Essencial (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="25"
                    value={defaultPct}
                    onChange={(e) => setDefaultPct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-300">
                    Plano Profissional (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="20"
                    value={proPct}
                    onChange={(e) => setProPct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-300">
                    Plano Empresa (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="15"
                    value={entPct}
                    onChange={(e) => setEntPct(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Guardar Taxas de Comissão
            </button>
          </form>

          {onOpenAiHub && (
            <div className="bg-gradient-to-br from-slate-900 via-blue-950/60 to-slate-900 border border-sky-500/35 text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-mono text-sky-400">
                  Automação IA · Keila, Convites Sociais &amp; Empregadores
                </p>
                <h3 className="font-display text-base font-bold">
                  Notificações da IA Keila e Partilha Automática de Convites
                </h3>
                <p className="text-xs text-slate-300 max-w-xl">
                  Inspecione todas as notificações automáticas geradas pela Keila para cada valor
                  taxado ou dispare o link de convite oficial nas 7 redes sociais.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAiHub('keila')}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Abrir IA Keila
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAiHub('social')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Convites Redes Sociais IA
                </button>
                {onOpenEmployers && (
                  <button
                    type="button"
                    onClick={onOpenEmployers}
                    className="px-4 py-2 text-xs font-semibold text-sky-200 bg-slate-900 border border-sky-500/40 hover:border-sky-400 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Radar Empregadores IA
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: VALIDAR PERFIS */}
      {tab === 'verifications' && (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] bg-[#0C1018] text-xs text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Profissional / Empresa</th>
                <th className="py-3 px-4 font-semibold">Especialidade</th>
                <th className="py-3 px-4 font-semibold">Localização</th>
                <th className="py-3 px-4 font-semibold">Plano / Comissão</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-slate-300">
              {data.professionals.map((pro) => (
                <tr key={pro.id}>
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-white">{pro.businessName}</p>
                    <p className="text-xs text-slate-400">
                      {pro.ownerName} · {pro.ownerEmail}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">{pro.categoryName}</td>
                  <td className="py-3.5 px-4 text-slate-400">
                    {PROVINCE_LABELS[pro.province] ?? pro.province}, {pro.municipality}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                    {pro.planTier.toUpperCase()} ({(pro.commissionRateBps / 100).toFixed(1)}%)
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold">
                    <span
                      className={
                        pro.verificationStatus === 'verified'
                          ? 'text-emerald-400'
                          : pro.verificationStatus === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }
                    >
                      {pro.verificationStatus === 'verified'
                        ? 'Validado'
                        : pro.verificationStatus === 'rejected'
                          ? 'Rejeitado'
                          : 'Pendente'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                    {pro.verificationStatus !== 'verified' && (
                      <button
                        type="button"
                        onClick={() =>
                          void sendAction(
                            {
                              action: 'verify_professional',
                              professionalId: pro.id,
                              status: 'verified',
                            },
                            `Perfil ${pro.businessName} validado.`,
                          )
                        }
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-md cursor-pointer"
                      >
                        Validar
                      </button>
                    )}
                    {pro.verificationStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() =>
                          void sendAction(
                            {
                              action: 'verify_professional',
                              professionalId: pro.id,
                              status: 'rejected',
                            },
                            `Perfil ${pro.businessName} rejeitado.`,
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-rose-300 border border-rose-500/40 hover:bg-rose-950/60 rounded-md cursor-pointer"
                      >
                        Rejeitar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: RECLAMAÇÕES */}
      {tab === 'disputes' && (
        <div className="space-y-4">
          {data.disputes.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhuma reclamação registada.</p>
          ) : (
            data.disputes.map((d) => (
              <div
                key={d.id}
                className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400">
                      <span className="font-mono font-semibold text-white">{d.disputeCode}</span> ·
                      Contrato <span className="font-mono text-sky-400">{d.contractCode}</span> ·
                      Aberta por {d.openedByName} · Profissional: {d.professionalName}
                    </p>
                    <h3 className="font-display text-lg font-bold text-white">{d.reason}</h3>
                    <p className="text-sm text-slate-300">{d.description}</p>
                  </div>
                  <div className="md:text-right shrink-0">
                    <p className="font-mono text-base font-bold text-white tabular-nums">
                      {formatKz(d.agreedPriceKz)}
                    </p>
                    <p className="text-xs font-semibold text-amber-400 mt-0.5">
                      {DISPUTE_STATUS_LABELS[d.status] ?? d.status}
                    </p>
                  </div>
                </div>

                {d.adminResolutionNotes && (
                  <p className="text-xs text-slate-300 bg-[#0C1018] p-3 rounded-lg border border-white/[0.08]">
                    Nota administrativa: {d.adminResolutionNotes}
                  </p>
                )}

                {['open', 'under_review'].includes(d.status) && (
                  <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      type="text"
                      value={resolutionNotes[d.id] ?? ''}
                      onChange={(e) =>
                        setResolutionNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      placeholder="Registe a fundamentação da decisão arbitral..."
                      className="flex-1 px-3 py-2 text-xs bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void sendAction(
                          {
                            action: 'resolve_dispute',
                            disputeId: d.id,
                            resolution: 'resolved_refund_client',
                            notes:
                              resolutionNotes[d.id] ||
                              'Reembolso aprovado após verificação administrativa.',
                          },
                          `Reclamação ${d.disputeCode} resolvida com reembolso ao cliente.`,
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Reembolsar Cliente
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void sendAction(
                          {
                            action: 'resolve_dispute',
                            disputeId: d.id,
                            resolution: 'resolved_release_pro',
                            notes:
                              resolutionNotes[d.id] ||
                              'Libertação de valor aprovada após comprovação de entrega.',
                          },
                          `Reclamação ${d.disputeCode} resolvida com libertação ao profissional.`,
                        )
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Libertar ao Profissional
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: PAGAMENTOS */}
      {tab === 'payments' && (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] bg-[#0C1018] text-xs text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Referência</th>
                <th className="py-3 px-4 font-semibold">Tipo / Canal</th>
                <th className="py-3 px-4 font-semibold">Pagador</th>
                <th className="py-3 px-4 font-semibold text-right">Bruto</th>
                <th className="py-3 px-4 font-semibold text-right">Comissão</th>
                <th className="py-3 px-4 font-semibold">Data</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold text-right">Controlo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-slate-300">
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-mono text-xs text-sky-400">{p.transactionRef}</td>
                  <td className="py-3 px-4">
                    <p className="text-xs font-semibold text-white">
                      {PAYMENT_TYPE_LABELS[p.paymentType] ?? p.paymentType}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {PAYMENT_PROVIDER_LABELS[p.provider] ?? p.provider}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs">{p.payerName}</td>
                  <td className="py-3 px-4 font-mono text-xs text-right tabular-nums text-white">
                    <div>{formatKz(p.grossAmountKz)}</div>
                    {p.currency && p.currency !== 'AOA' && p.originalAmount > 0 && (
                      <div className="text-[11px] text-sky-400 font-semibold">
                        {formatExactCurrency(p.originalAmount, p.currency as CurrencyCode)}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-right text-emerald-400 tabular-nums">
                    {formatKz(p.commissionAmountKz)}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-400 tabular-nums">
                    {new Date(p.createdAt).toLocaleDateString('pt-PT')}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-white">{p.status}</td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {p.status === 'captured' && p.paymentType === 'contract_escrow' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void sendAction(
                              { action: 'control_payment', paymentId: p.id, nextStatus: 'released' },
                              `Pagamento ${p.transactionRef} libertado.`,
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium text-emerald-300 border border-emerald-500/40 rounded cursor-pointer"
                        >
                          Libertar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void sendAction(
                              { action: 'control_payment', paymentId: p.id, nextStatus: 'refunded' },
                              `Pagamento ${p.transactionRef} reembolsado.`,
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium text-rose-300 border border-rose-500/40 rounded cursor-pointer"
                        >
                          Reembolsar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 6: CONTAS E FRAUDE */}
      {tab === 'users' && (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/[0.08] bg-[#0C1018] text-xs text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Utilizador</th>
                <th className="py-3 px-4 font-semibold">Perfil</th>
                <th className="py-3 px-4 font-semibold">Plano de Acesso</th>
                <th className="py-3 px-4 font-semibold">Estado</th>
                <th className="py-3 px-4 font-semibold">Motivo de bloqueio</th>
                <th className="py-3 px-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-slate-300">
              {data.users.map((u) => {
                const isPlanActive =
                  u.role === 'admin' ||
                  (u.registrationCompleted && u.accessPlanStatus === 'active');
                return (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-white">{u.fullName}</p>
                      <p className="text-xs text-slate-400">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs uppercase font-mono text-slate-400">
                      {u.role}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className={isPlanActive ? 'font-semibold text-sky-400' : 'text-amber-400 font-semibold'}>
                        {u.accessPlanTier
                          ? (ACCESS_PLAN_LABELS[u.accessPlanTier] ?? u.accessPlanTier)
                          : 'Aguarda pagamento'}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {u.role === 'admin'
                          ? 'Acesso permanente'
                          : isPlanActive && u.accessPlanExpiresAt
                            ? `Válido até ${new Date(u.accessPlanExpiresAt).toLocaleDateString('pt-PT')}`
                            : 'Sem plano ativo'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <div>
                        {u.isBlocked ? (
                          <span className="text-rose-400">Bloqueada</span>
                        ) : isPlanActive ? (
                          <span className="text-emerald-400">Ativa</span>
                        ) : (
                          <span className="text-amber-400">Pendente</span>
                        )}
                      </div>
                      {(u.fraudStrikes ?? 0) > 0 && (
                        <p className="font-mono text-[11px] text-amber-400 mt-0.5">
                          Infrações: {u.fraudStrikes}/3
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {u.isBlocked ? (
                        <span className="text-xs text-slate-300">{u.blockReason}</span>
                      ) : u.role !== 'admin' ? (
                        <input
                          type="text"
                          value={blockReasons[u.id] ?? ''}
                          onChange={(e) =>
                            setBlockReasons((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                          placeholder="Motivo (ex: suspeita de fraude)"
                          className="w-full max-w-xs px-2.5 py-1.5 text-xs bg-[#0C1018] border border-white/[0.1] rounded text-slate-100 placeholder:text-slate-500"
                        />
                      ) : (
                        <span className="text-xs text-slate-500">Administrador principal</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {u.role !== 'admin' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void sendAction(
                                {
                                  action: 'manage_user_access',
                                  userId: u.id,
                                  accessPlanStatus: isPlanActive ? 'expired' : 'active',
                                  accessPlanTier: isPlanActive
                                    ? undefined
                                    : u.role === 'candidate'
                                      ? 'access_candidate'
                                      : u.role === 'professional'
                                        ? 'access_pro'
                                        : 'access_client',
                                },
                                isPlanActive
                                  ? `Plano de acesso de ${u.fullName} revogado.`
                                  : `Plano de acesso (30d) ativado para ${u.fullName}.`,
                              )
                            }
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                              isPlanActive
                                ? 'text-amber-300 border border-amber-500/40 hover:bg-amber-950/60'
                                : 'text-sky-300 border border-sky-500/40 hover:bg-sky-950/60'
                            }`}
                          >
                            {isPlanActive ? 'Revogar Plano' : 'Ativar Plano (30d)'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void sendAction(
                                {
                                  action: 'toggle_block_user',
                                  userId: u.id,
                                  isBlocked: !u.isBlocked,
                                  blockReason: blockReasons[u.id] || 'Atividade fraudulenta detetada.',
                                },
                                u.isBlocked
                                  ? `Conta ${u.fullName} desbloqueada.`
                                  : `Conta ${u.fullName} bloqueada por segurança.`,
                              )
                            }
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                              u.isBlocked
                                ? 'text-emerald-300 border border-emerald-500/40 hover:bg-emerald-950/60'
                                : 'text-white bg-rose-600 hover:bg-rose-500'
                            }`}
                          >
                            {u.isBlocked ? 'Desbloquear' : 'Bloquear Conta'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
