import mockCourses from '../data/mockCourses';
import { getServerCourses } from './serverCourses';

const STORAGE_KEY = 'tripick_user_courses';

export function getUserCourses() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** @returns {boolean} 저장 성공 여부 (용량 초과·비공개 모드에서는 false) */
export function saveUserCourse(course) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...getUserCourses(), course]));
    return true;
  } catch {
    return false;
  }
}

/**
 * id로 코스를 찾습니다. 서버 코스 → 내장 예시 코스 → 이 브라우저에 저장한 코스 순입니다.
 * 사용자 코스는 매번 새로 파싱된 객체이므로 컴포넌트에서는 useMemo로 고정해 사용하세요.
 * @param {string} courseId
 * @param {Array|null} [serverCourses] 서버 코스 목록 (기본: 현재 받은 목록)
 */
export function findCourse(courseId, serverCourses = getServerCourses()) {
  return (
    serverCourses?.find((c) => c.id === courseId) ??
    mockCourses.find((c) => c.id === courseId) ??
    getUserCourses().find((c) => c.id === courseId) ??
    null
  );
}
