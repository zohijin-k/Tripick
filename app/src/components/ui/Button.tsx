import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Glass } from './Glass';
import { colors, radius, shadows, space } from '../../theme';
import { PressableScale } from './PressableScale';

interface ButtonProps {
  title: string;
  subtitle?: string;
  onPress: () => void;
  color?: string;
  variant?: 'solid' | 'outline' | 'ghost';
  loading?: boolean;
  loadingTitle?: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

export function Button({
  title,
  subtitle,
  onPress,
  color,
  variant = 'solid',
  loading,
  loadingTitle = '처리 중…',
  icon,
  disabled,
  style,
  accessibilityHint,
}: ButtonProps) {
  const solid = variant === 'solid';
  const inactive = disabled && !loading;
  const tint = color ?? (solid ? colors.brand : colors.text);
  const foreground = inactive ? colors.textSecondary : solid ? colors.textOnDark : tint;
  const label = loading ? loadingTitle : title;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={subtitle && !loading ? `${title}, ${subtitle}` : label}
      accessibilityLiveRegion="polite"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: !!loading }}
      style={[
        styles.base,
        solid && { backgroundColor: inactive ? colors.border : tint },
        variant === 'outline' && {
          borderWidth: 1.5,
          borderColor: inactive ? colors.border : tint,
          backgroundColor: colors.surface,
        },
        variant === 'ghost' && styles.ghost,
        subtitle ? styles.tall : null,
        style,
      ]}
    >
      <View style={styles.label}>
        {loading ? (
          <ActivityIndicator size="small" color={foreground} />
        ) : icon && !inactive ? (
          <Ionicons name={icon} size={19} color={foreground} />
        ) : null}
        <Text style={[styles.title, { color: foreground }]}>{label}</Text>
      </View>
      {subtitle && !loading ? <Text style={[styles.subtitle, { color: foreground }]}>{subtitle}</Text> : null}
    </PressableScale>
  );
}

/** 화면 하단 고정 액션 영역 — 홈 인디케이터(제스처 바) 높이만큼 아래 여백을 둔다 */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingBottom: Math.max(insets.bottom, space.md) }}>
      <Glass live curve={32} style={styles.bar}>
        {children}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  tall: { minHeight: 60 },
  ghost: { minHeight: 44, paddingVertical: space.sm },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '800', letterSpacing: -0.2, textAlign: 'center' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  bar: {
    marginHorizontal: space.md,
    padding: 6,
    gap: 2,
    ...shadows.bar,
  },
});
