import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCourseImage, NIGHT_IMAGE } from '../../data/courseImages';

const course = { id: 'smart-5', title: '불 켜진 전주의 밤', theme: '야경', spots: [{ id: '1', name: '한벽당' }] };

test('장소 사진이 없을 때 테마로 선택한 표지는 이름을 바꿔도 유지한다', () => {
  assert.equal(getCourseImage(course), NIGHT_IMAGE);
  assert.equal(getCourseImage({ ...course, title: '객리단길 산책' }), NIGHT_IMAGE);
  assert.equal(getCourseImage({ ...course, spots: [] }), undefined);
});

test('직접 선택한 사진이 우선이며 자동 사진은 사진이 있는 첫 장소에서 가져온다', () => {
  const spots = [...course.spots, { id: '2', name: '오목대', imageUrl: 'https://example.com/spot.jpg' }];
  assert.equal(getCourseImage({ ...course, spots }), 'https://example.com/spot.jpg');
  assert.equal(getCourseImage({ ...course, spots, imageUrl: 'file:///mine.jpg' }), 'file:///mine.jpg');
});
