import React, { useRef } from 'react';
import {
  Animated,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** 눌렀을 때 줄어드는 비율 (기본 0.97) */
  scaleTo?: number;
  children: React.ReactNode;
};

/**
 * 누르면 살짝 줄어드는 Pressable. TouchableOpacity의 투명도 깜빡임 대신
 * 물리적인 눌림감을 준다. 네이티브 드라이버로 돌아 JS 스레드를 막지 않는다.
 * style은 Pressable 자체에 붙으므로 flex·alignSelf 같은 레이아웃 속성이 그대로 동작한다.
 */
export function PressableScale({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  children,
  accessibilityRole = 'button',
  ...rest
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;

  const animate = (toValue: number) =>
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 40,
      bounciness: toValue === 1 ? 6 : 0,
    }).start();

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: !!disabled, ...rest.accessibilityState }}
      onPressIn={(e: GestureResponderEvent) => {
        animate(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        animate(1);
        onPressOut?.(e);
      }}
      style={[style, { transform: [{ scale }] }, disabled && { opacity: 0.55 }]}
    >
      {children}
    </AnimatedPressable>
  );
}
