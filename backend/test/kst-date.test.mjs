import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.TZ = 'UTC'; // Render 서버와 같은 시간대
const { formatYyyymmdd } = (await import('../dist/tour/tour.service.js')).default;

test('축제 날짜는 서버 시간대와 관계없이 한국 날짜로 계산한다', () => {
  assert.equal(formatYyyymmdd(new Date('2026-12-20T14:59:59Z')), '20261220');
  assert.equal(formatYyyymmdd(new Date('2026-12-20T15:00:00Z')), '20261221');
  assert.equal(formatYyyymmdd(new Date('2026-12-31T15:00:00Z')), '20270101');
});
