// 화면 렌더 스모크 테스트 — 브라우저 없이 각 라우트가 예외 없이 그려지는지 확인합니다.
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import BottomNav from '../components/BottomNav';
import CourseDetailPage from '../pages/CourseDetailPage';
import CreateCoursePage from '../pages/CreateCoursePage';
import HomePage from '../pages/HomePage';
import SmartCoursePage from '../pages/SmartCoursePage';
import TracePage from '../pages/TracePage';

beforeAll(() => {
  const map = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  });
  // react-router의 useLayoutEffect SSR 경고는 서버 렌더 특성상 정상이므로 숨깁니다.
  const original = console.error;
  vi.spyOn(console, 'error').mockImplementation((msg, ...rest) => {
    if (typeof msg === 'string' && msg.includes('useLayoutEffect does nothing on the server')) return;
    original(msg, ...rest);
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const render = (path) =>
  renderToString(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/mine" element={<HomePage mine />} />
        <Route path="/create" element={<CreateCoursePage />} />
        <Route path="/smart" element={<SmartCoursePage />} />
        <Route path="/courses/:courseId" element={<CourseDetailPage />} />
        <Route path="/trace/:courseId" element={<TracePage />} />
      </Routes>
      <BottomNav />
    </MemoryRouter>,
  );

describe('route smoke render', () => {
  test('홈: 검증 랭킹 TOP 5와 산정식', () => {
    const html = render('/');
    expect(html).toContain('검증된 코스 TOP 5');
    expect(html).toContain('TOP 1');
    expect(html).toContain('숨은 전주 보너스');
    expect(html).toContain('aria-label="주요 메뉴"');
    expect(html).toContain('src="/night.jpg"');
    expect(html).toContain('3428535_image2_1.jpg');
    expect(html).not.toContain('data:image/svg+xml');
    expect(html).toContain('더 많은 코스');
  });

  test('홈은 장소명과 테마를 함께 검색하고 공백을 무시한다', () => {
    const query = new URLSearchParams({ q: '연못전망', theme: '자연' });
    expect(render('/?' + query)).toContain('덕진공원 호수 산책');
    query.set('theme', '야경');
    expect(render('/?' + query)).toContain('일치하는 코스가 없어요');
  });

  test('내 코스는 브라우저에 저장된 코스만 보여 준다', () => {
    expect(render('/mine')).toContain('첫 코스를 만들어 보세요');
    const course = { id: 'test', title: '나의 산책', theme: '로컬', spots: [] };
    localStorage.setItem('tripick_user_courses', JSON.stringify([course]));
    try {
      const html = render('/mine');
      expect(html).toContain('나의 산책');
      expect(html).toContain('class="route-glyph"');
      expect(html).not.toContain('검증된 코스 TOP 5');
    } finally {
      localStorage.removeItem('tripick_user_courses');
    }
  });

  test('코스 상세: 좌표 대신 지점 이름, 앱과 같은 산정식', () => {
    const html = render('/courses/jeonju-night-walk');
    expect(html).toContain('전주 야경 산책로');
    expect(html).toContain('× (1 + 숨은 전주 보너스)');
    expect(html).not.toMatch(/위도|경도/);
  });

  test('없는 코스 id는 안내 화면', () => {
    expect(render('/courses/nope')).toContain('코스를 찾을 수 없어요');
    expect(render('/trace/nope')).toContain('코스를 찾을 수 없어요');
  });

  test('수행 화면: GPS 시작 버튼과 체험 모드 진입', () => {
    const html = render('/trace/seohak-art');
    expect(html).toContain('GPS 자동 체크인 시작');
    expect(html).toContain('체험 모드로 둘러보기');
    expect(html).not.toMatch(/35\.80\d+, 127/);
  });

  test('코스 만들기·자동 생성', () => {
    expect(render('/create')).toContain('내 코스 만들기');
    expect(render('/smart')).toContain('자동 코스 생성');
  });
});
