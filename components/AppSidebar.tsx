'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  Building2,
  ClipboardList,
  Compass,
  LogOut,
  MessageSquare,
  Radar,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from './AuthProvider.tsx';
import { ACCESS_PLAN_LABELS } from '@/src/lib/locations.ts';
import type { ActiveSection } from '@/src/types/marketplace.ts';

interface AppSidebarProps {
  activeSection: ActiveSection;
  onNavigate: (section: ActiveSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavGroup {
  title: string;
  items: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }>;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  professional: 'Profissional',
  client: 'Cliente',
  candidate: 'Candidato',
};

export function AppSidebar({
  activeSection,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: AppSidebarProps) {
  const { user, unreadMessages, unreadKeilaAlerts, unreadCandidateJobAlerts, signOutUser } =
    useAuth();
  const isCandidate = user?.role === 'candidate';

  const groups: NavGroup[] = isCandidate
    ? [
        {
          title: 'Área do Candidato',
          items: [
            {
              id: 'candidate',
              label: 'Perfil & Alertas IA Keila',
              icon: Briefcase,
              badgeCount: unreadCandidateJobAlerts > 0 ? unreadCandidateJobAlerts : undefined,
            },
          ],
        },
      ]
    : [
        {
          title: 'Descoberta',
          items: [
            { id: 'explore', label: 'Explorar Serviços', icon: Compass },
            { id: 'employers', label: 'Vagas de Emprego', icon: Radar },
          ],
        },
        {
          title: 'Operações',
          items: [
            { id: 'client', label: 'Pedidos & Contratos', icon: ClipboardList },
            { id: 'professional', label: 'Portal Profissional', icon: Building2 },
            {
              id: 'messages',
              label: 'Mensagens',
              icon: MessageSquare,
              badgeCount: unreadMessages > 0 ? unreadMessages : undefined,
            },
          ],
        },
        {
          title: 'Automação',
          items: [
            {
              id: 'ai',
              label: 'IA Keila & Convites',
              icon: Sparkles,
              badgeCount: unreadKeilaAlerts > 0 ? unreadKeilaAlerts : undefined,
            },
          ],
        },
        ...(user?.role === 'admin'
          ? [
              {
                title: 'Governação',
                items: [{ id: 'admin' as ActiveSection, label: 'Painel Executivo', icon: Shield }],
              },
            ]
          : []),
      ];

  const handleSelect = (id: ActiveSection) => {
    onNavigate(id);
    onCloseMobile();
  };

  const planLabel =
    user?.role === 'admin'
      ? 'Acesso Administrativo'
      : user?.accessPlanTier
        ? (ACCESS_PLAN_LABELS[user.accessPlanTier] ?? user.accessPlanTier)
        : 'Plano Ativo';

  const initials = (user?.fullName || 'OF')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const renderSidebarContent = (layoutScope: 'desktop' | 'mobile') => (
    <div className="flex flex-col h-full bg-[#0C1018] border-r border-white/[0.08]">
      {/* Brand Header Zone */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect(isCandidate ? 'candidate' : 'explore')}
          className="font-display text-lg font-bold tracking-tight text-white hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap"
        >
          Vagas de emprego
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu lateral"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {groups.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-medium text-slate-500 tracking-wide">
              {group.title}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => handleSelect(item.id)}
                  className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] font-medium'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={`sidebar-nav-active-${layoutScope}`}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 bg-blue-600/15 border border-blue-500/25 rounded-lg"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive ? 'text-blue-400' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badgeCount !== undefined && (
                    <span className="relative z-10 font-mono text-[11px] font-semibold text-sky-400 tabular-nums shrink-0">
                      {item.badgeCount}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Account & Active Plan Footer */}
      {user && (
        <div className="p-4 border-t border-white/[0.07] space-y-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-white/[0.08] flex items-center justify-center font-mono text-xs font-semibold text-slate-200 shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {ROLE_LABELS[user.role] ?? user.role} · {planLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              void signOutUser();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-400" />
            Terminar sessão
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Rail */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent('desktop')}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className="relative w-72 max-w-[85vw] h-full z-10"
            >
              {renderSidebarContent('mobile')}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
