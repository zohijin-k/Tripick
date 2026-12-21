import type { Spot } from '../types/course';

/**
 * 코스 미리보기용 평면 투영.
 *
 * 이전 구현은 위도·경도를 각각 0~100%로 늘려 실제 지형 비율이 왜곡됐다
 * (남북으로 긴 코스가 정사각형으로 펴지는 등). 여기서는 코스 중심 기준 등장방형(equirectangular)으로
 * 미터 좌표를 만든 뒤, 가로·세로 같은 축척으로 프레임 안에 맞춘다. 1~5km 규모에서는 오차가 무시할 수준이다.
 */

export interface LatLngLike {
  lat: number;
  lng: number;
}

export interface ProjectedPoint {
  id: string;
  /** 원래 spots 배열에서의 순서 (좌표 없는 장소가 있어도 목록 번호와 일치) */
  index: number;
  /** 프레임 왼쪽 위 기준 px */
  x: number;
  y: number;
}

export interface Projection {
  points: ProjectedPoint[];
  user: { x: number; y: number } | null;
  /** 축척 막대용: 프레임 1px 당 미터 */
  metersPerPx: number;
}

const M_PER_DEG_LAT = 111_320;
/** 이보다 멀리 있는 사용자 위치는 지도에 그리지 않는다 */
const MAX_USER_DISTANCE_M = 5_000;

export function hasValidCoordinates(spot: Pick<Spot, 'lat' | 'lng'>): spot is Pick<Spot, 'lat' | 'lng'> & LatLngLike {
  return Number.isFinite(spot.lat) && Number.isFinite(spot.lng);
}

export function projectToFrame(
  spots: Spot[],
  width: number,
  height: number,
  padding = 28,
  userLocation?: LatLngLike | null,
): Projection {
  const geo = spots
    .map((s, index) => ({ ...s, index }))
    .filter(hasValidCoordinates) as (Spot & LatLngLike & { index: number })[];
  if (geo.length === 0 || width <= 0 || height <= 0) return { points: [], user: null, metersPerPx: 0 };

  // 사용자가 코스에서 멀리 있으면(예: 서울에서 체험 모드) 코스가 한 점으로 뭉개지므로 범위 계산에서 뺀다
  const cLat = geo.reduce((s, p) => s + p.lat, 0) / geo.length;
  const cLng = geo.reduce((s, p) => s + p.lng, 0) / geo.length;
  const userNearby =
    userLocation && hasValidCoordinates(userLocation) &&
    Math.hypot((userLocation.lat - cLat) * M_PER_DEG_LAT, (userLocation.lng - cLng) * M_PER_DEG_LAT * Math.cos((cLat * Math.PI) / 180)) <= MAX_USER_DISTANCE_M
      ? userLocation
      : null;

  const all: LatLngLike[] = [...geo, ...(userNearby ? [userNearby] : [])];
  const lat0 = all.reduce((s, p) => s + p.lat, 0) / all.length;
  const lng0 = all.reduce((s, p) => s + p.lng, 0) / all.length;
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);

  // 북쪽이 위: y는 위도가 클수록 작아진다
  const toMeters = (p: LatLngLike) => ({ mx: (p.lng - lng0) * mPerDegLng, my: (lat0 - p.lat) * M_PER_DEG_LAT });
  const meters = all.map(toMeters);
  const minX = Math.min(...meters.map((m) => m.mx));
  const maxX = Math.max(...meters.map((m) => m.mx));
  const minY = Math.min(...meters.map((m) => m.my));
  const maxY = Math.max(...meters.map((m) => m.my));

  // 너무 좁은 코스(한 점 등)도 적당한 축척으로 보이도록 최소 범위 200m
  const spanX = Math.max(maxX - minX, 200);
  const spanY = Math.max(maxY - minY, 200);
  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);
  const metersPerPx = Math.max(spanX / innerW, spanY / innerH);

  // 같은 축척으로 맞춘 뒤 가운데 정렬
  const offX = padding + (innerW - (maxX - minX) / metersPerPx) / 2;
  const offY = padding + (innerH - (maxY - minY) / metersPerPx) / 2;
  const place = (p: LatLngLike) => {
    const { mx, my } = toMeters(p);
    return { x: offX + (mx - minX) / metersPerPx, y: offY + (my - minY) / metersPerPx };
  };

  return {
    points: geo.map((s) => ({ id: s.id, index: s.index, ...place(s) })),
    user: userNearby ? place(userNearby) : null,
    metersPerPx,
  };
}

/** 두 점을 잇는 선분을 "중심 기준 회전"하는 View로 그리기 위한 값 */
export function segmentStyle(a: { x: number; y: number }, b: { x: number; y: number }, thickness: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  return {
    width: length,
    height: thickness,
    left: (a.x + b.x) / 2 - length / 2,
    top: (a.y + b.y) / 2 - thickness / 2,
    angleRad: Math.atan2(dy, dx),
  };
}
