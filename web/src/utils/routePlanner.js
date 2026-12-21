/**
 * 스마트 코스 경로 계획 — app/src/utils/routePlanner.ts 포팅 (순수 함수).
 *  1) 취향에 맞는 장소 하나를 기준점으로 잡고 (다시 생성할 때마다 다른 기준점),
 *  2) 기준점 주변 이동 수단별 반경 안에서 취향 장소를 먼저, 모자라면 가까운 장소로 채운 뒤,
 *  3) 최근접 이웃 + 2-opt로 되돌아가지 않는 동선을 만들고,
 *  4) 실제 좌표로 거리·소요 시간을 계산한다.
 */
import { calculateDistanceMeters } from './geo';

export const TRANSPORT_PROFILES = {
  도보: { radiusM: 1800, speedKmh: 4.2, detour: 1.25, legOverheadMin: 0 },
  자전거: { radiusM: 4000, speedKmh: 12, detour: 1.3, legOverheadMin: 2 },
  대중교통: { radiusM: 6000, speedKmh: 15, detour: 1.4, legOverheadMin: 8 },
};

/** 장소당 평균 체류 시간 (분) */
export const STAY_MINUTES = 25;

/** 다시 생성할 때 조합이 달라지도록 거리에 주는 흔들림 비율 */
const JITTER = 0.35;

function hasCoords(spot) {
  return Number.isFinite(spot.lat) && Number.isFinite(spot.lng);
}

function dist(a, b) {
  return calculateDistanceMeters(a, b) ?? Number.POSITIVE_INFINITY;
}

/** 결정적 의사난수 (mulberry32) */
function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** 열린 경로(돌아오지 않는 동선)의 총 직선거리 */
export function pathLength(spots) {
  const geo = spots.filter(hasCoords);
  let total = 0;
  for (let i = 1; i < geo.length; i += 1) total += dist(geo[i - 1], geo[i]);
  return total;
}

/** 방문 순서 최적화: 가장 바깥쪽 장소에서 시작하는 최근접 이웃 경로를 2-opt로 다듬는다. */
export function orderRoute(spots) {
  const geo = spots.filter(hasCoords);
  const rest = spots.filter((s) => !hasCoords(s));
  if (geo.length <= 2) return [...geo, ...rest];

  // 시작점: 무게중심에서 가장 먼 장소 (끝에서 끝으로 훑는 동선)
  const center = {
    lat: geo.reduce((s, p) => s + p.lat, 0) / geo.length,
    lng: geo.reduce((s, p) => s + p.lng, 0) / geo.length,
  };
  let start = geo[0];
  for (const p of geo) if (dist(p, center) > dist(start, center)) start = p;

  const route = [start];
  const left = new Set(geo.filter((p) => p !== start));
  while (left.size > 0) {
    const last = route[route.length - 1];
    let next = null;
    for (const p of left) if (!next || dist(last, p) < dist(last, next)) next = p;
    route.push(next);
    left.delete(next);
  }

  // 2-opt: 교차하는 구간을 뒤집어 총 거리를 줄인다
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < route.length - 2; i += 1) {
      for (let k = i + 1; k < route.length - 1; k += 1) {
        const before = dist(route[i], route[i + 1]) + dist(route[k], route[k + 1]);
        const after = dist(route[i], route[k]) + dist(route[i + 1], route[k + 1]);
        if (after + 1e-6 < before) {
          route.splice(i + 1, k - i, ...route.slice(i + 1, k + 1).reverse());
          improved = true;
        }
      }
    }
    // 마지막 구간을 끝점째로 뒤집는 경우 (열린 경로라 위 루프가 다루지 못함)
    for (let i = 0; i < route.length - 2; i += 1) {
      const n = route.length - 1;
      if (dist(route[i], route[n]) + 1e-6 < dist(route[i], route[i + 1])) {
        route.splice(i + 1, n - i, ...route.slice(i + 1).reverse());
        improved = true;
      }
    }
  }
  return [...route, ...rest];
}

export function estimateRoute(spots, transport) {
  const profile = TRANSPORT_PROFILES[transport];
  const distanceMeters = Math.round(pathLength(spots) * profile.detour);
  const legs = Math.max(0, spots.length - 1);
  const moveMin = (distanceMeters / 1000 / profile.speedKmh) * 60 + legs * profile.legOverheadMin;
  return {
    distanceMeters,
    durationMinutes: Math.round(moveMin + spots.length * STAY_MINUTES),
  };
}

/**
 * @param {Array} allSpots
 * @param {{targetCount:number, themes:string[], transport:'도보'|'대중교통'|'자전거', seed?:number}} options
 * @returns {{spots:Array, distanceMeters:number, durationMinutes:number, matchedCount:number}|null}
 */
export function planRoute(allSpots, options) {
  const { targetCount, themes, transport, seed = 0 } = options;
  const profile = TRANSPORT_PROFILES[transport];
  const isMatch = (s) => !!s.category && themes.includes(s.category);

  // 이름이 같은 장소(TourAPI 중복 등록)는 하나만
  const seen = new Set();
  const pool = allSpots.filter(hasCoords).filter((s) => {
    const key = s.name.trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (pool.length === 0) return null;

  // 기준점: 취향에 맞는 장소 중 seed로 고른다 (없으면 전체에서)
  const anchors = pool.filter(isMatch);
  const anchorPool = anchors.length > 0 ? anchors : pool;
  const random = rng(seed);
  const anchor = anchorPool[Math.floor(random() * anchorPool.length)];

  // 우선순위: ① 반경 안 취향 장소 → ② 반경 안 나머지 → ③ 반경 밖 (각 그룹 안에서는 가까운 순)
  const tier = (s, d) => (d > profile.radiusM ? 2 : isMatch(s) ? 0 : 1);
  const picked = pool
    .map((s) => {
      const d = dist(anchor, s);
      return { s, tier: tier(s, d), cost: d * (1 + random() * JITTER) };
    })
    .sort((a, b) => a.tier - b.tier || a.cost - b.cost)
    .slice(0, targetCount)
    .map((r) => r.s);

  const ordered = orderRoute(picked);
  const { distanceMeters, durationMinutes } = estimateRoute(ordered, transport);
  return {
    spots: ordered,
    distanceMeters,
    durationMinutes,
    matchedCount: ordered.filter(isMatch).length,
  };
}

export function formatDuration(minutes) {
  if (minutes < 60) return `${minutes}분`;
  const h = Math.floor(minutes / 60);
  const m = Math.round((minutes % 60) / 10) * 10;
  return m === 0 || m === 60 ? `${m === 60 ? h + 1 : h}시간` : `${h}시간 ${m}분`;
}

export function formatKm(meters) {
  return `${(meters / 1000).toFixed(1)}km`;
}
