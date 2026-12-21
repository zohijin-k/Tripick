import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { Spot } from '../../types/course';
import { hasValidCoordinates, type LatLngLike } from '../../utils/mapProjection';

// 카카오 JavaScript 키는 웹 도메인에 묶여 있어, 웹에 배포된 지도 전용 페이지(web/app-map.html)를 연다.
const MAP_URL = 'https://tripick-retour.vercel.app/app-map.html';
const TIMEOUT_MS = 15_000;

interface Props {
  spots: Spot[];
  visitedSpotIds: string[];
  activeSpotId: string | null;
  userLocation: LatLngLike | null;
  onReady: () => void;
  onFail: () => void;
}

export function KakaoMapView({ spots, visitedSpotIds, activeSpotId, userLocation, onReady, onFail }: Props) {
  const ref = useRef<WebView>(null);
  const [loaded, setLoaded] = useState(false);
  const readyRef = useRef(false);
  const onFailRef = useRef(onFail);
  onFailRef.current = onFail;

  const script = useMemo(() => {
    const state = {
      spots: spots
        .map((s, i) => ({ id: s.id, label: String(i + 1), lat: s.lat, lng: s.lng }))
        .filter(hasValidCoordinates),
      visitedIds: visitedSpotIds,
      activeId: activeSpotId,
      user: userLocation && { lat: userLocation.lat, lng: userLocation.lng },
    };
    return `window.tripickMap.update(${JSON.stringify(state)});true;`;
  }, [spots, visitedSpotIds, activeSpotId, userLocation]);

  useEffect(() => {
    if (loaded) ref.current?.injectJavaScript(script);
  }, [loaded, script]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!readyRef.current) onFailRef.current();
    }, TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      let type: unknown;
      try {
        type = JSON.parse(e.nativeEvent.data)?.type;
      } catch {
        return;
      }
      if (type === 'loaded') setLoaded(true);
      else if (type === 'ready') {
        readyRef.current = true;
        onReady();
      } else if (type === 'error') onFail();
    },
    [onReady, onFail],
  );

  return (
    <WebView
      ref={ref}
      source={{ uri: MAP_URL }}
      style={styles.web}
      onMessage={onMessage}
      onError={onFail}
      onHttpError={onFail}
      onRenderProcessGone={onFail}
      onContentProcessDidTerminate={onFail}
      // 지도 안의 카카오맵 로고 등 외부 링크는 앱 화면 대신 브라우저로 연다
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(req) => {
        if (req.url === MAP_URL || req.isTopFrame === false) return true;
        if (/^https?:/.test(req.url)) void Linking.openURL(req.url).catch(() => {});
        return false;
      }}
      nestedScrollEnabled
      scrollEnabled={false}
      overScrollMode="never"
      textZoom={100}
      geolocationEnabled={false}
    />
  );
}

const styles = StyleSheet.create({
  // Android에서 화면 전환 중 WebView가 깨지거나 종료되는 문제를 피하는 react-native-webview 권장값
  web: { flex: 1, opacity: 0.99, backgroundColor: 'transparent' },
});
