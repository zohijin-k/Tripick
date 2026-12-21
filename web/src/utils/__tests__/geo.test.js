import { describe, expect, test } from 'vitest';
import {
  calculateDistanceMeters,
  computeSpeedMps,
  formatDistanceM,
  formatRouteDistance,
  GPS_RADIUS_M,
  hasCoords,
  isAccurateFix,
  isSpoofSpeed,
  isWithinRadius,
  MAX_GPS_ACCURACY_M,
  MAX_HUMAN_SPEED_MPS,
  routeDistanceMeters,
} from '../geo';

describe('calculateDistanceMeters', () => {
  test('하버사인: 위도 0.001° ≈ 111.2m (앱과 동일)', () => {
    const d = calculateDistanceMeters({ lat: 35.8, lng: 127.15 }, { lat: 35.801, lng: 127.15 });
    expect(d).toBeCloseTo(111.19, 1);
  });

  test('같은 지점은 0m', () => {
    expect(calculateDistanceMeters({ lat: 35.8, lng: 127.1 }, { lat: 35.8, lng: 127.1 })).toBe(0);
  });

  test('잘못된 좌표는 null', () => {
    expect(calculateDistanceMeters({ lat: NaN, lng: 0 }, { lat: 0, lng: 0 })).toBeNull();
    expect(calculateDistanceMeters({ lat: null, lng: 127 }, { lat: 35, lng: 127 })).toBeNull();
    expect(calculateDistanceMeters(null, { lat: 35, lng: 127 })).toBeNull();
  });
});

describe('hasCoords', () => {
  test('null·빈 문자열·NaN 제외, 숫자 문자열 허용', () => {
    expect(hasCoords({ lat: 35.8, lng: 127.1 })).toBe(true);
    expect(hasCoords({ lat: '35.8', lng: '127.1' })).toBe(true);
    expect(hasCoords({ lat: null, lng: 127.1 })).toBe(false);
    expect(hasCoords({ lat: '', lng: 127.1 })).toBe(false);
    expect(hasCoords({ lat: 'abc', lng: 127.1 })).toBe(false);
    expect(hasCoords({})).toBe(false);
  });
});

describe('isWithinRadius', () => {
  test('기본 반경 50m', () => {
    expect(GPS_RADIUS_M).toBe(50);
    expect(isWithinRadius({ lat: 35.8, lng: 127.15 }, { lat: 35.8004, lng: 127.15 })).toBe(true); // ~44m
    expect(isWithinRadius({ lat: 35.8, lng: 127.15 }, { lat: 35.8006, lng: 127.15 })).toBe(false); // ~67m
    expect(isWithinRadius({ lat: 35.8, lng: 127.15 }, {})).toBe(false);
    expect(isWithinRadius(null, { lat: 35.8, lng: 127.15 })).toBe(false);
  });
});

describe('formatDistanceM / route distance', () => {
  test('m·km 표기', () => {
    expect(formatDistanceM(999.4)).toBe('999m');
    expect(formatDistanceM(1250)).toBe('1.3km');
    expect(formatDistanceM(NaN)).toBe('-');
  });

  test('경로 총 거리는 구간 합, 좌표 없는 구간은 0', () => {
    const line = [0, 1, 2].map((i) => ({ lat: 35.8 + i * 0.001, lng: 127.15 }));
    expect(routeDistanceMeters(line)).toBeCloseTo(222.39, 1);
    expect(routeDistanceMeters([line[0], { lat: null, lng: null }])).toBe(0);
    expect(formatRouteDistance(line)).toBe('0.2km');
    expect(routeDistanceMeters([])).toBe(0);
  });
});

describe('GPS 검증 (스푸핑·정확도)', () => {
  test('속도 상한은 앱과 같은 40m/s', () => {
    expect(MAX_HUMAN_SPEED_MPS).toBe(40);
  });

  test('직전 fix 대비 속도 계산 (최소 간격 0.5초)', () => {
    const a = { lat: 35.8, lng: 127.15, t: 0 };
    const b = { lat: 35.801, lng: 127.15, t: 10_000 }; // 111m / 10s
    expect(computeSpeedMps(a, b)).toBeCloseTo(11.12, 1);
    expect(isSpoofSpeed(computeSpeedMps(a, b))).toBe(false);

    const teleport = { lat: 35.81, lng: 127.15, t: 1000 }; // 1.1km / 1s
    expect(isSpoofSpeed(computeSpeedMps(a, teleport))).toBe(true);

    const sameTime = { lat: 35.801, lng: 127.15, t: 0 };
    expect(computeSpeedMps(a, sameTime)).toBeNull();
    expect(computeSpeedMps(null, b)).toBeNull();
    expect(isSpoofSpeed(null)).toBe(false);
  });

  test('accuracy 50m 초과 fix는 체크인에 사용하지 않음', () => {
    expect(MAX_GPS_ACCURACY_M).toBe(50);
    expect(isAccurateFix({ accuracy: 12 })).toBe(true);
    expect(isAccurateFix({ accuracy: 50 })).toBe(true);
    expect(isAccurateFix({ accuracy: 51 })).toBe(false);
    expect(isAccurateFix({})).toBe(false);
    expect(isAccurateFix(null)).toBe(false);
  });
});
