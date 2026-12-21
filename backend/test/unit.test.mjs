// DB 없이 실행되는 순수 함수 검사 (빌드 결과물 dist를 불러온다)
import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes, scryptSync } from 'node:crypto';
import { test } from 'node:test';
import { of } from 'rxjs';

const load = async (path) => (await import(`../dist/${path}.js`)).default;
const { hashPassword, verifyPassword } = await load('auth/password');
const { normalizeTourSpot } = await load('tour/mappers/tour-spot.mapper');
const { toJeonjuFestivals, TourService } = await load('tour/tour.service');
const { parseContentTypes } = await load('tour/dto/get-jeonju-spots-query.dto');
const { resolveJwtSecret } = await load('config/configuration');
const { mapPrismaErrorCode } = await load('common/filters/all-exceptions.filter');
const { TtlCache } = await load('common/cache/ttl-cache');
const { compareRanking } = await load('courses/courses.service');

/** 이전 AuthService.hashPassword와 같은 방식으로 만든 레거시 해시 */
function legacyHash(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex')}`;
}

test('새 비밀번호는 scrypt$N$r$p$salt$hash 형식으로 저장하고 검증한다', async () => {
  const stored = await hashPassword('secret1');
  const parts = stored.split('$');
  assert.equal(parts.length, 6);
  assert.deepEqual(parts.slice(0, 4), ['scrypt', '32768', '8', '1']);
  assert.match(parts[4], /^[0-9a-f]{32}$/);
  assert.match(parts[5], /^[0-9a-f]{64}$/);
  assert.notEqual(stored, await hashPassword('secret1')); // salt가 매번 다르다
  assert.deepEqual(await verifyPassword('secret1', stored), { valid: true, needsRehash: false });
  assert.deepEqual(await verifyPassword('secret2', stored), { valid: false, needsRehash: false });
});

test('레거시 PBKDF2 해시도 검증하고 성공하면 재해시가 필요하다고 알린다', async () => {
  const stored = legacyHash('oldpass1');
  assert.deepEqual(await verifyPassword('oldpass1', stored), { valid: true, needsRehash: true });
  assert.deepEqual(await verifyPassword('wrong-pass', stored), { valid: false, needsRehash: false });
});

test('약한 scrypt 파라미터 해시는 맞으면 재해시 대상이고, 망가진 해시는 거부한다', async () => {
  const salt = randomBytes(16);
  const weakHash = scryptSync('pw123456', salt, 32, { N: 1024, r: 8, p: 1 }).toString('hex');
  const weak = `scrypt$1024$8$1$${salt.toString('hex')}$${weakHash}`;
  assert.deepEqual(await verifyPassword('pw123456', weak), { valid: true, needsRehash: true });
  for (const broken of [
    '',
    'nocolon',
    'salt:',
    ':abcd',
    'salt:zz',
    'a:b:c',
    'scrypt$1000$8$1$aa$bb', // N이 2의 거듭제곱이 아님
    `scrypt$${2 ** 24}$8$1$aa$bb`, // 자원 고갈 방지 상한 초과
    'scrypt$16384$8$1$zz$bb',
    'scrypt$16384$8$1$aa',
  ]) {
    assert.deepEqual(await verifyPassword('pw123456', broken), { valid: false, needsRehash: false }, broken);
  }
});

test('TourAPI 관광지 원본을 앱 형식으로 바꾸고 좌표가 없으면 버린다', () => {
  const base = {
    contentid: '126508',
    contenttypeid: 12,
    title: ' 전동성당 ',
    mapx: '127.148',
    mapy: '35.8142',
    addr1: ' 전주시 ',
    cat1: 'A02',
    cat2: 'A0201',
  };
  assert.deepEqual(normalizeTourSpot({ ...base, firstimage: '', firstimage2: 'https://img/2.jpg' }), {
    id: '126508',
    name: '전동성당',
    category: '역사',
    lat: 35.8142,
    lng: 127.148,
    address: '전주시',
    imageUrl: 'https://img/2.jpg',
    contentId: '126508',
    contentTypeId: '12',
  });
  assert.equal(normalizeTourSpot({ ...base, mapx: '' }), null);
  assert.equal(normalizeTourSpot({ ...base, mapy: 'abc' }), null);
  assert.equal(normalizeTourSpot({ ...base, title: undefined }), null);
  assert.equal(normalizeTourSpot(null), null);
  const category = (cat1, cat2) => normalizeTourSpot({ ...base, cat1, cat2 }).category;
  assert.deepEqual(
    [category('A01'), category('A02', 'A0205'), category('A02', 'A0202'), category('A03'), category('A04'), category('A05'), category(undefined)],
    ['자연', '예술', '로컬', '자연', '시장', '음식', '관광지'],
  );
  assert.equal(normalizeTourSpot({ ...base }).imageUrl, null);
  assert.equal(normalizeTourSpot({ ...base, addr1: undefined }).address, '');
});

test('축제는 끝나지 않은 전주 행사만, 진행 중 우선·시작일 순으로 최대 10개', () => {
  const item = (id, start, end, extra = {}) => ({
    contentid: id,
    title: `전주 ${id}`,
    eventstartdate: start,
    eventenddate: end,
    addr1: '전북 전주시',
    mapx: '127.1',
    mapy: '35.8',
    ...extra,
  });
  const today = '20261221';
  const result = toJeonjuFestivals(
    [
      item('future-late', '20270301', '20270310'),
      item('ended', '20261101', '20261220'),
      item('ongoing', '20261201', '20261231'),
      item('future-soon', '20261225', '20261226'),
      item('other-city', '20261201', '20261231', { title: '군산 축제', addr1: '전북 군산시' }),
      item('no-coords', '20261221', '20261221', { mapx: undefined, mapy: undefined }),
      { contentid: 'broken' },
    ],
    today,
  );
  assert.deepEqual(result.map((f) => f.id), ['ongoing', 'no-coords', 'future-soon', 'future-late']);
  const noCoords = result.find((f) => f.id === 'no-coords');
  assert.deepEqual([noCoords.isOngoing, noCoords.lat, noCoords.lng], [true, null, null]);
  assert.equal(result.find((f) => f.id === 'future-soon').isOngoing, false);
  const many = Array.from({ length: 15 }, (_, i) => item(`f${i}`, '20261201', '20261231'));
  assert.equal(toJeonjuFestivals(many, today).length, 10);
});

test('진행·예정 전주 행사가 없으면 최근 지난 행사를 표시와 함께 보여준다', () => {
  const item = (id, start, end, extra = {}) => ({
    contentid: id, title: `축제 ${id}`, eventstartdate: start, eventenddate: end, addr1: '전북 전주시', ...extra,
  });
  const today = '20270110';
  const result = toJeonjuFestivals(
    [
      item('may', '20260501', '20260510'),
      item('oct', '20261001', '20261012'),
      item('gunsan', '20261201', '20270131', { title: '군산 축제', addr1: '전북 군산시' }),
    ],
    today,
  );
  // 다른 도시의 진행 중 행사는 섞지 않고, 전주의 지난 행사를 종료일 최신순으로
  assert.deepEqual(result.map((f) => f.id), ['oct', 'may']);
  assert.equal(result[0].title, '지난 행사 · 축제 oct');
  assert.deepEqual([result[0].isEnded, result[0].isOngoing], [true, false]);

  // 진행 중인 행사가 하나라도 있으면 지난 행사는 내려가지 않는다
  const mixed = toJeonjuFestivals([item('oct', '20261001', '20261012'), item('now', '20270101', '20270120')], today);
  assert.deepEqual(mixed.map((f) => [f.id, f.title, f.isEnded]), [['now', '축제 now', false]]);
});

test('TourAPI는 법정동 코드로 조회한다: 관광지는 완산구·덕진구 모두, 축제는 전북 전체', async () => {
  const calls = [];
  const http = {
    get: (url, { params }) => {
      calls.push({ op: url.split('/').pop(), params });
      const item = { contentid: `${params.contentTypeId}-${params.lDongSignguCd}`, title: '장소', mapx: '127.1', mapy: '35.8' };
      return of({ data: { response: { header: { resultCode: '0000' }, body: { totalCount: 1, items: { item: [item] } } } } });
    },
  };
  const config = { get: (key) => ({ 'tourApi.key': 'test-key', 'tourApi.baseUrl': 'https://tour.test' })[key] };
  const service = new TourService(http, config);

  const spots = await service.getJeonjuSpots({ contentTypes: ['12', '14'] });
  assert.equal(spots.count, 4);
  assert.deepEqual(
    calls.map((c) => [c.op, c.params.contentTypeId, c.params.lDongRegnCd, c.params.lDongSignguCd]),
    [
      ['areaBasedList2', '12', '52', '111'],
      ['areaBasedList2', '12', '52', '113'],
      ['areaBasedList2', '14', '52', '111'],
      ['areaBasedList2', '14', '52', '113'],
    ],
  );
  // 예전 지역코드를 함께 보내면 결과가 다시 거의 비므로 섞지 않는다
  assert.ok(calls.every((c) => !('areaCode' in c.params) && !('sigunguCode' in c.params)));

  calls.length = 0;
  await service.getJeonjuFestivals();
  assert.equal(calls[0].op, 'searchFestival2');
  assert.equal(calls[0].params.lDongRegnCd, '52');
  assert.ok(!('areaCode' in calls[0].params));
});

test('contentTypes 쿼리는 콤마·반복 파라미터를 합치고 공백·중복을 정리한다', () => {
  assert.deepEqual(parseContentTypes('12, 14,12'), ['12', '14']);
  assert.deepEqual(parseContentTypes(['12', '14,39']), ['12', '14', '39']);
  assert.equal(parseContentTypes(undefined), undefined);
  assert.equal(parseContentTypes(''), undefined);
  assert.deepEqual(parseContentTypes('12,,14'), ['12', '', '14']); // 빈 항목은 검증에서 거절
});

test('운영 환경에서는 32자 이상 JWT_SECRET이 없으면 시작하지 않는다', () => {
  assert.throws(() => resolveJwtSecret({ NODE_ENV: 'production' }), /JWT_SECRET/);
  assert.throws(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'short-secret' }), /JWT_SECRET/);
  const strong = 'x'.repeat(32);
  assert.equal(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: strong }), strong);
  assert.equal(resolveJwtSecret({ JWT_SECRET: 'dev' }), 'dev');
  assert.ok(resolveJwtSecret({}).length > 0);
});

test('Prisma 오류 코드를 HTTP 상태로 바꾼다', () => {
  assert.equal(mapPrismaErrorCode('P2002').status, 409);
  assert.equal(mapPrismaErrorCode('P2025').status, 404);
  assert.equal(mapPrismaErrorCode('P2003').status, 409);
  assert.equal(mapPrismaErrorCode('P9999'), null);
  for (const code of ['P2002', 'P2025', 'P2003']) assert.match(mapPrismaErrorCode(code).message, /[가-힣]/);
});

test('TTL 캐시는 만료 뒤에도 stale 값을 남기고 용량을 넘으면 오래된 것부터 버린다', () => {
  let now = 0;
  const cache = new TtlCache(1000, 2, () => now);
  cache.set('a', 1);
  assert.equal(cache.get('a'), 1);
  now = 1500;
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.getStale('a'), 1);
  cache.set('b', 2);
  cache.getStale('a'); // a를 최근 사용으로
  cache.set('c', 3);
  assert.equal(cache.getStale('b'), undefined);
  assert.deepEqual([cache.getStale('a'), cache.get('c'), cache.size], [1, 3, 2]);
});

test('랭킹 정렬: 점수 → 수행자 수 → 조회자 수', () => {
  const c = (id, totalScore, performers, viewerCount) => ({ id, tripickScore: { totalScore }, performers, viewerCount });
  const sorted = [
    c('적은수행자', 100, 6, 900),
    c('낮은점수', 90, 50, 50),
    c('조회적음', 100, 8, 3),
    c('조회많음', 100, 8, 40),
  ].sort(compareRanking).map((x) => x.id);
  // 100점 동점끼리는 수행자 많은 순, 수행자도 같으면 조회자 많은 순. 점수가 낮으면 다른 값이 커도 뒤.
  assert.deepEqual(sorted, ['조회많음', '조회적음', '적은수행자', '낮은점수']);
});
