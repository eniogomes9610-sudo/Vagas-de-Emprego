'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Award, CheckCircle2, Clock, MessageSquareText, Star } from 'lucide-react';
import type { ReviewItem } from '@/src/types/marketplace.ts';

interface ProfessionalFeedbackSectionProps {
  reviews: ReviewItem[];
  ratingAvg?: number;
  ratingCount?: number;
  layoutScope?: string;
  compact?: boolean;
}

type ScoreFilter = 'all' | 5 | 4 | 3 | 2 | 1;
type SortOption = 'recent' | 'highest' | 'lowest';

const SCORE_LEVELS: Array<5 | 4 | 3 | 2 | 1> = [5, 4, 3, 2, 1];

function getInitials(name?: string): string {
  const safe = (name || 'CL').trim();
  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function formatReviewDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function ProfessionalFeedbackSection({
  reviews,
  ratingAvg,
  ratingCount,
  layoutScope = 'pro-feedback',
  compact = false,
}: ProfessionalFeedbackSectionProps) {
  const [scoreFilter, setScoreFilter] = useState<ScoreFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');

  const stats = useMemo(() => {
    const total = reviews.length;
    const counts: Record<5 | 4 | 3 | 2 | 1, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sumOverall = 0;
    let sumPunctuality = 0;
    let sumQuality = 0;
    let positiveCount = 0;

    for (const rev of reviews) {
      const clamped = Math.max(1, Math.min(5, Math.round(rev.rating))) as 1 | 2 | 3 | 4 | 5;
      counts[clamped] += 1;
      sumOverall += rev.rating;
      sumPunctuality += rev.punctualityRating ?? rev.rating;
      sumQuality += rev.qualityRating ?? rev.rating;
      if (rev.rating >= 4) positiveCount += 1;
    }

    const avgOverall = total > 0 ? sumOverall / total : (ratingAvg ?? 0);
    const avgPunctuality = total > 0 ? sumPunctuality / total : 0;
    const avgQuality = total > 0 ? sumQuality / total : 0;
    const positiveRate = total > 0 ? Math.round((positiveCount / total) * 100) : 0;

    return {
      total,
      displayCount: Math.max(total, ratingCount ?? 0),
      counts,
      avgOverall,
      avgPunctuality,
      avgQuality,
      positiveRate,
    };
  }, [reviews, ratingAvg, ratingCount]);

  const filteredReviews = useMemo(() => {
    const base =
      scoreFilter === 'all'
        ? reviews
        : reviews.filter((r) => Math.round(r.rating) === scoreFilter);

    return [...base].sort((a, b) => {
      if (sortBy === 'highest') {
        if (b.rating !== a.rating) return b.rating - a.rating;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'lowest') {
        if (a.rating !== b.rating) return a.rating - b.rating;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [reviews, scoreFilter, sortBy]);

  if (reviews.length === 0) {
    return (
      <div className="bg-[#0C1018] border border-white/[0.08] rounded-xl p-8 text-center space-y-2">
        <MessageSquareText className="w-7 h-7 text-slate-500 mx-auto" />
        <p className="text-sm font-semibold text-white">Ainda sem avaliações de clientes</p>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          As avaliações são publicadas exclusivamente por clientes com contratos concluídos e
          validados em garantia na plataforma.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Scorecard + Interactive 5★–1★ Rating Distribution */}
      <div
        className={`bg-[#0C1018] border border-white/[0.08] rounded-xl grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07] ${
          compact ? '' : ''
        }`}
      >
        {/* Left: Overall Score + Sub-Criteria Bars */}
        <div className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-medium text-slate-400">Pontuação média verificada</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-3xl font-bold text-white tabular-nums">
                  {stats.avgOverall.toFixed(1)}
                </span>
                <span className="font-mono text-xs text-slate-500">/ 5.0</span>
              </div>
              <div className="flex items-center gap-1 mt-1.5" aria-label={`Nota ${stats.avgOverall.toFixed(1)} de 5`}>
                {([1, 2, 3, 4, 5] as const).map((starIdx) => (
                  <Star
                    key={starIdx}
                    className={`w-3.5 h-3.5 ${
                      starIdx <= Math.round(stats.avgOverall)
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="text-right space-y-0.5">
              <p className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                {stats.positiveRate}% positivo
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {stats.displayCount} {stats.displayCount === 1 ? 'avaliação' : 'avaliações'}
              </p>
            </div>
          </div>

          {/* Sub-criteria Breakdown: Punctuality & Quality */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                  Pontualidade
                </span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {stats.avgPunctuality.toFixed(1)} / 5.0
                </span>
              </div>
              <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, stats.avgPunctuality / 5) }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left' }}
                  className="h-full bg-sky-400 rounded-full"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <Award className="w-3.5 h-3.5 text-emerald-400" />
                  Qualidade técnica
                </span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {stats.avgQuality.toFixed(1)} / 5.0
                </span>
              </div>
              <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, stats.avgQuality / 5) }}
                  transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                  style={{ transformOrigin: 'left' }}
                  className="h-full bg-emerald-400 rounded-full"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Clickable 5★ to 1★ Histogram */}
        <div className="lg:col-span-7 p-5 flex flex-col justify-between space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-400">
              Distribuição por pontuação (clique para filtrar)
            </p>
            {scoreFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setScoreFilter('all')}
                className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                Limpar filtro
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {SCORE_LEVELS.map((star) => {
              const count = stats.counts[star];
              const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
              const isSelected = scoreFilter === star;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setScoreFilter((prev) => (prev === star ? 'all' : star))}
                  className={`w-full flex items-center gap-3 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600/20 text-white'
                      : 'text-slate-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 font-mono font-semibold w-10 shrink-0 tabular-nums">
                    {star}
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  </span>
                  <div className="flex-1 h-2 bg-white/[0.06] rounded-full overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: stats.total > 0 ? count / stats.total : 0 }}
                      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: 'left' }}
                      className={`h-full rounded-full ${
                        isSelected ? 'bg-sky-400' : 'bg-amber-400/85'
                      }`}
                    />
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 w-16 text-right shrink-0 tabular-nums">
                    {count} ({pct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filter Bar (Score Tabs + Sort Dropdown) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtrar avaliações por pontuação"
          className="inline-flex items-center gap-1 p-1 bg-[#0C1018] border border-white/[0.08] rounded-lg max-w-full overflow-x-auto"
        >
          {(
            [
              { id: 'all' as ScoreFilter, label: `Todas (${stats.total})` },
              ...SCORE_LEVELS.map((star) => ({
                id: star as ScoreFilter,
                label: `${star}★ (${stats.counts[star]})`,
              })),
            ]
          ).map((item) => {
            const isActive = scoreFilter === item.id;
            return (
              <motion.button
                key={String(item.id)}
                type="button"
                role="tab"
                aria-selected={isActive}
                whileTap={{ scale: 0.96 }}
                onClick={() => setScoreFilter(item.id)}
                className={`relative px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={`${layoutScope}-score-filter`}
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                    className="absolute inset-0 bg-blue-600 rounded-md"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </motion.button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor={`${layoutScope}-sort`} className="text-xs text-slate-400 whitespace-nowrap">
            Ordenar:
          </label>
          <select
            id={`${layoutScope}-sort`}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="px-3 py-1.5 text-xs bg-[#0C1018] border border-white/[0.1] rounded-lg text-slate-200 focus:outline-none focus:border-sky-500 cursor-pointer"
          >
            <option value="recent">Mais recentes</option>
            <option value="highest">Maior pontuação</option>
            <option value="lowest">Menor pontuação</option>
          </select>
        </div>
      </div>

      {/* Filtered Reviews List */}
      <AnimatePresence mode="wait">
        {filteredReviews.length === 0 ? (
          <motion.div
            key={`empty-score-${scoreFilter}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="p-6 text-center bg-[#0C1018] border border-white/[0.08] rounded-xl space-y-2.5"
          >
            <p className="text-sm font-medium text-slate-200">
              Nenhuma avaliação registada com {scoreFilter} {scoreFilter === 1 ? 'estrela' : 'estrelas'}.
            </p>
            <button
              type="button"
              onClick={() => setScoreFilter('all')}
              className="px-3.5 py-1.5 text-xs font-semibold text-sky-300 border border-sky-500/35 hover:bg-sky-950/50 rounded-lg cursor-pointer"
            >
              Ver todas as avaliações ({stats.total})
            </button>
          </motion.div>
        ) : (
          <motion.div
            key={`reviews-${scoreFilter}-${sortBy}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="divide-y divide-white/[0.07] border border-white/[0.08] rounded-xl overflow-hidden bg-[#0C1018]"
          >
            {filteredReviews.map((rev, idx) => (
              <motion.article
                key={rev.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.15) }}
                className="p-4 sm:p-5 space-y-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#10151F] border border-white/[0.08] flex items-center justify-center font-mono text-[11px] font-semibold text-slate-200 shrink-0">
                      {getInitials(rev.reviewerName)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-white truncate">
                          {rev.reviewerName || 'Cliente verificado'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Contrato validado
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                        {rev.createdAt && <span>{formatReviewDate(rev.createdAt)}</span>}
                        {rev.serviceTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-300 truncate">{rev.serviceTitle}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-0.5">
                      {([1, 2, 3, 4, 5] as const).map((starIdx) => (
                        <Star
                          key={starIdx}
                          className={`w-3.5 h-3.5 ${
                            starIdx <= Math.round(rev.rating)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-xs font-semibold text-white tabular-nums ml-1">
                      {rev.rating.toFixed(1)}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{rev.comment}</p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-400 pt-1 tabular-nums">
                  <span>
                    Pontualidade:{' '}
                    <strong className="text-slate-200">
                      {(rev.punctualityRating ?? rev.rating).toFixed(1)}/5
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    Qualidade:{' '}
                    <strong className="text-slate-200">
                      {(rev.qualityRating ?? rev.rating).toFixed(1)}/5
                    </strong>
                  </span>
                  {rev.contractCode && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-500">{rev.contractCode}</span>
                    </>
                  )}
                </div>
              </motion.article>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
