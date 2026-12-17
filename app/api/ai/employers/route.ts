import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/src/db/index.ts';
import {
  employerApplications,
  employerOpportunities,
  platformSettings,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';
import {
  discoverEmployerCompaniesWithSearch,
  formatGeminiError,
  type DiscoveredEmployerOpportunity,
} from '@/src/lib/gemini.ts';
import { SALARY_BAND_OPTIONS } from '@/src/lib/locations.ts';
import {
  notifyMatchingCandidatesForNewVacancies,
  parseSalaryRangeKzFromText,
} from '@/src/lib/keila-notifications.ts';

const AUTO_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const AUTO_SCAN_FAILURE_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
let inFlightAutoScan: Promise<{ insertedCount: number; error: string | null }> | null = null;
let lastAutoScanFailedAt = 0;

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('scan_now'),
    region: z.enum(['all', 'angola', 'diaspora']).default('all'),
    categorySlug: z.string().max(40).default('all'),
    workMode: z.enum(['all', 'remoto', 'hibrido', 'presencial']).default('all'),
    focusQuery: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal('apply'),
    opportunityId: z.number().int().positive(),
    pitchMessage: z.string().min(20).max(1500),
  }),
  z.object({
    action: z.literal('toggle_auto_scan'),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal('create_manual_vacancy'),
    companyName: z.string().trim().min(2).max(120),
    sector: z.string().trim().min(2).max(80),
    roleOrServiceNeed: z.string().trim().min(3).max(140),
    categorySlug: z
      .enum([
        'eletricistas',
        'canalizadores',
        'designers',
        'fotografos',
        'tradutores',
        'consultores',
        'mecanicos',
        'empresas',
      ])
      .default('empresas'),
    region: z.enum(['angola', 'diaspora']).default('angola'),
    locationLabel: z.string().trim().min(2).max(90),
    contractType: z
      .enum(['emprego_tecnico', 'contrato_fornecedor', 'projeto_remoto', 'bolsa_prestadores'])
      .default('emprego_tecnico'),
    workMode: z.enum(['remoto', 'hibrido', 'presencial']).default('presencial'),
    salaryMinKz: z.number().int().min(0).max(100000000).nullable().optional(),
    salaryMaxKz: z.number().int().min(0).max(100000000).nullable().optional(),
    estimatedCompensation: z.string().trim().min(2).max(90),
    summary: z.string().trim().min(15).max(600),
    sourceUrl: z.string().trim().max(300).optional(),
  }),
]);

function matchesSalaryFilter(
  rowMinKz: number | null,
  rowMaxKz: number | null,
  salaryBand: string,
  customMinKz: number | null,
  customMaxKz: number | null,
): boolean {
  let targetMin = customMinKz;
  let targetMax = customMaxKz;

  if (salaryBand && salaryBand !== 'all') {
    const preset = SALARY_BAND_OPTIONS.find((b) => b.id === salaryBand);
    if (preset) {
      if (preset.minKz !== null) targetMin = targetMin !== null ? Math.max(targetMin, preset.minKz) : preset.minKz;
      if (preset.maxKz !== null) targetMax = targetMax !== null ? Math.min(targetMax, preset.maxKz) : preset.maxKz;
    }
  }

  if (targetMin === null && targetMax === null) return true;

  const low = rowMinKz ?? rowMaxKz;
  const high = rowMaxKz ?? rowMinKz;
  if (low === null || high === null) return false;

  if (targetMin !== null && high < targetMin) return false;
  if (targetMax !== null && low > targetMax) return false;
  return true;
}

async function persistDiscoveredOpportunities(
  items: DiscoveredEmployerOpportunity[],
  discoveryMode: 'auto_publish_scan' | 'manual_scan',
): Promise<{ insertedCount: number; insertedIds: number[] }> {
  const existingRows = await db
    .select({
      companyName: employerOpportunities.companyName,
      roleOrServiceNeed: employerOpportunities.roleOrServiceNeed,
    })
    .from(employerOpportunities)
    .limit(200);

  const existingKeys = new Set(
    existingRows.map(
      (r) => `${r.companyName.toLowerCase().trim()}::${r.roleOrServiceNeed.toLowerCase().trim()}`,
    ),
  );

  const insertedIds: number[] = [];
  for (const item of items) {
    const key = `${item.companyName.toLowerCase().trim()}::${item.roleOrServiceNeed.toLowerCase().trim()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    const parsedFallback =
      item.salaryMinKz === null && item.salaryMaxKz === null
        ? parseSalaryRangeKzFromText(item.estimatedCompensation)
        : { salaryMinKz: item.salaryMinKz, salaryMaxKz: item.salaryMaxKz };

    const code = `EMP-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Date.now().toString().slice(-2)}`;
    const inserted = await db
      .insert(employerOpportunities)
      .values({
        opportunityCode: code,
        companyName: item.companyName,
        sector: item.sector,
        roleOrServiceNeed: item.roleOrServiceNeed,
        categorySlug: item.categorySlug,
        region: item.region,
        locationLabel: item.locationLabel,
        contractType: item.contractType,
        workMode: item.workMode,
        salaryMinKz: parsedFallback.salaryMinKz,
        salaryMaxKz: parsedFallback.salaryMaxKz,
        estimatedCompensation: item.estimatedCompensation,
        summary: item.summary,
        sourceUrl: item.sourceUrl,
        sourceTitle: item.sourceTitle,
        discoveryMode,
        isActive: true,
      })
      .returning({ id: employerOpportunities.id });
    if (inserted[0]) {
      insertedIds.push(inserted[0].id);
    }
  }

  return { insertedCount: insertedIds.length, insertedIds };
}

async function upsertPlatformSetting(key: string, value: string): Promise<void> {
  await db
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

async function runAutoPublishEmployerScan(): Promise<{
  insertedCount: number;
  error: string | null;
}> {
  if (inFlightAutoScan) return inFlightAutoScan;
  if (lastAutoScanFailedAt && Date.now() - lastAutoScanFailedAt < AUTO_SCAN_FAILURE_COOLDOWN_MS) {
    return { insertedCount: 0, error: null };
  }

  inFlightAutoScan = (async () => {
    try {
      const { opportunities } = await discoverEmployerCompaniesWithSearch({
        region: 'all',
      });
      const { insertedCount, insertedIds } = await persistDiscoveredOpportunities(
        opportunities,
        'auto_publish_scan',
      );
      lastAutoScanFailedAt = 0;
      await upsertPlatformSetting('last_employer_auto_scan_at', new Date().toISOString());
      if (insertedIds.length > 0) {
        void notifyMatchingCandidatesForNewVacancies(insertedIds, 'new_vacancy_alert').catch(
          (err) => console.warn('Background candidate vacancy notification failed:', err),
        );
      }
      return { insertedCount, error: null };
    } catch (err) {
      lastAutoScanFailedAt = Date.now();
      const friendlyMessage = formatGeminiError(err);
      console.warn(`Automatic post-publish employer AI scan deferred: ${friendlyMessage}`);
      return {
        insertedCount: 0,
        error: friendlyMessage,
      };
    } finally {
      inFlightAutoScan = null;
    }
  })();

  return inFlightAutoScan;
}

export async function GET(req: NextRequest) {
  const { ctx: authCtx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!authCtx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const regionFilter = req.nextUrl.searchParams.get('region') || 'all';
    const categoryFilter = req.nextUrl.searchParams.get('category') || 'all';
    const workModeFilter = req.nextUrl.searchParams.get('workMode') || 'all';
    const salaryBandFilter = req.nextUrl.searchParams.get('salaryBand') || 'all';
    const rawSalaryMin = req.nextUrl.searchParams.get('salaryMin');
    const rawSalaryMax = req.nextUrl.searchParams.get('salaryMax');
    const customSalaryMin =
      rawSalaryMin && Number.isFinite(Number(rawSalaryMin)) && Number(rawSalaryMin) >= 0
        ? Math.round(Number(rawSalaryMin))
        : null;
    const customSalaryMax =
      rawSalaryMax && Number.isFinite(Number(rawSalaryMax)) && Number(rawSalaryMax) > 0
        ? Math.round(Number(rawSalaryMax))
        : null;
    const skipAuto = req.nextUrl.searchParams.get('skipAuto') === 'true';

    const settingsRows = await db.select().from(platformSettings);
    const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));

    const autoScanEnabled = (settingsMap.get('employer_auto_scan_enabled') ?? 'false') === 'true';
    const lastScanIso = settingsMap.get('last_employer_auto_scan_at') ?? null;

    let currentRows = await db
      .select()
      .from(employerOpportunities)
      .where(eq(employerOpportunities.isActive, true))
      .orderBy(desc(employerOpportunities.discoveredAt))
      .limit(60);

    let autoTriggeredNow = false;
    let scanError: string | null = null;

    // Automatically search real employer companies as soon as the platform is published / first opened
    // or whenever the 24h auto-refresh window elapses.
    const isStale =
      !lastScanIso || Date.now() - new Date(lastScanIso).getTime() > AUTO_SCAN_INTERVAL_MS;

    if (!skipAuto && autoScanEnabled && (currentRows.length === 0 || isStale)) {
      autoTriggeredNow = true;
      const scanResult = await runAutoPublishEmployerScan();
      scanError = scanResult.error;
      if (scanResult.insertedCount > 0 || currentRows.length === 0) {
        currentRows = await db
          .select()
          .from(employerOpportunities)
          .where(eq(employerOpportunities.isActive, true))
          .orderBy(desc(employerOpportunities.discoveredAt))
          .limit(60);
      }
    }

    const filtered = currentRows.filter((row) => {
      if (regionFilter !== 'all' && row.region !== regionFilter) return false;
      if (categoryFilter !== 'all' && row.categorySlug !== categoryFilter) return false;
      if (workModeFilter !== 'all' && row.workMode !== workModeFilter) return false;
      if (
        !matchesSalaryFilter(
          row.salaryMinKz,
          row.salaryMaxKz,
          salaryBandFilter,
          customSalaryMin,
          customSalaryMax,
        )
      ) {
        return false;
      }
      return true;
    });

    const ids = filtered.map((r) => r.id);
    const apps = ids.length
      ? await db
          .select()
          .from(employerApplications)
          .where(inArray(employerApplications.opportunityId, ids))
      : [];

    const appCountMap = new Map<number, number>();
    const myAppMap = new Map<number, { id: number; status: string; createdAt: Date }>();

    for (const app of apps) {
      appCountMap.set(app.opportunityId, (appCountMap.get(app.opportunityId) ?? 0) + 1);
      if (authCtx && app.applicantUserId === authCtx.user.id) {
        myAppMap.set(app.opportunityId, {
          id: app.id,
          status: app.status,
          createdAt: app.createdAt,
        });
      }
    }

    const latestSetting = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'last_employer_auto_scan_at'))
      .limit(1);

    const enriched = filtered.map((opp) => ({
      ...opp,
      applicationsCount: appCountMap.get(opp.id) ?? 0,
      myApplication: myAppMap.get(opp.id) ?? null,
    }));

    return NextResponse.json({
      opportunities: enriched,
      summary: {
        totalActive: currentRows.length,
        filteredCount: enriched.length,
        angolaCount: currentRows.filter((r) => r.region === 'angola').length,
        diasporaCount: currentRows.filter((r) => r.region === 'diaspora').length,
        remotoCount: currentRows.filter((r) => r.workMode === 'remoto').length,
        hibridoCount: currentRows.filter((r) => r.workMode === 'hibrido').length,
        presencialCount: currentRows.filter((r) => r.workMode === 'presencial').length,
        myApplicationsCount: authCtx
          ? apps.filter((a) => a.applicantUserId === authCtx.user.id).length
          : 0,
      },
      autoScan: {
        enabled: autoScanEnabled,
        lastScanAt: latestSetting[0]?.value ?? lastScanIso,
        autoTriggeredNow,
        scanError,
      },
    });
  } catch (error) {
    console.error('GET /api/ai/employers failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar empresas empregadoras descobertas pela IA.' },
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
        { error: 'Dados inválidos para o Radar de Empresas Empregadoras.' },
        { status: 400 },
      );
    }

    if (parsed.data.action === 'toggle_auto_scan') {
      if (ctx.user.role !== 'admin') {
        return NextResponse.json(
          { error: 'Apenas administradores podem alterar a agenda automática.' },
          { status: 403 },
        );
      }
      await upsertPlatformSetting(
        'employer_auto_scan_enabled',
        parsed.data.enabled ? 'true' : 'false',
      );
      return NextResponse.json({ enabled: parsed.data.enabled });
    }

    if (parsed.data.action === 'create_manual_vacancy') {
      if (ctx.user.role !== 'admin') {
        return NextResponse.json(
          { error: 'Apenas administradores podem registar vagas de empresas parceiras.' },
          { status: 403 },
        );
      }

      let validSourceUrl: string | null = null;
      if (parsed.data.sourceUrl) {
        try {
          const u = new URL(parsed.data.sourceUrl);
          if (u.protocol === 'https:' || u.protocol === 'http:') {
            validSourceUrl = u.toString();
          }
        } catch {
          validSourceUrl = null;
        }
      }

      const code = `VAGA-${new Date().getFullYear()}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}${Date.now().toString().slice(-2)}`;

      const parsedSalary =
        parsed.data.salaryMinKz != null || parsed.data.salaryMaxKz != null
          ? {
              salaryMinKz: parsed.data.salaryMinKz ?? parsed.data.salaryMaxKz ?? null,
              salaryMaxKz:
                parsed.data.salaryMaxKz != null
                  ? Math.max(parsed.data.salaryMinKz ?? 0, parsed.data.salaryMaxKz)
                  : parsed.data.salaryMinKz ?? null,
            }
          : parseSalaryRangeKzFromText(parsed.data.estimatedCompensation);

      const inserted = await db
        .insert(employerOpportunities)
        .values({
          opportunityCode: code,
          companyName: parsed.data.companyName,
          sector: parsed.data.sector,
          roleOrServiceNeed: parsed.data.roleOrServiceNeed,
          categorySlug: parsed.data.categorySlug,
          region: parsed.data.region,
          locationLabel: parsed.data.locationLabel,
          contractType: parsed.data.contractType,
          workMode: parsed.data.workMode,
          salaryMinKz: parsedSalary.salaryMinKz,
          salaryMaxKz: parsedSalary.salaryMaxKz,
          estimatedCompensation: parsed.data.estimatedCompensation,
          summary: parsed.data.summary,
          sourceUrl: validSourceUrl,
          sourceTitle: parsed.data.companyName,
          discoveryMode: 'manual_scan',
          isActive: true,
        })
        .returning();

      let candidateNotificationsCreated = 0;
      if (inserted[0]) {
        const notifyRes = await notifyMatchingCandidatesForNewVacancies(
          [inserted[0].id],
          'new_vacancy_alert',
        );
        candidateNotificationsCreated = notifyRes.totalNotificationsCreated;
      }

      return NextResponse.json(
        { opportunity: inserted[0], candidateNotificationsCreated },
        { status: 201 },
      );
    }

    if (parsed.data.action === 'apply') {
      const oppRows = await db
        .select()
        .from(employerOpportunities)
        .where(eq(employerOpportunities.id, parsed.data.opportunityId))
        .limit(1);

      if (!oppRows[0]) {
        return NextResponse.json({ error: 'Oportunidade empresarial não encontrada.' }, { status: 404 });
      }

      const existingApp = await db
        .select()
        .from(employerApplications)
        .where(
          and(
            eq(employerApplications.opportunityId, parsed.data.opportunityId),
            eq(employerApplications.applicantUserId, ctx.user.id),
          ),
        )
        .limit(1);

      if (existingApp[0]) {
        return NextResponse.json(
          { error: 'Já submeteu a sua candidatura para esta empresa empregadora.' },
          { status: 409 },
        );
      }

      const created = await db
        .insert(employerApplications)
        .values({
          opportunityId: parsed.data.opportunityId,
          applicantUserId: ctx.user.id,
          professionalId: ctx.professional?.id ?? null,
          pitchMessage: parsed.data.pitchMessage.trim(),
          status: 'submitted',
        })
        .returning();

      return NextResponse.json({ application: created[0] }, { status: 201 });
    }

    // action === 'scan_now': live Gemini + Google Search Grounding scan
    const { opportunities, sources } = await discoverEmployerCompaniesWithSearch({
      region: parsed.data.region,
      categorySlug: parsed.data.categorySlug,
      workMode: parsed.data.workMode,
      focusQuery: parsed.data.focusQuery,
    });

    const { insertedCount, insertedIds } = await persistDiscoveredOpportunities(
      opportunities,
      'manual_scan',
    );
    await upsertPlatformSetting('last_employer_auto_scan_at', new Date().toISOString());

    let candidateNotificationsCreated = 0;
    if (insertedIds.length > 0) {
      const notifyRes = await notifyMatchingCandidatesForNewVacancies(
        insertedIds,
        'new_vacancy_alert',
      );
      candidateNotificationsCreated = notifyRes.totalNotificationsCreated;
    }

    return NextResponse.json(
      {
        insertedCount,
        discoveredTotal: opportunities.length,
        sourcesCount: sources.length,
        candidateNotificationsCreated,
      },
      { status: 201 },
    );
  } catch (error) {
    const message = formatGeminiError(error);
    console.warn(`POST /api/ai/employers failed: ${message}`);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
