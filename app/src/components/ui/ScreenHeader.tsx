import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, space, type } from '../../theme';
import { Glass } from './Glass';
import { PressableScale } from './PressableScale';

interface Props {
  title: string;
  eyebrow?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}

export function ScreenHeader({ title, eyebrow, onBack, right }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      {onBack && <BackButton onPress={onBack} />}
      <View style={styles.titleBlock}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={type.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function BackButton({ onPress, floating }: { onPress: () => void; floating?: boolean }) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel="뒤로 가기">
      <Glass live={floating} curve={22} style={styles.back}>
        <Ionicons name="chevron-back" color={colors.text} size={23} />
      </Glass>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  titleBlock: { flex: 1 },
  eyebrow: { ...type.micro, color: colors.textMuted, marginBottom: 2 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
