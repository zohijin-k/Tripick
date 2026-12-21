import { useEffect, useSyncExternalStore } from 'react';
import {
  getServerCoursesState,
  loadServerCourses,
  subscribeServerCourses,
} from '../utils/serverCourses';

/** 서버 코스 목록과 불러오기 상태. 처음 쓰일 때 목록을 새로 받습니다. */
export function useServerCourses() {
  const state = useSyncExternalStore(subscribeServerCourses, getServerCoursesState, getServerCoursesState);
  useEffect(() => {
    loadServerCourses();
  }, []);
  return state;
}
