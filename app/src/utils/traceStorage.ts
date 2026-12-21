import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkInSpot, completeTrace, fetchTraceProgress, isBackendAvailable, resetTrace } from '../api/backendApi';

const key = (courseId: string) => `trace_progress_${courseId}`;

/** Load visited spot IDs for a course. Returns [] on error or first use. */
export async function getTraceProgress(courseId: string): Promise<string[]> {
  const serverTrace = await fetchTraceProgress(courseId);
  if (serverTrace) return serverTrace.visitedSpotIds;

  try {
    const raw = await AsyncStorage.getItem(key(courseId));
    if (!raw) return [];
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

/** Persist the current set of visited spot IDs. */
export async function saveTraceProgress(
  courseId: string,
  visitedSpotIds: string[],
): Promise<void> {
  try {
    await AsyncStorage.setItem(key(courseId), JSON.stringify(visitedSpotIds));
  } catch {
    // silently ignore — app still works without persistence
  }
}

/**
 * Remove saved progress so the user can restart the course.
 * 서버 기록이 남으면 다음에 열 때 되살아나므로, 서버에서 지운 뒤에만 기기 기록을 지운다.
 * 서버를 쓰지 않는 상태(주소 미설정·계정 삭제)라면 기기 기록만 지운다.
 */
export async function clearTraceProgress(courseId: string): Promise<boolean> {
  if ((await isBackendAvailable()) && !(await resetTrace(courseId))) return false;
  try {
    await AsyncStorage.removeItem(key(courseId));
    return true;
  } catch {
    return false;
  }
}

export type CheckInOutcome =
  /** 서버가 기록함 — 서버 기준 방문 목록 */
  | { kind: 'recorded'; visitedSpotIds: string[] }
  /** 서버가 거부함 (속도 검증 실패 등) — 기기에도 방문 처리하지 않는다 */
  | { kind: 'rejected'; status: number }
  /** 서버를 쓸 수 없음 (오프라인·기기에만 저장된 코스) — 기기 기록으로 대체 */
  | { kind: 'offline' };

/**
 * 위치 정직성: 원좌표는 기기 밖으로 내보내지 않고,
 * 기기에서 계산한 파생값(목적지까지 거리, 이동 속도)만 서버로 전송한다.
 */
export async function saveSpotCheckIn(input: {
  courseId: string;
  spotId: string;
  distanceMeters?: number;
  speedKmh?: number;
  isManual?: boolean;
}): Promise<CheckInOutcome> {
  const result = await checkInSpot(input);
  if (result.kind === 'rejected') return { kind: 'rejected', status: result.status };
  if (result.kind === 'unavailable') return { kind: 'offline' };
  const trace = result.body;
  // 응답에 방금 체크인한 스팟이 없다면(ID 불일치) 성공으로 보지 않는다 — 같은 체크인을 무한 반복하지 않도록
  if (!trace.visitedSpotIds.includes(input.spotId)) return { kind: 'rejected', status: 0 };
  if (trace.completionRate >= 100) await completeTrace(input.courseId);
  return { kind: 'recorded', visitedSpotIds: trace.visitedSpotIds };
}
