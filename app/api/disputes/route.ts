import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import { contracts, disputes } from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

const createDisputeSchema = z.object({
  contractId: z.number().int().positive(),
  reason: z.string().min(5).max(160),
  description: z.string().min(15).max(2000),
});

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = createDisputeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Indique o motivo e detalhe a reclamação (mínimo 15 caracteres).' },
        { status: 400 },
      );
    }

    const rows = await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, parsed.data.contractId))
      .limit(1);

    const contract = rows[0];
    if (!contract) {
      return NextResponse.json({ error: 'Contrato não encontrado.' }, { status: 404 });
    }

    const isParticipant =
      contract.clientId === ctx.user.id ||
      (ctx.professional && contract.professionalId === ctx.professional.id);

    if (!isParticipant) {
      return NextResponse.json(
        { error: 'Apenas participantes deste contrato podem abrir uma reclamação.' },
        { status: 403 },
      );
    }

    const code = `REC-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Date.now().toString().slice(-2)}`;

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(disputes)
        .values({
          disputeCode: code,
          contractId: contract.id,
          openedByUserId: ctx.user.id,
          reason: parsed.data.reason,
          description: parsed.data.description,
          status: 'open',
        })
        .returning();

      await tx
        .update(contracts)
        .set({ status: 'disputed', payoutStatus: 'frozen_dispute' })
        .where(eq(contracts.id, contract.id));

      return inserted[0];
    });

    return NextResponse.json({ dispute: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/disputes failed:', error);
    return NextResponse.json({ error: 'Erro ao registar reclamação.' }, { status: 500 });
  }
}
