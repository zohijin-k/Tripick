// 빌드한 서버를 임시 PostgreSQL에 연결해 HTTP로 검사한다.
// 운영 DB를 건드리지 않도록 DATABASE_URL이 아니라 TEST_DATABASE_URL만 사용한다.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('TEST_DATABASE_URL이 필요합니다. backend/README.md의 테스트 항목을 참고하세요.');

const port = Number(process.env.TEST_PORT ?? 3917);
const base = `http://127.0.0.1:${port}/api`;
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: String(port),
  JWT_SECRET: 'test-only-secret',
  TOUR_API_KEY: '',
  NODE_ENV: 'test',
  // 요청 제한 검사가 기본값(분당 20회)을 전제로 하므로 외부 환경 변수의 영향을 받지 않게 고정한다.
  THROTTLE_AUTH_LIMIT: '20',
  THROTTLE_GLOBAL_LIMIT: '300',
};
let server;

// 서버는 Render 프록시 뒤를 가정해 X-Forwarded-For 마지막 값을 클라이언트 IP로 본다.
// 요청 제한(IP 단위)이 다른 검사에 끼어들지 않도록 기본은 요청마다 다른 IP를 쓰고,
// 요청 제한 자체를 검사할 때만 ip를 고정한다.
const randomIp = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;

async function call(path, { method = 'GET', body, token, ip = randomIp() } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function newUser(ip) {
  const { status, body } = await call('/auth/dev-login', { method: 'POST', body: { deviceId: randomUUID() }, ip });
  assert.equal(status, 201);
  return body.accessToken;
}

const spot = (id, lat, lng) => ({ id, name: id, lat, lng });
// 서로 100m 이내(약 43m 간격) — 연달아 GPS 체크인해도 서버 이동 속도 검사(반경 여유 100m)에 걸리지 않는다.
const SPOTS = [spot('a', 35.82, 127.14), spot('b', 35.8203, 127.1403), spot('c', 35.8206, 127.1406)];
const coursePayload = (id, spots = SPOTS, title = '검사 코스') => ({
  id, title, area: '전주', theme: '로컬', distance: '1km', spots,
});
const saveCourse = (token, payload) => call('/courses', { method: 'POST', token, body: payload });
const checkIn = (token, id, spotId, extra = { distanceMeters: 10, speedKmh: 4 }) =>
  call(`/courses/${id}/checkins`, { method: 'POST', token, body: { spotId, ...extra } });
const review = (token, id, rating) =>
  call(`/courses/${id}/reviews`, { method: 'POST', token, body: { rating } });

before(async () => {
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], { cwd, env, stdio: 'ignore' });
  execFileSync('node', ['prisma/seed.js'], { cwd, env, stdio: 'ignore' });
  server = spawn('node', ['dist/main'], { cwd, env, stdio: 'ignore' });
  for (let i = 0; i < 100; i += 1) {
    if (server.exitCode !== null) throw new Error(`서버가 시작되지 않았습니다 (exit ${server.exitCode}).`);
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('서버가 10초 안에 응답하지 않았습니다.');
});
after(() => server?.kill());

test('시드 코스와 남의 코스는 덮어쓸 수 없다', async () => {
  const [owner, stranger] = [await newUser(), await newUser()];
  const id = randomUUID();
  assert.equal((await saveCourse(owner, coursePayload(id))).status, 201);

  for (const target of ['gaekridan-cafe', id]) {
    const before = (await call(`/courses/${target}`)).body;
    assert.equal((await saveCourse(stranger, coursePayload(target, SPOTS, '덮어쓰기'))).status, 403);
    assert.deepEqual((await call(`/courses/${target}`)).body, before);
  }
});

test('코스를 고쳐도 남은 장소의 체크인은 유지되고 완주율이 다시 계산된다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  for (const { id: spotId } of SPOTS) await checkIn(walker, id, spotId);
  const done = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(done.completionRate, 100);
  assert.ok(done.completedAt);

  // 제목만 변경: 기록과 완주 시각이 그대로여야 한다
  const renamed = (await saveCourse(owner, coursePayload(id, SPOTS, '새 제목'))).body;
  assert.equal(renamed.title, '새 제목');
  assert.equal(renamed.performers, 1);
  assert.deepEqual((await call(`/courses/${id}/trace`, { token: walker })).body, done);

  // 장소 하나 추가 → 3/4
  const added = [...SPOTS, spot('d', 35.823, 127.143)];
  await saveCourse(owner, coursePayload(id, added));
  let trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(trace.completionRate, 75);
  assert.equal(trace.completedAt, null);

  // 두 곳 제거 + 순서 변경 → 남은 a만 2곳 중 1곳
  const reordered = (await saveCourse(owner, coursePayload(id, [added[3], added[0]]))).body;
  assert.deepEqual(reordered.spots.map((item) => item.name), ['d', 'a']);
  trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(trace.completionRate, 50);
  assert.deepEqual(trace.visitedSpotIds, [reordered.spots[1].id]);
});

test('서버가 준 장소 ID로 다시 저장해도 같은 장소로 이어진다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  const saved = (await saveCourse(owner, coursePayload(id))).body;
  await checkIn(walker, id, 'a');
  const resaved = (await saveCourse(owner, coursePayload(id, saved.spots))).body;
  assert.deepEqual(resaved.spots.map((item) => item.id), saved.spots.map((item) => item.id));
  assert.equal((await checkIn(walker, id, 'b')).body.visitedSpotIds.length, 2);
});

test('체크인 반경보다 멀리 옮긴 장소는 이전 체크인을 잇지 않는다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  await checkIn(walker, id, 'a');
  await saveCourse(owner, coursePayload(id, [{ ...SPOTS[0], lat: 35.83 }, SPOTS[1], SPOTS[2]]));
  const trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.deepEqual([trace.visitedSpotIds, trace.completionRate], [[], 0]);
});

test('체크인은 50m·144km/h를 넘으면 거부하고 체험 기록은 점수에서 뺀다', async () => {
  const [owner, walker, demo] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  assert.equal((await checkIn(walker, id, 'a', { distanceMeters: 50 })).status, 201);
  assert.equal((await checkIn(walker, id, 'b', { distanceMeters: 50.1 })).status, 400);
  assert.equal((await checkIn(walker, id, 'b', { distanceMeters: 10, speedKmh: 145 })).status, 400);
  assert.equal((await checkIn(walker, id, 'b', {})).status, 400);

  for (const { id: spotId } of SPOTS) await checkIn(demo, id, spotId, { isManual: true });
  await review(demo, id, 1);
  const course = (await call(`/courses/${id}`)).body;
  assert.equal(course.performers, 1);
  assert.equal(course.averageRating, 0);
});

test('TRIPICK Score와 리뷰 가중치가 공개한 산정식과 같다', async () => {
  const [owner, full, partial] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  for (const { id: spotId } of SPOTS) await checkIn(full, id, spotId);
  await checkIn(partial, id, 'a');
  await review(full, id, 5);
  await review(partial, id, 1);
  const course = (await call(`/courses/${id}`)).body;
  // 가중 평균 (5×1 + 1×⅓) / (1 + ⅓) = 4.0, 완주율 1/2 = 50%, 수행자 2명, 한옥마을 핵심권 밖 ×1.2
  assert.equal(course.averageRating, 4);
  assert.equal(course.completionRate, 50);
  const expected = (0.5 * 50 + 0.3 * 80 + 0.2 * ((Math.log10(3) / 2) * 100)) * 1.2;
  assert.ok(Math.abs(course.tripickScore.totalScore - expected) < 0.01);
});

test('초기화하면 내 체크인만 지우고 리뷰는 남긴다', async () => {
  const [owner, me, other] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  await checkIn(me, id, 'a');
  await checkIn(other, id, 'a');
  await review(me, id, 4);
  assert.equal((await call(`/courses/${id}/trace`, { method: 'DELETE', token: me })).status, 200);
  assert.deepEqual((await call(`/courses/${id}/trace`, { token: me })).body.visitedSpotIds, []);
  assert.equal((await call(`/courses/${id}/trace`, { token: other })).body.visitedSpotIds.length, 1);
  assert.equal((await call(`/courses/${id}/reviews`)).body.length, 1);
  assert.equal((await call(`/courses/${id}/trace`, { method: 'DELETE' })).status, 401);
});

test('완주 시각은 처음 완주한 때로 유지된다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  for (const { id: spotId } of SPOTS) await checkIn(walker, id, spotId);
  const first = (await call(`/courses/${id}/trace`, { token: walker })).body.completedAt;
  await checkIn(walker, id, 'a');
  const again = await call(`/courses/${id}/trace/complete`, { method: 'POST', token: walker });
  assert.equal(again.body.completedAt, first);
});

test('같은 이메일은 대소문자가 달라도, 동시에 가입해도 한 번만 가입된다', async () => {
  const name = randomUUID();
  const register = (email) =>
    call('/auth/register', { method: 'POST', body: { email, nickname: '검사', password: 'secret1' } });
  const results = await Promise.all([register(`${name}@Example.com`), register(`${name}@example.com`)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await register(`${name.toUpperCase()}@EXAMPLE.com`)).status, 409);
});

test('탈퇴한 계정의 토큰은 401이다', async () => {
  const token = await newUser();
  assert.equal((await call('/auth/me', { method: 'DELETE', token })).status, 200);
  assert.equal((await call('/courses/gaekridan-cafe/trace', { token })).status, 401);
});

test('좌표 범위를 벗어난 코스는 저장하지 않는다', async () => {
  const token = await newUser();
  assert.equal((await saveCourse(token, coursePayload(randomUUID(), [spot('x', 999, 127)]))).status, 400);
  assert.equal((await call('/courses/nearby?lat=999&lng=127', { token })).status, 400);
});

test('TourAPI 키가 없으면 관광지 API만 503이다', async () => {
  assert.equal((await call('/tour/spots/jeonju')).status, 503);
  assert.equal((await call('/courses')).status, 200);
});

// ─── 품질 개선 검사 ──────────────────────────────────────────────────────────

const FAR_SPOTS = [spot('far-a', 35.82, 127.14), spot('far-b', 35.84, 127.16)]; // 약 2.9km

test('헬스체크는 DB 연결 상태를 함께 알려준다', async () => {
  const { status, body } = await call('/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok', service: 'tripick-backend', db: 'up' });
});

test('요청 제한은 보통 사용 흐름을 막지 않고, 같은 IP의 반복 로그인만 429로 막는다', async () => {
  const ip = '203.0.113.10';
  const owner = await newUser(ip);
  const walker = await newUser(ip);
  const id = randomUUID();
  const steps = [
    await call('/courses', { method: 'POST', token: owner, ip, body: coursePayload(id) }),
    await call('/courses', { ip }),
    await call(`/courses/${id}`, { ip }),
  ];
  for (const { id: spotId } of SPOTS) {
    steps.push(await call(`/courses/${id}/checkins`, { method: 'POST', token: walker, ip, body: { spotId, distanceMeters: 10, speedKmh: 4 } }));
  }
  steps.push(await call(`/courses/${id}/reviews`, { method: 'POST', token: walker, ip, body: { rating: 5 } }));
  steps.push(await call(`/courses/${id}/trace`, { token: walker, ip }));
  steps.push(await call('/auth/me', { token: walker, ip }));
  steps.push(await call('/courses/my', { token: owner, ip }));
  assert.ok(steps.every((step) => step.status < 400), JSON.stringify(steps.map((step) => step.status)));

  // 다른 IP에서 dev-login을 몰아서 보내면 한도(분당 20회)를 넘는 순간부터 429
  const burstIp = '203.0.113.99';
  const statuses = [];
  for (let i = 0; i < 25; i += 1) {
    const result = await call('/auth/dev-login', { method: 'POST', body: { deviceId: randomUUID() }, ip: burstIp });
    statuses.push(result.status);
    if (result.status === 429) assert.match(result.body.message, /요청이 너무 많습니다/);
  }
  assert.equal(statuses.filter((s) => s === 201).length, 20);
  assert.equal(statuses.filter((s) => s === 429).length, 5);
  // 다른 IP와 로그인이 필요 없는 조회는 영향이 없다
  assert.equal((await call('/auth/dev-login', { method: 'POST', body: { deviceId: randomUUID() }, ip: '203.0.113.100' })).status, 201);
  assert.equal((await call('/courses', { ip: burstIp })).status, 200);
});

test('기기 ID는 8~128자로 필수이고, 같은 기기 ID는 같은 계정이다', async () => {
  for (const body of [{}, { deviceId: '' }, { deviceId: 'short' }, { deviceId: 'x'.repeat(129) }]) {
    assert.equal((await call('/auth/dev-login', { method: 'POST', body })).status, 400, JSON.stringify(body));
  }
  const deviceId = `rn-${Date.now()}-abc123`;
  const first = await call('/auth/dev-login', { method: 'POST', body: { deviceId } });
  const again = await call('/auth/dev-login', { method: 'POST', body: { deviceId } });
  assert.equal(first.status, 201);
  assert.equal(first.body.user.id, again.body.user.id);
});

test('직전 GPS 체크인 장소에서 순간이동하면 서버가 거부하고 체험 체크인은 막지 않는다', async () => {
  const [owner, walker, demo] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id, FAR_SPOTS));
  assert.equal((await checkIn(walker, id, 'far-a')).status, 201);
  // 기기가 보낸 속도는 정상(4km/h)이어도 장소 좌표·시각으로 계산하면 2.9km를 몇 ms 만에 이동
  const rejected = await checkIn(walker, id, 'far-b');
  assert.equal(rejected.status, 400);
  assert.match(rejected.body.message, /너무 빠르게 이동/);
  const trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(trace.visitedSpotIds.length, 1);
  // 같은 장소를 다시 체크인하는 것은 이동이 아니다
  assert.equal((await checkIn(walker, id, 'far-a')).status, 201);
  // 체험 모드는 속도 검사 대상이 아니다
  assert.equal((await checkIn(demo, id, 'far-a', { isManual: true })).status, 201);
  assert.equal((await checkIn(demo, id, 'far-b', { isManual: true })).status, 201);
});

test('코스 제작자 본인의 수행 기록과 리뷰는 공개 지표·점수에서 빠진다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  for (const { id: spotId } of SPOTS) {
    assert.equal((await checkIn(owner, id, spotId)).status, 201); // 제작자도 걸을 수는 있다
  }
  await review(owner, id, 1);
  let course = (await call(`/courses/${id}`)).body;
  assert.deepEqual([course.performers, course.averageRating, course.trustMetrics.reviewCount], [0, 0, 0]);

  for (const { id: spotId } of SPOTS) await checkIn(walker, id, spotId);
  await review(walker, id, 5);
  course = (await call(`/courses/${id}`)).body;
  assert.deepEqual([course.performers, course.completionRate, course.averageRating], [1, 100, 5]);
  const reviews = (await call(`/courses/${id}/reviews`)).body;
  assert.equal(reviews.length, 2);
  assert.equal(reviews.find((item) => item.rating === 1).weight, 0);
  assert.equal(reviews.find((item) => item.rating === 5).weight, 1);
});

test('GPS 체크인이 없는 리뷰는 가중치 0이고 초기화하면 다시 0이 된다', async () => {
  const [owner, noTrace, walker] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));

  // 한 번도 걷지 않은 사람의 리뷰
  assert.equal((await review(noTrace, id, 5)).body.weight, 0);
  let course = (await call(`/courses/${id}`)).body;
  assert.deepEqual([course.averageRating, course.trustMetrics.reviewCount], [0, 0]);

  // 완주 후 리뷰 → 1, 초기화 → 0 (리뷰는 남는다)
  for (const { id: spotId } of SPOTS) await checkIn(walker, id, spotId);
  await review(walker, id, 3);
  course = (await call(`/courses/${id}`)).body;
  assert.deepEqual([course.averageRating, course.trustMetrics.reviewCount], [3, 1]);
  await call(`/courses/${id}/trace`, { method: 'DELETE', token: walker });
  course = (await call(`/courses/${id}`)).body;
  assert.deepEqual([course.averageRating, course.trustMetrics.reviewCount, course.performers], [0, 0, 0]);
  const reviews = (await call(`/courses/${id}/reviews`)).body;
  assert.equal(reviews.length, 2);
  assert.ok(reviews.every((item) => item.weight === 0 && item.completionRate === 0));
});

test('장소 별점은 체크인한 장소에만, 1~5점으로 남기고 체험 별점은 집계하지 않는다', async () => {
  const [owner, walker, demo, stranger] = [await newUser(), await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  const rate = (token, spotId, rating) =>
    call(`/courses/${id}/checkins/${spotId}/rating`, { method: 'POST', token, body: { rating } });

  assert.equal((await rate(stranger, 'a', 5)).status, 400); // 체크인하지 않음
  await checkIn(walker, id, 'a');
  assert.equal((await rate(walker, 'b', 5)).status, 400); // 다른 장소
  assert.equal((await rate(walker, 'zzz', 5)).status, 404); // 없는 장소
  assert.equal((await rate(walker, 'a', 6)).status, 400);
  assert.equal((await rate(walker, 'a', 0)).status, 400);
  assert.equal((await rate(walker, 'a', 4)).status, 201);
  await checkIn(demo, id, 'a', { isManual: true });
  assert.equal((await rate(demo, 'a', 1)).status, 201);
  assert.equal((await call(`/courses/${id}/checkins/a/rating`, { method: 'POST', body: { rating: 3 } })).status, 401);

  const spotA = (await call(`/courses/${id}`)).body.spots.find((item) => item.name === 'a');
  assert.deepEqual([spotA.rating, spotA.ratingCount], [4, 1]);
});

test('코스 삭제는 제작자만 할 수 있다', async () => {
  const [owner, stranger] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  assert.equal((await call(`/courses/${id}`, { method: 'DELETE', token: stranger })).status, 403);
  assert.equal((await call('/courses/gaekridan-cafe', { method: 'DELETE', token: stranger })).status, 403);
  assert.equal((await call(`/courses/${id}`, { method: 'DELETE' })).status, 401);
  assert.equal((await call(`/courses/${randomUUID()}`, { method: 'DELETE', token: owner })).status, 404);
  assert.equal((await call(`/courses/${id}`)).status, 200);
  assert.deepEqual((await call(`/courses/${id}`, { method: 'DELETE', token: owner })).body, { deleted: true });
  assert.equal((await call(`/courses/${id}`)).status, 404);
  assert.ok(!(await call('/courses')).body.some((course) => course.id === id));
});

test('입력값 검증: 길이·개수·중복·URL·예약 ID를 거절한다', async () => {
  const token = await newUser();
  const invalid = [
    coursePayload(randomUUID(), SPOTS, '가'.repeat(61)),
    coursePayload(randomUUID(), SPOTS, '   '),
    coursePayload(randomUUID(), Array.from({ length: 16 }, (_, i) => spot(`s${i}`, 35.82, 127.14))),
    coursePayload(randomUUID(), [spot('dup', 35.82, 127.14), spot('dup', 35.8203, 127.1403)]),
    coursePayload(randomUUID(), [{ ...SPOTS[0], imageUrl: 'javascript:alert(1)' }]),
    coursePayload(randomUUID(), [{ ...SPOTS[0], imageUrl: 'ftp://example.com/a.jpg' }]),
    coursePayload(randomUUID(), [{ ...SPOTS[0], name: '가'.repeat(101) }]),
    coursePayload('ranking'),
    coursePayload('nearby'),
    coursePayload('abc'),
    coursePayload('has space'),
    coursePayload('x'.repeat(65)),
    { ...coursePayload(randomUUID()), recommendationReasons: Array.from({ length: 11 }, () => '이유') },
    { ...coursePayload(randomUUID()), spots: [] },
  ];
  for (const payload of invalid) {
    const { status } = await saveCourse(token, payload);
    assert.equal(status, 400, JSON.stringify(payload).slice(0, 120));
  }

  // http 이미지는 https로 올려 저장하고, 빈 문자열은 사진 없음
  const id = `smart-${Date.now()}`;
  const saved = await saveCourse(token, coursePayload(id, [
    { ...SPOTS[0], imageUrl: 'http://tong.visitkorea.or.kr/cms/resource/59/3351559_image2_1.jpg' },
    { ...SPOTS[1], imageUrl: '' },
  ]));
  assert.equal(saved.status, 201);
  assert.equal(saved.body.spots[0].imageUrl, 'https://tong.visitkorea.or.kr/cms/resource/59/3351559_image2_1.jpg');
  assert.equal(saved.body.spots[1].imageUrl, undefined);

  // 앱처럼 화면용 필드를 함께 보내도 무시하고 저장한다
  const appPayload = { ...coursePayload(randomUUID()), spotCount: 3, performers: 99, spots: SPOTS.map((s) => ({ ...s, visited: false })) };
  assert.equal((await saveCourse(token, appPayload)).status, 201);

  assert.equal((await call(`/courses/${id}/reviews`, { method: 'POST', token, body: { rating: 5, comment: '가'.repeat(501) } })).status, 400);
  assert.equal((await call(`/courses/${id}/reviews`, { method: 'POST', token, body: { rating: 5, comment: '가'.repeat(500) } })).status, 201);
  const register = (body) => call('/auth/register', { method: 'POST', body });
  assert.equal((await register({ email: `${randomUUID()}@example.com`, nickname: '가'.repeat(21), password: 'secret1' })).status, 400);
  assert.equal((await register({ email: `${randomUUID()}@example.com`, nickname: '검사', password: 'x'.repeat(129) })).status, 400);
  assert.equal((await call('/auth/me', { method: 'PATCH', token, body: { nickname: '가'.repeat(21) } })).status, 400);
});

test('contentTypes는 알려진 2자리 관광타입만, 중복 제거 후 8개까지 받는다', async () => {
  for (const query of ['12,99', 'abc', '12,1', '12;14', '%2C']) {
    const { status, body } = await call(`/tour/spots/jeonju?contentTypes=${query}`);
    assert.equal(status, 400, query);
    assert.ok(Array.isArray(body.message) || typeof body.message === 'string');
  }
  assert.equal((await call('/tour/spots/jeonju?page=101')).status, 400);
  // 형식이 맞으면 검증을 통과하고, 키가 없는 테스트 서버에서는 503
  for (const query of ['12,14', '12,14,15,25,28,32,38,39', '12,14,15,25,28,32,38,39,12,14', ' 12 , 14 ', '']) {
    assert.equal((await call(`/tour/spots/jeonju?contentTypes=${encodeURIComponent(query)}`)).status, 503, query);
  }
  assert.equal((await call('/tour/spots/jeonju?contentTypes=12&contentTypes=14')).status, 503);
});

test('같은 ID로 동시에 코스를 만들면 하나만 저장되고 나머지는 409·403이다', async () => {
  const users = await Promise.all(Array.from({ length: 5 }, () => newUser()));
  const id = `race-${randomUUID()}`;
  const results = await Promise.all(users.map((token) => saveCourse(token, coursePayload(id))));
  const statuses = results.map((result) => result.status);
  assert.equal(statuses.filter((status) => status === 201).length, 1, JSON.stringify(statuses));
  assert.ok(statuses.every((status) => [201, 403, 409].includes(status)), JSON.stringify(statuses));
  for (const result of results.filter((r) => r.status === 409)) {
    assert.equal(typeof result.body.message, 'string');
    assert.equal(result.body.stack, undefined);
  }
});

test('동시에 체크인해도 완주율·완주 시각이 어긋나지 않는다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  const results = await Promise.all(SPOTS.map(({ id: spotId }) => checkIn(walker, id, spotId)));
  assert.ok(results.every((result) => result.status === 201), JSON.stringify(results.map((r) => r.status)));
  const trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(trace.completionRate, 100);
  assert.ok(trace.completedAt);
  assert.equal(trace.visitedSpotIds.length, 3);
});

test('코스를 고쳐 남은 장소를 모두 들른 상태가 되면 완주 시각을 기록한다', async () => {
  const [owner, walker] = [await newUser(), await newUser()];
  const id = randomUUID();
  await saveCourse(owner, coursePayload(id));
  await checkIn(walker, id, 'a');
  await checkIn(walker, id, 'b');
  assert.equal((await call(`/courses/${id}/trace`, { token: walker })).body.completedAt, null);
  await saveCourse(owner, coursePayload(id, SPOTS.slice(0, 2)));
  const trace = (await call(`/courses/${id}/trace`, { token: walker })).body;
  assert.equal(trace.completionRate, 100);
  assert.ok(trace.completedAt);
});

test('검증 랭킹은 수행자 5명 이상·평점 있는 코스만 보여 주고 전체 목록에서도 앞에 온다', async () => {
  const owner = await newUser();
  const [verifiedId, pendingId] = [randomUUID(), randomUUID()];
  await saveCourse(owner, coursePayload(verifiedId));
  await saveCourse(owner, coursePayload(pendingId));
  const walkers = await Promise.all(Array.from({ length: 5 }, () => newUser()));
  for (const [index, walker] of walkers.entries()) {
    await checkIn(walker, verifiedId, 'a');
    if (index < 4) await checkIn(walker, pendingId, 'a');
  }
  await review(walkers[0], verifiedId, 4);
  await review(walkers[0], pendingId, 5);

  const ranking = (await call('/courses/ranking')).body;
  assert.ok(ranking.every((course) => course.isVerified && course.performers >= 5 && course.averageRating > 0));
  assert.ok(ranking.some((course) => course.id === verifiedId));
  assert.ok(!ranking.some((course) => course.id === pendingId));

  const all = (await call('/courses')).body;
  const firstUnverified = all.findIndex((course) => !course.isVerified);
  assert.ok(firstUnverified === -1 || all.slice(firstUnverified).every((course) => !course.isVerified));
  assert.equal(all.find((course) => course.id === pendingId).isVerified, false);
});

test('예상하지 못한 오류도 스택 없이 JSON으로 응답한다', async () => {
  const { status, body } = await call('/courses/does-not-exist');
  assert.equal(status, 404);
  assert.deepEqual(Object.keys(body).sort(), ['error', 'message', 'statusCode'].sort());
  assert.equal(body.message, '코스를 찾을 수 없습니다.');
});

test('레거시 PBKDF2 비밀번호로 로그인하면 scrypt로 다시 저장한다', async () => {
  const { pbkdf2Sync, randomBytes } = await import('node:crypto');
  const { PrismaClient } = (await import('@prisma/client')).default;
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const email = `${randomUUID()}@example.com`;
    assert.equal((await call('/auth/register', { method: 'POST', body: { email, nickname: '레거시', password: 'oldpass1' } })).status, 201);
    const salt = randomBytes(16).toString('hex');
    const legacy = `${salt}:${pbkdf2Sync('oldpass1', salt, 120000, 32, 'sha256').toString('hex')}`;
    await prisma.user.update({ where: { email }, data: { passwordHash: legacy } });

    assert.equal((await call('/auth/login', { method: 'POST', body: { email, password: 'wrong-pass' } })).status, 401);
    assert.equal((await prisma.user.findUnique({ where: { email } })).passwordHash, legacy);
    assert.equal((await call('/auth/login', { method: 'POST', body: { email, password: 'oldpass1' } })).status, 201);
    assert.match((await prisma.user.findUnique({ where: { email } })).passwordHash, /^scrypt\$/);
    assert.equal((await call('/auth/login', { method: 'POST', body: { email, password: 'oldpass1' } })).status, 201);
    assert.equal((await call('/auth/login', { method: 'POST', body: { email: `${randomUUID()}@example.com`, password: 'oldpass1' } })).status, 401);
  } finally {
    await prisma.$disconnect();
  }
});

test('코스 조회자는 사람 단위로 한 번만 세고, 제작자 본인은 세지 않는다', async () => {
  const [owner, viewer, other] = [await newUser(), await newUser(), await newUser()];
  const id = randomUUID();
  assert.equal((await saveCourse(owner, coursePayload(id))).status, 201);

  const view = (token) => call(`/courses/${id}/views`, { method: 'POST', token });
  assert.deepEqual((await view(owner)).body, { recorded: false });
  assert.deepEqual((await view(viewer)).body, { recorded: true });
  assert.deepEqual((await view(viewer)).body, { recorded: true }, '다시 봐도 오류 없이 1명으로 유지');
  await view(other);

  const detail = (await call(`/courses/${id}`)).body;
  assert.equal(detail.viewerCount, 2);
  const emptyId = randomUUID();
  await saveCourse(owner, coursePayload(emptyId)); // invalidate the list cache
  const list = (await call('/courses')).body;
  assert.deepEqual(list.find(course => course.id === id), detail);
  assert.equal(list.find(course => course.id === emptyId).viewerCount, 0);
  assert.equal((await call(`/courses/${id}/views`, { method: 'POST' })).status, 401, '로그인 없이는 기록하지 않는다');
  assert.equal((await call(`/courses/${randomUUID()}/views`, { method: 'POST', token: viewer })).status, 404);
});
