import { describe, expect, test } from 'vitest';
import {
  formatAverageRating,
  formatCompletionRate,
  hasCourseActivity,
  isVerifiedCourse,
  MIN_VERIFIED_PERFORMERS,
} from '../courseMetrics';

const base = { completionRate: 80, averageRating: 4, performers: 9 };

describe('courseMetrics (app courseMetrics.ts 포팅)', () => {
  test('검증 코스 기준: 수행자 5명 이상 + 평점 존재', () => {
    expect(MIN_VERIFIED_PERFORMERS).toBe(5);
    expect(isVerifiedCourse({ ...base, performers: 4 })).toBe(false);
    expect(isVerifiedCourse({ ...base, performers: 5, averageRating: 0 })).toBe(false);
    expect(isVerifiedCourse({ ...base, performers: 5 })).toBe(true);
  });

  test('빈 지표는 "-"로 표기', () => {
    expect(hasCourseActivity({ ...base, performers: 0 })).toBe(false);
    expect(formatCompletionRate({ ...base, performers: 0 })).toBe('-');
    expect(formatCompletionRate(base)).toBe('80%');
    expect(formatAverageRating({ ...base, averageRating: 0 })).toBe('-');
    expect(formatAverageRating(base)).toBe('4.0');
    expect(formatAverageRating({ ...base, averageRating: 4.66 })).toBe('4.7');
  });
});

test('랭킹 정렬: 점수 → 수행자 수 → 조회자 수 (앱·서버와 같은 기준)', async () => {
  const { compareRanking } = await import('../courseMetrics');
  const c = (id, totalScore, performers, viewerCount) => ({ id, performers, viewerCount, tripickScore: { totalScore } });
  const sorted = [c('적은수행자', 100, 6, 900), c('낮은점수', 90, 50, 50), c('조회적음', 100, 8, 3), c('조회많음', 100, 8, 40)]
    .sort(compareRanking)
    .map((x) => x.id);
  expect(sorted).toEqual(['조회많음', '조회적음', '적은수행자', '낮은점수']);
});
