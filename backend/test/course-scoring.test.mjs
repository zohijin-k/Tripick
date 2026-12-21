import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewWeight } from '../dist/courses/scoring/reviews.js';
import { calculateTripickScore } from '../dist/courses/scoring/ranking.js';

test('리뷰 가중치는 반올림된 완주율을 사용하고 작성자와 미방문자는 제외한다', () => {
  assert.deepEqual(reviewWeight(0, 0, false), { completionRate: 0, weight: 0 });
  assert.equal(reviewWeight(16, 23, false).weight, 1);
  assert.equal(reviewWeight(69, 100, false).weight, 1 / 3);
  assert.equal(reviewWeight(10, 10, true).weight, 0);
});

test('좌표가 있는 장소의 과반과 숨은 장소 검증 횟수에 따라 보너스를 제한한다', () => {
  const inner = { id: 'a', lat: 35.8146, lng: 127.1523, isHidden: true };
  const outer = { ...inner, id: 'b', lat: 36 };
  const missing = { ...inner, id: 'c', lat: null, lng: null };
  const counts = new Map([['a', 2], ['b', 2], ['c', 2]]);
  const score = calculateTripickScore(100, 5, 100, [inner, outer, missing], counts);
  assert.equal(score.dispersionBonus, 0.2);
  assert.equal(score.discoveryBonus, 0.2);
  assert.equal(score.totalScore, 100);
  const core = calculateTripickScore(0, 0, 0, [inner, missing], new Map([['a', 1]]));
  assert.equal(core.hiddenBonus, 0);
});
