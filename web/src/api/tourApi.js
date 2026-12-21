// TourAPI 인증키는 백엔드에서만 관리합니다. 브라우저에는 서버 주소만 전달합니다.

export const TOUR_API_TIMEOUT_MS = 6000;

/** AbortSignal.timeout 미지원 브라우저(Safari 15 이하 등)용 폴백 */
export function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms);
  return controller.signal;
}

/** TourAPI 이미지가 http:// 로 내려오면 mixed content로 차단되므로 https로 올립니다. */
export function toHttps(url) {
  if (typeof url !== 'string' || url.length === 0) return '';
  return url.replace(/^http:\/\//i, 'https://');
}

export function getApiBaseUrl() {
  return import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ?? '';
}

/**
 * 백엔드 경유 전주 관광지 목록. 서버 주소가 없으면 null.
 * @returns {Promise<Array|null>}
 */
export async function fetchJeonjuSpots({ timeoutMs = TOUR_API_TIMEOUT_MS } = {}) {
  const base = getApiBaseUrl();
  if (!base) return null;

  const response = await fetch(
    `${base}/tour/spots/jeonju?contentTypes=12,14&page=1&pageSize=100`,
    { signal: timeoutSignal(timeoutMs), headers: { Accept: 'application/json' } },
  );
  if (!response.ok) throw new Error(`Tour API HTTP ${response.status}`);

  const { spots } = await response.json();
  if (!Array.isArray(spots)) throw new Error('Invalid tour response');

  // 기존 웹 코스에 저장된 관광지 ID 형식을 유지합니다.
  return spots
    .filter((spot) => spot?.contentId && spot.name && Number.isFinite(spot.lat) && Number.isFinite(spot.lng))
    .map((spot) => ({
      ...spot,
      id: `tour-${spot.contentId}`,
      contentId: String(spot.contentId),
      imageUrl: toHttps(spot.imageUrl),
    }));
}
