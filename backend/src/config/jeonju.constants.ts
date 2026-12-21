// 한국관광공사 TourAPI(KorService2) 법정동 코드 - 전북특별자치도(52) / 전주시 완산구(111)·덕진구(113)
// 예전 지역코드(areaCode 37, sigunguCode 12)는 2026년 말 기준 일부 항목에만 남아 있어
// 관광지는 2곳, 축제는 0건만 조회된다. 법정동 코드로 조회해야 전주 전체가 나온다.
export const JEONJU_LDONG_REGN_CODE = '52';
export const JEONJU_LDONG_SIGNGU_CODES = ['111', '113'];

// contentTypeId: 12=관광지, 14=문화시설
export const DEFAULT_CONTENT_TYPE_IDS = ['12', '14'];

/** TourAPI(KorService2) 관광타입 ID: 관광지·문화시설·축제공연행사·여행코스·레포츠·숙박·쇼핑·음식점 */
export const KNOWN_CONTENT_TYPE_IDS = ['12', '14', '15', '25', '28', '32', '38', '39'];
export const MAX_CONTENT_TYPES = 8;

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 50;
