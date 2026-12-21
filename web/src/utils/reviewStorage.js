// 브라우저 로컬 리뷰 저장소. 가중치 규칙은 app/src/utils/reviewStorage.ts 와 동일합니다.

const STORAGE_KEY = 'tripick_reviews';

// 제안서 기준: 완주율 70% 이상 리뷰는 가중치 1, 미만은 1/3로 반영
export const REVIEW_FULL_WEIGHT_COMPLETION = 70;
export const PARTIAL_REVIEW_WEIGHT = 1 / 3;

export function weightFor(completionRate) {
  if (completionRate == null) return 1;
  return completionRate >= REVIEW_FULL_WEIGHT_COMPLETION ? 1 : PARTIAL_REVIEW_WEIGHT;
}

const reviewWeight = (review) => review.weight ?? weightFor(review.completionRate);

export function getAllReviews() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getReviewsForCourse(courseId) {
  return getAllReviews().filter((r) => r.courseId === courseId);
}

export function hasReviewedCourse(courseId) {
  return getAllReviews().some((r) => r.courseId === courseId);
}

/**
 * @param {{courseId:string, rating:number, comment:string, completionRate?:number}} input
 *   completionRate: 리뷰 작성 시점 완주율(%) — 70% 미만이면 가중치 1/3
 */
export function saveReview({ courseId, rating, comment, completionRate }) {
  const review = {
    id: `review-${Date.now()}`,
    courseId,
    rating,
    comment: comment.trim(),
    createdAt: new Date().toISOString(),
    completionRate,
    weight: weightFor(completionRate),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...getAllReviews(), review]));
  } catch {
    // 저장 공간 부족·비공개 모드 등 — 리뷰 저장 실패는 화면 흐름을 막지 않습니다.
  }
  return review;
}

/** 로컬 리뷰만의 가중 평균. 리뷰가 없으면 null. */
export function getAverageRating(courseId) {
  return mergeRatings({ average: 0, count: 0 }, getReviewsForCourse(courseId));
}

/**
 * 기존 집계 평균(average, count명)에 로컬 리뷰를 가중 병합합니다.
 *   (avg·n + Σwᵢ·rᵢ) / (n + Σwᵢ)
 * 리뷰 하나가 수십 명의 집계 평균을 덮어쓰지 않도록 합니다.
 * @returns {number|null} 소수점 1자리 반올림. 반영할 데이터가 없으면 null.
 */
export function mergeRatings({ average, count }, reviews = []) {
  const baseCount = average > 0 && count > 0 ? count : 0;
  const totalWeight = reviews.reduce((sum, r) => sum + reviewWeight(r), 0);
  const denominator = baseCount + totalWeight;
  if (denominator === 0) return null;
  const weightedSum = reviews.reduce((sum, r) => sum + r.rating * reviewWeight(r), 0);
  return Math.round(((average * baseCount + weightedSum) / denominator) * 10) / 10;
}
