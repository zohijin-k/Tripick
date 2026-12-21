import React, { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius } from '../../theme';

const nativeGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
const canBlur = Platform.OS !== 'android' || Platform.Version >= 31;
const Opaque = createContext(false);

export function GlassProvider({ children }: React.PropsWithChildren) {
  const [opaque, setOpaque] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOpaque);
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setOpaque);
    return () => sub.remove();
  }, []);
  return <Opaque.Provider value={opaque}>{children}</Opaque.Provider>;
}

export function Screen({ children, photoHeader }: React.PropsWithChildren<{ photoHeader?: boolean }>) {
  const { top } = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={['#ececec', '#f6f6f6', '#fafafa', '#eaeaea']}
      locations={[0, 0.29, 0.68, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={styles.screen}
    >
      <StatusBar style={photoHeader ? 'light' : 'dark'} />
      {children}
      {photoHeader && top > 0 && (
        <LinearGradient
          pointerEvents="none"
          colors={['#0000008f', '#00000066', '#00000000']}
          locations={[0, 0.6, 1]}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top + 10 }}
        />
      )}
    </LinearGradient>
  );
}

// 실시간 굴절·블러는 사진 위 조작부와 고정 바에만 사용한다.
// 스크롤 목록에서는 반투명 면과 빛 테두리만 그려 항목마다 배경을 다시 캡처하지 않는다.
export function Glass({
  live,
  dark,
  curve = radius.lg,
  children,
  style,
  ...props
}: ViewProps & {
  live?: boolean;
  dark?: boolean;
  curve?: number;
}) {
  const opaque = useContext(Opaque);
  const effect = live && !opaque && (nativeGlass || canBlur);
  const shape = { borderRadius: curve };
  const tint = dark ? '#101010cc' : '#ffffffd9';
  const solid = dark ? colors.text : colors.surface;
  const sheen = dark ? '#1010105c' : '#ffffff66';
  return (
    <View {...props} style={[styles.stack, shape, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, shape]}>
        {effect &&
          (nativeGlass ? (
            <GlassView style={[StyleSheet.absoluteFill, shape]} colorScheme={dark ? 'dark' : 'light'} />
          ) : (
            <BlurView
              style={StyleSheet.absoluteFill}
              intensity={58}
              tint={dark ? 'dark' : 'light'}
              experimentalBlurMethod="dimezisBlurView"
            />
          ))}
        <LinearGradient
          style={[
            StyleSheet.absoluteFill,
            styles.rim,
            shape,
            dark && styles.darkRim,
            {
              backgroundColor: opaque ? solid : effect ? sheen : tint,
            },
          ]}
          colors={dark ? ['#ffffff26', '#ffffff03', '#ffffff12'] : ['#ffffff70', '#ffffff03', '#ededed2b']}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
        />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  stack: { zIndex: 0 },
  clip: { overflow: 'hidden', zIndex: -1 },
  rim: { borderWidth: 1, borderColor: '#ffffffdd', borderBottomColor: '#ffffff77' },
  darkRim: { borderColor: '#ffffff45', borderTopColor: '#ffffff88' },
});
