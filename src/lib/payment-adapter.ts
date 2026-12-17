import crypto from 'crypto';
import {
  CURRENCIES,
  convertKzToCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from './currencies.ts';

export type { CurrencyCode, PaymentProviderId };

export interface PaymentChargeRequest {
  provider: PaymentProviderId;
  currency?: CurrencyCode;
  grossAmountKz: number;
  commissionRateBps: number;
  description: string;
  payerEmail: string;
  phoneNumber?: string;
}

export interface PaymentChargeResult {
  transactionRef: string;
  provider: PaymentProviderId;
  currency: CurrencyCode;
  originalAmount: number;
  exchangeRateToKz: number;
  grossAmountKz: number;
  commissionAmountKz: number;
  netAmountKz: number;
  status: 'captured' | 'authorized' | 'pending';
  providerPayload: string;
}

export interface PaymentGatewayAdapter {
  readonly id: PaymentProviderId;
  readonly label: string;
  charge(input: PaymentChargeRequest): Promise<PaymentChargeResult>;
  releaseEscrow(
    transactionRef: string,
    netAmountKz: number,
  ): Promise<{ status: 'released'; releasedAt: string }>;
  refund(
    transactionRef: string,
    grossAmountKz: number,
  ): Promise<{ status: 'refunded'; refundedAt: string }>;
}

export function calculateCommissionSplit(grossAmountKz: number, commissionRateBps: number) {
  const safeGross = Math.max(0, Math.round(grossAmountKz));
  const clampedBps = Math.max(0, Math.min(10000, Math.round(commissionRateBps)));
  const commissionAmountKz = Math.round((safeGross * clampedBps) / 10000);
  const netAmountKz = safeGross - commissionAmountKz;
  return {
    grossAmountKz: safeGross,
    commissionAmountKz,
    netAmountKz,
    commissionRateBps: clampedBps,
  };
}

function generateTransactionRef(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  const stamp = Date.now().toString().slice(-6);
  return `${prefix}-${stamp}-${rand}`;
}

function buildChargeBase(
  adapterId: PaymentProviderId,
  prefix: string,
  input: PaymentChargeRequest,
  channelMetadata: Record<string, unknown>,
): PaymentChargeResult {
  const requestedCurrency: CurrencyCode = input.currency ?? 'AOA';
  const currency: CurrencyCode = isProviderSupportedForCurrency(adapterId, requestedCurrency)
    ? requestedCurrency
    : adapterId === 'sepa_mbway_eur'
      ? 'EUR'
      : adapterId === 'pix_brl'
        ? 'BRL'
        : adapterId === 'wire_usd'
          ? 'USD'
          : 'AOA';

  const split = calculateCommissionSplit(input.grossAmountKz, input.commissionRateBps);
  const ref = generateTransactionRef(prefix);
  const cfg = CURRENCIES[currency];
  const originalAmount = convertKzToCurrency(split.grossAmountKz, currency);

  return {
    transactionRef: ref,
    provider: adapterId,
    currency,
    originalAmount,
    exchangeRateToKz: cfg.rateToKz,
    grossAmountKz: split.grossAmountKz,
    commissionAmountKz: split.commissionAmountKz,
    netAmountKz: split.netAmountKz,
    status: 'captured',
    providerPayload: JSON.stringify({
      ...channelMetadata,
      currency,
      originalAmount,
      exchangeRateToKz: cfg.rateToKz,
      reference: ref,
      description: input.description,
      processedAt: new Date().toISOString(),
    }),
  };
}

class GenericPaymentAdapter implements PaymentGatewayAdapter {
  constructor(
    readonly id: PaymentProviderId,
    readonly label: string,
    private readonly prefix: string,
    private readonly channelBuilder: (input: PaymentChargeRequest) => Record<string, unknown>,
  ) {}

  async charge(input: PaymentChargeRequest): Promise<PaymentChargeResult> {
    return buildChargeBase(this.id, this.prefix, input, this.channelBuilder(input));
  }

  async releaseEscrow(_transactionRef: string, _netAmountKz: number) {
    return { status: 'released' as const, releasedAt: new Date().toISOString() };
  }

  async refund(_transactionRef: string, _grossAmountKz: number) {
    return { status: 'refunded' as const, refundedAt: new Date().toISOString() };
  }
}

const ADAPTERS: Record<PaymentProviderId, PaymentGatewayAdapter> = {
  multicaixa_express: new GenericPaymentAdapter(
    'multicaixa_express',
    'Multicaixa Express (AOA)',
    'MCX',
    (input) => ({
      channel: 'MCX_EXPRESS_INSTANT',
      entity: '00942',
      phoneHint: input.phoneNumber ? `***${input.phoneNumber.slice(-3)}` : 'app-verified',
    }),
  ),
  bank_reference: new GenericPaymentAdapter(
    'bank_reference',
    'Referência Bancária EMIS (AOA)',
    'REF',
    () => ({
      channel: 'EMIS_BANK_REFERENCE',
      entity: '00418',
      paymentReference: `${Math.floor(100000000 + Math.random() * 900000000)}`,
    }),
  ),
  card_gateway: new GenericPaymentAdapter(
    'card_gateway',
    'Cartão Internacional Visa / Mastercard',
    'CRD',
    () => ({
      channel: 'CARD_3DS_V2_MULTICURRENCY',
      authorizationCode: crypto.randomBytes(3).toString('hex').toUpperCase(),
    }),
  ),
  sepa_mbway_eur: new GenericPaymentAdapter(
    'sepa_mbway_eur',
    'MB WAY / Transferência SEPA (EUR)',
    'EUR',
    (input) => ({
      channel: 'SEPA_MBWAY_INSTANT_EUR',
      corridor: 'EU_PT_DIASPORA',
      payerHint: input.phoneNumber ? `***${input.phoneNumber.slice(-3)}` : 'sepa-verified',
    }),
  ),
  pix_brl: new GenericPaymentAdapter(
    'pix_brl',
    'PIX Instantâneo Brasil (BRL)',
    'PIX',
    (input) => ({
      channel: 'BACEN_PIX_INSTANT_BRL',
      corridor: 'BR_DIASPORA',
      endToEndId: `E${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      payerHint: input.phoneNumber ? `***${input.phoneNumber.slice(-3)}` : 'pix-key',
    }),
  ),
  wire_usd: new GenericPaymentAdapter(
    'wire_usd',
    'Transferência Bancária ACH / Wire (USD)',
    'USD',
    () => ({
      channel: 'US_ACH_SWIFT_WIRE_USD',
      corridor: 'US_INTL_DIASPORA',
      clearingCode: `USW${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    }),
  ),
  wise_paypal_intl: new GenericPaymentAdapter(
    'wise_paypal_intl',
    'Wise / PayPal Diáspora',
    'INT',
    () => ({
      channel: 'DIASPORA_WALLET_REMITTANCE',
      corridor: 'GLOBAL_DIASPORA',
      settlementRail: 'INSTANT_MULTI_CURRENCY',
    }),
  ),
};

export function getPaymentAdapter(provider: PaymentProviderId | string): PaymentGatewayAdapter {
  if (Object.prototype.hasOwnProperty.call(ADAPTERS, provider)) {
    return ADAPTERS[provider as PaymentProviderId];
  }
  return ADAPTERS.multicaixa_express;
}
