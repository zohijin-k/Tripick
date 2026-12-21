import { courseImageFor } from '../data/courseImages';
import { getApiBaseUrl, timeoutSignal, toHttps } from './tourApi';

// 무료 서버가 깨어나는 시간을 고려해 관광지 조회보다 넉넉하게 기다립니다.
export const COURSE_API_TIMEOUT_MS = 10000;

/** 서버 코스 응답을 웹 화면이 쓰는 모양으로 맞춥니다. 필수 값이 없으면 null. */
export function normalizeServerCourse(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.title || !Array.isArray(raw.spots)) return null;
  const spots = raw.spots
    .filter((spot) => spot && spot.id && spot.name)
    .map((spot) => ({
      ...spot,
      imageUrl: spot.imageUrl ? toHttps(spot.imageUrl) : undefined,
      visited: false,
    }));
  if (spots.length === 0) return null;
  const course = {
    ...raw,
    spots,
    spotCount: raw.spotCount ?? spots.length,
    completionRate: raw.completionRate ?? 0,
    averageRating: raw.averageRating ?? 0,
    performers: raw.performers ?? 0,
    isServerCourse: true,
  };
  const imageUrl = courseImageFor(course);
  return imageUrl ? { ...course, imageUrl: toHttps(imageUrl) || imageUrl } : course;
}

/**
 * 서버에 공개된 코스 목록. 서버 주소가 설정되지 않았으면 null.
 * @returns {Promise<Array|null>}
 */
export async function fetchServerCourses({ timeoutMs = COURSE_API_TIMEOUT_MS } = {}) {
  const base = getApiBaseUrl();
  if (!base) return null;
  const response = await fetch(`${base}/courses`, {
    signal: timeoutSignal(timeoutMs),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Courses HTTP ${response.status}`);
  const json = await response.json();
  if (!Array.isArray(json)) throw new Error('Invalid courses response');
  return json.map(normalizeServerCourse).filter(Boolean);
}
