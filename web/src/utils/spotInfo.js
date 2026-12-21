/** 지점 부가 정보: 사용자에게 원시 좌표 대신 카테고리·주소를 보여줍니다. 없으면 null. */
export function spotSubtitle(spot) {
  const parts = [spot.category, spot.address].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
