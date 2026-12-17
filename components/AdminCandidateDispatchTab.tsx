'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  Download,
  Plus,
  Radar,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import { CV_DISPATCH_STATUS_LABELS } from '@/src/lib/locations.ts';

interface AdminCandidateRow {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accessPlanStatus: string;
  desiredRole: string;
  categoryName: string;
  professionalSummary: string;
  yearsExperience: number;
  skills: string;
  workRegionPreference: string;
  province: string;
  municipality: string;
  cvFileUrl: string | null;
  cvFileName: string | null;
  keilaDispatchEnabled: boolean;
  profileStatus: string;
  dispatchesCount: number;
  updatedAt: string;
}

interface AdminDispatchRow {
  id: number;
  dispatchCode: string;
  candidateProfileId: number;
  candidateName: string;
  candidateEmail: string;
  candidateRole: string;
  candidateCvFileUrl: string | null;
  opportunityId: number;
  companyName: string;
  sector: string;
  roleOrServiceNeed: string;
  locationLabel: string;
  region: string;
  matchScore: number;
  keilaMatchReason: string;
  keilaCoverLetter: string;
  status: string;
  dispatchedAt: string;
}

interface KeilaDispatchPayload {
  candidates: AdminCandidateRow[];
  vacancies: Array<{
    id: number;
    opportunityCode: string;
    companyName: string;
    sector: string;
    roleOrServiceNeed: string;
    region: string;
    locationLabel: string;
  }>;
  dispatches: AdminDispatchRow[];
  summary: {
    totalCandidates: number;
    readyForKeilaCount: number;
    activeVacanciesCount: number;
    totalDispatches: number;
    interviewsOrHiredCount: number;
  };
}

interface AdminCandidateDispatchTabProps {
  onNotify: (msg: string) => void;
  onOpenEmployers?: () => void;
  onRefreshAdmin?: () => Promise<void>;
}

const CATEGORY_SLUGS = [
  { slug: 'eletricistas', label: 'Eletricistas e Energia' },
  { slug: 'canalizadores', label: 'Canalizadores e Hidráulica' },
  { slug: 'designers', label: 'Design e Criatividade' },
  { slug: 'fotografos', label: 'Fotografia e Vídeo' },
  { slug: 'tradutores', label: 'Tradutores e Idiomas' },
  { slug: 'consultores', label: 'Consultores e Gestão' },
  { slug: 'mecanicos', label: 'Mecânicos e Manutenção' },
  { slug: 'empresas', label: 'Empresas e Serviços Gerais' },
];

export function AdminCandidateDispatchTab({
  onNotify,
  onOpenEmployers,
  onRefreshAdmin,
}: AdminCandidateDispatchTabProps) {
  const [payload, setPayload] = useState<KeilaDispatchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dispatchingAll, setDispatchingAll] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<number | null>(null);
  const [updatingDispatchId, setUpdatingDispatchId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Manual partner employer vacancy form
  const [showVacancyForm, setShowVacancyForm] = useState(false);
  const [creatingVacancy, setCreatingVacancy] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [sector, setSector] = useState('');
  const [roleOrServiceNeed, setRoleOrServiceNeed] = useState('');
  const [categorySlug, setCategorySlug] = useState('empresas');
  const [region, setRegion] = useState<'angola' | 'diaspora'>('angola');
  const [workMode, setWorkMode] = useState<'presencial' | 'hibrido' | 'remoto'>('presencial');
  const [locationLabel, setLocationLabel] = useState('Luanda, Angola');
  const [salaryMinKz, setSalaryMinKz] = useState('');
  const [salaryMaxKz, setSalaryMaxKz] = useState('');
  const [estimatedCompensation, setEstimatedCompensation] = useState('A combinar');
  const [summary, setSummary] = useState('');

  const loadData = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/keila-dispatch');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar candidatos e envios da IA Keila.');
      }
      setPayload(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados da IA Keila.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/ai/keila-dispatch');
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao carregar candidatos e envios da IA Keila.');
        }
        setPayload(data);
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar dados da IA Keila.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadCv = async (url: string, fileName: string | null) => {
    setError(null);
    try {
      const res = await authFetch(url);
      if (!res.ok) {
        throw new Error('Não foi possível abrir o ficheiro de CV deste candidato.');
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = fileName || 'CV_Candidato.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao transferir o CV.');
    }
  };

  const handleDispatchAll = async () => {
    setDispatchingAll(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/keila-dispatch', {
        method: 'POST',
        body: JSON.stringify({ action: 'dispatch_all' }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao acionar envios de CV pela IA Keila.');
      }
      onNotify(
        `IA Keila concluiu a análise de ${data.evaluatedCandidates ?? 0} candidato(s) e enviou oficialmente ${data.dispatchedCount ?? 0} CV(s) às empresas compatíveis.`,
      );
      await loadData();
      if (onRefreshAdmin) await onRefreshAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao executar envios via IA Keila.');
    } finally {
      setDispatchingAll(false);
    }
  };

  const handleDispatchSingle = async (candidateProfileId: number, candidateName: string) => {
    setDispatchingId(candidateProfileId);
    setError(null);
    try {
      const res = await authFetch('/api/ai/keila-dispatch', {
        method: 'POST',
        body: JSON.stringify({
          action: 'dispatch_for_candidate',
          candidateProfileId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao enviar CV deste candidato pela IA Keila.');
      }
      onNotify(
        data.dispatchedCount > 0
          ? `IA Keila enviou o CV de ${candidateName} para ${data.dispatchedCount} empresa(s) compatível(eis).`
          : `IA Keila analisou as vagas ativas para ${candidateName}, mas não encontrou novas vagas com compatibilidade >= 60%.`,
      );
      await loadData();
      if (onRefreshAdmin) await onRefreshAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao acionar IA Keila para o candidato.');
    } finally {
      setDispatchingId(null);
    }
  };

  const handleUpdateDispatchStatus = async (dispatchId: number, status: string) => {
    setUpdatingDispatchId(dispatchId);
    setError(null);
    try {
      const res = await authFetch('/api/ai/keila-dispatch', {
        method: 'PATCH',
        body: JSON.stringify({ dispatchId, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível atualizar o estado do envio.');
      }
      onNotify(`Estado do envio atualizado para "${CV_DISPATCH_STATUS_LABELS[status] ?? status}".`);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar estado do envio.');
    } finally {
      setUpdatingDispatchId(null);
    }
  };

  const handleCreateManualVacancy = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingVacancy(true);
    setError(null);
    try {
      const parsedMin = salaryMinKz.trim() ? Math.round(Number(salaryMinKz)) : null;
      const parsedMax = salaryMaxKz.trim() ? Math.round(Number(salaryMaxKz)) : null;

      const res = await authFetch('/api/ai/employers', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create_manual_vacancy',
          companyName: companyName.trim(),
          sector: sector.trim(),
          roleOrServiceNeed: roleOrServiceNeed.trim(),
          categorySlug,
          region,
          workMode,
          locationLabel: locationLabel.trim(),
          contractType: 'emprego_tecnico',
          salaryMinKz: parsedMin != null && Number.isFinite(parsedMin) && parsedMin >= 0 ? parsedMin : null,
          salaryMaxKz: parsedMax != null && Number.isFinite(parsedMax) && parsedMax >= 0 ? parsedMax : null,
          estimatedCompensation: estimatedCompensation.trim(),
          summary: summary.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível registar a vaga da empresa parceira.');
      }
      const notifiedCount = Number(data.candidateNotificationsCreated ?? 0);
      onNotify(
        notifiedCount > 0
          ? `Vaga "${roleOrServiceNeed}" na ${companyName} registada. A IA Keila enviou ${notifiedCount} sugestão(ões) automática(s) a candidatos compatíveis.`
          : `Vaga "${roleOrServiceNeed}" na ${companyName} registada e pronta para a IA Keila.`,
      );
      setCompanyName('');
      setSector('');
      setRoleOrServiceNeed('');
      setSalaryMinKz('');
      setSalaryMaxKz('');
      setSummary('');
      setShowVacancyForm(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao registar vaga.');
    } finally {
      setCreatingVacancy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-8 text-center text-xs font-mono text-sky-400">
        A carregar candidatos registados e central de envios IA Keila...
      </div>
    );
  }

  const s = payload?.summary ?? {
    totalCandidates: 0,
    readyForKeilaCount: 0,
    activeVacanciesCount: 0,
    totalDispatches: 0,
    interviewsOrHiredCount: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header & Single-Elevation KPI Strip */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
              <Sparkles className="w-3.5 h-3.5" />
              Intermediação Oficial de Emprego · Plataforma Vagas de emprego + IA Keila
            </p>
            <h2 className="font-display text-lg font-bold text-white">
              Gestão de Candidatos e Envio Automático de CVs às Empresas
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Candidatos registados apenas constroem o seu Perfil Profissional e CV. Aqui, a
              administração aciona a <strong className="text-slate-200">IA Keila</strong> para cruzar
              os perfis com as vagas reais das empresas e despachar os CVs com carta institucional.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDispatchAll()}
              disabled={dispatchingAll || s.readyForKeilaCount === 0 || s.activeVacanciesCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {dispatchingAll
                ? 'IA Keila a analisar e enviar CVs...'
                : 'Acionar IA Keila: Enviar CVs Compatíveis'}
            </button>
            <button
              type="button"
              onClick={() => setShowVacancyForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-200 bg-[#0C1018] hover:bg-white/[0.05] border border-white/[0.12] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-sky-400" />
              Registar Vaga Parceira
            </button>
            {onOpenEmployers && (
              <button
                type="button"
                onClick={onOpenEmployers}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-200 bg-[#0C1018] hover:bg-white/[0.05] border border-white/[0.12] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Radar className="w-3.5 h-3.5 text-sky-400" />
                Radar IA
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={refreshing}
              className="p-2.5 text-slate-400 hover:text-white bg-[#0C1018] border border-white/[0.12] rounded-lg cursor-pointer disabled:opacity-50"
              aria-label="Atualizar consola Keila"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Hairline 4-Column KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-white/[0.06] border-t border-white/[0.07] bg-[#0C1018]">
          <div className="p-5">
            <p className="text-[11px] text-slate-400">Candidatos c/ Perfil Pronto</p>
            <p className="font-mono text-2xl font-semibold text-white mt-1 tabular-nums">
              {s.readyForKeilaCount}
              <span className="text-xs font-normal text-slate-500"> / {s.totalCandidates}</span>
            </p>
          </div>
          <div className="p-5">
            <p className="text-[11px] text-slate-400">Vagas de Empresas Ativas</p>
            <p className="font-mono text-2xl font-semibold text-sky-400 mt-1 tabular-nums">
              {s.activeVacanciesCount}
            </p>
          </div>
          <div className="p-5">
            <p className="text-[11px] text-slate-400">CVs Enviados pela IA Keila</p>
            <p className="font-mono text-2xl font-semibold text-emerald-400 mt-1 tabular-nums">
              {s.totalDispatches}
            </p>
          </div>
          <div className="p-5">
            <p className="text-[11px] text-slate-400">Entrevistas / Contratações</p>
            <p className="font-mono text-2xl font-semibold text-amber-400 mt-1 tabular-nums">
              {s.interviewsOrHiredCount}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-xl">
          {error}
        </div>
      )}

      {/* Expandable Form: Register Real Partner Employer Vacancy */}
      {showVacancyForm && (
        <form
          onSubmit={handleCreateManualVacancy}
          className="bg-[#10151F] border border-white/[0.1] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-400" />
              Registar Nova Vaga de Empresa Parceira (Real)
            </h3>
            <button
              type="button"
              onClick={() => setShowVacancyForm(false)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <input
              type="text"
              required
              minLength={2}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Nome da empresa empregadora *"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              required
              minLength={2}
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              placeholder="Setor (ex: Energia, Construção, TI) *"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              required
              minLength={3}
              value={roleOrServiceNeed}
              onChange={(e) => setRoleOrServiceNeed(e.target.value)}
              placeholder="Cargo / Vaga em aberto *"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <select
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {CATEGORY_SLUGS.map((c) => (
                <option key={c.slug} value={c.slug} className="bg-[#0C1018]">
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value as 'angola' | 'diaspora')}
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="angola" className="bg-[#0C1018]">
                Angola
              </option>
              <option value="diaspora" className="bg-[#0C1018]">
                Diáspora
              </option>
            </select>
            <select
              aria-label="Modalidade de trabalho"
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value as 'presencial' | 'hibrido' | 'remoto')}
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
            >
              <option value="presencial" className="bg-[#0C1018]">
                Modalidade: Presencial
              </option>
              <option value="hibrido" className="bg-[#0C1018]">
                Modalidade: Híbrido
              </option>
              <option value="remoto" className="bg-[#0C1018]">
                Modalidade: Remoto
              </option>
            </select>
            <input
              type="text"
              required
              minLength={2}
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder="Localização (ex: Luanda, Angola) *"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              required
              minLength={2}
              value={estimatedCompensation}
              onChange={(e) => setEstimatedCompensation(e.target.value)}
              placeholder="Descrição salarial (ex: 450.000 - 650.000 Kz) *"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="number"
              min={0}
              step={10000}
              value={salaryMinKz}
              onChange={(e) => setSalaryMinKz(e.target.value)}
              placeholder="Salário Mínimo em Kz (opcional)"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="number"
              min={0}
              step={10000}
              value={salaryMaxKz}
              onChange={(e) => setSalaryMaxKz(e.target.value)}
              placeholder="Salário Máximo em Kz (opcional)"
              className="px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              required
              minLength={15}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Requisitos e resumo da vaga (mín. 15 caracteres) *"
              className="sm:col-span-2 lg:col-span-3 px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => setShowVacancyForm(false)}
              className="px-4 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingVacancy}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {creatingVacancy ? 'A registar vaga...' : 'Guardar Vaga para IA Keila'}
            </button>
          </div>
        </form>
      )}

      {/* Registered Candidates Table */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-sky-400" />
            Candidatos com Perfil Profissional na Plataforma ({payload?.candidates.length ?? 0})
          </h3>
        </div>

        {(payload?.candidates.length ?? 0) === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Ainda não há candidatos com perfil profissional preenchido. Assim que novos candidatos
            criarem o seu perfil e CV, aparecerão aqui prontos para envio pela IA Keila.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0C1018] border-b border-white/[0.07] text-slate-400">
                <tr>
                  <th className="py-3 px-5 font-semibold">Candidato</th>
                  <th className="py-3 px-4 font-semibold">Cargo &amp; Área</th>
                  <th className="py-3 px-4 font-semibold">Região / Exp.</th>
                  <th className="py-3 px-4 font-semibold">CV Anexado</th>
                  <th className="py-3 px-4 font-semibold text-right">Envios Keila</th>
                  <th className="py-3 px-5 font-semibold text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-slate-300">
                {payload?.candidates.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 px-5">
                      <p className="font-semibold text-white">{c.fullName}</p>
                      <p className="text-[11px] text-slate-400">{c.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-sky-400">{c.desiredRole}</p>
                      <p className="text-[11px] text-slate-400">{c.categoryName}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-white">
                        {c.municipality}, {c.province}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {c.yearsExperience} ano(s) · pref: {c.workRegionPreference}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      {c.cvFileUrl ? (
                        <button
                          type="button"
                          onClick={() => void handleDownloadCv(c.cvFileUrl!, c.cvFileName)}
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {c.cvFileName ? c.cvFileName.slice(0, 22) : 'Abrir CV'}
                        </button>
                      ) : (
                        <span className="text-slate-500">Perfil estruturado</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                      {c.dispatchesCount}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleDispatchSingle(c.id, c.fullName)}
                        disabled={
                          dispatchingId === c.id ||
                          !c.keilaDispatchEnabled ||
                          s.activeVacanciesCount === 0
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer disabled:opacity-45"
                      >
                        <Send className="w-3 h-3" />
                        {dispatchingId === c.id ? 'A enviar...' : 'Enviar CV via Keila'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Dispatched CVs Log */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07]">
          <h3 className="font-display text-sm font-bold text-white">
            Histórico de CVs Enviados às Empresas pela IA Keila ({payload?.dispatches.length ?? 0})
          </h3>
        </div>

        {(payload?.dispatches.length ?? 0) === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Nenhum CV foi enviado ainda. Quando existirem candidatos com perfil preenchido e vagas
            ativas, clique em &quot;Acionar IA Keila: Enviar CVs Compatíveis&quot;.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {payload?.dispatches.map((d) => (
              <div key={d.id} className="divide-y divide-white/[0.06]">
                <div className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-mono text-sky-400 font-semibold">
                      {d.dispatchCode} · Compatibilidade IA: {d.matchScore}% ·{' '}
                      {new Date(d.dispatchedAt).toLocaleDateString('pt-PT')}
                    </p>
                    <p className="text-sm font-semibold text-white">
                      {d.candidateName}{' '}
                      <span className="text-slate-400 font-normal">({d.candidateRole})</span> →{' '}
                      <span className="text-sky-300">
                        {d.companyName} — {d.roleOrServiceNeed}
                      </span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {d.sector} · {d.locationLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Estado do envio ${d.dispatchCode}`}
                      value={d.status}
                      disabled={updatingDispatchId === d.id}
                      onChange={(e) => void handleUpdateDispatchStatus(d.id, e.target.value)}
                      className="px-3 py-1.5 text-xs font-medium bg-[#0C1018] border border-white/[0.12] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                    >
                      {Object.entries(CV_DISPATCH_STATUS_LABELS).map(([val, label]) => (
                        <option key={val} value={val} className="bg-[#0C1018]">
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.06] bg-[#0C1018]/60 text-xs">
                  <div className="px-6 py-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-sky-400 mb-1">
                      Motivo da Seleção (IA Keila)
                    </p>
                    <p className="text-slate-300 leading-relaxed">{d.keilaMatchReason}</p>
                  </div>
                  <div className="px-6 py-3.5">
                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-slate-400 mb-1">
                      Carta Institucional Enviada
                    </p>
                    <p className="text-slate-300 leading-relaxed">{d.keilaCoverLetter}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
