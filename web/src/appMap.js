import { loadKakaoSdk } from './utils/kakaoSdk';

/**
 * 모바일 앱(WebView) 전용 카카오맵. app/src/components/map/KakaoMapView.tsx와 짝을 이룬다.
 *
 * 앱 → 페이지: window.tripickMap.update({ spots: [{ id, label, lat, lng }], visitedIds, activeId, user })
 * 페이지 → 앱: 'loaded'(update 받을 준비 완료) → 'ready'(지도 표시됨) 또는 'error'
 *
 * 이미 설치된 앱도 이 페이지를 계속 열므로, 메시지 형식을 바꿀 때는 이전 버전과 호환되게 한다.
 */
const post = (type) => window.ReactNativeWebView?.postMessage(JSON.stringify({ type }));

let map = null;
let routeKey = null;
let line = null;
let overlays = [];
let latest = null;
let sdkReady = false;

function addMarker(maps, position, label, variant, zIndex) {
  const el = document.createElement('div');
  el.className = `kakao-marker kakao-marker--${variant}`;
  el.textContent = label;
  overlays.push(new maps.CustomOverlay({ map, position, content: el, xAnchor: 0.5, yAnchor: 0.5, zIndex }));
}

function drawRoute(maps, path) {
  line?.setMap(null);
  line = new maps.Polyline({
    map, path, strokeWeight: 4, strokeColor: '#141414', strokeOpacity: 0.7, strokeStyle: 'shortdash',
  });
  if (path.length === 1) {
    map.setCenter(path[0]);
    map.setLevel(4);
    return;
  }
  const bounds = new maps.LatLngBounds();
  path.forEach((p) => bounds.extend(p));
  map.setBounds(bounds, 32, 32, 32, 32);
}

function draw() {
  if (!sdkReady || !latest?.spots.length) return;
  const { maps } = window.kakao;
  const { spots, visitedIds, activeId, user } = latest;
  const path = spots.map((s) => new maps.LatLng(s.lat, s.lng));

  if (!map) {
    map = new maps.Map(document.getElementById('map'), { center: path[0], level: 5 });
    const onTiles = () => {
      maps.event.removeListener(map, 'tilesloaded', onTiles);
      post('ready');
    };
    maps.event.addListener(map, 'tilesloaded', onTiles);
  }

  // 코스가 바뀔 때만 화면을 맞춘다. 체크인·위치 갱신 때는 사용자가 옮긴 화면을 유지한다.
  const key = spots.map((s) => `${s.lat},${s.lng}`).join('|');
  if (key !== routeKey) {
    routeKey = key;
    drawRoute(maps, path);
  }

  overlays.forEach((o) => o.setMap(null));
  overlays = [];
  spots.forEach((s, i) => {
    if (visitedIds.includes(s.id)) addMarker(maps, path[i], '✓', 'completed', 3);
    else if (s.id === activeId) addMarker(maps, path[i], s.label, 'active', 4);
    else addMarker(maps, path[i], s.label, activeId ? 'pending' : 'default', 2);
  });
  // 내 위치로 지도를 옮기지 않는다: 카카오 타일 요청으로 이용자 위치가 드러나지 않게 한다.
  if (user) addMarker(maps, new maps.LatLng(user.lat, user.lng), '', 'user', 5);
}

function safeDraw() {
  try {
    draw();
  } catch {
    post('error');
  }
}

window.tripickMap = {
  update(state) {
    latest = state;
    safeDraw();
  },
};
window.addEventListener('resize', () => map?.relayout());

post('loaded');
loadKakaoSdk().then(
  () => {
    sdkReady = true;
    safeDraw();
  },
  () => post('error'),
);
