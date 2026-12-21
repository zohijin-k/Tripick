import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Course } from '../types/course';
import mockCourses from '../data/mockCourses';
import { createCourse, deleteCourse, fetchCourse, fetchMyCourses } from '../api/backendApi';

const USER_COURSES_KEY = 'user_courses';
const COURSE_IMAGES_KEY = 'course_images';

// ─── 코스 대표 사진 (로컬 저장) ────────────────────────────────────────────────
// 서버 DTO에 imageUrl 필드가 없어도 동작하도록, 유저가 고른 사진은
// 기기(AsyncStorage)에 courseId → uri 맵으로 따로 보관한다.

async function getCourseImageMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(COURSE_IMAGES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function saveCourseImage(courseId: string, uri: string): Promise<void> {
  try {
    const map = await getCourseImageMap();
    map[courseId] = uri;
    await AsyncStorage.setItem(COURSE_IMAGES_KEY, JSON.stringify(map));
  } catch {
    // 사진 저장 실패는 코스 저장을 막지 않는다
  }
}

/** 로컬에 보관한 대표 사진을 코스 목록에 다시 입힌다. */
async function withLocalImages(courses: Course[]): Promise<Course[]> {
  const map = await getCourseImageMap();
  return courses.map((c) => (c.imageUrl || !map[c.id] ? c : { ...c, imageUrl: map[c.id] }));
}

// ─── 유저 코스 CRUD ───────────────────────────────────────────────────────────

async function getLocalCourses(): Promise<Course[]> {
  try {
    const raw = await AsyncStorage.getItem(USER_COURSES_KEY);
    return raw ? (JSON.parse(raw) as Course[]) : [];
  } catch {
    return [];
  }
}

/**
 * Load all user-created courses. Returns [] on error.
 * 서버 저장에 실패해 기기에만 남은 코스도 함께 보여 준다.
 */
export async function getUserCourses(): Promise<Course[]> {
  const [serverCourses, localCourses] = await Promise.all([fetchMyCourses(), getLocalCourses()]);
  const server = serverCourses ?? [];
  const serverIds = new Set(server.map((course) => course.id));
  return withLocalImages([...localCourses.filter((course) => !serverIds.has(course.id)), ...server]);
}

/**
 * Prepend a course to the user-courses list.
 * If a course with the same id exists, it is replaced.
 * Throws on AsyncStorage failure so the caller can show an error.
 */
export async function saveUserCourse(course: Course) {
  // 대표 사진은 서버 스키마와 무관하게 로컬에 먼저 보관
  if (course.imageUrl) await saveCourseImage(course.id, course.imageUrl);

  // 서버에는 imageUrl을 제외하고 전송 (백엔드 DTO 검증과의 충돌 방지)
  const { imageUrl: _imageUrl, ...serverPayload } = course;
  const serverCourse = await createCourse(serverPayload as Course);
  if (serverCourse) return { id: serverCourse.id, localOnly: false };

  const existing = await getLocalCourses();
  const updated = [course, ...existing.filter((c) => c.id !== course.id)];
  try {
    await AsyncStorage.setItem(USER_COURSES_KEY, JSON.stringify(updated));
    return { id: course.id, localOnly: true };
  } catch {
    throw new Error('코스 저장에 실패했습니다.');
  }
}

/** 내가 만든 코스 삭제 — 서버 + 로컬 목록 양쪽에서 제거 */
export async function deleteUserCourse(courseId: string): Promise<void> {
  await deleteCourse(courseId);
  try {
    const raw = await AsyncStorage.getItem(USER_COURSES_KEY);
    if (raw) {
      const list = (JSON.parse(raw) as Course[]).filter((c) => c.id !== courseId);
      await AsyncStorage.setItem(USER_COURSES_KEY, JSON.stringify(list));
    }
  } catch {
    // 로컬 정리는 실패해도 무시 (서버가 원본)
  }
}

/**
 * Find a course by id.
 * Checks mockCourses first (synchronous-fast), then user-created courses.
 */
export async function findCourse(courseId: string): Promise<Course | null> {
  const serverCourse = await fetchCourse(courseId);
  if (serverCourse) {
    const [withImage] = await withLocalImages([serverCourse]);
    return withImage;
  }

  const mock = mockCourses.find((c) => c.id === courseId);
  if (mock) return mock;
  const userCourses = await getUserCourses();
  return userCourses.find((c) => c.id === courseId) ?? null;
}
