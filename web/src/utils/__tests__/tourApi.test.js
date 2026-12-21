import { describe, expect, test } from 'vitest';
import { timeoutSignal, toHttps } from '../../api/tourApi';
import { toCourseSpot } from '../courseBuilder';

describe('tourApi helpers', () => {
  test('TourAPI http 이미지 URL을 https로 올린다', () => {
    expect(toHttps('http://tong.visitkorea.or.kr/a.jpg')).toBe('https://tong.visitkorea.or.kr/a.jpg');
    expect(toHttps('https://x/a.jpg')).toBe('https://x/a.jpg');
    expect(toHttps(undefined)).toBe('');
  });

  test('timeoutSignal은 AbortSignal을 돌려준다', () => {
    const signal = timeoutSignal(1000);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
  });
});

describe('toCourseSpot', () => {
  test('contentId·주소·이미지·카테고리를 보존한다', () => {
    const spot = toCourseSpot(
      { id: 'tour-1', name: '경기전', lat: 35.8, lng: 127.1, contentId: 126508, address: '전주시 완산구', imageUrl: 'https://img', category: '역사' },
      'user-1-0',
    );
    expect(spot).toEqual({
      id: 'user-1-0', name: '경기전', lat: 35.8, lng: 127.1, visited: false,
      contentId: '126508', address: '전주시 완산구', imageUrl: 'https://img', category: '역사',
    });
  });

  test('없는 필드는 추가하지 않는다', () => {
    expect(Object.keys(toCourseSpot({ name: 'a', lat: 1, lng: 2 }, 'x'))).toEqual(['id', 'name', 'lat', 'lng', 'visited']);
  });
});
