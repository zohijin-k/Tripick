import { describe, expect, test } from 'vitest';
import { mergeRatings, PARTIAL_REVIEW_WEIGHT, weightFor } from '../reviewStorage';

describe('리뷰 가중치 (app reviewStorage.ts와 동일)', () => {
  test('완주율 70% 이상은 1, 미만은 1/3, 미기록은 1', () => {
    expect(weightFor(100)).toBe(1);
    expect(weightFor(70)).toBe(1);
    expect(weightFor(69)).toBe(PARTIAL_REVIEW_WEIGHT);
    expect(weightFor(0)).toBe(1 / 3);
    expect(weightFor(undefined)).toBe(1);
  });
});

describe('mergeRatings: (avg·n + Σw·r) / (n + Σw)', () => {
  test('리뷰 1개가 집계 평균을 덮어쓰지 않는다', () => {
    // 86명 평균 4.7에 1점 리뷰 1개 → (404.2 + 1) / 87 ≈ 4.66 → 4.7
    expect(mergeRatings({ average: 4.7, count: 86 }, [{ rating: 1, completionRate: 100 }])).toBe(4.7);
  });

  test('완주 리뷰는 가중치 1, 부분 완주 리뷰는 1/3', () => {
    expect(mergeRatings({ average: 4, count: 2 }, [{ rating: 1, completionRate: 100 }])).toBe(3); // 9/3
    // (8 + 1/3) / (2 + 1/3) ≈ 3.571 → 3.6
    expect(mergeRatings({ average: 4, count: 2 }, [{ rating: 1, completionRate: 40 }])).toBe(3.6);
  });

  test('저장된 weight가 있으면 우선 사용', () => {
    expect(mergeRatings({ average: 4, count: 2 }, [{ rating: 1, weight: 1 / 3, completionRate: 100 }])).toBe(3.6);
  });

  test('집계가 없으면 로컬 리뷰의 가중 평균', () => {
    // (5·1 + 1·⅓) / (1 + ⅓) = 4
    expect(mergeRatings({ average: 0, count: 0 }, [{ rating: 5, completionRate: 100 }, { rating: 1, completionRate: 10 }])).toBe(4);
    // 평균 0(평가 없음)은 count가 있어도 반영하지 않음
    expect(mergeRatings({ average: 0, count: 50 }, [{ rating: 5 }])).toBe(5);
  });

  test('반영할 데이터가 없으면 null', () => {
    expect(mergeRatings({ average: 0, count: 0 }, [])).toBeNull();
  });

  test('리뷰가 없으면 집계 평균 그대로', () => {
    expect(mergeRatings({ average: 4.5, count: 10 }, [])).toBe(4.5);
  });
});
