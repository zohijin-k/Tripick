import type { TravelProfile } from './profileStorage';

export function nextPreferencePrompt({ travelStyle, duration, transport }: Omit<TravelProfile, 'nickname'>) {
  if (!travelStyle) return '여행 스타일을 선택해 주세요';
  if (!duration) return '소요 시간을 선택해 주세요';
  if (!transport) return '이동 방식을 선택해 주세요';
}

export function profilePrompt(profile: TravelProfile | null) {
  if (!profile?.nickname.trim()) return '닉네임을 입력해 주세요';
  return nextPreferencePrompt(profile);
}
