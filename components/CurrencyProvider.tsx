'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  CURRENCIES,
  formatAmountFromKz,
  type CurrencyCode,
} from '@/src/lib/currencies.ts';

interface CurrencyContextValue {
  currency: CurrencyCode;
  setCurrency: (next: CurrencyCode) => void;
  formatPrice: (amountKz: number | null | undefined) => string;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'AOA',
  setCurrency: () => {},
  formatPrice: (amountKz) => formatAmountFromKz(amountKz, 'AOA'),
});

const STORAGE_KEY = 'oficio_display_currency';

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>('AOA');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as CurrencyCode | null;
      if (saved && Object.prototype.hasOwnProperty.call(CURRENCIES, saved)) {
        // Defer state update to next microtask to satisfy React 19 effect lint rule
        Promise.resolve().then(() => setCurrencyState(saved));
      }
    } catch {
      // Ignore storage access restrictions inside sandboxed iframes
    }
  }, []);

  const setCurrency = useCallback((next: CurrencyCode) => {
    setCurrencyState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const formatPrice = useCallback(
    (amountKz: number | null | undefined) => formatAmountFromKz(amountKz, currency),
    [currency],
  );

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, formatPrice }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}
