import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  candidateProfiles,
  cvDispatches,
  employerOpportunities,
  serviceCategories,
  users,
} from '@/src/db/schema.ts';
import { requireAuthenticatedUser } from '@/src/lib/auth-server.ts';
import { formatGeminiError, matchCandidateCvWithKeila } from '@/src/lib/gemini.ts';
import { recordKeilaCvDispatchedNotification } from '@/src/lib/keila-notifications.ts';

const postDispatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('dispatch_for_candidate'),
    candidateProfileId: z.number().int().positive(),
    opportunityId: z.number().int().positive().optional(),
  }),
  z.object({
    action: z.literal('dispatch_all'),
  }),
]);

const patchDispatchSchema = z.object({
  dispatchId: z.number().int().positive(),
  status: z.enum([
    'sent_by_keila',
    'viewed_by_employer',
    'interview_scheduled',
    'hired',
    'archived',
  ]),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas a administração da plataforma pode gerir envios de CVs via IA Keila.' },
      { status: 403 },
    );
  }

  try {
    const [candidates, vacancies, dispatches] = await Promise.all([
      db
        .select({
          id: candidateProfiles.id,
          userId: candidateProfiles.userId,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          accessPlanStatus: users.accessPlanStatus,
          desiredRole: candidateProfiles.desiredRole,
          primaryCategoryId: candidateProfiles.primaryCategoryId,
          categoryName: serviceCategories.name,
          professionalSummary: candidateProfiles.professionalSummary,
          yearsExperience: candidateProfiles.yearsExperience,
          education: candidateProfiles.education,
          workExperience: candidateProfiles.workExperience,
          skills: candidateProfiles.skills,
          languages: candidateProfiles.languages,
          availability: candidateProfiles.availability,
          workRegionPreference: candidateProfiles.workRegionPreference,
          country: candidateProfiles.country,
          province: candidateProfiles.province,
          municipality: candidateProfiles.municipality,
          cvFileUrl: candidateProfiles.cvFileUrl,
          cvFileName: candidateProfiles.cvFileName,
          keilaDispatchEnabled: candidateProfiles.keilaDispatchEnabled,
          profileStatus: candidateProfiles.profileStatus,
          createdAt: candidateProfiles.createdAt,
          updatedAt: candidateProfiles.updatedAt,
        })
        .from(candidateProfiles)
        .innerJoin(users, eq(candidateProfiles.userId, users.id))
        .innerJoin(serviceCategories, eq(candidateProfiles.primaryCategoryId, serviceCategories.id))
        .orderBy(desc(candidateProfiles.updatedAt)),
      db
        .select()
        .from(employerOpportunities)
        .where(eq(employerOpportunities.isActive, true))
        .orderBy(desc(employerOpportunities.discoveredAt)),
      db
        .select({
          id: cvDispatches.id,
          dispatchCode: cvDispatches.dispatchCode,
          candidateProfileId: cvDispatches.candidateProfileId,
          candidateUserId: cvDispatches.candidateUserId,
          candidateName: users.fullName,
          candidateEmail: users.email,
          candidateRole: candidateProfiles.desiredRole,
          candidateCvFileUrl: candidateProfiles.cvFileUrl,
          opportunityId: cvDispatches.opportunityId,
          companyName: employerOpportunities.companyName,
          sector: employerOpportunities.sector,
          roleOrServiceNeed: employerOpportunities.roleOrServiceNeed,
          locationLabel: employerOpportunities.locationLabel,
          region: employerOpportunities.region,
          matchScore: cvDispatches.matchScore,
          keilaMatchReason: cvDispatches.keilaMatchReason,
          keilaCoverLetter: cvDispatches.keilaCoverLetter,
          dispatchedChannel: cvDispatches.dispatchedChannel,
          status: cvDispatches.status,
          dispatchedAt: cvDispatches.dispatchedAt,
          updatedAt: cvDispatches.updatedAt,
        })
        .from(cvDispatches)
        .innerJoin(candidateProfiles, eq(cvDispatches.candidateProfileId, candidateProfiles.id))
        .innerJoin(users, eq(cvDispatches.candidateUserId, users.id))
        .innerJoin(
          employerOpportunities,
          eq(cvDispatches.opportunityId, employerOpportunities.id),
        )
        .orderBy(desc(cvDispatches.dispatchedAt)),
    ]);

    const dispatchCountByProfile = new Map<number, number>();
    for (const d of dispatches) {
      dispatchCountByProfile.set(
        d.candidateProfileId,
        (dispatchCountByProfile.get(d.candidateProfileId) ?? 0) + 1,
      );
    }

    const enrichedCandidates = candidates.map((c) => ({
      ...c,
      dispatchesCount: dispatchCountByProfile.get(c.id) ?? 0,
    }));

    return NextResponse.json({
      candidates: enrichedCandidates,
      vacancies,
      dispatches,
      summary: {
        totalCandidates: candidates.length,
        readyForKeilaCount: candidates.filter(
          (c) => c.keilaDispatchEnabled && c.profileStatus === 'ready_for_keila',
        ).length,
        activeVacanciesCount: vacancies.length,
        totalDispatches: dispatches.length,
        interviewsOrHiredCount: dispatches.filter((d) =>
          ['interview_scheduled', 'hired'].includes(d.status),
        ).length,
      },
    });
  } catch (error) {
    console.error('GET /api/ai/keila-dispatch failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar a consola de envios de CV da IA Keila.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas a plataforma (Admin) pode acionar envios oficiais de CV pela IA Keila.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = postDispatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Pedido inválido para envio de CVs via IA Keila.' },
        { status: 400 },
      );
    }

    const allCandidates = await db
      .select({
        id: candidateProfiles.id,
        userId: candidateProfiles.userId,
        fullName: users.fullName,
        desiredRole: candidateProfiles.desiredRole,
        categoryName: serviceCategories.name,
        professionalSummary: candidateProfiles.professionalSummary,
        yearsExperience: candidateProfiles.yearsExperience,
        education: candidateProfiles.education,
        workExperience: candidateProfiles.workExperience,
        skills: candidateProfiles.skills,
        languages: candidateProfiles.languages,
        availability: candidateProfiles.availability,
        workRegionPreference: candidateProfiles.workRegionPreference,
        province: candidateProfiles.province,
        municipality: candidateProfiles.municipality,
        cvFileUrl: candidateProfiles.cvFileUrl,
        cvFileName: candidateProfiles.cvFileName,
        keilaDispatchEnabled: candidateProfiles.keilaDispatchEnabled,
        profileStatus: candidateProfiles.profileStatus,
      })
      .from(candidateProfiles)
      .innerJoin(users, eq(candidateProfiles.userId, users.id))
      .innerJoin(serviceCategories, eq(candidateProfiles.primaryCategoryId, serviceCategories.id));

    const payloadData = parsed.data;
    const requestedProfileId =
      payloadData.action === 'dispatch_for_candidate' ? payloadData.candidateProfileId : null;
    const requestedOpportunityId =
      payloadData.action === 'dispatch_for_candidate'
        ? (payloadData.opportunityId ?? null)
        : null;

    const targetCandidates =
      requestedProfileId !== null
        ? allCandidates.filter((c) => c.id === requestedProfileId)
        : allCandidates.filter(
            (c) => c.keilaDispatchEnabled && c.profileStatus === 'ready_for_keila',
          );

    if (targetCandidates.length === 0) {
      return NextResponse.json(
        {
          error:
            requestedProfileId !== null
              ? 'Perfil do candidato não encontrado.'
              : 'Não existem candidatos com perfil pronto e autorizado para envio pela IA Keila.',
        },
        { status: 400 },
      );
    }

    const activeVacancies = await db
      .select()
      .from(employerOpportunities)
      .where(eq(employerOpportunities.isActive, true))
      .orderBy(desc(employerOpportunities.discoveredAt))
      .limit(25);

    const targetVacancies =
      requestedOpportunityId !== null
        ? activeVacancies.filter((v) => v.id === requestedOpportunityId)
        : activeVacancies;

    if (targetVacancies.length === 0) {
      return NextResponse.json(
        {
          error:
            'Ainda não existem vagas de empresas ativas. Registe uma vaga de empresa parceira ou execute o Radar Empregador IA primeiro.',
        },
        { status: 400 },
      );
    }

    const existingDispatches = await db
      .select({
        candidateProfileId: cvDispatches.candidateProfileId,
        opportunityId: cvDispatches.opportunityId,
      })
      .from(cvDispatches);

    const existingKeys = new Set(
      existingDispatches.map((d) => `${d.candidateProfileId}::${d.opportunityId}`),
    );

    let dispatchedCount = 0;
    let evaluatedCandidates = 0;
    const isSingleTargeted =
      parsed.data.action === 'dispatch_for_candidate' && Boolean(parsed.data.opportunityId);

    for (const candidate of targetCandidates.slice(0, 10)) {
      const candidateVacancies = targetVacancies.filter((v) => {
        if (existingKeys.has(`${candidate.id}::${v.id}`)) return false;
        if (
          candidate.workRegionPreference === 'angola' &&
          v.region !== 'angola' &&
          !isSingleTargeted
        ) {
          return false;
        }
        if (
          candidate.workRegionPreference === 'diaspora' &&
          v.region !== 'diaspora' &&
          !isSingleTargeted
        ) {
          return false;
        }
        return true;
      });

      if (candidateVacancies.length === 0) continue;

      evaluatedCandidates += 1;
      const decisions = await matchCandidateCvWithKeila({
        candidate: {
          fullName: candidate.fullName,
          desiredRole: candidate.desiredRole,
          categoryName: candidate.categoryName,
          professionalSummary: candidate.professionalSummary,
          yearsExperience: candidate.yearsExperience,
          education: candidate.education,
          workExperience: candidate.workExperience,
          skills: candidate.skills,
          languages: candidate.languages,
          availability: candidate.availability,
          workRegionPreference: candidate.workRegionPreference,
          province: candidate.province,
          municipality: candidate.municipality,
          hasCvFile: Boolean(candidate.cvFileUrl),
          cvFileName: candidate.cvFileName,
        },
        vacancies: candidateVacancies.slice(0, 12).map((v) => ({
          id: v.id,
          companyName: v.companyName,
          sector: v.sector,
          roleOrServiceNeed: v.roleOrServiceNeed,
          categorySlug: v.categorySlug,
          region: v.region,
          locationLabel: v.locationLabel,
          contractType: v.contractType,
          summary: v.summary,
        })),
      });

      const toSend = isSingleTargeted
        ? decisions.slice(0, 1)
        : decisions
            .filter((d) => d.shouldDispatch && d.matchScore >= 60)
            .sort((a, b) => b.matchScore - a.matchScore)
            .slice(0, 5);

      for (const match of toSend) {
        const pairKey = `${candidate.id}::${match.opportunityId}`;
        if (existingKeys.has(pairKey)) continue;
        existingKeys.add(pairKey);

        const code = `KEILA-CV-${new Date().getFullYear()}-${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}${Date.now().toString().slice(-2)}`;

        await db.insert(cvDispatches).values({
          dispatchCode: code,
          candidateProfileId: candidate.id,
          candidateUserId: candidate.userId,
          opportunityId: match.opportunityId,
          matchScore: match.matchScore,
          keilaMatchReason: match.matchReason,
          keilaCoverLetter: match.coverLetter,
          dispatchedChannel: 'IA Keila · Intermediação Oficial Vagas de emprego',
          status: 'sent_by_keila',
          dispatchedByAdminId: ctx.user.id,
        });

        const matchedVacancy = candidateVacancies.find((v) => v.id === match.opportunityId);
        if (matchedVacancy) {
          await recordKeilaCvDispatchedNotification({
            candidateProfileId: candidate.id,
            candidateUserId: candidate.userId,
            opportunityId: matchedVacancy.id,
            companyName: matchedVacancy.companyName,
            roleOrServiceNeed: matchedVacancy.roleOrServiceNeed,
            matchScore: match.matchScore,
            matchReason: match.matchReason,
          });
        }
        dispatchedCount += 1;
      }
    }

    return NextResponse.json(
      {
        dispatchedCount,
        evaluatedCandidates,
      },
      { status: 201 },
    );
  } catch (error) {
    const message = formatGeminiError(error);
    console.warn(`POST /api/ai/keila-dispatch failed: ${message}`);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireAuthenticatedUser(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Apenas administradores podem atualizar o estado dos envios de CV.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = patchDispatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Estado de envio de CV inválido.' },
        { status: 400 },
      );
    }

    const updated = await db
      .update(cvDispatches)
      .set({
        status: parsed.data.status,
        updatedAt: new Date(),
      })
      .where(eq(cvDispatches.id, parsed.data.dispatchId))
      .returning();

    if (!updated[0]) {
      return NextResponse.json({ error: 'Registo de envio não encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ dispatch: updated[0] });
  } catch (error) {
    console.error('PATCH /api/ai/keila-dispatch failed:', error);
    return NextResponse.json(
      { error: 'Erro ao atualizar estado do envio de CV.' },
      { status: 500 },
    );
  }
}
