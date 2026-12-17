import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { services } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const createServiceSchema = z.object({
  categoryId: z.number().int().positive(),
  title: z.string().min(4).max(140),
  description: z.string().min(12).max(1200),
  pricingType: z.enum(['fixed', 'hourly', 'quote']).default('fixed'),
  basePriceKz: z.number().int().min(500).max(50000000),
  estimatedDuration: z.string().max(80).optional(),
  province: z.string().min(2).max(60),
  municipality: z.string().min(2).max(60),
  imageUrl: z.string().max(300).optional(),
});

function isSafeImage(url?: string): boolean {
  if (!url) return true;
  if (url.startsWith('/images/') || url.startsWith('/api/uploads/')) return true;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (!ctx.professional) {
    return NextResponse.json({ services: [] });
  }

  try {
    const rows = await db
      .select()
      .from(services)
      .where(eq(services.professionalId, ctx.professional.id))
      .orderBy(desc(services.createdAt));

    return NextResponse.json({ services: rows });
  } catch (error) {
    console.error('GET /api/services failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar os seus serviços.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (!ctx.professional) {
    return NextResponse.json(
      { error: 'Crie primeiro o seu perfil profissional para publicar serviços.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = createServiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Verifique os campos do serviço e o preço definido.' },
        { status: 400 },
      );
    }

    if (!isSafeImage(parsed.data.imageUrl)) {
      return NextResponse.json({ error: 'Caminho de imagem inválido.' }, { status: 400 });
    }

    const inserted = await db
      .insert(services)
      .values({
        professionalId: ctx.professional.id,
        categoryId: parsed.data.categoryId,
        title: parsed.data.title,
        description: parsed.data.description,
        pricingType: parsed.data.pricingType,
        basePriceKz: parsed.data.basePriceKz,
        estimatedDuration: parsed.data.estimatedDuration ?? null,
        province: parsed.data.province,
        municipality: parsed.data.municipality,
        imageUrl: parsed.data.imageUrl || ctx.professional.coverImageUrl || '/images/portfolio-electrical.jpg',
        isActive: true,
      })
      .returning();

    return NextResponse.json({ service: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/services failed:', error);
    return NextResponse.json({ error: 'Erro ao publicar serviço.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx || !ctx.professional) {
    return NextResponse.json({ error: errorMessage ?? 'Acesso negado.' }, { status: errorStatus ?? 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const serviceId = Number(searchParams.get('id'));
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      return NextResponse.json({ error: 'ID do serviço inválido.' }, { status: 400 });
    }

    await db
      .delete(services)
      .where(
        and(
          eq(services.id, serviceId),
          eq(services.professionalId, ctx.professional.id),
        ),
      );

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/services failed:', error);
    return NextResponse.json({ error: 'Erro ao remover serviço.' }, { status: 500 });
  }
}
