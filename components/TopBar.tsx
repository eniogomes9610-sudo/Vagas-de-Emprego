'use client';

import React from 'react';
import { Globe, Menu } from 'lucide-react';
import { useAuth } from './AuthProvider.tsx';
import { useCurrency } from './CurrencyProvider.tsx';
import { CURRENCY_LIST, type CurrencyCode } from '@/src/lib/currencies.ts';
import type { ActiveSection } from '@/src/types/marketplace.ts';

interface TopBarProps {
  activeSection: ActiveSection;
  onOpenMobileMenu: () => void;
  onOpenNewRequest: () => void;
}

const SECTION_BREADCRUMBS: Record<ActiveSection, { group: string; title: string }> = {
  explore: { group: 'Descoberta', title: 'Explorar Serviços' },
  employers: { group: 'Descoberta', title: 'Painel de Vagas de Emprego' },
  client: { group: 'Operações', title: 'Pedidos & Contratos' },
  professional: { group: 'Operações', title: 'Portal Profissional' },
  messages: { group: 'Operações', title: 'Mensagens' },
  ai: { group: 'Automação', title: 'IA Keila & Convites' },
  admin: { group: 'Governação', title: 'Painel Executivo' },
  candidate: { group: 'Área do Candidato', title: 'Perfil, Sugestões & Envios IA Keila' },
};

export function TopBar({ activeSection, onOpenMobileMenu, onOpenNewRequest }: TopBarProps) {
  const { user } = useAuth();
  const { currency, setCurrency } = useCurrency();
  const isCandidate = user?.role === 'candidate';
  const crumb = SECTION_BREADCRUMBS[activeSection] ?? {
    group: 'Plataforma',
    title: 'Vagas de emprego',
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#090C12]/90 backdrop-blur-md border-b border-white/[0.08]">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
        {/* Left: Mobile drawer button + Clean Contextual Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir navegação"
            className="lg:hidden p-2 -ml-1 text-slate-300 hover:text-white hover:bg-white/[0.06] rounded-lg cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
            <span className="lg:hidden font-display font-bold text-white shrink-0">Vagas de emprego</span>
            <span className="hidden lg:inline text-slate-500 shrink-0">{crumb.group}</span>
            <span aria-hidden="true" className="text-slate-600 shrink-0">
              /
            </span>
            <span className="font-medium text-slate-100 truncate">{crumb.title}</span>
          </div>
        </div>

        {/* Right: Currency switcher + Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 bg-[#10151F] border border-white/[0.08] rounded-lg">
            <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Moeda de visualização"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="bg-transparent font-mono text-xs font-medium text-slate-100 focus:outline-none cursor-pointer"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code} className="bg-[#10151F] text-slate-100">
                  {c.shortLabel}
                </option>
              ))}
            </select>
          </label>

          {!isCandidate && (
            <button
              type="button"
              onClick={onOpenNewRequest}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Solicitar Orçamento
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
