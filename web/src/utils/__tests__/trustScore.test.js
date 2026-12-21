import { describe, expect, test } from 'vitest';
import { calculateTrustScore } from '../trustScore';

const hanokSpots = [
  { id: 'a', name: '경기전', lat: 35.8152, lng: 127.1497 },
  { id: 'b', name: '오목대', lat: 35.8132, lng: 127.1545 },
];
const base = {
  id: 'c1', title: 't', area: '전주', theme: '역사', distance: '1km', spotCount: 2,
  completionRate: 80, averageRating: 4, performers: 9, spots: hanokSpots,
};
const review = (rating, completionRate) => ({ id: `${rating}-${completionRate}`, courseId: 'c1', rating, comment: '', createdAt: '', completionRate });
const values = (result) => Object.fromEntries(result.items.map((i) => [i.label, i.value]));

describe('calculateTrustScore (app trustScore.ts 포팅)', () => {
  test('리뷰 없이 코스 지표만 있을 때', () => {
    const r = calculateTrustScore(base);
    // 9회 시작 중 round(9×0.8)=7회 완주 → round(7/9×35)=27
    // 수행자 round(log10(10)/log10(101)×20)=10, GPS 좌표 2/2 → 10, 품질 2/10 필드 → 2
    expect(values(r)).toEqual({ '완주 검증': 27, '리뷰 신뢰도': 0, '수행자 수': 10, 'GPS 검증': 10, '데이터 품질': 2 });
    expect(r.score).toBe(49);
    expect(r.items[0].description).toBe('9회 시작 중 7회 GPS 완주');
  });

  test('리뷰 신뢰도 = 검증 비율 + 리뷰 수(log) + 평점 일관성', () => {
    // 2개 중 GPS 완주 리뷰 1개 → 5, log10(3)/log10(31)×10 ≈ 3.2, 표준편차 1 → 2.5  ⇒ round(10.7)=11
    const r = calculateTrustScore(base, [review(5, 100), review(3, 50)]);
    expect(values(r)['리뷰 신뢰도']).toBe(11);
    expect(r.score).toBe(60);
    expect(r.items[1].description).toBe('2개 리뷰 중 GPS 완주 리뷰 1개');
  });

  test('평점이 높다고 신뢰도가 오르지 않는다 (증거 품질만 반영)', () => {
    const low = calculateTrustScore(base, [review(1, 100), review(1, 100)]);
    const high = calculateTrustScore(base, [review(5, 100), review(5, 100)]);
    expect(low.score).toBe(high.score);
  });

  test('데이터 품질은 좌표·주소·이미지·contentId·카테고리 5필드 충족률', () => {
    const rich = calculateTrustScore({
      ...base,
      spots: hanokSpots.map((s) => ({ ...s, address: '전주시', imageUrl: 'https://x', contentId: '1', category: '역사' })),
    });
    expect(values(rich)['데이터 품질']).toBe(10);
  });

  test('서버 trustMetrics가 있으면 그것을 우선 사용', () => {
    const r = calculateTrustScore({
      ...base,
      trustMetrics: {
        startedCount: 20, completedCount: 10, reviewCount: 4, verifiedReviewCount: 4,
        checkInCount: 10, verifiedCheckInCount: 8, qualityFieldCount: 10, filledQualityFieldCount: 5,
      },
    });
    const v = values(r);
    expect(v['완주 검증']).toBe(18); // round(0.5×35)=17.5→18
    expect(v['GPS 검증']).toBe(8);
    expect(v['데이터 품질']).toBe(5);
    expect(r.items[3].description).toBe('50m 이내 자동 체크인 8/10건');
  });

  test('각 항목이 최대치를 넘지 않고 합이 100 이하', () => {
    const result = calculateTrustScore(
      { ...base, performers: 1000, completionRate: 100 },
      Array.from({ length: 50 }, () => review(5, 100)),
    );
    for (const item of result.items) expect(item.value).toBeLessThanOrEqual(item.max);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  test('빈 코스에서도 0으로 안전하게 계산', () => {
    const r = calculateTrustScore({ performers: 0, completionRate: 0, spots: [] });
    expect(r.score).toBe(0);
  });
});
