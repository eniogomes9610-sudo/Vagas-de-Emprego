'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CreditCard,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import executiveHeroImg from '@/src/assets/images/oficio_executive_hero_1797504745607.jpg';
import keilaRecruitmentImg from '@/src/assets/images/oficio_keila_recruitment_1797504747751.jpg';
import { authFetch } from '@/src/lib/firebase.ts';
import { useAuth } from './AuthProvider.tsx';
import { useCurrency } from './CurrencyProvider.tsx';
import {
  CURRENCY_LIST,
  convertKzToCurrency,
  formatExactCurrency,
  getDefaultProviderForCurrency,
  getProvidersForCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from '@/src/lib/currencies.ts';
import {
  ACCESS_PLANS,
  ANGOLA_PROVINCES,
  DIASPORA_REGIONS,
  PROVINCES_MUNICIPALITIES,
  PROVINCE_LABELS,
  type AccessPlanId,
} from '@/src/lib/locations.ts';

interface AccessGateScreenProps {
  referralBanner: { inviteCode: string; inviterName: string } | null;
  onDismissReferral: () => void;
  onActivated: (
    accountType: 'candidate' | 'client' | 'professional',
    message: string,
  ) => Promise<void>;
}

export function AccessGateScreen({
  referralBanner,
  onDismissReferral,
  onActivated,
}: AccessGateScreenProps) {
  const { user, loading, authError, popupBlocked, signIn, signOutUser, clearAuthError } = useAuth();
  const { currency, setCurrency, formatPrice } = useCurrency();

  const [accountType, setAccountType] = useState<'candidate' | 'client' | 'professional'>(
    'candidate',
  );
  const [selectedPlanId, setSelectedPlanId] = useState<AccessPlanId>('access_candidate');
  const [fullNameInput, setFullNameInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [provinceInput, setProvinceInput] = useState<string | null>(null);
  const [municipalityInput, setMunicipalityInput] = useState<string | null>(null);

  const [providerInput, setProviderInput] = useState<PaymentProviderId>(() =>
    getDefaultProviderForCurrency(currency),
  );
  const [payerReference, setPayerReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fullName = fullNameInput ?? user?.fullName ?? '';
  const phone = phoneInput ?? user?.phone ?? '';
  const province =
    provinceInput ??
    (user?.province && PROVINCES_MUNICIPALITIES[user.province] ? user.province : 'Luanda');
  const municipalities = useMemo(
    () => PROVINCES_MUNICIPALITIES[province] ?? ['Luanda'],
    [province],
  );
  const municipality =
    municipalityInput ??
    (user?.municipality && municipalities.includes(user.municipality)
      ? user.municipality
      : municipalities[0] ?? 'Luanda');

  const payCurrency = currency;
  const availableProviders = useMemo(
    () => getProvidersForCurrency(payCurrency),
    [payCurrency],
  );
  const provider: PaymentProviderId = isProviderSupportedForCurrency(providerInput, payCurrency)
    ? providerInput
    : getDefaultProviderForCurrency(payCurrency);

  const activeProviderMeta = useMemo(
    () => availableProviders.find((p) => p.id === provider) ?? availableProviders[0],
    [availableProviders, provider],
  );

  const selectedPlan = useMemo(
    () => ACCESS_PLANS.find((p) => p.id === selectedPlanId) ?? ACCESS_PLANS[0],
    [selectedPlanId],
  );

  const convertedPayAmount = useMemo(
    () => convertKzToCurrency(selectedPlan.priceKz, payCurrency),
    [selectedPlan.priceKz, payCurrency],
  );

  const handleSelectAccountType = (nextType: 'candidate' | 'client' | 'professional') => {
    setAccountType(nextType);
    if (nextType === 'candidate') {
      setSelectedPlanId('access_candidate');
    } else if (nextType === 'client') {
      setSelectedPlanId('access_client');
    } else if (
      nextType === 'professional' &&
      (selectedPlanId === 'access_client' || selectedPlanId === 'access_candidate')
    ) {
      setSelectedPlanId('access_pro');
    }
  };

  const handleSelectPlan = (planId: AccessPlanId) => {
    setSelectedPlanId(planId);
    if (planId === 'access_candidate') {
      setAccountType('candidate');
    } else if (planId === 'access_client') {
      setAccountType('client');
    } else {
      setAccountType('professional');
    }
  };

  const handleChoosePlanBeforeLogin = (planId: AccessPlanId) => {
    handleSelectPlan(planId);
    void signIn();
  };

  const handlePayCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    setProviderInput(getDefaultProviderForCurrency(nextCurrency));
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await authFetch('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          accountType,
          fullName: fullName.trim(),
          phone: phone.trim(),
          province,
          municipality,
          planId: selectedPlanId,
          currency: payCurrency,
          provider,
          payerReference: payerReference.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || 'Não foi possível concluir o cadastro e o pagamento do plano.',
        );
      }

      const paidFormatted = formatExactCurrency(
        data.payment?.originalAmount ?? convertedPayAmount,
        (data.payment?.currency as CurrencyCode) ?? payCurrency,
      );
      await onActivated(
        accountType,
        `Cadastro concluído e ${selectedPlan.name} ativado (${paidFormatted} · Ref ${data.payment?.transactionRef}). Bem-vindo à plataforma Vagas de emprego!`,
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao processar cadastro e pagamento do plano.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isExpired = Boolean(user && user.registrationCompleted && !user.hasActiveAccess);

  return (
    <div className="min-h-screen flex flex-col relative">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-[#090C12]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-8">
          {/* Zone 1: Single Wordmark */}
          <a
            href="#inicio"
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Vagas de emprego
          </a>

          {/* Zone 2: Clean Single-Line Text Navigation */}
          {!user ? (
            <nav
              aria-label="Navegação institucional"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
            >
              <a
                href="#perfis"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Perfis de Acesso
              </a>
              <a
                href="#governanca"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Como Funciona
              </a>
              <a
                href="#planos"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Planos
              </a>
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-3 text-xs text-slate-400 whitespace-nowrap">
              <span className="text-slate-300 font-medium">1. Conta verificada</span>
              <span aria-hidden="true" className="text-slate-600">
                /
              </span>
              <span className="text-white font-semibold">2. Cadastro e ativação do plano</span>
            </div>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#10151F] border border-white/[0.08] hover:border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Terminar sessão
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signIn()}
                disabled={loading}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Entrar / Cadastrar
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Referral Invite Banner */}
      {referralBanner && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 w-full">
          <div className="p-4 text-xs sm:text-sm text-slate-200 bg-[#10151F] border border-blue-500/35 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p>
              <strong className="text-sky-400">
                Convite Vagas de emprego ativo ({referralBanner.inviteCode})
              </strong>{' '}
              — Convidado por{' '}
              <span className="font-semibold text-white">{referralBanner.inviterName}</span>.
              Conclua o seu cadastro e ative o plano de acesso.
            </p>
            <button
              type="button"
              onClick={onDismissReferral}
              className="text-xs font-semibold text-slate-400 hover:text-white self-start sm:self-center cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Auth Error Banner */}
      {authError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 w-full">
          <div className="p-4 text-sm text-amber-100 bg-amber-950/60 border border-amber-500/35 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="leading-relaxed">{authError}</p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void signIn()}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Tentar novamente
              </button>
              {popupBlocked && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 text-xs font-semibold text-amber-200 bg-[#10151F] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap"
                >
                  Abrir num novo separador
                </a>
              )}
              <button
                type="button"
                onClick={clearAuthError}
                className="px-2.5 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <main id="inicio" className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 w-full">
        {!user ? (
          /* STATE A: EXECUTIVE INSTITUTIONAL ENTRY */
          <div className="space-y-24">
            {/* 1. Split Hero Section (2-Column Balanced) */}
            <section className="space-y-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-6 flex flex-col justify-between space-y-8 py-1"
                >
                  <div className="space-y-5">
                    <p className="text-xs font-medium text-sky-400 tracking-wide">
                      Angola e Diáspora · Serviços sob Contrato · Empregabilidade IA
                    </p>
                    <h1
                      className="font-display font-bold tracking-tight text-white leading-[1.06]"
                      style={{
                        fontSize: 'clamp(2.25rem, 3.9vw, 3.55rem)',
                        textWrap: 'balance',
                      }}
                    >
                      A infraestrutura profissional que liga talento, contratos e empresas.
                    </h1>
                    <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                      A plataforma <strong className="text-white">Vagas de emprego</strong> centraliza contratação de
                      especialistas validados, pagamentos protegidos em Kwanzas, Dólares, Euros e
                      Reais, e o envio institucional de currículos para empresas empregadoras
                      através da <strong className="text-white">IA Keila</strong>.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => void signIn()}
                        disabled={loading}
                        className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Iniciar Cadastro com Google
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <a
                        href="#planos"
                        className="px-4 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                      >
                        Consultar planos de acesso
                      </a>
                    </div>
                    <p className="text-xs text-slate-500">
                      Acesso exclusivo a membros registados com plano ativo · Sem contas anónimas nem dados simulados.
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, scale: 0.99 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-6 relative min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden bg-[#10151F] border border-white/[0.08]"
                >
                  <Image
                    src={executiveHeroImg}
                    alt="Equipa de engenharia e gestão em escritório moderno a analisar projetos técnicos"
                    fill
                    priority
                    referrerPolicy="no-referrer"
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 50vw"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090C12]/90 via-[#090C12]/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6 space-y-1">
                    <p className="text-xs font-mono text-sky-300">
                      Luanda · Benguela · Huíla · Lisboa · São Paulo · Londres
                    </p>
                    <p className="text-sm font-semibold text-white">
                      Contratação auditada e intermediação de carreiras sob governação real
                    </p>
                  </div>
                </motion.div>
              </div>

              {/* 4-Column Institutional Proof Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-white/[0.08]">
                <div>
                  <p className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                    AOA · USD · EUR · BRL
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Pagamentos locais e internacionais em 4 moedas
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                    IA Keila
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Envio oficial de CVs e auditoria de comissões
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                    3 Etapas
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Separação rigorosa: Pedido, Proposta e Contrato
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                    100% Verificado
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Acesso reservado a membros com cadastro e plano ativo
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Asymmetric Bento Architecture: 3 Dedicated Member Profiles */}
            <section id="perfis" className="space-y-8 scroll-mt-24">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-medium text-sky-400">Arquitetura por Perfil</p>
                <h2
                  className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Cada perfil acede exatamente às ferramentas da sua função.
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Estruturamos a plataforma em três percursos distintos com privilégios claros,
                  assegurando rigor operacional para candidatos, contratantes e prestadores.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Marquee Asymmetric Card: Job Candidates + IA Keila */}
                <div className="lg:col-span-7 bg-[#10151F] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col justify-between">
                  <div className="relative aspect-[16/9] w-full bg-[#0C1018]">
                    <Image
                      src={keilaRecruitmentImg}
                      alt="Candidato profissional a estruturar o seu dossiê de carreira e CV"
                      fill
                      referrerPolicy="no-referrer"
                      className="object-cover"
                      sizes="(max-width: 1024px) 100vw, 58vw"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#10151F] via-[#10151F]/25 to-transparent" />
                  </div>
                  <div className="p-6 sm:p-8 space-y-4">
                    <p className="font-mono text-xs font-medium text-sky-400">
                      01. Candidatos a Vagas · Intermediação Exclusiva
                    </p>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                      Crie o seu Perfil Profissional e deixe a IA Keila enviar o seu CV às empresas.
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      Após o cadastro, o candidato foca-se unicamente em construir o seu perfil
                      técnico e anexar o seu currículo em PDF. A plataforma Vagas de emprego assume a
                      responsabilidade de cruzar o perfil com vagas reais de empresas e enviar
                      oficialmente o CV através da IA Keila, com acompanhamento transparente de cada
                      envio.
                    </p>
                  </div>
                </div>

                {/* Right Stacked Hairline-Divided Column: Clients & Professionals */}
                <div className="lg:col-span-5 bg-[#10151F] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.07] flex flex-col justify-between">
                  <div className="p-6 sm:p-8 space-y-3 flex-1">
                    <p className="font-mono text-xs font-medium text-sky-400">
                      02. Clientes e Contratantes
                    </p>
                    <h3 className="font-display text-xl font-bold text-white">
                      Contratação de serviços com garantia financeira
                    </h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Publique pedidos detalhados em Angola ou a partir da Diáspora, compare
                      propostas comerciais formais, comunique no chat interno e pague com proteção
                      em garantia até à conclusão validada do trabalho.
                    </p>
                  </div>

                  <div className="p-6 sm:p-8 space-y-3 flex-1">
                    <p className="font-mono text-xs font-medium text-sky-400">
                      03. Profissionais e Empresas de Serviços
                    </p>
                    <h3 className="font-display text-xl font-bold text-white">
                      Portfólio certificado, radar de empresas e comissões claras
                    </h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Responda a pedidos qualificados, receba notificações automáticas da IA Keila
                      sobre cada taxa aplicada, divulgue convites nas redes sociais e aceda a
                      contratos corporativos no Radar Empregador IA.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* 3. Platform Earnings & Mandatory Anti-Fraud Intermediation */}
            <section id="governanca" className="border-t border-white/[0.08] pt-14 space-y-10 scroll-mt-24">
              <div className="max-w-3xl space-y-2">
                <p className="text-xs font-medium text-sky-400">
                  Ganhos da Plataforma e Blindagem Anti-Fraude
                </p>
                <h2
                  className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  A plataforma Vagas de emprego é o vínculo obrigatório de pagamento, custódia e segurança.
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Para eliminar burlas, incumprimentos e fugas de comissão, todas as receitas da
                  plataforma são retidas na fonte e nenhum contrato é executado sem proteção
                  financeira vinculada à plataforma Vagas de emprego.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left 6 Cols: 4 Platform Revenue Streams */}
                <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-6 py-5 border-b border-white/[0.07]">
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-sky-400">
                      01. Modelo de Ganhos Vagas de emprego (Retenção na Fonte)
                    </p>
                    <h3 className="font-display text-lg font-bold text-white mt-1">
                      Quatro fontes de receita auditadas automaticamente
                    </h3>
                  </div>
                  <div className="divide-y divide-white/[0.06] flex-1">
                    {[
                      {
                        idx: 'A',
                        title: 'Planos Obrigatórios de Acesso (30 dias)',
                        desc: 'Todo membro (Candidato, Cliente, Profissional ou Empresa) ativa a conta mediante pagamento prévio em AOA, USD, EUR ou BRL.',
                      },
                      {
                        idx: 'B',
                        title: 'Comissões Retidas na Fonte (10% · 6% · 4%)',
                        desc: 'A taxa sobre cada contrato (Base 10%, Pro 6%, Empresarial 4%) é deduzida automaticamente na custódia antes da transferência líquida ao prestador.',
                      },
                      {
                        idx: 'C',
                        title: 'Oportunidades Qualificadas (Lead Fees)',
                        desc: 'Envio de propostas comerciais regulado por créditos incluídos no plano ou taxa direta de oportunidade qualificada.',
                      },
                      {
                        idx: 'D',
                        title: 'Destaques de Perfil e Publicidade Segmentada',
                        desc: 'Posicionamento prioritário no diretório e campanhas patrocinadas por província ou diáspora com faturação registada.',
                      },
                    ].map((rev) => (
                      <div key={rev.idx} className="px-6 py-4 flex items-start gap-3.5">
                        <span className="font-mono text-xs font-semibold text-sky-400 pt-0.5 shrink-0">
                          {rev.idx}.
                        </span>
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-white">{rev.title}</p>
                          <p className="text-xs text-slate-400 leading-relaxed">{rev.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right 6 Cols: 4 Mandatory Anti-Fraud Safeguards */}
                <div className="lg:col-span-6 bg-[#10151F] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-6 py-5 border-b border-white/[0.07]">
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-emerald-400">
                      02. Segurança Anti-Burla e Anti-Desvio
                    </p>
                    <h3 className="font-display text-lg font-bold text-white mt-1">
                      Proteção ativa contra fraudes e evasão de comissões
                    </h3>
                  </div>
                  <div className="divide-y divide-white/[0.06] flex-1">
                    {[
                      {
                        idx: '01',
                        title: 'Custódia Financeira 100% Vagas de emprego (Escrow)',
                        desc: 'O cliente liquida o contrato para a conta protegida da plataforma. O valor fica retido com selo criptográfico SHA-256 até à entrega validada.',
                      },
                      {
                        idx: '02',
                        title: 'Bloqueio Automático de Contactos e Pagamentos "Por Fora"',
                        desc: 'Telefones, WhatsApp, e-mails, IBAN/PIX/MB WAY e tentativas de pagamento direto são bloqueados no chat, pedidos, propostas e perfis. 3 infrações bloqueiam a conta automaticamente.',
                      },
                      {
                        idx: '03',
                        title: 'PIN Secreto de Libertação (6 Dígitos)',
                        desc: 'Ao pagar em garantia, apenas o cliente recebe um PIN exclusivo de 6 dígitos para confirmar a conclusão e autorizar o pagamento líquido ao profissional.',
                      },
                      {
                        idx: '04',
                        title: 'Congelamento em Disputa + Auditoria IA Keila',
                        desc: 'Qualquer reclamação congela imediatamente os fundos para mediação administrativa, enquanto a IA Keila notifica cada taxa e operação em tempo real.',
                      },
                    ].map((sec) => (
                      <div key={sec.idx} className="px-6 py-4 flex items-start gap-3.5">
                        <span className="font-mono text-xs font-semibold text-emerald-400 pt-0.5 shrink-0">
                          {sec.idx}
                        </span>
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-white">{sec.title}</p>
                          <p className="text-xs text-slate-400 leading-relaxed">{sec.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* 4. Mandatory Paid Access Plans Matrix */}
            <section id="planos" className="border-t border-white/[0.08] pt-14 space-y-8 scroll-mt-24">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-medium text-sky-400">Planos de Acesso Obrigatórios</p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Selecione o plano correspondente ao seu perfil
                  </h2>
                  <p className="text-sm text-slate-400">
                    Validade de 30 dias · Pagamento aceite via Multicaixa Express, EMIS,
                    Visa/Mastercard, MB WAY/SEPA, PIX e Wise.
                  </p>
                </div>

                {/* Inline Segmented Currency Switcher (Functional Control) */}
                <div className="inline-flex items-center gap-1 p-1 bg-[#10151F] border border-white/[0.08] rounded-lg self-start">
                  {CURRENCY_LIST.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handlePayCurrencyChange(c.code)}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        currency === c.code
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {c.code}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
                {ACCESS_PLANS.map((plan) => {
                  const isFeatured = plan.id === 'access_pro';
                  return (
                    <div
                      key={plan.id}
                      className={`bg-[#10151F] rounded-2xl p-6 flex flex-col justify-between space-y-6 transition-colors ${
                        isFeatured
                          ? 'border border-blue-500/60'
                          : 'border border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-sky-400">{plan.badge}</p>
                          <h3 className="font-display text-lg font-bold text-white">{plan.name}</h3>
                          <p className="text-xs text-slate-400 leading-relaxed">{plan.summary}</p>
                        </div>

                        <div className="pt-4 border-t border-white/[0.07]">
                          <p className="font-mono text-2xl font-bold text-white tabular-nums">
                            {formatPrice(plan.priceKz)}
                            <span className="text-xs font-sans font-normal text-slate-400">
                              {' '}
                              / {plan.durationDays} dias
                            </span>
                          </p>
                          {currency !== 'AOA' && (
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                              Base: {formatExactCurrency(plan.priceKz, 'AOA')}
                            </p>
                          )}
                        </div>

                        <ul className="space-y-2.5 text-xs text-slate-300">
                          {plan.features.map((feat) => (
                            <li key={feat} className="flex items-start gap-2">
                              <Check className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleChoosePlanBeforeLogin(plan.id)}
                        disabled={loading}
                        className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                          isFeatured
                            ? 'bg-blue-600 hover:bg-blue-500 text-white'
                            : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/[0.08]'
                        }`}
                      >
                        Selecionar plano
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          /* STATE B: STREAMLINED INSTITUTIONAL REGISTRATION & PLAN CHECKOUT */
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-8"
          >
            <div className="space-y-2 border-b border-white/[0.08] pb-6">
              <p className="text-xs font-medium text-sky-400">
                {isExpired ? 'Renovação de Acesso' : 'Cadastro Obrigatório · Passo 2 de 2'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {isExpired
                  ? 'Renove o seu plano para retomar o acesso à plataforma'
                  : 'Complete o seu cadastro e ative o plano de acesso'}
              </h1>
              <p className="text-sm text-slate-400 max-w-2xl">
                Sessão autenticada como{' '}
                <span className="text-slate-200 font-mono">{user.email}</span>. Confirme o seu
                perfil, preencha os dados obrigatórios e conclua o pagamento para desbloquear o seu
                espaço de trabalho.
              </p>
            </div>

            {error && (
              <div className="p-4 text-sm text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl">
                {error}
              </div>
            )}

            <form
              onSubmit={handleCompleteOnboarding}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
            >
              {/* Left 7 Columns: Single-Elevation Hairline-Divided Registration Panel */}
              <div className="lg:col-span-7 bg-[#10151F] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.07]">
                {/* Section 1: Role Selection */}
                <div className="p-6 sm:p-7 space-y-4">
                  <h2 className="font-display text-base font-bold text-white">
                    01. Perfil de utilização
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectAccountType('candidate')}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                        accountType === 'candidate'
                          ? 'bg-blue-600/15 border-blue-500 text-white'
                          : 'bg-[#0C1018] border-white/[0.07] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <Briefcase className="w-4 h-4 text-sky-400 shrink-0" />
                        Candidato a Vagas
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Cria o seu Perfil Profissional e CV; a plataforma envia às empresas via IA
                        Keila.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectAccountType('client')}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                        accountType === 'client'
                          ? 'bg-blue-600/15 border-blue-500 text-white'
                          : 'bg-[#0C1018] border-white/[0.07] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
                        Cliente
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Publica pedidos, compara propostas e contrata profissionais em garantia.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectAccountType('professional')}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                        accountType === 'professional'
                          ? 'bg-blue-600/15 border-blue-500 text-white'
                          : 'bg-[#0C1018] border-white/[0.07] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        <Building2 className="w-4 h-4 text-sky-400 shrink-0" />
                        Profissional
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Presta serviços, submete propostas e acede a contratos B2B.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Section 2: Personal Details */}
                <div className="p-6 sm:p-7 space-y-4">
                  <h2 className="font-display text-base font-bold text-white">
                    02. Dados obrigatórios de identificação
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-300">
                        Nome completo *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullNameInput(e.target.value)}
                        placeholder="Seu nome completo"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-300">
                        Telemóvel / WhatsApp *
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={7}
                        maxLength={30}
                        value={phone}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="Ex: +244 923 000 000"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-300">
                        Província (Angola) ou País (Diáspora) *
                      </label>
                      <select
                        value={province}
                        onChange={(e) => {
                          const nextProv = e.target.value;
                          setProvinceInput(nextProv);
                          setMunicipalityInput(PROVINCES_MUNICIPALITIES[nextProv]?.[0] ?? nextProv);
                        }}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                      >
                        <optgroup label="Angola">
                          {ANGOLA_PROVINCES.map((p) => (
                            <option key={p} value={p} className="bg-[#10151F]">
                              {PROVINCE_LABELS[p] ?? p}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Diáspora">
                          {DIASPORA_REGIONS.map((p) => (
                            <option key={p} value={p} className="bg-[#10151F]">
                              {PROVINCE_LABELS[p] ?? p}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-300">
                        Município / Cidade *
                      </label>
                      <select
                        value={municipality}
                        onChange={(e) => setMunicipalityInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                      >
                        {municipalities.map((m) => (
                          <option key={m} value={m} className="bg-[#10151F]">
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section 3: Access Plan */}
                <div className="p-6 sm:p-7 space-y-4">
                  <h2 className="font-display text-base font-bold text-white">
                    03. Plano de acesso (30 dias)
                  </h2>

                  <div className="space-y-2.5">
                    {ACCESS_PLANS.map((plan) => {
                      const active = selectedPlanId === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => handleSelectPlan(plan.id)}
                          className={`w-full p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-600/15 border-blue-500'
                              : 'bg-[#0C1018] border-white/[0.07] hover:border-white/20'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-medium text-sky-400">{plan.badge}</p>
                              <p className="font-display text-base font-bold text-white">
                                {plan.name}
                              </p>
                            </div>
                            <div className="sm:text-right">
                              <p className="font-mono text-base font-bold text-white tabular-nums">
                                {formatPrice(plan.priceKz)}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {plan.durationDays} dias de acesso
                              </p>
                            </div>
                          </div>
                          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                            {plan.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right 5 Columns: Sticky Payment Summary */}
              <div className="lg:col-span-5 bg-[#10151F] border border-white/[0.1] rounded-2xl p-6 sm:p-7 space-y-6 lg:sticky lg:top-24">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <CreditCard className="w-4 h-4 text-sky-400" />
                  Resumo e Pagamento de Ativação
                </div>

                <div className="space-y-2.5 pb-5 border-b border-white/[0.08]">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Plano selecionado</span>
                    <span className="font-semibold text-white">{selectedPlan.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Validade</span>
                    <span className="font-mono text-slate-200">
                      {selectedPlan.durationDays} dias
                    </span>
                  </div>
                  <div className="pt-3 flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-slate-200">Total a pagar</span>
                    <div className="text-right">
                      <p className="font-mono text-2xl font-bold text-white tabular-nums">
                        {formatExactCurrency(convertedPayAmount, payCurrency)}
                      </p>
                      {payCurrency !== 'AOA' && (
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          Equivalente: {formatExactCurrency(selectedPlan.priceKz, 'AOA')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Currency Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Moeda do pagamento
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {CURRENCY_LIST.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => handlePayCurrencyChange(c.code)}
                        className={`py-2 px-2 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                          payCurrency === c.code
                            ? 'bg-blue-600 text-white border-blue-500'
                            : 'bg-[#0C1018] text-slate-300 border-white/[0.08] hover:border-white/20'
                        }`}
                      >
                        {c.code}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Canal de pagamento ({payCurrency})
                  </label>
                  <div className="space-y-2">
                    {availableProviders.map((prov) => (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() => setProviderInput(prov.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          provider === prov.id
                            ? 'bg-blue-600/15 border-blue-500 text-white'
                            : 'bg-[#0C1018] border-white/[0.07] text-slate-300 hover:border-white/20'
                        }`}
                      >
                        <p className="text-xs font-semibold text-white">{prov.label}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{prov.subtitle}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {activeProviderMeta?.requiresPhone && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      {activeProviderMeta.requiresPayerHint || 'Referência de pagamento'}
                    </label>
                    <input
                      type="text"
                      value={payerReference}
                      onChange={(e) => setPayerReference(e.target.value)}
                      placeholder={phone || 'Ex: 923 000 000'}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'A validar pagamento e ativar acesso...'
                    : `Confirmar Cadastro e Pagar ${formatExactCurrency(convertedPayAmount, payCurrency)}`}
                </button>

                <p className="flex items-start gap-2 text-[11px] text-slate-400 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Recibo emitido de imediato com registo auditado pela IA Keila e desbloqueio
                    automático do seu espaço de trabalho.
                  </span>
                </p>
              </div>
            </form>
          </motion.div>
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-white/[0.07] bg-[#0B0F17] mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-400">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-white">Vagas de emprego</p>
            <p>
              Serviços profissionais sob contrato e intermediação de emprego · Angola e Diáspora.
            </p>
          </div>
          <div className="sm:text-right space-y-1">
            <p className="font-semibold text-slate-200">Intermediação Protegida</p>
            <p className="text-slate-400">
              Contactos comerciais ocultos · Atendimento exclusivamente pela plataforma.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
