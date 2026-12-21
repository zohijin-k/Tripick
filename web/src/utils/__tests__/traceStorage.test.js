import { beforeEach, describe, expect, test, vi } from 'vitest';
import { addCheckIn, CHECK_IN_METHOD, clearTrace, countByMethod, loadTrace, saveTrace } from '../traceStorage';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});

describe('traceStorage', () => {
  test('코스마다 독립된 기록 — 기록 없는 코스는 빈 상태 (A의 방문이 B로 새지 않음)', () => {
    saveTrace('A', addCheckIn(loadTrace('A'), { spotId: 'a1', method: CHECK_IN_METHOD.GPS }));
    expect(loadTrace('A').visitedSpotIds).toEqual(['a1']);
    expect(loadTrace('B').visitedSpotIds).toEqual([]);
  });

  test('GPS와 체험 체크인을 구분해 저장', () => {
    let trace = loadTrace('A');
    trace = addCheckIn(trace, { spotId: 's1', method: CHECK_IN_METHOD.GPS, distanceMeters: 12.3, accuracy: 8 });
    trace = addCheckIn(trace, { spotId: 's2', method: CHECK_IN_METHOD.DEMO });
    trace = addCheckIn(trace, { spotId: 's2', method: CHECK_IN_METHOD.GPS }); // 중복 무시
    saveTrace('A', trace);
    const loaded = loadTrace('A');
    expect(loaded.visitedSpotIds).toEqual(['s1', 's2']);
    expect(countByMethod(loaded, CHECK_IN_METHOD.GPS)).toBe(1);
    expect(countByMethod(loaded, CHECK_IN_METHOD.DEMO)).toBe(1);
    expect(loaded.checkIns[0]).toMatchObject({ spotId: 's1', method: 'gps', distanceMeters: 12.3, accuracy: 8 });
  });

  test('구버전 기록(checkIns 없음)은 검증 근거가 없어 체험으로 간주', () => {
    localStorage.setItem('tripick-trace-A', JSON.stringify({ visitedSpotIds: ['x'] }));
    expect(loadTrace('A').checkIns).toEqual([{ spotId: 'x', method: 'demo', at: null }]);
  });

  test('깨진 JSON은 지우고 빈 상태', () => {
    localStorage.setItem('tripick-trace-A', '{oops');
    expect(loadTrace('A').visitedSpotIds).toEqual([]);
    expect(localStorage.getItem('tripick-trace-A')).toBeNull();
  });

  test('clearTrace', () => {
    saveTrace('A', addCheckIn(loadTrace('A'), { spotId: 'a1', method: 'gps' }));
    clearTrace('A');
    expect(loadTrace('A').visitedSpotIds).toEqual([]);
  });
});
