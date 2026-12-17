'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  CONTRACT_STATUS_LABELS,
  formatKz,
  PAYMENT_PROVIDER_LABELS,
  PROPOSAL_STATUS_LABELS,
  PROVINCE_LABELS,
  REQUEST_STATUS_LABELS,
} from '@/src/lib/locations.ts';
import {
  CURRENCIES,
  CURRENCY_LIST,
  formatAmountFromKz,
  formatExactCurrency,
  getDefaultProviderForCurrency,
  getProvidersForCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from '@/src/lib/currencies.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import { PaymentSettingsPanel } from './PaymentSettingsPanel.tsx';
import type {
  ClientRequestItem,
  ContractItem,
  UserPaymentMethodItem,
  UserPaymentPreferencesItem,
} from '@/src/types/marketplace.ts';

interface ClientPortalProps {
  onOpenNewRequest: () => void;
  onStartChat: (peerUserId: number, peerName: string) => void;
  onNotify: (msg: string) => void;
}

export function ClientPortal({
  onOpenNewRequest,
  onStartChat,
  onNotify,
}: ClientPortalProps) {
  const { currency: displayCurrency, formatPrice } = useCurrency();
  const [activeTab, setActiveTab] = useState<'requests' | 'contracts' | 'payments'>('requests');
  const [requests, setRequests] = useState<ClientRequestItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [paymentPrefs, setPaymentPrefs] = useState<UserPaymentPreferencesItem | null>(null);
  const [savedMethods, setSavedMethods] = useState<UserPaymentMethodItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Payment checkout state
  const [payingContract, setPayingContract] = useState<ContractItem | null>(null);
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>('AOA');
  const [provider, setProvider] = useState<PaymentProviderId>('multicaixa_express');
  const [phoneNumber, setPhoneNumber] = useState('');

  // Review state
  const [reviewingContract, setReviewingContract] = useState<ContractItem | null>(null);
  const [rating, setRating] = useState(5);
  const [punctualityRating, setPunctualityRating] = useState(5);
  const [qualityRating, setQualityRating] = useState(5);
  const [comment, setComment] = useState('');

  // Dispute state
  const [disputeContract, setDisputeContract] = useState<ContractItem | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeDesc, setDisputeDesc] = useState('');

  // Escrow Release PIN confirmation state
  const [confirmingContract, setConfirmingContract] = useState<ContractItem | null>(null);
  const [releasePinInput, setReleasePinInput] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [reqRes, ctrRes, payRes] = await Promise.all([
        authFetch('/api/requests'),
        authFetch('/api/contracts'),
        authFetch('/api/payment-settings'),
      ]);
      const reqData = await reqRes.json();
      const ctrData = await ctrRes.json();
      const payData = payRes.ok ? await payRes.json() : null;

      if (!reqRes.ok) throw new Error(reqData.error || 'Erro ao carregar pedidos');
      if (!ctrRes.ok) throw new Error(ctrData.error || 'Erro ao carregar contratos');

      setRequests(reqData.myRequests ?? []);
      setContracts(
        (ctrData.contracts ?? []).filter((c: ContractItem) => c.viewerRole === 'client'),
      );
      if (payData?.preferences) {
        setPaymentPrefs(payData.preferences);
        setSavedMethods(payData.methods ?? []);
      }
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar área de cliente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [reqRes, ctrRes, payRes] = await Promise.all([
          authFetch('/api/requests'),
          authFetch('/api/contracts'),
          authFetch('/api/payment-settings'),
        ]);
        const reqData = await reqRes.json();
        const ctrData = await ctrRes.json();
        const payData = payRes.ok ? await payRes.json() : null;
        if (!active) return;
        if (!reqRes.ok) throw new Error(reqData.error || 'Erro ao carregar pedidos');
        if (!ctrRes.ok) throw new Error(ctrData.error || 'Erro ao carregar contratos');

        setRequests(reqData.myRequests ?? []);
        setContracts(
          (ctrData.contracts ?? []).filter((c: ContractItem) => c.viewerRole === 'client'),
        );
        if (payData?.preferences) {
          setPaymentPrefs(payData.preferences);
          setSavedMethods(payData.methods ?? []);
        }
        setError(null);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar área de cliente.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleProposalDecision = async (proposalId: number, action: 'accept' | 'reject') => {
    setBusyId(`prop-${proposalId}`);
    try {
      const res = await authFetch('/api/proposals', {
        method: 'PATCH',
        body: JSON.stringify({ proposalId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao processar proposta');

      if (action === 'accept') {
        onNotify(`Proposta aceite. Contrato ${data.contract?.contractCode ?? ''} criado.`);
        setActiveTab('contracts');
      } else {
        onNotify('Proposta recusada.');
      }
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro na operação.');
    } finally {
      setBusyId(null);
    }
  };

  const applyCurrencyDefaults = (nextCur: CurrencyCode) => {
    setPayCurrency(nextCur);
    const matchingMethods = savedMethods.filter(
      (m) => m.isActive && m.currency === nextCur && m.usageScope !== 'payout',
    );
    const preferredMethod = matchingMethods.find((m) => m.isDefault) ?? matchingMethods[0] ?? null;

    if (preferredMethod && isProviderSupportedForCurrency(preferredMethod.provider, nextCur)) {
      setProvider(preferredMethod.provider);
      setPhoneNumber(preferredMethod.accountReference);
      return;
    }

    if (
      paymentPrefs &&
      paymentPrefs.preferredCurrency === nextCur &&
      isProviderSupportedForCurrency(paymentPrefs.defaultProvider, nextCur)
    ) {
      setProvider(paymentPrefs.defaultProvider);
      setPhoneNumber('');
      return;
    }

    setProvider(getDefaultProviderForCurrency(nextCur));
    setPhoneNumber('');
  };

  const openCheckoutModal = (ctr: ContractItem) => {
    const initialCur = paymentPrefs?.preferredCurrency ?? displayCurrency;
    applyCurrencyDefaults(initialCur);
    setPayingContract(ctr);
  };

  const handleSelectPayCurrency = (nextCur: CurrencyCode) => {
    applyCurrencyDefaults(nextCur);
  };

  const handlePayEscrow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingContract) return;
    setBusyId(`pay-${payingContract.id}`);
    try {
      const res = await authFetch('/api/contracts', {
        method: 'PATCH',
        body: JSON.stringify({
          contractId: payingContract.id,
          action: 'pay_escrow',
          currency: payCurrency,
          provider,
          phoneNumber: phoneNumber.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha no pagamento');
      const ratePct = data.commissionRateBps
        ? (data.commissionRateBps / 100).toFixed(1)
        : (payingContract.commissionRateBps / 100).toFixed(1);
      onNotify(
        `Pagamento em garantia confirmado em ${data.currency ?? payCurrency} (${data.transactionRef}).${
          data.completionPin
            ? ` PIN de Libertação gerado: ${data.completionPin} (guarde até validar a entrega).`
            : ''
        } A IA Keila notificou a comissão de ${ratePct}%.`,
      );
      setPayingContract(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao processar pagamento.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingContract) return;
    setBusyId(`complete-${confirmingContract.id}`);
    setError(null);
    try {
      const res = await authFetch('/api/contracts', {
        method: 'PATCH',
        body: JSON.stringify({
          contractId: confirmingContract.id,
          action: 'approve_completion',
          completionPin: releasePinInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao concluir contrato');
      onNotify(
        `Entrega validada com segurança. Pagamento líquido libertado ao profissional e comissão retida pela plataforma Vagas de emprego.`,
      );
      setConfirmingContract(null);
      setReleasePinInput('');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao aprovar conclusão.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingContract) return;
    setBusyId(`rev-${reviewingContract.id}`);
    try {
      const res = await authFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          contractId: reviewingContract.id,
          rating,
          punctualityRating,
          qualityRating,
          comment,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar avaliação');
      onNotify('Avaliação publicada com sucesso.');
      setReviewingContract(null);
      setComment('');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao publicar avaliação.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeContract) return;
    setBusyId(`disp-${disputeContract.id}`);
    try {
      const res = await authFetch('/api/disputes', {
        method: 'POST',
        body: JSON.stringify({
          contractId: disputeContract.id,
          reason: disputeReason,
          description: disputeDesc,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao abrir reclamação');
      onNotify(`Reclamação ${data.dispute?.disputeCode ?? ''} registada para mediação.`);
      setDisputeContract(null);
      setDisputeReason('');
      setDisputeDesc('');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir reclamação.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-mono text-sky-400">Área do Cliente</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Pedidos, Propostas e Contratos
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Acompanhe cada serviço separadamente desde a solicitação até à entrega e avaliação.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewRequest}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo Pedido de Orçamento
        </button>
      </div>

      {/* Segmented Workflow Switcher */}
      <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg">
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'requests'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          01 &amp; 02. Pedidos e Propostas ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('contracts')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'contracts'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          03. Contratos e Pagamentos ({contracts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'payments'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          04. Taxas e Métodos ({savedMethods.filter((m) => m.isActive).length})
        </button>
      </div>

      {error && (
        <div className="p-4 text-sm text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl">
          {error}
        </div>
      )}

      {activeTab === 'payments' ? (
        <PaymentSettingsPanel
          mode="client"
          onNotify={onNotify}
          onPreferencesSaved={(prefs, methods) => {
            setPaymentPrefs(prefs);
            setSavedMethods(methods);
          }}
        />
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-36 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : activeTab === 'requests' ? (
        requests.length === 0 ? (
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-4">
            <p className="font-display text-lg font-semibold text-white">
              Ainda não publicou nenhum pedido de serviço.
            </p>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Descreva o serviço que precisa para começar a receber propostas comerciais de
              profissionais verificados na sua província.
            </p>
            <button
              type="button"
              onClick={onOpenNewRequest}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
            >
              Criar Primeiro Pedido
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {requests.map((reqItem) => (
              <div
                key={reqItem.id}
                className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-white">
                        {reqItem.requestCode}
                      </span>
                      <span>·</span>
                      <span>{reqItem.categoryName}</span>
                      <span>·</span>
                      <span>
                        {PROVINCE_LABELS[reqItem.province] ?? reqItem.province},{' '}
                        {reqItem.municipality}
                      </span>
                      <span>·</span>
                      <span className="font-medium text-sky-400">
                        {REQUEST_STATUS_LABELS[reqItem.status] ?? reqItem.status}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-white">{reqItem.title}</h2>
                    <p className="text-sm text-slate-300">{reqItem.description}</p>
                  </div>

                  <div className="md:text-right shrink-0 space-y-1">
                    <p className="text-xs text-slate-400">Orçamento previsto</p>
                    <p className="font-mono text-sm font-semibold text-white tabular-nums">
                      {reqItem.budgetMinKz || reqItem.budgetMaxKz
                        ? `${formatPrice(reqItem.budgetMinKz ?? 0)} – ${formatPrice(reqItem.budgetMaxKz ?? 0)}`
                        : 'A combinar'}
                    </p>
                    {reqItem.contract && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('contracts')}
                        className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        Contrato {reqItem.contract.contractCode} criado →
                      </button>
                    )}
                  </div>
                </div>

                {/* Proposals Sub-Section */}
                <div className="border-t border-white/[0.08] pt-4 space-y-3">
                  <p className="text-xs font-semibold text-slate-300">
                    Propostas recebidas ({reqItem.proposals.length})
                  </p>
                  {reqItem.proposals.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      A aguardar propostas de profissionais disponíveis nesta região.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {reqItem.proposals.map((prop) => (
                        <div
                          key={prop.id}
                          className="py-4 first:pt-1 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1 max-w-2xl">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                              <span className="font-mono text-sky-400">{prop.proposalCode}</span>
                              <span>·</span>
                              <span className="font-semibold text-white">
                                {prop.professionalName}
                              </span>
                              <span>·</span>
                              <span className="tabular-nums">
                                Prazo: {prop.estimatedDays}{' '}
                                {prop.estimatedDays === 1 ? 'dia' : 'dias'}
                              </span>
                              <span>·</span>
                              <span className="font-medium text-slate-300">
                                {PROPOSAL_STATUS_LABELS[prop.status] ?? prop.status}
                              </span>
                            </div>
                            <p className="text-sm text-slate-300">{prop.scopeMessage}</p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <p className="font-mono text-base font-bold text-white tabular-nums mr-2">
                              {formatPrice(prop.proposedPriceKz)}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                onStartChat(prop.professionalUserId, prop.professionalName)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 hover:border-sky-400 rounded-lg cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Chat
                            </button>
                            {prop.status === 'submitted' && reqItem.status !== 'contracted' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === `prop-${prop.id}`}
                                  onClick={() => void handleProposalDecision(prop.id, 'reject')}
                                  className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-rose-300 border border-slate-700 rounded-lg cursor-pointer"
                                >
                                  Recusar
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === `prop-${prop.id}`}
                                  onClick={() => void handleProposalDecision(prop.id, 'accept')}
                                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  Aceitar e Criar Contrato
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : contracts.length === 0 ? (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-white">
            Nenhum contrato ativo ainda.
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Quando aceitar uma proposta de um profissional, o contrato formal aparecerá aqui com
            controlo de pagamento em garantia e validação da entrega.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {contracts.map((ctr) => (
            <div
              key={ctr.id}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-white">{ctr.contractCode}</span>
                    <span>·</span>
                    <span className="font-mono">{ctr.requestCode}</span>
                    <span>·</span>
                    <span className="font-mono">{ctr.proposalCode}</span>
                    <span>·</span>
                    <span
                      className={`font-semibold ${
                        ctr.status === 'completed'
                          ? 'text-emerald-400'
                          : ctr.status === 'disputed'
                            ? 'text-rose-400'
                            : 'text-sky-400'
                      }`}
                    >
                      {CONTRACT_STATUS_LABELS[ctr.status] ?? ctr.status}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-white">{ctr.requestTitle}</h2>
                  <p className="text-sm text-slate-300">
                    Profissional:{' '}
                    <span className="font-semibold text-white">{ctr.professionalName}</span> ·{' '}
                    {PROVINCE_LABELS[ctr.province] ?? ctr.province}, {ctr.municipality}
                  </p>
                </div>

                <div className="md:text-right shrink-0 space-y-0.5">
                  <p className="text-xs text-slate-400">Valor contratado</p>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    {formatPrice(ctr.agreedPriceKz)}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    Comissão ({(ctr.commissionRateBps / 100).toFixed(1)}%):{' '}
                    {formatPrice(ctr.platformCommissionKz)} · Profissional:{' '}
                    {formatPrice(ctr.professionalNetKz)}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Prazo acordado: {ctr.estimatedDays} {ctr.estimatedDays === 1 ? 'dia' : 'dias'}
                  </p>
                </div>
              </div>

              {/* Progress Steps Visual Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/[0.08] text-xs">
                {[
                  { label: '01. Contrato Criado', done: true },
                  {
                    label: '02. Pagamento em Garantia',
                    done: [
                      'funded_in_escrow',
                      'in_progress',
                      'delivered',
                      'completed',
                      'disputed',
                    ].includes(ctr.status),
                  },
                  {
                    label: '03. Execução / Entrega',
                    done: ['in_progress', 'delivered', 'completed'].includes(ctr.status),
                  },
                  { label: '04. Concluído e Libertado', done: ctr.status === 'completed' },
                ].map((step) => (
                  <div key={step.label} className="space-y-1">
                    <div
                      className={`h-1 rounded-full ${
                        step.done ? 'bg-sky-400' : 'bg-slate-800'
                      }`}
                    />
                    <p className={step.done ? 'font-medium text-slate-100' : 'text-slate-500'}>
                      {step.label}
                    </p>
                  </div>
                ))}
              </div>

              {/* Escrow Custody & Client-Only Delivery PIN Bar */}
              {['funded_in_escrow', 'in_progress', 'delivered', 'completed', 'disputed'].includes(
                ctr.status,
              ) && (
                <div className="bg-[#0C1018] border border-white/[0.08] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    {ctr.status === 'disputed' || ctr.payoutStatus === 'frozen_dispute' ? (
                      <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <p className="font-semibold text-white">
                        {ctr.status === 'disputed' || ctr.payoutStatus === 'frozen_dispute'
                          ? 'Custódia Congelada em Arbitragem'
                          : ctr.status === 'completed'
                            ? 'Custódia Liquidada · Comissão Retida na Fonte'
                            : 'Custódia Vagas de emprego Ativa · Fundos Retidos com Segurança'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {ctr.receiptHash ? (
                          <span className="font-mono text-sky-400">Selo {ctr.receiptHash}</span>
                        ) : (
                          <span>Vínculo contratual auditado pela plataforma</span>
                        )}
                        {ctr.status !== 'completed' && ctr.status !== 'disputed'
                          ? ' · O valor líquido só sai da custódia após a sua confirmação com PIN.'
                          : ''}
                      </p>
                    </div>
                  </div>

                  {ctr.completionPin &&
                    ['funded_in_escrow', 'in_progress', 'delivered'].includes(ctr.status) && (
                      <div className="flex items-center gap-2.5 px-3 py-2 bg-[#10151F] border border-sky-500/30 rounded-lg shrink-0">
                        <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Seu PIN de Libertação
                          </p>
                          <p className="font-mono text-sm font-bold text-white tracking-[0.18em] tabular-nums">
                            {ctr.completionPin}
                          </p>
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* Payments & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
                <div className="text-xs text-slate-400">
                  {ctr.payments.length > 0 ? (
                    <span className="font-mono">
                      Transação {ctr.payments[0].transactionRef} ·{' '}
                      {PAYMENT_PROVIDER_LABELS[ctr.payments[0].provider] ?? ctr.payments[0].provider}
                      {ctr.payments[0].originalAmount > 0 && ctr.payments[0].currency
                        ? ` · ${formatExactCurrency(
                            ctr.payments[0].originalAmount,
                            ctr.payments[0].currency as CurrencyCode,
                          )}`
                        : ''}
                    </span>
                  ) : (
                    <span>
                      Efetue o pagamento em garantia (Kz, USD, EUR ou BRL) para iniciar o serviço.
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onStartChat(ctr.professionalUserId, ctr.professionalName)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-sky-400 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Conversar
                  </button>

                  {ctr.status === 'pending_payment' && (
                    <button
                      type="button"
                      onClick={() => openCheckoutModal(ctr)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Pagar em Garantia
                    </button>
                  )}

                  {['funded_in_escrow', 'in_progress', 'delivered'].includes(ctr.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => setDisputeContract(ctr)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 border border-rose-500/40 hover:bg-rose-950/60 rounded-lg cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Reclamar
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `complete-${ctr.id}`}
                        onClick={() => {
                          setConfirmingContract(ctr);
                          setReleasePinInput('');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirmar Conclusão
                      </button>
                    </>
                  )}

                  {ctr.status === 'completed' && !ctr.review && (
                    <button
                      type="button"
                      onClick={() => setReviewingContract(ctr)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                      Avaliar Trabalho
                    </button>
                  )}

                  {ctr.review && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200 font-mono">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      Avaliado: {ctr.review.rating}.0 / 5
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payment Adapter Checkout Modal */}
      {payingContract &&
        (() => {
          const availableProviders = getProvidersForCurrency(payCurrency);
          const selectedProviderObj = availableProviders.find((p) => p.id === provider);
          const curMeta = CURRENCIES[payCurrency];

          return (
            <div
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => setPayingContract(null)}
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                onSubmit={handlePayEscrow}
                onClick={(e) => e.stopPropagation()}
                className="bg-[#10151F] border border-white/[0.1] rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
              >
                <div>
                  <p className="text-xs font-mono text-sky-400">{payingContract.contractCode}</p>
                  <h3 className="font-display text-xl font-bold text-white mt-0.5">
                    Pagamento em Garantia (Angola e Diáspora)
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Escolha a moeda de liquidação. O montante fica retido até confirmar a conclusão
                    do trabalho.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Moeda de pagamento
                  </label>
                  <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg">
                    {CURRENCY_LIST.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => handleSelectPayCurrency(c.code)}
                        className={`py-2 px-2 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                          payCurrency === c.code
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {c.code} ({c.symbol})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 bg-[#10151F] border border-white/[0.08] rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">Total a liquidar ({payCurrency})</span>
                    <span className="font-mono text-lg font-bold text-white tabular-nums">
                      {formatAmountFromKz(payingContract.agreedPriceKz, payCurrency)}
                    </span>
                  </div>
                  {payCurrency !== 'AOA' && (
                    <p className="text-[11px] font-mono text-slate-400 flex items-center justify-between tabular-nums">
                      <span>Base do contrato: {formatKz(payingContract.agreedPriceKz)}</span>
                      <span>
                        Ref.: 1 {payCurrency} = {curMeta.rateToKz} Kz
                      </span>
                    </p>
                  )}
                  <div className="pt-2 border-t border-white/[0.08] space-y-1 text-[11px] font-mono text-slate-300 tabular-nums">
                    <div className="flex items-center justify-between">
                      <span>
                        Comissão Vagas de emprego incluída ({(payingContract.commissionRateBps / 100).toFixed(1)}
                        %)
                      </span>
                      <span className="font-semibold text-sky-400">
                        {formatAmountFromKz(payingContract.platformCommissionKz, payCurrency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Valor líquido retido para o profissional</span>
                      <span className="font-semibold text-emerald-400">
                        {formatAmountFromKz(payingContract.professionalNetKz, payCurrency)}
                      </span>
                    </div>
                    <p className="font-sans text-[11px] text-slate-400 pt-0.5">
                      A IA Keila registará e notificará automaticamente o valor taxado após
                      confirmação.
                    </p>
                  </div>
                </div>

                {(() => {
                  const methodsForCurrency = savedMethods.filter(
                    (m) => m.isActive && m.currency === payCurrency && m.usageScope !== 'payout',
                  );
                  if (methodsForCurrency.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-300">
                        Usar método guardado em {payCurrency}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {methodsForCurrency.map((m) => {
                          const isSelected =
                            provider === m.provider && phoneNumber === m.accountReference;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setProvider(m.provider);
                                setPhoneNumber(m.accountReference);
                              }}
                              className={`p-2.5 text-left rounded-lg border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-emerald-500/60 bg-emerald-950/35 text-white'
                                  : 'border-white/[0.08] bg-[#0C1018] text-slate-300 hover:border-sky-500/40'
                              }`}
                            >
                              <p className="text-xs font-semibold text-white truncate">
                                {m.label}
                                {m.isDefault ? ' · Principal' : ''}
                              </p>
                              <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                                {m.accountReferenceMasked}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-300">
                    Método de pagamento disponível em {payCurrency}
                  </label>
                  <div className="space-y-2">
                    {availableProviders.map((p) => (
                      <label
                        key={p.id}
                        className={`flex items-start justify-between gap-3 p-3 border rounded-lg cursor-pointer text-sm ${
                          provider === p.id
                            ? 'border-sky-500 bg-sky-950/40 text-white'
                            : 'border-white/[0.08] bg-[#0C1018] text-slate-300'
                        }`}
                      >
                        <div>
                          <p className="font-semibold text-xs sm:text-sm text-white">{p.label}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">{p.subtitle}</p>
                        </div>
                        <input
                          type="radio"
                          name="provider"
                          className="mt-1"
                          checked={provider === p.id}
                          onChange={() => setProvider(p.id)}
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {selectedProviderObj?.requiresPhone && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-300">
                      {selectedProviderObj.requiresPayerHint || 'Contacto ou identificador'}
                    </label>
                    <input
                      type="text"
                      required={provider === 'multicaixa_express'}
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder={
                        provider === 'multicaixa_express'
                          ? '+244 923 000 000'
                          : provider === 'sepa_mbway_eur'
                            ? '+351 910 000 000'
                            : 'Chave PIX ou e-mail'
                      }
                      className="w-full px-3 py-2 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPayingContract(null)}
                    className="px-4 py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === `pay-${payingContract.id}`}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    Confirmar ({formatAmountFromKz(payingContract.agreedPriceKz, payCurrency)})
                  </button>
                </div>
              </motion.form>
            </div>
          );
        })()}

      {/* Review Modal */}
      {reviewingContract && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReviewingContract(null)}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleSubmitReview}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#10151F] border border-white/[0.1] rounded-2xl max-w-md w-full p-6 space-y-5"
          >
            <div>
              <p className="text-xs font-mono text-sky-400">{reviewingContract.contractCode}</p>
              <h3 className="font-display text-xl font-bold text-white">
                Avaliar {reviewingContract.professionalName}
              </h3>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Geral', value: rating, setter: setRating },
                { label: 'Pontualidade', value: punctualityRating, setter: setPunctualityRating },
                { label: 'Qualidade', value: qualityRating, setter: setQualityRating },
              ].map((field) => (
                <div key={field.label} className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-300">
                    {field.label}
                  </label>
                  <select
                    value={field.value}
                    onChange={(e) => field.setter(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n} className="bg-slate-900">
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Comentário sobre o serviço
              </label>
              <textarea
                required
                minLength={8}
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Como correu a execução, o cumprimento de prazo e o acabamento?"
                className="w-full px-3 py-2 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setReviewingContract(null)}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyId === `rev-${reviewingContract.id}`}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                Publicar Avaliação
              </button>
            </div>
          </motion.form>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeContract && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDisputeContract(null)}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleOpenDispute}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#10151F] border border-white/[0.1] rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <p className="text-xs font-mono text-rose-400">{disputeContract.contractCode}</p>
              <h3 className="font-display text-xl font-bold text-white">
                Abrir Reclamação / Mediação
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                O pagamento em garantia ficará retido até análise da equipa de administração.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Motivo</label>
              <input
                type="text"
                required
                minLength={5}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Ex: Incumprimento de prazo ou defeito na instalação"
                className="w-full px-3 py-2 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Detalhes do ocorrido
              </label>
              <textarea
                required
                minLength={15}
                rows={4}
                value={disputeDesc}
                onChange={(e) => setDisputeDesc(e.target.value)}
                placeholder="Descreva os factos para a nossa equipa mediar o contrato."
                className="w-full px-3 py-2 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDisputeContract(null)}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyId === `disp-${disputeContract.id}`}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer"
              >
                Registar Reclamação
              </button>
            </div>
          </motion.form>
        </div>
      )}

      {/* Escrow Release PIN Confirmation Modal */}
      {confirmingContract && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmingContract(null)}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleApproveCompletion}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#10151F] border border-white/[0.1] rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="space-y-1">
              <p className="text-xs font-mono text-emerald-400">
                {confirmingContract.contractCode} · Libertação de Custódia
              </p>
              <h3 className="font-display text-xl font-bold text-white">
                Confirmar Entrega e Libertar Pagamento
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Confirme apenas após verificar que o serviço foi concluído conforme acordado. A
                plataforma Vagas de emprego reterá automaticamente a comissão e transferirá o saldo
                líquido ao profissional.
              </p>
            </div>

            <div className="p-4 bg-[#0C1018] border border-white/[0.08] rounded-xl space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between text-slate-300">
                <span>Total em custódia</span>
                <span className="font-semibold text-white">
                  {formatPrice(confirmingContract.agreedPriceKz)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>
                  Comissão Vagas de emprego ({(confirmingContract.commissionRateBps / 100).toFixed(1)}%)
                </span>
                <span className="text-sky-400">
                  {formatPrice(confirmingContract.platformCommissionKz)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300 pt-1.5 border-t border-white/[0.06]">
                <span>Repasse líquido ao profissional</span>
                <span className="font-semibold text-emerald-400">
                  {formatPrice(confirmingContract.professionalNetKz)}
                </span>
              </div>
            </div>

            {confirmingContract.completionPin && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Introduza o seu PIN de Libertação (6 dígitos) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  minLength={6}
                  value={releasePinInput}
                  onChange={(e) => setReleasePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-2.5 text-center font-mono text-lg tracking-[0.3em] bg-[#0C1018] border border-white/[0.12] rounded-lg text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-slate-400">
                  O seu PIN exclusivo para este contrato é{' '}
                  <strong className="font-mono text-sky-400">
                    {confirmingContract.completionPin}
                  </strong>
                  . Tentativas incorretas ficam registadas na auditoria anti-fraude.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmingContract(null)}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  busyId === `complete-${confirmingContract.id}` ||
                  (Boolean(confirmingContract.completionPin) && releasePinInput.length !== 6)
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                Autorizar Libertação
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </div>
  );
}
