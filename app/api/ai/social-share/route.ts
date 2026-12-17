import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { socialInviteCampaigns, users } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import {
  formatGeminiError,
  generateSocialInvitePostsWithAi,
  type SocialNetworkPost,
} from '@/src/lib/gemini.ts';

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('generate_and_dispatch'),
    targetAudience: z.enum(['all', 'clients', 'professionals', 'diaspora']).default('all'),
    cadence: z.enum(['daily', 'weekly', 'on_new_service']).default('daily'),
    autoShareEnabled: z.boolean().default(true),
    customAngle: z.string().max(260).optional(),
  }),
  z.object({
    action: z.literal('toggle_auto'),
    campaignId: z.number().int().positive(),
    autoShareEnabled: z.boolean(),
    cadence: z.enum(['daily', 'weekly', 'on_new_service']).optional(),
  }),
  z.object({
    action: z.literal('record_dispatch'),
    campaignId: z.number().int().positive(),
    networksCount: z.number().int().min(1).max(7).default(1),
  }),
]);

function resolveBaseUrl(req: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured.startsWith('http')) {
    return configured.replace(/\/+$/, '');
  }
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  if (host) {
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

function parsePostsJson(raw: string): SocialNetworkPost[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const trackRef = req.nextUrl.searchParams.get('trackRef')?.trim().toUpperCase();

  // Public invite click tracking when a visitor opens /?ref=OFICIO-XXXX
  if (trackRef) {
    if (!/^OFICIO-[A-Z0-9]{4,16}$/.test(trackRef)) {
      return NextResponse.json({ valid: false });
    }
    try {
      const updated = await db
        .update(socialInviteCampaigns)
        .set({ clicksCount: sql`${socialInviteCampaigns.clicksCount} + 1` })
        .where(eq(socialInviteCampaigns.inviteCode, trackRef))
        .returning({
          id: socialInviteCampaigns.id,
          creatorUserId: socialInviteCampaigns.creatorUserId,
          inviteCode: socialInviteCampaigns.inviteCode,
          clicksCount: socialInviteCampaigns.clicksCount,
        });

      if (!updated[0]) {
        return NextResponse.json({ valid: false });
      }

      const creator = await db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, updated[0].creatorUserId))
        .limit(1);

      return NextResponse.json({
        valid: true,
        inviteCode: updated[0].inviteCode,
        inviterName: creator[0]?.fullName ?? 'Parceiro Vagas de emprego',
      });
    } catch (error) {
      console.error('Track ref failed:', error);
      return NextResponse.json({ valid: false });
    }
  }

  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const baseUrl = resolveBaseUrl(req);
    const rows = await db
      .select()
      .from(socialInviteCampaigns)
      .where(eq(socialInviteCampaigns.creatorUserId, ctx.user.id))
      .orderBy(desc(socialInviteCampaigns.createdAt))
      .limit(10);

    const campaigns = rows.map((row) => ({
      id: row.id,
      creatorUserId: row.creatorUserId,
      inviteCode: row.inviteCode,
      inviteUrl: row.inviteUrl,
      targetAudience: row.targetAudience,
      autoShareEnabled: row.autoShareEnabled,
      cadence: row.cadence,
      posts: parsePostsJson(row.networksPayloadJson),
      dispatchedNetworksCount: row.dispatchedNetworksCount,
      clicksCount: row.clicksCount,
      lastDispatchedAt: row.lastDispatchedAt,
      createdAt: row.createdAt,
    }));

    const existingPrimary = campaigns[0] ?? null;
    const defaultInviteCode =
      existingPrimary?.inviteCode ??
      `OFICIO-${ctx.user.id}${crypto.createHash('sha256').update(ctx.user.uid).digest('hex').slice(0, 5).toUpperCase()}`;
    const defaultInviteUrl = existingPrimary?.inviteUrl ?? `${baseUrl}/?ref=${defaultInviteCode}`;

    return NextResponse.json({
      inviteCode: defaultInviteCode,
      inviteUrl: defaultInviteUrl,
      webhookConfigured: Boolean(process.env.SOCIAL_AUTOMATION_WEBHOOK_URL?.startsWith('https://')),
      campaigns,
      totals: {
        totalDispatches: campaigns.reduce((acc, c) => acc + c.dispatchedNetworksCount, 0),
        totalClicks: campaigns.reduce((acc, c) => acc + c.clicksCount, 0),
        activeAutoCampaigns: campaigns.filter((c) => c.autoShareEnabled).length,
      },
    });
  } catch (error) {
    console.error('GET /api/ai/social-share failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar campanhas de partilha social.' },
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
        { error: 'Parâmetros de divulgação social inválidos.' },
        { status: 400 },
      );
    }

    if (parsed.data.action === 'toggle_auto') {
      const updated = await db
        .update(socialInviteCampaigns)
        .set({
          autoShareEnabled: parsed.data.autoShareEnabled,
          ...(parsed.data.cadence ? { cadence: parsed.data.cadence } : {}),
        })
        .where(
          and(
            eq(socialInviteCampaigns.id, parsed.data.campaignId),
            eq(socialInviteCampaigns.creatorUserId, ctx.user.id),
          ),
        )
        .returning();

      if (!updated[0]) {
        return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 });
      }
      return NextResponse.json({
        campaign: {
          ...updated[0],
          posts: parsePostsJson(updated[0].networksPayloadJson),
        },
      });
    }

    if (parsed.data.action === 'record_dispatch') {
      const updated = await db
        .update(socialInviteCampaigns)
        .set({
          dispatchedNetworksCount: sql`${socialInviteCampaigns.dispatchedNetworksCount} + ${parsed.data.networksCount}`,
          lastDispatchedAt: new Date(),
        })
        .where(
          and(
            eq(socialInviteCampaigns.id, parsed.data.campaignId),
            eq(socialInviteCampaigns.creatorUserId, ctx.user.id),
          ),
        )
        .returning();

      if (!updated[0]) {
        return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 });
      }
      return NextResponse.json({
        campaign: {
          ...updated[0],
          posts: parsePostsJson(updated[0].networksPayloadJson),
        },
      });
    }

    // generate_and_dispatch
    const baseUrl = resolveBaseUrl(req);
    const existing = await db
      .select()
      .from(socialInviteCampaigns)
      .where(eq(socialInviteCampaigns.creatorUserId, ctx.user.id))
      .orderBy(desc(socialInviteCampaigns.createdAt))
      .limit(1);

    const inviteCode =
      existing[0]?.inviteCode ??
      `OFICIO-${ctx.user.id}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const inviteUrl = `${baseUrl}/?ref=${inviteCode}`;

    const posts = await generateSocialInvitePostsWithAi({
      inviteUrl,
      inviterName: ctx.user.fullName,
      businessName: ctx.professional?.businessName ?? null,
      targetAudience: parsed.data.targetAudience,
      customAngle: parsed.data.customAngle,
    });

    // Optional server-configured automation webhook (strictly from env var, never user input)
    let webhookDelivered = false;
    const webhookUrl = process.env.SOCIAL_AUTOMATION_WEBHOOK_URL?.trim();
    if (webhookUrl && webhookUrl.startsWith('https://')) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'oficio.social_invite.auto_dispatch',
            inviteCode,
            inviteUrl,
            cadence: parsed.data.cadence,
            targetAudience: parsed.data.targetAudience,
            posts,
          }),
        });
        webhookDelivered = res.ok;
      } catch (whErr) {
        console.warn('Optional social automation webhook dispatch failed:', whErr);
      }
    }

    const now = new Date();
    let savedRow;

    if (existing[0]) {
      const updated = await db
        .update(socialInviteCampaigns)
        .set({
          inviteUrl,
          targetAudience: parsed.data.targetAudience,
          autoShareEnabled: parsed.data.autoShareEnabled,
          cadence: parsed.data.cadence,
          networksPayloadJson: JSON.stringify(posts),
          dispatchedNetworksCount: sql`${socialInviteCampaigns.dispatchedNetworksCount} + ${posts.length}`,
          lastDispatchedAt: now,
        })
        .where(eq(socialInviteCampaigns.id, existing[0].id))
        .returning();
      savedRow = updated[0];
    } else {
      const inserted = await db
        .insert(socialInviteCampaigns)
        .values({
          creatorUserId: ctx.user.id,
          inviteCode,
          inviteUrl,
          targetAudience: parsed.data.targetAudience,
          autoShareEnabled: parsed.data.autoShareEnabled,
          cadence: parsed.data.cadence,
          networksPayloadJson: JSON.stringify(posts),
          dispatchedNetworksCount: posts.length,
          clicksCount: 0,
          lastDispatchedAt: now,
        })
        .returning();
      savedRow = inserted[0];
    }

    return NextResponse.json(
      {
        campaign: {
          ...savedRow,
          posts,
        },
        webhookDelivered,
      },
      { status: 201 },
    );
  } catch (error) {
    const msg = formatGeminiError(error);
    console.warn(`POST /api/ai/social-share failed: ${msg}`);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
