// app/src/utils/courseMetrics.ts 와 동일 — 검증 랭킹 진입 조건과 빈 지표 표기.

import { calculateTripickScore } from './score';

export const MIN_VERIFIED_PERFORMERS = 5;

export function scoreOf(course) {
  return course.tripickScore?.totalScore ?? calculateTripickScore(course).totalScore;
}

/** 랭킹 정렬: TRIPICK 점수 → 수행자 수 → 조회자 수 (앱·서버와 같은 기준) */
export function compareRanking(a, b) {
  return scoreOf(b) - scoreOf(a) || b.performers - a.performers || (b.viewerCount ?? 0) - (a.viewerCount ?? 0);
}

export function hasCourseActivity(course) {
  return course.performers > 0;
}

export function isVerifiedCourse(course) {
  return course.performers >= MIN_VERIFIED_PERFORMERS && course.averageRating > 0;
}

export function formatCompletionRate(course) {
  return hasCourseActivity(course) ? `${course.completionRate}%` : '-';
}

export function formatAverageRating(course) {
  return course.averageRating > 0 ? course.averageRating.toFixed(1) : '-';
}
