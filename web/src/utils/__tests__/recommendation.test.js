import { describe, expect, test } from 'vitest';
import jeonjuSpots from '../../data/jeonjuSpots';
import { generateRecommendationReasons } from '../recommendation';
import { formatDuration, orderRoute, pathLength, planRoute } from '../routePlanner';

const line = (n) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, lat: 35.8 + i * 0.001, lng: 127.15, category: '역사' }));

describe('generateRecommendationReasons — 코스 단위 근거 (앱과 같은 shape)', () => {
  test('취향·이동·경로 사실을 바탕으로 1~3문장 string[]', () => {
    const spots = line(3);
    const reasons = generateRecommendationReasons(
      spots,
      { style: '역사', duration: '짧은 코스', transport: '도보' },
      { matchedCount: 3, distanceMeters: 1200, durationMinutes: 95 },
    );
    expect(reasons).toEqual([
      "3곳 모두 '역사' 취향에 맞는 역사 명소이에요.",
      '모든 구간을 걸어서 이동할 수 있도록 가까운 장소끼리 묶었어요.',
      '되돌아가지 않는 순서로 정렬해 이동 약 1.2km, 체류 포함 1시간 40분 정도 걸려요.',
    ]);
  });

  test('일부만 취향과 맞으면 그 수를 정직하게 말한다', () => {
    const [first] = generateRecommendationReasons(
      line(5),
      { style: '야경', duration: '반나절', transport: '자전거' },
      { matchedCount: 2, distanceMeters: 3000, durationMinutes: 150 },
    );
    expect(first).toContain('2곳을 중심으로');
    expect(first).toContain('3곳을 더했어요');
  });

  test('facts 없이 호출하면 이동 방식 근거만', () => {
    expect(generateRecommendationReasons(line(2), { style: '역사', duration: '하루', transport: '대중교통' })).toHaveLength(1);
  });
});

describe('routePlanner (app routePlanner.ts 포팅)', () => {
  test('뒤섞인 일직선 장소를 끝에서 끝으로 정렬', () => {
    const pts = line(6);
    const shuffled = [pts[3], pts[0], pts[5], pts[1], pts[4], pts[2]];
    const ordered = orderRoute(shuffled).map((s) => s.id).join();
    const forward = pts.map((s) => s.id);
    expect([forward.join(), [...forward].reverse().join()]).toContain(ordered);
    expect(pathLength(orderRoute(shuffled))).toBeCloseTo(pathLength(pts), 0);
  });

  test('요청한 개수만큼, 중복 없이, 취향 장소 우선', () => {
    const route = planRoute(jeonjuSpots, { targetCount: 5, themes: ['시장', '음식'], transport: '도보', seed: 1 });
    expect(route.spots).toHaveLength(5);
    expect(route.matchedCount).toBeGreaterThanOrEqual(1);
    expect(new Set(route.spots.map((s) => s.id)).size).toBe(5);
  });

  test('같은 seed는 같은 코스', () => {
    const opts = { targetCount: 4, themes: ['카페', '예술'], transport: '도보' };
    const a = planRoute(jeonjuSpots, { ...opts, seed: 7 }).spots.map((s) => s.id).join();
    const b = planRoute(jeonjuSpots, { ...opts, seed: 7 }).spots.map((s) => s.id).join();
    expect(a).toBe(b);
  });

  test('도보 3곳 코스는 직선 4km 안에 모인다', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const route = planRoute(jeonjuSpots, { targetCount: 3, themes: ['역사'], transport: '도보', seed });
      expect(pathLength(route.spots)).toBeLessThan(4000);
    }
  });

  test('후보가 없으면 null', () => {
    expect(planRoute([], { targetCount: 3, themes: [], transport: '도보' })).toBeNull();
  });

  test('formatDuration', () => {
    expect(formatDuration(45)).toBe('45분');
    expect(formatDuration(60)).toBe('1시간');
    expect(formatDuration(95)).toBe('1시간 40분');
    expect(formatDuration(118)).toBe('2시간');
  });
});
