'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ImagePlus,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import {
  ANGOLA_PROVINCES,
  CONTRACT_STATUS_LABELS,
  DIASPORA_REGIONS,
  PROFESSIONAL_PLANS,
  PROPOSAL_STATUS_LABELS,
  PROVINCE_LABELS,
  PROVINCES_MUNICIPALITIES,
} from '@/src/lib/locations.ts';
import {
  CURRENCY_LIST,
  formatAmountFromKz,
  getDefaultProviderForCurrency,
  getProvidersForCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from '@/src/lib/currencies.ts';
import { useCurrency } from './CurrencyProvider.tsx';
import { PaymentSettingsPanel } from './PaymentSettingsPanel.tsx';
import { ProfessionalFeedbackSection } from './ProfessionalFeedbackSection.tsx';
import type {
  ContractItem,
  OpportunityItem,
  PortfolioItem,
  ProfessionalProfile,
  ServiceCategory,
  ServiceItem,
} from '@/src/types/marketplace.ts';

interface ProfessionalPortalProps {
  professional: ProfessionalProfile | null;
  categories: ServiceCategory[];
  onRefreshProfile: () => Promise<void>;
  onStartChat: (peerUserId: number, peerName: string) => void;
  onNotify: (msg: string) => void;
  onOpenAiHub?: (tab?: 'keila' | 'social') => void;
}

type ProTab =
  | 'opportunities'
  | 'contracts'
  | 'services'
  | 'earnings'
  | 'plans'
  | 'payments'
  | 'profile';

const CURATED_PHOTOS = [
  { label: 'Instalação Elétrica', url: '/images/portfolio-electrical.jpg' },
  { label: 'Hidráulica / Casa de Banho', url: '/images/portfolio-plumbing.jpg' },
  { label: 'Estúdio Design / Marca', url: '/images/portfolio-design.jpg' },
  { label: 'Oficina / Diagnóstico', url: '/images/portfolio-mechanic.jpg' },
  { label: 'Inspeção Técnica', url: '/images/hero-craftsman.jpg' },
];

export function ProfessionalPortal({
  professional,
  categories,
  onRefreshProfile,
  onStartChat,
  onNotify,
  onOpenAiHub,
}: ProfessionalPortalProps) {
  const { currency: displayCurrency, formatPrice } = useCurrency();
  const [tab, setTab] = useState<ProTab>(professional ? 'opportunities' : 'profile');
  const [billingCurrency, setBillingCurrency] = useState<CurrencyCode>(displayCurrency);
  const [billingProvider, setBillingProvider] = useState<PaymentProviderId>(
    getDefaultProviderForCurrency(displayCurrency),
  );
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([]);
  const [myProposals, setMyProposals] = useState<
    Array<{
      id: number;
      proposalCode: string;
      requestCode: string;
      requestTitle: string;
      clientId: number;
      clientName: string;
      proposedPriceKz: number;
      estimatedDays: number;
      scopeMessage: string;
      status: string;
    }>
  >([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [earnings, setEarnings] = useState<{
    completedNetKz: number;
    escrowPendingKz: number;
    commissionsPaidKz: number;
    completedCount: number;
  } | null>(null);
  const [myServices, setMyServices] = useState<ServiceItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [proReviews, setProReviews] = useState<
    Array<{ id: number; rating: number; comment: string; reviewerName?: string; createdAt: string }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Profile form state
  const [businessName, setBusinessName] = useState(professional?.businessName ?? '');
  const [headline, setHeadline] = useState(professional?.headline ?? '');
  const [bio, setBio] = useState(professional?.bio ?? '');
  const [primaryCategoryId, setPrimaryCategoryId] = useState<number>(
    professional?.primaryCategoryId ?? categories[0]?.id ?? 1,
  );
  const [province, setProvince] = useState(professional?.province ?? 'Luanda');
  const [municipality, setMunicipality] = useState(
    professional?.municipality ?? PROVINCES_MUNICIPALITIES['Luanda'][0],
  );
  const [address, setAddress] = useState(professional?.address ?? '');
  const [servesDiaspora, setServesDiaspora] = useState(professional?.servesDiaspora ?? true);
  const [yearsExperience, setYearsExperience] = useState(professional?.yearsExperience ?? 0);
  const [coverImageUrl, setCoverImageUrl] = useState(
    professional?.coverImageUrl ?? '/images/portfolio-electrical.jpg',
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Proposal form modal state
  const [proposalTarget, setProposalTarget] = useState<OpportunityItem | null>(null);
  const [proposedPriceKz, setProposedPriceKz] = useState('');
  const [estimatedDays, setEstimatedDays] = useState('');
  const [scopeMessage, setScopeMessage] = useState('');
  const [submittingProposal, setSubmittingProposal] = useState(false);

  // New Service form state
  const [svcTitle, setSvcTitle] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcPricingType, setSvcPricingType] = useState<'fixed' | 'hourly' | 'quote'>('fixed');
  const [svcPriceKz, setSvcPriceKz] = useState('');
  const [svcDuration, setSvcDuration] = useState('');

  // New Portfolio form state
  const [portTitle, setPortTitle] = useState('');
  const [portDesc, setPortDesc] = useState('');
  const [portImageUrl, setPortImageUrl] = useState('/images/portfolio-electrical.jpg');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Sponsored Ad state
  const [adTitle, setAdTitle] = useState('');
  const [adTagline, setAdTagline] = useState('');
  const [adBudgetKz, setAdBudgetKz] = useState('');

  const municipalities = useMemo(
    () => PROVINCES_MUNICIPALITIES[province] ?? ['Luanda'],
    [province],
  );

  const loadWorkspace = useCallback(async () => {
    if (!professional) return;
    try {
      const [reqRes, propRes, ctrRes, svcRes, portRes, detailRes] = await Promise.all([
        authFetch('/api/requests'),
        authFetch('/api/proposals'),
        authFetch('/api/contracts'),
        authFetch('/api/services'),
        authFetch('/api/portfolio'),
        authFetch(`/api/professionals/${professional.id}`),
      ]);

      const [reqData, propData, ctrData, svcData, portData, detailData] = await Promise.all([
        reqRes.json(),
        propRes.json(),
        ctrRes.json(),
        svcRes.json(),
        portRes.json(),
        detailRes.json(),
      ]);

      setOpportunities(reqData.availableOpportunities ?? []);
      setMyProposals(propData.proposals ?? []);
      setContracts(
        (ctrData.contracts ?? []).filter((c: ContractItem) => c.viewerRole === 'professional'),
      );
      setEarnings(ctrData.earnings ?? null);
      setMyServices(svcData.services ?? []);
      setPortfolio(portData.items ?? []);
      setProReviews(detailData.professional?.reviews ?? []);
      setError(null);
    } catch (err) {
      console.error(err);
      setError('Erro ao carregar dados do portal profissional.');
    } finally {
      setLoading(false);
    }
  }, [professional]);

  const professionalId = professional?.id ?? null;

  useEffect(() => {
    if (!professionalId) return;
    let active = true;
    (async () => {
      try {
        const [reqRes, propRes, ctrRes, svcRes, portRes, detailRes, payRes] = await Promise.all([
          authFetch('/api/requests'),
          authFetch('/api/proposals'),
          authFetch('/api/contracts'),
          authFetch('/api/services'),
          authFetch('/api/portfolio'),
          authFetch(`/api/professionals/${professionalId}`),
          authFetch('/api/payment-settings'),
        ]);

        const [reqData, propData, ctrData, svcData, portData, detailData, payData] =
          await Promise.all([
            reqRes.json(),
            propRes.json(),
            ctrRes.json(),
            svcRes.json(),
            portRes.json(),
            detailRes.json(),
            payRes.ok ? payRes.json() : Promise.resolve(null),
          ]);
        if (!active) return;
        setOpportunities(reqData.availableOpportunities ?? []);
        setMyProposals(propData.proposals ?? []);
        setContracts(
          (ctrData.contracts ?? []).filter((c: ContractItem) => c.viewerRole === 'professional'),
        );
        setEarnings(ctrData.earnings ?? null);
        setMyServices(svcData.services ?? []);
        setPortfolio(portData.items ?? []);
        setProReviews(detailData.professional?.reviews ?? []);
        if (payData?.preferences?.preferredCurrency) {
          const prefCur = payData.preferences.preferredCurrency as CurrencyCode;
          const prefProv = payData.preferences.defaultProvider as PaymentProviderId;
          setBillingCurrency(prefCur);
          setBillingProvider(
            isProviderSupportedForCurrency(prefProv, prefCur)
              ? prefProv
              : getDefaultProviderForCurrency(prefCur),
          );
        }
        setError(null);
      } catch (err) {
        if (!active) return;
        console.error(err);
        setError('Erro ao carregar dados do portal profissional.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [professionalId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      const res = await authFetch('/api/professionals', {
        method: 'POST',
        body: JSON.stringify({
          businessName,
          headline,
          bio,
          primaryCategoryId: Number(primaryCategoryId),
          province,
          municipality,
          address: address || undefined,
          servesDiaspora,
          yearsExperience: Number(yearsExperience),
          coverImageUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao guardar perfil');
      await onRefreshProfile();
      onNotify('Perfil profissional guardado com sucesso.');
      setTab('opportunities');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao guardar perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'portfolio' | 'cover',
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await authFetch('/api/uploads', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no upload da fotografia');
      if (target === 'portfolio') setPortImageUrl(data.url);
      else setCoverImageUrl(data.url);
      onNotify('Fotografia carregada com sucesso.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar fotografia.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalTarget) return;
    setSubmittingProposal(true);
    setError(null);
    try {
      const res = await authFetch('/api/proposals', {
        method: 'POST',
        body: JSON.stringify({
          requestId: proposalTarget.id,
          proposedPriceKz: Number(proposedPriceKz),
          estimatedDays: Number(estimatedDays),
          scopeMessage: scopeMessage.trim(),
          paymentProvider: 'multicaixa_express',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar proposta');
      onNotify(`Proposta ${data.proposal?.proposalCode ?? ''} enviada ao cliente.`);
      setProposalTarget(null);
      setProposedPriceKz('');
      setScopeMessage('');
      await onRefreshProfile();
      await loadWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar proposta.');
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleContractStep = async (contractId: number, action: 'start_work' | 'deliver_work') => {
    setError(null);
    try {
      const res = await authFetch('/api/contracts', {
        method: 'PATCH',
        body: JSON.stringify({ contractId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar contrato');
      onNotify(
        action === 'start_work'
          ? 'Execução iniciada e notificada ao cliente.'
          : 'Serviço marcado como entregue para validação final.',
      );
      await loadWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro na atualização.');
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!professional) return;
    setError(null);
    try {
      const res = await authFetch('/api/services', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: professional.primaryCategoryId,
          title: svcTitle.trim(),
          description: svcDesc.trim(),
          pricingType: svcPricingType,
          basePriceKz: Number(svcPriceKz),
          estimatedDuration: svcDuration.trim() || undefined,
          province: professional.province,
          municipality: professional.municipality,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao publicar serviço');
      setSvcTitle('');
      setSvcDesc('');
      setSvcPriceKz('');
      setSvcDuration('');
      onNotify('Serviço publicado no diretório.');
      await loadWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao publicar serviço.');
    }
  };

  const handleDeleteService = async (id: number) => {
    await authFetch(`/api/services?id=${id}`, { method: 'DELETE' });
    onNotify('Serviço removido.');
    await loadWorkspace();
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/portfolio', {
        method: 'POST',
        body: JSON.stringify({
          title: portTitle.trim(),
          description: portDesc.trim() || undefined,
          imageUrl: portImageUrl,
          completedYear: new Date().getFullYear(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao adicionar ao portfólio');
      setPortTitle('');
      setPortDesc('');
      onNotify('Projeto adicionado ao seu portfólio.');
      await loadWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao guardar projeto.');
    }
  };

  const handleDeletePortfolio = async (id: number) => {
    await authFetch(`/api/portfolio?id=${id}`, { method: 'DELETE' });
    onNotify('Item removido do portfólio.');
    await loadWorkspace();
  };

  const handleMonetization = async (payload: Record<string, unknown>, successMsg: string) => {
    setError(null);
    try {
      const res = await authFetch('/api/monetization', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no processamento');
      onNotify(`${successMsg}${data.transactionRef ? ` (${data.transactionRef})` : ''}`);
      await onRefreshProfile();
      await loadWorkspace();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao processar operação.');
    }
  };

  const inputCls =
    'w-full px-3 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs font-mono text-sky-400">Portal do Profissional</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            {professional ? professional.businessName : 'Criar Perfil Profissional'}
          </h1>
          {professional ? (
            <p className="text-xs text-slate-400 mt-1.5">
              Plano <strong className="uppercase text-white">{professional.planTier}</strong> ·
              Comissão{' '}
              <span className="font-mono text-sky-400">
                {(professional.commissionRateBps / 100).toFixed(1)}%
              </span>{' '}
              · <span className="font-mono text-white">{professional.leadCredits}</span> créditos de
              oportunidade ·{' '}
              <span
                className={
                  professional.verificationStatus === 'verified'
                    ? 'text-emerald-400 font-semibold'
                    : 'text-amber-400 font-semibold'
                }
              >
                {professional.verificationStatus === 'verified'
                  ? 'Perfil Validado'
                  : professional.verificationStatus === 'rejected'
                    ? 'Revisão necessária'
                    : 'Aguarda validação administrativa'}
              </span>
            </p>
          ) : (
            <p className="text-sm text-slate-400 mt-1">
              Registe a sua especialidade, localização e portfólio para receber pedidos de orçamento
              e enviar propostas.
            </p>
          )}
        </div>
      </div>

      {professional && (
        <div className="flex items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg overflow-x-auto">
          {[
            { id: 'opportunities', label: `Oportunidades (${opportunities.length})` },
            { id: 'contracts', label: `Propostas e Contratos (${contracts.length})` },
            { id: 'services', label: 'Serviços e Portfólio' },
            { id: 'earnings', label: 'Rendimentos e Avaliações' },
            { id: 'plans', label: 'Planos e Destaque' },
            { id: 'payments', label: 'Taxas e Pagamentos' },
            { id: 'profile', label: 'Perfil' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as ProTab)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="p-4 text-sm text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl">
          {error}
        </div>
      )}

      {/* TAB: PROFILE ONBOARDING / EDIT */}
      {(!professional || tab === 'profile') && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 sm:p-8 max-w-3xl space-y-5"
        >
          <h2 className="font-display text-xl font-bold text-white">
            {professional ? 'Editar Dados Profissionais' : 'Ativar Conta Profissional'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Nome comercial ou profissional
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Ex: Silva Instalações Elétricas"
                className={inputCls}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Especialidade principal
              </label>
              <select
                value={primaryCategoryId}
                onChange={(e) => setPrimaryCategoryId(Number(e.target.value))}
                className={inputCls}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id} className="bg-slate-900">
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              Título de apresentação (Headline)
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Ex: Eletricista certificado em quadros residenciais e energia solar"
              className={inputCls}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              Descrição da experiência e garantias
            </label>
            <textarea
              required
              minLength={15}
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Apresente a sua equipa, certificações, zonas de atuação e método de trabalho."
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Província (Angola) ou País (Diáspora)
              </label>
              <select
                value={province}
                onChange={(e) => {
                  setProvince(e.target.value);
                  setMunicipality(
                    PROVINCES_MUNICIPALITIES[e.target.value]?.[0] ?? e.target.value,
                  );
                }}
                className={inputCls}
              >
                <optgroup label="Angola — Províncias" className="bg-slate-900">
                  {ANGOLA_PROVINCES.map((prov) => (
                    <option key={prov} value={prov} className="bg-slate-900">
                      {PROVINCE_LABELS[prov] ?? prov}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Diáspora — Países e Cidades" className="bg-slate-900">
                  {DIASPORA_REGIONS.map((reg) => (
                    <option key={reg} value={reg} className="bg-slate-900">
                      {PROVINCE_LABELS[reg] ?? reg}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Município / Cidade
              </label>
              <select
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                className={inputCls}
              >
                {municipalities.map((m) => (
                  <option key={m} value={m} className="bg-slate-900">
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Anos de experiência
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={yearsExperience}
                onChange={(e) => setYearsExperience(Number(e.target.value))}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              Morada comercial ou zona de base (opcional)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Ex: Talatona, Via S8 / Lisboa, Parque das Nações"
              className={inputCls}
            />
          </div>

          <label className="flex items-start gap-2.5 p-3.5 bg-[#0C1018] border border-white/[0.07] rounded-xl text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={servesDiaspora}
              onChange={(e) => setServesDiaspora(e.target.checked)}
              className="mt-0.5 rounded border-slate-600 bg-slate-950 text-blue-600"
            />
            <span>
              <strong className="text-white">Atender clientes da Diáspora</strong> — Aceitar
              encomendas remotas e liquidações multi-moeda (Kz, USD, EUR e BRL).
            </span>
          </label>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Fotografia de capa do perfil
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                className="px-3 py-2 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
              >
                {CURATED_PHOTOS.map((p) => (
                  <option key={p.url} value={p.url} className="bg-slate-900">
                    {p.label}
                  </option>
                ))}
                {!CURATED_PHOTOS.some((p) => p.url === coverImageUrl) && (
                  <option value={coverImageUrl} className="bg-slate-900">
                    Fotografia carregada
                  </option>
                )}
              </select>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-sky-400 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'A carregar...' : 'Carregar foto'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(e, 'cover')}
                />
              </label>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingProfile ? 'A guardar...' : 'Guardar Perfil Profissional'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: OPPORTUNITIES */}
      {professional && tab === 'opportunities' && (
        <div className="space-y-5">
          {loading ? (
            <div className="h-36 bg-[#10151F] border border-white/[0.08] rounded-xl animate-pulse" />
          ) : opportunities.length === 0 ? (
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center">
              <p className="text-sm text-slate-400">
                Não existem pedidos abertos de momento. Assim que clientes publicarem novos pedidos,
                aparecerão aqui para envio de propostas.
              </p>
            </div>
          ) : (
            opportunities.map((opp) => (
              <div
                key={opp.id}
                className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-white">{opp.requestCode}</span>
                    <span>·</span>
                    <span>{opp.categoryName}</span>
                    <span>·</span>
                    <span>
                      {PROVINCE_LABELS[opp.province] ?? opp.province}, {opp.municipality}
                    </span>
                    {opp.isDirectRequest && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-sky-400">Pedido direto para si</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">{opp.title}</h3>
                  <p className="text-sm text-slate-300">{opp.description}</p>
                  <p className="text-xs text-slate-400 pt-1">
                    Cliente: <span className="font-medium text-slate-200">{opp.clientName}</span> ·
                    Orçamento:{' '}
                    <span className="font-mono font-medium text-white">
                      {opp.budgetMinKz || opp.budgetMaxKz
                        ? `${formatPrice(opp.budgetMinKz ?? 0)} – ${formatPrice(opp.budgetMaxKz ?? 0)}`
                        : 'A definir'}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartChat(opp.clientId, opp.clientName)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-sky-400 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Contactar
                  </button>
                  {opp.myProposal ? (
                    <span className="text-xs font-semibold text-emerald-400 font-mono">
                      Proposta {opp.myProposal.proposalCode} (
                      {formatPrice(opp.myProposal.proposedPriceKz)})
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setProposalTarget(opp);
                        setProposedPriceKz(String(opp.budgetMaxKz ?? opp.budgetMinKz ?? 50000));
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                    >
                      Enviar Proposta
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: PROPOSALS & CONTRACTS */}
      {professional && tab === 'contracts' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h2 className="font-display text-xl font-bold text-white">
              Contratos Ativos e Concluídos ({contracts.length})
            </h2>
            {contracts.length === 0 ? (
              <p className="text-sm text-slate-400">
                Ainda não possui contratos adjudicados. Envie propostas em Oportunidades.
              </p>
            ) : (
              contracts.map((ctr) => (
                <div
                  key={ctr.id}
                  className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-400">
                        <span className="font-mono font-semibold text-white">
                          {ctr.contractCode}
                        </span>{' '}
                        · Cliente:{' '}
                        <span className="font-medium text-slate-200">{ctr.clientName}</span> ·{' '}
                        <span className="font-semibold text-sky-400">
                          {CONTRACT_STATUS_LABELS[ctr.status] ?? ctr.status}
                        </span>
                      </p>
                      <h3 className="font-display text-lg font-bold text-white">
                        {ctr.requestTitle}
                      </h3>
                    </div>
                    <div className="md:text-right font-mono tabular-nums">
                      <p className="text-xs text-slate-400">Valor líquido a receber</p>
                      <p className="text-lg font-bold text-emerald-400">
                        {formatPrice(ctr.professionalNetKz)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Bruto {formatPrice(ctr.agreedPriceKz)} · Comissão{' '}
                        {formatPrice(ctr.platformCommissionKz)}
                      </p>
                    </div>
                  </div>

                  {/* Escrow Custody Guarantee Bar for Professional */}
                  <div className="bg-[#0C1018] border border-white/[0.08] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {ctr.status === 'pending_payment' ? (
                        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : ctr.status === 'disputed' || ctr.payoutStatus === 'frozen_dispute' ? (
                        <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      <span className="text-slate-300">
                        {ctr.status === 'pending_payment'
                          ? 'A aguardar depósito em Custódia Vagas de emprego — não inicie o trabalho nem aceite pagamento por fora.'
                          : ctr.status === 'disputed' || ctr.payoutStatus === 'frozen_dispute'
                            ? 'Fundos congelados em mediação administrativa até resolução da disputa.'
                            : ctr.status === 'completed'
                              ? 'Comissão retida na fonte · Valor líquido libertado após validação por PIN do cliente.'
                              : 'Custódia Vagas de emprego garantida · Comissão retida na fonte · Líquido protegido até validação por PIN.'}
                      </span>
                    </div>
                    {ctr.receiptHash && (
                      <span className="font-mono text-[11px] text-sky-400">
                        Selo {ctr.receiptHash}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onStartChat(ctr.clientId, ctr.clientName)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 hover:border-sky-400 rounded-lg cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Falar com Cliente
                    </button>
                    {ctr.status === 'funded_in_escrow' && (
                      <button
                        type="button"
                        onClick={() => void handleContractStep(ctr.id, 'start_work')}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                      >
                        Iniciar Execução
                      </button>
                    )}
                    {['funded_in_escrow', 'in_progress'].includes(ctr.status) && (
                      <button
                        type="button"
                        onClick={() => void handleContractStep(ctr.id, 'deliver_work')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Marcar como Entregue
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-4 border-t border-white/[0.08] pt-8">
            <h2 className="font-display text-xl font-bold text-white">
              Histórico de Propostas Enviadas ({myProposals.length})
            </h2>
            {myProposals.length === 0 ? (
              <p className="text-sm text-slate-400">Nenhuma proposta enviada ainda.</p>
            ) : (
              <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.08] bg-[#0C1018] text-xs text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Código</th>
                      <th className="py-3 px-4 font-semibold">Pedido</th>
                      <th className="py-3 px-4 font-semibold">Cliente</th>
                      <th className="py-3 px-4 font-semibold text-right">Valor</th>
                      <th className="py-3 px-4 font-semibold">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {myProposals.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono text-xs text-sky-400">
                          {p.proposalCode}
                        </td>
                        <td className="py-3 px-4 font-medium text-white">{p.requestTitle}</td>
                        <td className="py-3 px-4 text-slate-300">{p.clientName}</td>
                        <td className="py-3 px-4 font-mono text-right text-white tabular-nums">
                          {formatPrice(p.proposedPriceKz)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-300">
                          {PROPOSAL_STATUS_LABELS[p.status] ?? p.status}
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

      {/* TAB: SERVICES & PORTFOLIO */}
      {professional && tab === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleAddService}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">Publicar Novo Serviço</h2>
              <input
                type="text"
                required
                minLength={4}
                value={svcTitle}
                onChange={(e) => setSvcTitle(e.target.value)}
                placeholder="Título do serviço (ex: Revisão elétrica completa)"
                className={inputCls}
              />
              <textarea
                required
                minLength={12}
                rows={3}
                value={svcDesc}
                onChange={(e) => setSvcDesc(e.target.value)}
                placeholder="O que está incluído neste serviço?"
                className={inputCls}
              />
              <div className="grid grid-cols-3 gap-3">
                <select
                  value={svcPricingType}
                  onChange={(e) =>
                    setSvcPricingType(e.target.value as 'fixed' | 'hourly' | 'quote')
                  }
                  className={inputCls}
                >
                  <option value="fixed" className="bg-slate-900">
                    Preço fixo
                  </option>
                  <option value="hourly" className="bg-slate-900">
                    Por hora
                  </option>
                  <option value="quote" className="bg-slate-900">
                    Sob orçamento
                  </option>
                </select>
                <input
                  type="number"
                  required
                  min={500}
                  value={svcPriceKz}
                  onChange={(e) => setSvcPriceKz(e.target.value)}
                  placeholder="Preço (Kz)"
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  value={svcDuration}
                  onChange={(e) => setSvcDuration(e.target.value)}
                  placeholder="Duração (ex: 1 dia)"
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Publicar Serviço
              </button>
            </form>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-400">
                Serviços ativos ({myServices.length})
              </h3>
              {myServices.map((svc) => (
                <div
                  key={svc.id}
                  className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 flex items-start justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{svc.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{svc.description}</p>
                    <p className="font-mono text-xs font-semibold text-sky-400 mt-1.5 tabular-nums">
                      {formatPrice(svc.basePriceKz)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteService(svc.id)}
                    aria-label="Remover serviço"
                    className="p-2 text-slate-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleAddPortfolio}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">
                Adicionar Fotografia ao Portfólio
              </h2>
              <input
                type="text"
                required
                minLength={3}
                value={portTitle}
                onChange={(e) => setPortTitle(e.target.value)}
                placeholder="Título do projeto realizado"
                className={inputCls}
              />
              <textarea
                rows={2}
                value={portDesc}
                onChange={(e) => setPortDesc(e.target.value)}
                placeholder="Resumo técnico do trabalho executado"
                className={inputCls}
              />
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={portImageUrl}
                  onChange={(e) => setPortImageUrl(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100"
                >
                  {CURATED_PHOTOS.map((p) => (
                    <option key={p.url} value={p.url} className="bg-slate-900">
                      {p.label}
                    </option>
                  ))}
                  {!CURATED_PHOTOS.some((p) => p.url === portImageUrl) && (
                    <option value={portImageUrl} className="bg-slate-900">
                      Fotografia enviada
                    </option>
                  )}
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-sky-400 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingPhoto ? 'A enviar...' : 'Enviar ficheiro JPG/PNG'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadFile(e, 'portfolio')}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
              >
                Guardar no Portfólio
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {portfolio.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden"
                >
                  <div className="relative aspect-[4/3] bg-slate-950">
                    <Image
                      src={item.imageUrl}
                      alt={item.title}
                      fill
                      referrerPolicy="no-referrer"
                      className="object-cover"
                      sizes="(max-width: 640px) 100vw, 25vw"
                    />
                  </div>
                  <div className="p-3.5 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      {item.description && (
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeletePortfolio(item.id)}
                      aria-label="Remover item"
                      className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: EARNINGS & REVIEWS */}
      {professional && tab === 'earnings' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6">
              <p className="text-xs text-slate-400">Rendimentos Líquidos Recebidos</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                {formatPrice(earnings?.completedNetKz ?? 0)}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {earnings?.completedCount ?? 0} contratos liquidados
              </p>
            </div>
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6">
              <p className="text-xs text-slate-400">Valor Retido em Garantia (A concluir)</p>
              <p className="font-mono text-2xl font-bold text-white mt-1 tabular-nums">
                {formatPrice(earnings?.escrowPendingKz ?? 0)}
              </p>
              <p className="text-xs text-slate-500 mt-1">Libertado após aprovação do cliente</p>
            </div>
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6">
              <p className="text-xs text-slate-400">Comissões Retidas pela Plataforma</p>
              <p className="font-mono text-2xl font-bold text-sky-400 mt-1 tabular-nums">
                {formatPrice(earnings?.commissionsPaidKz ?? 0)}
              </p>
              <p className="text-xs text-slate-500 mt-1 font-mono">
                Taxa atual: {(professional.commissionRateBps / 100).toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Garantia de Recebimento e Política Anti-Desvio Vagas de emprego
                </p>
                <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
                  A plataforma Vagas de emprego atua como vínculo financeiro obrigatório: o cliente deposita o valor em
                  custódia antes da execução, a comissão do seu plano é retida automaticamente na
                  fonte e o líquido é libertado mediante PIN do cliente. Negociar ou cobrar fora da
                  plataforma viola os termos e gera bloqueio automático à 3.ª ocorrência.
                </p>
              </div>
            </div>
          </div>

          {onOpenAiHub && (
            <div className="bg-slate-900/75 border border-sky-500/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-mono text-sky-400">
                  IA Keila · Extrato de Comissões &amp; Divulgação Automática
                </p>
                <p className="text-sm font-medium text-slate-200">
                  Consulte cada valor taxado pela IA Keila ou partilhe o seu link de convite nas
                  redes sociais para angariar novos clientes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAiHub('keila')}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
                >
                  Alertas da Keila
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAiHub('social')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                >
                  Divulgar Convite IA
                </button>
              </div>
            </div>
          )}

          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Feedback Detalhado de Clientes ({proReviews.length})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Analise pontuações por estrelas, pontualidade, qualidade técnica e comentários
                verificados dos seus contratos.
              </p>
            </div>
            <ProfessionalFeedbackSection
              reviews={proReviews}
              ratingAvg={professional.ratingAvg}
              ratingCount={professional.ratingCount}
              layoutScope="pro-portal-feedback"
            />
          </div>
        </div>
      )}

      {/* TAB: MONETIZATION */}
      {professional && tab === 'plans' && (
        <div className="space-y-8">
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-white">
                Moeda e Canal de Pagamento (Angola e Diáspora)
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Escolha pagar subscrições, destaques e campanhas em Kwanzas, Dólares, Euros ou
                Reais.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Moeda de faturação"
                value={billingCurrency}
                onChange={(e) => {
                  const nextCur = e.target.value as CurrencyCode;
                  setBillingCurrency(nextCur);
                  setBillingProvider(getDefaultProviderForCurrency(nextCur));
                }}
                className="px-3 py-2 text-xs font-mono font-semibold text-slate-100 bg-[#0C1018] border border-white/[0.1] rounded-lg"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code} className="bg-slate-900">
                    {c.shortLabel}
                  </option>
                ))}
              </select>
              <select
                aria-label="Método de pagamento"
                value={billingProvider}
                onChange={(e) => setBillingProvider(e.target.value as PaymentProviderId)}
                className="px-3 py-2 text-xs font-medium text-slate-100 bg-[#0C1018] border border-white/[0.1] rounded-lg"
              >
                {getProvidersForCurrency(billingCurrency).map((prov) => (
                  <option key={prov.id} value={prov.id} className="bg-slate-900">
                    {prov.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PROFESSIONAL_PLANS.map((plan) => {
              const isCurrent = professional.planTier === plan.id;
              return (
                <div
                  key={plan.id}
                  className={`bg-slate-900/75 backdrop-blur-md border rounded-xl p-6 flex flex-col justify-between space-y-6 ${
                    isCurrent ? 'border-sky-500 ring-1 ring-sky-500/40' : 'border-white/[0.08]'
                  }`}
                >
                  <div className="space-y-3">
                    <p className="text-xs font-medium text-slate-400">{plan.audience}</p>
                    <h3 className="font-display text-xl font-bold text-white">{plan.name}</h3>
                    <p className="font-mono text-2xl font-bold text-white tabular-nums">
                      {plan.monthlyPriceKz === 0
                        ? 'Gratuito'
                        : `${formatAmountFromKz(plan.monthlyPriceKz, billingCurrency)}/mês`}
                    </p>
                    <ul className="space-y-2 pt-2 text-xs text-slate-300">
                      {plan.features.map((f) => (
                        <li key={f}>· {f}</li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() =>
                      void handleMonetization(
                        {
                          type: 'upgrade_plan',
                          planTier: plan.id,
                          provider: billingProvider,
                          currency: billingCurrency,
                        },
                        `Plano ${plan.name} ativado em ${billingCurrency}`,
                      )
                    }
                    className={`w-full py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-slate-800 text-slate-400 cursor-default'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {isCurrent ? 'Plano Atual' : `Mudar para ${plan.name}`}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-mono text-sky-400">Destaque de Perfil</p>
                <h3 className="font-display text-lg font-bold text-white">
                  Topo das pesquisas por 14 dias
                </h3>
                <p className="text-xs text-slate-400">
                  Apareça nas primeiras posições em Angola e na Diáspora com selo de destaque
                  editorial.
                </p>
                <p className="font-mono text-lg font-bold text-white tabular-nums pt-1">
                  {formatAmountFromKz(12000, billingCurrency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleMonetization(
                    {
                      type: 'profile_boost',
                      days: 14,
                      provider: billingProvider,
                      currency: billingCurrency,
                    },
                    `Destaque ativado por 14 dias (${billingCurrency})`,
                  )
                }
                className="w-full py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
              >
                Ativar Destaque (14 dias)
              </button>
            </div>

            <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-mono text-sky-400">Oportunidades Qualificadas</p>
                <h3 className="font-display text-lg font-bold text-white">
                  Pacote de 15 Créditos de Proposta
                </h3>
                <p className="text-xs text-slate-400">
                  Responda instantaneamente a pedidos qualificados em Angola e na diáspora sem pagar
                  taxa individual.
                </p>
                <p className="font-mono text-lg font-bold text-white tabular-nums pt-1">
                  {formatAmountFromKz(16500, billingCurrency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleMonetization(
                    {
                      type: 'buy_leads',
                      packSize: '15',
                      provider: billingProvider,
                      currency: billingCurrency,
                    },
                    `15 créditos adicionados (${billingCurrency})`,
                  )
                }
                className="w-full py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg cursor-pointer"
              >
                Comprar 15 Créditos
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleMonetization(
                  {
                    type: 'create_ad',
                    title: adTitle,
                    tagline: adTagline,
                    province: professional.province,
                    dailyBudgetKz: Number(adBudgetKz),
                    provider: billingProvider,
                    currency: billingCurrency,
                  },
                  `Campanha publicitária publicada (${billingCurrency})`,
                );
                setAdTitle('');
                setAdTagline('');
              }}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-6 space-y-3"
            >
              <p className="text-xs font-mono text-sky-400">Publicidade na Plataforma</p>
              <h3 className="font-display text-lg font-bold text-white">
                Criar Campanha Patrocinada
              </h3>
              <input
                type="text"
                required
                minLength={6}
                value={adTitle}
                onChange={(e) => setAdTitle(e.target.value)}
                placeholder="Título do anúncio"
                className="w-full px-3 py-2 text-xs bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
              <input
                type="text"
                required
                minLength={10}
                value={adTagline}
                onChange={(e) => setAdTagline(e.target.value)}
                placeholder="Oferta ou diferencial (ex: Orçamento grátis em 24h)"
                className="w-full px-3 py-2 text-xs bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
              />
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Orçamento diário (Kz base):</span>
                <input
                  type="number"
                  required
                  min={3000}
                  step={1000}
                  placeholder="Mín. 3000"
                  value={adBudgetKz}
                  onChange={(e) => setAdBudgetKz(e.target.value)}
                  className="w-28 px-2.5 py-1.5 font-mono bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                Lançar Campanha (
                {formatAmountFromKz(Number(adBudgetKz || 0) * 7, billingCurrency)})
              </button>
            </form>
          </div>

          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-400">
            <div>
              <p className="font-semibold text-white">Parcerias e Planos Empresariais</p>
              <p className="mt-0.5">
                Para parcerias empresariais, campanhas de publicidade dedicadas ou planos à medida.
              </p>
            </div>
            <div className="sm:text-right space-y-0.5 shrink-0">
              <p className="font-medium text-slate-200">Contactos comerciais ocultos</p>
              <p className="text-slate-400">Atendimento seguro via canais internos da plataforma</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MULTI-CURRENCY RATES & PAYMENT METHODS */}
      {professional && tab === 'payments' && (
        <PaymentSettingsPanel
          mode="professional"
          onNotify={onNotify}
          onPreferencesSaved={(prefs) => {
            setBillingCurrency(prefs.preferredCurrency);
            setBillingProvider(
              isProviderSupportedForCurrency(prefs.defaultProvider, prefs.preferredCurrency)
                ? prefs.defaultProvider
                : getDefaultProviderForCurrency(prefs.preferredCurrency),
            );
          }}
        />
      )}

      {/* Proposal Submission Modal */}
      {proposalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProposalTarget(null)}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleCreateProposal}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#10151F] border border-white/[0.1] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div>
              <p className="text-xs font-mono text-sky-400">
                Etapa 02 · Proposta para {proposalTarget.requestCode}
              </p>
              <h3 className="font-display text-xl font-bold text-white mt-0.5">
                {proposalTarget.title}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {professional && professional.leadCredits > 0
                  ? `Consome 1 crédito de oportunidade (saldo atual: ${professional.leadCredits}).`
                  : `Taxa de oportunidade qualificada: ${formatPrice(proposalTarget.leadFeeKz)}.`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Valor proposto (Kz)
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  value={proposedPriceKz}
                  onChange={(e) => setProposedPriceKz(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-300">
                  Prazo de execução (dias)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={365}
                  value={estimatedDays}
                  onChange={(e) => setEstimatedDays(e.target.value)}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>

            {professional &&
              Number(proposedPriceKz) > 0 &&
              (() => {
                const gross = Math.round(Number(proposedPriceKz));
                const rateBps = professional.commissionRateBps;
                const commission = Math.round((gross * rateBps) / 10000);
                const net = gross - commission;
                return (
                  <div className="p-3.5 bg-[#10151F] border border-white/[0.08] rounded-xl space-y-1 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Valor bruto da proposta</span>
                      <span className="font-semibold text-white">{formatPrice(gross)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sky-400">
                      <span>
                        Comissão do plano {professional.planTier.toUpperCase()} (
                        {(rateBps / 100).toFixed(1)}%)
                      </span>
                      <span className="font-semibold">- {formatPrice(commission)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-white/[0.08] text-emerald-400 font-bold">
                      <span>Rendimento líquido a receber</span>
                      <span>{formatPrice(net)}</span>
                    </div>
                    <p className="font-sans text-[11px] text-slate-400 pt-0.5">
                      A IA Keila envia notificação automática desta comissão assim que o contrato
                      for liquidado.
                    </p>
                  </div>
                );
              })()}

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-300">
                Escopo técnico e condições da proposta
              </label>
              <textarea
                required
                minLength={15}
                rows={4}
                value={scopeMessage}
                onChange={(e) => setScopeMessage(e.target.value)}
                placeholder="Explique o que inclui o orçamento, garantias e disponibilidade."
                className={inputCls}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setProposalTarget(null)}
                className="px-4 py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submittingProposal}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {submittingProposal ? 'A enviar...' : 'Submeter Proposta'}
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </div>
  );
}
