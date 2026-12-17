import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { portfolioItems } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const createPortfolioSchema = z.object({
  title: z.string().min(3).max(120),
  description: z.string().max(600).optional(),
  imageUrl: z.string().min(5).max(300),
  categoryLabel: z.string().max(60).optional(),
  completedYear: z.number().int().min(2000).max(2030).optional(),
});

function isSafeImageUrl(url: string): boolean {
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
    return NextResponse.json({ items: [] });
  }

  try {
    const rows = await db
      .select()
      .from(portfolioItems)
      .where(eq(portfolioItems.professionalId, ctx.professional.id))
      .orderBy(desc(portfolioItems.createdAt));

    return NextResponse.json({ items: rows });
  } catch (error) {
    console.error('GET /api/portfolio failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar portfólio.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx || !ctx.professional) {
    return NextResponse.json(
      { error: errorMessage ?? 'Perfil profissional obrigatório.' },
      { status: errorStatus ?? 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = createPortfolioSchema.safeParse(body);
    if (!parsed.success || !isSafeImageUrl(parsed.data.imageUrl)) {
      return NextResponse.json(
        { error: 'Forneça um título e uma fotografia válida para o portfólio.' },
        { status: 400 },
      );
    }

    const inserted = await db
      .insert(portfolioItems)
      .values({
        professionalId: ctx.professional.id,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        imageUrl: parsed.data.imageUrl,
        categoryLabel: parsed.data.categoryLabel ?? null,
        completedYear: parsed.data.completedYear ?? new Date().getFullYear(),
      })
      .returning();

    return NextResponse.json({ item: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/portfolio failed:', error);
    return NextResponse.json({ error: 'Erro ao adicionar projeto ao portfólio.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx || !ctx.professional) {
    return NextResponse.json({ error: errorMessage ?? 'Acesso negado.' }, { status: errorStatus ?? 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
    }

    await db
      .delete(portfolioItems)
      .where(
        and(
          eq(portfolioItems.id, id),
          eq(portfolioItems.professionalId, ctx.professional.id),
        ),
      );

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/portfolio failed:', error);
    return NextResponse.json({ error: 'Erro ao remover item do portfólio.' }, { status: 500 });
  }
}
