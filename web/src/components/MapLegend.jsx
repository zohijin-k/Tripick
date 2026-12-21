function MapLegend({ hasActive, hasCompleted, hasUser, source }) {
  return (
    <div className="course-map__legend">
      <span className="map-legend-item">
        <span className="map-legend-dot map-legend-dot--default" aria-hidden="true" />
        방문 전
      </span>
      {hasActive && (
        <span className="map-legend-item">
          <span className="map-legend-dot map-legend-dot--active" aria-hidden="true" />
          현재 목표
        </span>
      )}
      {hasCompleted && (
        <span className="map-legend-item">
          <span className="map-legend-dot map-legend-dot--completed" aria-hidden="true" />
          방문 완료
        </span>
      )}
      {hasUser && (
        <span className="map-legend-item">
          <span className="map-legend-dot map-legend-dot--user" aria-hidden="true" />
          내 위치
        </span>
      )}
      {source === 'kakao' ? (
        <span className="map-source-badge map-source-badge--kakao">카카오맵</span>
      ) : (
        <span className="map-source-badge">미리보기 지도</span>
      )}
    </div>
  );
}

/** 스크린리더용 지도 요약 */
export function describeRoute(spots, completedSpotIds = []) {
  if (spots.length === 0) return '표시할 위치 정보가 없습니다';
  const route = spots
    .map((s, i) => `${i + 1}. ${s.name}${completedSpotIds.includes(s.id) ? ' (방문 완료)' : ''}`)
    .join(', ');
  return `코스 경로 지도: ${route}`;
}

export default MapLegend;
