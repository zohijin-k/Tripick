import { expect, test } from 'vitest';
import { placeMapLabels } from '../mapLabels';

test('겹치는 지도 번호만 옮기고 다른 지점과 내 위치를 가리지 않는다', () => {
  const points = [
    { x: 20, y: 50 },
    { x: 21, y: 50 },
    { x: 75, y: 50 },
  ];
  const user = { x: 75, y: 50 };
  const labels = placeMapLabels(points, 280, 220, user);
  expect(labels[0]).toBe(points[0]);
  expect(points[1]).toEqual({ x: 21, y: 50 });
  for (const [i, label] of labels.entries()) {
    for (const other of [user, ...labels.slice(0, i)]) {
      expect(Math.hypot((label.x - other.x) * 2.8, (label.y - other.y) * 2.2)).toBeGreaterThanOrEqual(33);
    }
  }
});
