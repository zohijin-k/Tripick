import { fetchServerCourses } from '../api/courseApi';
import { getApiBaseUrl } from '../api/tourApi';

/**
 * 서버 코스 목록 저장소.
 * - 한 번 받은 목록은 sessionStorage에 두어, 새로고침·직접 링크에서도 바로 보여 줍니다.
 * - 캐시가 있어도 페이지를 열 때마다 한 번은 새로 받아 최신 수치로 바꿉니다.
 * status: 'disabled'(서버 주소 없음) | 'loading' | 'ready' | 'failed'
 */
const CACHE_KEY = 'tripick_server_courses_v1';

function readCache() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? 'null');
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(courses) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(courses));
  } catch {
    // 비공개 모드·용량 초과: 캐시 없이 동작
  }
}

const initialCourses = typeof sessionStorage === 'undefined' ? null : readCache();
let state = {
  courses: initialCourses,
  status: !getApiBaseUrl() ? 'disabled' : initialCourses ? 'ready' : 'loading',
};
let inflight = null;
let refreshed = false;
const listeners = new Set();

function setState(next) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function subscribeServerCourses(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getServerCoursesState() {
  return state;
}

export function getServerCourses() {
  return state.courses;
}

/** 서버 목록을 (페이지당 한 번) 새로 받습니다. 실패하면 캐시를 유지하고, 캐시도 없으면 failed. */
export function loadServerCourses() {
  if (state.status === 'disabled') return Promise.resolve(null);
  if (inflight) return inflight;
  if (refreshed) return Promise.resolve(state.courses);
  if (!state.courses) setState({ status: 'loading' });
  inflight = fetchServerCourses()
    .then((courses) => {
      if (courses && courses.length > 0) {
        writeCache(courses);
        setState({ courses, status: 'ready' });
      } else if (!state.courses) {
        setState({ status: 'failed' });
      }
      return state.courses;
    })
    .catch(() => {
      if (!state.courses) setState({ status: 'failed' });
      return state.courses;
    })
    .finally(() => {
      inflight = null;
      refreshed = true;
    });
  return inflight;
}
