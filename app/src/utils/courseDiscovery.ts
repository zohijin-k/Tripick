import type { Course } from '../types/course';
import { compareRanking, isVerifiedCourse } from './courseMetrics';

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, '');

export function discoverCourses(courses: Course[], mine: Course[], query: string, theme: string | null) {
  const needle = normalize(query);
  const mineIds = new Set(mine.map((course) => course.id));
  const verified = courses.filter(isVerifiedCourse).sort(compareRanking);
  const ranked = (verified.length ? verified : courses).slice(0, 5);
  const rankIds = new Set(ranked.map((course) => course.id));
  const rest = courses.filter((course) => !rankIds.has(course.id) && !mineIds.has(course.id));
  // 검색·테마 필터에서 6위 이하나 내 코스도 찾을 수 있고, 같은 코스는 한 번만 표시한다.
  const pool = [...ranked, ...rest, ...mine.filter((course) => !rankIds.has(course.id))];
  const results = pool.filter(
    (course) =>
      (!theme || course.theme === theme) &&
      (!needle ||
        [course.title, course.area, course.theme, ...course.spots.map((spot) => spot.name)].some((value) =>
          normalize(value).includes(needle),
        )),
  );
  return {
    ranked,
    rest,
    results,
    themes: [...new Set(pool.map((course) => course.theme))],
    verifiedCount: verified.length,
  };
}
