import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Spot } from '../../types/course';
import { projectToFrame, segmentStyle } from '../../utils/mapProjection';
import { colors, radius } from '../../theme';

const SIZE = 76;

// 상세 지도와 같은 축척 계산을 쓰되, 작은 화면에서는 번호 대신 출발점만 강조한다.
export function RouteGlyph({ spots }: { spots: Spot[] }) {
  const { points } = projectToFrame(spots, SIZE, SIZE, 13);
  const [first, ...rest] = points;
  const drawable = first && rest.some((p) => Math.hypot(p.x - first.x, p.y - first.y) >= 8);
  return (
    <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {drawable ? (
        <>
          {rest.map((point, i) => {
            const { angleRad, ...segment } = segmentStyle(points[i], point, 2);
            return <View key={point.id} style={[styles.line, segment, { transform: [{ rotate: `${angleRad}rad` }] }]} />;
          })}
          {rest.map((point) => (
            <View key={point.id} style={[styles.stop, { left: point.x - 3, top: point.y - 3 }]} />
          ))}
          <View style={[styles.start, { left: first.x - 5, top: first.y - 5 }]} />
        </>
      ) : (
        <Ionicons name="trail-sign-outline" size={26} color={colors.text} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  line: { position: 'absolute', backgroundColor: colors.text, borderRadius: 1 },
  stop: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.text,
  },
  start: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.brand,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
});
