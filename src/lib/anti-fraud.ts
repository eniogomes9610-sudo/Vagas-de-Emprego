import crypto from 'crypto';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '@/src/db';
import { contracts, professionals, securityFraudEvents, users } from '@/src/db/schema';

export type FraudChannel = 'chat' | 'proposal' | 'request' | 'profile' | 'contract';
export type FraudEventType =
  | 'contact_bypass_attempt'
  | 'off_platform_payment_attempt'
  | 'invalid_pin_release'
  | 'auto_block_threshold';

export interface BypassScanResult {
  blocked: boolean;
  eventType?: 'contact_bypass_attempt' | 'off_platform_payment_attempt';
  severity?: 'medium' | 'high';
  patternLabel?: string;
  redactedExcerpt?: string;
  userMessage?: string;
}

const OFF_PLATFORM_PAYMENT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Solicitação de pagamento fora da plataforma',
    regex:
      /\b(pag(?:a|ar|amento|ue|ues|amos)\s+(?:por\s+fora|direto|directo|em\s+m[aã]o|na\s+m[aã]o|cash)|por\s+fora\s+da\s+plataforma|fora\s+da\s+plataforma|fora\s+do\s+aplicativo|fora\s+da\s+app|evitar\s+(?:a\s+)?comiss[aã]o|sem\s+comiss[aã]o|sem\s+taxa|n[aã]o\s+pagar\s+comiss[aã]o|fechar\s+por\s+fora|negociar\s+por\s+fora|transfer[êe]ncia\s+direta|transfer[êe]ncia\s+directa|express\s+direto|multicaixa\s+direto)\b/i,
  },
  {
    label: 'Partilha de dados bancários / IBAN / PIX / MB WAY',
    regex:
      /\b(iban|nib|ao06[\s.-]?\d{4}|pt50[\s.-]?\d{4}|chave\s+pix|\bpix\b|mb\s?way|conta\s+banc[aá]ria|n[úu]mero\s+da\s+conta|manda\s+no\s+bai|manda\s+no\s+bfa|manda\s+no\s+bic|manda\s+no\s+atl[âa]ntico)\b/i,
  },
];

const EXTERNAL_CONTACT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Endereço de e-mail externo',
    regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i,
  },
  {
    label: 'Número telefónico (Angola / Internacional)',
    regex:
      /(?:(?:\+|00)\d{1,3}[\s.-]?(?:\d[\s.-]?){8,12}|\b9\d{2}[\s.-]?\d{2,3}[\s.-]?\d{2,4}\b|\b\d{3}[\s.-]\d{3}[\s.-]\d{3}\b)/,
  },
  {
    label: 'Canal de mensagem externa / rede social / link',
    regex:
      /\b(whats\s*app|whatsapp|\bwpp\b|\bzap\b|wa\.me|t\.me|telegram|instagram|\binsta\b|facebook|fb\.com|messenger|tiktok|viber|signal|liga[\s-]?me|meu\s+n[úu]mero|teu\s+n[úu]mero|meu\s+contacto|teu\s+contacto|manda\s+o\s+n[úu]mero|passa\s+o\s+n[úu]mero|chama\s+no\s+privado|fala\s+no\s+privado)\b/i,
  },
  {
    label: 'URL ou identificador social externo',
    regex: /(?:https?:\/\/|www\.)\S+|(?<![a-zA-Z0-9._%+-])@[a-zA-Z0-9_]{3,}\b/i,
  },
];

function redactSensitiveText(input: string): string {
  const trimmed = input.trim().slice(0, 220);
  return trimmed
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, '[EMAIL BLOQUEADO]')
    .replace(/(?:\+|00)?\d[\d\s.-]{7,}\d/g, '[NÚMERO BLOQUEADO]')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[LINK BLOQUEADO]');
}

export function scanForOffPlatformBypass(text: string): BypassScanResult {
  const content = (text || '').trim();
  if (!content) return { blocked: false };

  for (const rule of OFF_PLATFORM_PAYMENT_PATTERNS) {
    if (rule.regex.test(content)) {
      return {
        blocked: true,
        eventType: 'off_platform_payment_attempt',
        severity: 'high',
        patternLabel: rule.label,
        redactedExcerpt: redactSensitiveText(content),
        userMessage:
          'Bloqueio Anti-Fraude Vagas de emprego: não é permitido propor pagamentos diretos, transferências externas ou negociações fora da plataforma. Todo pagamento deve passar pela Custódia Vagas de emprego para garantir o serviço e a retenção correta das taxas. Esta tentativa foi registada na auditoria de segurança.',
      };
    }
  }

  for (const rule of EXTERNAL_CONTACT_PATTERNS) {
    if (rule.regex.test(content)) {
      return {
        blocked: true,
        eventType: 'contact_bypass_attempt',
        severity: 'medium',
        patternLabel: rule.label,
        redactedExcerpt: redactSensitiveText(content),
        userMessage:
          'Proteção Anti-Burla Vagas de emprego: a partilha de telefones, WhatsApp, e-mails, redes sociais ou links externos é bloqueada antes da ativação da Custódia (Escrow). Utilize o chat oficial e formaliza o contrato na plataforma — a plataforma Vagas de emprego é o vínculo obrigatório de segurança.',
      };
    }
  }

  return { blocked: false };
}

export function generateCompletionPin(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function computeContractReceiptHash(params: {
  contractCode: string;
  agreedPriceKz: number;
  commissionRateBps: number;
  platformCommissionKz: number;
  professionalNetKz: number;
  transactionRef: string;
}): string {
  const payload = [
    params.contractCode,
    String(params.agreedPriceKz),
    String(params.commissionRateBps),
    String(params.platformCommissionKz),
    String(params.professionalNetKz),
    params.transactionRef,
  ].join('|');

  const digest = crypto.createHash('sha256').update(payload).digest('hex');
  return `OFC-${digest.slice(0, 16).toUpperCase()}`;
}

export async function hasFundedContractBetween(
  userAId: number,
  userBId: number,
): Promise<boolean> {
  if (userAId === userBId) return false;

  const fundedStatuses = ['funded_in_escrow', 'in_progress', 'delivered', 'completed'];

  const [proA] = await db
    .select({ id: professionals.id })
    .from(professionals)
    .where(eq(professionals.userId, userAId))
    .limit(1);

  const [proB] = await db
    .select({ id: professionals.id })
    .from(professionals)
    .where(eq(professionals.userId, userBId))
    .limit(1);

  const conditions = [];
  if (proB) {
    conditions.push(
      and(eq(contracts.clientId, userAId), eq(contracts.professionalId, proB.id)),
    );
  }
  if (proA) {
    conditions.push(
      and(eq(contracts.clientId, userBId), eq(contracts.professionalId, proA.id)),
    );
  }

  if (conditions.length === 0) return false;

  const [match] = await db
    .select({ id: contracts.id })
    .from(contracts)
    .where(
      and(
        inArray(contracts.status, fundedStatuses),
        conditions.length === 1 ? conditions[0] : or(...conditions),
      ),
    )
    .limit(1);

  return Boolean(match);
}

export async function recordFraudEvent(params: {
  userId: number;
  relatedUserId?: number | null;
  contractId?: number | null;
  channel: FraudChannel;
  eventType: FraudEventType;
  severity: 'medium' | 'high' | 'critical';
  detectedPattern: string;
  excerptRedacted: string;
}): Promise<{ eventCode: string; strikes: number; autoBlocked: boolean }> {
  const eventCode = `SEC-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  await db.insert(securityFraudEvents).values({
    eventCode,
    userId: params.userId,
    relatedUserId: params.relatedUserId ?? null,
    contractId: params.contractId ?? null,
    channel: params.channel,
    eventType: params.eventType,
    severity: params.severity,
    detectedPattern: params.detectedPattern,
    excerptRedacted: params.excerptRedacted,
    status: 'open',
  });

  const [updatedUser] = await db
    .update(users)
    .set({
      fraudStrikes: sql`${users.fraudStrikes} + 1`,
    })
    .where(eq(users.id, params.userId))
    .returning({
      id: users.id,
      role: users.role,
      isBlocked: users.isBlocked,
      fraudStrikes: users.fraudStrikes,
    });

  const strikes = updatedUser?.fraudStrikes ?? 1;
  let autoBlocked = false;

  if (
    updatedUser &&
    updatedUser.role !== 'admin' &&
    strikes >= 3 &&
    !updatedUser.isBlocked
  ) {
    await db
      .update(users)
      .set({
        isBlocked: true,
        blockReason:
          'Bloqueio automático anti-fraude: atingiu 3 infrações de tentativa de desvio de contacto/pagamento fora da plataforma ou violação de custódia.',
      })
      .where(eq(users.id, params.userId));

    const autoBlockCode = `SEC-BLK-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    await db.insert(securityFraudEvents).values({
      eventCode: autoBlockCode,
      userId: params.userId,
      relatedUserId: params.relatedUserId ?? null,
      contractId: params.contractId ?? null,
      channel: params.channel,
      eventType: 'auto_block_threshold',
      severity: 'critical',
      detectedPattern: 'Limite automático de 3 infrações anti-burla atingido',
      excerptRedacted: `Conta suspensa automaticamente após ${strikes} ocorrências de segurança.`,
      status: 'open',
    });

    autoBlocked = true;
  }

  return { eventCode, strikes, autoBlocked };
}
