import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { db } from '@/src/db/index.ts';
import {
  contracts,
  platformSettings,
  portfolioItems,
  professionals,
  reviews,
  serviceCategories,
  serviceRequests,
  services,
  sponsoredAds,
  users,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

export async function GET(req: NextRequest) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') ?? '').trim();
    const categorySlug = (searchParams.get('category') ?? '').trim();
    const region = (searchParams.get('region') ?? 'all').trim(); // 'all' | 'angola' | 'diaspora'
    const province = (searchParams.get('province') ?? '').trim();
    const municipality = (searchParams.get('municipality') ?? '').trim();
    const verifiedOnly = searchParams.get('verifiedOnly') === 'true';

    const categories = await db
      .select()
      .from(serviceCategories)
      .orderBy(serviceCategories.id);

    const conditions = [eq(users.isBlocked, false)];

    if (categorySlug && categorySlug !== 'all') {
      const matchedCat = categories.find((c) => c.slug === categorySlug);
      if (matchedCat) {
        conditions.push(eq(professionals.primaryCategoryId, matchedCat.id));
      }
    }
    if (region === 'angola') {
      conditions.push(eq(professionals.country, 'Angola'));
    } else if (region === 'diaspora') {
      conditions.push(ne(professionals.country, 'Angola'));
    }
    if (province && province !== 'all') {
      conditions.push(eq(professionals.province, province));
    }
    if (municipality && municipality !== 'all') {
      conditions.push(eq(professionals.municipality, municipality));
    }
    if (verifiedOnly) {
      conditions.push(eq(professionals.verificationStatus, 'verified'));
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(professionals.businessName, pattern),
          ilike(professionals.headline, pattern),
          ilike(professionals.bio, pattern),
          ilike(professionals.country, pattern),
          ilike(professionals.municipality, pattern),
          ilike(professionals.province, pattern),
        )!,
      );
    }

    const proRows = await db
      .select({
        id: professionals.id,
        userId: professionals.userId,
        businessName: professionals.businessName,
        headline: professionals.headline,
        bio: professionals.bio,
        primaryCategoryId: professionals.primaryCategoryId,
        categoryName: serviceCategories.name,
        categorySlug: serviceCategories.slug,
        country: professionals.country,
        province: professionals.province,
        municipality: professionals.municipality,
        address: professionals.address,
        servesDiaspora: professionals.servesDiaspora,
        yearsExperience: professionals.yearsExperience,
        verificationStatus: professionals.verificationStatus,
        planTier: professionals.planTier,
        isFeatured: professionals.isFeatured,
        ratingAvg: professionals.ratingAvg,
        ratingCount: professionals.ratingCount,
        completedContracts: professionals.completedContracts,
        coverImageUrl: professionals.coverImageUrl,
        ownerName: users.fullName,
      })
      .from(professionals)
      .innerJoin(users, eq(professionals.userId, users.id))
      .innerJoin(
        serviceCategories,
        eq(professionals.primaryCategoryId, serviceCategories.id),
      )
      .where(and(...conditions))
      .orderBy(desc(professionals.isFeatured), desc(professionals.ratingAvg), desc(professionals.completedContracts));

    const allServices = await db
      .select()
      .from(services)
      .where(eq(services.isActive, true))
      .orderBy(services.basePriceKz);

    const allPortfolio = await db
      .select()
      .from(portfolioItems)
      .orderBy(desc(portfolioItems.createdAt));

    const allReviews = await db
      .select({
        id: reviews.id,
        professionalId: reviews.professionalId,
        rating: reviews.rating,
        punctualityRating: reviews.punctualityRating,
        qualityRating: reviews.qualityRating,
        comment: reviews.comment,
        createdAt: reviews.createdAt,
        reviewerName: users.fullName,
        contractCode: contracts.contractCode,
        serviceTitle: serviceRequests.title,
      })
      .from(reviews)
      .innerJoin(users, eq(reviews.reviewerUserId, users.id))
      .leftJoin(contracts, eq(reviews.contractId, contracts.id))
      .leftJoin(serviceRequests, eq(contracts.requestId, serviceRequests.id))
      .orderBy(desc(reviews.createdAt));

    const enrichedProfessionals = proRows.map((pro) => {
      const proServices = allServices.filter((s) => s.professionalId === pro.id);
      const minPriceKz = proServices.length > 0 ? Math.min(...proServices.map((s) => s.basePriceKz)) : null;
      return {
        ...pro,
        minPriceKz,
        services: proServices,
        portfolio: allPortfolio.filter((p) => p.professionalId === pro.id),
        reviews: allReviews.filter((r) => r.professionalId === pro.id).slice(0, 100),
      };
    });

    const adsConditions = [eq(sponsoredAds.isActive, true)];
    if (province && province !== 'all') {
      adsConditions.push(eq(sponsoredAds.province, province));
    }

    const activeAds = await db
      .select({
        id: sponsoredAds.id,
        professionalId: sponsoredAds.professionalId,
        title: sponsoredAds.title,
        tagline: sponsoredAds.tagline,
        province: sponsoredAds.province,
        categorySlug: sponsoredAds.categorySlug,
        businessName: professionals.businessName,
      })
      .from(sponsoredAds)
      .leftJoin(professionals, eq(sponsoredAds.professionalId, professionals.id))
      .where(and(...adsConditions))
      .orderBy(desc(sponsoredAds.dailyBudgetKz))
      .limit(3);

    const [statsRow] = await db
      .select({
        verifiedPros: sql<number>`count(*) filter (where ${professionals.verificationStatus} = 'verified')::int`,
        diasporaPros: sql<number>`count(*) filter (where ${professionals.country} <> 'Angola')::int`,
        totalCompleted: sql<number>`coalesce(sum(${professionals.completedContracts}), 0)::int`,
      })
      .from(professionals);

    const [openReqRow] = await db
      .select({
        openRequests: sql<number>`count(*) filter (where ${serviceRequests.status} in ('open', 'proposals_received'))::int`,
      })
      .from(serviceRequests);

    const settingsRows = await db.select().from(platformSettings);
    const settingsMap = new Map(settingsRows.map((s) => [s.key, s.value]));

    return NextResponse.json({
      categories,
      professionals: enrichedProfessionals,
      sponsoredAds: activeAds,
      summary: {
        verifiedPros: statsRow?.verifiedPros ?? 0,
        diasporaPros: statsRow?.diasporaPros ?? 0,
        totalCompletedContracts: statsRow?.totalCompleted ?? 0,
        openRequests: openReqRow?.openRequests ?? 0,
        categoriesCount: categories.length,
      },
      platformRates: {
        defaultCommissionBps: Number(settingsMap.get('default_commission_bps') ?? 1000),
        proCommissionBps: Number(settingsMap.get('pro_commission_bps') ?? 600),
        enterpriseCommissionBps: Number(settingsMap.get('enterprise_commission_bps') ?? 400),
        profileBoostPriceKz: Number(settingsMap.get('profile_boost_price_kz') ?? 12000),
        defaultLeadFeeKz: Number(settingsMap.get('default_lead_fee_kz') ?? 1500),
      },
    });
  } catch (error) {
    console.error('Marketplace query error:', error);
    return NextResponse.json(
      { error: 'Não foi possível carregar os profissionais. Tente novamente.' },
      { status: 500 },
    );
  }
}
