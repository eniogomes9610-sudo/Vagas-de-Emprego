'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Globe,
  MapPin,
  Radar,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import { useAuth } from './AuthProvider.tsx';
import { useCurrency } from './CurrencyProvider.tsx';
import { KeilaSpotlightCard } from './KeilaSpotlightCard.tsx';
import { CURRENCIES, convertCurrencyToKz } from '@/src/lib/currencies.ts';
import {
  SALARY_BAND_OPTIONS,
  WORK_MODE_LABELS,
  WORK_MODE_OPTIONS,
  type SalaryBandId,
} from '@/src/lib/locations.ts';
import type { EmployerOpportunityItem, ServiceCategory } from '@/src/types/marketplace.ts';

interface EmployerRadarPortalProps {
  categories: ServiceCategory[];
  onNotify: (msg: string) => void;
  onOpenProPortal: () => void;
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  emprego_tecnico: 'Emprego Técnico',
  contrato_fornecedor: 'Contrato Fornecedor B2B',
  projeto_remoto: 'Projeto Remoto / Híbrido',
  bolsa_prestadores: 'Bolsa de Prestadores',
};

export function EmployerRadarPortal({
  categories,
  onNotify,
  onOpenProPortal,
}: EmployerRadarPortalProps) {
  const { user, professional, signIn } = useAuth();
  const { currency, formatPrice } = useCurrency();
  const [opportunities, setOpportunities] = useState<EmployerOpportunityItem[]>([]);
  const [summary, setSummary] = useState({
    totalActive: 0,
    filteredCount: 0,
    angolaCount: 0,
    diasporaCount: 0,
    remotoCount: 0,
    hibridoCount: 0,
    presencialCount: 0,
    myApplicationsCount: 0,
  });
  const [autoScan, setAutoScan] = useState<{
    enabled: boolean;
    lastScanAt: string | null;
    autoTriggeredNow: boolean;
    scanError: string | null;
  }>({
    enabled: true,
    lastScanAt: null,
    autoTriggeredNow: false,
    scanError: null,
  });

  const [regionFilter, setRegionFilter] = useState<'all' | 'angola' | 'diaspora'>('all');
  const [workModeFilter, setWorkModeFilter] = useState<'all' | 'remoto' | 'hibrido' | 'presencial'>(
    'all',
  );
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [salaryBandFilter, setSalaryBandFilter] = useState<SalaryBandId>('all');
  const [customSalaryMinInput, setCustomSalaryMinInput] = useState('');
  const [customSalaryMaxInput, setCustomSalaryMaxInput] = useState('');
  const [focusQuery, setFocusQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Application Modal state
  const [applyingOpp, setApplyingOpp] = useState<EmployerOpportunityItem | null>(null);
  const [pitchMessage, setPitchMessage] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  const salaryMinKzParam =
    customSalaryMinInput.trim() && Number.isFinite(Number(customSalaryMinInput)) && Number(customSalaryMinInput) >= 0
      ? String(convertCurrencyToKz(Number(customSalaryMinInput), currency))
      : '';
  const salaryMaxKzParam =
    customSalaryMaxInput.trim() && Number.isFinite(Number(customSalaryMaxInput)) && Number(customSalaryMaxInput) > 0
      ? String(convertCurrencyToKz(Number(customSalaryMaxInput), currency))
      : '';

  const hasActiveFilters =
    regionFilter !== 'all' ||
    workModeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    salaryBandFilter !== 'all' ||
    customSalaryMinInput.trim().length > 0 ||
    customSalaryMaxInput.trim().length > 0;

  const formatSalaryBandLabel = (band: {
    label: string;
    minKz: number | null;
    maxKz: number | null;
  }): string => {
    if (band.minKz === null && band.maxKz === null) return band.label;
    if (band.minKz === 0 && band.maxKz !== null) return `Até ${formatPrice(band.maxKz)}`;
    if (band.minKz !== null && band.maxKz !== null) {
      return `${formatPrice(band.minKz)} – ${formatPrice(band.maxKz)}`;
    }
    if (band.minKz !== null) return `Acima de ${formatPrice(band.minKz)}`;
    return band.label;
  };

  const formatOpportunitySalary = (opp: EmployerOpportunityItem): string => {
    if (opp.salaryMinKz != null && opp.salaryMaxKz != null) {
      if (opp.salaryMinKz === opp.salaryMaxKz) return formatPrice(opp.salaryMinKz);
      return `${formatPrice(opp.salaryMinKz)} – ${formatPrice(opp.salaryMaxKz)}`;
    }
    if (opp.salaryMinKz != null) return `A partir de ${formatPrice(opp.salaryMinKz)}`;
    if (opp.salaryMaxKz != null) return `Até ${formatPrice(opp.salaryMaxKz)}`;
    return opp.estimatedCompensation;
  };

  const handleResetFilters = () => {
    setRegionFilter('all');
    setWorkModeFilter('all');
    setCategoryFilter('all');
    setSalaryBandFilter('all');
    setCustomSalaryMinInput('');
    setCustomSalaryMaxInput('');
  };

  const loadEmployers = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (regionFilter !== 'all') params.set('region', regionFilter);
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      if (workModeFilter !== 'all') params.set('workMode', workModeFilter);
      if (salaryBandFilter !== 'all') params.set('salaryBand', salaryBandFilter);
      if (salaryMinKzParam) params.set('salaryMin', salaryMinKzParam);
      if (salaryMaxKzParam) params.set('salaryMax', salaryMaxKzParam);

      const res = await authFetch(`/api/ai/employers?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar empresas empregadoras.');

      setOpportunities(data.opportunities ?? []);
      setSummary(
        data.summary ?? {
          totalActive: 0,
          filteredCount: 0,
          angolaCount: 0,
          diasporaCount: 0,
          remotoCount: 0,
          hibridoCount: 0,
          presencialCount: 0,
          myApplicationsCount: 0,
        },
      );
      setAutoScan(
        data.autoScan ?? {
          enabled: true,
          lastScanAt: null,
          autoTriggeredNow: false,
          scanError: null,
        },
      );
      setError(data.autoScan?.scanError ?? null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro no Radar de Empresas Empregadoras.');
    } finally {
      setLoading(false);
    }
  }, [
    categoryFilter,
    regionFilter,
    salaryBandFilter,
    salaryMaxKzParam,
    salaryMinKzParam,
    workModeFilter,
  ]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (regionFilter !== 'all') params.set('region', regionFilter);
        if (categoryFilter !== 'all') params.set('category', categoryFilter);
        if (workModeFilter !== 'all') params.set('workMode', workModeFilter);
        if (salaryBandFilter !== 'all') params.set('salaryBand', salaryBandFilter);
        if (salaryMinKzParam) params.set('salaryMin', salaryMinKzParam);
        if (salaryMaxKzParam) params.set('salaryMax', salaryMaxKzParam);

        const res = await authFetch(`/api/ai/employers?${params.toString()}`);
        const data = await res.json();
        if (!active) return;
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar empresas empregadoras.');

        setOpportunities(data.opportunities ?? []);
        setSummary(
          data.summary ?? {
            totalActive: 0,
            filteredCount: 0,
            angolaCount: 0,
            diasporaCount: 0,
            remotoCount: 0,
            hibridoCount: 0,
            presencialCount: 0,
            myApplicationsCount: 0,
          },
        );
        setAutoScan(
          data.autoScan ?? {
            enabled: true,
            lastScanAt: null,
            autoTriggeredNow: false,
            scanError: null,
          },
        );
        setError(data.autoScan?.scanError ?? null);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro no Radar de Empresas.');
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    categoryFilter,
    regionFilter,
    salaryBandFilter,
    salaryMaxKzParam,
    salaryMinKzParam,
    workModeFilter,
  ]);

  const handleScanNow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNotify('Inicie sessão com Google para executar uma nova varredura de mercado com IA.');
      void signIn();
      return;
    }
    setScanning(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/employers', {
        method: 'POST',
        body: JSON.stringify({
          action: 'scan_now',
          region: regionFilter,
          categorySlug: categoryFilter,
          workMode: workModeFilter,
          focusQuery: focusQuery.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao pesquisar empresas empregadoras.');
      const notifiedCount = Number(data.candidateNotificationsCreated ?? 0);
      onNotify(
        notifiedCount > 0
          ? `Pesquisa concluída: ${data.insertedCount ?? 0} nova(s) vaga(s) adicionada(s) e ${notifiedCount} sugestão(ões) automática(s) enviada(s) pela IA Keila aos candidatos.`
          : `Pesquisa concluída: ${data.discoveredTotal ?? 0} empresas analisadas e ${data.insertedCount ?? 0} novas oportunidades adicionadas.`,
      );
      setFocusQuery('');
      await loadEmployers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro na pesquisa com IA.');
    } finally {
      setScanning(false);
    }
  };

  const handleOpenApply = (opp: EmployerOpportunityItem) => {
    if (!user) {
      onNotify('Inicie sessão para enviar a sua candidatura a esta empresa empregadora.');
      void signIn();
      return;
    }
    setApplyingOpp(opp);
    setPitchMessage(
      professional
        ? `Olá equipa ${opp.companyName}, represento ${professional.businessName} (${professional.headline}). Temos ${professional.yearsExperience} anos de experiência em ${professional.province} e disponibilidade imediata para colaborar em "${opp.roleOrServiceNeed}".`
        : '',
    );
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyingOpp) return;
    setSubmittingApp(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/employers', {
        method: 'POST',
        body: JSON.stringify({
          action: 'apply',
          opportunityId: applyingOpp.id,
          pitchMessage: pitchMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar candidatura.');
      onNotify(`Candidatura registada com sucesso para ${applyingOpp.companyName}.`);
      setApplyingOpp(null);
      setPitchMessage('');
      await loadEmployers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao submeter candidatura.');
    } finally {
      setSubmittingApp(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      {/* Executive Header for Autonomous Employer Discovery */}
      <section className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-400">
              Inteligência de Empregabilidade · Pesquisa Web Autónoma
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
              Radar de Empresas Empregadoras e Contratos B2B
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
              A IA da plataforma Vagas de emprego pesquisa continuamente empresas em Angola e na Diáspora que procuram
              técnicos, fornecedores certificados e prestadores de serviços — ligando profissionais
              validados ao mercado de trabalho.
            </p>
            <p className="text-xs text-slate-300 pt-1">
              <strong className="text-sky-400">Intermediação para Candidatos a Vagas:</strong> os
              candidatos a emprego registam o seu Perfil Profissional e CV, e a plataforma encaminha
              os currículos para estas vagas por intermédio da <strong className="text-white">IA Keila</strong>.
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-400 font-mono">
              <span>
                Modo automático:{' '}
                <strong className={autoScan.enabled ? 'text-emerald-400' : 'text-slate-300'}>
                  {autoScan.enabled ? 'Ativo' : 'Sob pedido'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Última pesquisa IA:{' '}
                <strong className="text-slate-200">
                  {autoScan.lastScanAt
                    ? new Date(autoScan.lastScanAt).toLocaleString('pt-PT')
                    : autoScan.enabled
                      ? 'A executar pesquisa inicial...'
                      : 'Sem registos'}
                </strong>
              </span>
            </div>
          </div>

          {/* Geometric Animated Radar Visual (Restrained Compositor-Only Rotation) */}
          <div className="lg:col-span-4 flex flex-col items-center justify-center">
            <div className="relative w-36 h-36 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border border-white/[0.08]" />
              <div className="absolute inset-4 rounded-full border border-white/[0.1]" />
              <div className="absolute inset-9 rounded-full border border-sky-400/25" />
              <motion.div
                animate={{ rotate: 360 }}
                transition={{
                  repeat: Infinity,
                  duration: scanning || loading ? 2.4 : 12,
                  ease: 'linear',
                }}
                className="absolute inset-0 rounded-full"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(56, 189, 248, 0.24) 0deg, rgba(56, 189, 248, 0.02) 65deg, transparent 110deg)',
                }}
              />
              <div className="relative z-10 w-12 h-12 rounded-full bg-[#0C1018] border border-sky-400/35 flex items-center justify-center">
                <Radar className="w-5 h-5 text-sky-400" />
              </div>
            </div>
            <p className="text-xs font-mono text-slate-400 mt-3 text-center">
              {scanning || loading
                ? 'A varrer empresas empregadoras na web...'
                : `${summary.totalActive} oportunidade(s) mapeada(s)`}
            </p>
          </div>
        </div>

        {/* 4-Column Hairline KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-white/[0.06] border-t border-white/[0.07] bg-[#0C1018]">
          <div className="p-5">
            <p className="text-xs text-slate-400">
              {hasActiveFilters ? 'Vagas filtradas' : 'Vagas ativas'}
            </p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">
              {hasActiveFilters ? summary.filteredCount : summary.totalActive}
              {hasActiveFilters && (
                <span className="text-xs font-normal text-slate-500"> / {summary.totalActive}</span>
              )}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-400">Remoto · Híbrido</p>
            <p className="font-mono text-2xl font-semibold text-sky-400 tabular-nums mt-1">
              {summary.remotoCount}
              <span className="text-sm text-slate-500 font-normal"> · {summary.hibridoCount}</span>
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-400">Presencial</p>
            <p className="font-mono text-2xl font-semibold text-blue-400 tabular-nums mt-1">
              {summary.presencialCount}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-slate-400">As suas candidaturas</p>
            <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums mt-1">
              {summary.myApplicationsCount}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Filter (Modality, Salary Range, Region, Specialty) & Live On-Demand AI Web Discovery */}
      <form
        onSubmit={handleScanNow}
        className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Region segmented control */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg">
              {(
                [
                  { id: 'all', label: 'Angola e Diáspora' },
                  { id: 'angola', label: 'Angola' },
                  { id: 'diaspora', label: 'Diáspora' },
                ] as const
              ).map((scope) => (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => setRegionFilter(scope.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    regionFilter === scope.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>

            {/* Work modality segmented control */}
            <div
              role="group"
              aria-label="Filtrar por modalidade de trabalho"
              className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg"
            >
              {WORK_MODE_OPTIONS.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setWorkModeFilter(mode.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    workModeFilter === mode.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {mode.id === 'all' ? 'Todas' : mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadEmployers()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>
        </div>

        {/* Specialty + Salary Range Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-3">
            <select
              aria-label="Filtrar vagas por especialidade"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="all" className="bg-[#0C1018]">
                Todas as especialidades
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.slug} className="bg-[#0C1018]">
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filtrar vagas por faixa salarial"
              value={salaryBandFilter}
              onChange={(e) => setSalaryBandFilter(e.target.value as SalaryBandId)}
              className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {SALARY_BAND_OPTIONS.map((band) => (
                <option key={band.id} value={band.id} className="bg-[#0C1018]">
                  {formatSalaryBandLabel(band)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <input
              type="number"
              min={0}
              value={customSalaryMinInput}
              onChange={(e) => setCustomSalaryMinInput(e.target.value)}
              aria-label={`Salário mínimo em ${CURRENCIES[currency].symbol}`}
              placeholder={`Salário mín. (${CURRENCIES[currency].symbol})`}
              className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 tabular-nums"
            />
          </div>

          <div className="lg:col-span-3">
            <input
              type="number"
              min={0}
              value={customSalaryMaxInput}
              onChange={(e) => setCustomSalaryMaxInput(e.target.value)}
              aria-label={`Salário máximo em ${CURRENCIES[currency].symbol}`}
              placeholder={`Salário máx. (${CURRENCIES[currency].symbol})`}
              className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 tabular-nums"
            />
          </div>
        </div>

        {/* AI Web Scan Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 border-t border-white/[0.06]">
          <div className="md:col-span-8">
            <input
              type="text"
              value={focusQuery}
              onChange={(e) => setFocusQuery(e.target.value)}
              placeholder="Foco da pesquisa IA (ex: técnico elétrico Luanda, trabalho remoto Lisboa, manutenção industrial)..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="md:col-span-4">
            <button
              type="submit"
              disabled={scanning}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {scanning ? 'A pesquisar vagas na web...' : 'Pesquisar Novas Vagas com IA'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="p-4 text-sm text-amber-200 bg-amber-950/50 border border-amber-500/35 rounded-xl">
          {error}
        </div>
      )}

      {/* Discovered Employer Opportunities Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-60 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-bold text-white">
            Nenhuma vaga encontrada para estes filtros.
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Ajuste a modalidade (Remoto, Híbrido, Presencial) ou a faixa salarial, ou limpe os filtros para ver todas as vagas ativas.'
              : 'Clique em "Pesquisar Novas Vagas com IA" acima para executar uma varredura web em tempo real para esta região ou especialidade.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpar filtros ativos
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence mode="popLayout">
            {opportunities.map((opp, index) => (
              <KeilaSpotlightCard
                key={opp.id}
                index={index}
                tone={opp.myApplication ? 'dispatched' : 'keila'}
                highlighted={Boolean(opp.myApplication) || opp.workMode === 'remoto'}
                className="p-6"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-sky-400">
                      {opp.opportunityCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{opp.sector}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-white">
                      {WORK_MODE_LABELS[opp.workMode] ?? opp.workMode}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h2 className="font-display text-base font-bold text-white group-hover/keila:text-sky-100 transition-colors flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="truncate">{opp.companyName}</span>
                    </h2>
                    <p className="text-sm font-medium text-sky-300">{opp.roleOrServiceNeed}</p>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">{opp.summary}</p>

                  <div className="space-y-1 pt-1 text-xs text-slate-400">
                    <p className="inline-flex flex-wrap items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>{opp.locationLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300">
                        {CONTRACT_TYPE_LABELS[opp.contractType] ?? opp.contractType}
                      </span>
                    </p>
                    <p className="font-mono text-emerald-400 text-xs tabular-nums">
                      Faixa salarial: {formatOpportunitySalary(opp)}
                    </p>
                  </div>
                </div>

                <div className="pt-4 mt-5 border-t border-white/[0.06] space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>{opp.applicationsCount} candidatura(s)</span>
                    {opp.sourceUrl && (
                      <a
                        href={opp.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-sans font-semibold"
                      >
                        Fonte web
                        <ArrowUpRight className="w-3 h-3 transition-transform group-hover/keila:-translate-y-0.5 group-hover/keila:translate-x-0.5" />
                      </a>
                    )}
                  </div>

                  {opp.myApplication ? (
                    <div className="w-full py-2.5 px-3 text-xs font-semibold text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-lg inline-flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Candidatura enviada · Em acompanhamento
                    </div>
                  ) : (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.015 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => handleOpenApply(opp)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      Candidatar / Propor Serviços
                    </motion.button>
                  )}
                </div>
              </KeilaSpotlightCard>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Service Provider Activation Strip */}
      {!professional && (
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
              Acesso Prioritário ao Mercado
            </p>
            <p className="font-display text-base font-bold text-white">
              Ative o seu Perfil Profissional para apresentar portfólio validado às empresas
              empregadoras.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenProPortal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            Ativar Perfil Profissional
          </button>
        </div>
      )}

      {/* Application Modal */}
      {applyingOpp && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setApplyingOpp(null)}
        >
          <form
            onSubmit={handleSubmitApplication}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#10151F] border border-white/[0.1] rounded-xl max-w-lg w-full p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-sky-400">{applyingOpp.opportunityCode}</p>
                <h3 className="font-display text-lg font-bold text-white mt-0.5">
                  Candidatura · {applyingOpp.companyName}
                </h3>
                <p className="text-xs text-slate-400 mt-1">{applyingOpp.roleOrServiceNeed}</p>
              </div>
              <button
                type="button"
                onClick={() => setApplyingOpp(null)}
                aria-label="Fechar candidatura"
                className="p-1.5 text-slate-400 hover:text-white hover:bg-white/[0.06] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Apresentação profissional e proposta de prestação de serviços
              </label>
              <textarea
                required
                minLength={20}
                rows={5}
                value={pitchMessage}
                onChange={(e) => setPitchMessage(e.target.value)}
                placeholder="Descreva a sua experiência técnica, certificações, disponibilidade geográfica (Angola ou Diáspora) e como pode apoiar esta empresa."
                className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setApplyingOpp(null)}
                className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingApp}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingApp ? 'A enviar...' : 'Enviar Candidatura'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
