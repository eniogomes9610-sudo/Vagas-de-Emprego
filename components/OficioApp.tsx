'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { authFetch } from '@/src/lib/firebase.ts';
import { AuthProvider, useAuth } from './AuthProvider.tsx';
import { CurrencyProvider } from './CurrencyProvider.tsx';
import { FuturisticBackdrop } from './FuturisticBackdrop.tsx';
import { AccessGateScreen } from './AccessGateScreen.tsx';
import { AppSidebar } from './AppSidebar.tsx';
import { TopBar } from './TopBar.tsx';
import { MarketplaceDiscovery } from './MarketplaceDiscovery.tsx';
import { EmployerRadarPortal } from './EmployerRadarPortal.tsx';
import { RequestQuoteModal } from './RequestQuoteModal.tsx';
import { ClientPortal } from './ClientPortal.tsx';
import { ProfessionalPortal } from './ProfessionalPortal.tsx';
import { ChatWorkspace } from './ChatWorkspace.tsx';
import { AdminPortal } from './AdminPortal.tsx';
import { AiAutomationsHub } from './AiAutomationsHub.tsx';
import { CandidatePortal } from './CandidatePortal.tsx';
import type {
  ActiveSection,
  EmployerOpportunityItem,
  MarketplaceProfessional,
  ServiceCategory,
  SponsoredAdItem,
} from '@/src/types/marketplace.ts';

function OficioShell() {
  const {
    user,
    professional,
    loading: authLoading,
    authError,
    popupBlocked,
    signIn,
    refreshProfile,
    clearAuthError,
  } = useAuth();
  const hasPlatformAccess = Boolean(user?.hasActiveAccess);
  const isCandidate = user?.role === 'candidate';
  const [activeSection, setActiveSection] = useState<ActiveSection>('explore');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const currentSection: ActiveSection = isCandidate ? 'candidate' : activeSection;

  // Marketplace discovery state (only loaded after paid registration access is active)
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [professionals, setProfessionals] = useState<MarketplaceProfessional[]>([]);
  const [sponsoredAds, setSponsoredAds] = useState<SponsoredAdItem[]>([]);
  const [summary, setSummary] = useState({
    verifiedPros: 0,
    diasporaPros: 0,
    totalCompletedContracts: 0,
    openRequests: 0,
    categoriesCount: 0,
  });
  const [platformRates, setPlatformRates] = useState({
    defaultCommissionBps: 1000,
    proCommissionBps: 700,
    enterpriseCommissionBps: 600,
    profileBoostPriceKz: 12000,
    defaultLeadFeeKz: 1500,
  });
  const [marketLoading, setMarketLoading] = useState(true);
  const [filters, setFilters] = useState({
    q: '',
    category: 'all',
    region: 'all' as 'all' | 'angola' | 'diaspora',
    province: 'all',
    municipality: 'all',
    verifiedOnly: false,
  });

  // Autonomous post-publish AI employer radar preview state
  const [employerPreview, setEmployerPreview] = useState<{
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
  }>({
    loading: true,
    opportunities: [],
    summary: {
      totalActive: 0,
      angolaCount: 0,
      diasporaCount: 0,
      myApplicationsCount: 0,
    },
    autoScan: {
      enabled: false,
      lastScanAt: null,
      autoTriggeredNow: false,
    },
  });

  // Modals & deep-link states
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [quoteTargetPro, setQuoteTargetPro] = useState<MarketplaceProfessional | null>(null);
  const [chatPeer, setChatPeer] = useState<{ id: number; name: string } | null>(null);
  const [aiInitialTab, setAiInitialTab] = useState<'keila' | 'social'>('keila');
  const [referralBanner, setReferralBanner] = useState<{
    inviteCode: string;
    inviterName: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4500);
  }, []);

  const loadMarketplace = useCallback(async () => {
    if (!hasPlatformAccess || isCandidate) return;
    try {
      const params = new URLSearchParams();
      if (filters.q) params.set('q', filters.q);
      if (filters.category !== 'all') params.set('category', filters.category);
      if (filters.region !== 'all') params.set('region', filters.region);
      if (filters.province !== 'all') params.set('province', filters.province);
      if (filters.municipality !== 'all') params.set('municipality', filters.municipality);
      if (filters.verifiedOnly) params.set('verifiedOnly', 'true');

      const res = await authFetch(`/api/marketplace?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setCategories(data.categories ?? []);
        setProfessionals(data.professionals ?? []);
        setSponsoredAds(data.sponsoredAds ?? []);
        setSummary(
          data.summary ?? {
            verifiedPros: 0,
            diasporaPros: 0,
            totalCompletedContracts: 0,
            openRequests: 0,
            categoriesCount: 0,
          },
        );
        if (data.platformRates) {
          setPlatformRates(data.platformRates);
        }
      }
    } catch (error) {
      console.error('Failed to fetch marketplace:', error);
    } finally {
      setMarketLoading(false);
    }
  }, [filters, hasPlatformAccess, isCandidate]);

  useEffect(() => {
    if (!hasPlatformAccess || isCandidate) return;
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.category !== 'all') params.set('category', filters.category);
        if (filters.region !== 'all') params.set('region', filters.region);
        if (filters.province !== 'all') params.set('province', filters.province);
        if (filters.municipality !== 'all') params.set('municipality', filters.municipality);
        if (filters.verifiedOnly) params.set('verifiedOnly', 'true');

        const res = await authFetch(`/api/marketplace?${params.toString()}`);
        const data = await res.json();
        if (!active) return;
        if (res.ok) {
          setCategories(data.categories ?? []);
          setProfessionals(data.professionals ?? []);
          setSponsoredAds(data.sponsoredAds ?? []);
          setSummary(
            data.summary ?? {
              verifiedPros: 0,
              diasporaPros: 0,
              totalCompletedContracts: 0,
              openRequests: 0,
              categoriesCount: 0,
            },
          );
          if (data.platformRates) {
            setPlatformRates(data.platformRates);
          }
        }
      } catch (error) {
        console.error('Failed to fetch marketplace:', error);
      } finally {
        if (active) setMarketLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [filters, hasPlatformAccess, isCandidate]);

  // Employer AI radar preview (loaded only for non-candidate active registered members)
  useEffect(() => {
    if (!hasPlatformAccess || isCandidate) return;
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/ai/employers');
        const data = await res.json();
        if (!active) return;
        if (res.ok) {
          setEmployerPreview({
            loading: false,
            opportunities: Array.isArray(data.opportunities) ? data.opportunities : [],
            summary: data.summary ?? {
              totalActive: 0,
              angolaCount: 0,
              diasporaCount: 0,
              myApplicationsCount: 0,
            },
            autoScan: {
              enabled: data.autoScan?.enabled ?? false,
              lastScanAt: data.autoScan?.lastScanAt ?? null,
              autoTriggeredNow: Boolean(data.autoScan?.autoTriggeredNow),
            },
          });
        } else {
          setEmployerPreview((prev) => ({ ...prev, loading: false }));
        }
      } catch (error) {
        console.error('Failed to load autonomous employer radar:', error);
        if (active) {
          setEmployerPreview((prev) => ({ ...prev, loading: false }));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [hasPlatformAccess, isCandidate]);

  // Track incoming social invite referral link (?ref=OFICIO-XXXX)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refCode = new URLSearchParams(window.location.search).get('ref')?.trim();
    if (!refCode) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/ai/social-share?trackRef=${encodeURIComponent(refCode)}`);
        const data = await res.json();
        if (active && res.ok && data.valid) {
          setReferralBanner({
            inviteCode: data.inviteCode,
            inviterName: data.inviterName,
          });
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleOpenNewRequest = (targetPro: MarketplaceProfessional | null = null) => {
    if (isCandidate) return;
    if (!user) {
      notify('Inicie sessão com Google para publicar um pedido de orçamento.');
      void signIn();
      return;
    }
    setQuoteTargetPro(targetPro);
    setQuoteModalOpen(true);
  };

  const handleStartChat = (peerUserId: number, peerName: string) => {
    if (!user) {
      notify('Inicie sessão para conversar com profissionais no chat interno.');
      void signIn();
      return;
    }
    setChatPeer({ id: peerUserId, name: peerName });
    setActiveSection('messages');
  };

  const handleOpenAiHub = (tab: 'keila' | 'social' = 'keila') => {
    setAiInitialTab(tab);
    setActiveSection('ai');
  };

  const requireAuthGate = (title: string, description: string) => (
    <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-6">
      <div className="bg-slate-900/75 backdrop-blur-md border border-slate-800 rounded-2xl p-8 sm:p-10 space-y-5">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{title}</h1>
        <p className="text-sm text-slate-300 leading-relaxed">{description}</p>
        <button
          type="button"
          onClick={() => void signIn()}
          className="px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer shadow-[0_0_24px_rgba(37,99,235,0.3)]"
        >
          Entrar com Google
        </button>
      </div>
    </div>
  );

  // Loading state while verifying Firebase session & paid access plan status
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center relative px-4">
        <FuturisticBackdrop />
        <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl px-8 py-7 text-center space-y-2 max-w-sm w-full">
          <p className="font-display text-xl font-bold text-white">Vagas de emprego</p>
          <p className="text-xs font-mono text-sky-400">
            A verificar conta e plano de acesso...
          </p>
        </div>
      </div>
    );
  }

  // Strict Registration + Paid Access Plan Gate: block full platform until registered & paid
  if (!hasPlatformAccess) {
    return (
      <div className="min-h-screen flex flex-col relative">
        <FuturisticBackdrop />
        <AccessGateScreen
          referralBanner={referralBanner}
          onDismissReferral={() => setReferralBanner(null)}
          onActivated={async (accountType, message) => {
            await refreshProfile();
            setActiveSection(
              accountType === 'candidate'
                ? 'candidate'
                : accountType === 'professional'
                  ? 'professional'
                  : 'explore',
            );
            notify(message);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex relative">
      <FuturisticBackdrop />

      <AppSidebar
        activeSection={currentSection}
        onNavigate={(section) => {
          if (isCandidate) {
            setActiveSection('candidate');
          } else {
            setActiveSection(section);
          }
        }}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <TopBar
          activeSection={currentSection}
          onOpenMobileMenu={() => setMobileSidebarOpen(true)}
          onOpenNewRequest={() => handleOpenNewRequest(null)}
        />

        {referralBanner && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 w-full">
            <div className="p-3.5 text-xs sm:text-sm text-slate-200 bg-[#10151F] border border-blue-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p>
                <strong className="text-sky-400">
                  Convite Vagas de emprego ativo ({referralBanner.inviteCode})
                </strong>{' '}
                — Convidado por <span className="font-semibold text-white">{referralBanner.inviterName}</span>.
              </p>
              <button
                type="button"
                onClick={() => setReferralBanner(null)}
                className="text-xs font-semibold text-slate-400 hover:text-white self-start sm:self-center cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

      {authError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 w-full">
          <div className="p-4 text-sm text-amber-100 bg-amber-950/75 backdrop-blur-md border border-amber-500/35 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                  className="px-3.5 py-2 text-xs font-semibold text-amber-200 bg-slate-900 border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap"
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

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-5 right-5 z-50 bg-slate-900/95 backdrop-blur-md border border-sky-500/40 text-slate-100 text-sm px-4 py-3 rounded-xl shadow-[0_12px_40px_rgba(2,6,23,0.75)] max-w-md"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSection}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {currentSection === 'candidate' && <CandidatePortal onNotify={notify} />}

            {currentSection === 'explore' && (
              <MarketplaceDiscovery
                categories={categories}
                professionals={professionals}
                sponsoredAds={sponsoredAds}
                summary={summary}
                platformRates={platformRates}
                loading={marketLoading}
                filters={filters}
                onFiltersChange={setFilters}
                onRequestQuote={(pro) => handleOpenNewRequest(pro ?? null)}
                onStartChat={handleStartChat}
                onOpenProPortal={() => setActiveSection('professional')}
                onOpenAiHub={handleOpenAiHub}
                onOpenEmployers={() => setActiveSection('employers')}
                employerPreview={employerPreview}
              />
            )}

            {currentSection === 'employers' && (
              <EmployerRadarPortal
                categories={categories}
                onNotify={notify}
                onOpenProPortal={() => setActiveSection('professional')}
              />
            )}

            {currentSection === 'client' &&
              (user ? (
                <ClientPortal
                  onOpenNewRequest={() => handleOpenNewRequest(null)}
                  onStartChat={handleStartChat}
                  onNotify={(msg) => {
                    notify(msg);
                    void refreshProfile();
                  }}
                />
              ) : (
                requireAuthGate(
                  'Acompanhe os seus pedidos, propostas e contratos',
                  'Inicie sessão para solicitar orçamentos, comparar propostas comerciais, pagar em garantia e avaliar serviços concluídos.',
                )
              ))}

            {currentSection === 'professional' &&
              (user ? (
                <ProfessionalPortal
                  key={professional?.id ?? 'new-pro'}
                  professional={professional}
                  categories={categories}
                  onRefreshProfile={async () => {
                    await refreshProfile();
                    await loadMarketplace();
                  }}
                  onStartChat={handleStartChat}
                  onNotify={notify}
                  onOpenAiHub={handleOpenAiHub}
                />
              ) : (
                requireAuthGate(
                  'Portal para Profissionais e Empresas de Serviços',
                  'Inicie sessão para criar o seu perfil profissional, publicar serviços e portfólio, responder a pedidos qualificados e acompanhar rendimentos.',
                )
              ))}

            {currentSection === 'messages' &&
              (user ? (
                <ChatWorkspace
                  initialPeerUserId={chatPeer?.id ?? null}
                  initialPeerName={chatPeer?.name ?? null}
                  onMessagesRead={() => void refreshProfile()}
                />
              ) : (
                requireAuthGate(
                  'Chat Interno Seguro',
                  'Inicie sessão para trocar mensagens diretamente com clientes ou profissionais sobre orçamentos e contratos.',
                )
              ))}

            {currentSection === 'ai' &&
              (user ? (
                <AiAutomationsHub
                  initialTab={aiInitialTab}
                  onNotify={notify}
                  onRefreshUnread={refreshProfile}
                />
              ) : (
                requireAuthGate(
                  'IA Keila (Comissões) e Partilha Automática de Convites',
                  'Inicie sessão para receber notificações automáticas da IA Keila sobre cada comissão taxada e partilhar o seu link de convite em todas as redes sociais.',
                )
              ))}

            {currentSection === 'admin' &&
              (user?.role === 'admin' ? (
                <AdminPortal
                  onNotify={notify}
                  onOpenAiHub={handleOpenAiHub}
                  onOpenEmployers={() => setActiveSection('employers')}
                />
              ) : (
                requireAuthGate(
                  'Consola Administrativa',
                  'Esta área é reservada à equipa de administração da plataforma Vagas de emprego.',
                )
              ))}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-white/[0.07] bg-[#0B0F17] mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row md:items-center justify-between gap-6 text-xs text-slate-400">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-white">Vagas de emprego</p>
            <p className="text-slate-400">
              Serviços profissionais sob contrato e intermediação de emprego · Angola e Diáspora ·
              AOA, USD, EUR e BRL.
            </p>
          </div>

          <div className="md:text-right space-y-1">
            <p className="font-semibold text-slate-200">Intermediação Protegida</p>
            <p className="text-slate-400">
              Contactos comerciais ocultos · Comunicação exclusivamente pelos canais internos da
              plataforma.
            </p>
          </div>
        </div>
      </footer>
      </div>

      {!isCandidate && quoteModalOpen && (
        <RequestQuoteModal
          categories={categories}
          targetPro={quoteTargetPro}
          onClose={() => {
            setQuoteModalOpen(false);
            setQuoteTargetPro(null);
          }}
          onCreated={() => {
            setQuoteModalOpen(false);
            setQuoteTargetPro(null);
            notify('Pedido de orçamento publicado com sucesso.');
            setActiveSection('client');
            void loadMarketplace();
          }}
        />
      )}
    </div>
  );
}

export function OficioApp() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <CurrencyProvider>
          <OficioShell />
        </CurrencyProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
