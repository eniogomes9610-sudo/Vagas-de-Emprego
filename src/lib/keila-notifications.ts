import crypto from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/src/db/index.ts';
import {
  candidateJobNotifications,
  candidateProfiles,
  employerOpportunities,
  serviceCategories,
  users,
} from '@/src/db/schema.ts';
import { CURRENCIES } from './currencies.ts';
import { formatGeminiError, generateKeilaJobSuggestionsWithAi } from './gemini.ts';

export type NotificationTriggerSource =
  | 'auto_keila_match'
  | 'new_vacancy_alert'
  | 'profile_update_match'
  | 'manual_refresh'
  | 'cv_dispatched';

/**
 * Deterministically parses a numeric monthly salary range in Kwanzas (AOA)
 * from a human-entered compensation string when explicit integers are omitted.
 * Returns nulls if no real numbers are present (e.g. "A combinar").
 */
export function parseSalaryRangeKzFromText(rawText: string): {
  salaryMinKz: number | null;
  salaryMaxKz: number | null;
} {
  const clean = rawText.trim();
  if (!clean) return { salaryMinKz: null, salaryMaxKz: null };

  // Detect currency unit
  let multiplier = 1;
  if (/\b(EUR|€)\b/i.test(clean)) {
    multiplier = CURRENCIES.EUR.rateToKz;
  } else if (/\b(USD|US\$|\$)\b/i.test(clean) && !/R\$/i.test(clean)) {
    multiplier = CURRENCIES.USD.rateToKz;
  } else if (/\b(BRL|R\$)\b/i.test(clean)) {
    multiplier = CURRENCIES.BRL.rateToKz;
  }

  // Match formatted amounts like 450.000, 1,200,000, 2500, 1.800
  const matches = clean.match(/\d[\d.,\s]*/g) ?? [];
  const nums: number[] = [];
  for (const m of matches) {
    const normalized = m.replace(/\s+/g, '').replace(/\./g, '').replace(/,/g, '');
    const parsed = Number(normalized);
    if (Number.isFinite(parsed) && parsed >= 50) {
      nums.push(Math.round(parsed * multiplier));
    }
  }

  if (nums.length === 0) return { salaryMinKz: null, salaryMaxKz: null };
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  return {
    salaryMinKz: minVal,
    salaryMaxKz: maxVal,
  };
}

function makeNotificationCode(): string {
  return `KEILA-SUG-${new Date().getFullYear()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}${Date.now().toString().slice(-3)}`;
}

/**
 * Evaluates active employer opportunities against a single candidate's profile
 * via IA Keila (Gemini Interactions API) and persists deduplicated suggestions
 * into `candidate_job_notifications`.
 */
export async function syncJobSuggestionsForCandidate(params: {
  candidateUserId: number;
  triggerSource: NotificationTriggerSource;
  onlyOpportunityIds?: number[];
  throwOnAiError?: boolean;
}): Promise<{
  createdCount: number;
  evaluatedCount: number;
  error: string | null;
}> {
  const profileRows = await db
    .select({
      id: candidateProfiles.id,
      userId: candidateProfiles.userId,
      fullName: users.fullName,
      desiredRole: candidateProfiles.desiredRole,
      categoryName: serviceCategories.name,
      professionalSummary: candidateProfiles.professionalSummary,
      yearsExperience: candidateProfiles.yearsExperience,
      skills: candidateProfiles.skills,
      languages: candidateProfiles.languages,
      availability: candidateProfiles.availability,
      workRegionPreference: candidateProfiles.workRegionPreference,
      province: candidateProfiles.province,
      municipality: candidateProfiles.municipality,
      keilaDispatchEnabled: candidateProfiles.keilaDispatchEnabled,
    })
    .from(candidateProfiles)
    .innerJoin(users, eq(candidateProfiles.userId, users.id))
    .innerJoin(serviceCategories, eq(candidateProfiles.primaryCategoryId, serviceCategories.id))
    .where(eq(candidateProfiles.userId, params.candidateUserId))
    .limit(1);

  const candidate = profileRows[0];
  if (!candidate || !candidate.keilaDispatchEnabled) {
    return { createdCount: 0, evaluatedCount: 0, error: null };
  }

  const activeVacancies = params.onlyOpportunityIds?.length
    ? await db
        .select()
        .from(employerOpportunities)
        .where(
          and(
            eq(employerOpportunities.isActive, true),
            inArray(employerOpportunities.id, params.onlyOpportunityIds),
          ),
        )
        .orderBy(desc(employerOpportunities.discoveredAt))
        .limit(20)
    : await db
        .select()
        .from(employerOpportunities)
        .where(eq(employerOpportunities.isActive, true))
        .orderBy(desc(employerOpportunities.discoveredAt))
        .limit(30);

  if (activeVacancies.length === 0) {
    return { createdCount: 0, evaluatedCount: 0, error: null };
  }

  const existingRows = await db
    .select({ opportunityId: candidateJobNotifications.opportunityId })
    .from(candidateJobNotifications)
    .where(eq(candidateJobNotifications.candidateProfileId, candidate.id));

  const alreadyNotified = new Set(existingRows.map((r) => r.opportunityId));

  const unseenVacancies = activeVacancies.filter((v) => {
    if (alreadyNotified.has(v.id)) return false;
    if (candidate.workRegionPreference === 'angola' && v.region !== 'angola') return false;
    if (candidate.workRegionPreference === 'diaspora' && v.region !== 'diaspora') return false;
    return true;
  });

  if (unseenVacancies.length === 0) {
    return { createdCount: 0, evaluatedCount: 0, error: null };
  }

  try {
    const decisions = await generateKeilaJobSuggestionsWithAi({
      candidate: {
        fullName: candidate.fullName,
        desiredRole: candidate.desiredRole,
        categoryName: candidate.categoryName,
        professionalSummary: candidate.professionalSummary,
        yearsExperience: candidate.yearsExperience,
        skills: candidate.skills,
        languages: candidate.languages,
        availability: candidate.availability,
        workRegionPreference: candidate.workRegionPreference,
        province: candidate.province,
        municipality: candidate.municipality,
      },
      vacancies: unseenVacancies.slice(0, 12).map((v) => ({
        id: v.id,
        companyName: v.companyName,
        sector: v.sector,
        roleOrServiceNeed: v.roleOrServiceNeed,
        categorySlug: v.categorySlug,
        region: v.region,
        locationLabel: v.locationLabel,
        workMode: v.workMode,
        estimatedCompensation: v.estimatedCompensation,
        summary: v.summary,
      })),
    });

    const qualifying = decisions
      .filter((d) => d.shouldNotify && d.matchScore >= 55)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 6);

    let createdCount = 0;
    for (const suggestion of qualifying) {
      if (alreadyNotified.has(suggestion.opportunityId)) continue;
      alreadyNotified.add(suggestion.opportunityId);

      await db.insert(candidateJobNotifications).values({
        notificationCode: makeNotificationCode(),
        candidateProfileId: candidate.id,
        candidateUserId: candidate.userId,
        opportunityId: suggestion.opportunityId,
        matchScore: suggestion.matchScore,
        keilaTitle: suggestion.keilaTitle,
        keilaMessage: suggestion.keilaMessage,
        matchHighlights: suggestion.matchHighlights,
        triggerSource: params.triggerSource,
        candidateStatus: 'suggested',
        isRead: false,
      });
      createdCount += 1;
    }

    return {
      createdCount,
      evaluatedCount: Math.min(unseenVacancies.length, 12),
      error: null,
    };
  } catch (err) {
    const friendly = formatGeminiError(err);
    if (params.throwOnAiError) {
      throw new Error(friendly);
    }
    console.warn(`Automatic IA Keila job suggestion sync deferred: ${friendly}`);
    return { createdCount: 0, evaluatedCount: 0, error: friendly };
  }
}

/**
 * Automatically evaluates newly published/discovered job vacancies against all active
 * registered candidates with `keilaDispatchEnabled = true`, sending real persisted
 * IA Keila notifications whenever a vacancy matches a candidate's profile.
 */
export async function notifyMatchingCandidatesForNewVacancies(
  opportunityIds: number[],
  triggerSource: NotificationTriggerSource = 'new_vacancy_alert',
): Promise<{ totalNotificationsCreated: number; candidatesEvaluated: number }> {
  if (opportunityIds.length === 0) {
    return { totalNotificationsCreated: 0, candidatesEvaluated: 0 };
  }

  const readyCandidates = await db
    .select({
      userId: candidateProfiles.userId,
    })
    .from(candidateProfiles)
    .innerJoin(users, eq(candidateProfiles.userId, users.id))
    .where(
      and(
        eq(candidateProfiles.keilaDispatchEnabled, true),
        eq(users.isBlocked, false),
      ),
    )
    .limit(15);

  let totalNotificationsCreated = 0;
  let candidatesEvaluated = 0;

  for (const row of readyCandidates) {
    const result = await syncJobSuggestionsForCandidate({
      candidateUserId: row.userId,
      triggerSource,
      onlyOpportunityIds: opportunityIds,
      throwOnAiError: false,
    });
    if (result.evaluatedCount > 0) candidatesEvaluated += 1;
    totalNotificationsCreated += result.createdCount;
  }

  return { totalNotificationsCreated, candidatesEvaluated };
}

/**
 * Upgrades or creates a candidate notification whenever IA Keila formally dispatches
 * the candidate's CV to an employer vacancy.
 */
export async function recordKeilaCvDispatchedNotification(params: {
  candidateProfileId: number;
  candidateUserId: number;
  opportunityId: number;
  companyName: string;
  roleOrServiceNeed: string;
  matchScore: number;
  matchReason: string;
}): Promise<void> {
  try {
    const existing = await db
      .select({ id: candidateJobNotifications.id })
      .from(candidateJobNotifications)
      .where(
        and(
          eq(candidateJobNotifications.candidateProfileId, params.candidateProfileId),
          eq(candidateJobNotifications.opportunityId, params.opportunityId),
        ),
      )
      .limit(1);

    const title = `CV enviado pela IA Keila para ${params.companyName}`;
    const message = `A IA Keila concluiu a análise (${params.matchScore}% de compatibilidade) e encaminhou oficialmente o seu currículo para "${params.roleOrServiceNeed}" na ${params.companyName}.`;

    if (existing[0]) {
      await db
        .update(candidateJobNotifications)
        .set({
          matchScore: params.matchScore,
          keilaTitle: title,
          keilaMessage: message,
          matchHighlights: params.matchReason.slice(0, 220),
          candidateStatus: 'cv_sent',
          isRead: false,
          readAt: null,
        })
        .where(eq(candidateJobNotifications.id, existing[0].id));
    } else {
      await db.insert(candidateJobNotifications).values({
        notificationCode: makeNotificationCode(),
        candidateProfileId: params.candidateProfileId,
        candidateUserId: params.candidateUserId,
        opportunityId: params.opportunityId,
        matchScore: params.matchScore,
        keilaTitle: title,
        keilaMessage: message,
        matchHighlights: params.matchReason.slice(0, 220),
        triggerSource: 'cv_dispatched',
        candidateStatus: 'cv_sent',
        isRead: false,
      });
    }
  } catch (err) {
    console.warn('Failed to record CV dispatch notification:', err);
  }
}
