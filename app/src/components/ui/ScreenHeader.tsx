import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { colors, hitSlop, space } from '../../theme';

interface Props {
  title: string;
  eyebrow?: string;
  onBack?: () => void;
  /** 헤더 배경색 (기본: 네이비) */
  tint?: string;
  right?: React.ReactNode;
}

/**
 * 상태 표시줄 높이(노치·다이내믹 아일랜드·안드로이드 상태바)를 실제 inset으로 반영하는 상단 바.
 * 이전에는 화면마다 paddingTop 48~56을 하드코딩해 기기에 따라 겹치거나 떠 있었다.
 */
export function ScreenHeader({ title, eyebrow, onBack, tint = colors.navy, right }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { backgroundColor: tint, paddingTop: insets.top + space.md }]}>
      <StatusBar style="light" />
      {onBack && <BackButton onPress={onBack} />}
      <View style={styles.titleBlock}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function BackButton({ onPress, floating }: { onPress: () => void; floating?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel="뒤로 가기"
      style={({ pressed }) => [
        styles.back,
        floating && styles.backFloating,
        pressed && { opacity: 0.6 },
      ]}
    >
      <Text style={styles.backIcon}>‹</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.md + 2,
  },
  titleBlock: { flex: 1 },
  eyebrow: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 1,
  },
  title: { color: colors.textOnDark, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  backFloating: { backgroundColor: 'rgba(15,23,42,0.38)' },
  backIcon: { color: colors.textOnDark, fontSize: 28, lineHeight: 30, fontWeight: '500', marginTop: -2 },
});
