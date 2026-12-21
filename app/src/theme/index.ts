/**
 * TRIPICK 디자인 토큰.
 *
 * 화면마다 흩어져 있던 hex·간격·그림자 값을 한곳에 모은다.
 * 텍스트 색은 WCAG AA(4.5:1) 대비를 기준으로 골랐다 — 흰 배경과 앱 배경(bg) 모두에서 통과.
 */
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const colors = {
  // ── 브랜드 ──
  navy: '#13315c',
  brand: '#0b7a5f', // 흰 글자 대비 5.3:1
  brandBright: '#10a37f', // 장식용 (텍스트 X)
  brandSoft: '#e7f4ef',
  brandBorder: '#bfe3d5',

  // ── 텍스트 ──
  text: '#13315c',
  textSecondary: '#4b5b6c',
  textMuted: '#5f7185',
  textDisabled: '#9aabbb',
  textOnDark: '#ffffff',
  textOnDarkMuted: 'rgba(255,255,255,0.82)',

  // ── 면 ──
  bg: '#f4f7f8',
  surface: '#ffffff',
  surfaceMuted: '#f1f5f7',
  border: '#e2e9ee',
  borderStrong: '#cfdbe3',
  scrim: 'rgba(15,23,42,0.5)',

  // ── 상태 ──
  success: '#047857',
  successSoft: '#ecfdf5',
  successBorder: '#a7f3d0',
  warning: '#92400e',
  warningSoft: '#fffbeb',
  warningBorder: '#fde68a',
  danger: '#b91c1c',
  dangerSoft: '#fef2f2',
  star: '#f59e0b',
  live: '#22c55e',
} as const;

/** 코스 테마별 포인트 색 — 모두 흰 글자 대비 4.5:1 이상 */
const THEME_ACCENTS: Record<string, string> = {
  야경: '#0f766e',
  카페: '#166534',
  감성: '#166534',
  예술: '#047857',
  로컬: '#15803d',
  시장: '#0f766e',
  자연: '#065f46',
  음식: '#b45309',
  먹거리: '#b45309',
  역사: '#1d4ed8',
};

export function accentFor(theme: string | null | undefined): string {
  return (theme && THEME_ACCENTS[theme]) || colors.brand;
}

/** `#rrggbb` + 0~1 알파 → `#rrggbbaa` */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  sheet: 24,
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
      shadowColor: colors.navy,
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur,
    },
  });
}

export const shadows = {
  card: shadow(2, 10, 0.06, 2),
  raised: shadow(8, 20, 0.12, 6),
  bar: shadow(-2, 12, 0.06, 10),
} as const;

export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 } as const;
