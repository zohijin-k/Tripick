const KAKAO_KEY = import.meta.env.VITE_KAKAO_MAP_KEY?.trim() ?? '';
const KAKAO_SDK_TIMEOUT_MS = 8000;

// ─── Module-level SDK state (persists across re-mounts / StrictMode cycles) ───
let sdkPhase = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
const waiters = [];

function flush(phase) {
  waiters.splice(0).forEach(({ resolve, reject }) =>
    phase === 'ready' ? resolve() : reject(new Error('Kakao Maps SDK load failed')),
  );
}

function settle(phase) {
  if (sdkPhase === 'ready' || sdkPhase === 'error') return;
  sdkPhase = phase;
  flush(phase);
}

export const getSdkPhase = () => sdkPhase;

export function loadKakaoSdk() {
  return new Promise((resolve, reject) => {
    if (sdkPhase === 'ready') {
      resolve();
      return;
    }
    if (sdkPhase === 'error') {
      reject(new Error('Kakao Maps SDK load failed'));
      return;
    }

    waiters.push({ resolve, reject });
    if (sdkPhase === 'loading') return;

    // Already injected on a previous navigation (SPA)
    if (window.kakao?.maps?.Map) {
      settle('ready');
      return;
    }

    sdkPhase = 'loading';
    // 네트워크가 느리거나 도메인 미등록으로 SDK가 응답하지 않으면 미리보기 지도로 전환합니다.
    const timer = setTimeout(() => settle('error'), KAKAO_SDK_TIMEOUT_MS);
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_KEY)}&autoload=false`;
    script.async = true;
    script.onload = () => {
      try {
        window.kakao.maps.load(() => {
          clearTimeout(timer);
          settle('ready');
        });
      } catch {
        clearTimeout(timer);
        settle('error');
      }
    };
    script.onerror = () => {
      clearTimeout(timer);
      settle('error');
    };
    document.head.appendChild(script);
  });
}
