import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadows, space } from '../../theme';

export type ToastTone = 'success' | 'info' | 'warning';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

/**
 * 화면 하단에 잠깐 떠오르는 알림.
 * 이전 구현은 setTimeout을 정리하지 않아 앞선 알림의 타이머가 새 알림을 일찍 지우고,
 * 화면을 떠난 뒤에도 setState가 호출됐다. 여기서는 타이머 하나만 유지하고 언마운트 시 정리한다.
 */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const show = useCallback((message: string, tone: ToastTone = 'success', durationMs = 2600) => {
    if (timer.current) clearTimeout(timer.current);
    seq.current += 1;
    setToast({ id: seq.current, message, tone });
    timer.current = setTimeout(() => setToast(null), durationMs);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return { toast, show };
}

const TONES: Record<ToastTone, { bg: string; icon: string }> = {
  success: { bg: colors.success, icon: '✓' },
  info: { bg: colors.navy, icon: 'i' },
  warning: { bg: colors.warning, icon: '!' },
};

export function Toast({ toast, bottom = 24 }: { toast: ToastState | null; bottom?: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  const [rendered, setRendered] = useState<ToastState | null>(toast);

  useEffect(() => {
    if (toast) {
      setRendered(toast);
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 7 }).start();
    } else {
      Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setRendered(null);
      });
    }
  }, [toast, anim]);

  if (!rendered) return null;
  const tone = TONES[rendered.tone];

  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[
          styles.toast,
          { backgroundColor: tone.bg },
          {
            opacity: anim,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
          },
        ]}
      >
        <View style={styles.icon}>
          <Text style={styles.iconText}>{tone.icon}</Text>
        </View>
        <Text style={styles.text} numberOfLines={2}>{rendered.message}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    borderRadius: radius.pill,
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.xl,
    maxWidth: '100%',
    ...shadows.raised,
  },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { color: colors.textOnDark, fontSize: 12, fontWeight: '900' },
  text: { flexShrink: 1, color: colors.textOnDark, fontSize: 13.5, fontWeight: '700' },
});
