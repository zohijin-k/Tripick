import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Spot } from '../../types/course';
import {
  estimateRoute,
  formatDuration,
  insertSpotOptimally,
  orderRoute,
  pathLength,
  planRoute,
} from '../routePlanner';
import jeonjuSpots from '../../data/jeonjuSpots';

const line = (n: number): Spot[] =>
  // 위도 방향으로 약 111m 간격의 일직선 장소
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, lat: 35.8 + i * 0.001, lng: 127.15, category: '역사' }));

test('orderRoute: 뒤섞인 일직선 장소를 끝에서 끝으로 정렬한다', () => {
  const pts = line(6);
  const shuffled = [pts[3], pts[0], pts[5], pts[1], pts[4], pts[2]];
  const ordered = orderRoute(shuffled).map((s) => s.id);
  const forward = pts.map((s) => s.id);
  assert.ok(
    JSON.stringify(ordered) === JSON.stringify(forward) ||
      JSON.stringify(ordered) === JSON.stringify([...forward].reverse()),
    `got ${ordered.join(',')}`,
  );
  // 되돌아가지 않으므로 총 거리 = 양 끝 거리
  assert.ok(Math.abs(pathLength(orderRoute(shuffled)) - pathLength(pts)) < 1);
});

test('orderRoute: 좌표 없는 장소는 버리지 않고 뒤로 보낸다', () => {
  const pts: Spot[] = [{ id: 'x', name: 'no-coords' }, ...line(3)];
  const ordered = orderRoute(pts);
  assert.equal(ordered.length, 4);
  assert.equal(ordered[3].id, 'x');
});

test('orderRoute: 2-opt 결과는 최근접 이웃만 쓴 경우보다 길지 않다 (실제 전주 데이터)', () => {
  const geo = jeonjuSpots.filter((s) => s.lat != null).slice(0, 9);
  assert.ok(pathLength(orderRoute(geo)) <= pathLength(geo) + 1e-6);
});

test('planRoute: 요청한 개수만큼, 취향 장소를 우선해 고른다', () => {
  const route = planRoute(jeonjuSpots, { targetCount: 5, themes: ['시장', '음식'], transport: '도보', seed: 1 });
  assert.ok(route);
  assert.equal(route.spots.length, 5);
  assert.ok(route.matchedCount >= 1);
  const ids = new Set(route.spots.map((s) => s.id));
  assert.equal(ids.size, 5, '중복 장소 없음');
});

test('planRoute: 같은 seed는 같은 코스, 다른 seed는 대체로 다른 코스', () => {
  const opts = { targetCount: 4, themes: ['카페', '예술'], transport: '도보' as const };
  const a = planRoute(jeonjuSpots, { ...opts, seed: 7 })!.spots.map((s) => s.id).join();
  const b = planRoute(jeonjuSpots, { ...opts, seed: 7 })!.spots.map((s) => s.id).join();
  assert.equal(a, b);
  const variants = new Set(
    Array.from({ length: 8 }, (_, seed) => planRoute(jeonjuSpots, { ...opts, seed })!.spots.map((s) => s.id).sort().join()),
  );
  assert.ok(variants.size > 1, '다시 생성하면 다른 조합이 나와야 한다');
});

test('planRoute: 표시 거리는 실제 경로 길이에서 계산된다', () => {
  const route = planRoute(jeonjuSpots, { targetCount: 5, themes: ['역사'], transport: '도보', seed: 3 })!;
  const straight = pathLength(route.spots);
  assert.ok(route.distanceMeters >= straight, '보정 계수는 1 이상');
  assert.ok(route.distanceMeters <= straight * 1.5);
});

test('planRoute: 도보 코스는 기준 반경 안에 모인다', () => {
  for (let seed = 0; seed < 10; seed += 1) {
    const route = planRoute(jeonjuSpots, { targetCount: 3, themes: ['역사'], transport: '도보', seed })!;
    // 3곳짜리 도보 코스가 직선 4km를 넘으면 동선이 흩어진 것
    assert.ok(pathLength(route.spots) < 4000, `seed ${seed}: ${pathLength(route.spots)}m`);
  }
});

test('planRoute: 후보가 없으면 null', () => {
  assert.equal(planRoute([], { targetCount: 3, themes: [], transport: '도보' }), null);
  assert.equal(planRoute([{ id: 'a', name: 'A' }], { targetCount: 3, themes: [], transport: '도보' }), null);
});

test('insertSpotOptimally: 가운데 장소는 가운데에 끼워 넣는다', () => {
  const [a, b, c] = line(3);
  const result = insertSpotOptimally([a, c], b).map((s) => s.id);
  assert.deepEqual(result, ['p0', 'p1', 'p2']);
});

test('estimateRoute: 체류 시간과 이동 시간을 합산한다', () => {
  const pts = line(2); // 약 111m
  const walk = estimateRoute(pts, '도보');
  assert.ok(walk.distanceMeters > 111 && walk.distanceMeters < 150);
  assert.equal(walk.durationMinutes, 2 * 25 + Math.round(((walk.distanceMeters / 1000) / 4.2) * 60));
});

test('formatDuration', () => {
  assert.equal(formatDuration(45), '45분');
  assert.equal(formatDuration(60), '1시간');
  assert.equal(formatDuration(95), '1시간 40분');
  assert.equal(formatDuration(118), '2시간');
});
