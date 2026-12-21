import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextPreferencePrompt, profilePrompt } from '../travelForm';

const preferences = { travelStyle: '야경', duration: '반나절', transport: '도보' };

test('순서와 관계없이 아직 고르지 않은 첫 항목을 안내한다', () => {
  assert.equal(nextPreferencePrompt({ ...preferences, travelStyle: null, duration: null }), '여행 스타일을 선택해 주세요');
  assert.equal(nextPreferencePrompt({ ...preferences, duration: null }), '소요 시간을 선택해 주세요');
  assert.equal(nextPreferencePrompt({ ...preferences, transport: null }), '이동 방식을 선택해 주세요');
  assert.equal(nextPreferencePrompt(preferences), undefined);
});

test('취향 저장은 공백뿐인 닉네임을 막고 이름을 입력하면 다음 항목을 안내한다', () => {
  assert.equal(profilePrompt({ ...preferences, nickname: '   ' }), '닉네임을 입력해 주세요');
  assert.equal(profilePrompt({ ...preferences, nickname: '여행자', transport: null }), '이동 방식을 선택해 주세요');
  assert.equal(profilePrompt({ ...preferences, nickname: ' 여행자 ' }), undefined);
});
