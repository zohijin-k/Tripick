import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseListInclude, toCourseDto } from '../dist/courses/course-summary.js';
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

test('목록 집계와 상세 응답이 제작자와 체험 방문을 같은 기준으로 제외한다', () => {
  const gps = { spotId: 'a', isManual: false, rating: 4, distanceMeters: 50 };
  const course = {
    id: 'course', creatorId: 'author', spots: [{ id: 'a', isHidden: true }],
    reviews: [
      { userId: 'author', rating: 1 }, { userId: 'guest', rating: 5 }, { userId: 'demo', rating: 2 },
    ],
    traces: [
      { userId: 'author', checkIns: [{ ...gps, rating: 1 }] },
      { userId: 'guest', checkIns: [gps] },
      { userId: 'demo', checkIns: [{ ...gps, isManual: true }] },
    ],
  };
  const detail = toCourseDto({ ...course, views: [{ userId: 'author' }, { userId: 'guest' }] });
  assert.equal('views' in courseListInclude, false);
  assert.deepEqual(toCourseDto({ ...course, viewerCount: 1 }), detail);
  assert.equal(detail.performers, 1);
  assert.equal(detail.averageRating, 5);
  assert.equal(detail.trustMetrics.verifiedCheckInCount, 1);
  assert.equal(detail.spots[0].rating, 4);
  assert.equal(detail.spots[0].ratingCount, 1);
  assert.equal(detail.tripickScore.verifiedHiddenSpotCount, 0);
});

test('검증 코스에는 GPS 수행자 5명과 집계 대상 평점이 모두 필요하다', () => {
  const traces = Array.from({ length: 5 }, (_, i) => ({
    userId: String(i), checkIns: [{ spotId: 's', isManual: false, distanceMeters: 51 }],
  }));
  const seed = {
    creatorId: null, spots: [{ id: 's' }], views: [{ userId: '0' }],
    reviews: [{ userId: '0', rating: 4 }], traces,
  };
  assert.equal(toCourseDto({ ...seed, traces: traces.slice(0, 4) }).isVerified, false);
  assert.equal(toCourseDto({ ...seed, reviews: [] }).isVerified, false);
  const dto = toCourseDto(seed);
  assert.equal(dto.isVerified, true);
  assert.equal(dto.viewerCount, 1);
  assert.equal(dto.trustMetrics.verifiedCheckInCount, 0);
});
