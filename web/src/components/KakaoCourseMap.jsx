import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hasCoords } from '../utils/geo';
import CourseMap from './CourseMap';
import MapLegend, { describeRoute } from './MapLegend';

const KAKAO_KEY = import.meta.env.VITE_KAKAO_MAP_KEY?.trim() ?? '';
export const KAKAO_SDK_TIMEOUT_MS = 8000;

// ─── Module-level SDK state (persists across re-mounts / StrictMode cycles) ───
let sdkPhase = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
const waiters = [];

function flush(phase) {
  waiters.splice(0).forEach(({ resolve, reject }) =>
    phase === 'ready' ? resolve() : reject(new Error('Kakao Maps SDK load failed')),
  );
}

function settle(phase) {
  if (sdkPhase === 'ready' || sdkPhase === 'error') return;
  sdkPhase = phase;
  flush(phase);
}

function loadKakaoSdk() {
  return new Promise((resolve, reject) => {
    if (sdkPhase === 'ready') {
      resolve();
      return;
    }
    if (sdkPhase === 'error') {
      reject(new Error('Kakao Maps SDK load failed'));
      return;
    }

    waiters.push({ resolve, reject });
    if (sdkPhase === 'loading') return;

    // Already injected on a previous navigation (SPA)
    if (window.kakao?.maps?.Map) {
      settle('ready');
      return;
    }

    sdkPhase = 'loading';
    // 네트워크가 느리거나 도메인 미등록으로 SDK가 응답하지 않으면 미리보기 지도로 전환합니다.
    const timer = setTimeout(() => settle('error'), KAKAO_SDK_TIMEOUT_MS);
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_KEY)}&autoload=false`;
    script.async = true;
    script.onload = () => {
      try {
        window.kakao.maps.load(() => {
          clearTimeout(timer);
          settle('ready');
        });
      } catch {
        clearTimeout(timer);
        settle('error');
      }
    };
    script.onerror = () => {
      clearTimeout(timer);
      settle('error');
    };
    document.head.appendChild(script);
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** 마커 스타일은 index.css의 .kakao-marker* 클래스(디자인 토큰)로 지정합니다. */
function markerHtml(label, variant) {
  const el = document.createElement('div');
  el.className = `kakao-marker kakao-marker--${variant}`;
  el.textContent = String(label);
  return el;
}

function cssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

const safeRemove = (overlay) => {
  try {
    overlay?.setMap(null);
  } catch {
    // SDK 내부 상태가 이미 정리된 경우
  }
};

// ─── Component ────────────────────────────────────────────────────────────────

function KakaoCourseMap({
  spots = [],
  activeSpotId = null,
  completedSpotIds = [],
  userLocation = null,
  height = 260,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const spotOverlaysRef = useRef([]);
  const userOverlayRef = useRef(null);
  const polylineRef = useRef(null);
  const fittedUserRef = useRef(false);

  const [phase, setPhase] = useState(() => sdkPhase);

  const validSpots = useMemo(() => spots.filter(hasCoords), [spots]);
  // spots 배열의 identity가 아닌 내용(좌표)이 바뀔 때만 지도를 다시 맞춥니다.
  const spotsKey = validSpots.map((s) => `${s.id}:${s.lat},${s.lng}`).join('|');
  const validSpotsRef = useRef(validSpots);
  validSpotsRef.current = validSpots;

  const hasUser = hasCoords(userLocation);
  const userLat = hasUser ? Number(userLocation.lat) : null;
  const userLng = hasUser ? Number(userLocation.lng) : null;
  const completedKey = completedSpotIds.join('|');

  // Load SDK once
  useEffect(() => {
    if (sdkPhase === 'ready' || sdkPhase === 'error') {
      setPhase(sdkPhase);
      return undefined;
    }
    let cancelled = false;
    loadKakaoSdk()
      .then(() => !cancelled && setPhase('ready'))
      .catch(() => !cancelled && setPhase('error'));
    return () => {
      cancelled = true;
    };
  }, []);

  // 1) 지도 생성 + 경로/영역 맞춤 — 코스 지점이 바뀔 때만
  useEffect(() => {
    const list = validSpotsRef.current;
    if (phase !== 'ready' || !containerRef.current || list.length === 0) return;
    const { kakao } = window;

    if (!mapRef.current) {
      mapRef.current = new kakao.maps.Map(containerRef.current, {
        center: new kakao.maps.LatLng(Number(list[0].lat), Number(list[0].lng)),
        level: 5,
      });
    }
    const map = mapRef.current;

    safeRemove(polylineRef.current);
    polylineRef.current = null;
    const path = list.map((s) => new kakao.maps.LatLng(Number(s.lat), Number(s.lng)));
    if (path.length > 1) {
      polylineRef.current = new kakao.maps.Polyline({
        map,
        path,
        strokeWeight: 4,
        strokeColor: cssVar('--color-brand', '#0b7a5f'),
        strokeOpacity: 0.7,
        strokeStyle: 'shortdash',
      });
    }

    if (path.length === 1) {
      map.setCenter(path[0]);
      map.setLevel(4);
    } else {
      const bounds = new kakao.maps.LatLngBounds();
      path.forEach((p) => bounds.extend(p));
      map.setBounds(bounds, 40, 40, 40, 40);
    }
    fittedUserRef.current = false;
  }, [phase, spotsKey]);

  // 2) 지점 마커 — 진행 상태(현재 목표/방문 완료)가 바뀌면 색만 갱신, 영역은 유지
  useEffect(() => {
    const map = mapRef.current;
    if (phase !== 'ready' || !map) return;
    const { kakao } = window;
    const completed = completedKey ? completedKey.split('|') : [];

    spotOverlaysRef.current.forEach(safeRemove);
    spotOverlaysRef.current = validSpotsRef.current.map((spot, i) => {
      const isCompleted = completed.includes(spot.id);
      const isActive = !isCompleted && spot.id === activeSpotId;
      const variant = isCompleted ? 'completed' : isActive ? 'active' : 'default';
      const overlay = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(Number(spot.lat), Number(spot.lng)),
        content: markerHtml(i + 1, variant),
        yAnchor: 0.5,
        xAnchor: 0.5,
        zIndex: isActive ? 4 : isCompleted ? 3 : 2,
      });
      overlay.setMap(map);
      return overlay;
    });
  }, [phase, spotsKey, activeSpotId, completedKey]);

  // 3) 내 위치 — 마커만 이동. 처음 위치를 받았을 때 한 번만 영역에 포함합니다.
  useEffect(() => {
    const map = mapRef.current;
    if (phase !== 'ready' || !map) return;
    const { kakao } = window;

    safeRemove(userOverlayRef.current);
    userOverlayRef.current = null;
    if (userLat === null || userLng === null) return;

    const pos = new kakao.maps.LatLng(userLat, userLng);
    userOverlayRef.current = new kakao.maps.CustomOverlay({
      position: pos,
      content: markerHtml('', 'user'),
      yAnchor: 0.5,
      xAnchor: 0.5,
      zIndex: 5,
    });
    userOverlayRef.current.setMap(map);

    if (!fittedUserRef.current) {
      fittedUserRef.current = true;
      const bounds = map.getBounds();
      if (bounds && !bounds.contain(pos)) {
        bounds.extend(pos);
        map.setBounds(bounds, 40, 40, 40, 40);
      }
    }
  }, [phase, spotsKey, userLat, userLng]);

  // Cleanup on unmount
  useEffect(() => {
    const container = containerRef.current;
    return () => {
      spotOverlaysRef.current.forEach(safeRemove);
      safeRemove(userOverlayRef.current);
      safeRemove(polylineRef.current);
      spotOverlaysRef.current = [];
      userOverlayRef.current = null;
      polylineRef.current = null;
      mapRef.current = null;
      // Kakao SDK가 컨테이너에 남긴 타일·이벤트 DOM 정리
      if (container) container.innerHTML = '';
    };
  }, []);

  // ── Render states ──

  if (phase === 'error') {
    return (
      <CourseMap
        spots={spots}
        activeSpotId={activeSpotId}
        completedSpotIds={completedSpotIds}
        userLocation={userLocation}
        height={height}
      />
    );
  }

  if (validSpots.length === 0) {
    return (
      <div className="course-map course-map--empty">
        <p>표시할 위치 정보가 없습니다</p>
      </div>
    );
  }

  const isReady = phase === 'ready';

  return (
    <div className="course-map">
      {/* 컨테이너는 로딩 중에도 유지해 SDK 준비 즉시 지도를 붙입니다. */}
      <div className="kakao-map__frame" style={{ height }}>
        <div
          ref={containerRef}
          className="kakao-map__canvas"
          role="img"
          aria-label={describeRoute(validSpots, completedSpotIds)}
        />
        {!isReady && (
          <div className="kakao-map__loading" role="status">
            <Loader2 size={22} className="spin" aria-hidden="true" />
            <span>지도를 불러오는 중…</span>
          </div>
        )}
      </div>
      <MapLegend
        hasActive={activeSpotId != null}
        hasCompleted={completedSpotIds.length > 0}
        hasUser={hasUser}
        source="kakao"
      />
    </div>
  );
}

export default KakaoCourseMap;
