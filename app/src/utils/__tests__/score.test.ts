import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateTripickScore, getPerformerScore, isHanokCoreCourse } from '../score';
import { calculateDistanceMeters, formatDistanceM, isWithinRadius } from '../distance';
import { formatAverageRating, formatCompletionRate, isVerifiedCourse } from '../courseMetrics';
import { calculateTrustScore } from '../trustScore';
import type { Course } from '../../types/course';

const hanokSpots = [
  { id: 'a', name: '경기전', lat: 35.8152, lng: 127.1497 },
  { id: 'b', name: '오목대', lat: 35.8132, lng: 127.1545 },
];
const outsideSpots = [
  { id: 'c', name: '덕진공원', lat: 35.8476, lng: 127.1213 },
  { id: 'd', name: '전북대', lat: 35.8467, lng: 127.1296 },
];

const base: Course = {
  id: 'c1', title: 't', area: '전주', theme: '역사', distance: '1km', spotCount: 2,
  completionRate: 80, averageRating: 4, performers: 9, spots: hanokSpots,
};

test('수행자 점수: log 스케일, 99명에서 100점 상한', () => {
  assert.equal(getPerformerScore(0), 0);
  assert.equal(getPerformerScore(9), 50);
  assert.equal(getPerformerScore(99), 100);
  assert.equal(getPerformerScore(10_000), 100);
});

test('README 산정식: 0.5×완주율 + 0.3×만족도 + 0.2×수행자', () => {
  const r = calculateTripickScore(base);
  assert.equal(r.dispersionBonus, 0, '한옥마을 핵심권 코스는 분산 보너스 없음');
  assert.equal(r.totalScore, 0.5 * 80 + 0.3 * 80 + 0.2 * 50);
});

test('한옥마을 핵심권 밖 코스는 ×1.2', () => {
  const r = calculateTripickScore({ ...base, spots: outsideSpots, completionRate: 50, averageRating: 3 });
  const baseScore = 0.5 * 50 + 0.3 * 60 + 0.2 * 50;
  assert.equal(r.dispersionBonus, 0.2);
  assert.equal(r.totalScore, Number((baseScore * 1.2).toFixed(2)));
});

test('발굴 보너스는 검증된 숨은 스팟 1곳당 +10%, 최대 +20%', () => {
  const r = calculateTripickScore({ ...base, completionRate: 10, averageRating: 1, tripickScore: { verifiedHiddenSpotCount: 5 } });
  assert.equal(r.discoveryBonus, 0.2);
  assert.equal(r.hiddenBonus, 0.2);
});

test('총점은 100을 넘지 않는다', () => {
  const r = calculateTripickScore({ ...base, spots: outsideSpots, completionRate: 100, averageRating: 5, performers: 99 });
  assert.equal(r.totalScore, 100);
});

test('한옥 핵심권 판정은 좌표 과반 기준, 좌표 없으면 핵심권 아님', () => {
  assert.equal(isHanokCoreCourse(hanokSpots), true);
  assert.equal(isHanokCoreCourse(outsideSpots), false);
  assert.equal(isHanokCoreCourse([{ id: 'x', name: 'x' }]), false);
  assert.equal(isHanokCoreCourse([...hanokSpots, ...outsideSpots]), false, '정확히 절반은 과반 아님');
});

test('거리: 하버사인, 잘못된 좌표는 null', () => {
  const d = calculateDistanceMeters(35.8, 127.15, 35.801, 127.15)!;
  assert.ok(Math.abs(d - 111.2) < 0.5);
  assert.equal(calculateDistanceMeters(NaN, 0, 0, 0), null);
  assert.equal(isWithinRadius({ lat: 35.8, lng: 127.15 }, { lat: 35.8004, lng: 127.15 }, 50), true);
  assert.equal(isWithinRadius({ lat: 35.8, lng: 127.15 }, { lat: 35.8006, lng: 127.15 }, 50), false);
  assert.equal(isWithinRadius({ lat: 35.8, lng: 127.15 }, {}, 50), false);
  assert.equal(formatDistanceM(999.4), '999m');
  assert.equal(formatDistanceM(1250), '1.3km');
});

test('검증 코스 기준: 수행자 5명 이상 + 평점 존재', () => {
  assert.equal(isVerifiedCourse({ ...base, performers: 4 }), false);
  assert.equal(isVerifiedCourse({ ...base, performers: 5, averageRating: 0 }), false);
  assert.equal(isVerifiedCourse({ ...base, performers: 5 }), true);
  assert.equal(formatCompletionRate({ ...base, performers: 0 }), '-');
  assert.equal(formatAverageRating({ ...base, averageRating: 0 }), '-');
  assert.equal(formatAverageRating(base), '4.0');
});

test('신뢰도 점수: 각 항목이 최대치를 넘지 않고 합이 100 이하', () => {
  const result = calculateTrustScore(
    { ...base, performers: 1000, completionRate: 100 },
    Array.from({ length: 50 }, (_, i) => ({ id: `${i}`, courseId: 'c1', rating: 5, comment: '', createdAt: '', completionRate: 100 })),
  );
  for (const item of result.items) assert.ok(item.value <= item.max, `${item.label} ${item.value}/${item.max}`);
  assert.ok(result.score <= 100);
});

test('랭킹 정렬: 점수 → 수행자 수 → 조회자 수 (서버와 같은 기준)', async () => {
  const { compareRanking } = await import('../courseMetrics');
  const c = (id: string, totalScore: number, performers: number, viewerCount: number): Course => ({
    ...base, id, performers, viewerCount, tripickScore: { totalScore, performerScore: 0, ratingScore: 0 },
  });
  const sorted = [c('적은수행자', 100, 6, 900), c('낮은점수', 90, 50, 50), c('조회적음', 100, 8, 3), c('조회많음', 100, 8, 40)]
    .sort(compareRanking)
    .map((x) => x.id);
  assert.deepEqual(sorted, ['조회많음', '조회적음', '적은수행자', '낮은점수']);
});
