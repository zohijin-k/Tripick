import type { Course } from '../types/course';
import { calculateTripickScore } from './score';

export const MIN_VERIFIED_PERFORMERS = 5;

export function hasCourseActivity(course: Course): boolean {
  return course.performers > 0;
}

export function isVerifiedCourse(course: Course): boolean {
  return course.performers >= MIN_VERIFIED_PERFORMERS && course.averageRating > 0;
}

/**
 * 랭킹 정렬: TRIPICK 점수 → 수행자 수 → 조회자 수 (서버 compareRanking과 같은 기준).
 * 점수가 100점 상한에 함께 걸려 동점이 되면, 더 많이 걸어 보고 더 많이 찾아본 코스가 앞선다.
 */
export function compareRanking(a: Course, b: Course): number {
  return (
    scoreOf(b) - scoreOf(a) ||
    b.performers - a.performers ||
    (b.viewerCount ?? 0) - (a.viewerCount ?? 0)
  );
}

export function scoreOf(course: Course): number {
  return course.tripickScore?.totalScore ?? calculateTripickScore(course).totalScore;
}

export function formatCompletionRate(course: Course): string {
  return hasCourseActivity(course) ? `${course.completionRate}%` : '-';
}

export function formatAverageRating(course: Course): string {
  return course.averageRating > 0 ? course.averageRating.toFixed(1) : '-';
}
