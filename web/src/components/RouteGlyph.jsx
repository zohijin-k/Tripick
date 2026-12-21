import { Signpost } from 'lucide-react';
import { hasCoords } from '../utils/geo';

// 지점 간 상대 거리와 방향을 유지한 76px 경로도. 첫 지점은 마지막에 그린다.
function RouteGlyph({ spots = [] }) {
  const valid = spots.filter(hasCoords);
  const cosLat = Math.cos((Number(valid[0]?.lat ?? 0) * Math.PI) / 180);
  const xs = valid.map((s) => Number(s.lng) * cosLat);
  const ys = valid.map((s) => -Number(s.lat));
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const span = Math.max(width, height);
  if (!(span > 0)) {
    return (
      <span className="route-glyph" aria-hidden="true">
        <Signpost size={25} />
      </span>
    );
  }

  const scale = 50 / span;
  const left = Math.min(...xs) + width / 2;
  const top = Math.min(...ys) + height / 2;
  const points = valid.map((spot, i) => ({
    id: spot.id,
    x: 38 + (xs[i] - left) * scale,
    y: 38 + (ys[i] - top) * scale,
  }));

  return (
    <svg className="route-glyph" viewBox="0 0 76 76" aria-hidden="true">
      <polyline
        points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {points.slice(1).map(({ id, x, y }) => (
        <circle key={id} cx={x} cy={y} r="2.7" stroke="currentColor" strokeWidth="1.3" fill="white" />
      ))}
      <circle
        cx={points[0].x}
        cy={points[0].y}
        r="4.7"
        stroke="white"
        strokeWidth="1.5"
        fill="var(--color-brand)"
      />
    </svg>
  );
}

export default RouteGlyph;
