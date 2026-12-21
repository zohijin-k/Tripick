export const REVIEW_FULL_WEIGHT_COMPLETION = 70;
const REVIEW_PARTIAL_WEIGHT = 1 / 3;

export function calculateCompletionRate(visited: number, total: number) {
  return total > 0 ? Math.round((visited / total) * 100) : 0;
}

/**
 * 리뷰 가중치: GPS 체크인이 하나도 없으면(체험 모드만, 초기화 후 포함) 0,
 * GPS 완주율 70% 이상이면 1, 그 밖에는 1/3. 코스 제작자의 셀프 리뷰는 0.
 */
export function reviewWeight(verifiedSpotCount: number, spotCount: number, isCreator: boolean) {
  // 화면에 표시하는 정수 완주율을 기준으로 가중치를 적용한다.
  const completionRate = calculateCompletionRate(verifiedSpotCount, spotCount);
  if (isCreator || verifiedSpotCount === 0) return { completionRate, weight: 0 };
  return {
    completionRate,
    weight: completionRate >= REVIEW_FULL_WEIGHT_COMPLETION ? 1 : REVIEW_PARTIAL_WEIGHT,
  };
}
