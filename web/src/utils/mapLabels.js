// 지점과 경로는 그대로 두고, 겹치는 번호만 가까운 빈자리에 배치한다.
// 입력과 출력은 캔버스 백분율, 충돌과 여백은 화면 픽셀 기준이다.
export function placeMapLabels(points, width, height, user) {
  if (!width || !height) return points;
  const occupied = user ? [user] : [];
  const free = ({ x, y }) =>
    occupied.every((p) => Math.hypot(((x - p.x) * width) / 100, ((y - p.y) * height) / 100) >= 33);
  return points.map((point) => {
    if (free(point)) {
      occupied.push(point);
      return point;
    }
    for (let radius = 18; radius <= 90; radius += 9) {
      for (let step = 0; step < 16; step++) {
        const angle = (Math.PI * step) / 8;
        const x = point.x + (Math.cos(angle) * radius * 100) / width;
        const y = point.y + (Math.sin(angle) * radius * 100) / height;
        if ((Math.min(x, 100 - x) * width) / 100 < 18 || (Math.min(y, 100 - y) * height) / 100 < 18) continue;
        if (!free({ x, y })) continue;
        const label = { x, y };
        occupied.push(label);
        return label;
      }
    }
    occupied.push(point);
    return point;
  });
}
