'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import { PAYMENT_TYPE_LABELS } from '@/src/lib/locations.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import type {
  CommissionNotificationItem,
  SocialInviteCampaignItem,
  SocialNetworkPostItem,
} from '@/src/types/marketplace.ts';

interface AiAutomationsHubProps {
  initialTab?: 'keila' | 'social';
  onNotify: (msg: string) => void;
  onRefreshUnread: () => Promise<void>;
}

interface KeilaSummary {
  totalCommissionTaxedKz: number;
  totalGrossProcessedKz: number;
  notificationsCount: number;
  isAdminScope: boolean;
  activeRates: {
    freePct: number;
    proPct: number;
    enterprisePct: number;
  };
}

function buildDirectShareHref(post: SocialNetworkPostItem, inviteUrl: string): string {
  const fullText = `${post.copy}\n\n${post.hashtags.join(' ')}`.trim();
  switch (post.network) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodeURIComponent(fullText)}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteUrl)}&quote=${encodeURIComponent(fullText)}`;
    case 'linkedin':
      return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(inviteUrl)}`;
    case 'x':
      return `https://twitter.com/intent/tweet?text=${encodeURIComponent(fullText.slice(0, 275))}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(post.copy)}`;
    case 'instagram':
      return 'https://www.instagram.com/';
    case 'tiktok':
      return 'https://www.tiktok.com/upload';
    default:
      return inviteUrl;
  }
}

export function AiAutomationsHub({
  initialTab = 'keila',
  onNotify,
  onRefreshUnread,
}: AiAutomationsHubProps) {
  const { formatPrice } = useCurrency();
  const [activeTab, setActiveTab] = useState<'keila' | 'social'>(initialTab);

  // Keila state
  const [notifications, setNotifications] = useState<CommissionNotificationItem[]>([]);
  const [keilaUnread, setKeilaUnread] = useState(0);
  const [keilaSummary, setKeilaSummary] = useState<KeilaSummary | null>(null);
  const [keilaLoading, setKeilaLoading] = useState(true);
  const [keilaError, setKeilaError] = useState<string | null>(null);
  const [keilaQuestion, setKeilaQuestion] = useState('');
  const [keilaAnswer, setKeilaAnswer] = useState<string | null>(null);
  const [keilaBusy, setKeilaBusy] = useState(false);

  // Social Invite AI state
  const [inviteCode, setInviteCode] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [campaigns, setCampaigns] = useState<SocialInviteCampaignItem[]>([]);
  const [socialTotals, setSocialTotals] = useState({
    totalDispatches: 0,
    totalClicks: 0,
    activeAutoCampaigns: 0,
  });
  const [socialLoading, setSocialLoading] = useState(true);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [targetAudience, setTargetAudience] = useState<
    'all' | 'clients' | 'professionals' | 'diaspora'
  >('all');
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'on_new_service'>('daily');
  const [autoShareEnabled, setAutoShareEnabled] = useState(true);
  const [customAngle, setCustomAngle] = useState('');
  const [generatingSocial, setGeneratingSocial] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) setActiveTab(initialTab);
    });
    return () => {
      active = false;
    };
  }, [initialTab]);

  const loadKeila = useCallback(async () => {
    try {
      const res = await authFetch('/api/ai/keila');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar notificações da Keila.');
      setNotifications(data.notifications ?? []);
      setKeilaUnread(data.unreadCount ?? 0);
      setKeilaSummary(data.summary ?? null);
      setKeilaError(null);
    } catch (err: unknown) {
      setKeilaError(err instanceof Error ? err.message : 'Erro ao carregar IA Keila.');
    } finally {
      setKeilaLoading(false);
    }
  }, []);

  const loadSocial = useCallback(async () => {
    try {
      const res = await authFetch('/api/ai/social-share');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar divulgação automática.');
      setInviteCode(data.inviteCode ?? '');
      setInviteUrl(data.inviteUrl ?? '');
      setWebhookConfigured(Boolean(data.webhookConfigured));
      setCampaigns(data.campaigns ?? []);
      setSocialTotals(
        data.totals ?? { totalDispatches: 0, totalClicks: 0, activeAutoCampaigns: 0 },
      );
      if (data.campaigns?.[0]) {
        setTargetAudience(data.campaigns[0].targetAudience);
        setCadence(data.campaigns[0].cadence);
        setAutoShareEnabled(Boolean(data.campaigns[0].autoShareEnabled));
      }
      setSocialError(null);
    } catch (err: unknown) {
      setSocialError(err instanceof Error ? err.message : 'Erro ao carregar partilha social.');
    } finally {
      setSocialLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [kRes, sRes] = await Promise.all([
          authFetch('/api/ai/keila'),
          authFetch('/api/ai/social-share'),
        ]);
        const [kData, sData] = await Promise.all([kRes.json(), sRes.json()]);
        if (!active) return;

        if (kRes.ok) {
          setNotifications(kData.notifications ?? []);
          setKeilaUnread(kData.unreadCount ?? 0);
          setKeilaSummary(kData.summary ?? null);
          setKeilaError(null);
        } else {
          setKeilaError(kData.error || 'Erro ao carregar alertas da Keila.');
        }

        if (sRes.ok) {
          setInviteCode(sData.inviteCode ?? '');
          setInviteUrl(sData.inviteUrl ?? '');
          setWebhookConfigured(Boolean(sData.webhookConfigured));
          setCampaigns(sData.campaigns ?? []);
          setSocialTotals(
            sData.totals ?? { totalDispatches: 0, totalClicks: 0, activeAutoCampaigns: 0 },
          );
          if (sData.campaigns?.[0]) {
            setTargetAudience(sData.campaigns[0].targetAudience);
            setCadence(sData.campaigns[0].cadence);
            setAutoShareEnabled(Boolean(sData.campaigns[0].autoShareEnabled));
          }
          setSocialError(null);
        } else {
          setSocialError(sData.error || 'Erro ao carregar campanhas sociais.');
        }
      } catch {
        if (!active) return;
        setKeilaError('Não foi possível sincronizar o painel de IA.');
      } finally {
        if (active) {
          setKeilaLoading(false);
          setSocialLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleMarkRead = async (notificationId?: number) => {
    try {
      const res = await authFetch('/api/ai/keila', {
        method: 'PATCH',
        body: JSON.stringify(notificationId ? { notificationId } : { markAll: true }),
      });
      if (res.ok) {
        await Promise.all([loadKeila(), onRefreshUnread()]);
        if (!notificationId) onNotify('Todos os alertas da IA Keila foram marcados como lidos.');
      }
    } catch {
      // ignore transient error
    }
  };

  const handleAskKeila = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keilaQuestion.trim()) return;
    setKeilaBusy(true);
    setKeilaError(null);
    try {
      const res = await authFetch('/api/ai/keila', {
        method: 'POST',
        body: JSON.stringify({ action: 'ask', question: keilaQuestion.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao consultar a IA Keila.');
      setKeilaAnswer(data.answer);
      setKeilaQuestion('');
    } catch (err: unknown) {
      setKeilaError(err instanceof Error ? err.message : 'Erro ao consultar a Keila.');
    } finally {
      setKeilaBusy(false);
    }
  };

  const handleAuditLatest = async () => {
    setKeilaBusy(true);
    setKeilaError(null);
    try {
      const res = await authFetch('/api/ai/keila', {
        method: 'POST',
        body: JSON.stringify({ action: 'audit_latest' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha na auditoria da IA Keila.');
      setKeilaAnswer(data.answer);
      onNotify('A IA Keila concluiu a auditoria das comissões taxadas.');
    } catch (err: unknown) {
      setKeilaError(err instanceof Error ? err.message : 'Erro na auditoria da Keila.');
    } finally {
      setKeilaBusy(false);
    }
  };

  const handleGenerateAndDispatchSocial = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingSocial(true);
    setSocialError(null);
    try {
      const res = await authFetch('/api/ai/social-share', {
        method: 'POST',
        body: JSON.stringify({
          action: 'generate_and_dispatch',
          targetAudience,
          cadence,
          autoShareEnabled,
          customAngle: customAngle.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar campanha social automática.');
      await loadSocial();
      onNotify(
        'Convites gerados e disparados pela IA para as 7 redes sociais (WhatsApp, Facebook, Instagram, LinkedIn, X, TikTok e Telegram).',
      );
    } catch (err: unknown) {
      setSocialError(err instanceof Error ? err.message : 'Erro na IA de partilha social.');
    } finally {
      setGeneratingSocial(false);
    }
  };

  const handleToggleAutoShare = async (campaignId: number, nextEnabled: boolean) => {
    setSocialError(null);
    try {
      const res = await authFetch('/api/ai/social-share', {
        method: 'POST',
        body: JSON.stringify({
          action: 'toggle_auto',
          campaignId,
          autoShareEnabled: nextEnabled,
          cadence,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar estado automático.');
      setAutoShareEnabled(nextEnabled);
      await loadSocial();
      onNotify(
        nextEnabled
          ? 'Partilha automática de convites ativada nas redes sociais.'
          : 'Partilha automática pausada.',
      );
    } catch (err: unknown) {
      setSocialError(err instanceof Error ? err.message : 'Erro ao atualizar partilha automática.');
    }
  };

  const handleRecordShareClick = async (campaignId: number, networkLabel: string) => {
    try {
      await authFetch('/api/ai/social-share', {
        method: 'POST',
        body: JSON.stringify({ action: 'record_dispatch', campaignId, networksCount: 1 }),
      });
      await loadSocial();
      onNotify(`Partilha do link de convite registada para ${networkLabel}.`);
    } catch {
      // non-blocking
    }
  };

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copiado para a área de transferência.`);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2400);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione o texto manualmente.');
    }
  };

  const primaryCampaign = campaigns[0] ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-400">
            Inteligência Artificial Vagas de emprego
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1 tracking-tight">
            IA Keila (Comissões) &amp; Convites nas Redes Sociais
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Audite todas as taxas de comissão notificadas pela Keila e ative a distribuição
            automática do seu link de convite nas redes sociais.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadKeila();
            void loadSocial();
            void onRefreshUnread();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#10151F] border border-white/[0.1] hover:border-white/[0.2] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Atualizar
        </button>
      </div>

      {/* Primary Switcher */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg">
        <button
          type="button"
          onClick={() => setActiveTab('keila')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'keila'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          IA Keila · Comissões {keilaUnread > 0 ? `(${keilaUnread})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('social')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'social'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          IA de Convites nas Redes Sociais
        </button>
      </div>

      {/* TAB 1: IA KEILA */}
      {activeTab === 'keila' && (
        <div className="space-y-6">
          {keilaError && (
            <div className="p-4 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-xl">
              {keilaError}
            </div>
          )}

          {/* Hairline 4-Column KPI Strip */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Comissões Taxadas (Keila)</p>
              <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                {formatPrice(keilaSummary?.totalCommissionTaxedKz ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {keilaSummary?.notificationsCount ?? 0} notificações auditadas
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Volume Bruto Processado</p>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                {formatPrice(keilaSummary?.totalGrossProcessedKz ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {keilaSummary?.isAdminScope ? 'Visão global da plataforma' : 'Movimentos da sua conta'}
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Taxas de Comissão Vigentes</p>
              <p className="font-mono text-lg font-semibold text-sky-400 tabular-nums">
                {keilaSummary?.activeRates.freePct ?? 10}% · {keilaSummary?.activeRates.proPct ?? 6}%
                · {keilaSummary?.activeRates.enterprisePct ?? 4}%
              </p>
              <p className="text-[11px] text-slate-500">Essencial · Profissional · Empresa</p>
            </div>
            <div className="p-5 space-y-1">
              <p className="text-xs text-slate-400">Alertas por Ler</p>
              <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                {keilaUnread}
              </p>
              <p className="text-[11px] text-slate-500">Atualizado em cada pagamento</p>
            </div>
          </div>

          {/* Interactive Keila Assistant */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                  Keila · Assistente IA de Comissões
                </p>
                <h2 className="font-display text-lg font-bold text-white mt-0.5">
                  Auditoria e Esclarecimento de Valores Taxados
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Peça à Keila um resumo imediato das taxas retidas ou pergunte sobre qualquer
                  transação em Kz, USD, EUR ou BRL.
                </p>
              </div>
              <button
                type="button"
                disabled={keilaBusy}
                onClick={() => void handleAuditLatest()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {keilaBusy ? 'Keila a analisar...' : 'Resumo Executivo da Keila'}
              </button>
            </div>

            <form onSubmit={handleAskKeila} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={keilaQuestion}
                onChange={(e) => setKeilaQuestion(e.target.value)}
                placeholder="Ex: Keila, quanto foi taxado de comissão nas últimas operações e qual a taxa média?"
                className="flex-1 px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={keilaBusy || keilaQuestion.trim().length < 3}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Perguntar à Keila
              </button>
            </form>

            {keilaAnswer && (
              <div className="p-4 bg-[#0C1018] border border-blue-500/30 rounded-lg space-y-2">
                <p className="text-xs font-mono uppercase tracking-[0.1em] text-sky-400">
                  Resposta da IA Keila
                </p>
                <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {keilaAnswer}
                </div>
              </div>
            )}
          </div>

          {/* Commission Notifications Feed */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">
                  Notificações Automáticas de Comissões Taxadas ({notifications.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Cada contrato pago, subscrição, destaque ou anúncio gera um registo auditado pela
                  Keila.
                </p>
              </div>
              {keilaUnread > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkRead()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 border border-white/[0.12] hover:border-white/[0.24] rounded-lg cursor-pointer self-start"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Marcar todas como lidas
                </button>
              )}
            </div>

            {keilaLoading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-20 bg-white/[0.04] rounded-lg animate-pulse" />
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-white">
                  Ainda não existem comissões taxadas para esta conta.
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Assim que um contrato for pago em garantia, concluído ou um plano profissional
                  ativado, a IA Keila publicará aqui o detalhamento completo da comissão.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`p-5 sm:px-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ${
                      item.isRead ? 'bg-transparent' : 'bg-blue-600/[0.06]'
                    }`}
                  >
                    <div className="space-y-1.5 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                        <span className="font-semibold text-sky-400">Keila</span>
                        <span>·</span>
                        <span className="font-mono font-semibold text-white">
                          {item.transactionRef}
                        </span>
                        {item.contractCode && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-slate-300">{item.contractCode}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{PAYMENT_TYPE_LABELS[item.paymentType] ?? item.paymentType}</span>
                        <span>·</span>
                        <span className="font-mono font-semibold text-slate-200">
                          {item.currency}
                        </span>
                        <span>·</span>
                        <span className="font-mono">
                          {new Date(item.createdAt).toLocaleDateString('pt-PT')}
                        </span>
                      </div>

                      <p className="text-sm text-slate-300 leading-relaxed">{item.keilaMessage}</p>
                    </div>

                    <div className="lg:text-right shrink-0 space-y-1 font-mono tabular-nums">
                      <p className="text-[11px] text-slate-400">
                        Taxa {(item.commissionRateBps / 100).toFixed(1)}% · Bruto{' '}
                        {formatPrice(item.grossAmountKz)}
                      </p>
                      <p className="text-sm font-bold text-emerald-400">
                        Comissão: {formatPrice(item.commissionAmountKz)}
                      </p>
                      {item.professionalNetKz > 0 && (
                        <p className="text-[11px] text-slate-400">
                          Líquido profissional: {formatPrice(item.professionalNetKz)}
                        </p>
                      )}
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(item.id)}
                          className="mt-1 inline-flex items-center gap-1 font-sans text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Marcar lida
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: IA DE PARTILHA AUTOMÁTICA DE CONVITES */}
      {activeTab === 'social' && (
        <div className="space-y-6">
          {socialError && (
            <div className="p-4 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-xl">
              {socialError}
            </div>
          )}

          {/* Top Link & Live Metrics Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-4">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                  Link de Convite Rastreável Vagas de emprego
                </p>
                <h2 className="font-display text-lg font-bold text-white">
                  Partilha Automática em Todas as Redes Sociais
                </h2>
                <p className="text-xs text-slate-400">
                  A IA adapta e dispara este convite para WhatsApp, Facebook, Instagram, LinkedIn,
                  X, TikTok e Telegram, contabilizando cliques e partilhas em tempo real.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl || 'A gerar link de convite...'}
                  aria-label="Link pessoal de convite"
                  className="flex-1 px-3.5 py-2.5 text-xs font-mono text-slate-100 bg-[#0C1018] border border-white/[0.1] rounded-lg"
                />
                <button
                  type="button"
                  disabled={!inviteUrl}
                  onClick={() => void copyText(inviteUrl, 'invite-url', 'Link de convite')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {copiedKey === 'invite-url' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar Link
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                <span>
                  Código de convite:{' '}
                  <strong className="font-mono text-white">{inviteCode || '—'}</strong>
                </span>
                <span>
                  {webhookConfigured
                    ? 'Conector automático externo (Webhook): Ativo'
                    : 'Modo de disparo multicanal IA + links diretos pronto'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#10151F] border border-white/[0.08] rounded-xl grid grid-cols-2 divide-x divide-y divide-white/[0.06] overflow-hidden">
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-400">Redes Cobertas</p>
                <p className="font-mono text-2xl font-semibold text-white tabular-nums">7</p>
                <p className="text-[11px] text-slate-500">WA · FB · IG · LI · X · TT · TG</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-400">Partilhas Disparadas</p>
                <p className="font-mono text-2xl font-semibold text-sky-400 tabular-nums">
                  {socialTotals.totalDispatches}
                </p>
                <p className="text-[11px] text-slate-500">Registo auditado</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-400">Cliques no Convite</p>
                <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                  {socialTotals.totalClicks}
                </p>
                <p className="text-[11px] text-slate-500">Visitas via link</p>
              </div>
              <div className="p-5 space-y-1">
                <p className="text-xs text-slate-400">Automação</p>
                <p
                  className={`font-mono text-lg font-semibold ${
                    primaryCampaign?.autoShareEnabled ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {primaryCampaign?.autoShareEnabled ? 'Ativa' : 'Em espera'}
                </p>
                {primaryCampaign && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleAutoShare(
                        primaryCampaign.id,
                        !primaryCampaign.autoShareEnabled,
                      )
                    }
                    className="text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    {primaryCampaign.autoShareEnabled ? 'Pausar automação' : 'Ativar automação'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Campaign Generator */}
          <form
            onSubmit={handleGenerateAndDispatchSocial}
            className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5"
          >
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Configurar IA de Partilha Automática de Convites
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                A IA cria textos nativos com o seu link de convite para todas as 7 redes sociais e
                mantém o agendamento automático ativo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Público-alvo</label>
                <select
                  value={targetAudience}
                  onChange={(e) =>
                    setTargetAudience(
                      e.target.value as 'all' | 'clients' | 'professionals' | 'diaspora',
                    )
                  }
                  className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="all" className="bg-[#0C1018]">Angola e Diáspora (Geral)</option>
                  <option value="clients" className="bg-[#0C1018]">Clientes à procura de serviços</option>
                  <option value="professionals" className="bg-[#0C1018]">Profissionais e Empresas</option>
                  <option value="diaspora" className="bg-[#0C1018]">Diáspora (EUR · USD · BRL)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Frequência Automática
                </label>
                <select
                  value={cadence}
                  onChange={(e) =>
                    setCadence(e.target.value as 'daily' | 'weekly' | 'on_new_service')
                  }
                  className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="daily" className="bg-[#0C1018]">Diária (partilha contínua)</option>
                  <option value="weekly" className="bg-[#0C1018]">Semanal (resumo de destaque)</option>
                  <option value="on_new_service" className="bg-[#0C1018]">Sempre que publicar serviço</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Foco da campanha (opcional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={customAngle}
                  onChange={(e) => setCustomAngle(e.target.value)}
                  placeholder="Ex: Destacar eletricistas verificados e pagamento via MB WAY / PIX"
                  className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-white/[0.07]">
              <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoShareEnabled}
                  onChange={(e) => setAutoShareEnabled(e.target.checked)}
                  className="rounded border-white/[0.2] bg-[#0C1018] text-blue-600"
                />
                <span>
                  Manter <strong className="text-white">partilha automática ativa</strong> em todas
                  as 7 redes sociais
                </span>
              </label>

              <button
                type="submit"
                disabled={generatingSocial}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generatingSocial
                  ? 'IA a gerar e disparar para as 7 redes...'
                  : 'Gerar & Disparar Convites em Todas as Redes'}
              </button>
            </div>
          </form>

          {/* 7 Social Network Dispatched Posts Grid */}
          {socialLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-56 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : !primaryCampaign || primaryCampaign.posts.length === 0 ? (
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-2">
              <p className="font-display text-base font-bold text-white">
                Pronto para ativar a divulgação automática em todas as redes sociais
              </p>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Clique em &quot;Gerar &amp; Disparar Convites em Todas as Redes&quot; acima para que
                a IA prepare e dispare o seu link de convite personalizado para WhatsApp, Facebook,
                Instagram, LinkedIn, X, TikTok e Telegram.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Publicações Preparadas e Disparadas pela IA (7 Redes Sociais)
                </h3>
                <p className="text-xs text-slate-400">
                  Último disparo automático:{' '}
                  {primaryCampaign.lastDispatchedAt
                    ? new Date(primaryCampaign.lastDispatchedAt).toLocaleString('pt-PT')
                    : 'Agora'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {primaryCampaign.posts.map((post, idx) => {
                  const fullCopy = `${post.copy}\n\n${post.hashtags.join(' ')}`.trim();
                  const shareHref = buildDirectShareHref(post, primaryCampaign.inviteUrl);
                  const isDirectIntent = !['instagram', 'tiktok'].includes(post.network);

                  return (
                    <motion.article
                      key={post.network}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.03 }}
                      className="bg-[#10151F] border border-white/[0.08] hover:border-white/[0.16] rounded-xl p-5 flex flex-col justify-between space-y-4 transition-colors"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-display font-bold text-white text-sm">
                            {post.networkLabel}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-emerald-400">
                            {primaryCampaign.autoShareEnabled ? 'Auto Ativo' : 'Pronto'}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-sky-400">{post.headline}</p>

                        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line bg-[#0C1018] border border-white/[0.07] rounded-lg p-3">
                          {post.copy}
                        </p>

                        <p className="text-[11px] font-mono text-slate-400 break-words">
                          {post.hashtags.join(' ')}
                        </p>

                        <p className="text-[11px] text-slate-500">
                          Janela sugerida: {post.bestTimeHint}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              fullCopy,
                              `post-${post.network}`,
                              `Texto para ${post.networkLabel}`,
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-white/[0.12] hover:border-white/[0.24] rounded-lg cursor-pointer"
                        >
                          {copiedKey === `post-${post.network}` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copiar
                            </>
                          )}
                        </button>

                        <a
                          href={shareHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            void handleRecordShareClick(primaryCampaign.id, post.networkLabel)
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {isDirectIntent ? 'Partilhar' : 'Abrir App'}
                        </a>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
