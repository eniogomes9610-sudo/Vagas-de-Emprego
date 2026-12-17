import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { commissionNotifications, platformSettings } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { askKeilaCommissionAssistant, formatGeminiError } from '@/src/lib/gemini.ts';
import { PAYMENT_TYPE_LABELS } from '@/src/lib/locations.ts';

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ask'),
    question: z.string().min(3).max(600),
  }),
  z.object({
    action: z.literal('audit_latest'),
  }),
]);

const patchSchema = z.object({
  notificationId: z.number().int().positive().optional(),
  markAll: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const isAdmin = ctx.user.role === 'admin';

    const rows = isAdmin
      ? await db
          .select()
          .from(commissionNotifications)
          .orderBy(desc(commissionNotifications.createdAt))
          .limit(50)
      : await db
          .select()
          .from(commissionNotifications)
          .where(eq(commissionNotifications.recipientUserId, ctx.user.id))
          .orderBy(desc(commissionNotifications.createdAt))
          .limit(50);

    const unreadCount = rows.filter((r) => !r.isRead).length;
    const totalCommissionTaxedKz = rows.reduce((acc, r) => acc + r.commissionAmountKz, 0);
    const totalGrossProcessedKz = rows.reduce((acc, r) => acc + r.grossAmountKz, 0);

    const settingsRows = await db.select().from(platformSettings);
    const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));

    return NextResponse.json({
      notifications: rows,
      unreadCount,
      summary: {
        totalCommissionTaxedKz,
        totalGrossProcessedKz,
        notificationsCount: rows.length,
        isAdminScope: isAdmin,
        activeRates: {
          freePct: Number(settingsMap.get('default_commission_bps') ?? '1000') / 100,
          proPct: Number(settingsMap.get('pro_commission_bps') ?? '600') / 100,
          enterprisePct: Number(settingsMap.get('enterprise_commission_bps') ?? '400') / 100,
        },
      },
    });
  } catch (error) {
    console.error('GET /api/ai/keila failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar notificações de comissões da IA Keila.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Pedido inválido para a IA Keila.' },
        { status: 400 },
      );
    }

    const isAdmin = ctx.user.role === 'admin';
    const rows = isAdmin
      ? await db
          .select()
          .from(commissionNotifications)
          .orderBy(desc(commissionNotifications.createdAt))
          .limit(30)
      : await db
          .select()
          .from(commissionNotifications)
          .where(eq(commissionNotifications.recipientUserId, ctx.user.id))
          .orderBy(desc(commissionNotifications.createdAt))
          .limit(30);

    const settingsRows = await db.select().from(platformSettings);
    const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));
    const freePct = Number(settingsMap.get('default_commission_bps') ?? '1000') / 100;
    const proPct = Number(settingsMap.get('pro_commission_bps') ?? '600') / 100;
    const entPct = Number(settingsMap.get('enterprise_commission_bps') ?? '400') / 100;

    const totalTaxedKz = rows.reduce((acc, r) => acc + r.commissionAmountKz, 0);
    const totalGrossKz = rows.reduce((acc, r) => acc + r.grossAmountKz, 0);

    const recentLines = rows.slice(0, 12).map((r) => {
      const ratePct = (r.commissionRateBps / 100).toFixed(1);
      const label = PAYMENT_TYPE_LABELS[r.paymentType] ?? r.paymentType;
      return `- [${new Date(r.createdAt).toLocaleDateString('pt-PT')}] ${r.transactionRef} | ${label} | Moeda: ${r.currency} | Bruto: ${r.grossAmountKz} Kz | Taxa: ${ratePct}% | Comissão taxada: ${r.commissionAmountKz} Kz | Líquido profissional: ${r.professionalNetKz} Kz`;
    });

    const ledgerContext = [
      `Taxas oficiais de comissão vigentes: Plano Essencial ${freePct}%, Plano Profissional ${proPct}%, Plano Empresa ${entPct}%.`,
      ctx.professional
        ? `Plano atual do utilizador: ${ctx.professional.planTier.toUpperCase()} (taxa ${(ctx.professional.commissionRateBps / 100).toFixed(1)}%).`
        : null,
      `Âmbito dos dados: ${isAdmin ? 'Toda a plataforma Vagas de emprego (Admin)' : 'Transações do utilizador autenticado'}.`,
      `Total bruto analisado (${rows.length} operações): ${totalGrossKz} Kz.`,
      `Total de comissões taxadas: ${totalTaxedKz} Kz.`,
      recentLines.length > 0
        ? `Últimas operações taxadas:\n${recentLines.join('\n')}`
        : 'Ainda sem operações taxadas registadas para esta conta.',
    ]
      .filter(Boolean)
      .join('\n');

    const question =
      parsed.data.action === 'audit_latest'
        ? 'Faz um resumo executivo curto das últimas comissões taxadas (em Kz e moedas da diáspora), indicando a taxa efetiva aplicada e destacando a operação de maior comissão.'
        : parsed.data.question;

    const answer = await askKeilaCommissionAssistant({
      question,
      userRole: ctx.user.role,
      userName: ctx.user.fullName,
      ledgerContext,
    });

    return NextResponse.json({ answer });
  } catch (error) {
    const msg = formatGeminiError(error);
    console.warn(`POST /api/ai/keila failed: ${msg}`);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const isAdmin = ctx.user.role === 'admin';

    if (parsed.data.markAll) {
      if (isAdmin) {
        await db.update(commissionNotifications).set({ isRead: true });
      } else {
        await db
          .update(commissionNotifications)
          .set({ isRead: true })
          .where(eq(commissionNotifications.recipientUserId, ctx.user.id));
      }
      return NextResponse.json({ ok: true });
    }

    if (parsed.data.notificationId) {
      const cond = isAdmin
        ? eq(commissionNotifications.id, parsed.data.notificationId)
        : and(
            eq(commissionNotifications.id, parsed.data.notificationId),
            eq(commissionNotifications.recipientUserId, ctx.user.id),
          );

      await db
        .update(commissionNotifications)
        .set({ isRead: true })
        .where(cond);

      const [remaining] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(commissionNotifications)
        .where(
          isAdmin
            ? eq(commissionNotifications.isRead, false)
            : and(
                eq(commissionNotifications.recipientUserId, ctx.user.id),
                eq(commissionNotifications.isRead, false),
              ),
        );

      return NextResponse.json({ ok: true, unreadCount: remaining?.count ?? 0 });
    }

    return NextResponse.json({ error: 'Indique notificationId ou markAll.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/ai/keila failed:', error);
    return NextResponse.json({ error: 'Erro ao atualizar alertas da Keila.' }, { status: 500 });
  }
}
