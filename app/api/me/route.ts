import { NextRequest, NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  candidateJobNotifications,
  commissionNotifications,
  messages,
  users,
} from '@/src/db/schema.ts';
import { hasActivePlatformAccess, requireAuthenticatedUser } from '@/src/lib/auth-server.ts';

const updateMeSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  phone: z.string().max(30).optional(),
  province: z.string().min(2).max(60).optional(),
  municipality: z.string().min(2).max(60).optional(),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const [unread] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.recipientUserId, ctx.user.id), eq(messages.isRead, false)));

    const isAdmin = ctx.user.role === 'admin';
    const [unreadKeila] = await db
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

    const [unreadCandidateJobs] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(candidateJobNotifications)
      .where(
        and(
          eq(candidateJobNotifications.candidateUserId, ctx.user.id),
          eq(candidateJobNotifications.isRead, false),
        ),
      );

    return NextResponse.json({
      user: {
        ...ctx.user,
        hasActiveAccess: hasActivePlatformAccess(ctx.user),
      },
      professional: ctx.professional,
      unreadMessages: unread?.count ?? 0,
      unreadKeilaAlerts: unreadKeila?.count ?? 0,
      unreadCandidateJobAlerts: unreadCandidateJobs?.count ?? 0,
    });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar dados da conta.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = updateMeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dados inválidos para atualizar perfil.' }, { status: 400 });
    }

    const updated = await db
      .update(users)
      .set(parsed.data)
      .where(eq(users.id, ctx.user.id))
      .returning();

    return NextResponse.json({
      user: {
        ...updated[0],
        hasActiveAccess: hasActivePlatformAccess(updated[0]),
      },
    });
  } catch (error) {
    console.error('PATCH /api/me failed:', error);
    return NextResponse.json({ error: 'Erro ao atualizar perfil.' }, { status: 500 });
  }
}
