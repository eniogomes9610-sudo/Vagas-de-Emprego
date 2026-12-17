'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  ANGOLA_PROVINCES,
  DIASPORA_REGIONS,
  PROFESSIONAL_PLANS,
  PROVINCE_LABELS,
  PROVINCES_MUNICIPALITIES,
} from '@/src/lib/locations.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import { ProfessionalFeedbackSection } from './ProfessionalFeedbackSection.tsx';
import type {
  EmployerOpportunityItem,
  MarketplaceProfessional,
  ServiceCategory,
  SponsoredAdItem,
} from '@/src/types/marketplace.ts';

interface MarketplaceDiscoveryProps {
  categories: ServiceCategory[];
  professionals: MarketplaceProfessional[];
  sponsoredAds: SponsoredAdItem[];
  summary: {
    verifiedPros: number;
    diasporaPros: number;
    totalCompletedContracts: number;
    openRequests: number;
    categoriesCount: number;
  };
  platformRates: {
    defaultCommissionBps: number;
    proCommissionBps: number;
    enterpriseCommissionBps: number;
    profileBoostPriceKz: number;
    defaultLeadFeeKz: number;
  };
  loading: boolean;
  filters: {
    q: string;
    category: string;
    region: 'all' | 'angola' | 'diaspora';
    province: string;
    municipality: string;
    verifiedOnly: boolean;
  };
  onFiltersChange: (next: {
    q: string;
    category: string;
    region: 'all' | 'angola' | 'diaspora';
    province: string;
    municipality: string;
    verifiedOnly: boolean;
  }) => void;
  onRequestQuote: (targetPro?: MarketplaceProfessional | null) => void;
  onStartChat: (peerUserId: number, peerName: string) => void;
  onOpenProPortal: () => void;
  onOpenAiHub?: (tab?: 'keila' | 'social') => void;
  onOpenEmployers: () => void;
  employerPreview: {
    loading: boolean;
    opportunities: EmployerOpportunityItem[];
    summary: {
      totalActive: number;
      angolaCount: number;
      diasporaCount: number;
      myApplicationsCount: number;
    };
    autoScan: {
      enabled: boolean;
      lastScanAt: string | null;
      autoTriggeredNow: boolean;
    };
  };
}

export function MarketplaceDiscovery({
  categories,
  professionals,
  sponsoredAds,
  summary,
  platformRates,
  loading,
  filters,
  onFiltersChange,
  onRequestQuote,
  onStartChat,
  onOpenProPortal,
  onOpenAiHub,
  onOpenEmployers,
  employerPreview,
}: MarketplaceDiscoveryProps) {
  const { formatPrice } = useCurrency();
  const [selectedPro, setSelectedPro] = useState<MarketplaceProfessional | null>(null);
  const [modalTab, setModalTab] = useState<'services' | 'portfolio' | 'reviews'>('services');
  const [searchInput, setSearchInput] = useState(filters.q);

  const openProModal = (
    pro: MarketplaceProfessional,
    initialTab: 'services' | 'portfolio' | 'reviews' = 'services',
  ) => {
    setModalTab(initialTab);
    setSelectedPro(pro);
  };

  const municipalities = useMemo(() => {
    if (!filters.province || filters.province === 'all') return [];
    return PROVINCES_MUNICIPALITIES[filters.province] ?? [];
  }, [filters.province]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFiltersChange({ ...filters, q: searchInput });
  };

  const hasActiveFilters =
    Boolean(filters.q) ||
    filters.category !== 'all' ||
    filters.region !== 'all' ||
    filters.province !== 'all' ||
    filters.verifiedOnly;

  const filterGridKey = `${filters.region}:${filters.category}:${filters.province}:${filters.municipality}:${filters.verifiedOnly ? 'v' : 'a'}:${filters.q}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10 pb-20">
      {/* 1. Executive Workspace Header & 4-Column KPI Strip */}
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-400">
              Angola &amp; Diáspora · Diretório Certificado · Multi-Moeda
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Profissionais Verificados e Contratação Protegida
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Pesquise prestadores validados por província ou diáspora, compare propostas formais e
              acompanhe oportunidades reais de empresas empregadoras.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={onOpenEmployers}
              className="group/radar inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-200 bg-[#10151F] border border-white/[0.1] hover:border-sky-400/40 hover:text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Radar className="w-4 h-4 text-sky-400 transition-transform duration-200 group-hover/radar:rotate-12" />
              Radar Empregador ({employerPreview.loading ? '...' : employerPreview.summary.totalActive})
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => onRequestQuote(null)}
              className="group/cta inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Publicar Pedido de Orçamento
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
            </motion.button>
          </div>
        </div>

        {/* Hairline 4-Column KPI Bar */}
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-white/[0.06] overflow-hidden">
          <div className="p-5 transition-colors duration-200 hover:bg-white/[0.02]">
            <p className="text-xs text-slate-400">Profissionais verificados</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">
              {summary.verifiedPros}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {summary.categoriesCount} especialidades ativas
            </p>
          </div>
          <div className="p-5 transition-colors duration-200 hover:bg-white/[0.02]">
            <p className="text-xs text-slate-400">Empresas empregadoras IA</p>
            <p className="font-mono text-2xl font-semibold text-sky-400 tabular-nums mt-1">
              {employerPreview.loading ? '—' : employerPreview.summary.totalActive}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Angola ({employerPreview.summary.angolaCount}) · Diáspora (
              {employerPreview.summary.diasporaCount})
            </p>
          </div>
          <div className="p-5 transition-colors duration-200 hover:bg-white/[0.02]">
            <p className="text-xs text-slate-400">Contratos concluídos</p>
            <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums mt-1">
              {summary.totalCompletedContracts}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {summary.openRequests} pedido(s) em aberto
            </p>
          </div>
          <div className="p-5 transition-colors duration-200 hover:bg-white/[0.02]">
            <p className="text-xs text-slate-400">Cobertura Diáspora</p>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums mt-1">
              {summary.diasporaPros}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">AOA · USD · EUR · BRL</p>
          </div>
        </div>
      </section>

      {/* 2. Search & Location Filter Console + Directory */}
      <section className="space-y-6">
        <form
          onSubmit={handleSearchSubmit}
          className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filtrar abrangência regional"
              className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg"
            >
              {(
                [
                  { id: 'all', label: 'Angola e Diáspora' },
                  { id: 'angola', label: 'Apenas Angola' },
                  { id: 'diaspora', label: 'Apenas Diáspora' },
                ] as const
              ).map((scope) => {
                const isActive = filters.region === scope.id;
                return (
                  <motion.button
                    key={scope.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    whileTap={{ scale: 0.97 }}
                    onClick={() =>
                      onFiltersChange({
                        ...filters,
                        region: scope.id,
                        province: 'all',
                        municipality: 'all',
                      })
                    }
                    className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="discovery-region-tab"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 bg-blue-600 rounded-md"
                      />
                    )}
                    <span className="relative z-10">{scope.label}</span>
                  </motion.button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filters.verifiedOnly}
                onChange={(e) =>
                  onFiltersChange({ ...filters, verifiedOnly: e.target.checked })
                }
                className="rounded border-white/[0.2] bg-[#0C1018] text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              Apenas perfis validados
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Pesquisar especialidade, nome comercial, cidade..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-4">
              <select
                aria-label="Filtrar por província ou país da diáspora"
                value={filters.province}
                onChange={(e) =>
                  onFiltersChange({
                    ...filters,
                    province: e.target.value,
                    municipality: 'all',
                  })
                }
                className="w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="all" className="bg-[#0C1018]">
                  Todas as regiões (Angola e Diáspora)
                </option>
                {filters.region !== 'diaspora' && (
                  <optgroup label="Angola — Províncias" className="bg-[#0C1018]">
                    {ANGOLA_PROVINCES.map((prov) => (
                      <option key={prov} value={prov} className="bg-[#0C1018]">
                        {PROVINCE_LABELS[prov] ?? prov}
                      </option>
                    ))}
                  </optgroup>
                )}
                {filters.region !== 'angola' && (
                  <optgroup label="Diáspora — Países e Cidades" className="bg-[#0C1018]">
                    {DIASPORA_REGIONS.map((reg) => (
                      <option key={reg} value={reg} className="bg-[#0C1018]">
                        {PROVINCE_LABELS[reg] ?? reg}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="sm:col-span-3 flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Procurar
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    onFiltersChange({
                      q: '',
                      category: 'all',
                      region: 'all',
                      province: 'all',
                      municipality: 'all',
                      verifiedOnly: false,
                    });
                  }}
                  className="px-3 py-2.5 text-xs font-medium text-slate-400 hover:text-white border border-white/[0.1] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {municipalities.length > 0 && (
              <motion.div
                key="municipality-bar"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/[0.06]"
              >
                <span className="text-xs font-medium text-slate-400">Município / Cidade:</span>
                <select
                  aria-label="Filtrar por município ou cidade"
                  value={filters.municipality}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, municipality: e.target.value })
                  }
                  className="px-3 py-1.5 text-xs bg-[#0C1018] border border-white/[0.1] rounded-md text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  <option value="all">Todas as cidades / municípios</option>
                  {municipalities.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Category Tabs with Smooth Sliding Indicator */}
          <div
            role="tablist"
            aria-label="Filtrar por especialidade de serviço"
            className="flex items-center gap-1.5 overflow-x-auto pt-3 border-t border-white/[0.06]"
          >
            {[
              { id: 'all', slug: 'all', name: 'Todas as especialidades' },
              ...categories.map((cat) => ({ id: String(cat.id), slug: cat.slug, name: cat.name })),
            ].map((cat) => {
              const isSelected = filters.category === cat.slug;
              return (
                <motion.button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onFiltersChange({ ...filters, category: cat.slug })}
                  className={`relative px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'text-sky-200'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="discovery-category-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-blue-600/20 border border-blue-500/35 rounded-md"
                    />
                  )}
                  <span className="relative z-10">{cat.name}</span>
                </motion.button>
              );
            })}
          </div>
        </form>

        {/* Sponsored Ad Strip */}
        {sponsoredAds.length > 0 && (
          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#10151F] border border-white/[0.08] hover:border-sky-400/25 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                Destaque Patrocinado · {sponsoredAds[0].province}
                {sponsoredAds[0].businessName ? ` · ${sponsoredAds[0].businessName}` : ''}
              </p>
              <p className="text-sm font-semibold text-white">{sponsoredAds[0].title}</p>
              <p className="text-xs text-slate-400">{sponsoredAds[0].tagline}</p>
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                const matched = professionals.find(
                  (p) => p.id === sponsoredAds[0].professionalId,
                );
                if (matched) openProModal(matched, 'services');
                else onRequestQuote(null);
              }}
              className="px-4 py-2 text-xs font-semibold text-slate-200 bg-[#0C1018] border border-white/[0.1] hover:border-sky-400/40 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver Campanha
            </motion.button>
          </motion.div>
        )}

        {/* Professionals & Services 3-Column Animated Grid */}
        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div
              key="discovery-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-[16/10] bg-white/[0.04]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-1/2 bg-white/[0.06] rounded" />
                    <div className="h-5 w-3/4 bg-white/[0.06] rounded" />
                    <div className="h-4 w-full bg-white/[0.04] rounded" />
                  </div>
                </div>
              ))}
            </motion.div>
          ) : professionals.length === 0 ? (
            <motion.div
              key={`discovery-empty-${filterGridKey}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-4"
            >
              <p className="font-display text-lg font-semibold text-white">
                {hasActiveFilters
                  ? 'Nenhum profissional encontrado para os filtros aplicados.'
                  : 'Ainda sem profissionais registados no diretório.'}
              </p>
              <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                {hasActiveFilters
                  ? 'Limpe os filtros de província ou especialidade, ou publique um pedido aberto para receber propostas comerciais.'
                  : 'O diretório apresenta apenas perfis reais validados. Registe o seu perfil profissional ou publique um pedido de orçamento.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {hasActiveFilters ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setSearchInput('');
                      onFiltersChange({
                        q: '',
                        category: 'all',
                        region: 'all',
                        province: 'all',
                        municipality: 'all',
                        verifiedOnly: false,
                      });
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-200 border border-white/[0.12] rounded-lg hover:bg-white/[0.04] cursor-pointer"
                  >
                    Limpar filtros
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={onOpenProPortal}
                    className="px-4 py-2 text-xs font-semibold text-slate-200 border border-white/[0.12] rounded-lg hover:bg-white/[0.04] cursor-pointer"
                  >
                    Registar Perfil Profissional
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onRequestQuote(null)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 cursor-pointer"
                >
                  Publicar Pedido Aberto
                </motion.button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`discovery-grid-${filterGridKey}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {professionals.map((pro, idx) => (
                <motion.article
                  key={pro.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -4 }}
                  transition={{
                    opacity: { duration: 0.22, delay: Math.min(idx * 0.035, 0.18) },
                    y: { type: 'spring', stiffness: 400, damping: 30 },
                  }}
                  className="group/card relative bg-[#10151F] border border-white/[0.08] hover:border-sky-400/30 rounded-xl overflow-hidden flex flex-col justify-between transition-colors duration-200"
                >
                  {/* Subtle top hairline sheen revealed on hover */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent opacity-0 group-hover/card:opacity-100 transition-opacity duration-200 z-10"
                  />

                  <div>
                    <div
                      onClick={() => openProModal(pro, 'services')}
                      className="relative aspect-[16/10] bg-[#0C1018] cursor-pointer overflow-hidden"
                    >
                      <Image
                        src={pro.coverImageUrl || '/images/portfolio-electrical.jpg'}
                        alt={`Portfólio de ${pro.businessName}`}
                        fill
                        referrerPolicy="no-referrer"
                        className="object-cover transition-transform duration-500 ease-out group-hover/card:scale-[1.05]"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#10151F] via-[#10151F]/55 to-transparent" />
                      <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-[11px] font-medium text-sky-200 opacity-0 translate-y-1.5 group-hover/card:opacity-100 group-hover/card:translate-y-0 transition-all duration-200">
                        <span>
                          {pro.services.length > 0
                            ? `${pro.services.length} serviço(s) publicado(s)`
                            : 'Ver perfil completo'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          Explorar
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                        <span className="font-medium text-sky-400">{pro.categoryName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {PROVINCE_LABELS[pro.province] ?? pro.province}, {pro.municipality}
                        </span>
                        {pro.country && pro.country !== 'Angola' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-200">Diáspora</span>
                          </>
                        )}
                        {pro.isFeatured && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-amber-400">Destaque</span>
                          </>
                        )}
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => openProModal(pro, 'services')}
                          className="text-left font-display text-base font-bold text-white group-hover/card:text-sky-200 transition-colors cursor-pointer"
                        >
                          {pro.businessName}
                        </button>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {pro.headline}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openProModal(pro, 'reviews')}
                          title="Ver feedback detalhado de clientes"
                          className="inline-flex items-center gap-1 font-medium text-slate-100 hover:text-amber-300 transition-colors tabular-nums cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 transition-transform duration-200 group-hover/card:scale-110" />
                          {pro.ratingCount > 0 ? pro.ratingAvg.toFixed(1) : 'Novo'}
                          {pro.ratingCount > 0 && (
                            <span className="text-slate-500 font-normal">({pro.ratingCount})</span>
                          )}
                        </button>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="tabular-nums">{pro.completedContracts} contratos</span>
                        {pro.verificationStatus === 'verified' && (
                          <>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Validado
                            </span>
                          </>
                        )}
                      </div>

                      {pro.services.length > 0 && (
                        <div className="pt-2.5 border-t border-white/[0.06] space-y-1.5">
                          {pro.services.slice(0, 2).map((svc) => (
                            <button
                              key={svc.id}
                              type="button"
                              onClick={() => openProModal(pro, 'services')}
                              className="w-full flex items-center justify-between gap-3 text-left text-xs py-1 px-1.5 -mx-1.5 rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer group/svc"
                            >
                              <span className="text-slate-300 group-hover/svc:text-white truncate transition-colors">
                                {svc.title}
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-sky-400 tabular-nums shrink-0">
                                {formatPrice(svc.basePriceKz)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-5 py-3.5 border-t border-white/[0.06] bg-[#0C1018]/40 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-slate-500">Serviços desde</p>
                      <p className="font-mono text-sm font-semibold text-white tabular-nums">
                        {pro.minPriceKz ? formatPrice(pro.minPriceKz) : 'Sob orçamento'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => openProModal(pro, 'services')}
                        className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white border border-white/[0.1] hover:border-sky-400/35 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Ver perfil
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => onRequestQuote(pro)}
                        className="group/btn inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Orçamento
                        <ArrowRight className="w-3 h-3 transition-transform duration-150 group-hover/btn:translate-x-0.5" />
                      </motion.button>
                    </div>
                  </div>
                </motion.article>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 3. Institutional Intelligence Row: Employer Radar List + Governance & AI Suite */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Cols: Live Employer Radar Feed (Single Elevation Hairline List) */}
        <div className="lg:col-span-7 bg-[#10151F] border border-white/[0.08] rounded-xl flex flex-col justify-between overflow-hidden">
          <div className="px-6 py-5 border-b border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                Radar Empregador IA · Pesquisa Autónoma
              </p>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Empresas Empregadoras e Bolsas de Fornecedores
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenEmployers}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Abrir Radar ({employerPreview.summary.totalActive})
            </button>
          </div>

          {employerPreview.loading ? (
            <div className="divide-y divide-white/[0.06]">
              {[1, 2, 3].map((i) => (
                <div key={i} className="px-6 py-4 space-y-2 animate-pulse">
                  <div className="h-3 w-1/3 bg-white/[0.06] rounded" />
                  <div className="h-4 w-2/3 bg-white/[0.06] rounded" />
                </div>
              ))}
            </div>
          ) : employerPreview.opportunities.length > 0 ? (
            <div className="divide-y divide-white/[0.06]">
              {employerPreview.opportunities.slice(0, 3).map((opp, idx) => (
                <motion.div
                  key={opp.id}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: idx * 0.06,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="group/opp relative px-6 py-4 hover:bg-sky-400/[0.035] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-slate-400">
                      <span className="text-sky-400 font-semibold">{opp.sector}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {opp.region === 'diaspora' ? 'Diáspora' : 'Angola'} · {opp.locationLabel}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-white group-hover/opp:text-sky-100 transition-colors flex items-center gap-2 truncate">
                      <Building2 className="w-3.5 h-3.5 text-sky-400/80 shrink-0" />
                      <span className="truncate">{opp.companyName}</span>
                    </p>
                    <p className="text-xs text-slate-400 line-clamp-1">{opp.roleOrServiceNeed}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    {opp.sourceUrl ? (
                      <a
                        href={opp.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-400 whitespace-nowrap"
                      >
                        Fonte
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span className="text-slate-500 inline-flex items-center gap-1 whitespace-nowrap">
                        <Briefcase className="w-3.5 h-3.5" />
                        {opp.estimatedCompensation}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={onOpenEmployers}
                      className="inline-flex items-center font-semibold text-sky-400 hover:text-sky-300 whitespace-nowrap cursor-pointer transition-transform group-hover/opp:translate-x-0.5"
                    >
                      Detalhes →
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-slate-400">
                A IA está pronta para mapear empresas empregadoras reais em Angola e na Diáspora.
              </p>
              <button
                type="button"
                onClick={onOpenEmployers}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Iniciar Pesquisa IA
              </button>
            </div>
          )}

          <div className="px-6 py-3.5 bg-[#0C1018] border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Pesquisa web verificada · Atualização contínua para Angola e Diáspora</span>
            <button
              type="button"
              onClick={onOpenEmployers}
              className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
            >
              Explorar todas →
            </button>
          </div>
        </div>

        {/* Right 5 Cols: Contract Governance & AI Suite */}
        <div className="lg:col-span-5 bg-[#10151F] border border-white/[0.08] rounded-xl flex flex-col justify-between divide-y divide-white/[0.07]">
          <div className="p-6 space-y-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-400">
                Governança Contratual
              </p>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Fluxo em três etapas auditáveis
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <span className="font-mono text-sky-400 font-semibold shrink-0">01</span>
                <p className="text-slate-300 leading-relaxed">
                  <strong className="text-white">Pedido formal:</strong> escopo, província/diáspora
                  e orçamento indicativo.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-sky-400 font-semibold shrink-0">02</span>
                <p className="text-slate-300 leading-relaxed">
                  <strong className="text-white">Propostas comparáveis:</strong> valores, prazos e
                  esclarecimento direto no chat.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-sky-400 font-semibold shrink-0">03</span>
                <p className="text-slate-300 leading-relaxed">
                  <strong className="text-white">Contrato protegido:</strong> MCX, SEPA, PIX, USD e
                  alerta de comissão pela IA Keila.
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-3.5 bg-[#0C1018]/60">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                Automação Inteligente Vagas de emprego
              </p>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Consulte os extratos de comissão da IA Keila ou partilhe o seu convite oficial nas
                redes sociais.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenAiHub && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAiHub('keila')}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Alertas IA Keila
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAiHub('social')}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-200 border border-white/[0.12] hover:border-white/[0.24] hover:text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Convites Sociais
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onOpenProPortal}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4 whitespace-nowrap cursor-pointer"
              >
                Portal Profissional
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Transparent Commission Schedule (Unified Single-Elevation Matrix) */}
      <section className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-white/[0.07] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
              Estrutura de Comissões e Monetização Transparente
            </p>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              Taxas aplicadas automaticamente por contrato concluído
            </h2>
          </div>
          <button
            type="button"
            onClick={onOpenProPortal}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer self-start md:self-auto"
          >
            Gerir Plano Profissional
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.07]">
          {PROFESSIONAL_PLANS.map((plan) => {
            const liveRateBps =
              plan.id === 'free'
                ? platformRates.defaultCommissionBps
                : plan.id === 'pro'
                  ? platformRates.proCommissionBps
                  : platformRates.enterpriseCommissionBps;
            const commissionPct = (liveRateBps / 100).toFixed(liveRateBps % 100 === 0 ? 0 : 1);
            const netSharePct = ((10000 - liveRateBps) / 100).toFixed(
              (10000 - liveRateBps) % 100 === 0 ? 0 : 1,
            );

            return (
              <div key={plan.id} className="p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">{plan.audience}</span>
                    <span className="font-mono font-semibold text-sky-400 tabular-nums">
                      {commissionPct}% taxa
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-white">{plan.name}</h3>
                    <p className="font-mono text-xl font-bold text-white tabular-nums mt-0.5">
                      {plan.monthlyPriceKz === 0
                        ? 'Gratuito'
                        : `${formatPrice(plan.monthlyPriceKz)}/mês`}
                    </p>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-400">
                    {plan.features.map((feat) => (
                      <li key={feat} className="leading-relaxed">
                        · {feat}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                  <span className="text-slate-500">Comissão Vagas de emprego: {commissionPct}%</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    Líquido: {netSharePct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Complementary Visibility Streams */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] bg-[#0C1018] border-t border-white/[0.07]">
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-300">Destaque de Perfil (14 dias)</p>
            <p className="font-mono text-sm font-semibold text-sky-400 tabular-nums mt-0.5">
              {formatPrice(platformRates.profileBoostPriceKz)}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-300">Oportunidades Qualificadas</p>
            <p className="font-mono text-sm font-semibold text-sky-400 tabular-nums mt-0.5">
              Desde {formatPrice(platformRates.defaultLeadFeeKz)}
            </p>
          </div>
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-300">Publicidade Segmentada</p>
            <p className="font-mono text-sm font-semibold text-sky-400 tabular-nums mt-0.5">
              Desde {formatPrice(3000)}/dia
            </p>
          </div>
        </div>

        {/* Mandatory Platform Intermediation & Anti-Fraud Policy Strip */}
        <div className="px-6 py-5 bg-[#090C12]/70 border-t border-white/[0.08] space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Vínculo Financeiro Obrigatório e Proteção Anti-Fraude Vagas de emprego
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-white">Comissão retida na fonte</p>
              <p className="text-slate-400 leading-relaxed">
                Deduzida automaticamente na custódia antes do repasse líquido, eliminando cobranças
                manuais e calotes.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-white">Custódia + PIN de 6 dígitos</p>
              <p className="text-slate-400 leading-relaxed">
                Fundos selados com hash SHA-256 e libertados apenas quando o cliente valida a
                entrega com o seu PIN.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-white">Escudo anti-desvio ativo</p>
              <p className="text-slate-400 leading-relaxed">
                Telefones, WhatsApp, IBAN/PIX e propostas fora da plataforma são bloqueados com
                registo automático (3 infrações = suspensão).
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-white">Congelamento em disputa</p>
              <p className="text-slate-400 leading-relaxed">
                Reclamações bloqueiam imediatamente a libertação até arbitragem administrativa e
                auditoria da IA Keila.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Professional Detail Modal with Smooth Tabbed Sections */}
      <AnimatePresence>
        {selectedPro && (
          <motion.div
            key="pro-detail-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setSelectedPro(null)}
          >
            <motion.div
              key={`pro-detail-${selectedPro.id}`}
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="bg-[#10151F] border border-white/[0.1] rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 z-10 bg-[#10151F]/95 backdrop-blur-md border-b border-white/[0.08] px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-sky-400">
                    {selectedPro.categoryName} ·{' '}
                    {PROVINCE_LABELS[selectedPro.province] ?? selectedPro.province},{' '}
                    {selectedPro.municipality}
                  </p>
                  <h3 className="font-display text-xl font-bold text-white">
                    {selectedPro.businessName}
                  </h3>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setSelectedPro(null)}
                  aria-label="Fechar detalhes"
                  className="p-2 text-slate-400 hover:text-white hover:bg-white/[0.06] rounded-lg cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>

              <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  <div className="md:col-span-5 relative aspect-[4/3] rounded-xl overflow-hidden bg-[#0C1018] border border-white/[0.08]">
                    <Image
                      src={selectedPro.coverImageUrl || '/images/portfolio-electrical.jpg'}
                      alt={selectedPro.businessName}
                      fill
                      referrerPolicy="no-referrer"
                      className="object-cover"
                      sizes="(max-width: 768px) 100vw, 40vw"
                    />
                  </div>
                  <div className="md:col-span-7 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                        {selectedPro.verificationStatus === 'verified' && (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                            <CheckCircle2 className="w-4 h-4" />
                            Perfil Validado pela plataforma Vagas de emprego
                          </span>
                        )}
                        <span>·</span>
                        <span className="tabular-nums">
                          {selectedPro.yearsExperience} anos de experiência
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {selectedPro.completedContracts} contratos concluídos
                        </span>
                      </div>
                      <p className="text-base font-medium text-white">{selectedPro.headline}</p>
                      <p className="text-sm text-slate-300 leading-relaxed">{selectedPro.bio}</p>
                      {selectedPro.address && (
                        <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-sky-400" />
                          {selectedPro.address}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          const target = selectedPro;
                          setSelectedPro(null);
                          onRequestQuote(target);
                        }}
                        className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
                      >
                        Solicitar Orçamento Direto
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          const uid = selectedPro.userId;
                          const name = selectedPro.businessName;
                          setSelectedPro(null);
                          onStartChat(uid, name);
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 border border-white/[0.12] hover:border-white/[0.24] rounded-lg transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                        Conversar no Chat
                      </motion.button>
                    </div>
                  </div>
                </div>

                {/* Modal Tab Bar with Sliding Spring Indicator */}
                <div className="border-t border-white/[0.08] pt-5 space-y-5">
                  <div
                    role="tablist"
                    aria-label="Secções do perfil profissional"
                    className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg max-w-full overflow-x-auto"
                  >
                    {(
                      [
                        {
                          id: 'services',
                          label: `Serviços e Preçário (${selectedPro.services.length})`,
                        },
                        {
                          id: 'portfolio',
                          label: `Portfólio (${selectedPro.portfolio.length})`,
                        },
                        {
                          id: 'reviews',
                          label: `Avaliações (${selectedPro.reviews.length})`,
                        },
                      ] as const
                    ).map((t) => {
                      const isActive = modalTab === t.id;
                      return (
                        <motion.button
                          key={t.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setModalTab(t.id)}
                          className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="pro-detail-modal-tab"
                              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                              className="absolute inset-0 bg-blue-600 rounded-md"
                            />
                          )}
                          <span className="relative z-10">{t.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  <AnimatePresence mode="wait">
                    {modalTab === 'services' && (
                      <motion.div
                        key="modal-tab-services"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-3"
                      >
                        {selectedPro.services.length === 0 ? (
                          <p className="text-sm text-slate-400">
                            Este profissional trabalha mediante orçamento personalizado.
                          </p>
                        ) : (
                          <div className="divide-y divide-white/[0.07] border border-white/[0.08] rounded-xl overflow-hidden">
                            {selectedPro.services.map((svc, idx) => (
                              <motion.div
                                key={svc.id}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.18, delay: Math.min(idx * 0.04, 0.16) }}
                                className="p-4 bg-[#0C1018] hover:bg-white/[0.03] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="space-y-1">
                                  <p className="text-sm font-semibold text-white">{svc.title}</p>
                                  <p className="text-xs text-slate-400">{svc.description}</p>
                                  {svc.estimatedDuration && (
                                    <p className="text-xs text-slate-500">
                                      Duração estimada: {svc.estimatedDuration}
                                    </p>
                                  )}
                                </div>
                                <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-2">
                                  <div>
                                    <p className="font-mono text-sm font-semibold text-sky-400 tabular-nums">
                                      {formatPrice(svc.basePriceKz)}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {svc.pricingType === 'hourly'
                                        ? 'Por hora'
                                        : svc.pricingType === 'quote'
                                          ? 'Valor indicativo'
                                          : 'Preço fixo base'}
                                    </p>
                                  </div>
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.96 }}
                                    onClick={() => {
                                      const target = selectedPro;
                                      setSelectedPro(null);
                                      onRequestQuote(target);
                                    }}
                                    className="px-3 py-1.5 text-[11px] font-semibold text-sky-300 border border-sky-500/35 hover:bg-sky-950/50 rounded-md whitespace-nowrap cursor-pointer transition-colors"
                                  >
                                    Pedir Orçamento
                                  </motion.button>
                                </div>
                              </motion.div>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}

                    {modalTab === 'portfolio' && (
                      <motion.div
                        key="modal-tab-portfolio"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      >
                        {selectedPro.portfolio.length === 0 ? (
                          <p className="text-sm text-slate-400">
                            Ainda sem fotografias de portfólio publicadas.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {selectedPro.portfolio.map((item, idx) => (
                              <motion.div
                                key={item.id}
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.2, delay: Math.min(idx * 0.04, 0.16) }}
                                className="group/port space-y-2"
                              >
                                <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-[#0C1018] border border-white/[0.08]">
                                  <Image
                                    src={item.imageUrl}
                                    alt={item.title}
                                    fill
                                    referrerPolicy="no-referrer"
                                    className="object-cover transition-transform duration-500 ease-out group-hover/port:scale-[1.04]"
                                    sizes="(max-width: 640px) 100vw, 45vw"
                                  />
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-white">{item.title}</p>
                                  <p className="text-xs text-slate-400">
                                    {item.categoryLabel || selectedPro.categoryName}
                                    {item.completedYear ? ` · ${item.completedYear}` : ''}
                                  </p>
                                  {item.description && (
                                    <p className="text-xs text-slate-400 mt-0.5">
                                      {item.description}
                                    </p>
                                  )}
                                </div>
                              </motion.div>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}

                    {modalTab === 'reviews' && (
                      <motion.div
                        key="modal-tab-reviews"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <ProfessionalFeedbackSection
                          key={selectedPro.id}
                          reviews={selectedPro.reviews}
                          ratingAvg={selectedPro.ratingAvg}
                          ratingCount={selectedPro.ratingCount}
                          layoutScope={`modal-feedback-${selectedPro.id}`}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
