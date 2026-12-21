import { useEffect, useMemo, useRef, useState } from 'react';

export const LIQUID_FILTER_ID = 'tripick-liquid-glass';

/**
 * backdrop-filter에 SVG 필터(url)를 쓸 수 있는 곳은 Chromium 계열뿐입니다.
 * Safari·Firefox는 문법은 받아들이지만 배경을 그리지 못하므로, 브라우저를 확인해 켭니다.
 * 투명도 줄이기 설정을 켠 사용자에게는 적용하지 않습니다.
 */
export function supportsLiquidRefraction() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const brands = navigator.userAgentData?.brands;
  if (!Array.isArray(brands) || !brands.some((b) => b.brand === 'Chromium')) return false;
  if (window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches) return false;
  return typeof ResizeObserver === 'function';
}

/**
 * 가장자리에서만 배경을 안쪽으로 휘게 하는 변위 지도.
 * R = 가로 위치, G = 세로 위치, 가운데는 중립 회색(변위 0)이라 글자가 일그러지지 않습니다.
 */
export function buildDisplacementMap({ width, height, radius, edge }) {
  const r = Math.min(radius, height / 2, width / 2);
  const innerR = Math.max(r - edge, 0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<linearGradient id="x" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient>
<linearGradient id="y" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#0f0"/></linearGradient>
<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${edge / 2}"/></filter>
</defs>
<rect width="${width}" height="${height}" fill="#808080"/>
<rect width="${width}" height="${height}" rx="${r}" fill="url(#x)"/>
<rect width="${width}" height="${height}" rx="${r}" fill="url(#y)" style="mix-blend-mode:screen"/>
<rect x="${edge}" y="${edge}" width="${Math.max(width - edge * 2, 0)}" height="${Math.max(height - edge * 2, 0)}" rx="${innerR}" fill="#808080" filter="url(#b)"/>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const EDGE_PX = 12;
const STRENGTH = 26;

/** 부모 요소(유리 표면)에 맞춘 굴절 필터를 붙입니다. 지원하지 않으면 아무것도 그리지 않습니다. */
function LiquidRefraction() {
  const ref = useRef(null);
  const [enabled] = useState(supportsLiquidRefraction);
  const [size, setSize] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const host = ref.current?.parentElement;
    if (!host) return undefined;
    const measure = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (!width || !height) return;
      const radius = Number.parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0;
      setSize((prev) =>
        prev && prev.width === width && prev.height === height && prev.radius === radius
          ? prev
          : { width, height, radius },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [enabled]);

  const map = useMemo(() => (size ? buildDisplacementMap({ ...size, edge: EDGE_PX }) : null), [size]);

  // 필터가 만들어진 뒤에만 표면에 적용해, 빈 필터를 참조하는 순간이 없도록 합니다.
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || !map) return undefined;
    host.classList.add('liquid-glass--refract');
    return () => host.classList.remove('liquid-glass--refract');
  }, [map]);

  if (!enabled) return null;

  return (
    <svg ref={ref} className="liquid-glass__defs" aria-hidden="true" focusable="false" width="0" height="0">
      {map && size && (
        <filter
          id={LIQUID_FILTER_ID}
          x="0"
          y="0"
          width={size.width}
          height={size.height}
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={map}
            x="0"
            y="0"
            width={size.width}
            height={size.height}
            preserveAspectRatio="none"
            result="map"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale={-STRENGTH}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      )}
    </svg>
  );
}

export default LiquidRefraction;
