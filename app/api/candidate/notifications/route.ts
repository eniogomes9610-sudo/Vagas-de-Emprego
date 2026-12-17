import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  candidateJobNotifications,
  employerOpportunities,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { SALARY_BAND_OPTIONS } from '@/src/lib/locations.ts';
import { syncJobSuggestionsForCandidate } from '@/src/lib/keila-notifications.ts';

const patchNotificationSchema = z.union([
  z.object({
    markAllRead: z.literal(true),
  }),
  z.object({
    notificationId: z.number().int().positive(),
    isRead: z.boolean().optional(),
    candidateStatus: z.enum(['suggested', 'interested', 'dismissed']).optional(),
  }),
]);

function matchesSalaryBand(
  salaryMinKz: number | null,
  salaryMaxKz: number | null,
  bandId: string,
): boolean {
  if (!bandId || bandId === 'all') return true;
  const band = SALARY_BAND_OPTIONS.find((b) => b.id === bandId);
  if (!band || (band.minKz === null && band.maxKz === null)) return true;

  const low = salaryMinKz ?? salaryMaxKz;
  const high = salaryMaxKz ?? salaryMinKz;
  if (low === null || high === null) return false;

  if (band.minKz !== null && high < band.minKz) return false;
  if (band.maxKz !== null && low > band.maxKz) return false;
  return true;
}

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'candidate' && ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'As sugestões automáticas de vagas da IA Keila são exclusivas para candidatos.' },
      { status: 403 },
    );
  }

  try {
    const workMode = req.nextUrl.searchParams.get('workMode') || 'all';
    const salaryBand = req.nextUrl.searchParams.get('salaryBand') || 'all';

    const rows = await db
      .select({
        id: candidateJobNotifications.id,
        notificationCode: candidateJobNotifications.notificationCode,
        candidateProfileId: candidateJobNotifications.candidateProfileId,
        candidateUserId: candidateJobNotifications.candidateUserId,
        opportunityId: candidateJobNotifications.opportunityId,
        companyName: employerOpportunities.companyName,
        sector: employerOpportunities.sector,
        roleOrServiceNeed: employerOpportunities.roleOrServiceNeed,
        categorySlug: employerOpportunities.categorySlug,
        region: employerOpportunities.region,
        locationLabel: employerOpportunities.locationLabel,
        contractType: employerOpportunities.contractType,
        workMode: employerOpportunities.workMode,
        salaryMinKz: employerOpportunities.salaryMinKz,
        salaryMaxKz: employerOpportunities.salaryMaxKz,
        estimatedCompensation: employerOpportunities.estimatedCompensation,
        matchScore: candidateJobNotifications.matchScore,
        keilaTitle: candidateJobNotifications.keilaTitle,
        keilaMessage: candidateJobNotifications.keilaMessage,
        matchHighlights: candidateJobNotifications.matchHighlights,
        triggerSource: candidateJobNotifications.triggerSource,
        candidateStatus: candidateJobNotifications.candidateStatus,
        isRead: candidateJobNotifications.isRead,
        readAt: candidateJobNotifications.readAt,
        createdAt: candidateJobNotifications.createdAt,
      })
      .from(candidateJobNotifications)
      .innerJoin(
        employerOpportunities,
        eq(candidateJobNotifications.opportunityId, employerOpportunities.id),
      )
      .where(eq(candidateJobNotifications.candidateUserId, ctx.user.id))
      .orderBy(desc(candidateJobNotifications.createdAt))
      .limit(60);

    const unreadCount = rows.filter((r) => !r.isRead && r.candidateStatus !== 'dismissed').length;

    const filtered = rows.filter((r) => {
      if (workMode !== 'all' && r.workMode !== workMode) return false;
      if (!matchesSalaryBand(r.salaryMinKz, r.salaryMaxKz, salaryBand)) return false;
      return true;
    });

    return NextResponse.json({
      notifications: filtered,
      unreadCount,
      totalCount: rows.length,
    });
  } catch (error) {
    console.error('GET /api/candidate/notifications failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar notificações de vagas da IA Keila.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'candidate' && ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas candidatos podem solicitar verificação de vagas compatíveis.' },
      { status: 403 },
    );
  }

  try {
    const result = await syncJobSuggestionsForCandidate({
      candidateUserId: ctx.user.id,
      triggerSource: 'manual_refresh',
      throwOnAiError: true,
    });

    return NextResponse.json(
      {
        createdCount: result.createdCount,
        evaluatedCount: result.evaluatedCount,
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Não foi possível atualizar as sugestões de vagas com a IA Keila.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'candidate' && ctx.user.role !== 'admin') {
    return NextResponse.json({ error: 'Sem permissão para gerir estas notificações.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = patchNotificationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Pedido inválido para atualizar notificação.' }, { status: 400 });
    }

    if ('markAllRead' in parsed.data) {
      await db
        .update(candidateJobNotifications)
        .set({ isRead: true, readAt: new Date() })
        .where(
          and(
            eq(candidateJobNotifications.candidateUserId, ctx.user.id),
            eq(candidateJobNotifications.isRead, false),
          ),
        );
      return NextResponse.json({ ok: true });
    }

    const updatePayload: {
      isRead?: boolean;
      readAt?: Date | null;
      candidateStatus?: string;
    } = {};

    if (typeof parsed.data.isRead === 'boolean') {
      updatePayload.isRead = parsed.data.isRead;
      updatePayload.readAt = parsed.data.isRead ? new Date() : null;
    }

    if (parsed.data.candidateStatus) {
      updatePayload.candidateStatus = parsed.data.candidateStatus;
      updatePayload.isRead = true;
      updatePayload.readAt = new Date();
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { error: 'Nenhuma alteração especificada para a notificação.' },
        { status: 400 },
      );
    }

    const existing = await db
      .select({
        id: candidateJobNotifications.id,
        candidateStatus: candidateJobNotifications.candidateStatus,
      })
      .from(candidateJobNotifications)
      .where(
        and(
          eq(candidateJobNotifications.id, parsed.data.notificationId),
          eq(candidateJobNotifications.candidateUserId, ctx.user.id),
        ),
      )
      .limit(1);

    if (!existing[0]) {
      return NextResponse.json({ error: 'Notificação não encontrada.' }, { status: 404 });
    }

    if (existing[0].candidateStatus === 'cv_sent' && updatePayload.candidateStatus) {
      delete updatePayload.candidateStatus;
    }

    const updated = await db
      .update(candidateJobNotifications)
      .set(updatePayload)
      .where(
        and(
          eq(candidateJobNotifications.id, parsed.data.notificationId),
          eq(candidateJobNotifications.candidateUserId, ctx.user.id),
        ),
      )
      .returning();

    return NextResponse.json({ notification: updated[0] });
  } catch (error) {
    console.error('PATCH /api/candidate/notifications failed:', error);
    return NextResponse.json({ error: 'Erro ao atualizar notificação.' }, { status: 500 });
  }
}
