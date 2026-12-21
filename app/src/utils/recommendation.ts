import type { Spot } from '../types/course';
import { formatDuration, formatKm } from './routePlanner';

export interface CoursePreferences {
  style: string;
  duration: string;
  transport: string;
}

/** 실제로 만들어진 경로에서 나온 값 — 문구가 결과와 어긋나지 않도록 함께 받는다 */
export interface RouteFacts {
  matchedCount: number;
  distanceMeters: number;
  durationMinutes: number;
}

const STYLE_NOUN: Record<string, string> = {
  감성: '카페·예술 공간',
  역사: '역사 명소',
  야경: '야경 포인트',
  먹거리: '먹거리 스팟',
  자연: '자연 속 쉼터',
  로컬: '로컬 골목',
};

const TRANSPORT_REASONS: Record<string, string> = {
  도보: '모든 구간을 걸어서 이동할 수 있도록 가까운 장소끼리 묶었어요.',
  대중교통: '구간이 길어도 대중교통으로 무리 없이 이어지도록 배치했어요.',
  자전거: '자전거로 넓게 둘러볼 수 있도록 반경을 넓혀 골랐어요.',
};

/**
 * 생성된 코스를 설명하는 1~3개 문장.
 * 이전에는 장소 수만 받아 "야경 포인트 5곳"처럼 말했지만, 실제로 취향과 맞는 장소는 1곳일 수도 있었다.
 */
export function generateRecommendationReasons(
  spots: Spot[],
  preferences: CoursePreferences,
  facts?: RouteFacts,
): string[] {
  const reasons: string[] = [];
  const noun = STYLE_NOUN[preferences.style];

  if (noun && facts) {
    if (facts.matchedCount === spots.length) {
      reasons.push(`${spots.length}곳 모두 '${preferences.style}' 취향에 맞는 ${noun}이에요.`);
    } else if (facts.matchedCount > 0) {
      reasons.push(
        `'${preferences.style}' 취향의 ${noun} ${facts.matchedCount}곳을 중심으로, 동선상 가까운 장소 ${spots.length - facts.matchedCount}곳을 더했어요.`,
      );
    } else {
      reasons.push(`근처에 '${preferences.style}' 장소가 부족해, 동선이 좋은 주변 명소로 구성했어요.`);
    }
  }

  const transportReason = TRANSPORT_REASONS[preferences.transport];
  if (transportReason) reasons.push(transportReason);

  if (facts) {
    reasons.push(
      `되돌아가지 않는 순서로 정렬해 이동 약 ${formatKm(facts.distanceMeters)}, 체류 포함 ${formatDuration(facts.durationMinutes)} 정도 걸려요.`,
    );
  }

  return reasons;
}
