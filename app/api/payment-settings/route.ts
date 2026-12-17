import { NextResponse } from 'next/server';
import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db';
import {
  platformSettings,
  userPaymentMethods,
  userPaymentPreferences,
} from '@/src/db/schema';
import { requireActivePlatformMember, type AuthenticatedContext } from '@/src/lib/auth-server';
import {
  getDefaultProviderForCurrency,
  isProviderSupportedForCurrency,
  type CurrencyCode,
  type PaymentProviderId,
} from '@/src/lib/currencies';
import type {
  PaymentSettingsPayload,
  UserPaymentMethodItem,
  UserPaymentPreferencesItem,
} from '@/src/types/marketplace';

const CURRENCY_VALUES = ['AOA', 'USD', 'EUR', 'BRL'] as const;
const PROVIDER_VALUES = [
  'multicaixa_express',
  'bank_reference',
  'card_gateway',
  'sepa_mbway_eur',
  'pix_brl',
  'wire_usd',
  'wise_paypal_intl',
] as const;
const USAGE_SCOPE_VALUES = ['payment', 'payout', 'both'] as const;

const preferencesSchema = z.object({
  preferredCurrency: z.enum(CURRENCY_VALUES),
  defaultProvider: z.enum(PROVIDER_VALUES),
  payoutCurrency: z.enum(CURRENCY_VALUES),
  acceptedCurrencies: z
    .array(z.enum(CURRENCY_VALUES))
    .min(1, 'Selecione pelo menos uma moeda aceite.')
    .max(4),
  autoConvertDisplay: z.boolean(),
  taxRateBps: z.number().int().min(0).max(2500),
  urgencyFeeBps: z.number().int().min(0).max(3000),
});

const createMethodSchema = z.object({
  currency: z.enum(CURRENCY_VALUES),
  provider: z.enum(PROVIDER_VALUES),
  usageScope: z.enum(USAGE_SCOPE_VALUES).default('both'),
  label: z.string().trim().min(2, 'Dê um nome curto ao método.').max(80),
  accountHolder: z.string().trim().min(2, 'Informe o nome do titular.').max(120),
  accountReference: z.string().trim().min(3, 'Informe a referência da conta ou carteira.').max(120),
  bankOrNetwork: z.string().trim().max(80).optional().nullable(),
  isDefault: z.boolean().optional().default(false),
});

const patchMethodSchema = z.object({
  id: z.number().int().positive(),
  setDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  usageScope: z.enum(USAGE_SCOPE_VALUES).optional(),
  label: z.string().trim().min(2).max(80).optional(),
  bankOrNetwork: z.string().trim().max(80).optional().nullable(),
});

function hasRawCardPanOrCvv(reference: string, provider: PaymentProviderId): string | null {
  const compactDigits = reference.replace(/[\s-]/g, '');
  if (/\b(?:cvv|cvc|cid)\s*[:=]?\s*\d{3,4}\b/i.test(reference)) {
    return 'Por segurança, nunca guarde códigos CVV/CVC.';
  }
  if (provider === 'card_gateway') {
    const digitRun = compactDigits.match(/\d{13,19}/);
    if (digitRun) {
      return 'Por segurança PCI, não guarde o número completo do cartão. Guarde apenas a bandeira e os últimos 4 dígitos (ex: Visa •••• 4242).';
    }
  }
  return null;
}

function maskAccountReference(reference: string, provider: string): string {
  const trimmed = reference.trim();
  if (!trimmed) return '••••';

  if (trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    if (local.length <= 2) return `${local[0] ?? '*'}•••@${domain}`;
    return `${local.slice(0, 2)}•••@${domain}`;
  }

  if (provider === 'card_gateway') {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 4) {
      const last4 = digits.slice(-4);
      const prefix = trimmed.replace(/\d/g, '').replace(/[•*]/g, '').trim();
      return `${prefix ? `${prefix} ` : ''}•••• ${last4}`;
    }
    return trimmed;
  }

  if (trimmed.length <= 6) {
    return `${trimmed.slice(0, 2)}••${trimmed.slice(-2)}`;
  }

  return `${trimmed.slice(0, 4)} •••• ${trimmed.slice(-4)}`;
}

function parseAcceptedCurrencies(raw: string | null | undefined): CurrencyCode[] {
  if (!raw) return ['AOA', 'USD', 'EUR', 'BRL'];
  const valid = raw
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter((item): item is CurrencyCode =>
      (CURRENCY_VALUES as readonly string[]).includes(item),
    );
  const unique = Array.from(new Set(valid));
  return unique.length > 0 ? unique : ['AOA'];
}

function parseSettingInt(settingsMap: Map<string, string>, key: string, fallback: number): number {
  const raw = settingsMap.get(key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function serializeMethod(row: typeof userPaymentMethods.$inferSelect): UserPaymentMethodItem {
  const currency = (CURRENCY_VALUES as readonly string[]).includes(row.currency)
    ? (row.currency as CurrencyCode)
    : 'AOA';
  const provider = (PROVIDER_VALUES as readonly string[]).includes(row.provider)
    ? (row.provider as PaymentProviderId)
    : getDefaultProviderForCurrency(currency);
  const usageScope = (USAGE_SCOPE_VALUES as readonly string[]).includes(row.usageScope)
    ? (row.usageScope as 'payment' | 'payout' | 'both')
    : 'both';

  return {
    id: row.id,
    currency,
    provider,
    usageScope,
    label: row.label,
    accountHolder: row.accountHolder,
    accountReference: row.accountReference,
    accountReferenceMasked: maskAccountReference(row.accountReference, provider),
    bankOrNetwork: row.bankOrNetwork ?? null,
    isDefault: row.isDefault,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function buildPaymentSettingsPayload(
  ctx: AuthenticatedContext,
): Promise<PaymentSettingsPayload> {
  const [prefRows, methodRows, settingRows] = await Promise.all([
    db
      .select()
      .from(userPaymentPreferences)
      .where(eq(userPaymentPreferences.userId, ctx.user.id))
      .limit(1),
    db
      .select()
      .from(userPaymentMethods)
      .where(eq(userPaymentMethods.userId, ctx.user.id))
      .orderBy(
        desc(userPaymentMethods.isDefault),
        desc(userPaymentMethods.isActive),
        desc(userPaymentMethods.createdAt),
      ),
    db.select().from(platformSettings),
  ]);

  const settingsMap = new Map<string, string>(
    settingRows.map((row) => [row.key, row.value]),
  );

  const defaultCommissionBps = parseSettingInt(settingsMap, 'default_commission_bps', 1000);
  const proCommissionBps = parseSettingInt(settingsMap, 'pro_commission_bps', 600);
  const enterpriseCommissionBps = parseSettingInt(settingsMap, 'enterprise_commission_bps', 400);
  const profileBoostPriceKz = parseSettingInt(settingsMap, 'profile_boost_price_kz', 12000);
  const defaultLeadFeeKz = parseSettingInt(settingsMap, 'default_lead_fee_kz', 1500);

  const rawTier = ctx.professional?.planTier ?? null;
  const planTier: 'free' | 'pro' | 'enterprise' | null =
    rawTier === 'free' || rawTier === 'pro' || rawTier === 'enterprise' ? rawTier : null;

  let effectiveCommissionBps = defaultCommissionBps;
  if (ctx.professional) {
    if (ctx.professional.commissionRateBps > 0) {
      effectiveCommissionBps = ctx.professional.commissionRateBps;
    } else if (planTier === 'enterprise') {
      effectiveCommissionBps = enterpriseCommissionBps;
    } else if (planTier === 'pro') {
      effectiveCommissionBps = proCommissionBps;
    }
  }

  const prefRow = prefRows[0];
  const preferredCurrency: CurrencyCode =
    prefRow && (CURRENCY_VALUES as readonly string[]).includes(prefRow.preferredCurrency)
      ? (prefRow.preferredCurrency as CurrencyCode)
      : 'AOA';
  const defaultProviderCandidate: PaymentProviderId =
    prefRow && (PROVIDER_VALUES as readonly string[]).includes(prefRow.defaultProvider)
      ? (prefRow.defaultProvider as PaymentProviderId)
      : getDefaultProviderForCurrency(preferredCurrency);
  const defaultProvider = isProviderSupportedForCurrency(
    defaultProviderCandidate,
    preferredCurrency,
  )
    ? defaultProviderCandidate
    : getDefaultProviderForCurrency(preferredCurrency);

  const payoutCurrency: CurrencyCode =
    prefRow && (CURRENCY_VALUES as readonly string[]).includes(prefRow.payoutCurrency)
      ? (prefRow.payoutCurrency as CurrencyCode)
      : preferredCurrency;

  const preferences: UserPaymentPreferencesItem = {
    preferredCurrency,
    defaultProvider,
    payoutCurrency,
    acceptedCurrencies: parseAcceptedCurrencies(prefRow?.acceptedCurrencies),
    autoConvertDisplay: prefRow ? prefRow.autoConvertDisplay : true,
    taxRateBps: prefRow ? Math.max(0, Math.min(2500, prefRow.taxRateBps)) : 0,
    urgencyFeeBps: prefRow ? Math.max(0, Math.min(3000, prefRow.urgencyFeeBps)) : 0,
    updatedAt: prefRow ? prefRow.updatedAt.toISOString() : null,
  };

  return {
    preferences,
    methods: methodRows.map(serializeMethod),
    platformRates: {
      defaultCommissionBps,
      proCommissionBps,
      enterpriseCommissionBps,
      profileBoostPriceKz,
      defaultLeadFeeKz,
      effectiveCommissionBps,
      planTier,
    },
  };
}

export async function GET(req: Request) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const payload = await buildPaymentSettingsPayload(ctx);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error loading payment settings:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar as definições de taxas e pagamentos.' },
      { status: 500 },
    );
  }
}

export async function PUT(req: Request) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = preferencesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Dados de preferências inválidos.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    if (!isProviderSupportedForCurrency(data.defaultProvider, data.preferredCurrency)) {
      return NextResponse.json(
        {
          error: `O método de pagamento selecionado não suporta a moeda ${data.preferredCurrency}.`,
        },
        { status: 400 },
      );
    }

    const uniqueAccepted = Array.from(
      new Set<CurrencyCode>([...data.acceptedCurrencies, data.preferredCurrency]),
    );

    await db
      .insert(userPaymentPreferences)
      .values({
        userId: ctx.user.id,
        preferredCurrency: data.preferredCurrency,
        defaultProvider: data.defaultProvider,
        payoutCurrency: data.payoutCurrency,
        acceptedCurrencies: uniqueAccepted.join(','),
        autoConvertDisplay: data.autoConvertDisplay,
        taxRateBps: data.taxRateBps,
        urgencyFeeBps: data.urgencyFeeBps,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userPaymentPreferences.userId,
        set: {
          preferredCurrency: data.preferredCurrency,
          defaultProvider: data.defaultProvider,
          payoutCurrency: data.payoutCurrency,
          acceptedCurrencies: uniqueAccepted.join(','),
          autoConvertDisplay: data.autoConvertDisplay,
          taxRateBps: data.taxRateBps,
          urgencyFeeBps: data.urgencyFeeBps,
          updatedAt: new Date(),
        },
      });

    const payload = await buildPaymentSettingsPayload(ctx);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error saving payment preferences:', error);
    return NextResponse.json(
      { error: 'Não foi possível guardar as preferências de pagamento.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = createMethodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Dados do método de pagamento inválidos.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    if (!isProviderSupportedForCurrency(data.provider, data.currency)) {
      return NextResponse.json(
        { error: `O canal selecionado não opera na moeda ${data.currency}.` },
        { status: 400 },
      );
    }

    const cardSecurityError = hasRawCardPanOrCvv(data.accountReference, data.provider);
    if (cardSecurityError) {
      return NextResponse.json({ error: cardSecurityError }, { status: 400 });
    }

    const existingForUser = await db
      .select({ id: userPaymentMethods.id, currency: userPaymentMethods.currency })
      .from(userPaymentMethods)
      .where(eq(userPaymentMethods.userId, ctx.user.id));

    if (existingForUser.length >= 20) {
      return NextResponse.json(
        { error: 'Atingiu o limite de 20 métodos de pagamento guardados. Remova um método antigo antes de adicionar outro.' },
        { status: 400 },
      );
    }

    const hasSameCurrency = existingForUser.some((item) => item.currency === data.currency);
    const shouldBeDefault = data.isDefault || !hasSameCurrency;

    if (shouldBeDefault) {
      await db
        .update(userPaymentMethods)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(userPaymentMethods.userId, ctx.user.id),
            eq(userPaymentMethods.currency, data.currency),
          ),
        );
    }

    await db.insert(userPaymentMethods).values({
      userId: ctx.user.id,
      currency: data.currency,
      provider: data.provider,
      usageScope: data.usageScope,
      label: data.label,
      accountHolder: data.accountHolder,
      accountReference: data.accountReference,
      bankOrNetwork: data.bankOrNetwork || null,
      isDefault: shouldBeDefault,
      isActive: true,
      updatedAt: new Date(),
    });

    const payload = await buildPaymentSettingsPayload(ctx);
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error('Error creating payment method:', error);
    return NextResponse.json(
      { error: 'Não foi possível adicionar o método de pagamento.' },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchMethodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Pedido de atualização inválido.' },
        { status: 400 },
      );
    }

    const { id, setDefault, isActive, usageScope, label, bankOrNetwork } = parsed.data;

    const existing = await db
      .select()
      .from(userPaymentMethods)
      .where(and(eq(userPaymentMethods.id, id), eq(userPaymentMethods.userId, ctx.user.id)))
      .limit(1);

    const target = existing[0];
    if (!target) {
      return NextResponse.json({ error: 'Método de pagamento não encontrado.' }, { status: 404 });
    }

    if (setDefault) {
      await db
        .update(userPaymentMethods)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(userPaymentMethods.userId, ctx.user.id),
            eq(userPaymentMethods.currency, target.currency),
            ne(userPaymentMethods.id, target.id),
          ),
        );
    }

    const nextIsActive = setDefault ? true : isActive ?? target.isActive;
    const nextIsDefault = setDefault ? true : nextIsActive ? target.isDefault : false;

    await db
      .update(userPaymentMethods)
      .set({
        isDefault: nextIsDefault,
        isActive: nextIsActive,
        usageScope: usageScope ?? target.usageScope,
        label: label ?? target.label,
        bankOrNetwork: bankOrNetwork === undefined ? target.bankOrNetwork : bankOrNetwork || null,
        updatedAt: new Date(),
      })
      .where(and(eq(userPaymentMethods.id, id), eq(userPaymentMethods.userId, ctx.user.id)));

    const payload = await buildPaymentSettingsPayload(ctx);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error updating payment method:', error);
    return NextResponse.json(
      { error: 'Não foi possível atualizar o método de pagamento.' },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const url = new URL(req.url);
    let rawId = url.searchParams.get('id');
    if (!rawId) {
      const body = await req.json().catch(() => null);
      if (body && body.id !== undefined) {
        rawId = String(body.id);
      }
    }
    const id = Number.parseInt(rawId ?? '', 10);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: 'Identificador de método inválido.' }, { status: 400 });
    }

    const deletedRows = await db
      .delete(userPaymentMethods)
      .where(and(eq(userPaymentMethods.id, id), eq(userPaymentMethods.userId, ctx.user.id)))
      .returning();

    const deleted = deletedRows[0];
    if (!deleted) {
      return NextResponse.json({ error: 'Método de pagamento não encontrado.' }, { status: 404 });
    }

    if (deleted.isDefault) {
      const replacement = await db
        .select()
        .from(userPaymentMethods)
        .where(
          and(
            eq(userPaymentMethods.userId, ctx.user.id),
            eq(userPaymentMethods.currency, deleted.currency),
            eq(userPaymentMethods.isActive, true),
          ),
        )
        .orderBy(desc(userPaymentMethods.createdAt))
        .limit(1);

      if (replacement[0]) {
        await db
          .update(userPaymentMethods)
          .set({ isDefault: true, updatedAt: new Date() })
          .where(
            and(
              eq(userPaymentMethods.id, replacement[0].id),
              eq(userPaymentMethods.userId, ctx.user.id),
            ),
          );
      }
    }

    const payload = await buildPaymentSettingsPayload(ctx);
    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error deleting payment method:', error);
    return NextResponse.json(
      { error: 'Não foi possível remover o método de pagamento.' },
      { status: 500 },
    );
  }
}
