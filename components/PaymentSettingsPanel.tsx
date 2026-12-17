'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRightLeft,
  Building2,
  Calculator,
  Check,
  CreditCard,
  Globe,
  Landmark,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  CURRENCIES,
  CURRENCY_LIST,
  PAYMENT_PROVIDERS,
  convertCurrencyToKz,
  convertKzToCurrency,
  formatExactCurrency,
  getDefaultProviderForCurrency,
  getProvidersForCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from '@/src/lib/currencies.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import type {
  PaymentSettingsPayload,
  UserPaymentMethodItem,
  UserPaymentPreferencesItem,
} from '@/src/types/marketplace.ts';

interface PaymentSettingsPanelProps {
  mode: 'client' | 'professional';
  onNotify: (msg: string) => void;
  onPreferencesSaved?: (
    preferences: UserPaymentPreferencesItem,
    methods: UserPaymentMethodItem[],
  ) => void;
}

const USAGE_SCOPE_LABELS: Record<'payment' | 'payout' | 'both', string> = {
  payment: 'Apenas Pagamento',
  payout: 'Apenas Recebimento',
  both: 'Pagamento e Recebimento',
};

const PLAN_TIER_LABELS: Record<'free' | 'pro' | 'enterprise', string> = {
  free: 'Plano Base',
  pro: 'Profissional Pro',
  enterprise: 'Empresarial',
};

function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(1).replace('.', ',')}%`;
}

export function PaymentSettingsPanel({
  mode,
  onNotify,
  onPreferencesSaved,
}: PaymentSettingsPanelProps) {
  const { setCurrency: setGlobalCurrency } = useCurrency();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<PaymentSettingsPayload | null>(null);

  // Editable preferences form state
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('AOA');
  const [defaultProvider, setDefaultProvider] = useState<PaymentProviderId>('multicaixa_express');
  const [payoutCurrency, setPayoutCurrency] = useState<CurrencyCode>('AOA');
  const [acceptedCurrencies, setAcceptedCurrencies] = useState<CurrencyCode[]>([
    'AOA',
    'USD',
    'EUR',
    'BRL',
  ]);
  const [autoConvertDisplay, setAutoConvertDisplay] = useState(true);
  const [taxRatePercent, setTaxRatePercent] = useState('0');
  const [urgencyFeePercent, setUrgencyFeePercent] = useState('0');
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Interactive fee simulator state
  const [simCurrency, setSimCurrency] = useState<CurrencyCode>('AOA');
  const [simAmount, setSimAmount] = useState('150000');
  const [simProvider, setSimProvider] = useState<PaymentProviderId>('multicaixa_express');
  const [simApplyUrgency, setSimApplyUrgency] = useState(false);

  // Saved methods filter & inline creation state
  const [methodFilter, setMethodFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('AOA');
  const [newProvider, setNewProvider] = useState<PaymentProviderId>('multicaixa_express');
  const [newUsageScope, setNewUsageScope] = useState<'payment' | 'payout' | 'both'>(
    mode === 'client' ? 'payment' : 'both',
  );
  const [newLabel, setNewLabel] = useState('');
  const [newHolder, setNewHolder] = useState('');
  const [newReference, setNewReference] = useState('');
  const [newBank, setNewBank] = useState('');
  const [newIsDefault, setNewIsDefault] = useState(true);
  const [addingMethod, setAddingMethod] = useState(false);
  const [busyMethodId, setBusyMethodId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const hydrateFromPayload = useCallback((data: PaymentSettingsPayload) => {
    setPayload(data);
    setPreferredCurrency(data.preferences.preferredCurrency);
    setDefaultProvider(data.preferences.defaultProvider);
    setPayoutCurrency(data.preferences.payoutCurrency);
    setAcceptedCurrencies(data.preferences.acceptedCurrencies);
    setAutoConvertDisplay(data.preferences.autoConvertDisplay);
    setTaxRatePercent((data.preferences.taxRateBps / 100).toString());
    setUrgencyFeePercent((data.preferences.urgencyFeeBps / 100).toString());

    setSimCurrency(data.preferences.preferredCurrency);
    setSimProvider(data.preferences.defaultProvider);
    if (data.preferences.preferredCurrency === 'AOA') {
      setSimAmount('150000');
    } else if (data.preferences.preferredCurrency === 'BRL') {
      setSimAmount('1000');
    } else {
      setSimAmount('250');
    }

    setNewCurrency(data.preferences.preferredCurrency);
    setNewProvider(data.preferences.defaultProvider);
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/payment-settings');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar definições de taxas e pagamentos.');
      }
      hydrateFromPayload(data as PaymentSettingsPayload);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o painel de taxas e pagamentos.',
      );
    } finally {
      setLoading(false);
    }
  }, [hydrateFromPayload]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/payment-settings');
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao carregar definições de taxas e pagamentos.');
        }
        hydrateFromPayload(data as PaymentSettingsPayload);
        setError(null);
      } catch (err: unknown) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o painel de taxas e pagamentos.',
        );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrateFromPayload]);

  const handleSelectPreferredCurrency = (next: CurrencyCode) => {
    setPreferredCurrency(next);
    if (!isProviderSupportedForCurrency(defaultProvider, next)) {
      setDefaultProvider(getDefaultProviderForCurrency(next));
    }
    if (!acceptedCurrencies.includes(next)) {
      setAcceptedCurrencies((prev) => [...prev, next]);
    }
  };

  const toggleAcceptedCurrency = (code: CurrencyCode) => {
    setAcceptedCurrencies((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1 || code === preferredCurrency) return prev;
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setError(null);
    try {
      const parsedTax = Number.parseFloat(taxRatePercent.replace(',', '.'));
      const parsedUrgency = Number.parseFloat(urgencyFeePercent.replace(',', '.'));
      const taxRateBps = Number.isFinite(parsedTax)
        ? Math.max(0, Math.min(2500, Math.round(parsedTax * 100)))
        : 0;
      const urgencyFeeBps =
        mode === 'professional' && Number.isFinite(parsedUrgency)
          ? Math.max(0, Math.min(3000, Math.round(parsedUrgency * 100)))
          : payload?.preferences.urgencyFeeBps ?? 0;

      const res = await authFetch('/api/payment-settings', {
        method: 'PUT',
        body: JSON.stringify({
          preferredCurrency,
          defaultProvider,
          payoutCurrency,
          acceptedCurrencies,
          autoConvertDisplay,
          taxRateBps,
          urgencyFeeBps,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao guardar preferências.');
      }

      const nextPayload = data as PaymentSettingsPayload;
      setPayload(nextPayload);
      setTaxRatePercent((nextPayload.preferences.taxRateBps / 100).toString());
      setUrgencyFeePercent((nextPayload.preferences.urgencyFeeBps / 100).toString());
      setGlobalCurrency(nextPayload.preferences.preferredCurrency);
      onPreferencesSaved?.(nextPayload.preferences, nextPayload.methods);
      onNotify(
        `Preferências guardadas · Moeda padrão ${nextPayload.preferences.preferredCurrency} sincronizada.`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao guardar preferências.';
      setError(msg);
      onNotify(msg);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSelectNewMethodCurrency = (next: CurrencyCode) => {
    setNewCurrency(next);
    if (!isProviderSupportedForCurrency(newProvider, next)) {
      setNewProvider(getDefaultProviderForCurrency(next));
    }
  };

  const handleAddMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingMethod(true);
    setError(null);
    try {
      const res = await authFetch('/api/payment-settings', {
        method: 'POST',
        body: JSON.stringify({
          currency: newCurrency,
          provider: newProvider,
          usageScope: newUsageScope,
          label: newLabel.trim(),
          accountHolder: newHolder.trim(),
          accountReference: newReference.trim(),
          bankOrNetwork: newBank.trim() || null,
          isDefault: newIsDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível adicionar o método.');
      }
      const nextPayload = data as PaymentSettingsPayload;
      setPayload(nextPayload);
      onPreferencesSaved?.(nextPayload.preferences, nextPayload.methods);
      setNewLabel('');
      setNewHolder('');
      setNewReference('');
      setNewBank('');
      setShowAddForm(false);
      onNotify(`Método multimoeda (${newCurrency}) adicionado com sucesso.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao guardar método de pagamento.';
      setError(msg);
      onNotify(msg);
    } finally {
      setAddingMethod(false);
    }
  };

  const handlePatchMethod = async (
    id: number,
    updates: { setDefault?: boolean; isActive?: boolean },
    successMessage: string,
  ) => {
    setBusyMethodId(id);
    setError(null);
    try {
      const res = await authFetch('/api/payment-settings', {
        method: 'PATCH',
        body: JSON.stringify({ id, ...updates }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível atualizar o método.');
      }
      const nextPayload = data as PaymentSettingsPayload;
      setPayload(nextPayload);
      onPreferencesSaved?.(nextPayload.preferences, nextPayload.methods);
      onNotify(successMessage);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar método.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBusyMethodId(null);
    }
  };

  const handleDeleteMethod = async (id: number) => {
    setBusyMethodId(id);
    setError(null);
    try {
      const res = await authFetch(`/api/payment-settings?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível remover o método.');
      }
      const nextPayload = data as PaymentSettingsPayload;
      setPayload(nextPayload);
      setConfirmDeleteId(null);
      onPreferencesSaved?.(nextPayload.preferences, nextPayload.methods);
      onNotify('Método de pagamento removido.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover método.';
      setError(msg);
      onNotify(msg);
    } finally {
      setBusyMethodId(null);
    }
  };

  const providersForPreferred = useMemo(
    () => getProvidersForCurrency(preferredCurrency),
    [preferredCurrency],
  );
  const providersForNewMethod = useMemo(
    () => getProvidersForCurrency(newCurrency),
    [newCurrency],
  );
  const selectedNewProviderMeta = useMemo(
    () => providersForNewMethod.find((p) => p.id === newProvider) ?? providersForNewMethod[0],
    [providersForNewMethod, newProvider],
  );

  const providersForSim = useMemo(() => getProvidersForCurrency(simCurrency), [simCurrency]);
  const selectedSimProviderMeta = useMemo(
    () => providersForSim.find((p) => p.id === simProvider) ?? providersForSim[0],
    [providersForSim, simProvider],
  );

  const handleSelectSimCurrency = (next: CurrencyCode) => {
    setSimCurrency(next);
    if (!isProviderSupportedForCurrency(simProvider, next)) {
      setSimProvider(getDefaultProviderForCurrency(next));
    }
    const parsed = Number.parseFloat(simAmount.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      const inKz = convertCurrencyToKz(parsed, simCurrency);
      const converted = convertKzToCurrency(inKz, next);
      setSimAmount(String(converted));
    }
  };

  const simulation = useMemo(() => {
    const raw = Number.parseFloat(simAmount.replace(',', '.'));
    const baseInSimCurrency = Number.isFinite(raw) && raw > 0 ? raw : 0;
    const baseKz = convertCurrencyToKz(baseInSimCurrency, simCurrency);

    const commissionBps = payload?.platformRates.effectiveCommissionBps ?? 1000;
    const parsedTax = Number.parseFloat(taxRatePercent.replace(',', '.'));
    const taxBps = Number.isFinite(parsedTax)
      ? Math.max(0, Math.min(2500, Math.round(parsedTax * 100)))
      : 0;
    const parsedUrgency = Number.parseFloat(urgencyFeePercent.replace(',', '.'));
    const urgencyBps =
      simApplyUrgency && mode === 'professional' && Number.isFinite(parsedUrgency)
        ? Math.max(0, Math.min(3000, Math.round(parsedUrgency * 100)))
        : 0;
    const railFeeBps = selectedSimProviderMeta?.processingFeeBps ?? 0;

    const urgencyKz = Math.round((baseKz * urgencyBps) / 10000);
    const subtotalKz = baseKz + urgencyKz;
    const taxKz = Math.round((subtotalKz * taxBps) / 10000);
    const commissionKz = Math.round((subtotalKz * commissionBps) / 10000);
    const railFeeKz = Math.round((subtotalKz * railFeeBps) / 10000);

    const clientTotalKz = subtotalKz + taxKz + railFeeKz;
    const proNetKz = Math.max(0, subtotalKz - commissionKz);

    return {
      baseKz,
      urgencyKz,
      taxKz,
      commissionKz,
      railFeeKz,
      clientTotalKz,
      proNetKz,
      commissionBps,
      taxBps,
      urgencyBps,
      railFeeBps,
    };
  }, [
    simAmount,
    simCurrency,
    payload?.platformRates.effectiveCommissionBps,
    taxRatePercent,
    urgencyFeePercent,
    simApplyUrgency,
    mode,
    selectedSimProviderMeta?.processingFeeBps,
  ]);

  const methods = useMemo(() => payload?.methods ?? [], [payload?.methods]);
  const activeMethods = useMemo(() => methods.filter((m) => m.isActive), [methods]);
  const filteredMethods = useMemo(
    () => (methodFilter === 'ALL' ? methods : methods.filter((m) => m.currency === methodFilter)),
    [methods, methodFilter],
  );
  const coveredCurrencies = useMemo(
    () => Array.from(new Set(activeMethods.map((m) => m.currency))),
    [activeMethods],
  );

  const inputCls =
    'w-full px-3.5 py-2.5 text-sm text-white bg-[#0C1018] border border-white/[0.1] rounded-lg placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition-colors';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Top 4-column financial KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Moeda Padrão</span>
            <Globe className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {preferredCurrency}{' '}
            <span className="text-sm font-normal text-slate-400">
              ({CURRENCIES[preferredCurrency].symbol})
            </span>
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            1 USD = {CURRENCIES.USD.rateToKz} Kz · 1 EUR = {CURRENCIES.EUR.rateToKz} Kz
          </p>
        </div>

        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Comissão Plataforma</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {formatBpsPercent(payload?.platformRates.effectiveCommissionBps ?? 1000)}
          </p>
          <p className="text-[11px] text-slate-400">
            {payload?.platformRates.planTier
              ? `${PLAN_TIER_LABELS[payload.platformRates.planTier]} · Taxa oficial em garantia`
              : 'Taxa oficial da plataforma · Escrow'}
          </p>
        </div>

        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{mode === 'professional' ? 'IVA & Taxa Urgência' : 'Imposto / IVA'}</span>
            <Calculator className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {formatBpsPercent(payload?.preferences.taxRateBps ?? 0)}
            {mode === 'professional' && (payload?.preferences.urgencyFeeBps ?? 0) > 0 && (
              <span className="text-sm font-semibold text-amber-400 ml-2">
                +{formatBpsPercent(payload?.preferences.urgencyFeeBps ?? 0)}
              </span>
            )}
          </p>
          <p className="text-[11px] text-slate-400">
            {mode === 'professional'
              ? 'Aplicável a orçamentos e entregas expresso'
              : 'Referência fiscal nas simulações de contrato'}
          </p>
        </div>

        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Métodos Multimoeda Ativos</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums">
            {activeMethods.length}
            <span className="text-sm font-normal text-slate-400"> / {methods.length}</span>
          </p>
          <p className="text-[11px] font-mono text-slate-400">
            {coveredCurrencies.length > 0
              ? coveredCurrencies.join(' · ')
              : 'Nenhum método configurado'}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 text-sm text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadSettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-700/70 hover:bg-rose-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Recarregar
          </button>
        </div>
      )}

      {/* Main 2-column grid: Preferences & Tax Setup (left) + Live Multi-Currency Fee Simulator (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSavePreferences}
          className="lg:col-span-7 bg-[#10151F] border border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Preferências Multimoeda e Configuração de Taxas
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {mode === 'professional'
                  ? 'Defina a moeda principal de faturação, recebimento e taxas aplicadas aos seus serviços.'
                  : 'Configure a moeda de pagamento preferida, canais predefinidos e referência fiscal.'}
              </p>
            </div>
            {payload?.preferences.updatedAt && (
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                Atualizado {new Date(payload.preferences.updatedAt).toLocaleDateString('pt-PT')}
              </span>
            )}
          </div>

          {/* 4-Currency Primary Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Moeda padrão da conta (AOA · USD · EUR · BRL)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg">
              {CURRENCY_LIST.map((cur) => {
                const isSelected = preferredCurrency === cur.code;
                return (
                  <button
                    key={cur.code}
                    type="button"
                    onClick={() => handleSelectPreferredCurrency(cur.code)}
                    className={`px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-xs font-bold">
                      <span>{cur.code}</span>
                      <span>{cur.symbol}</span>
                    </div>
                    <p
                      className={`text-[10px] truncate mt-0.5 ${
                        isSelected ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {cur.regionHint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Canal predefinido em {preferredCurrency}
              </label>
              <select
                value={defaultProvider}
                onChange={(e) => setDefaultProvider(e.target.value as PaymentProviderId)}
                className={inputCls}
              >
                {providersForPreferred.map((prov) => (
                  <option key={prov.id} value={prov.id}>
                    {prov.label} ({formatBpsPercent(prov.processingFeeBps)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                {mode === 'professional'
                  ? 'Moeda preferida para liquidação'
                  : 'Moeda de reembolso / estorno'}
              </label>
              <select
                value={payoutCurrency}
                onChange={(e) => setPayoutCurrency(e.target.value as CurrencyCode)}
                className={inputCls}
              >
                {CURRENCY_LIST.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} — {cur.name} ({cur.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Accepted Currencies */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Moedas aceites nas operações da conta
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CURRENCY_LIST.map((cur) => {
                const checked = acceptedCurrencies.includes(cur.code);
                const locked = cur.code === preferredCurrency;
                return (
                  <label
                    key={cur.code}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-sky-950/35 border-sky-500/40 text-white'
                        : 'bg-[#0C1018] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => toggleAcceptedCurrency(cur.code)}
                      className="accent-sky-500"
                    />
                    <span className="font-mono font-semibold">{cur.code}</span>
                    <span className="text-[11px] text-slate-400 ml-auto">{cur.symbol}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Tax & Optional Professional Urgency Fee */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Taxa de Imposto / IVA (%) — máx. 25%
              </label>
              <input
                type="number"
                min={0}
                max={25}
                step={0.5}
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className={`${inputCls} font-mono tabular-nums`}
              />
              <p className="text-[11px] text-slate-500">
                Ex.: 14% (IVA Angola), 23% (Portugal) ou 0% se isento.
              </p>
            </div>

            {mode === 'professional' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Taxa de Urgência / Expresso (%) — máx. 30%
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={urgencyFeePercent}
                  onChange={(e) => setUrgencyFeePercent(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
                <p className="text-[11px] text-slate-500">
                  Acréscimo opcional para pedidos urgentes ou fora de horário.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Conversão automática nos preços
                </label>
                <label className="flex items-center gap-2.5 px-3.5 py-2.5 bg-[#0C1018] border border-white/[0.1] rounded-lg text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoConvertDisplay}
                    onChange={(e) => setAutoConvertDisplay(e.target.checked)}
                    className="accent-sky-500"
                  />
                  <span>Mostrar valores convertidos em {preferredCurrency}</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Mantém o valor base em Kz visível nos contratos em garantia.
                </p>
              </div>
            )}
          </div>

          {mode === 'professional' && (
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoConvertDisplay}
                onChange={(e) => setAutoConvertDisplay(e.target.checked)}
                className="accent-sky-500"
              />
              <span>
                Sincronizar e exibir automaticamente valores da plataforma em {preferredCurrency}
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <p className="text-[11px] text-slate-400">
              As taxas de comissão da plataforma são definidas pela administração e aplicadas de
              forma transparente em garantia.
            </p>
            <button
              type="submit"
              disabled={savingPrefs}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Check className="w-4 h-4" />
              {savingPrefs ? 'A guardar...' : 'Guardar Preferências e Taxas'}
            </button>
          </div>
        </form>

        {/* Right column: Interactive Multi-Currency Fee Simulator + Platform Commission Schedule */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-sky-400" />
                  Simulador de Taxas Multimoeda
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Calcule comissão, imposto e conversão em tempo real.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2.5">
              <div className="col-span-7 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-400">
                  Valor base ({simCurrency})
                </label>
                <input
                  type="number"
                  min={0}
                  step={simCurrency === 'AOA' ? 1000 : 10}
                  value={simAmount}
                  onChange={(e) => setSimAmount(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div className="col-span-5 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-400">Moeda</label>
                <select
                  value={simCurrency}
                  onChange={(e) => handleSelectSimCurrency(e.target.value as CurrencyCode)}
                  className={`${inputCls} font-mono`}
                >
                  {CURRENCY_LIST.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-400">
                Canal de liquidação simulado
              </label>
              <select
                value={simProvider}
                onChange={(e) => setSimProvider(e.target.value as PaymentProviderId)}
                className={inputCls}
              >
                {providersForSim.map((prov) => (
                  <option key={prov.id} value={prov.id}>
                    {prov.label} ({formatBpsPercent(prov.processingFeeBps)})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'professional' && Number.parseFloat(urgencyFeePercent) > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simApplyUrgency}
                  onChange={(e) => setSimApplyUrgency(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Incluir taxa de urgência (+{urgencyFeePercent}%) nesta simulação</span>
              </label>
            )}

            <div className="bg-[#0C1018] border border-white/[0.08] rounded-xl p-4 space-y-2 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between text-slate-300">
                <span>Valor base do contrato</span>
                <span className="text-white font-semibold">
                  {formatExactCurrency(convertKzToCurrency(simulation.baseKz, simCurrency), simCurrency)}
                </span>
              </div>

              {simulation.urgencyKz > 0 && (
                <div className="flex items-center justify-between text-amber-300">
                  <span>Taxa de urgência ({formatBpsPercent(simulation.urgencyBps)})</span>
                  <span>
                    +{formatExactCurrency(convertKzToCurrency(simulation.urgencyKz, simCurrency), simCurrency)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-slate-400">
                <span>Imposto / IVA ({formatBpsPercent(simulation.taxBps)})</span>
                <span>
                  +{formatExactCurrency(convertKzToCurrency(simulation.taxKz, simCurrency), simCurrency)}
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-400">
                <span>Taxa do canal ({formatBpsPercent(simulation.railFeeBps)})</span>
                <span>
                  +{formatExactCurrency(convertKzToCurrency(simulation.railFeeKz, simCurrency), simCurrency)}
                </span>
              </div>

              <div className="flex items-center justify-between text-sky-400">
                <span>Comissão plataforma ({formatBpsPercent(simulation.commissionBps)})</span>
                <span>
                  {formatExactCurrency(convertKzToCurrency(simulation.commissionKz, simCurrency), simCurrency)}
                </span>
              </div>

              <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                <div className="flex items-center justify-between text-white font-bold">
                  <span>Total estimado (Cliente)</span>
                  <span>
                    {formatExactCurrency(
                      convertKzToCurrency(simulation.clientTotalKz, simCurrency),
                      simCurrency,
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between text-emerald-400 font-bold">
                  <span>Líquido retido (Profissional)</span>
                  <span>
                    {formatExactCurrency(
                      convertKzToCurrency(simulation.proNetKz, simCurrency),
                      simCurrency,
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* 4-Currency Reference Conversion Strip */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {CURRENCY_LIST.map((cur) => {
                const targetKz =
                  mode === 'professional' ? simulation.proNetKz : simulation.clientTotalKz;
                return (
                  <div
                    key={cur.code}
                    className={`px-3 py-2 rounded-lg border text-xs font-mono tabular-nums ${
                      cur.code === simCurrency
                        ? 'bg-sky-950/30 border-sky-500/40 text-white'
                        : 'bg-[#0C1018] border-white/[0.06] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{cur.code}</span>
                      <span>{cur.regionHint.split(' ')[0]}</span>
                    </div>
                    <p className="font-semibold text-white mt-0.5">
                      {formatExactCurrency(convertKzToCurrency(targetKz, cur.code), cur.code)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Official Platform Commission Tiers (Read-only) */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Tabela Oficial de Comissões (Escrow)
            </h3>
            <div className="divide-y divide-white/[0.06] text-xs">
              {[
                {
                  tier: 'free' as const,
                  label: 'Plano Base',
                  bps: payload?.platformRates.defaultCommissionBps ?? 1000,
                },
                {
                  tier: 'pro' as const,
                  label: 'Profissional Pro',
                  bps: payload?.platformRates.proCommissionBps ?? 600,
                },
                {
                  tier: 'enterprise' as const,
                  label: 'Empresarial',
                  bps: payload?.platformRates.enterpriseCommissionBps ?? 400,
                },
              ].map((row) => {
                const isActiveTier = payload?.platformRates.planTier === row.tier;
                return (
                  <div key={row.tier} className="py-2 flex items-center justify-between">
                    <span className={isActiveTier ? 'text-white font-semibold' : 'text-slate-300'}>
                      {row.label}
                      {isActiveTier && (
                        <span className="text-emerald-400 font-normal ml-2">· Ativo</span>
                      )}
                    </span>
                    <span className="font-mono font-semibold text-sky-400 tabular-nums">
                      {formatBpsPercent(row.bps)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Saved Multi-Currency Payment & Payout Methods */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-sky-400" />
              Métodos de Pagamento e Recebimento Guardados
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Registe carteiras e contas em AOA, USD, EUR e BRL para pré-preenchimento rápido no
              checkout e liquidação segura.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg">
              {(['ALL', 'AOA', 'USD', 'EUR', 'BRL'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setMethodFilter(code)}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                    methodFilter === code
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {code === 'ALL' ? 'Todas' : code}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              {showAddForm ? 'Fechar Formulário' : 'Adicionar Método'}
            </button>
          </div>
        </div>

        {/* Inline Creation Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddMethod}
            className="bg-[#0C1018] border border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Novo Método Multimoeda</h3>
              <span className="text-[11px] text-slate-400">
                Os dados são mascarados e isolados à sua conta.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">Moeda</label>
                <select
                  value={newCurrency}
                  onChange={(e) => handleSelectNewMethodCurrency(e.target.value as CurrencyCode)}
                  className={inputCls}
                >
                  {CURRENCY_LIST.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} — {cur.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">Canal / Rede</label>
                <select
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value as PaymentProviderId)}
                  className={inputCls}
                >
                  {providersForNewMethod.map((prov) => (
                    <option key={prov.id} value={prov.id}>
                      {prov.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">Finalidade</label>
                <select
                  value={newUsageScope}
                  onChange={(e) =>
                    setNewUsageScope(e.target.value as 'payment' | 'payout' | 'both')
                  }
                  className={inputCls}
                >
                  <option value="both">Pagamento e Recebimento</option>
                  <option value="payment">Apenas Pagamento</option>
                  <option value="payout">Apenas Recebimento</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Identificação do método
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={
                    newCurrency === 'AOA'
                      ? 'Ex.: MCX Express Principal ou Conta BAI'
                      : newCurrency === 'EUR'
                        ? 'Ex.: MB WAY Portugal ou IBAN Millennium'
                        : newCurrency === 'BRL'
                          ? 'Ex.: PIX Nubank Brasil'
                          : 'Ex.: Conta USD Wise / Banco EUA'
                  }
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Nome do titular
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={newHolder}
                  onChange={(e) => setNewHolder(e.target.value)}
                  placeholder="Nome completo ou razão social"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Referência da conta / carteira
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={newReference}
                  onChange={(e) => setNewReference(e.target.value)}
                  placeholder={
                    selectedNewProviderMeta?.referencePlaceholder ||
                    'Telemóvel, IBAN, Chave PIX ou últimos 4 dígitos'
                  }
                  className={`${inputCls} font-mono`}
                />
                {newProvider === 'card_gateway' && (
                  <p className="text-[11px] text-amber-300">
                    Segurança PCI: introduza apenas a bandeira e os últimos 4 dígitos (ex.: Visa
                    •••• 4242). Nunca escreva o número completo ou CVV.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Banco ou operadora (opcional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newBank}
                  onChange={(e) => setNewBank(e.target.value)}
                  placeholder="Ex.: BAI, BFA, Millennium BCP, Nubank, Wise"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIsDefault}
                  onChange={(e) => setNewIsDefault(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>Definir como método principal para {newCurrency}</span>
              </label>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3.5 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={addingMethod}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {addingMethod ? 'A guardar...' : 'Guardar Método'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Saved Methods List */}
        {filteredMethods.length === 0 ? (
          <div className="p-8 text-center border border-dashed border-white/[0.1] rounded-xl space-y-2.5">
            <Landmark className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm font-medium text-slate-300">
              {methodFilter === 'ALL'
                ? 'Ainda não tem métodos de pagamento multimoeda guardados.'
                : `Nenhum método configurado para ${methodFilter}.`}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Adicione contas em AOA (Multicaixa Express / IBAN), EUR (MB WAY / SEPA), BRL (PIX) ou
              USD (Wise / Wire) para agilizar pagamentos e recebimentos.
            </p>
            {!showAddForm && (
              <button
                type="button"
                onClick={() => {
                  if (methodFilter !== 'ALL') {
                    handleSelectNewMethodCurrency(methodFilter);
                  }
                  setShowAddForm(true);
                }}
                className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Primeiro Método
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl overflow-hidden bg-[#0C1018]">
            {filteredMethods.map((item) => {
              const providerMeta = PAYMENT_PROVIDERS.find((p) => p.id === item.provider);
              const isBusy = busyMethodId === item.id;
              return (
                <div
                  key={item.id}
                  className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    item.isActive ? 'hover:bg-white/[0.02]' : 'opacity-65'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-xs font-bold text-sky-400">
                        {item.currency}
                      </span>
                      <span className="text-sm font-semibold text-white truncate">
                        {item.label}
                      </span>
                      {item.isDefault && (
                        <span className="text-xs font-semibold text-emerald-400">
                          · Principal ({item.currency})
                        </span>
                      )}
                      {!item.isActive && (
                        <span className="text-xs font-semibold text-amber-400">· Pausado</span>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 font-mono tabular-nums">
                      {item.accountReferenceMasked}
                      <span className="font-sans text-slate-400">
                        {' '}
                        · Titular: {item.accountHolder}
                        {item.bankOrNetwork ? ` · ${item.bankOrNetwork}` : ''}
                      </span>
                    </p>

                    <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{providerMeta?.label ?? item.provider}</span>
                      <span>·</span>
                      <span>{USAGE_SCOPE_LABELS[item.usageScope]}</span>
                      {providerMeta && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            Taxa canal: {formatBpsPercent(providerMeta.processingFeeBps)}
                          </span>
                          <span>·</span>
                          <span>{providerMeta.settlementEta}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!item.isDefault && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handlePatchMethod(
                            item.id,
                            { setDefault: true },
                            `${item.label} definido como principal em ${item.currency}.`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-300 border border-sky-500/35 hover:bg-sky-950/50 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Star className="w-3.5 h-3.5" />
                        Principal
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handlePatchMethod(
                          item.id,
                          { isActive: !item.isActive },
                          item.isActive
                            ? `${item.label} pausado.`
                            : `${item.label} reativado.`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 border border-white/[0.1] hover:border-white/[0.2] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {item.isActive ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5" />
                          Ativar
                        </>
                      )}
                    </button>

                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteMethod(item.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-300 border border-rose-500/30 hover:bg-rose-950/50 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                        title="Remover método"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reference Matrix of Multi-Currency Payment Channels & FX Rates */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-400" />
              Canais Suportados, Taxas e Prazos de Liquidação
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Referência cambial ativa: 1 USD = {CURRENCIES.USD.rateToKz} Kz · 1 EUR ={' '}
              {CURRENCIES.EUR.rateToKz} Kz · 1 BRL = {CURRENCIES.BRL.rateToKz} Kz
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Canal de Pagamento</th>
                <th className="py-2.5 px-4 font-semibold">Moedas</th>
                <th className="py-2.5 px-4 font-semibold text-right">Taxa Canal</th>
                <th className="py-2.5 pl-4 font-semibold">Prazo de Liquidação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {PAYMENT_PROVIDERS.map((prov) => (
                <tr key={prov.id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-4">
                    <p className="font-semibold text-white">{prov.label}</p>
                    <p className="text-[11px] text-slate-500">{prov.subtitle}</p>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-sky-400 whitespace-nowrap">
                    {prov.currencies.join(' · ')}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-right text-slate-200 tabular-nums whitespace-nowrap">
                    {prov.processingFeeBps === 0 ? '0,0% (Isento)' : formatBpsPercent(prov.processingFeeBps)}
                  </td>
                  <td className="py-2.5 pl-4 text-slate-300 whitespace-nowrap">
                    {prov.settlementEta}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
}
