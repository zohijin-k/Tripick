import mockCourses from '../data/mockCourses';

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
 * id로 코스를 찾습니다. 사용자 코스는 매번 새로 파싱된 객체이므로
 * 컴포넌트에서는 반드시 useMemo(() => findCourse(id), [id])로 고정해 사용하세요.
 */
export function findCourse(courseId) {
  return (
    mockCourses.find((c) => c.id === courseId) ??
    getUserCourses().find((c) => c.id === courseId) ??
    null
  );
}
