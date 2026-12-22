import { Platform, type TextStyle, type ViewStyle } from 'react-native';

// 주요 행동과 별점은 녹색으로 강조하고 일반 배경과 유리 표면은 무채색으로 유지한다.
export const colors = {
  brand: '#075B43',
  brandOnDark: '#8DE8B9',
  mapVisited: '#727774',
  text: '#141414',
  textSecondary: '#454545',
  textMuted: '#646464',
  textDisabled: '#767676',
  textOnDark: '#ffffff',
  textOnDarkMuted: 'rgba(255,255,255,0.82)',
  bg: '#f5f5f5',
  surface: '#ffffff',
  surfaceMuted: '#f2f2f2',
  border: '#e4e4e4',
  borderStrong: '#c9c9c9',
  scrim: 'rgba(0,0,0,0.46)',
} as const;

export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 12,
  md: 16,
  lg: 24,
  xl: 28,
  sheet: 32,
  pill: 999,
} as const;

export const type = {
  display: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: colors.text },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, color: colors.text },
  headline: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  body: { fontSize: 14, fontWeight: '500', lineHeight: 21, color: colors.textSecondary },
  bodyStrong: { fontSize: 14, fontWeight: '700', color: colors.text },
  caption: { fontSize: 12, fontWeight: '500', lineHeight: 17, color: colors.textMuted },
  micro: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2, color: colors.textMuted },
  stat: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3, color: colors.text },
} satisfies Record<string, TextStyle>;

function shadow(y: number, blur: number, opacity: number, elevation: number): ViewStyle {
  return Platform.select<ViewStyle>({
    android: { elevation },
    default: {
      shadowColor: colors.text,
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur,
    },
  });
}

export const shadows = {
  card: shadow(5, 14, 0.055, 1),
  raised: shadow(8, 20, 0.12, 6),
  bar: shadow(6, 18, 0.16, 6),
} as const;

export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 } as const;
