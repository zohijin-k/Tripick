// 코스 수행(체크인) 기록 — 브라우저 localStorage.
// GPS 검증 체크인과 체험 모드(가상) 체크인을 method로 구분해 저장합니다 (앱 isManual 구분과 동일한 취지).

const storageKey = (courseId) => `tripick-trace-${courseId}`;

export const CHECK_IN_METHOD = Object.freeze({ GPS: 'gps', DEMO: 'demo' });

const EMPTY = Object.freeze({ visitedSpotIds: [], checkIns: [] });

/**
 * @returns {{visitedSpotIds:string[], checkIns:Array<{spotId:string, method:'gps'|'demo', at:string, distanceMeters?:number, accuracy?:number}>}}
 */
export function loadTrace(courseId) {
  if (!courseId) return EMPTY;
  try {
    const raw = localStorage.getItem(storageKey(courseId));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw);
    const visitedSpotIds = Array.isArray(parsed?.visitedSpotIds)
      ? parsed.visitedSpotIds.filter((id) => typeof id === 'string')
      : [];
    // 구버전 기록(checkIns 없음)은 검증 근거가 없으므로 체험 체크인으로 간주합니다.
    const checkIns = Array.isArray(parsed?.checkIns)
      ? parsed.checkIns
      : visitedSpotIds.map((spotId) => ({ spotId, method: CHECK_IN_METHOD.DEMO, at: parsed?.updatedAt ?? null }));
    return { visitedSpotIds, checkIns };
  } catch {
    try {
      localStorage.removeItem(storageKey(courseId));
    } catch {
      // ignore
    }
    return EMPTY;
  }
}

export function saveTrace(courseId, trace) {
  try {
    localStorage.setItem(
      storageKey(courseId),
      JSON.stringify({ ...trace, updatedAt: new Date().toISOString() }),
    );
  } catch {
    // 저장 실패 시에도 화면 상태는 유지합니다.
  }
}

export function clearTrace(courseId) {
  try {
    localStorage.removeItem(storageKey(courseId));
  } catch {
    // ignore
  }
}

/** 체크인 1건을 추가한 새 trace. 이미 방문한 지점이면 그대로 반환합니다. */
export function addCheckIn(trace, checkIn) {
  if (trace.visitedSpotIds.includes(checkIn.spotId)) return trace;
  return {
    visitedSpotIds: [...trace.visitedSpotIds, checkIn.spotId],
    checkIns: [...trace.checkIns, { ...checkIn, at: new Date().toISOString() }],
  };
}

export const countByMethod = (trace, method) =>
  trace.checkIns.filter((c) => c.method === method).length;

// ─── 마지막으로 수행한 코스 (하단 내비게이션 '수행 중' 탭) ───────────────────
const LAST_TRACE_KEY = 'tripick-last-trace';

export function setLastTraceCourseId(courseId) {
  try {
    if (courseId) localStorage.setItem(LAST_TRACE_KEY, courseId);
    else localStorage.removeItem(LAST_TRACE_KEY);
  } catch {
    // ignore
  }
}

export function getLastTraceCourseId() {
  try {
    return localStorage.getItem(LAST_TRACE_KEY);
  } catch {
    return null;
  }
}
