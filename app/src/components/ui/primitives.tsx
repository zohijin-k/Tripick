import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows, space, type } from '../../theme';

// ─── Card ─────────────────────────────────────────────────────────────────────

export function Card({
  children,
  style,
  accent,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 카드 상단 포인트 라인 색 */
  accent?: string;
}) {
  return (
    <View style={[styles.card, accent ? { borderTopWidth: 3, borderTopColor: accent } : null, style]}>
      {children}
    </View>
  );
}

export function CardTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.cardTitleRow}>
      <Text style={styles.cardTitle} accessibilityRole="header">{children}</Text>
      {right}
    </View>
  );
}

// ─── Badge ────────────────────────────────────────────────────────────────────

type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'glass' | 'solid';

export function Badge({ label, tone = 'neutral', color }: { label: string; tone?: BadgeTone; color?: string }) {
  const t = BADGE_TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: color ?? t.bg }]}>
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

const BADGE_TONES: Record<BadgeTone, { bg: string; fg: string }> = {
  neutral: { bg: colors.surfaceMuted, fg: colors.textSecondary },
  brand: { bg: colors.brandSoft, fg: colors.brand },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  glass: { bg: 'rgba(15,23,42,0.42)', fg: colors.textOnDark },
  solid: { bg: colors.brand, fg: colors.textOnDark },
};

// ─── StatRow ──────────────────────────────────────────────────────────────────

export interface StatItem {
  label: string;
  value: string;
  color?: string;
}

/** 완주율·만족도·수행자처럼 나란히 놓이는 지표 묶음 */
export function StatRow({ items, dark }: { items: StatItem[]; dark?: boolean }) {
  return (
    <View style={styles.statRow} accessible accessibilityLabel={items.map((i) => `${i.label} ${i.value}`).join(', ')}>
      {items.map((item, index) => (
        <React.Fragment key={item.label}>
          {index > 0 && <View style={[styles.statSep, dark && styles.statSepDark]} />}
          <View style={styles.stat}>
            <Text style={[styles.statValue, dark && styles.statValueDark, item.color ? { color: item.color } : null]}>
              {item.value}
            </Text>
            <Text style={[styles.statLabel, dark && styles.statLabelDark]}>{item.label}</Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

// ─── ProgressBar ──────────────────────────────────────────────────────────────

export function ProgressBar({ pct, color = colors.brand, height = 8 }: { pct: number; color?: string; height?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2 }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
    >
      <View style={{ width: `${clamped}%`, height: '100%', borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

export function Skeleton({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.skeleton, { height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
}

// ─── Stars ────────────────────────────────────────────────────────────────────

export function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  const filled = Math.round(Math.max(0, Math.min(5, rating)));
  return (
    <Text style={{ fontSize: size, color: colors.star, letterSpacing: 1.5 }} accessibilityLabel={`별점 ${filled}점`}>
      {'★'.repeat(filled)}
      <Text style={{ color: colors.borderStrong }}>{'★'.repeat(5 - filled)}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg + 2,
    marginBottom: space.md,
    ...shadows.card,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  cardTitle: { ...type.headline, fontSize: 15 },

  badge: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },

  statRow: { flexDirection: 'row', alignItems: 'center' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { ...type.stat, fontSize: 16, marginBottom: 2 },
  statValueDark: { color: colors.textOnDark },
  statLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  statLabelDark: { color: 'rgba(255,255,255,0.72)' },
  statSep: { width: StyleSheet.hairlineWidth * 2, height: 28, backgroundColor: colors.border },
  statSepDark: { backgroundColor: 'rgba(255,255,255,0.22)' },

  track: { backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  skeleton: { backgroundColor: '#e6edf1', borderRadius: radius.xl, marginBottom: space.lg },
});
