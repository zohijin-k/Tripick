import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, space } from '../../theme';
import { PressableScale } from './PressableScale';

interface ButtonProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  color?: string;
  variant?: 'solid' | 'outline' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

export function Button({
  title,
  subtitle,
  onPress,
  color = colors.brand,
  variant = 'solid',
  loading,
  disabled,
  style,
  accessibilityHint,
}: ButtonProps) {
  const solid = variant === 'solid';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: !!loading }}
      style={[
        styles.base,
        solid && { backgroundColor: color },
        variant === 'outline' && { borderWidth: 1.5, borderColor: color, backgroundColor: colors.surface },
        variant === 'ghost' && styles.ghost,
        subtitle ? styles.tall : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={solid ? colors.textOnDark : color} />
      ) : (
        <>
          <Text style={[styles.title, { color: solid ? colors.textOnDark : color }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: solid ? colors.textOnDarkMuted : colors.textMuted }]}>{subtitle}</Text>
          ) : null}
        </>
      )}
    </PressableScale>
  );
}

/** 화면 하단 고정 액션 영역 — 홈 인디케이터(제스처 바) 높이만큼 아래 여백을 둔다 */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.md) + space.xs }]}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  tall: { minHeight: 60 },
  ghost: { minHeight: 40, paddingVertical: space.sm },
  title: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  bar: {
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadows.bar,
  },
});
