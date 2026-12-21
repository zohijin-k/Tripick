// 코스 만들기/자동 생성이 공유하는 코스 객체 생성 도우미.
import { coverArt } from './coverArt';
import { formatRouteDistance } from './geo';

const PALETTE = {
  야경: ['#0f766e', '#172554'],
  카페: ['#166534', '#1e3a8a'],
  예술: ['#047857', '#1d4ed8'],
  로컬: ['#15803d', '#1e40af'],
  시장: ['#0f766e', '#1e40af'],
  자연: ['#065f46', '#1e3a8a'],
  음식: ['#b45309', '#7c2d12'],
  먹거리: ['#b45309', '#7c2d12'],
  역사: ['#1d4ed8', '#0f5b3a'],
  감성: ['#7c3aed', '#db2777'],
};

/** 사진이 없는 코스용 그라데이션 커버 */
export function buildCourseImage(title, theme) {
  const [accent, sub] = PALETTE[theme] ?? ['#13315c', '#0b7a5f'];
  return coverArt(accent, sub, title);
}

/**
 * 관광지(TourAPI 또는 내장 데이터)를 코스 지점으로 변환합니다.
 * contentId·주소·이미지·카테고리를 그대로 보존해야 신뢰도의 '데이터 품질' 항목이 정확해집니다.
 */
export function toCourseSpot(spot, id) {
  const courseSpot = { id, name: spot.name, lat: spot.lat, lng: spot.lng, visited: false };
  if (spot.contentId) courseSpot.contentId = String(spot.contentId);
  if (spot.address) courseSpot.address = spot.address;
  if (spot.imageUrl) courseSpot.imageUrl = spot.imageUrl;
  if (spot.category) courseSpot.category = spot.category;
  return courseSpot;
}

/** 사용자 코스 공통 필드 */
export function buildUserCourse({ idPrefix, title, theme, spots, imageUrl, extra = {} }) {
  const now = Date.now();
  return {
    id: `${idPrefix}-${now}`,
    title,
    area: '전주',
    theme,
    distance: formatRouteDistance(spots),
    spotCount: spots.length,
    completionRate: 0,
    averageRating: 0,
    performers: 0,
    imageUrl: imageUrl || buildCourseImage(title, theme),
    spots: spots.map((s, i) => toCourseSpot(s, `${idPrefix}-${now}-${i}`)),
    isUserCreated: true,
    createdAt: new Date(now).toISOString(),
    ...extra,
  };
}
