import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  contracts,
  professionals,
  proposals,
  serviceCategories,
  serviceRequests,
  users,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { getCountryForProvince, isDiasporaProvince } from '@/src/lib/locations.ts';
import { recordFraudEvent, scanForOffPlatformBypass } from '@/src/lib/anti-fraud.ts';

const createRequestSchema = z.object({
  categoryId: z.number().int().positive(),
  targetProfessionalId: z.number().int().positive().nullable().optional(),
  title: z.string().min(5).max(160),
  description: z.string().min(15).max(2000),
  province: z.string().min(2).max(60),
  municipality: z.string().min(2).max(60),
  addressDetails: z.string().max(180).optional(),
  isDiasporaOrder: z.boolean().optional().default(false),
  preferredCurrency: z.enum(['AOA', 'USD', 'EUR', 'BRL']).optional().default('AOA'),
  budgetMinKz: z.number().int().min(0).max(100000000).nullable().optional(),
  budgetMaxKz: z.number().int().min(0).max(100000000).nullable().optional(),
  preferredDate: z.string().max(40).optional(),
  urgency: z.enum(['normal', 'urgent', 'flexible']).default('normal'),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const clientRequests = await db
      .select({
        id: serviceRequests.id,
        requestCode: serviceRequests.requestCode,
        clientId: serviceRequests.clientId,
        targetProfessionalId: serviceRequests.targetProfessionalId,
        categoryId: serviceRequests.categoryId,
        categoryName: serviceCategories.name,
        title: serviceRequests.title,
        description: serviceRequests.description,
        country: serviceRequests.country,
        province: serviceRequests.province,
        municipality: serviceRequests.municipality,
        addressDetails: serviceRequests.addressDetails,
        isDiasporaOrder: serviceRequests.isDiasporaOrder,
        preferredCurrency: serviceRequests.preferredCurrency,
        budgetMinKz: serviceRequests.budgetMinKz,
        budgetMaxKz: serviceRequests.budgetMaxKz,
        preferredDate: serviceRequests.preferredDate,
        urgency: serviceRequests.urgency,
        status: serviceRequests.status,
        leadFeeKz: serviceRequests.leadFeeKz,
        createdAt: serviceRequests.createdAt,
      })
      .from(serviceRequests)
      .innerJoin(serviceCategories, eq(serviceRequests.categoryId, serviceCategories.id))
      .where(eq(serviceRequests.clientId, ctx.user.id))
      .orderBy(desc(serviceRequests.createdAt));

    const myRequestIds = clientRequests.map((r) => r.id);

    const receivedProposals = myRequestIds.length
      ? await db
          .select({
            id: proposals.id,
            proposalCode: proposals.proposalCode,
            requestId: proposals.requestId,
            professionalId: proposals.professionalId,
            professionalName: professionals.businessName,
            professionalUserId: professionals.userId,
            professionalRating: professionals.ratingAvg,
            professionalVerified: professionals.verificationStatus,
            proposedPriceKz: proposals.proposedPriceKz,
            estimatedDays: proposals.estimatedDays,
            scopeMessage: proposals.scopeMessage,
            validUntil: proposals.validUntil,
            status: proposals.status,
            createdAt: proposals.createdAt,
          })
          .from(proposals)
          .innerJoin(professionals, eq(proposals.professionalId, professionals.id))
          .where(inArray(proposals.requestId, myRequestIds))
          .orderBy(desc(proposals.createdAt))
      : [];

    const relatedContracts = myRequestIds.length
      ? await db
          .select()
          .from(contracts)
          .where(inArray(contracts.requestId, myRequestIds))
      : [];

    const enrichedMyRequests = clientRequests.map((r) => ({
      ...r,
      proposals: receivedProposals.filter((p) => p.requestId === r.id),
      contract: relatedContracts.find((c) => c.requestId === r.id) ?? null,
    }));

    // Opportunities for professionals (open requests matching marketplace or directed at this pro)
    let availableOpportunities: Array<Record<string, unknown>> = [];
    if (ctx.professional) {
      const openRows = await db
        .select({
          id: serviceRequests.id,
          requestCode: serviceRequests.requestCode,
          clientId: serviceRequests.clientId,
          clientName: users.fullName,
          targetProfessionalId: serviceRequests.targetProfessionalId,
          categoryId: serviceRequests.categoryId,
          categoryName: serviceCategories.name,
          title: serviceRequests.title,
          description: serviceRequests.description,
          country: serviceRequests.country,
          province: serviceRequests.province,
          municipality: serviceRequests.municipality,
          isDiasporaOrder: serviceRequests.isDiasporaOrder,
          preferredCurrency: serviceRequests.preferredCurrency,
          budgetMinKz: serviceRequests.budgetMinKz,
          budgetMaxKz: serviceRequests.budgetMaxKz,
          preferredDate: serviceRequests.preferredDate,
          urgency: serviceRequests.urgency,
          status: serviceRequests.status,
          leadFeeKz: serviceRequests.leadFeeKz,
          createdAt: serviceRequests.createdAt,
        })
        .from(serviceRequests)
        .innerJoin(users, eq(serviceRequests.clientId, users.id))
        .innerJoin(serviceCategories, eq(serviceRequests.categoryId, serviceCategories.id))
        .where(
          or(
            eq(serviceRequests.status, 'open'),
            eq(serviceRequests.status, 'proposals_received'),
          ),
        )
        .orderBy(desc(serviceRequests.createdAt));

      const mySubmittedProposals = await db
        .select()
        .from(proposals)
        .where(eq(proposals.professionalId, ctx.professional.id));

      availableOpportunities = openRows
        .filter(
          (r) =>
            r.clientId !== ctx.user.id &&
            (r.targetProfessionalId === null ||
              r.targetProfessionalId === ctx.professional!.id),
        )
        .map((r) => ({
          ...r,
          isDirectRequest: r.targetProfessionalId === ctx.professional!.id,
          myProposal: mySubmittedProposals.find((p) => p.requestId === r.id) ?? null,
        }));
    }

    return NextResponse.json({
      myRequests: enrichedMyRequests,
      availableOpportunities,
    });
  } catch (error) {
    console.error('GET /api/requests failed:', error);
    return NextResponse.json({ error: 'Erro ao carregar pedidos de serviço.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const body = await req.json();
    const parsed = createRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Preencha corretamente o título, descrição, especialidade e localização.' },
        { status: 400 },
      );
    }

    if (ctx.user.role !== 'admin') {
      const scan = scanForOffPlatformBypass(
        `${parsed.data.title} ${parsed.data.description}`,
      );
      if (scan.blocked) {
        const audit = await recordFraudEvent({
          userId: ctx.user.id,
          channel: 'request',
          eventType: scan.eventType ?? 'contact_bypass_attempt',
          severity: scan.severity ?? 'medium',
          detectedPattern: scan.patternLabel ?? 'Tentativa de desvio em pedido',
          excerptRedacted: scan.redactedExcerpt ?? '[PEDIDO BLOQUEADO]',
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

    const catRows = await db
      .select()
      .from(serviceCategories)
      .where(eq(serviceCategories.id, parsed.data.categoryId))
      .limit(1);

    if (!catRows[0]) {
      return NextResponse.json({ error: 'Categoria de serviço não encontrada.' }, { status: 404 });
    }

    const code = `PED-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Date.now().toString().slice(-2)}`;

    const resolvedCountry = getCountryForProvince(parsed.data.province);
    const isDiasporaFlag =
      parsed.data.isDiasporaOrder || isDiasporaProvince(parsed.data.province);

    const inserted = await db
      .insert(serviceRequests)
      .values({
        requestCode: code,
        clientId: ctx.user.id,
        targetProfessionalId: parsed.data.targetProfessionalId ?? null,
        categoryId: parsed.data.categoryId,
        title: parsed.data.title,
        description: parsed.data.description,
        country: resolvedCountry,
        province: parsed.data.province,
        municipality: parsed.data.municipality,
        addressDetails: parsed.data.addressDetails ?? null,
        isDiasporaOrder: isDiasporaFlag,
        preferredCurrency: parsed.data.preferredCurrency,
        budgetMinKz: parsed.data.budgetMinKz ?? null,
        budgetMaxKz: parsed.data.budgetMaxKz ?? null,
        preferredDate: parsed.data.preferredDate ?? null,
        urgency: parsed.data.urgency,
        status: 'open',
        leadFeeKz: catRows[0].defaultLeadFeeKz,
      })
      .returning();

    return NextResponse.json({ request: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/requests failed:', error);
    return NextResponse.json({ error: 'Erro ao criar pedido de orçamento.' }, { status: 500 });
  }
}
