import { test } from 'node:test';
import assert from 'node:assert/strict';
import courses from '../../data/mockCourses';
import { discoverCourses } from '../courseDiscovery';

test('검증 전에는 새 코스 5개와 나머지 코스를 분리한다', () => {
  const { ranked, rest, verifiedCount } = discoverCourses(courses, [], '', null);
  assert.equal(verifiedCount, 0);
  assert.deepEqual(ranked, courses.slice(0, 5));
  assert.deepEqual(rest, courses.slice(5));
});

test('장소 검색은 공백을 무시하고 첫 5개 밖에서도 테마와 함께 찾는다', () => {
  assert.deepEqual(discoverCourses(courses, [], '  연못전망 데크 ', '자연').results, [courses[5]]);
  assert.deepEqual(discoverCourses(courses, [], '연못', '야경').results, []);
});

test('랭킹을 유지하면서 공개 코스와 내 코스를 중복 없이 검색한다', () => {
  const verified = { ...courses[0], performers: 5, averageRating: 4.5 };
  const local = { ...courses[1], id: 'custom', theme: '감성', title: 'Café Walk' };
  const list = [courses[1], verified];
  const mine = [verified, courses[1], local];
  const { ranked, results, rest, themes } = discoverCourses(list, mine, '', null);
  assert.deepEqual(ranked, [verified]);
  assert.deepEqual(rest, []);
  assert.deepEqual(results, [verified, courses[1], local]);
  assert.deepEqual(themes, ['야경', '카페', '감성']);
  assert.deepEqual(discoverCourses(list, mine, 'walk', null).results, [local]);
});
