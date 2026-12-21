import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { Course } from '../types/course';
import mockCourses from '../data/mockCourses';
import { findCourse } from '../utils/courseStorage';

export type CourseStatus = 'loading' | 'ready' | 'missing';

/**
 * 코스 하나를 불러온다.
 *
 * 이전에는 시드 코스(목데이터와 ID가 같은 코스)를 목데이터로 즉시 그린 뒤 서버를 다시 조회하지 않아,
 * 홈에서는 "수행자 12명"인 코스가 상세·수행 화면에서는 수행자 0명·지표 없음으로 보였다.
 * 이제 목데이터는 첫 화면을 바로 그리기 위한 자리표시자로만 쓰고, 항상 서버 값으로 갱신한다.
 */
export function useCourse(courseId: string) {
  const placeholder = mockCourses.find((c) => c.id === courseId) ?? null;
  const [course, setCourse] = useState<Course | null>(placeholder);
  const [status, setStatus] = useState<CourseStatus>(placeholder ? 'ready' : 'loading');

  // 화면에 들어올 때마다(수행을 마치고 돌아올 때 포함) 서버 값으로 갱신
  useFocusEffect(
    useCallback(() => {
      let active = true;
      findCourse(courseId).then((found) => {
        if (!active) return;
        if (found) {
          setCourse(found);
          setStatus('ready');
        } else {
          // 서버·로컬 어디에도 없으면 자리표시자가 있을 때만 유지
          setStatus((prev) => (prev === 'ready' ? prev : 'missing'));
        }
      });
      return () => { active = false; };
    }, [courseId]),
  );

  return { course, status };
}
