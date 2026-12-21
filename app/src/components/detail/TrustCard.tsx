import React, { useState } from 'react';
import { LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import type { TrustScoreResult } from '../../types/course';
import { Badge, Card, ProgressBar } from '../ui/primitives';
import { colors, space, type } from '../../theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export function TrustCard({ result }: { result: TrustScoreResult }) {
  const { score, items } = result;
  const [expanded, setExpanded] = useState(false);

  // 데이터가 부족한 코스는 '낮음(빨강)' 대신 중립적인 '수집 중'으로 표기
  const level = score >= 75 ? { label: '높음', tone: 'success' as const } : score >= 50 ? { label: '보통', tone: 'warning' as const } : { label: '데이터 수집 중', tone: 'neutral' as const };

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((v) => !v);
  };

  return (
    <Card>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`코스 신뢰도 ${score}점, ${level.label}`}
        accessibilityHint="눌러서 항목별 근거 보기"
        style={styles.header}
      >
        <View style={styles.headerLeft}>
          <Text style={styles.label}>코스 신뢰도</Text>
          <Badge label={level.label} tone={level.tone} />
        </View>
        <View style={styles.scoreRow}>
          <Text style={styles.score}>{score}</Text>
          <Text style={styles.max}>/100</Text>
          <Text style={styles.chevron}>{expanded ? '⌃' : '⌄'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.items}>
          {items.map((item) => {
            const pct = item.max > 0 ? (item.value / item.max) * 100 : 0;
            const color = pct >= 70 ? colors.success : pct >= 40 ? colors.star : colors.textDisabled;
            return (
              <View key={item.label} style={styles.item}>
                <View style={styles.itemHeader}>
                  <Text style={styles.itemLabel}>{item.label}</Text>
                  <Text style={styles.itemScore}>
                    {item.value}
                    <Text style={styles.itemMax}>/{item.max}</Text>
                  </Text>
                </View>
                <ProgressBar pct={pct} color={color} height={5} />
                <Text style={styles.itemDesc}>{item.description}</Text>
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { ...type.headline, fontSize: 15 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline' },
  score: { ...type.title, fontSize: 22 },
  max: { ...type.caption, marginLeft: 1 },
  chevron: { color: colors.textMuted, fontSize: 16, marginLeft: space.sm },
  items: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: space.md + 2,
  },
  item: {},
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  itemLabel: { ...type.bodyStrong, fontSize: 13 },
  itemScore: { ...type.bodyStrong, fontSize: 13 },
  itemMax: { ...type.caption },
  itemDesc: { ...type.caption, marginTop: 4 },
});
