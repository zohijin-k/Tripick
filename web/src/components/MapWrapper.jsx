import CourseMap from './CourseMap';
import KakaoCourseMap from './KakaoCourseMap';

const KAKAO_KEY = import.meta.env.VITE_KAKAO_MAP_KEY?.trim() ?? '';
const useKakao = KAKAO_KEY.length > 0;

/**
 * VITE_KAKAO_MAP_KEY가 있으면 카카오맵, 없거나 SDK 로드 실패·타임아웃이면 미리보기 지도(CourseMap).
 */
function MapWrapper(props) {
  return useKakao ? <KakaoCourseMap {...props} /> : <CourseMap {...props} />;
}

export default MapWrapper;
