import { distanceBetweenMeters } from './distance';

const HANOK_CENTER = { lat: 35.8146, lng: 127.1523 };
const HANOK_CORE_RADIUS_M = 600;
// 숨은 전주 보너스 = 분산 보너스(한옥 코어 외 코스) + 발굴 보너스(검증된 숨은 스팟)
const DISPERSION_BONUS = 0.2; // 한옥마을 코어 외 코스 +20%
const HIDDEN_SPOT_BONUS = 0.1; // 검증된 숨은 스팟 1개당 +10%
const HIDDEN_SPOT_BONUS_CAP = 0.2; // 발굴 보너스 상한 +20%
const HIDDEN_SPOT_VERIFY_THRESHOLD = 2; // 코스 제작자를 뺀 GPS 체크인 2회 이상이어야 "검증된" 숨은 스팟

export function calculateTripickScore(
  completionRate: number,
  averageRating: number,
  performers: number,
  spots: { id: string; lat: number | null; lng: number | null; isHidden: boolean }[],
  verifiedCheckInCountBySpot: Map<string, number>,
) {
  const performerScore = Math.min(100, Number(((Math.log10(performers + 1) / Math.log10(100)) * 100).toFixed(2)));
  const ratingScore = Number(((averageRating / 5) * 100).toFixed(2));
  const baseScore = 0.5 * completionRate + 0.3 * ratingScore + 0.2 * performerScore;

  // 숨은 전주 보너스: 분산(한옥 코어 외) + 발굴(검증된 숨은 스팟)
  const dispersionBonus = isHanokCoreCourse(spots) ? 0 : DISPERSION_BONUS;
  // 숨은 스팟 = isHidden으로 명시된 유저 발굴 스팟, 타인 GPS 체크인 임계치 이상이면 "검증됨"
  const verifiedHiddenSpotCount = spots.filter(
    (spot) =>
      spot.isHidden &&
      (verifiedCheckInCountBySpot.get(spot.id) ?? 0) >= HIDDEN_SPOT_VERIFY_THRESHOLD,
  ).length;
  const discoveryBonus = Math.min(HIDDEN_SPOT_BONUS_CAP, verifiedHiddenSpotCount * HIDDEN_SPOT_BONUS);
  const hiddenBonus = Number((dispersionBonus + discoveryBonus).toFixed(2));

  const totalScore = Number(Math.min(100, baseScore * (1 + hiddenBonus)).toFixed(2));
  return {
    performerScore,
    ratingScore,
    dispersionBonus,
    discoveryBonus,
    hiddenBonus,
    verifiedHiddenSpotCount,
    totalScore,
  };
}

function isHanokCoreCourse(spots: { lat: number | null; lng: number | null }[]) {
  // 좌표가 있는 장소만 분모로 사용한다. 정확히 절반이면 코어 밖으로 본다.
  const withCoords = spots.filter(
    (spot): spot is { lat: number; lng: number } => spot.lat != null && spot.lng != null,
  );
  if (withCoords.length === 0) return false;
  const inCore = withCoords.filter(
    (spot) => distanceBetweenMeters(HANOK_CENTER.lat, HANOK_CENTER.lng, spot.lat, spot.lng) <= HANOK_CORE_RADIUS_M,
  ).length;
  return inCore / withCoords.length > 0.5;
}

/**
 * 랭킹 정렬: TRIPICK 점수 → 수행자 수 → 조회자 수 순으로 비교한다.
 * 점수가 100점 상한에 함께 걸려 동점이 되면, 더 많이 걸어 보고 더 많이 찾아본 코스가 앞선다.
 */
export function compareRanking(
  a: { tripickScore: { totalScore: number }; performers: number; viewerCount: number },
  b: { tripickScore: { totalScore: number }; performers: number; viewerCount: number },
): number {
  return (
    b.tripickScore.totalScore - a.tripickScore.totalScore ||
    b.performers - a.performers ||
    b.viewerCount - a.viewerCount
  );
}
