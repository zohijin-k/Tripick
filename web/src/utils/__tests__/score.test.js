// app/src/utils/__tests__/score.test.ts 와 같은 기대값 — 웹·앱 산식이 어긋나지 않는지 확인합니다.
import { describe, expect, test } from 'vitest';
import {
  calculateTripickScore,
  DISPERSION_BONUS,
  getPerformerScore,
  HIDDEN_SPOT_BONUS_CAP,
  isHanokCoreCourse,
} from '../score';

const hanokSpots = [
  { id: 'a', name: '경기전', lat: 35.8152, lng: 127.1497 },
  { id: 'b', name: '오목대', lat: 35.8132, lng: 127.1545 },
];
const outsideSpots = [
  { id: 'c', name: '덕진공원', lat: 35.8476, lng: 127.1213 },
  { id: 'd', name: '전북대', lat: 35.8467, lng: 127.1296 },
];

const base = {
  id: 'c1', title: 't', area: '전주', theme: '역사', distance: '1km', spotCount: 2,
  completionRate: 80, averageRating: 4, performers: 9, spots: hanokSpots,
};

describe('getPerformerScore', () => {
  test('log 스케일, 99명에서 100점 상한', () => {
    expect(getPerformerScore(0)).toBe(0);
    expect(getPerformerScore(9)).toBe(50);
    expect(getPerformerScore(99)).toBe(100);
    expect(getPerformerScore(10_000)).toBe(100);
  });
});

describe('calculateTripickScore', () => {
  test('README 산정식: 0.5×완주율 + 0.3×만족도 + 0.2×수행자 (한옥 핵심권은 보너스 없음)', () => {
    const r = calculateTripickScore(base);
    expect(r.dispersionBonus).toBe(0);
    expect(r.hiddenBonus).toBe(0);
    expect(r.ratingScore).toBe(80);
    expect(r.performerScore).toBe(50);
    expect(r.totalScore).toBe(0.5 * 80 + 0.3 * 80 + 0.2 * 50); // 74
  });

  test('한옥마을 핵심권 밖 코스는 ×1.2', () => {
    const r = calculateTripickScore({ ...base, spots: outsideSpots, completionRate: 50, averageRating: 3 });
    const baseScore = 0.5 * 50 + 0.3 * 60 + 0.2 * 50; // 53
    expect(r.dispersionBonus).toBe(DISPERSION_BONUS);
    expect(r.totalScore).toBe(Number((baseScore * 1.2).toFixed(2))); // 63.6
  });

  test('발굴 보너스는 검증된 숨은 스팟 1곳당 +10%, 최대 +20%', () => {
    const one = calculateTripickScore({ ...base, tripickScore: { verifiedHiddenSpotCount: 1 } });
    expect(one.discoveryBonus).toBe(0.1);
    expect(one.totalScore).toBe(Number((74 * 1.1).toFixed(2))); // 81.4

    const many = calculateTripickScore({
      ...base, completionRate: 10, averageRating: 1, tripickScore: { verifiedHiddenSpotCount: 5 },
    });
    expect(many.discoveryBonus).toBe(HIDDEN_SPOT_BONUS_CAP);
    expect(many.hiddenBonus).toBe(0.2);
    expect(many.verifiedHiddenSpotCount).toBe(5);
  });

  test('분산 + 발굴 보너스는 합산된다 (+40%)', () => {
    const r = calculateTripickScore({
      ...base, spots: outsideSpots, completionRate: 40, averageRating: 2, performers: 0,
      tripickScore: { verifiedHiddenSpotCount: 2 },
    });
    expect(r.hiddenBonus).toBe(0.4);
    expect(r.totalScore).toBe(Number(((0.5 * 40 + 0.3 * 40) * 1.4).toFixed(2))); // 44.8
  });

  test('총점은 100을 넘지 않는다', () => {
    const r = calculateTripickScore({ ...base, spots: outsideSpots, completionRate: 100, averageRating: 5, performers: 99 });
    expect(r.totalScore).toBe(100);
  });

  test('spots가 없으면 핵심권이 아니므로 분산 보너스 적용', () => {
    const r = calculateTripickScore({ completionRate: 0, averageRating: 0, performers: 0 });
    expect(r.dispersionBonus).toBe(0.2);
    expect(r.totalScore).toBe(0);
  });
});

describe('isHanokCoreCourse', () => {
  test('좌표 과반 기준, 좌표 없으면 핵심권 아님', () => {
    expect(isHanokCoreCourse(hanokSpots)).toBe(true);
    expect(isHanokCoreCourse(outsideSpots)).toBe(false);
    expect(isHanokCoreCourse([{ id: 'x', name: 'x' }])).toBe(false);
    expect(isHanokCoreCourse([])).toBe(false);
    expect(isHanokCoreCourse(undefined)).toBe(false);
    // 정확히 절반은 과반이 아님
    expect(isHanokCoreCourse([...hanokSpots, ...outsideSpots])).toBe(false);
  });
});
