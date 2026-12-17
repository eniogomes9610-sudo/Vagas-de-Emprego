'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Briefcase,
  Check,
  CheckCheck,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '@/src/lib/firebase.ts';
import { useAuth } from './AuthProvider.tsx';
import { useCurrency } from './CurrencyProvider.tsx';
import { KeilaMatchMeter, KeilaSpotlightCard } from './KeilaSpotlightCard.tsx';
import {
  ANGOLA_PROVINCES,
  CANDIDATE_NOTIFICATION_STATUS_LABELS,
  CV_DISPATCH_STATUS_LABELS,
  DIASPORA_REGIONS,
  PROVINCES_MUNICIPALITIES,
  PROVINCE_LABELS,
  SALARY_BAND_OPTIONS,
  WORK_MODE_LABELS,
  WORK_MODE_OPTIONS,
  type SalaryBandId,
} from '@/src/lib/locations.ts';
import type {
  CandidateJobNotificationItem,
  CandidateProfileItem,
  CvDispatchItem,
  ServiceCategory,
} from '@/src/types/marketplace.ts';

interface CandidatePortalProps {
  onNotify: (msg: string) => void;
}

const AVAILABILITY_OPTIONS = [
  { value: 'imediata', label: 'Disponibilidade imediata' },
  { value: '15_dias', label: 'Disponível em 15 dias' },
  { value: '30_dias', label: 'Disponível em 30 dias' },
  { value: 'remoto', label: 'Trabalho remoto / híbrido' },
] as const;

const REGION_PREF_OPTIONS = [
  { value: 'both', label: 'Angola e Diáspora' },
  { value: 'angola', label: 'Apenas Angola' },
  { value: 'diaspora', label: 'Apenas Diáspora' },
] as const;

function statusTextTone(status: string): string {
  switch (status) {
    case 'hired':
      return 'text-emerald-400';
    case 'interview_scheduled':
      return 'text-sky-400';
    case 'viewed_by_employer':
      return 'text-blue-400';
    case 'archived':
      return 'text-slate-500';
    default:
      return 'text-amber-400';
  }
}

function notificationStatusTone(status: string): string {
  switch (status) {
    case 'cv_sent':
      return 'text-emerald-400';
    case 'interested':
      return 'text-sky-400';
    case 'dismissed':
      return 'text-slate-500';
    default:
      return 'text-amber-400';
  }
}

export function CandidatePortal({ onNotify }: CandidatePortalProps) {
  const { user, refreshProfile } = useAuth();
  const { formatPrice } = useCurrency();
  const [tab, setTab] = useState<'profile' | 'notifications' | 'dispatches'>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [downloadingCv, setDownloadingCv] = useState(false);
  const [checkingSuggestions, setCheckingSuggestions] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [updatingNotifId, setUpdatingNotifId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [profile, setProfile] = useState<CandidateProfileItem | null>(null);
  const [dispatches, setDispatches] = useState<CvDispatchItem[]>([]);
  const [notifications, setNotifications] = useState<CandidateJobNotificationItem[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  // Notification filters
  const [notifWorkMode, setNotifWorkMode] = useState<'all' | 'remoto' | 'hibrido' | 'presencial'>(
    'all',
  );
  const [notifSalaryBand, setNotifSalaryBand] = useState<SalaryBandId>('all');

  // Form fields
  const [desiredRole, setDesiredRole] = useState('');
  const [primaryCategoryId, setPrimaryCategoryId] = useState<number>(1);
  const [professionalSummary, setProfessionalSummary] = useState('');
  const [yearsExperience, setYearsExperience] = useState<number>(1);
  const [education, setEducation] = useState('');
  const [workExperience, setWorkExperience] = useState('');
  const [skills, setSkills] = useState('');
  const [languages, setLanguages] = useState('Português');
  const [availability, setAvailability] = useState<'imediata' | '15_dias' | '30_dias' | 'remoto'>(
    'imediata',
  );
  const [workRegionPreference, setWorkRegionPreference] = useState<'angola' | 'diaspora' | 'both'>(
    'both',
  );
  const [province, setProvince] = useState(
    user?.province && PROVINCES_MUNICIPALITIES[user.province] ? user.province : 'Luanda',
  );
  const [municipality, setMunicipality] = useState(user?.municipality || 'Luanda');
  const [cvFileUrl, setCvFileUrl] = useState<string | null>(null);
  const [cvFileName, setCvFileName] = useState<string | null>(null);
  const [keilaDispatchEnabled, setKeilaDispatchEnabled] = useState(true);

  const municipalities = useMemo(
    () => PROVINCES_MUNICIPALITIES[province] ?? ['Luanda'],
    [province],
  );

  const formatSalaryLabel = useCallback(
    (minKz: number | null | undefined, maxKz: number | null | undefined, fallback: string) => {
      if (minKz != null && maxKz != null) {
        if (minKz === maxKz) return formatPrice(minKz);
        return `${formatPrice(minKz)} – ${formatPrice(maxKz)}`;
      }
      if (minKz != null) return `A partir de ${formatPrice(minKz)}`;
      if (maxKz != null) return `Até ${formatPrice(maxKz)}`;
      return fallback;
    },
    [formatPrice],
  );

  const formatSalaryBandLabel = useCallback(
    (band: { label: string; minKz: number | null; maxKz: number | null }): string => {
      if (band.minKz === null && band.maxKz === null) return band.label;
      if (band.minKz === 0 && band.maxKz !== null) return `Até ${formatPrice(band.maxKz)}`;
      if (band.minKz !== null && band.maxKz !== null) {
        return `${formatPrice(band.minKz)} – ${formatPrice(band.maxKz)}`;
      }
      if (band.minKz !== null) return `Acima de ${formatPrice(band.minKz)}`;
      return band.label;
    },
    [formatPrice],
  );

  const filteredNotifications = useMemo(() => {
    const band = SALARY_BAND_OPTIONS.find((b) => b.id === notifSalaryBand);
    return notifications.filter((n) => {
      if (notifWorkMode !== 'all' && n.workMode !== notifWorkMode) return false;
      if (band && (band.minKz !== null || band.maxKz !== null)) {
        const low = n.salaryMinKz ?? n.salaryMaxKz;
        const high = n.salaryMaxKz ?? n.salaryMinKz;
        if (low === null || high === null) return false;
        if (band.minKz !== null && high < band.minKz) return false;
        if (band.maxKz !== null && low > band.maxKz) return false;
      }
      return true;
    });
  }, [notifSalaryBand, notifWorkMode, notifications]);

  const hydrateFromPayload = useCallback(
    (
      cats: ServiceCategory[],
      prof: CandidateProfileItem | null,
      disp: CvDispatchItem[],
      notifs: CandidateJobNotificationItem[],
      unreadCount: number,
    ) => {
      setCategories(cats);
      setProfile(prof);
      setDispatches(disp);
      setNotifications(notifs);
      setUnreadNotificationsCount(unreadCount);

      if (prof) {
        setDesiredRole(prof.desiredRole);
        setPrimaryCategoryId(prof.primaryCategoryId);
        setProfessionalSummary(prof.professionalSummary);
        setYearsExperience(prof.yearsExperience);
        setEducation(prof.education);
        setWorkExperience(prof.workExperience);
        setSkills(prof.skills);
        setLanguages(prof.languages);
        setAvailability(prof.availability);
        setWorkRegionPreference(prof.workRegionPreference);
        setProvince(
          PROVINCES_MUNICIPALITIES[prof.province] ? prof.province : 'Luanda',
        );
        setMunicipality(prof.municipality);
        setCvFileUrl(prof.cvFileUrl);
        setCvFileName(prof.cvFileName);
        setKeilaDispatchEnabled(prof.keilaDispatchEnabled);
      } else if (cats.length > 0) {
        setPrimaryCategoryId(cats[0].id);
      }
    },
    [],
  );

  const loadCandidateData = useCallback(async () => {
    setError(null);
    try {
      const res = await authFetch('/api/candidate/profile');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar o portal do candidato.');
      }
      hydrateFromPayload(
        data.categories ?? [],
        data.profile ?? null,
        data.dispatches ?? [],
        data.notifications ?? [],
        Number(data.unreadNotificationsCount ?? 0),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados do candidato.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromPayload]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authFetch('/api/candidate/profile');
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao carregar o portal do candidato.');
        }
        hydrateFromPayload(
          data.categories ?? [],
          data.profile ?? null,
          data.dispatches ?? [],
          data.notifications ?? [],
          Number(data.unreadNotificationsCount ?? 0),
        );
      } catch (err: unknown) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar dados do candidato.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrateFromPayload]);

  const handleCheckSuggestionsNow = async () => {
    setCheckingSuggestions(true);
    setError(null);
    try {
      const res = await authFetch('/api/candidate/notifications', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível verificar vagas compatíveis com a IA Keila.');
      }
      const created = Number(data.createdCount ?? 0);
      const evaluated = Number(data.evaluatedCount ?? 0);
      onNotify(
        created > 0
          ? `IA Keila analisou ${evaluated} vaga(s) e enviou ${created} nova(s) sugestão(ões) compatível(eis) com o seu perfil.`
          : evaluated > 0
            ? `IA Keila verificou ${evaluated} vaga(s) ativa(s) e não encontrou novas vagas com compatibilidade superior a 60%.`
            : 'Ainda não existem novas vagas por analisar. Assim que surgirem vagas compatíveis, a IA Keila notificará automaticamente.',
      );
      await loadCandidateData();
      await refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao verificar sugestões da IA Keila.');
    } finally {
      setCheckingSuggestions(false);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    setMarkingAllRead(true);
    setError(null);
    try {
      const res = await authFetch('/api/candidate/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ markAllRead: true }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Não foi possível marcar as notificações como lidas.');
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadNotificationsCount(0);
      await refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao marcar notificações como lidas.');
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleUpdateNotification = async (
    notificationId: number,
    payload: { isRead?: boolean; candidateStatus?: 'suggested' | 'interested' | 'dismissed' },
  ) => {
    setUpdatingNotifId(notificationId);
    setError(null);
    try {
      const res = await authFetch('/api/candidate/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ notificationId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível atualizar esta sugestão.');
      }
      if (payload.candidateStatus === 'interested') {
        onNotify(
          'Interesse confirmado! A IA Keila priorizará o envio oficial do seu CV para esta vaga.',
        );
      }
      await loadCandidateData();
      await refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar sugestão.');
    } finally {
      setUpdatingNotifId(null);
    }
  };

  const handleCvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingCv(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await authFetch('/api/candidate/cv-upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível carregar o ficheiro de CV.');
      }
      setCvFileUrl(data.url);
      setCvFileName(data.fileName);
      onNotify(`CV "${data.fileName}" carregado com segurança. Clique em Guardar Perfil para finalizar.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar o ficheiro de CV.');
    } finally {
      setUploadingCv(false);
      e.target.value = '';
    }
  };

  const handleDownloadOwnCv = async () => {
    if (!cvFileUrl) return;
    setDownloadingCv(true);
    try {
      const res = await authFetch(cvFileUrl);
      if (!res.ok) {
        throw new Error('Não foi possível transferir o ficheiro do seu CV.');
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = cvFileName || 'CV_Profissional.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao descarregar o CV.');
    } finally {
      setDownloadingCv(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const country = DIASPORA_REGIONS.includes(province) ? province : 'Angola';
      const res = await authFetch('/api/candidate/profile', {
        method: 'POST',
        body: JSON.stringify({
          desiredRole: desiredRole.trim(),
          primaryCategoryId,
          professionalSummary: professionalSummary.trim(),
          yearsExperience: Number(yearsExperience) || 0,
          education: education.trim(),
          workExperience: workExperience.trim(),
          skills: skills.trim(),
          languages: languages.trim() || 'Português',
          availability,
          workRegionPreference,
          country,
          province,
          municipality,
          cvFileUrl,
          cvFileName,
          keilaDispatchEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível guardar o seu perfil profissional.');
      }
      setProfile(data.profile ?? null);
      const newSuggestions = Number(data.newSuggestionsCount ?? 0);
      onNotify(
        keilaDispatchEnabled
          ? newSuggestions > 0
            ? `Perfil profissional guardado! A IA Keila encontrou ${newSuggestions} vaga(s) compatível(eis) e enviou sugestões no separador "Sugestões IA Keila".`
            : 'Perfil profissional guardado! A plataforma Vagas de emprego e a IA Keila ficam responsáveis por sugerir vagas compatíveis e enviar o seu CV às empresas.'
          : 'Perfil profissional guardado em modo pausado (sugestões e envios automáticos pela IA Keila desativados).',
      );
      await loadCandidateData();
      await refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao guardar o perfil profissional.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-8 text-center space-y-2">
          <p className="font-display text-base font-bold text-white">Portal do Candidato</p>
          <p className="text-xs font-mono text-sky-400">
            A carregar o seu dossier profissional e histórico de envios IA Keila...
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      {/* Executive Institutional Mandate & 3-Step Readiness Strip */}
      <div className="bg-[#10151F] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="p-6 sm:p-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-sky-400">
              <Sparkles className="w-3.5 h-3.5" />
              Portal Exclusivo de Candidatos · Intermediação IA Keila
            </p>
            <span className="text-xs text-slate-400">
              Titular: <strong className="text-white">{user?.fullName}</strong>
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Dossier Profissional e Envio Oficial de CV
          </h1>

          <p className="text-sm text-slate-400 leading-relaxed max-w-3xl">
            A sua responsabilidade na plataforma Vagas de emprego é manter o seu perfil profissional e currículo
            atualizados. A plataforma e a <strong className="text-slate-200">IA Keila</strong>{' '}
            analisam as vagas disponibilizadas pelas empresas e encaminham oficialmente o seu CV com
            carta de apresentação institucional.
          </p>
        </div>

        {/* Hairline 3-Step Readiness Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] border-t border-white/[0.07] bg-[#0C1018]">
          <div className="px-6 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono text-slate-500">01. PERFIL PROFISSIONAL</p>
              <p className="text-xs font-semibold text-white mt-0.5">
                {profile ? profile.desiredRole : 'Por preencher'}
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                profile ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {profile ? 'Concluído' : 'Pendente'}
            </span>
          </div>

          <div className="px-6 py-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-mono text-slate-500">02. CURRÍCULO ANEXADO</p>
              <p className="text-xs font-semibold text-white mt-0.5 truncate">
                {cvFileName || 'Nenhum ficheiro'}
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                cvFileUrl ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {cvFileUrl ? 'Carregado' : 'Por anexar'}
            </span>
          </div>

          <div className="px-6 py-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono text-slate-500">03. INTERMEDIAÇÃO IA KEILA</p>
              <p className="text-xs font-semibold text-white mt-0.5 tabular-nums">
                {notifications.length} sugestão(ões) · {dispatches.length} CV(s) enviado(s)
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                profile?.keilaDispatchEnabled ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {profile ? (profile.keilaDispatchEnabled ? 'Ativa' : 'Pausada') : 'Inativa'}
            </span>
          </div>
        </div>
      </div>

      {/* Automatic IA Keila Job Alert Banner when there are unread compatible suggestions */}
      <AnimatePresence initial={false}>
        {unreadNotificationsCount > 0 && tab !== 'notifications' && (
          <motion.div
            key="keila-unread-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="relative bg-[#10151F] border border-sky-500/35 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden shadow-[0_12px_30px_-16px_rgba(56,189,248,0.32)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/90 to-transparent"
            />
            <div className="flex items-start gap-3">
              <Bell className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  A IA Keila encontrou{' '}
                  <span className="font-mono text-sky-400 tabular-nums">
                    {unreadNotificationsCount}
                  </span>{' '}
                  nova(s) sugestão(ões) de vaga compatível(eis) com o seu perfil.
                </p>
                <p className="text-xs text-slate-400">
                  Consulte as recomendações e sinalize interesse para priorizar o envio oficial do
                  seu currículo.
                </p>
              </div>
            </div>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setTab('notifications')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center transition-colors"
            >
              Ver sugestões IA Keila
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Tabs (Profile, Automatic IA Keila Suggestions, Official CV Dispatches) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`relative inline-flex items-center gap-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'profile' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-4 h-4 text-sky-400" />
            O Meu Perfil Profissional &amp; CV
            {tab === 'profile' && (
              <motion.span
                layoutId="candidateTabUnderline"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-x-0 -bottom-px h-0.5 bg-blue-500"
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`relative inline-flex items-center gap-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'notifications' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bell className="w-4 h-4 text-sky-400" />
            <span>Sugestões IA Keila</span>
            {unreadNotificationsCount > 0 ? (
              <span className="font-mono text-xs font-semibold text-sky-400 tabular-nums">
                ({unreadNotificationsCount} nova{unreadNotificationsCount > 1 ? 's' : ''})
              </span>
            ) : (
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({notifications.length})
              </span>
            )}
            {tab === 'notifications' && (
              <motion.span
                layoutId="candidateTabUnderline"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-x-0 -bottom-px h-0.5 bg-blue-500"
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('dispatches')}
            className={`relative inline-flex items-center gap-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'dispatches' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Send className="w-4 h-4 text-sky-400" />
            Envios Oficiais IA Keila ({dispatches.length})
            {tab === 'dispatches' && (
              <motion.span
                layoutId="candidateTabUnderline"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-x-0 -bottom-px h-0.5 bg-blue-500"
              />
            )}
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3 pb-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            Acesso exclusivo ao dossier
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Armazenamento privado
          </span>
        </div>
      </div>

      {error && (
        <div className="p-4 text-sm text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded-xl">
          {error}
        </div>
      )}

      {tab === 'profile' ? (
        <form
          onSubmit={handleSaveProfile}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* Left 8 Columns: Single-Elevation Unified Hairline Dossier Form */}
          <div className="lg:col-span-8 bg-[#10151F] border border-white/[0.08] rounded-xl divide-y divide-white/[0.07]">
            {/* Section 1: Core Identification */}
            <div className="p-6 space-y-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-500">
                  Secção 01
                </p>
                <h2 className="font-display text-base font-bold text-white mt-0.5">
                  Identificação Profissional e Localização
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Cargo ou função pretendida *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={desiredRole}
                    onChange={(e) => setDesiredRole(e.target.value)}
                    placeholder="Ex: Técnico de Eletricidade Industrial, Designer Gráfico, Gestor de Logística"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Área / Especialidade Principal *
                  </label>
                  <select
                    value={primaryCategoryId}
                    onChange={(e) => setPrimaryCategoryId(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id} className="bg-[#0C1018]">
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Anos de Experiência *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    required
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Mercado pretendido *
                  </label>
                  <select
                    value={workRegionPreference}
                    onChange={(e) =>
                      setWorkRegionPreference(e.target.value as 'angola' | 'diaspora' | 'both')
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {REGION_PREF_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#0C1018]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Disponibilidade *
                  </label>
                  <select
                    value={availability}
                    onChange={(e) =>
                      setAvailability(
                        e.target.value as 'imediata' | '15_dias' | '30_dias' | 'remoto',
                      )
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#0C1018]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Província (Angola) ou País (Diáspora) *
                  </label>
                  <select
                    value={province}
                    onChange={(e) => {
                      const next = e.target.value;
                      setProvince(next);
                      setMunicipality(PROVINCES_MUNICIPALITIES[next]?.[0] ?? next);
                    }}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    <optgroup label="Angola">
                      {ANGOLA_PROVINCES.map((p) => (
                        <option key={p} value={p} className="bg-[#0C1018]">
                          {PROVINCE_LABELS[p] ?? p}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Diáspora">
                      {DIASPORA_REGIONS.map((p) => (
                        <option key={p} value={p} className="bg-[#0C1018]">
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
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {municipalities.map((m) => (
                      <option key={m} value={m} className="bg-[#0C1018]">
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Structured Curriculum */}
            <div className="p-6 space-y-5">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-500">
                  Secção 02
                </p>
                <h2 className="font-display text-base font-bold text-white mt-0.5">
                  Currículo Estruturado para Triagem IA Keila
                </h2>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Resumo profissional * (mín. 25 caracteres)
                </label>
                <textarea
                  required
                  minLength={25}
                  maxLength={1600}
                  rows={3}
                  value={professionalSummary}
                  onChange={(e) => setProfessionalSummary(e.target.value)}
                  placeholder="Descreva o seu objetivo profissional, principais conquistas e o valor que leva às empresas empregadoras..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Experiência de Trabalho *
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={2500}
                  rows={4}
                  value={workExperience}
                  onChange={(e) => setWorkExperience(e.target.value)}
                  placeholder="Liste empresas anteriores, cargos, períodos e principais responsabilidades..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Formação Académica &amp; Certificações *
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={1200}
                  rows={3}
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  placeholder="Curso, instituição, ano de conclusão e certificações técnicas relevantes..."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Competências Técnicas * (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={800}
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="Ex: AutoCAD, Manutenção Preventiva, Excel Avançado"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Idiomas *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    value={languages}
                    onChange={(e) => setLanguages(e.target.value)}
                    placeholder="Ex: Português (Nativo), Inglês (Intermédio)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Columns: CV Upload + Authorization + Save */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 bg-[#10151F] border border-white/[0.08] rounded-xl divide-y divide-white/[0.07]">
            <div className="p-6 space-y-4">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-slate-500">
                  Secção 03
                </p>
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2 mt-0.5">
                  <FileText className="w-4 h-4 text-sky-400" />
                  Ficheiro do Currículo (CV)
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed mt-1">
                  Carregue o seu CV em <strong className="text-slate-200">PDF</strong> (ou imagem
                  JPG/PNG/WebP até 5 MB) para acompanhar o envio oficial às empresas.
                </p>
              </div>

              {cvFileUrl ? (
                <div className="p-3.5 bg-[#0C1018] border border-emerald-500/30 rounded-lg space-y-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {cvFileName || 'CV_Profissional.pdf'}
                      </p>
                      <p className="text-[11px] text-emerald-400/90">
                        Armazenado com segurança
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadOwnCv()}
                    disabled={downloadingCv}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-[#10151F] hover:bg-white/[0.06] border border-white/[0.1] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    {downloadingCv ? 'A transferir...' : 'Descarregar CV'}
                  </button>
                </div>
              ) : (
                <div className="p-4 bg-[#0C1018] border border-dashed border-white/[0.15] rounded-lg text-center space-y-1">
                  <p className="text-xs font-medium text-slate-300">Nenhum ficheiro anexado</p>
                  <p className="text-[11px] text-slate-500">PDF, JPG, PNG ou WebP · máx. 5 MB</p>
                </div>
              )}

              <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-100 bg-[#0C1018] hover:bg-white/[0.06] border border-white/[0.12] rounded-lg cursor-pointer transition-colors">
                <Upload className="w-4 h-4 text-sky-400" />
                {uploadingCv
                  ? 'A carregar ficheiro...'
                  : cvFileUrl
                    ? 'Substituir ficheiro de CV'
                    : 'Carregar CV (PDF ou Imagem)'}
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handleCvUpload}
                  disabled={uploadingCv}
                  className="hidden"
                />
              </label>
            </div>

            <div className="p-6 space-y-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keilaDispatchEnabled}
                  onChange={(e) => setKeilaDispatchEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-white/[0.2] bg-[#0C1018] text-blue-500 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-400 leading-relaxed">
                  <strong className="text-white block mb-0.5">
                    Autorização de Envio Oficial
                  </strong>
                  Autorizo a plataforma Vagas de emprego e a IA Keila a analisar o meu perfil e enviar o meu CV às
                  empresas com vagas compatíveis em Angola e na Diáspora.
                </span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {saving
                  ? 'A guardar perfil...'
                  : profile
                    ? 'Atualizar Perfil Profissional & CV'
                    : 'Guardar Perfil e Ativar IA Keila'}
              </button>
            </div>
          </div>
        </form>
      ) : tab === 'notifications' ? (
        /* TAB 2: AUTOMATIC IA KEILA JOB SUGGESTIONS FOR CANDIDATE */
        <div className="space-y-5">
          {/* Controls & Modality/Salary Filter Bar */}
          <div className="bg-[#10151F] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-400">
                  Notificações Automáticas · IA Keila
                </p>
                <h2 className="font-display text-base font-bold text-white">
                  Sugestões de Vagas Compatíveis com o Seu Perfil
                </h2>
                <p className="text-xs text-slate-400">
                  Sempre que novas vagas são publicadas na plataforma Vagas de emprego ou quando
                  atualiza o seu perfil, a IA Keila envia recomendações personalizadas aqui.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCheckSuggestionsNow()}
                  disabled={checkingSuggestions || !profile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${checkingSuggestions ? 'animate-spin' : ''}`}
                  />
                  {checkingSuggestions
                    ? 'IA Keila a analisar vagas...'
                    : 'Verificar Novas Vagas com IA Keila'}
                </button>
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllNotificationsRead()}
                    disabled={markingAllRead}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-[#0C1018] hover:bg-white/[0.06] border border-white/[0.12] rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-sky-400" />
                    Marcar todas como lidas
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
              <div
                role="group"
                aria-label="Filtrar sugestões por modalidade"
                className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg"
              >
                {WORK_MODE_OPTIONS.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setNotifWorkMode(mode.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                      notifWorkMode === mode.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {mode.id === 'all' ? 'Todas' : mode.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filtrar sugestões por faixa salarial"
                value={notifSalaryBand}
                onChange={(e) => setNotifSalaryBand(e.target.value as SalaryBandId)}
                className="px-3 py-2 text-xs bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-100 focus:outline-none focus:border-blue-500"
              >
                {SALARY_BAND_OPTIONS.map((band) => (
                  <option key={band.id} value={band.id} className="bg-[#0C1018]">
                    {formatSalaryBandLabel(band)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredNotifications.length === 0 ? (
            <motion.div
              key="empty-notifications"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-3"
            >
              <Sparkles className="w-6 h-6 text-sky-400 mx-auto" />
              <h3 className="font-display text-lg font-bold text-white">
                {notifications.length > 0
                  ? 'Nenhuma sugestão corresponde a este filtro de modalidade ou faixa salarial'
                  : 'Ainda sem sugestões automáticas de vagas'}
              </h3>
              <p className="text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
                {!profile
                  ? 'Complete e guarde o seu Perfil Profissional no separador anterior para que a IA Keila comece a enviar sugestões automáticas de vagas compatíveis.'
                  : notifications.length > 0
                    ? 'Altere os filtros de modalidade (Remoto, Híbrido, Presencial) ou faixa salarial acima para ver todas as recomendações da IA Keila.'
                    : 'Clique em "Verificar Novas Vagas com IA Keila" acima ou aguarde novas vagas compatíveis das empresas parceiras — será notificado automaticamente.'}
              </p>
              {!profile && (
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                >
                  Preencher o Meu Perfil Profissional
                </button>
              )}
            </motion.div>
          ) : (
            <div className="space-y-4">
              <AnimatePresence mode="popLayout">
                {filteredNotifications.map((item, index) => {
                  const isUnreadActive = !item.isRead && item.candidateStatus !== 'dismissed';
                  const isHighMatch =
                    item.matchScore >= 80 && item.candidateStatus !== 'dismissed';
                  const cardTone =
                    item.candidateStatus === 'cv_sent'
                      ? 'dispatched'
                      : item.candidateStatus === 'dismissed'
                        ? 'neutral'
                        : isHighMatch
                          ? 'highMatch'
                          : 'keila';

                  return (
                    <KeilaSpotlightCard
                      key={item.id}
                      index={index}
                      tone={cardTone}
                      highlighted={isUnreadActive || isHighMatch}
                    >
                      <div className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono">
                            <span className="text-sky-400 font-semibold">
                              {item.notificationCode}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-400">
                              {new Date(item.createdAt).toLocaleDateString('pt-PT', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-200 font-sans font-medium">
                              {WORK_MODE_LABELS[item.workMode] ?? item.workMode}
                            </span>
                            {isUnreadActive && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-sky-400 font-sans font-semibold">
                                  Nova recomendação
                                </span>
                              </>
                            )}
                            {isHighMatch && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-sans font-semibold">
                                  <Sparkles className="w-3 h-3" />
                                  Alta compatibilidade
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="font-display text-base font-bold text-white group-hover/keila:text-sky-100 transition-colors">
                            {item.companyName} — {item.roleOrServiceNeed}
                          </h3>

                          <p className="text-xs text-slate-400">
                            {item.sector} · {item.locationLabel} ·{' '}
                            <span className="font-mono text-emerald-400 tabular-nums">
                              {formatSalaryLabel(
                                item.salaryMinKz,
                                item.salaryMaxKz,
                                item.estimatedCompensation,
                              )}
                            </span>
                          </p>
                        </div>

                        <div className="sm:text-right shrink-0 space-y-1.5">
                          <KeilaMatchMeter score={item.matchScore} align="right" />
                          <p
                            className={`text-xs font-semibold ${notificationStatusTone(
                              item.candidateStatus,
                            )}`}
                          >
                            {CANDIDATE_NOTIFICATION_STATUS_LABELS[item.candidateStatus] ??
                              item.candidateStatus}
                          </p>
                        </div>
                      </div>

                      <div className="px-6 py-4 border-t border-white/[0.07] bg-[#0C1018]/65 space-y-2 text-xs">
                        <p className="font-semibold text-sky-300 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>{item.keilaTitle}</span>
                        </p>
                        <p className="text-slate-300 leading-relaxed">{item.keilaMessage}</p>
                        <p className="text-slate-400">
                          <span className="font-mono uppercase tracking-[0.08em] text-[11px] text-slate-500">
                            Pontos compatíveis:{' '}
                          </span>
                          {item.matchHighlights}
                        </p>
                      </div>

                      <div className="px-6 py-3.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                        {item.candidateStatus === 'cv_sent' ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 w-full text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                              <CheckCircle2 className="w-4 h-4" />
                              CV encaminhado oficialmente pela IA Keila
                            </span>
                            <button
                              type="button"
                              onClick={() => setTab('dispatches')}
                              className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer transition-transform group-hover/keila:translate-x-0.5"
                            >
                              Ver carta institucional →
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              {item.candidateStatus !== 'interested' && (
                                <motion.button
                                  type="button"
                                  whileHover={{ scale: 1.02 }}
                                  whileTap={{ scale: 0.98 }}
                                  disabled={updatingNotifId === item.id}
                                  onClick={() =>
                                    void handleUpdateNotification(item.id, {
                                      candidateStatus: 'interested',
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <ThumbsUp className="w-3.5 h-3.5" />
                                  Tenho interesse · Priorizar CV
                                </motion.button>
                              )}
                              {!item.isRead && (
                                <motion.button
                                  type="button"
                                  whileHover={{ scale: 1.02 }}
                                  whileTap={{ scale: 0.98 }}
                                  disabled={updatingNotifId === item.id}
                                  onClick={() =>
                                    void handleUpdateNotification(item.id, { isRead: true })
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#0C1018] border border-white/[0.1] hover:border-white/[0.2] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5 text-sky-400" />
                                  Marcar como lida
                                </motion.button>
                              )}
                            </div>

                            {item.candidateStatus !== 'dismissed' && (
                              <button
                                type="button"
                                disabled={updatingNotifId === item.id}
                                onClick={() =>
                                  void handleUpdateNotification(item.id, {
                                    candidateStatus: 'dismissed',
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <X className="w-3.5 h-3.5" />
                                Dispensar
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </KeilaSpotlightCard>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      ) : (
        /* TAB 3: READ-ONLY OFFICIAL CV DISPATCHES BY IA KEILA */
        <div className="space-y-4">
          {dispatches.length === 0 ? (
            <motion.div
              key="empty-dispatches"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
              className="bg-[#10151F] border border-white/[0.08] rounded-xl p-10 text-center space-y-3"
            >
              <Sparkles className="w-6 h-6 text-sky-400 mx-auto" />
              <h2 className="font-display text-lg font-bold text-white">
                Nenhum CV enviado ainda pela IA Keila
              </h2>
              <p className="text-sm text-slate-400 max-w-xl mx-auto leading-relaxed">
                {profile
                  ? 'O seu Perfil Profissional já está registado. Assim que a plataforma Vagas de emprego e a IA Keila identificarem empresas com vagas compatíveis com as suas competências, o seu CV será encaminhado oficialmente e listado aqui.'
                  : 'Complete primeiro o seu Perfil Profissional e carregue o seu CV no separador anterior para ativar o envio oficial às empresas empregadoras.'}
              </p>
              {!profile && (
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg cursor-pointer"
                >
                  Preencher o Meu Perfil Profissional
                </button>
              )}
            </motion.div>
          ) : (
            <div className="space-y-4">
              {dispatches.map((item, index) => {
                const isHighMatch = item.matchScore >= 80;
                return (
                  <KeilaSpotlightCard
                    key={item.id}
                    index={index}
                    tone={isHighMatch ? 'highMatch' : 'dispatched'}
                    highlighted={isHighMatch}
                    enableLayout={false}
                  >
                    <div className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="text-sky-400 font-semibold">{item.dispatchCode}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400">
                            {new Date(item.dispatchedAt).toLocaleDateString('pt-PT', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          {item.workMode && (
                            <>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-200 font-sans font-medium">
                                {WORK_MODE_LABELS[item.workMode] ?? item.workMode}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-white group-hover/keila:text-sky-100 transition-colors">
                          {item.companyName} — {item.roleOrServiceNeed}
                        </h3>
                        <p className="text-xs text-slate-400">
                          {item.sector} · {item.locationLabel} · Canal: {item.dispatchedChannel}
                          {item.estimatedCompensation && (
                            <>
                              {' · '}
                              <span className="font-mono text-emerald-400 tabular-nums">
                                {formatSalaryLabel(
                                  item.salaryMinKz,
                                  item.salaryMaxKz,
                                  item.estimatedCompensation,
                                )}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="sm:text-right shrink-0 space-y-1.5">
                        <KeilaMatchMeter score={item.matchScore} align="right" />
                        <p className={`text-xs font-semibold ${statusTextTone(item.status)}`}>
                          {CV_DISPATCH_STATUS_LABELS[item.status] ?? item.status}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.07] border-t border-white/[0.07] bg-[#0C1018]/65 text-xs">
                      <div className="p-5 space-y-1.5">
                        <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-sky-400 flex items-center gap-1.5">
                          <Sparkles className="w-3 h-3" />
                          Análise da IA Keila
                        </p>
                        <p className="text-slate-300 leading-relaxed">{item.keilaMatchReason}</p>
                      </div>
                      <div className="p-5 space-y-1.5">
                        <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-slate-400">
                          Carta Institucional Enviada pela plataforma Vagas de emprego
                        </p>
                        <p className="text-slate-300 leading-relaxed">{item.keilaCoverLetter}</p>
                      </div>
                    </div>
                  </KeilaSpotlightCard>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
