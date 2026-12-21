import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Keyboard, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, shadows, space } from '../theme';
import { Glass } from './ui/Glass';
import { PressableScale } from './ui/PressableScale';

const items = [
  { key: 'explore', label: '둘러보기', icon: 'compass' },
  { key: 'create', label: '코스 만들기', icon: 'add-circle' },
  { key: 'mine', label: '내 코스', icon: 'map' },
] as const;

type Action = (typeof items)[number]['key'];

export function HomeDock({ mine, onSelect }: { mine: boolean; onSelect: (action: Action) => void }) {
  const { bottom } = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const [typing, setTyping] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const position = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    return () => {
      show.remove();
      hide.remove();
      motion.remove();
    };
  }, []);
  useEffect(() => {
    const target = mine ? 1 : 0;
    if (reduceMotion) {
      position.setValue(target);
      return;
    }
    const animation = Animated.spring(position, {
      toValue: target,
      damping: 22,
      stiffness: 230,
      mass: 0.85,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [mine, position, reduceMotion]);

  if (typing) return null;
  const itemWidth = Math.max(0, width - 12) / items.length;
  return (
    <View style={[styles.wrap, { bottom: Math.max(bottom, space.lg) }]} pointerEvents="box-none">
      <Glass live curve={36} style={styles.dock} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.active,
            {
              width: itemWidth,
              transform: [
                { translateX: Animated.multiply(position, 2 * itemWidth) },
                { scaleX: position.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.25, 1], extrapolate: 'clamp' }) },
              ],
            },
          ]}
        />
        {items.map(({ key, label, icon }) => {
          const active = key === (mine ? 'mine' : 'explore');
          const color = active ? colors.brand : colors.text;
          return (
            <PressableScale
              key={key}
              accessibilityLabel={label}
              accessibilityState={{ selected: active }}
              style={styles.item}
              onPress={() => onSelect(key)}
            >
              <Ionicons name={active ? icon : `${icon}-outline`} color={color} size={24} />
              <Text style={[styles.label, { color }]}>{label}</Text>
            </PressableScale>
          );
        })}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.xl, right: space.xl, alignItems: 'center' },
  dock: { width: '100%', maxWidth: 380, padding: 6, flexDirection: 'row', ...shadows.bar },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 56, paddingVertical: 5 },
  active: {
    position: 'absolute',
    left: 6,
    top: 6,
    bottom: 6,
    backgroundColor: '#ffffffed',
    borderRadius: 30,
    borderColor: '#ffffff88',
    borderWidth: 1,
  },
  label: { fontSize: 12, fontWeight: '700' },
});
