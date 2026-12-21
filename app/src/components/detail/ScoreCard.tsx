import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TripickScoreResult } from '../../types/course';
import { Card, ProgressBar } from '../ui/primitives';
import { colors, radius, space, type } from '../../theme';

interface Props {
  result: TripickScoreResult;
  /** 완주율(%) — 산정식의 50%를 차지하므로 함께 보여 준다 */
  completionRate: number;
}

function Row({ label, weight, value, color }: { label: string; weight: string; value: number; color: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label} ${Math.round(value)}점, 가중치 ${weight}`}>
      <View style={styles.rowHeader}>
        <Text style={styles.rowLabel}>
          {label} <Text style={styles.rowWeight}>× {weight}</Text>
        </Text>
        <Text style={styles.rowValue}>{Math.round(value)}</Text>
      </View>
      <ProgressBar pct={value} color={color} height={6} />
    </View>
  );
}

export function ScoreCard({ result, completionRate }: Props) {
  const { totalScore, performerScore, ratingScore } = result;
  const hiddenBonus = result.hiddenBonus ?? 0;
  const bonusParts: string[] = [];
  if ((result.dispersionBonus ?? 0) > 0) bonusParts.push(`한옥마을 밖 +${Math.round((result.dispersionBonus ?? 0) * 100)}%`);
  if ((result.discoveryBonus ?? 0) > 0) {
    bonusParts.push(`검증된 숨은 스팟 ${result.verifiedHiddenSpotCount ?? 0}곳 +${Math.round((result.discoveryBonus ?? 0) * 100)}%`);
  }

  return (
    <Card>
      <View style={styles.header}>
        <View>
          <Text style={styles.label}>TRIPICK Score</Text>
          <Text style={styles.sub}>실제 수행 데이터로만 계산</Text>
        </View>
        <Text style={styles.score} accessibilityLabel={`트리픽 점수 ${totalScore}점`}>
          {totalScore.toFixed(1)}
        </Text>
      </View>

      <Row label="완주율" weight="50%" value={completionRate} color={colors.textSecondary} />
      <Row label="만족도" weight="30%" value={ratingScore} color={colors.textMuted} />
      <Row label="수행자 수" weight="20%" value={performerScore} color={colors.text} />

      {hiddenBonus > 0 && (
        <View style={styles.bonus}>
          <Text style={styles.bonusTitle}>숨은 전주 보너스 ×{(1 + hiddenBonus).toFixed(1)}</Text>
          <Text style={styles.bonusText}>{bonusParts.join(' · ')}</Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.lg },
  label: { ...type.headline, fontSize: 15 },
  sub: { ...type.caption, marginTop: 2 },
  score: { fontSize: 34, fontWeight: '800', color: colors.text, letterSpacing: -1, lineHeight: 38 },
  row: { marginBottom: space.md },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  rowLabel: { ...type.bodyStrong, fontSize: 13 },
  rowWeight: { ...type.caption, fontSize: 12 },
  rowValue: { ...type.bodyStrong, fontSize: 13 },
  bonus: {
    marginTop: space.xs,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: space.md,
  },
  bonusTitle: { fontSize: 13, fontWeight: '800', color: colors.text },
  bonusText: { fontSize: 12, fontWeight: '600', color: colors.text, marginTop: 2 },
});
