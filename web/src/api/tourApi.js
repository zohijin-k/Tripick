// TourAPI 인증키는 백엔드에서만 관리합니다. 브라우저에는 서버 주소만 전달합니다.
export async function fetchJeonjuSpots() {
  const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
  if (!base) return null;

  const response = await fetch(
    `${base}/tour/spots/jeonju?contentTypes=12,14&page=1&pageSize=100`,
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
      imageUrl: spot.imageUrl ?? '',
    }));
}
