import { useEffect, useState } from 'react';
import { fetchJeonjuSpots } from '../api/tourApi';
import jeonjuSpots from '../data/jeonjuSpots';

// 페이지를 오갈 때마다 다시 요청하지 않도록 세션 동안 결과를 모듈 단위로 캐시합니다.
let cached = null; // { spots, source }
let inflight = null;

function loadSpots() {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = fetchJeonjuSpots()
      .then((apiSpots) =>
        Array.isArray(apiSpots) && apiSpots.length > 0
          ? { spots: apiSpots, source: 'api' }
          : { spots: jeonjuSpots, source: 'mock' }, // 서버 주소 없음 또는 빈 응답
      )
      .catch((err) => {
        if (import.meta.env.DEV) console.warn('[TourAPI] Falling back to mock data:', err?.message);
        return { spots: jeonjuSpots, source: 'mock' };
      })
      .then((result) => {
        cached = result;
        inflight = null;
        return result;
      });
  }
  return inflight;
}

/** 테스트용 캐시 초기화 */
export function resetJeonjuSpotsCache() {
  cached = null;
  inflight = null;
}

/**
 * 전주 관광지 목록. 백엔드(TourAPI) 응답이 있으면 실데이터, 실패·타임아웃·미설정이면 내장 데이터.
 * @returns {{ spots: Array, loading: boolean, source: 'api'|'mock'|'loading' }}
 */
export function useJeonjuSpots() {
  const [state, setState] = useState(() => cached ?? { spots: [], source: 'loading' });

  useEffect(() => {
    if (cached) return undefined;
    let active = true;
    loadSpots().then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, []);

  return { spots: state.spots, loading: state.source === 'loading', source: state.source };
}
