/** 앱에 내려주는 전주 축제·행사 정보 */
export interface JeonjuFestival {
  id: string;
  title: string;
  /** YYYYMMDD */
  startDate: string;
  /** YYYYMMDD */
  endDate: string;
  address: string;
  imageUrl: string | null;
  lat: number | null;
  lng: number | null;
  /** 오늘 기준 진행 중 여부 */
  isOngoing: boolean;
  /** 이미 끝난 행사 (진행·예정 행사가 없을 때만 내려간다. 제목에도 '지난 행사 · '가 붙는다) */
  isEnded: boolean;
}

/** TourAPI searchFestival2 원본 item */
export interface TourApiFestivalRawItem {
  contentid: string;
  title?: string;
  eventstartdate?: string;
  eventenddate?: string;
  addr1?: string;
  firstimage?: string;
  firstimage2?: string;
  mapx?: string;
  mapy?: string;
}
