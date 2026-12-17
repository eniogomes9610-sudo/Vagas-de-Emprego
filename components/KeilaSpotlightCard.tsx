'use client';

import React, { useCallback } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';

export type KeilaCardTone = 'keila' | 'highMatch' | 'dispatched' | 'neutral';

interface KeilaSpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
  tone?: KeilaCardTone;
  highlighted?: boolean;
  enableLayout?: boolean;
}

const TONE_STYLES: Record<
  KeilaCardTone,
  {
    border: string;
    topLine: string;
    spotlightRgba: string;
    ambientGlow: string;
    sheenColor: string;
  }
> = {
  keila: {
    border: 'border-sky-500/25 hover:border-sky-400/50',
    topLine: 'from-transparent via-sky-400/80 to-transparent',
    spotlightRgba: 'rgba(56, 189, 248, 0.12)',
    ambientGlow: 'from-sky-500/[0.09] via-blue-500/[0.03] to-transparent',
    sheenColor: 'via-sky-300/[0.11]',
  },
  highMatch: {
    border: 'border-emerald-400/35 hover:border-emerald-400/60',
    topLine: 'from-transparent via-emerald-400/90 to-transparent',
    spotlightRgba: 'rgba(52, 211, 153, 0.13)',
    ambientGlow: 'from-emerald-500/[0.1] via-sky-500/[0.04] to-transparent',
    sheenColor: 'via-emerald-300/[0.13]',
  },
  dispatched: {
    border: 'border-emerald-500/25 hover:border-emerald-400/45',
    topLine: 'from-transparent via-emerald-400/75 to-transparent',
    spotlightRgba: 'rgba(16, 185, 129, 0.11)',
    ambientGlow: 'from-emerald-500/[0.07] via-transparent to-transparent',
    sheenColor: 'via-emerald-300/[0.09]',
  },
  neutral: {
    border: 'border-white/[0.08] hover:border-white/[0.18]',
    topLine: 'from-transparent via-sky-400/45 to-transparent',
    spotlightRgba: 'rgba(56, 189, 248, 0.08)',
    ambientGlow: 'from-white/[0.03] via-transparent to-transparent',
    sheenColor: 'via-white/[0.06]',
  },
};

export function KeilaSpotlightCard({
  children,
  className = '',
  index = 0,
  tone = 'keila',
  highlighted = false,
  enableLayout = true,
}: KeilaSpotlightCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const mouseX = useMotionValue(-200);
  const mouseY = useMotionValue(-200);

  const palette = TONE_STYLES[tone];
  const spotlightBg = useMotionTemplate`radial-gradient(360px circle at ${mouseX}px ${mouseY}px, ${palette.spotlightRgba}, transparent 72%)`;

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (prefersReducedMotion) return;
      const rect = e.currentTarget.getBoundingClientRect();
      mouseX.set(e.clientX - rect.left);
      mouseY.set(e.clientY - rect.top);
    },
    [mouseX, mouseY, prefersReducedMotion],
  );

  return (
    <motion.article
      layout={enableLayout && !prefersReducedMotion ? 'position' : undefined}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.99 }}
      animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.985 }}
      whileHover={prefersReducedMotion ? undefined : { y: -3 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index * 0.045, 0.27),
        ease: [0.16, 1, 0.3, 1],
        layout: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
      }}
      onMouseMove={handleMouseMove}
      className={`group/keila relative bg-[#10151F] border rounded-xl overflow-hidden transition-colors duration-200 ${palette.border} ${
        highlighted ? 'shadow-[0_14px_34px_-18px_rgba(56,189,248,0.28)]' : ''
      } ${className}`}
    >
      {/* Top 1px luminous hairline edge */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r ${palette.topLine} ${
          highlighted ? 'opacity-100' : 'opacity-45 group-hover/keila:opacity-100'
        } transition-opacity duration-300`}
      />

      {/* Restrained top ambient wash for highlighted recommendations */}
      {highlighted && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b ${palette.ambientGlow}`}
        />
      )}

      {/* Zero-rerender cursor-tracking radial spotlight */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 group-hover/keila:opacity-100 transition-opacity duration-300"
          style={{ background: spotlightBg }}
        />
      )}

      {/* One-shot diagonal reveal sheen for highlighted / high-match cards */}
      {highlighted && !prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ x: '-120%' }}
          animate={{ x: '220%' }}
          transition={{
            duration: 0.95,
            delay: Math.min(index * 0.08, 0.4) + 0.12,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={`pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent ${palette.sheenColor} to-transparent`}
        />
      )}

      <div className="relative z-10 h-full flex flex-col justify-between">{children}</div>
    </motion.article>
  );
}

interface KeilaMatchMeterProps {
  score: number;
  align?: 'left' | 'right';
}

export function KeilaMatchMeter({ score, align = 'right' }: KeilaMatchMeterProps) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const isHighMatch = clamped >= 80;

  return (
    <div
      className={`space-y-1.5 ${align === 'right' ? 'sm:text-right sm:ml-auto' : 'text-left'}`}
    >
      <p
        className={`font-mono text-sm font-semibold tabular-nums ${
          isHighMatch ? 'text-emerald-400' : 'text-sky-400'
        }`}
      >
        Compatibilidade IA: {clamped}%
      </p>
      <div
        aria-hidden="true"
        className={`h-1.5 w-36 rounded-full bg-white/[0.07] overflow-hidden ${
          align === 'right' ? 'sm:ml-auto' : ''
        }`}
      >
        <motion.div
          initial={prefersReducedMotion ? { scaleX: clamped / 100 } : { scaleX: 0 }}
          animate={{ scaleX: clamped / 100 }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '0% 50%' }}
          className={`h-full w-full rounded-full ${
            isHighMatch
              ? 'bg-gradient-to-r from-sky-400 to-emerald-400'
              : 'bg-gradient-to-r from-blue-500 to-sky-400'
          }`}
        />
      </div>
    </div>
  );
}
