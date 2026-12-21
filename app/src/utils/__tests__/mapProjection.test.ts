import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectToFrame, segmentStyle } from '../mapProjection';

const W = 300;
const H = 200;
const PAD = 20;

test('projectToFrame: 모든 점이 여백 안쪽에 들어온다', () => {
  const spots = [
    { id: 'a', name: 'a', lat: 35.80, lng: 127.10 },
    { id: 'b', name: 'b', lat: 35.83, lng: 127.16 },
    { id: 'c', name: 'c', lat: 35.81, lng: 127.13 },
  ];
  const { points } = projectToFrame(spots, W, H, PAD);
  for (const p of points) {
    assert.ok(p.x >= PAD - 1e-6 && p.x <= W - PAD + 1e-6, `x=${p.x}`);
    assert.ok(p.y >= PAD - 1e-6 && p.y <= H - PAD + 1e-6, `y=${p.y}`);
  }
});

test('projectToFrame: 가로·세로 같은 축척 (실제 거리 비율 유지)', () => {
  // 동쪽으로 1km, 북쪽으로 1km 떨어진 두 점
  const lat = 35.8;
  const dLat = 1000 / 111_320;
  const dLng = 1000 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const spots = [
    { id: 'o', name: 'o', lat, lng: 127.1 },
    { id: 'e', name: 'e', lat, lng: 127.1 + dLng },
    { id: 'n', name: 'n', lat: lat + dLat, lng: 127.1 },
  ];
  const { points } = projectToFrame(spots, W, H, PAD);
  const [o, e, n] = points;
  const east = Math.hypot(e.x - o.x, e.y - o.y);
  const north = Math.hypot(n.x - o.x, n.y - o.y);
  assert.ok(Math.abs(east - north) / east < 0.01, `east ${east} vs north ${north}`);
  assert.ok(n.y < o.y, '북쪽이 위');
  assert.ok(e.x > o.x, '동쪽이 오른쪽');
});

test('projectToFrame: 좌표 없는 장소는 건너뛰고, 한 점이면 가운데', () => {
  const { points } = projectToFrame([{ id: 'x', name: 'x' }, { id: 'a', name: 'a', lat: 35.8, lng: 127.1 }], W, H, PAD);
  assert.equal(points.length, 1);
  assert.ok(Math.abs(points[0].x - W / 2) < 1e-6 && Math.abs(points[0].y - H / 2) < 1e-6);
});

test('segmentStyle: 중심 기준 회전 시 양 끝이 두 점에 닿는다', () => {
  const a = { x: 10, y: 20 };
  const b = { x: 70, y: 100 };
  const s = segmentStyle(a, b, 4);
  const cx = s.left + s.width / 2;
  const cy = s.top + s.height / 2;
  const ex = cx + (Math.cos(s.angleRad) * s.width) / 2;
  const ey = cy + (Math.sin(s.angleRad) * s.width) / 2;
  assert.ok(Math.abs(ex - b.x) < 1e-6 && Math.abs(ey - b.y) < 1e-6);
});

test('projectToFrame: 좌표 없는 장소가 있어도 원래 순번을 유지한다', () => {
  const { points } = projectToFrame(
    [{ id: 'a', name: 'a', lat: 35.8, lng: 127.1 }, { id: 'x', name: 'x' }, { id: 'b', name: 'b', lat: 35.81, lng: 127.1 }],
    W, H, PAD,
  );
  assert.deepEqual(points.map((p) => p.index), [0, 2]);
});

test('projectToFrame: 5km 넘게 떨어진 사용자 위치는 그리지 않는다', () => {
  const spots = [{ id: 'a', name: 'a', lat: 35.8, lng: 127.1 }, { id: 'b', name: 'b', lat: 35.81, lng: 127.11 }];
  assert.equal(projectToFrame(spots, W, H, PAD, { lat: 37.56, lng: 126.97 }).user, null, '서울');
  assert.ok(projectToFrame(spots, W, H, PAD, { lat: 35.805, lng: 127.105 }).user, '코스 근처');
});
