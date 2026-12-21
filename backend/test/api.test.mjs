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
};
let server;

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function newUser() {
  const { body } = await call('/auth/dev-login', { method: 'POST', body: { deviceId: randomUUID() } });
  return body.accessToken;
}

const spot = (id, lat, lng) => ({ id, name: id, lat, lng });
const SPOTS = [spot('a', 35.82, 127.14), spot('b', 35.821, 127.141), spot('c', 35.822, 127.142)];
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
