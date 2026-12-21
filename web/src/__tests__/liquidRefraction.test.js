import { describe, expect, test } from 'vitest';
import { buildDisplacementMap, supportsLiquidRefraction } from '../components/LiquidRefraction';

describe('liquid glass refraction', () => {
  test('변위 지도는 요소 크기에 맞춘 SVG data URI', () => {
    const url = buildDisplacementMap({ width: 368, height: 64, radius: 999, edge: 12 });
    expect(url.startsWith('data:image/svg+xml')).toBe(true);
    const svg = decodeURIComponent(url.split(',')[1]);
    expect(svg).toContain('width="368"');
    // 모서리 반경은 높이의 절반을 넘지 않음 (999px 알약 → 32)
    expect(svg).toContain('rx="32"');
    // 가운데는 중립 회색(변위 0)
    expect(svg).toContain('fill="#808080"');
  });

  test('Chromium이 아닌 환경에서는 굴절을 끄고 블러 유리만 사용', () => {
    expect(supportsLiquidRefraction()).toBe(false);
  });
});
