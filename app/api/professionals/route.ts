import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { platformSettings, professionals, users } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { getCountryForProvince, PROFESSIONAL_PLANS } from '@/src/lib/locations.ts';
import { recordFraudEvent, scanForOffPlatformBypass } from '@/src/lib/anti-fraud.ts';

const professionalSchema = z.object({
  businessName: z.string().min(2).max(120),
  headline: z.string().min(5).max(160),
  bio: z.string().min(15).max(1500),
  primaryCategoryId: z.number().int().positive(),
  province: z.string().min(2).max(60),
  municipality: z.string().min(2).max(60),
  address: z.string().max(180).optional(),
  servesDiaspora: z.boolean().optional().default(true),
  yearsExperience: z.number().int().min(0).max(60).default(1),
  coverImageUrl: z.string().max(300).optional(),
});

function isSafeImagePath(url?: string): boolean {
  if (!url) return true;
  if (url.startsWith('/images/') || url.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = professionalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Preencha corretamente todos os campos obrigatórios do perfil profissional.' },
        { status: 400 },
      );
    }

    if (!isSafeImagePath(parsed.data.coverImageUrl)) {
      return NextResponse.json({ error: 'URL de imagem de capa inválida.' }, { status: 400 });
    }

    if (ctx.user.role !== 'admin') {
      const scan = scanForOffPlatformBypass(
        `${parsed.data.businessName} ${parsed.data.headline} ${parsed.data.bio}`,
      );
      if (scan.blocked) {
        const audit = await recordFraudEvent({
          userId: ctx.user.id,
          channel: 'profile',
          eventType: scan.eventType ?? 'contact_bypass_attempt',
          severity: scan.severity ?? 'medium',
          detectedPattern: scan.patternLabel ?? 'Contacto externo no perfil profissional',
          excerptRedacted: scan.redactedExcerpt ?? '[PERFIL BLOQUEADO]',
        });
        return NextResponse.json(
          {
            error: audit.autoBlocked
              ? 'Conta suspensa automaticamente após 3 tentativas de desvio fora da plataforma.'
              : `${scan.userMessage} (Alerta ${audit.eventCode} · Infração ${audit.strikes}/3)`,
            fraudBlocked: true,
          },
          { status: 403 },
        );
      }
    }

    const settingsRows = await db.select().from(platformSettings);
    const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));

    const initialTier: 'free' | 'pro' | 'enterprise' =
      ctx.user.accessPlanTier === 'access_enterprise'
        ? 'enterprise'
        : ctx.user.accessPlanTier === 'access_pro'
          ? 'pro'
          : 'free';

    const planMeta = PROFESSIONAL_PLANS.find((p) => p.id === initialTier) ?? PROFESSIONAL_PLANS[0];
    const resolvedBps =
      initialTier === 'enterprise'
        ? Number(settingsMap.get('enterprise_commission_bps') ?? planMeta.commissionRateBps)
        : initialTier === 'pro'
          ? Number(settingsMap.get('pro_commission_bps') ?? planMeta.commissionRateBps)
          : Number(settingsMap.get('default_commission_bps') ?? planMeta.commissionRateBps);

    const resolvedCountry = getCountryForProvince(parsed.data.province);

    if (ctx.professional) {
      const updated = await db
        .update(professionals)
        .set({
          businessName: parsed.data.businessName,
          headline: parsed.data.headline,
          bio: parsed.data.bio,
          primaryCategoryId: parsed.data.primaryCategoryId,
          country: resolvedCountry,
          province: parsed.data.province,
          municipality: parsed.data.municipality,
          address: parsed.data.address ?? null,
          servesDiaspora: parsed.data.servesDiaspora,
          yearsExperience: parsed.data.yearsExperience,
          coverImageUrl: parsed.data.coverImageUrl || ctx.professional.coverImageUrl,
        })
        .where(eq(professionals.id, ctx.professional.id))
        .returning();

      return NextResponse.json({ professional: updated[0] });
    }

    const inserted = await db
      .insert(professionals)
      .values({
        userId: ctx.user.id,
        businessName: parsed.data.businessName,
        headline: parsed.data.headline,
        bio: parsed.data.bio,
        primaryCategoryId: parsed.data.primaryCategoryId,
        country: resolvedCountry,
        province: parsed.data.province,
        municipality: parsed.data.municipality,
        address: parsed.data.address ?? null,
        servesDiaspora: parsed.data.servesDiaspora,
        yearsExperience: parsed.data.yearsExperience,
        verificationStatus: 'pending',
        planTier: initialTier,
        isFeatured: planMeta.featuredBoostIncluded,
        commissionRateBps: resolvedBps,
        leadCredits: planMeta.includedLeadCredits,
        coverImageUrl: parsed.data.coverImageUrl || '/images/portfolio-electrical.jpg',
      })
      .returning();

    if (ctx.user.role === 'client') {
      await db
        .update(users)
        .set({ role: 'professional' })
        .where(eq(users.id, ctx.user.id));
    }

    return NextResponse.json({ professional: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/professionals failed:', error);
    return NextResponse.json(
      { error: 'Não foi possível guardar o perfil profissional.' },
      { status: 500 },
    );
  }
}
