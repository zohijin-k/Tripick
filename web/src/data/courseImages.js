/**
 * 시드 코스 대표 사진. 앱(app/src/data/courseImages.ts)과 같은 사진을 씁니다.
 * 한국관광공사 TourAPI가 제공하는 공개 이미지(tong.visitkorea.or.kr)와 팀이 촬영한 사진(public/)입니다.
 * 서버 코스 응답에는 사진이 없으므로 id, 없으면 제목 키워드로 매칭합니다.
 */
const SEED_COURSE_IMAGES = {
  'jeonju-night-walk': '/night.jpg',
  'gaekridan-cafe': 'https://tong.visitkorea.or.kr/cms/resource/59/3351559_image2_1.jpg',
  'seohak-art': 'https://tong.visitkorea.or.kr/cms/resource/98/3536998_image2_1.jpg',
  'hanok-bypass': 'https://tong.visitkorea.or.kr/cms/resource/64/3422464_image2_1.jpg',
  'nambu-market-youth': 'https://tong.visitkorea.or.kr/cms/resource/35/3428535_image2_1.jpg',
  'deokjin-lake': '/deokjin.jpg',
  'jeonju-gukbap-road': 'https://tong.visitkorea.or.kr/cms/resource/35/3428535_image2_1.jpg',
  'jeonju-gamek-tour': 'https://tong.visitkorea.or.kr/cms/resource/99/3537099_image2_1.jpg',
};

const TITLE_FALLBACKS = [
  ['야경', SEED_COURSE_IMAGES['jeonju-night-walk']],
  ['객리단길', SEED_COURSE_IMAGES['gaekridan-cafe']],
  ['서학동', SEED_COURSE_IMAGES['seohak-art']],
  ['한옥마을', SEED_COURSE_IMAGES['hanok-bypass']],
  ['남부시장', SEED_COURSE_IMAGES['nambu-market-youth']],
  ['덕진공원', SEED_COURSE_IMAGES['deokjin-lake']],
  ['국밥', SEED_COURSE_IMAGES['jeonju-gukbap-road']],
  ['가맥', SEED_COURSE_IMAGES['jeonju-gamek-tour']],
];

const THEME_IMAGES = {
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

/** 직접 고른 사진과 코스에 포함된 장소 사진을 우선한다. */
export function courseImageFor(course) {
  if (course?.imageUrl && !course.imageUrl.startsWith('data:image/svg+xml')) return course.imageUrl;
  if (SEED_COURSE_IMAGES[course?.id]) return SEED_COURSE_IMAGES[course.id];
  const photo = course?.spots?.find((spot) => spot?.imageUrl)?.imageUrl;
  if (photo) return photo;
  const theme = course?.spots?.length ? THEME_IMAGES[course.theme] : undefined;
  if (theme && (course?.isUserCreated || course?.id?.startsWith('smart-'))) return theme;
  const byTitle = TITLE_FALLBACKS.find(([keyword]) => course?.title?.includes(keyword));
  return byTitle?.[1] || theme;
}
