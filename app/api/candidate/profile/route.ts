import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  candidateJobNotifications,
  candidateProfiles,
  cvDispatches,
  employerOpportunities,
  serviceCategories,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import { syncJobSuggestionsForCandidate } from '@/src/lib/keila-notifications.ts';

const upsertCandidateProfileSchema = z.object({
  desiredRole: z.string().trim().min(3).max(120),
  primaryCategoryId: z.number().int().positive(),
  professionalSummary: z.string().trim().min(25).max(1600),
  yearsExperience: z.number().int().min(0).max(50).default(0),
  education: z.string().trim().min(5).max(1200),
  workExperience: z.string().trim().min(10).max(2500),
  skills: z.string().trim().min(3).max(800),
  languages: z.string().trim().min(2).max(200).default('Português'),
  availability: z.enum(['imediata', '15_dias', '30_dias', 'remoto']).default('imediata'),
  workRegionPreference: z.enum(['angola', 'diaspora', 'both']).default('both'),
  country: z.string().trim().min(2).max(80).default('Angola'),
  province: z.string().trim().min(2).max(80),
  municipality: z.string().trim().min(2).max(80),
  cvFileUrl: z.string().trim().max(300).nullable().optional(),
  cvFileName: z.string().trim().max(180).nullable().optional(),
  keilaDispatchEnabled: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req, {
    allowCandidate: true,
  });
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }
  if (ctx.user.role !== 'candidate' && ctx.user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Esta área é exclusiva para candidatos a vagas.' },
      { status: 403 },
    );
  }

  try {
    const [categories, profileRows, dispatchRows, notificationRows] = await Promise.all([
      db.select().from(serviceCategories).orderBy(serviceCategories.name),
      db
        .select({
          id: candidateProfiles.id,
          userId: candidateProfiles.userId,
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
        .innerJoin(serviceCategories, eq(candidateProfiles.primaryCategoryId, serviceCategories.id))
        .where(eq(candidateProfiles.userId, ctx.user.id))
        .limit(1),
      db
        .select({
          id: cvDispatches.id,
          dispatchCode: cvDispatches.dispatchCode,
          candidateProfileId: cvDispatches.candidateProfileId,
          candidateUserId: cvDispatches.candidateUserId,
          opportunityId: cvDispatches.opportunityId,
          companyName: employerOpportunities.companyName,
          sector: employerOpportunities.sector,
          roleOrServiceNeed: employerOpportunities.roleOrServiceNeed,
          locationLabel: employerOpportunities.locationLabel,
          region: employerOpportunities.region,
          workMode: employerOpportunities.workMode,
          salaryMinKz: employerOpportunities.salaryMinKz,
          salaryMaxKz: employerOpportunities.salaryMaxKz,
          estimatedCompensation: employerOpportunities.estimatedCompensation,
          matchScore: cvDispatches.matchScore,
          keilaMatchReason: cvDispatches.keilaMatchReason,
          keilaCoverLetter: cvDispatches.keilaCoverLetter,
          dispatchedChannel: cvDispatches.dispatchedChannel,
          status: cvDispatches.status,
          dispatchedAt: cvDispatches.dispatchedAt,
          updatedAt: cvDispatches.updatedAt,
        })
        .from(cvDispatches)
        .innerJoin(
          employerOpportunities,
          eq(cvDispatches.opportunityId, employerOpportunities.id),
        )
        .where(eq(cvDispatches.candidateUserId, ctx.user.id))
        .orderBy(desc(cvDispatches.dispatchedAt)),
      db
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
        .limit(50),
    ]);

    const unreadNotificationsCount = notificationRows.filter(
      (n) => !n.isRead && n.candidateStatus !== 'dismissed',
    ).length;

    return NextResponse.json({
      categories,
      profile: profileRows[0] ?? null,
      dispatches: dispatchRows,
      notifications: notificationRows,
      unreadNotificationsCount,
    });
  } catch (error) {
    console.error('GET /api/candidate/profile failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar o perfil profissional do candidato.' },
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
      { error: 'Apenas contas de candidato a vagas podem editar este perfil.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const parsed = upsertCandidateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Verifique os campos obrigatórios do seu perfil profissional e CV.' },
        { status: 400 },
      );
    }

    const d = parsed.data;

    // Validate category exists
    const cat = await db
      .select({ id: serviceCategories.id })
      .from(serviceCategories)
      .where(eq(serviceCategories.id, d.primaryCategoryId))
      .limit(1);
    if (!cat[0]) {
      return NextResponse.json({ error: 'Especialidade selecionada não encontrada.' }, { status: 400 });
    }

    // Strict ownership validation on uploaded CV file path to prevent cross-user references
    let safeCvFileUrl: string | null = null;
    let safeCvFileName: string | null = null;
    if (d.cvFileUrl) {
      const expectedPrefix = `/api/candidate/cv-file/${ctx.user.id}-`;
      const isValidOwnCv =
        d.cvFileUrl.startsWith(expectedPrefix) &&
        /^\/api\/candidate\/cv-file\/\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$/i.test(
          d.cvFileUrl,
        );
      if (!isValidOwnCv && ctx.user.role !== 'admin') {
        return NextResponse.json(
          { error: 'Referência de ficheiro CV inválida para esta conta.' },
          { status: 400 },
        );
      }
      safeCvFileUrl = d.cvFileUrl;
      safeCvFileName = d.cvFileName ? d.cvFileName.slice(0, 180) : 'CV_Profissional';
    }

    const existing = await db
      .select({ id: candidateProfiles.id })
      .from(candidateProfiles)
      .where(eq(candidateProfiles.userId, ctx.user.id))
      .limit(1);

    const profileStatus = d.keilaDispatchEnabled ? 'ready_for_keila' : 'paused';

    if (existing[0]) {
      await db
        .update(candidateProfiles)
        .set({
          desiredRole: d.desiredRole,
          primaryCategoryId: d.primaryCategoryId,
          professionalSummary: d.professionalSummary,
          yearsExperience: d.yearsExperience,
          education: d.education,
          workExperience: d.workExperience,
          skills: d.skills,
          languages: d.languages,
          availability: d.availability,
          workRegionPreference: d.workRegionPreference,
          country: d.country,
          province: d.province,
          municipality: d.municipality,
          cvFileUrl: safeCvFileUrl,
          cvFileName: safeCvFileName,
          keilaDispatchEnabled: d.keilaDispatchEnabled,
          profileStatus,
          updatedAt: new Date(),
        })
        .where(eq(candidateProfiles.id, existing[0].id));
    } else {
      await db.insert(candidateProfiles).values({
        userId: ctx.user.id,
        desiredRole: d.desiredRole,
        primaryCategoryId: d.primaryCategoryId,
        professionalSummary: d.professionalSummary,
        yearsExperience: d.yearsExperience,
        education: d.education,
        workExperience: d.workExperience,
        skills: d.skills,
        languages: d.languages,
        availability: d.availability,
        workRegionPreference: d.workRegionPreference,
        country: d.country,
        province: d.province,
        municipality: d.municipality,
        cvFileUrl: safeCvFileUrl,
        cvFileName: safeCvFileName,
        keilaDispatchEnabled: d.keilaDispatchEnabled,
        profileStatus,
      });
    }

    const updatedRows = await db
      .select({
        id: candidateProfiles.id,
        userId: candidateProfiles.userId,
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
      .innerJoin(serviceCategories, eq(candidateProfiles.primaryCategoryId, serviceCategories.id))
      .where(eq(candidateProfiles.userId, ctx.user.id))
      .limit(1);

    let newSuggestionsCount = 0;
    if (d.keilaDispatchEnabled) {
      const suggestionRes = await syncJobSuggestionsForCandidate({
        candidateUserId: ctx.user.id,
        triggerSource: 'profile_update_match',
        throwOnAiError: false,
      });
      newSuggestionsCount = suggestionRes.createdCount;
    }

    return NextResponse.json({
      profile: updatedRows[0] ?? null,
      newSuggestionsCount,
    });
  } catch (error) {
    console.error('POST /api/candidate/profile failed:', error);
    return NextResponse.json(
      { error: 'Não foi possível guardar o seu perfil profissional.' },
      { status: 500 },
    );
  }
}
