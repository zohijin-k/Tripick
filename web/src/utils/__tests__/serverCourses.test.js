import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { normalizeServerCourse } from '../../api/courseApi';
import { courseImageFor } from '../../data/courseImages';

const serverCourse = (extra = {}) => ({
  id: 'jeonju-gukbap-road',
  title: '새벽 콩나물국밥 로드',
  area: '전주',
  theme: '미식',
  distance: '2.3km',
  spotCount: 2,
  completionRate: 0,
  averageRating: 0,
  performers: 0,
  tripickScore: { verifiedHiddenSpotCount: 0, totalScore: 0 },
  spots: [
    { id: 'jgr-1', name: '풍남문', lat: 35.8134, lng: 127.1467, isHidden: false },
    { id: 'jgr-2', name: '남부시장', lat: 35.8102, lng: 127.1431, imageUrl: 'http://tong.visitkorea.or.kr/a.jpg' },
  ],
  ...extra,
});

describe('서버 코스 변환', () => {
  test('시드 코스 사진을 붙이고 장소는 방문 전 상태로 시작한다', () => {
    const course = normalizeServerCourse(serverCourse());
    expect(course.imageUrl).toBe('https://tong.visitkorea.or.kr/cms/resource/35/3428535_image2_1.jpg');
    expect(course.spots.map((s) => s.visited)).toEqual([false, false]);
    expect(course.spots[1].imageUrl).toBe('https://tong.visitkorea.or.kr/a.jpg');
    expect(course.isServerCourse).toBe(true);
  });

  test('필수 값이 없거나 장소가 비면 버린다', () => {
    expect(normalizeServerCourse(null)).toBeNull();
    expect(normalizeServerCourse({ id: 'x', title: 'y' })).toBeNull();
    expect(normalizeServerCourse(serverCourse({ spots: [{ id: 'a' }] }))).toBeNull();
  });

  test('사용자 코스는 직접 선택한 사진, 장소 사진, 테마 사진 순서로 표시한다', () => {
    const course = { id: 'user-1', isUserCreated: true, theme: '야경', title: '덕진공원', spots: [{ name: '한벽당' }] };
    expect(courseImageFor(course)).toBe('/night.jpg');
    const withSpot = { ...course, spots: [{ name: '한벽당', imageUrl: '/spot.jpg' }] };
    expect(courseImageFor(withSpot)).toBe('/spot.jpg');
    expect(courseImageFor({ ...withSpot, imageUrl: '/mine.jpg' })).toBe('/mine.jpg');
    expect(courseImageFor({ ...withSpot, imageUrl: 'data:image/svg+xml,old' })).toBe('/spot.jpg');
    expect(courseImageFor({ theme: '야경', spots: [] })).toBeUndefined();
  });

  test('사진 없는 시드와 기존 코스의 대표 사진을 찾는다', () => {
    expect(courseImageFor({ id: 'any', imageUrl: '/mine.jpg' })).toBe('/mine.jpg');
    expect(courseImageFor({ id: 'jeonju-night-walk' })).toBe('/night.jpg');
    expect(courseImageFor({ id: 'smart-1', title: '나만의 가맥 투어' })).toContain('3537099');
    expect(courseImageFor({ id: 'smart-2', title: '무명', spots: [{ imageUrl: '/s.jpg' }] })).toBe('/s.jpg');
    expect(courseImageFor({ id: 'smart-3', title: '무명', spots: [] })).toBeUndefined();
  });
});

describe('서버 코스 불러오기', () => {
  beforeEach(() => {
    const data = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, String(value)),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function loadStore(fetchImpl) {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.test/api');
    vi.stubGlobal('fetch', vi.fn(fetchImpl));
    vi.resetModules();
    return import('../serverCourses');
  }

  test('성공하면 ready, 같은 페이지에서는 다시 받지 않는다', async () => {
    const store = await loadStore(async () => ({ ok: true, json: async () => [serverCourse()] }));
    expect(store.getServerCoursesState().status).toBe('loading');
    await store.loadServerCourses();
    expect(store.getServerCoursesState().status).toBe('ready');
    expect(store.getServerCourses().map((c) => c.id)).toEqual(['jeonju-gukbap-road']);
    await store.loadServerCourses();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('새로고침하면 저장한 코스를 먼저 보여 주고 서버 오류에도 유지한다', async () => {
    const first = await loadStore(async () => ({ ok: true, json: async () => [serverCourse()] }));
    await first.loadServerCourses();
    const next = await loadStore(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    expect(next.getServerCoursesState().status).toBe('ready');
    expect(next.getServerCourses()).toEqual(first.getServerCourses());
    await next.loadServerCourses();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(next.getServerCourses()).toEqual(first.getServerCourses());
  });

  test('서버 오류면 failed (화면은 예시 코스로 대신)', async () => {
    const store = await loadStore(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    await store.loadServerCourses();
    expect(store.getServerCoursesState()).toMatchObject({ status: 'failed', courses: null });
  });

  test('서버 주소가 없으면 요청하지 않는다', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubGlobal('fetch', vi.fn());
    vi.resetModules();
    const store = await import('../serverCourses');
    expect(store.getServerCoursesState().status).toBe('disabled');
    await store.loadServerCourses();
    expect(fetch).not.toHaveBeenCalled();
  });
});
