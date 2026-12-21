import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Review } from '../types/course';
import { createReview, fetchReviews } from '../api/backendApi';

const key = (courseId: string) => `reviews_${courseId}`;
const reviewedKey = (courseId: string) => `reviewed_${courseId}`;

// 제안서 기준: 완주율 70% 이상 리뷰는 가중치 1, 미만은 1/3로 반영
export const REVIEW_FULL_WEIGHT_COMPLETION = 70;
export const PARTIAL_REVIEW_WEIGHT = 1 / 3;

function weightFor(completionRate?: number): number {
  if (completionRate == null) return 1;
  return completionRate >= REVIEW_FULL_WEIGHT_COMPLETION ? 1 : PARTIAL_REVIEW_WEIGHT;
}

/** Return all reviews stored for a course. Returns [] on error. */
export async function getReviewsForCourse(courseId: string): Promise<Review[]> {
  const serverReviews = await fetchReviews(courseId);
  if (serverReviews) return serverReviews;

  try {
    const raw = await AsyncStorage.getItem(key(courseId));
    if (!raw) return [];
    return JSON.parse(raw) as Review[];
  } catch {
    return [];
  }
}

/** Append a new review for a course. */
export async function saveReview({
  courseId,
  rating,
  comment,
  completionRate,
}: {
  courseId: string;
  rating: number;
  comment: string;
  /** 리뷰 작성 시점의 완주율(%) — 가중치 산정에 사용 */
  completionRate?: number;
}): Promise<void> {
  const serverReview = await createReview({ courseId, rating, comment });
  if (serverReview) {
    await AsyncStorage.setItem(reviewedKey(courseId), 'true').catch(() => {});
    return;
  }

  try {
    const raw = await AsyncStorage.getItem(key(courseId));
    const existing = raw ? (JSON.parse(raw) as Review[]) : [];
    const newReview: Review = {
      id: Date.now().toString(),
      courseId,
      rating,
      comment,
      createdAt: new Date().toISOString(),
      completionRate,
      weight: weightFor(completionRate),
    };
    await AsyncStorage.setItem(key(courseId), JSON.stringify([...existing, newReview]));
  } catch {
    throw new Error('리뷰 저장에 실패했습니다.');
  }
}

/**
 * 이 기기에서 내가 리뷰를 남겼는지.
 * 서버 목록에는 다른 사용자의 리뷰도 있어, 목록 유무로 판단하면 두 번째 완주자부터 리뷰를 쓸 수 없다.
 */
export async function hasReviewedCourse(courseId: string): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(reviewedKey(courseId))) === 'true') return true;
    const raw = await AsyncStorage.getItem(key(courseId));
    return raw !== null && (JSON.parse(raw) as Review[]).length > 0;
  } catch {
    return false;
  }
}

/**
 * 가중 평균 별점 — 완주 리뷰(가중치 1)가 미완주 리뷰(1/3)보다 3배 크게 반영된다.
 * 리뷰가 없으면 null.
 */
export function averageFromReviews(reviews: Review[]): number | null {
  const totalWeight = reviews.reduce((acc, r) => acc + (r.weight ?? 1), 0);
  if (totalWeight === 0) return null;
  const weightedSum = reviews.reduce((acc, r) => acc + r.rating * (r.weight ?? 1), 0);
  return Math.round((weightedSum / totalWeight) * 10) / 10;
}

export async function getAverageRating(courseId: string): Promise<number | null> {
  return averageFromReviews(await getReviewsForCourse(courseId));
}
