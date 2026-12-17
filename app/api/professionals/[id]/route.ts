import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/src/db/index.ts';
import {
  contracts,
  portfolioItems,
  professionals,
  reviews,
  serviceCategories,
  serviceRequests,
  services,
  users,
} from '@/src/db/schema.ts';
import { requireActivePlatformMember } from '@/src/lib/auth-server.ts';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { ctx, errorStatus, errorMessage } = await requireActivePlatformMember(req);
  if (!ctx) {
    return NextResponse.json({ error: errorMessage }, { status: errorStatus ?? 401 });
  }

  try {
    const { id } = await context.params;
    const proId = Number(id);
    if (!Number.isInteger(proId) || proId <= 0) {
      return NextResponse.json({ error: 'Identificador inválido.' }, { status: 400 });
    }

    const rows = await db
      .select({
        id: professionals.id,
        userId: professionals.userId,
        businessName: professionals.businessName,
        headline: professionals.headline,
        bio: professionals.bio,
        primaryCategoryId: professionals.primaryCategoryId,
        categoryName: serviceCategories.name,
        categorySlug: serviceCategories.slug,
        province: professionals.province,
        municipality: professionals.municipality,
        address: professionals.address,
        yearsExperience: professionals.yearsExperience,
        verificationStatus: professionals.verificationStatus,
        planTier: professionals.planTier,
        isFeatured: professionals.isFeatured,
        ratingAvg: professionals.ratingAvg,
        ratingCount: professionals.ratingCount,
        completedContracts: professionals.completedContracts,
        coverImageUrl: professionals.coverImageUrl,
        ownerName: users.fullName,
        isBlocked: users.isBlocked,
      })
      .from(professionals)
      .innerJoin(users, eq(professionals.userId, users.id))
      .innerJoin(
        serviceCategories,
        eq(professionals.primaryCategoryId, serviceCategories.id),
      )
      .where(eq(professionals.id, proId))
      .limit(1);

    const pro = rows[0];
    if (!pro || pro.isBlocked) {
      return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 });
    }

    const proServices = await db
      .select()
      .from(services)
      .where(eq(services.professionalId, proId))
      .orderBy(services.basePriceKz);

    const proPortfolio = await db
      .select()
      .from(portfolioItems)
      .where(eq(portfolioItems.professionalId, proId))
      .orderBy(desc(portfolioItems.createdAt));

    const proReviews = await db
      .select({
        id: reviews.id,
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
      .where(eq(reviews.professionalId, proId))
      .orderBy(desc(reviews.createdAt));

    return NextResponse.json({
      professional: {
        ...pro,
        services: proServices,
        portfolio: proPortfolio,
        reviews: proReviews,
      },
    });
  } catch (error) {
    console.error('GET /api/professionals/[id] failed:', error);
    return NextResponse.json(
      { error: 'Erro ao carregar detalhes do profissional.' },
      { status: 500 },
    );
  }
}
