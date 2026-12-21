import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, space, type } from '../../theme';
import { Card } from './primitives';
import { PressableScale } from './PressableScale';

const icons: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  감성: 'camera-outline',
  역사: 'library-outline',
  야경: 'moon-outline',
  먹거리: 'restaurant-outline',
  자연: 'leaf-outline',
  로컬: 'map-outline',
  도보: 'walk-outline',
  대중교통: 'bus-outline',
  자전거: 'bicycle-outline',
};

interface Props<T extends string> {
  title: string;
  options: readonly T[];
  selected: string | null;
  onSelect: (value: T) => void;
  hint?: (value: T) => string;
  step?: number;
}

export function ChoiceGroup<T extends string>({ title, options, selected, onSelect, hint, step }: Props<T>) {
  return (
    <Card>
      <View style={styles.heading}>
        {step && <Text style={styles.step}>0{step}</Text>}
        <Text style={type.headline} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {options.map((value) => {
          const active = value === selected;
          const color = active ? colors.text : colors.textSecondary;
          return (
            <PressableScale
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={hint ? `${value}, ${hint(value)}` : value}
              style={[styles.choice, active && styles.active]}
              onPress={() => {
                if (!active) onSelect(value);
              }}
            >
              {active && icons[value] && <Ionicons name="checkmark-circle" color={colors.text} size={15} style={styles.check} />}
              {icons[value] && <Ionicons name={icons[value]} color={color} size={21} />}
              <Text style={[styles.label, { color }]}>{value}</Text>
              {hint && <Text style={[styles.hint, { color }]}>{hint(value)}</Text>}
            </PressableScale>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  step: { ...type.bodyStrong, color: colors.textMuted, fontWeight: '900' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    flexBasis: '29%',
    flexGrow: 1,
    minHeight: 58,
    paddingHorizontal: 3,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderColor: colors.border,
    borderWidth: 1,
  },
  check: { position: 'absolute', top: 3, right: 3 },
  active: { backgroundColor: colors.surface, borderColor: colors.text, borderWidth: 1.5 },
  label: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  hint: { fontSize: 11, fontWeight: '500', textAlign: 'center' },
});
