import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import type { Spot } from '../../types/course';
import { projectToFrame, segmentStyle } from '../../utils/mapProjection';
import { LinearGradient } from 'expo-linear-gradient';
import { Glass } from '../ui/Glass';
import { KakaoMapView } from './KakaoMapView';
import { colors, radius, shadows, space, type } from '../../theme';

interface Props {
  spots: Spot[];
  visitedSpotIds?: string[];
  activeSpotId?: string | null;
  userLocation?: { lat: number; lng: number } | null;
  height?: number;
  /** 카드 안에 들어갈 때: 바깥 카드·제목 없이 지도만 */
  embedded?: boolean;
  /** false면 카카오맵을 띄우지 않고 도식만 그린다 (화면 밖 카드 등) */
  live?: boolean;
}

const MAX_MARKER = 28;
const NO_IDS: string[] = [];

/**
 * 코스 경로 지도. 카카오맵을 띄우고, 불러오는 동안이나 실패했을 때는 좌표만으로 그린 도식을 보여 준다.
 * 도식에서도 다음 목적지는 큰 핀으로, 방문한 지점은 체크로 구분한다.
 */
export function CourseMapPreview({
  spots,
  visitedSpotIds = NO_IDS,
  activeSpotId = null,
  userLocation = null,
  height = 220,
  embedded = false,
  live = true,
}: Props) {
  const [width, setWidth] = useState(0);
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const onMapReady = useCallback(() => setMapStatus('ready'), []);
  const onMapFail = useCallback(() => setMapStatus('failed'), []);
  const useMap = live && mapStatus !== 'failed';
  const showDiagram = !useMap || mapStatus !== 'ready';
  const visited = useMemo(() => new Set(visitedSpotIds), [visitedSpotIds]);
  const projection = useMemo(
    () => projectToFrame(spots, width, height, MAX_MARKER, userLocation),
    [spots, width, height, userLocation],
  );
  const geoCount = spots.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng)).length;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  };

  const frame =
    geoCount === 0 ? (
      <View style={[styles.frame, styles.empty, { height }]}>
        <Text style={styles.emptyTitle}>표시할 위치 정보가 없어요</Text>
        <Text style={styles.emptyText}>좌표가 있는 장소만 경로에 표시됩니다.</Text>
      </View>
    ) : (
      <View
        style={[styles.frame, { height }]}
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`코스 경로 지도, ${geoCount}개 지점${visited.size > 0 ? `, ${visited.size}곳 방문 완료` : ''}`}
      >
        {useMap && (
          <View style={StyleSheet.absoluteFill}>
            <KakaoMapView
              spots={spots}
              visitedSpotIds={visitedSpotIds}
              activeSpotId={activeSpotId}
              userLocation={userLocation}
              onReady={onMapReady}
              onFail={onMapFail}
            />
          </View>
        )}
        {showDiagram && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <LinearGradient style={StyleSheet.absoluteFill} colors={['#e7e7e7', '#f9f9f9', '#ececec']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
        {Array.from({ length: Math.floor(width / 32) }, (_, i) =>
          <View key={`x${i}`} style={[styles.grid, { width: 1, height, left: (i + 1) * 32 }]} />)}
        {Array.from({ length: Math.floor(height / 32) }, (_, i) =>
          <View key={`y${i}`} style={[styles.grid, { height: 1, width, top: (i + 1) * 32 }]} />)}
        {/* 경로선 */}
        {projection.points.slice(1).map((b, i) => {
          const a = projection.points[i];
          const seg = segmentStyle(a, b, 5);
          const done = visited.has(a.id) && visited.has(b.id);
          return (
            <View
              key={`${a.id}-${b.id}`}
              style={[
                styles.segment,
                done ? styles.segmentDone : null,
                {
                  width: seg.width,
                  height: seg.height,
                  left: seg.left,
                  top: seg.top,
                  transform: [{ rotate: `${seg.angleRad}rad` }],
                },
              ]}
            />
          );
        })}

        {/* 지점 마커 */}
        {projection.points.map((p) => {
          const isVisited = visited.has(p.id);
          const isActive = !isVisited && p.id === activeSpotId;
          const size = isVisited ? 21 : isActive ? MAX_MARKER : activeSpotId ? 18 : 24;
          return (
            <View
              key={p.id}
              style={[
                styles.marker,
                { width: size, height: size, left: p.x - size / 2, top: p.y - size / 2 },
                isVisited && styles.markerVisited,
                isActive && styles.markerActive,
              ]}
            >
              {isActive && <View style={styles.markerHalo} />}
              {activeSpotId && !isVisited ? (
                <View style={[styles.dot, isActive && styles.dotActive]} />
              ) : (
                <Text style={styles.markerText}>{isVisited ? '✓' : p.index + 1}</Text>
              )}
            </View>
          );
        })}

        {projection.user && (
          <View style={[styles.userWrap, { left: projection.user.x - 9, top: projection.user.y - 9 }]}>
            <View style={styles.userHalo} />
            <View style={styles.userDot} />
          </View>
        )}

        {projection.metersPerPx > 0 && <ScaleBar metersPerPx={projection.metersPerPx} />}
        </View>
        )}
      </View>
    );

  if (embedded) return <View style={styles.embedded}>{frame}</View>;

  return (
    <Glass style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">코스 경로</Text>
        <View style={styles.legend}>
          {visited.size > 0 && <LegendDot color={colors.mapVisited} label="방문" />}
          {activeSpotId && <LegendDot color={colors.brand} label="다음" />}
          {userLocation && <LegendDot color={colors.text} label="내 위치" outline />}
          {!activeSpotId && visited.size === 0 && !userLocation && (
            <Text style={styles.count}>{geoCount}개 지점</Text>
          )}
        </View>
      </View>
      {frame}
    </Glass>
  );
}

function LegendDot({ color, label, outline }: { color: string; label: string; outline?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { borderColor: color, backgroundColor: outline ? colors.surface : color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

/** 50m·100m·200m… 중 프레임에 어울리는 길이를 골라 보여 준다 */
function ScaleBar({ metersPerPx }: { metersPerPx: number }) {
  const steps = [50, 100, 200, 300, 500, 1000, 2000, 5000];
  const meters = steps.find((m) => m / metersPerPx >= 44) ?? steps[steps.length - 1];
  const px = meters / metersPerPx;
  return (
    <View style={styles.scale} importantForAccessibility="no-hide-descendants">
      <View style={[styles.scaleBar, { width: px }]} />
      <Text style={styles.scaleText}>{meters >= 1000 ? `${meters / 1000}km` : `${meters}m`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: space.md + 2,
    marginBottom: space.md,
    ...shadows.card,
  },
  embedded: { paddingHorizontal: space.lg },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm + 2, paddingHorizontal: 2 },
  title: { ...type.headline, fontSize: 15 },
  count: { ...type.micro },
  legend: { flexDirection: 'row', gap: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  legendText: { ...type.micro, fontWeight: '600' },

  frame: {
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: '#f2f2f2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  empty: { alignItems: 'center', justifyContent: 'center', padding: space.lg },
  emptyTitle: { ...type.bodyStrong, color: colors.textSecondary },
  emptyText: { ...type.caption, marginTop: 4 },

  grid: { position: 'absolute', backgroundColor: '#0000000e' },
  segment: { position: 'absolute', backgroundColor: '#909090', borderRadius: 3, borderColor: '#ffffffb0', borderWidth: 1 },
  segmentDone: { backgroundColor: colors.textSecondary },

  marker: {
    position: 'absolute',
    borderRadius: MAX_MARKER / 2,
    backgroundColor: colors.brand,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  markerVisited: { backgroundColor: colors.mapVisited, zIndex: 1 },
  markerActive: { zIndex: 2, shadowColor: colors.brand, shadowRadius: 8, shadowOpacity: 0.6 },
  markerHalo: { position: 'absolute', width: 34, height: 34, borderWidth: 3, borderColor: colors.brand + '44', borderRadius: 17 },
  dot: { width: 5, height: 5, borderRadius: 4, backgroundColor: colors.surface },
  dotActive: { width: 7, height: 7 },
  markerText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },

  userWrap: { position: 'absolute', zIndex: 3, width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  userHalo: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.20)' },
  userDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.text },

  scale: { position: 'absolute', left: 10, bottom: 8, alignItems: 'flex-start' },
  scaleBar: { height: 3, backgroundColor: colors.textMuted, borderRadius: 2 },
  scaleText: { fontSize: 10, fontWeight: '700', color: colors.textMuted, marginTop: 2 },
});
