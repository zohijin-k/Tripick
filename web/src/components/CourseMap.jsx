import { Navigation } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { placeMapLabels } from '../utils/mapLabels';
import { hasCoords } from '../utils/geo';
import MapLegend, { describeRoute } from './MapLegend';

const GRID_LINES = [20, 40, 60, 80];

/** API 키 없이 동작하는 좌표 투영 미리보기 지도 */
function CourseMap({ spots = [], activeSpotId = null, completedSpotIds = [], userLocation = null, height = 240 }) {
  const validSpots = spots.filter(hasCoords);
  const canvas = useRef(null);
  const [width, setWidth] = useState(0);
  const hasSpots = validSpots.length > 0;
  useEffect(() => {
    if (!hasSpots) return undefined;
    const element = canvas.current;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasSpots]);

  if (validSpots.length === 0) {
    return (
      <div className="course-map course-map--empty">
        <p>표시할 위치 정보가 없습니다</p>
      </div>
    );
  }

  const lats = validSpots.map((s) => Number(s.lat));
  const lngs = validSpots.map((s) => Number(s.lng));
  const rawMinLat = Math.min(...lats);
  const rawMaxLat = Math.max(...lats);
  const rawMinLng = Math.min(...lngs);
  const rawMaxLng = Math.max(...lngs);

  const latPad = Math.max((rawMaxLat - rawMinLat) * 0.4, 0.003);
  const lngPad = Math.max((rawMaxLng - rawMinLng) * 0.4, 0.003);

  const minLat = rawMinLat - latPad;
  const minLng = rawMinLng - lngPad;
  const latRange = rawMaxLat + latPad - minLat;
  const lngRange = rawMaxLng + lngPad - minLng;

  const toPos = (lat, lng) => ({
    x: Math.max(2, Math.min(98, ((lng - minLng) / lngRange) * 100)),
    y: Math.max(2, Math.min(98, 100 - ((lat - minLat) / latRange) * 100)),
  });

  const spotPos = validSpots.map((s) => toPos(Number(s.lat), Number(s.lng)));
  const showUser = hasCoords(userLocation);
  const userPos = showUser ? toPos(Number(userLocation.lat), Number(userLocation.lng)) : null;
  const polylinePoints = spotPos.map((p) => `${p.x},${p.y}`).join(' ');
  const labels = placeMapLabels(spotPos, width, height, userPos);

  return (
    <div className="course-map">
      <div
        className="course-map__canvas"
        ref={canvas}
        style={{ height }}
        role="img"
        aria-label={describeRoute(validSpots, completedSpotIds)}
      >
        <svg
          className="course-map__svg"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {GRID_LINES.flatMap((v) => [
            <line key={`h${v}`} className="course-map__grid" x1="0" y1={v} x2="100" y2={v} />,
            <line key={`v${v}`} className="course-map__grid" x1={v} y1="0" x2={v} y2="100" />,
          ])}
          {validSpots.length > 1 && <polyline className="course-map__route" points={polylinePoints} />}
          {labels.map(
            (label, i) =>
              label !== spotPos[i] && (
                <line
                  key={validSpots[i].id}
                  x1={spotPos[i].x}
                  y1={spotPos[i].y}
                  x2={label.x}
                  y2={label.y}
                  stroke="currentColor"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              ),
          )}
        </svg>

        {validSpots.map((spot, i) => {
          const pos = labels[i];
          const isCompleted = completedSpotIds.includes(spot.id);
          const isActive = !isCompleted && spot.id === activeSpotId;
          let cls = 'map-marker';
          if (isCompleted) cls += ' map-marker--completed';
          else if (isActive) cls += ' map-marker--active';
          else if (activeSpotId) cls += ' map-marker--pending';

          return (
            <div key={spot.id} className={cls} style={{ left: `${pos.x}%`, top: `${pos.y}%` }} aria-hidden="true">
              {isCompleted ? '✓' : i + 1}
              <div className="map-marker__tooltip">{spot.name}</div>
            </div>
          );
        })}

        {userPos && (
          <div
            className="map-marker map-marker--user"
            style={{ left: `${userPos.x}%`, top: `${userPos.y}%` }}
            aria-hidden="true"
          >
            <Navigation size={11} />
            <div className="map-marker__tooltip">내 위치</div>
          </div>
        )}
      </div>

      <MapLegend
        hasActive={activeSpotId != null}
        hasCompleted={completedSpotIds.length > 0}
        hasUser={showUser}
        source="preview"
      />
    </div>
  );
}

export default CourseMap;
