import type { Prisma } from '@prisma/client';
import { CHECK_IN_RADIUS_M } from './scoring/distance';
import { calculateTripickScore } from './scoring/ranking';
import { reviewWeight, REVIEW_FULL_WEIGHT_COMPLETION } from './scoring/reviews';

/** 앱 utils/courseMetrics.ts의 MIN_VERIFIED_PERFORMERS와 같은 값 */
const MIN_VERIFIED_PERFORMERS = 5;

// 목록은 집계된 조회자 수만 받고, 상세 조회에서만 개별 사용자 ID를 읽는다.
export const courseListInclude = {
  spots: { orderBy: { order: 'asc' as const } },
  reviews: { select: { userId: true, rating: true } },
  traces: {
    select: {
      userId: true,
      checkIns: { select: { spotId: true, isManual: true, rating: true, distanceMeters: true } },
    },
  },
} satisfies Prisma.CourseInclude;
export const courseDetailInclude = {
  ...courseListInclude,
  views: { select: { userId: true } },
} satisfies Prisma.CourseInclude;

type CourseWithData = Prisma.CourseGetPayload<{ include: typeof courseDetailInclude }>;
export type CourseDto = ReturnType<typeof toCourseDto>;

export function toCourseDto(course: CourseWithData | (Omit<CourseWithData, 'views'> & { viewerCount: number })) {
  // 제작자 본인의 수행 기록·리뷰는 공개 지표와 점수에 넣지 않는다 (걸어 볼 수는 있다).
  const isCreator = (userId: string) => course.creatorId != null && userId === course.creatorId;
  const publicTraces = course.traces.filter((trace) => !isCreator(trace.userId));
  const publicReviews = course.reviews.filter((review) => !isCreator(review.userId));

  const verifiedSpotCountByUser = new Map<string, number>();
  for (const trace of publicTraces) {
    const verifiedSpotIds = new Set(
      trace.checkIns.filter((checkIn) => !checkIn.isManual).map((checkIn) => checkIn.spotId),
    );
    verifiedSpotCountByUser.set(trace.userId, verifiedSpotIds.size);
  }
  const startedCount = [...verifiedSpotCountByUser.values()].filter((count) => count > 0).length;
  const completedCount = [...verifiedSpotCountByUser.values()].filter(
    (count) => course.spots.length > 0 && count === course.spots.length,
  ).length;
  const completionRate = startedCount > 0 ? Math.round((completedCount / startedCount) * 100) : 0;

  const weightedReviews = publicReviews.map((review) => ({
    rating: review.rating,
    ...reviewWeight(verifiedSpotCountByUser.get(review.userId) ?? 0, course.spots.length, false),
  }));
  const weightSum = weightedReviews.reduce((sum, review) => sum + review.weight, 0);
  const averageRating =
    weightSum > 0
      ? Math.round((weightedReviews.reduce((sum, review) => sum + review.rating * review.weight, 0) / weightSum) * 10) / 10
      : 0;
  const performers = startedCount;
  // 스팟별 GPS 검증 체크인 수 (트레이스당 스팟 1회 유니크 → 체크인 수 = 검증한 사람 수)
  // + 검증된 방문자의 스팟 별점 집계 (체험 모드 isManual 별점은 집계 제외)
  const verifiedCheckInCountBySpot = new Map<string, number>();
  const ratingsBySpot = new Map<string, number[]>();
  for (const trace of publicTraces) {
    for (const checkIn of trace.checkIns) {
      if (!checkIn.isManual) {
        verifiedCheckInCountBySpot.set(
          checkIn.spotId,
          (verifiedCheckInCountBySpot.get(checkIn.spotId) ?? 0) + 1,
        );
        if (checkIn.rating != null) {
          const list = ratingsBySpot.get(checkIn.spotId) ?? [];
          list.push(checkIn.rating);
          ratingsBySpot.set(checkIn.spotId, list);
        }
      }
    }
  }
  const tripickScore = calculateTripickScore(
    completionRate,
    averageRating,
    performers,
    course.spots,
    verifiedCheckInCountBySpot,
  );
  const verifiedReviewCount = weightedReviews.filter(
    (review) => review.weight > 0 && review.completionRate >= REVIEW_FULL_WEIGHT_COMPLETION,
  ).length;
  const countedReviewCount = weightedReviews.filter((review) => review.weight > 0).length;
  const verifiedCheckIns = publicTraces.flatMap((trace) => trace.checkIns).filter(
    (checkIn) => !checkIn.isManual,
  );
  const trustedCheckInCount = verifiedCheckIns.filter(
    (checkIn) => checkIn.distanceMeters != null && checkIn.distanceMeters <= CHECK_IN_RADIUS_M,
  ).length;
  const qualityFields = course.spots.flatMap((spot) => [
    spot.lat != null && spot.lng != null,
    Boolean(spot.address),
    Boolean(spot.imageUrl),
    Boolean(spot.contentId),
    Boolean(spot.category),
  ]);
  const filledQualityFields = qualityFields.filter(Boolean).length;

  return {
    id: course.id,
    title: course.title,
    area: course.area,
    theme: course.theme,
    distance: course.distance,
    transport: course.transport ?? undefined,
    recommendationReasons: course.recommendationReasons,
    spotCount: course.spots.length,
    completionRate,
    averageRating,
    performers,
    /** 상세를 본 고유 사용자 수 (제작자 제외) — 점수·수행자 수가 같을 때 정렬 기준 */
    viewerCount: 'viewerCount' in course
      ? course.viewerCount
      : course.views.filter((view) => !isCreator(view.userId)).length,
    /** 앱 isVerifiedCourse와 같은 기준: 수행자 5명 이상 + 평점 있음 */
    isVerified: performers >= MIN_VERIFIED_PERFORMERS && averageRating > 0,
    tripickScore,
    trustMetrics: {
      startedCount,
      completedCount,
      reviewCount: countedReviewCount,
      verifiedReviewCount,
      checkInCount: verifiedCheckIns.length,
      verifiedCheckInCount: trustedCheckInCount,
      qualityFieldCount: qualityFields.length,
      filledQualityFieldCount: filledQualityFields,
    },
    spots: course.spots.map((spot) => {
      const ratings = ratingsBySpot.get(spot.id) ?? [];
      const ratingAvg =
        ratings.length > 0
          ? Number((ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(1))
          : undefined;
      return {
        id: spot.id,
        name: spot.name,
        category: spot.category ?? undefined,
        lat: spot.lat ?? undefined,
        lng: spot.lng ?? undefined,
        address: spot.address ?? undefined,
        imageUrl: spot.imageUrl ?? undefined,
        contentId: spot.contentId ?? undefined,
        isHidden: spot.isHidden,
        rating: ratingAvg,
        ratingCount: ratings.length,
      };
    }),
  };
}
