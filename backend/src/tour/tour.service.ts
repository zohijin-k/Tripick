import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import {
  DEFAULT_CONTENT_TYPE_IDS,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  JEONJU_LDONG_REGN_CODE,
  JEONJU_LDONG_SIGNGU_CODES,
} from '../config/jeonju.constants';
import { GetJeonjuSpotsQueryDto } from './dto/get-jeonju-spots-query.dto';
import type { TourApiRawItem, TourApiResponse, TourSpot } from './interfaces/tour-spot.interface';
import type { JeonjuFestival, TourApiFestivalRawItem } from './interfaces/festival.interface';
import { normalizeTourSpot } from './mappers/tour-spot.mapper';
import { TtlCache } from '../common/cache/ttl-cache';

const HOUR_MS = 60 * 60 * 1000;
/** 관광지 목록은 자주 바뀌지 않으므로 6시간, 축제는 1시간 캐시한다. */
const SPOTS_CACHE_TTL_MS = 6 * HOUR_MS;
const FESTIVALS_CACHE_TTL_MS = HOUR_MS;
const FESTIVALS_CACHE_KEY = 'festivals:jeonju';
/** 전북 1년치 축제는 수백 건이라 100건씩 최대 5페이지까지 읽는다. */
const FESTIVAL_PAGE_SIZE = 100;
const FESTIVAL_MAX_PAGES = 5;

export interface JeonjuSpotsResult {
  source: 'tourapi';
  count: number;
  spots: TourSpot[];
}

export interface JeonjuFestivalsResult {
  source: 'tourapi';
  count: number;
  festivals: JeonjuFestival[];
}

/** TourAPI 키 미설정 또는 외부 API 호출 실패를 나타내는 에러. 컨트롤러에서 503으로 변환한다. */
export class TourApiUnavailableError extends Error {}

const KST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 축제 날짜는 한국 날짜 기준이다. 서버(UTC)의 날짜를 쓰면 오전 9시까지 어제로 계산된다. */
export function formatYyyymmdd(date: Date): string {
  return KST_DATE.format(date).replace(/-/g, '');
}

const MAX_FESTIVALS = 10;
/** 진행·예정 행사가 없을 때 대신 보여주는 지난 행사임을 제목에 표시한다 (앱 카드는 연도 없이 월.일만 보여준다). */
export const ENDED_FESTIVAL_PREFIX = '지난 행사 · ';

/**
 * 축제 원본을 오늘(YYYYMMDD) 기준으로 거르고 정렬한다.
 * - 끝나지 않은 전주 행사: 진행 중 우선·시작일 순, 최대 10개
 * - 그런 행사가 하나도 없으면(비수기) 최근에 끝난 전주 행사를 종료일 역순으로 보여주되,
 *   제목 앞에 '지난 행사 · '를 붙여 지금 열리는 행사로 오해하지 않게 한다.
 */
export function toJeonjuFestivals(items: TourApiFestivalRawItem[], today: string): JeonjuFestival[] {
  const jeonju = items
    .filter((item) => item?.contentid && item.title && item.eventenddate)
    .filter((item) => (item.addr1 ?? '').includes('전주') || (item.title ?? '').includes('전주'))
    .map((item) => {
      const lat = parseFloat(item.mapy ?? '');
      const lng = parseFloat(item.mapx ?? '');
      const startDate = item.eventstartdate ?? '';
      const endDate = item.eventenddate ?? '';
      return {
        id: String(item.contentid),
        title: item.title!.trim(),
        startDate,
        endDate,
        address: item.addr1?.trim() ?? '',
        imageUrl: item.firstimage || item.firstimage2 || null,
        lat: Number.isNaN(lat) ? null : lat,
        lng: Number.isNaN(lng) ? null : lng,
        isOngoing: startDate <= today && today <= endDate,
        isEnded: endDate < today,
      };
    });

  const current = jeonju
    .filter((festival) => !festival.isEnded)
    .sort((a, b) => {
      // 진행 중 우선, 그다음 시작일 순
      if (a.isOngoing !== b.isOngoing) return a.isOngoing ? -1 : 1;
      return a.startDate.localeCompare(b.startDate);
    });
  if (current.length > 0) return current.slice(0, MAX_FESTIVALS);

  return jeonju
    .filter((festival) => festival.isEnded)
    .sort((a, b) => b.endDate.localeCompare(a.endDate))
    .slice(0, MAX_FESTIVALS)
    .map((festival) => ({ ...festival, title: `${ENDED_FESTIVAL_PREFIX}${festival.title}` }));
}

@Injectable()
export class TourService {
  private readonly logger = new Logger(TourService.name);
  // 만료된 값도 남겨 두었다가 TourAPI가 실패하면 마지막 정상 응답을 대신 내려준다.
  private readonly spotsCache = new TtlCache<JeonjuSpotsResult>(SPOTS_CACHE_TTL_MS, 200);
  private readonly festivalsCache = new TtlCache<TourApiFestivalRawItem[]>(FESTIVALS_CACHE_TTL_MS, 4);
  /** 같은 키의 동시 요청은 TourAPI를 한 번만 호출한다. */
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {}

  async getJeonjuSpots(query: GetJeonjuSpotsQueryDto): Promise<JeonjuSpotsResult> {
    const contentTypeIds = query.contentTypes?.length ? query.contentTypes : DEFAULT_CONTENT_TYPE_IDS;
    const page = query.page ?? DEFAULT_PAGE;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const key = `spots:${contentTypeIds.join(',')}:${page}:${pageSize}`;

    const cached = this.spotsCache.get(key);
    if (cached) return cached;

    return this.dedupe(key, async () => {
      let loaded: { result: JeonjuSpotsResult; complete: boolean };
      try {
        loaded = await this.loadJeonjuSpots(contentTypeIds, page, pageSize);
      } catch (error) {
        const stale = this.spotsCache.getStale(key);
        if (stale && error instanceof TourApiUnavailableError) {
          this.logger.warn(`TourAPI 관광지 조회 실패 → 캐시된 이전 응답 사용 (${key})`);
          return stale;
        }
        throw error;
      }
      if (loaded.complete) {
        this.spotsCache.set(key, loaded.result);
        return loaded.result;
      }
      // 일부 타입만 실패했다면 이전의 온전한 응답이 더 낫다. 없으면 부분 결과를 캐시 없이 내려준다.
      return this.spotsCache.getStale(key) ?? loaded.result;
    });
  }

  private async loadJeonjuSpots(
    contentTypeIds: string[],
    page: number,
    pageSize: number,
  ): Promise<{ result: JeonjuSpotsResult; complete: boolean }> {
    const apiKey = this.configService.get<string>('tourApi.key');
    if (!apiKey) {
      throw new TourApiUnavailableError('TOUR_API_KEY가 설정되지 않았습니다.');
    }

    // 전주는 완산구·덕진구 두 법정동 시군구로 나뉘어 있어 타입마다 두 구를 함께 조회한다.
    const requests = contentTypeIds.flatMap((contentTypeId) =>
      JEONJU_LDONG_SIGNGU_CODES.map((signguCode) => ({ contentTypeId, signguCode })),
    );
    const results = await Promise.allSettled(
      requests.map(({ contentTypeId, signguCode }) =>
        this.fetchAreaList(apiKey, contentTypeId, signguCode, page, pageSize),
      ),
    );

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<TourApiRawItem[]> => r.status === 'fulfilled',
    );

    if (fulfilled.length === 0) {
      const firstRejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      const reason = firstRejected?.reason instanceof Error ? firstRejected.reason.message : 'unknown error';
      this.logger.error(`TourAPI 조회 실패: ${reason}`);
      throw new TourApiUnavailableError('TourAPI 조회에 실패했습니다.');
    }

    const allItems = fulfilled.flatMap((r) => r.value);
    const seen = new Set<string>();
    const spots: TourSpot[] = [];
    for (const item of allItems) {
      if (!item.contentid || seen.has(item.contentid)) continue;
      seen.add(item.contentid);
      const spot = normalizeTourSpot(item);
      if (spot) spots.push(spot);
    }

    return {
      result: { source: 'tourapi', count: spots.length, spots },
      complete: fulfilled.length === results.length,
    };
  }

  /**
   * 전주에서 진행 중이거나 예정인 축제·행사 조회 (TourAPI searchFestival2).
   * 최근 1년 내 시작한 행사까지 조회한다. 진행·예정 행사가 없으면 최근 지난 행사를 표시와 함께 보여준다.
   */
  async getJeonjuFestivals(): Promise<JeonjuFestivalsResult> {
    const items = await this.getFestivalItems();
    const today = formatYyyymmdd(new Date());
    // 날짜 필터는 캐시 이후에 적용해, 캐시가 하루를 넘겨도 진행 여부가 오늘 기준으로 계산되게 한다.
    const festivals = toJeonjuFestivals(items, today);
    return { source: 'tourapi', count: festivals.length, festivals };
  }

  private async getFestivalItems(): Promise<TourApiFestivalRawItem[]> {
    const cached = this.festivalsCache.get(FESTIVALS_CACHE_KEY);
    if (cached) return cached;
    return this.dedupe(FESTIVALS_CACHE_KEY, async () => {
      try {
        const items = await this.fetchFestivalItems();
        this.festivalsCache.set(FESTIVALS_CACHE_KEY, items);
        return items;
      } catch (error) {
        const stale = this.festivalsCache.getStale(FESTIVALS_CACHE_KEY);
        if (stale && error instanceof TourApiUnavailableError) {
          this.logger.warn('TourAPI 축제 조회 실패 → 캐시된 이전 응답 사용');
          return stale;
        }
        throw error;
      }
    });
  }

  /**
   * 전주에서 진행 중이거나 예정인 축제·행사 원본 조회 (TourAPI searchFestival2).
   * 최근 1년 내 시작한 행사까지, 여러 페이지를 모두 읽는다.
   */
  private async fetchFestivalItems(): Promise<TourApiFestivalRawItem[]> {
    const apiKey = this.configService.get<string>('tourApi.key');
    if (!apiKey) {
      throw new TourApiUnavailableError('TOUR_API_KEY가 설정되지 않았습니다.');
    }

    const baseUrl = this.configService.get<string>('tourApi.baseUrl');
    // 장기 진행 행사와 비수기용 '지난 행사'까지 포함되도록 1년 전 시작 행사부터 조회
    const from = formatYyyymmdd(new Date(Date.now() - 365 * 24 * 60 * 60 * 1000));

    // 시군구 코드로 좁히면 등록 코드가 다른 축제가 누락될 수 있어
    // 전북 전체(법정동 52)로 조회한 뒤 주소·제목으로 '전주'를 필터링한다.
    const items: TourApiFestivalRawItem[] = [];
    for (let pageNo = 1; pageNo <= FESTIVAL_MAX_PAGES; pageNo += 1) {
      const params = {
        numOfRows: FESTIVAL_PAGE_SIZE,
        pageNo,
        MobileOS: 'ETC',
        MobileApp: 'TRIPICK',
        _type: 'json',
        lDongRegnCd: JEONJU_LDONG_REGN_CODE,
        eventStartDate: from,
        serviceKey: apiKey,
      };

      let response;
      try {
        response = await firstValueFrom(
          this.httpService.get<TourApiResponse<TourApiFestivalRawItem>>(`${baseUrl}/searchFestival2`, { params }),
        );
      } catch {
        this.logger.error('TourAPI 축제 조회 실패');
        throw new TourApiUnavailableError('TourAPI 축제 조회에 실패했습니다.');
      }

      const header = response.data?.response?.header;
      if (!header || header.resultCode !== '0000') {
        throw new TourApiUnavailableError(`TourAPI 축제 오류 응답 (resultCode=${header?.resultCode ?? 'unknown'})`);
      }

      const body = response.data?.response?.body;
      const rawItems = body?.items?.item;
      const pageItems = !rawItems ? [] : Array.isArray(rawItems) ? rawItems : [rawItems];
      items.push(...pageItems);

      const totalCount = Number(body?.totalCount ?? 0);
      if (pageItems.length < FESTIVAL_PAGE_SIZE || items.length >= totalCount) break;
    }
    return items;
  }

  private dedupe<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const promise = load().finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  private async fetchAreaList(
    apiKey: string,
    contentTypeId: string,
    signguCode: string,
    page: number,
    pageSize: number,
  ): Promise<TourApiRawItem[]> {
    const baseUrl = this.configService.get<string>('tourApi.baseUrl');

    // serviceKey는 axios의 params 직렬화가 자동으로 1회 인코딩한다 — 여기서는
    // "일반 인증키 (Decoding)"을 그대로 전달해야 하며, 이미 인코딩된 키를 넣으면 이중 인코딩으로 실패한다.
    const params = {
      numOfRows: pageSize,
      pageNo: page,
      MobileOS: 'ETC',
      MobileApp: 'TRIPICK',
      _type: 'json',
      lDongRegnCd: JEONJU_LDONG_REGN_CODE,
      lDongSignguCd: signguCode,
      contentTypeId,
      serviceKey: apiKey,
    };

    let response;
    try {
      response = await firstValueFrom(
        this.httpService.get<TourApiResponse<TourApiRawItem>>(`${baseUrl}/areaBasedList2`, { params }),
      );
    } catch {
      // 원본 axios 에러는 요청 URL(서비스키 포함)을 담고 있을 수 있으므로 그대로 노출하지 않는다.
      throw new Error(`TourAPI 요청 실패 (contentTypeId=${contentTypeId})`);
    }

    const header = response.data?.response?.header;
    if (!header || header.resultCode !== '0000') {
      throw new Error(`TourAPI 오류 응답 (contentTypeId=${contentTypeId}, resultCode=${header?.resultCode ?? 'unknown'})`);
    }

    const items = response.data?.response?.body?.items?.item;
    if (!items) return [];
    return Array.isArray(items) ? items : [items];
  }
}
