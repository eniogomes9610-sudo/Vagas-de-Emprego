import { NextRequest, NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { contracts, professionals, reviews } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const reviewSchema = z.object({
  contractId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  punctualityRating: z.number().int().min(1).max(5).default(5),
  qualityRating: z.number().int().min(1).max(5).default(5),
  comment: z.string().min(8).max(1200),
});

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Atribua uma classificação de 1 a 5 estrelas e um comentário válido.' },
        { status: 400 },
      );
    }

    const contractRows = await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, parsed.data.contractId))
      .limit(1);

    const contract = contractRows[0];
    if (!contract) {
      return NextResponse.json({ error: 'Contrato não encontrado.' }, { status: 404 });
    }
    if (contract.clientId !== ctx.user.id) {
      return NextResponse.json(
        { error: 'Apenas o cliente contratante pode avaliar este serviço.' },
        { status: 403 },
      );
    }
    if (contract.status !== 'completed') {
      return NextResponse.json(
        { error: 'Só é possível avaliar contratos concluídos.' },
        { status: 400 },
      );
    }

    const existing = await db
      .select()
      .from(reviews)
      .where(eq(reviews.contractId, contract.id))
      .limit(1);
    if (existing[0]) {
      return NextResponse.json(
        { error: 'Este contrato já foi avaliado.' },
        { status: 409 },
      );
    }

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(reviews)
        .values({
          contractId: contract.id,
          reviewerUserId: ctx.user.id,
          professionalId: contract.professionalId,
          rating: parsed.data.rating,
          punctualityRating: parsed.data.punctualityRating,
          qualityRating: parsed.data.qualityRating,
          comment: parsed.data.comment,
        })
        .returning();

      const [agg] = await tx
        .select({
          avg: sql<number>`coalesce(avg(${reviews.rating}), 0)::float8`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(reviews)
        .where(eq(reviews.professionalId, contract.professionalId));

      await tx
        .update(professionals)
        .set({
          ratingAvg: Number((agg?.avg ?? parsed.data.rating).toFixed(2)),
          ratingCount: agg?.cnt ?? 1,
        })
        .where(eq(professionals.id, contract.professionalId));

      return inserted[0];
    });

    return NextResponse.json({ review: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/reviews failed:', error);
    return NextResponse.json({ error: 'Erro ao registar avaliação.' }, { status: 500 });
  }
}
