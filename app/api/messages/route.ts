import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { messages, professionals, users } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import {
  hasFundedContractBetween,
  recordFraudEvent,
  scanForOffPlatformBypass,
} from '@/src/lib/anti-fraud.ts';

const sendMessageSchema = z.object({
  recipientUserId: z.number().int().positive(),
  requestId: z.number().int().positive().nullable().optional(),
  contractId: z.number().int().positive().nullable().optional(),
  body: z.string().min(1).max(2000),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const peerParam = searchParams.get('peerUserId');
    const peerUserId = peerParam ? Number(peerParam) : null;

    const allMyMessages = await db
      .select()
      .from(messages)
      .where(
        or(
          eq(messages.senderUserId, ctx.user.id),
          eq(messages.recipientUserId, ctx.user.id),
        ),
      )
      .orderBy(asc(messages.createdAt));

    const peerIds = Array.from(
      new Set(
        allMyMessages.map((m) =>
          m.senderUserId === ctx.user.id ? m.recipientUserId : m.senderUserId,
        ),
      ),
    );

    if (peerUserId && Number.isInteger(peerUserId) && peerUserId > 0 && !peerIds.includes(peerUserId)) {
      peerIds.push(peerUserId);
    }

    const peerUsers = peerIds.length
      ? await db
          .select({
            id: users.id,
            fullName: users.fullName,
            role: users.role,
            province: users.province,
            businessName: professionals.businessName,
          })
          .from(users)
          .leftJoin(professionals, eq(professionals.userId, users.id))
          .where(inArray(users.id, peerIds))
      : [];

    if (peerUserId && Number.isInteger(peerUserId)) {
      await db
        .update(messages)
        .set({ isRead: true })
        .where(
          and(
            eq(messages.senderUserId, peerUserId),
            eq(messages.recipientUserId, ctx.user.id),
            eq(messages.isRead, false),
          ),
        );
    }

    const threads = await Promise.all(
      peerUsers.map(async (peer) => {
        const threadMsgs = allMyMessages.filter(
          (m) =>
            (m.senderUserId === ctx.user.id && m.recipientUserId === peer.id) ||
            (m.senderUserId === peer.id && m.recipientUserId === ctx.user.id),
        );
        const lastMessage = threadMsgs[threadMsgs.length - 1] ?? null;
        const unreadCount = threadMsgs.filter(
          (m) => m.senderUserId === peer.id && m.recipientUserId === ctx.user.id && !m.isRead,
        ).length;
        const hasFundedContract = await hasFundedContractBetween(ctx.user.id, peer.id);

        return {
          peer,
          hasFundedContract,
          lastMessage,
          unreadCount,
          messages: threadMsgs,
        };
      }),
    );

    threads.sort((a, b) => {
      const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return bTime - aTime;
    });

    return NextResponse.json({
      currentUserId: ctx.user.id,
      threads,
    });
  } catch (error) {
    console.error('GET /api/messages failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar mensagens.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Escreva uma mensagem válida.' }, { status: 400 });
    }
    if (parsed.data.recipientUserId === ctx.user.id) {
      return NextResponse.json({ error: 'Não pode enviar mensagens a si próprio.' }, { status: 400 });
    }

    const recipientRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, parsed.data.recipientUserId))
      .limit(1);

    if (!recipientRows[0]) {
      return NextResponse.json({ error: 'Destinatário não encontrado.' }, { status: 404 });
    }

    if (ctx.user.role !== 'admin') {
      const scan = scanForOffPlatformBypass(parsed.data.body);
      if (scan.blocked) {
        const hasFunded = await hasFundedContractBetween(
          ctx.user.id,
          parsed.data.recipientUserId,
        );
        if (!hasFunded || scan.eventType === 'off_platform_payment_attempt') {
          const audit = await recordFraudEvent({
            userId: ctx.user.id,
            relatedUserId: parsed.data.recipientUserId,
            contractId: parsed.data.contractId ?? null,
            channel: 'chat',
            eventType: scan.eventType ?? 'contact_bypass_attempt',
            severity: scan.severity ?? 'medium',
            detectedPattern: scan.patternLabel ?? 'Tentativa de desvio externo',
            excerptRedacted: scan.redactedExcerpt ?? '[CONTEÚDO BLOQUEADO]',
          });

          return NextResponse.json(
            {
              error: audit.autoBlocked
                ? 'Conta suspensa automaticamente após 3 tentativas de desvio de contacto ou pagamento fora da plataforma. Contacte o suporte Vagas de emprego.'
                : `${scan.userMessage} (Alerta ${audit.eventCode} · Infração ${audit.strikes}/3)`,
              fraudBlocked: true,
              strikes: audit.strikes,
              autoBlocked: audit.autoBlocked,
            },
            { status: 403 },
          );
        }
      }
    }

    const inserted = await db
      .insert(messages)
      .values({
        requestId: parsed.data.requestId ?? null,
        contractId: parsed.data.contractId ?? null,
        senderUserId: ctx.user.id,
        recipientUserId: parsed.data.recipientUserId,
        body: parsed.data.body.trim(),
        isRead: false,
      })
      .returning();

    return NextResponse.json({ message: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/messages failed:', error);
    return NextResponse.json({ error: 'Erro ao enviar mensagem.' }, { status: 500 });
  }
}
