import type { Course, Spot } from '../types/course';

/**
 * 시드(예시) 코스 대표 사진.
 * 한국관광공사 TourAPI가 제공하는 공개 이미지(tong.visitkorea.or.kr)를 사용한다.
 * 유저가 직접 만든 코스는 course.imageUrl(갤러리에서 선택)이 우선한다.
 */
const SEED_COURSE_IMAGES: Record<string, string> = {
  // 전주 야경 (팀 큐레이션 이미지 — 레포 호스팅)
  'jeonju-night-walk':
    'https://raw.githubusercontent.com/zohijin-k/tripick/main/docs/course-images/night.jpg',
  // 객사길
  'gaekridan-cafe':
    'https://tong.visitkorea.or.kr/cms/resource/59/3351559_image2_1.jpg',
  // 서학동사진미술관
  'seohak-art':
    'https://tong.visitkorea.or.kr/cms/resource/98/3536998_image2_1.jpg',
  // 남천교 청연루
  'hanok-bypass':
    'https://tong.visitkorea.or.kr/cms/resource/64/3422464_image2_1.jpg',
  // 전주 남부시장
  'nambu-market-youth':
    'https://tong.visitkorea.or.kr/cms/resource/35/3428535_image2_1.jpg',
  // 덕진공원 연화정 야경 (팀 큐레이션 이미지 — 레포 호스팅)
  'deokjin-lake':
    'https://raw.githubusercontent.com/zohijin-k/tripick/main/docs/course-images/deokjin.jpg',
  // 새벽 콩나물국밥 로드 — 전주 남부시장 (TourAPI)
  // TODO(지니): 전주 가면 실제 국밥 사진 찍어서 docs/course-images/gukbap.jpg로 교체 추천
  'jeonju-gukbap-road':
    'https://tong.visitkorea.or.kr/cms/resource/35/3428535_image2_1.jpg',
  // 전주 가맥 골목 투어 — 전주 동문예술거리(현무2길, 가맥거리 옆) (TourAPI)
  'jeonju-gamek-tour':
    'https://tong.visitkorea.or.kr/cms/resource/99/3537099_image2_1.jpg',
};

/** 서버 시드 데이터는 id가 다를 수 있어 제목 키워드로도 매칭한다. */
const TITLE_FALLBACKS: Array<[keyword: string, url: string]> = [
  ['야경', SEED_COURSE_IMAGES['jeonju-night-walk']],
  ['객리단길', SEED_COURSE_IMAGES['gaekridan-cafe']],
  ['서학동', SEED_COURSE_IMAGES['seohak-art']],
  ['한옥마을', SEED_COURSE_IMAGES['hanok-bypass']],
  ['남부시장', SEED_COURSE_IMAGES['nambu-market-youth']],
  ['덕진공원', SEED_COURSE_IMAGES['deokjin-lake']],
  ['국밥', SEED_COURSE_IMAGES['jeonju-gukbap-road']],
  ['가맥', SEED_COURSE_IMAGES['jeonju-gamek-tour']],
];

const THEME_IMAGES: Record<string, string> = {
  야경: SEED_COURSE_IMAGES['jeonju-night-walk'],
  자연: SEED_COURSE_IMAGES['deokjin-lake'],
  감성: SEED_COURSE_IMAGES['gaekridan-cafe'],
  카페: SEED_COURSE_IMAGES['gaekridan-cafe'],
  예술: SEED_COURSE_IMAGES['seohak-art'],
  로컬: SEED_COURSE_IMAGES['seohak-art'],
  역사: SEED_COURSE_IMAGES['hanok-bypass'],
  시장: SEED_COURSE_IMAGES['nambu-market-youth'],
  음식: SEED_COURSE_IMAGES['nambu-market-youth'],
  먹거리: SEED_COURSE_IMAGES['nambu-market-youth'],
};

export const NIGHT_IMAGE = SEED_COURSE_IMAGES['jeonju-night-walk'];
export const LAKE_IMAGE = SEED_COURSE_IMAGES['deokjin-lake'];

/** 직접 고른 표지를 우선하고, 사용자 코스는 제목이 바뀌어도 같은 장소 사진을 유지한다. */
export function getCourseImage(
  course: Pick<Course, 'id' | 'title'> & { theme?: string; imageUrl?: string; spots?: Spot[] },
): string | undefined {
  if (course.imageUrl) return course.imageUrl;
  if (SEED_COURSE_IMAGES[course.id]) return SEED_COURSE_IMAGES[course.id];
  const photo = course.spots?.find((spot) => spot.imageUrl)?.imageUrl;
  if (photo) return photo;
  const theme = course.spots?.length && course.theme ? THEME_IMAGES[course.theme] : undefined;
  if (theme && course.id.startsWith('smart-')) return theme;
  const byTitle = TITLE_FALLBACKS.find(([keyword]) => course.title.includes(keyword));
  return byTitle?.[1] || theme;
}
