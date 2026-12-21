import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import type { Spot } from '../../types/course';
import { projectToFrame, segmentStyle } from '../../utils/mapProjection';
import { colors, radius, shadows, space, type } from '../../theme';

interface Props {
  spots: Spot[];
  visitedSpotIds?: string[];
  activeSpotId?: string | null;
  userLocation?: { lat: number; lng: number } | null;
  height?: number;
  /** 카드 안에 들어갈 때: 바깥 카드·제목 없이 지도만 */
  embedded?: boolean;
}

const MARKER = 28;

/**
 * 코스 경로 미리보기 (타일 지도 없이 좌표만으로 그리는 도식).
 * 축척을 유지해 실제 동선 모양을 보여 주고, 방문한 구간은 초록으로 칠한다.
 */
export function CourseMapPreview({
  spots,
  visitedSpotIds = [],
  activeSpotId = null,
  userLocation = null,
  height = 220,
  embedded = false,
}: Props) {
  const [width, setWidth] = useState(0);
  const visited = useMemo(() => new Set(visitedSpotIds), [visitedSpotIds]);
  const projection = useMemo(
    () => projectToFrame(spots, width, height, MARKER, userLocation),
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
        accessibilityLabel={`코스 경로 도식, ${geoCount}개 지점${visited.size > 0 ? `, ${visited.size}곳 방문 완료` : ''}`}
      >
        {/* 경로선 */}
        {projection.points.slice(1).map((b, i) => {
          const a = projection.points[i];
          const seg = segmentStyle(a, b, 3);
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
          return (
            <View
              key={p.id}
              style={[
                styles.marker,
                { left: p.x - MARKER / 2, top: p.y - MARKER / 2 },
                isVisited && styles.markerVisited,
                isActive && styles.markerActive,
              ]}
            >
              <Text style={styles.markerText}>{isVisited ? '✓' : p.index + 1}</Text>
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
    );

  if (embedded) return <View style={styles.embedded}>{frame}</View>;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">코스 경로</Text>
        <View style={styles.legend}>
          {visited.size > 0 && <LegendDot color={colors.brandBright} label="방문" />}
          {activeSpotId && <LegendDot color={colors.star} label="다음" />}
          {userLocation && <LegendDot color="#2563eb" label="내 위치" />}
          {!activeSpotId && visited.size === 0 && !userLocation && (
            <Text style={styles.count}>{geoCount}개 지점</Text>
          )}
        </View>
      </View>
      {frame}
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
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
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md + 2,
    marginBottom: space.md,
    ...shadows.card,
  },
  embedded: { paddingHorizontal: space.lg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm + 2, paddingHorizontal: 2 },
  title: { ...type.headline, fontSize: 15 },
  count: { ...type.micro },
  legend: { flexDirection: 'row', gap: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { ...type.micro, fontWeight: '600' },

  frame: {
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: '#eef4f1',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  empty: { alignItems: 'center', justifyContent: 'center', padding: space.lg },
  emptyTitle: { ...type.bodyStrong, color: colors.textSecondary },
  emptyText: { ...type.caption, marginTop: 4 },

  segment: { position: 'absolute', backgroundColor: '#9db3c4', borderRadius: 2 },
  segmentDone: { backgroundColor: colors.brandBright },

  marker: {
    position: 'absolute',
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    backgroundColor: colors.navy,
    borderWidth: 2.5,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  markerVisited: { backgroundColor: colors.brand },
  markerActive: { backgroundColor: colors.star, transform: [{ scale: 1.15 }] },
  markerText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },

  userWrap: { position: 'absolute', width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  userHalo: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(37,99,235,0.22)' },
  userDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2563eb', borderWidth: 2, borderColor: colors.surface },

  scale: { position: 'absolute', left: 10, bottom: 8, alignItems: 'flex-start' },
  scaleBar: { height: 3, backgroundColor: colors.textMuted, borderRadius: 2 },
  scaleText: { fontSize: 10, fontWeight: '700', color: colors.textMuted, marginTop: 2 },
});
