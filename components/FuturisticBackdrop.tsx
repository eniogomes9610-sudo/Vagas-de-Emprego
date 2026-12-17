'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export function FuturisticBackdrop() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#090C12]"
    >
      {/* Ultra-subtle architectural drafting grid */}
      <div className="absolute inset-0 bg-futuristic-grid opacity-70 [mask-image:radial-gradient(ellipse_75%_60%_at_50%_0%,black_20%,transparent_80%)]" />

      {/* Measured top cobalt light wash (restrained, calm executive depth) */}
      <motion.div
        initial={{ opacity: 0.22 }}
        animate={
          prefersReducedMotion
            ? { opacity: 0.22 }
            : {
                opacity: [0.2, 0.26, 0.2],
              }
        }
        transition={{
          duration: 16,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -top-48 left-1/2 -translate-x-1/2 w-[64rem] h-[28rem] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(37,99,235,0.22)_0%,rgba(56,189,248,0.06)_45%,transparent_72%)] blur-3xl will-change-transform"
      />

      {/* Fine top hairline horizon */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
    </div>
  );
}
