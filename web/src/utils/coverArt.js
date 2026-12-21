// 사진이 없는 코스용 장식 커버 (data URI SVG). 제목은 카드 위에 HTML로 올리므로 이미지에는 글자를 넣지 않습니다.

const encode = (svg) => `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s{2,}/g, ' ').trim())}`;

/** seed 문자열에 따라 경로 모양이 조금씩 달라지는 커버 */
export function coverArt(accent, subAccent, seed = '') {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  // 경로는 오른쪽 위에 둡니다. 카드의 배지(왼쪽 위)·제목(왼쪽 아래)과 겹치지 않게 하기 위함입니다.
  const y = (n) => 190 + ((h >>> (n * 3)) % 6) * 42;
  const pts = [700, 830, 960, 1090].map((x, i) => [x, y(i)]);
  const path = `M${pts.map(([x, py]) => `${x} ${py}`).join(' L')}`;
  return encode(`
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${accent}"/>
          <stop offset="100%" stop-color="${subAccent}"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#bg)"/>
      <circle cx="1010" cy="150" r="190" fill="rgba(255,255,255,0.12)"/>
      <circle cx="160" cy="700" r="230" fill="rgba(255,255,255,0.08)"/>
      <path d="${path}" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="9" stroke-dasharray="26 22" stroke-linecap="round" stroke-linejoin="round"/>
      ${pts.map(([x, py]) => `<circle cx="${x}" cy="${py}" r="16" fill="white" fill-opacity="0.92"/>`).join('')}
    </svg>
  `);
}
