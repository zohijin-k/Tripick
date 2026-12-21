import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Spot } from '../../types/course';
import { Badge, Card, CardTitle } from '../ui/primitives';
import { calculateDistanceMeters, formatDistanceM } from '../../utils/distance';
import { colors, space, type, withAlpha } from '../../theme';

/** 앞 장소에서 이 장소까지의 직선거리 */
function legDistance(prev: Spot | undefined, spot: Spot): string | null {
  if (!prev || prev.lat == null || prev.lng == null || spot.lat == null || spot.lng == null) return null;
  const d = calculateDistanceMeters(prev.lat, prev.lng, spot.lat, spot.lng);
  return d == null ? null : formatDistanceM(d);
}

export function SpotList({ spots, accentColor }: { spots: Spot[]; accentColor: string }) {
  return (
    <Card>
      <CardTitle right={<Badge label={`${spots.length}곳`} tone="brand" />}>방문 장소</CardTitle>
      {spots.map((spot, i) => {
        const leg = legDistance(spots[i - 1], spot);
        const last = i === spots.length - 1;
        return (
          <View key={spot.id} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.num, { backgroundColor: spot.isHidden ? colors.star : accentColor }]}>
                <Text style={styles.numText}>{i + 1}</Text>
              </View>
              {!last && <View style={[styles.line, { backgroundColor: withAlpha(accentColor, 0.22) }]} />}
            </View>
            <View style={[styles.body, last && { paddingBottom: 0 }]}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>{spot.name}</Text>
                {spot.isHidden && <Badge label="🌱 숨은 스팟" tone="warning" />}
              </View>
              {spot.address || spot.category ? (
                <Text style={styles.meta} numberOfLines={1}>
                  {[spot.category, spot.address].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
              <View style={styles.tags}>
                {leg && i > 0 && <Text style={styles.leg}>↳ 이전 장소에서 {leg}</Text>}
                {spot.rating != null && (spot.ratingCount ?? 0) > 0 && (
                  <Text style={styles.rating}>
                    ★ {spot.rating.toFixed(1)} <Text style={styles.ratingSub}>방문 인증 {spot.ratingCount}명</Text>
                  </Text>
                )}
              </View>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: 28 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },
  line: { flex: 1, width: 2, marginVertical: 3, borderRadius: 1 },
  body: { flex: 1, paddingTop: 4, paddingBottom: space.lg },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { ...type.bodyStrong, fontSize: 15, flexShrink: 1 },
  meta: { ...type.caption, marginTop: 3 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: 4 },
  leg: { ...type.caption, fontSize: 11.5, color: colors.textMuted },
  rating: { fontSize: 12, fontWeight: '800', color: colors.warning },
  ratingSub: { fontWeight: '600', color: colors.textMuted },
});
