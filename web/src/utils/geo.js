// 앱(app/src/utils/distance.ts)과 같은 Haversine 계산 및 GPS 검증 상수.

const EARTH_RADIUS_METERS = 6_371_000;

/** 자동 체크인 반경 (앱 TraceScreen GPS_RADIUS_M) */
export const GPS_RADIUS_M = 50;
/** 이보다 부정확한 GPS fix(coords.accuracy, m)는 체크인 판단에 쓰지 않습니다. */
export const MAX_GPS_ACCURACY_M = 50;
/** 사람이 낼 수 없는 이동 속도(≈144km/h). 초과 시 위치 조작 의심 (앱 MAX_HUMAN_SPEED_MPS) */
export const MAX_HUMAN_SPEED_MPS = 40;

const toRadians = (value) => (value * Math.PI) / 180;

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** lat/lng가 모두 유한한 숫자(또는 숫자 문자열)인지. null·''·NaN은 제외합니다. */
export function hasCoords(point) {
  if (!point || point.lat == null || point.lng == null || point.lat === '' || point.lng === '') {
    return false;
  }
  return Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lng));
}

/**
 * 두 지점 사이의 직선 거리(m). 좌표가 하나라도 유효하지 않으면 null.
 * @param {{lat:number,lng:number}} from
 * @param {{lat:number,lng:number}} to
 * @returns {number|null}
 */
export function calculateDistanceMeters(from, to) {
  if (!hasCoords(from) || !hasCoords(to)) return null;
  const fromLat = Number(from.lat);
  const fromLng = Number(from.lng);
  const toLat = Number(to.lat);
  const toLng = Number(to.lng);

  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/** 사용자가 spot 반경 radiusMeters 이내인지. 좌표가 없으면 false. */
export function isWithinRadius(userLocation, spot, radiusMeters = GPS_RADIUS_M) {
  const distance = calculateDistanceMeters(userLocation, spot);
  return distance !== null && distance <= radiusMeters;
}

/** "23m" 또는 "1.2km" */
export function formatDistanceM(meters) {
  if (!isFiniteNumber(meters)) return '-';
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/** 지점 순서대로 이은 경로 총 거리(m). 좌표 없는 구간은 건너뜁니다. */
export function routeDistanceMeters(spots = []) {
  let total = 0;
  for (let i = 1; i < spots.length; i += 1) {
    total += calculateDistanceMeters(spots[i - 1], spots[i]) ?? 0;
  }
  return total;
}

/** 코스 카드용 "3.4km" 표기 */
export function formatRouteDistance(spots = []) {
  return `${(routeDistanceMeters(spots) / 1000).toFixed(1)}km`;
}

/**
 * 직전 fix 대비 이동 속도(m/s). 시간 간격은 최소 0.5초로 잡습니다 (앱과 동일).
 * @param {{lat:number,lng:number,t:number}|null} prev
 * @param {{lat:number,lng:number,t:number}} next
 * @returns {number|null} 비교할 수 없으면 null
 */
export function computeSpeedMps(prev, next) {
  if (!prev || !next || !(next.t > prev.t)) return null;
  const distance = calculateDistanceMeters(prev, next) ?? 0;
  const seconds = Math.max(0.5, (next.t - prev.t) / 1000);
  return distance / seconds;
}

export const isSpoofSpeed = (speedMps) => speedMps !== null && speedMps > MAX_HUMAN_SPEED_MPS;

/** GeolocationPosition → 내부 fix 형식 */
export function toFix(position) {
  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    accuracy: position.coords.accuracy,
    t: position.timestamp,
  };
}

/** accuracy(m)가 체크인에 쓸 만큼 정확한지 */
export const isAccurateFix = (fix, maxAccuracy = MAX_GPS_ACCURACY_M) =>
  isFiniteNumber(fix?.accuracy) && fix.accuracy <= maxAccuracy;

export const isGeolocationSupported = () =>
  typeof navigator !== 'undefined' && 'geolocation' in navigator;

export const GEO_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 0,
};

/** 한 번만 현재 위치를 가져옵니다. */
export function getCurrentPosition(options = GEO_OPTIONS) {
  return new Promise((resolve, reject) => {
    if (!isGeolocationSupported()) {
      reject(new Error('이 브라우저는 위치 정보를 지원하지 않습니다.'));
      return;
    }
    navigator.geolocation.getCurrentPosition((position) => resolve(toFix(position)), reject, options);
  });
}
