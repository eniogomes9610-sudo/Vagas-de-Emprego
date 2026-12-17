export type CurrencyCode = 'AOA' | 'USD' | 'EUR' | 'BRL';

export type PaymentProviderId =
  | 'multicaixa_express'
  | 'bank_reference'
  | 'card_gateway'
  | 'sepa_mbway_eur'
  | 'pix_brl'
  | 'wire_usd'
  | 'wise_paypal_intl';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  shortLabel: string;
  locale: string;
  decimals: number;
  /** Indicative reference rate: 1 unit of this currency = X Kz */
  rateToKz: number;
  regionHint: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  AOA: {
    code: 'AOA',
    symbol: 'Kz',
    name: 'Kwanza Angolano',
    shortLabel: 'Kz (AOA)',
    locale: 'pt-AO',
    decimals: 0,
    rateToKz: 1,
    regionHint: 'Angola',
  },
  USD: {
    code: 'USD',
    symbol: '$',
    name: 'Dólar Americano',
    shortLabel: 'USD ($)',
    locale: 'en-US',
    decimals: 2,
    rateToKz: 920,
    regionHint: 'EUA & Internacional',
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    name: 'Euro',
    shortLabel: 'EUR (€)',
    locale: 'pt-PT',
    decimals: 2,
    rateToKz: 1000,
    regionHint: 'Portugal & Europa',
  },
  BRL: {
    code: 'BRL',
    symbol: 'R$',
    name: 'Real Brasileiro',
    shortLabel: 'BRL (R$)',
    locale: 'pt-BR',
    decimals: 2,
    rateToKz: 165,
    regionHint: 'Brasil',
  },
};

export const CURRENCY_LIST: CurrencyConfig[] = [
  CURRENCIES.AOA,
  CURRENCIES.USD,
  CURRENCIES.EUR,
  CURRENCIES.BRL,
];

export interface PaymentProviderOption {
  id: PaymentProviderId;
  label: string;
  subtitle: string;
  currencies: CurrencyCode[];
  requiresPhone?: boolean;
  requiresPayerHint?: string;
  processingFeeBps: number;
  settlementEta: string;
  referencePlaceholder: string;
}

export const PAYMENT_PROVIDERS: PaymentProviderOption[] = [
  {
    id: 'multicaixa_express',
    label: 'Multicaixa Express',
    subtitle: 'Pagamento instantâneo em Angola (AOA)',
    currencies: ['AOA'],
    requiresPhone: true,
    requiresPayerHint: 'Número de telemóvel associado ao MCX Express',
    processingFeeBps: 0,
    settlementEta: 'Imediato (em segundos)',
    referencePlaceholder: '+244 923 000 000',
  },
  {
    id: 'bank_reference',
    label: 'Referência Bancária EMIS / IBAN AO',
    subtitle: 'ATM, Internet Banking ou IBAN em Angola (AOA)',
    currencies: ['AOA'],
    processingFeeBps: 0,
    settlementEta: 'Mesmo dia útil (até 4h)',
    referencePlaceholder: 'AO06 0040 0000 1234 5678 1019 4',
  },
  {
    id: 'card_gateway',
    label: 'Cartão Internacional Visa / Mastercard',
    subtitle: 'Débito ou crédito em AOA, USD, EUR ou BRL (3D Secure)',
    currencies: ['AOA', 'USD', 'EUR', 'BRL'],
    processingFeeBps: 250,
    settlementEta: 'Imediato (3D Secure)',
    referencePlaceholder: 'Últimos 4 dígitos (ex: Visa •••• 4242)',
  },
  {
    id: 'sepa_mbway_eur',
    label: 'MB WAY / Transferência SEPA',
    subtitle: 'Portugal e Zona Euro em Euros (EUR)',
    currencies: ['EUR'],
    requiresPhone: true,
    requiresPayerHint: 'Telemóvel MB WAY ou IBAN SEPA',
    processingFeeBps: 50,
    settlementEta: 'Imediato (MB WAY) · 1 dia útil (SEPA)',
    referencePlaceholder: 'PT50 0033 0000 1234 5678 9012 3 ou +351 910 000 000',
  },
  {
    id: 'pix_brl',
    label: 'PIX Instantâneo',
    subtitle: 'Liquidação imediata em Reais no Brasil (BRL)',
    currencies: ['BRL'],
    requiresPhone: true,
    requiresPayerHint: 'Chave PIX (e-mail, telefone ou aleatória)',
    processingFeeBps: 50,
    settlementEta: 'Imediato (24/7)',
    referencePlaceholder: 'Chave PIX (e-mail, +55 ou chave aleatória)',
  },
  {
    id: 'wire_usd',
    label: 'Transferência Bancária ACH / Wire',
    subtitle: 'Contas nos EUA e internacionais em Dólares (USD)',
    currencies: ['USD'],
    processingFeeBps: 150,
    settlementEta: '1–2 dias úteis (ACH / SWIFT)',
    referencePlaceholder: 'Routing / SWIFT + final da conta (ex: CHASUS33 •••• 8841)',
  },
  {
    id: 'wise_paypal_intl',
    label: 'Wise / PayPal Diáspora',
    subtitle: 'Remessa internacional rápida em USD, EUR ou BRL',
    currencies: ['USD', 'EUR', 'BRL'],
    processingFeeBps: 120,
    settlementEta: 'Minutos a 4h',
    referencePlaceholder: 'E-mail Wise/PayPal ou @wisetag',
  },
];

export function getProvidersForCurrency(currency: CurrencyCode): PaymentProviderOption[] {
  return PAYMENT_PROVIDERS.filter((p) => p.currencies.includes(currency));
}

export function getDefaultProviderForCurrency(currency: CurrencyCode): PaymentProviderId {
  if (currency === 'AOA') return 'multicaixa_express';
  if (currency === 'EUR') return 'sepa_mbway_eur';
  if (currency === 'BRL') return 'pix_brl';
  return 'card_gateway';
}

export function isProviderSupportedForCurrency(
  provider: PaymentProviderId,
  currency: CurrencyCode,
): boolean {
  const found = PAYMENT_PROVIDERS.find((p) => p.id === provider);
  return Boolean(found && found.currencies.includes(currency));
}

export function convertKzToCurrency(amountKz: number, currency: CurrencyCode): number {
  const safe = Number(amountKz ?? 0);
  const cfg = CURRENCIES[currency] ?? CURRENCIES.AOA;
  if (cfg.code === 'AOA') return Math.round(safe);
  return Number((safe / cfg.rateToKz).toFixed(cfg.decimals));
}

export function convertCurrencyToKz(amount: number, currency: CurrencyCode): number {
  const safe = Number(amount ?? 0);
  const cfg = CURRENCIES[currency] ?? CURRENCIES.AOA;
  return Math.round(safe * cfg.rateToKz);
}

export function formatExactCurrency(
  amount: number | null | undefined,
  currency: CurrencyCode = 'AOA',
): string {
  const safe = Number(amount ?? 0);
  const cfg = CURRENCIES[currency] ?? CURRENCIES.AOA;
  const formatted = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  }).format(safe);

  if (cfg.code === 'AOA') return `${formatted} Kz`;
  if (cfg.code === 'EUR') return `${formatted} €`;
  if (cfg.code === 'BRL') return `R$ ${formatted}`;
  return `$${formatted} USD`;
}

export function formatAmountFromKz(
  amountKz: number | null | undefined,
  currency: CurrencyCode = 'AOA',
): string {
  const converted = convertKzToCurrency(Number(amountKz ?? 0), currency);
  return formatExactCurrency(converted, currency);
}
