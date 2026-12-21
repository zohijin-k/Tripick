import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Course, Review } from '../types/course';

export interface BackendTourSpot {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string;
  imageUrl: string | null;
  contentId: string;
  contentTypeId: string;
}

interface JeonjuSpotsResponse {
  source: string;
  count: number;
  spots: BackendTourSpot[];
}

interface AuthResponse {
  accessToken: string;
}

export interface UserProfile {
  id?: string;
  email?: string;
  nickname: string;
  travelStyle: string | null;
  duration: string | null;
  transport: string | null;
}

export interface TraceResponse {
  visitedSpotIds: string[];
  completionRate: number;
  completedAt: string | null;
}

const TOKEN_KEY = 'tripick_backend_access_token';
const DEVICE_KEY = 'tripick_backend_device_id';
const ACCOUNT_DISABLED_KEY = 'tripick_backend_account_disabled';

function getBaseUrl(): string | null {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl || baseUrl.trim() === '') return null;
  return baseUrl.replace(/\/$/, '');
}

async function getDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_KEY);
  if (existing) return existing;
  const id = `rn-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await AsyncStorage.setItem(DEVICE_KEY, id);
  return id;
}

async function ensureToken(): Promise<string | null> {
  const baseUrl = getBaseUrl();
  if (!baseUrl) return null;
  if ((await AsyncStorage.getItem(ACCOUNT_DISABLED_KEY)) === 'true') return null;

  const existing = await AsyncStorage.getItem(TOKEN_KEY);
  if (existing) return existing;

  try {
    const response = await fetch(`${baseUrl}/auth/dev-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: await getDeviceId() }),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as AuthResponse;
    if (!json.accessToken) return null;
    await AsyncStorage.setItem(TOKEN_KEY, json.accessToken);
    return json.accessToken;
  } catch {
    return null;
  }
}

/**
 * 요청 결과를 세 갈래로 구분한다.
 * - ok: 서버가 처리함
 * - rejected: 서버가 요청을 거부함 (400·403·409·429 등 4xx, 404 제외) — 재시도해도 같은 결과
 * - unavailable: 서버 미설정·네트워크 오류·타임아웃·5xx·404 — 기기 저장으로 대체 가능
 */
export type ApiResult<T> =
  | { kind: 'ok'; body: T }
  | { kind: 'rejected'; status: number }
  | { kind: 'unavailable' };

async function requestJson<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T | null> {
  const result = await request<T>(path, options);
  return result.kind === 'ok' ? result.body : null;
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<ApiResult<T>> {
  const baseUrl = getBaseUrl();
  if (!baseUrl) return { kind: 'unavailable' };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  let token: string | null = null;
  if (options.auth) {
    token = await ensureToken();
    if (!token) return { kind: 'unavailable' };
    headers.Authorization = `Bearer ${token}`;
  }

  const send = async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers,
        signal: options.signal ?? controller.signal,
      });
      return { status: response.status, body: response.ok ? ((await response.json()) as T) : null };
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    let result = await send();
    // 토큰은 30일 뒤 만료된다. 같은 기기 ID로 다시 로그인해 한 번만 재시도한다.
    if (result.status === 401 && token) {
      if ((await AsyncStorage.getItem(TOKEN_KEY)) === token) await AsyncStorage.removeItem(TOKEN_KEY);
      const renewed = await ensureToken();
      if (!renewed) return { kind: 'unavailable' };
      headers.Authorization = `Bearer ${renewed}`;
      result = await send();
    }
    if (result.body !== null) return { kind: 'ok', body: result.body };
    if (result.status >= 400 && result.status < 500 && result.status !== 404) {
      return { kind: 'rejected', status: result.status };
    }
    return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeCourse(value: unknown): Course | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<Course>;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;

  const spots = Array.isArray(raw.spots)
    ? raw.spots.flatMap((spot, index) => {
        if (!spot || typeof spot !== 'object') return [];
        const item = spot as Course['spots'][number];
        if (typeof item.name !== 'string') return [];
        return [{
          ...item,
          id: typeof item.id === 'string' && item.id ? item.id : `${raw.id}-spot-${index}`,
          lat: Number.isFinite(item.lat) ? item.lat : undefined,
          lng: Number.isFinite(item.lng) ? item.lng : undefined,
          rating: Number.isFinite(item.rating) ? item.rating : undefined,
          ratingCount: Math.max(0, finiteNumber(item.ratingCount)),
        }];
      })
    : [];

  return {
    ...raw,
    id: raw.id,
    title: raw.title,
    area: typeof raw.area === 'string' ? raw.area : '전주',
    theme: typeof raw.theme === 'string' ? raw.theme : '로컬',
    distance: typeof raw.distance === 'string' ? raw.distance : '-',
    spotCount: spots.length,
    completionRate: Math.min(100, Math.max(0, finiteNumber(raw.completionRate))),
    averageRating: Math.min(5, Math.max(0, finiteNumber(raw.averageRating))),
    performers: Math.max(0, Math.trunc(finiteNumber(raw.performers))),
    recommendationReasons: Array.isArray(raw.recommendationReasons)
      ? raw.recommendationReasons.filter((reason): reason is string => typeof reason === 'string')
      : [],
    spots,
  };
}

function normalizeCourses(value: unknown): Course[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((course) => {
    const normalized = normalizeCourse(course);
    return normalized ? [normalized] : [];
  });
}

export async function fetchJeonjuSpots(): Promise<BackendTourSpot[] | null> {
  const json = await requestJson<JeonjuSpotsResponse>('/tour/spots/jeonju');
  if (!Array.isArray(json?.spots)) return null;
  return json.spots;
}

// ─── 전주 축제·행사 (TourAPI searchFestival2 프록시) ─────────────────────────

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
  isOngoing: boolean;
}

interface JeonjuFestivalsResponse {
  source: string;
  count: number;
  festivals: JeonjuFestival[];
}

export async function fetchJeonjuFestivals(): Promise<JeonjuFestival[] | null> {
  const json = await requestJson<JeonjuFestivalsResponse>('/tour/festivals/jeonju');
  if (!Array.isArray(json?.festivals)) return null;
  return json.festivals;
}

export async function fetchCourses(): Promise<Course[] | null> {
  return normalizeCourses(await requestJson<unknown>('/courses'));
}

export async function fetchNearbyCourses(lat: number, lng: number): Promise<Course[] | null> {
  const query = new URLSearchParams({ lat: String(lat), lng: String(lng) });
  return normalizeCourses(await requestJson<unknown>(`/courses/nearby?${query.toString()}`, { auth: true }));
}

export async function fetchProfile(): Promise<UserProfile | null> {
  return requestJson<UserProfile>('/auth/me', { auth: true });
}

export async function updateProfile(profile: Omit<UserProfile, 'id' | 'email'>): Promise<UserProfile | null> {
  return requestJson<UserProfile>('/auth/me', {
    method: 'PATCH',
    auth: true,
    body: JSON.stringify(profile),
  });
}

export async function isBackendAccountDisabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(ACCOUNT_DISABLED_KEY)) === 'true';
}

/** 서버 주소가 설정돼 있고 계정을 삭제하지 않은 상태인지 (연결 성공 여부는 아님) */
export async function isBackendAvailable(): Promise<boolean> {
  return getBaseUrl() !== null && !(await isBackendAccountDisabled());
}

export async function enableBackendAccount(): Promise<void> {
  await AsyncStorage.removeItem(ACCOUNT_DISABLED_KEY);
}

export async function deleteAccount(): Promise<boolean> {
  const result = await requestJson<{ deleted: boolean }>('/auth/me', {
    method: 'DELETE',
    auth: true,
  });
  if (result?.deleted !== true) return false;

  await AsyncStorage.clear();
  await AsyncStorage.setItem(ACCOUNT_DISABLED_KEY, 'true');
  return true;
}

export async function fetchMyCourses(): Promise<Course[] | null> {
  return normalizeCourses(await requestJson<unknown>('/courses/my', { auth: true }));
}

export async function fetchCourse(courseId: string): Promise<Course | null> {
  return normalizeCourse(await requestJson<unknown>(`/courses/${encodeURIComponent(courseId)}`));
}

export async function createCourse(course: Course): Promise<Course | null> {
  return normalizeCourse(await requestJson<unknown>('/courses', {
    method: 'POST',
    auth: true,
    body: JSON.stringify(course),
  }));
}

/** 내가 만든 코스 삭제 (시드 코스는 서버가 거부) */
export async function deleteCourse(courseId: string): Promise<boolean> {
  const result = await requestJson<{ deleted: boolean }>(
    `/courses/${encodeURIComponent(courseId)}`,
    { method: 'DELETE', auth: true },
  );
  return result?.deleted === true;
}

/** 코스 상세를 봤다고 기록 (동점 정렬용) — 실패해도 화면에는 영향 없음 */
export async function recordCourseView(courseId: string): Promise<void> {
  await request(`/courses/${encodeURIComponent(courseId)}/views`, { method: 'POST', auth: true });
}

export async function fetchReviews(courseId: string): Promise<Review[] | null> {
  return requestJson<Review[]>(`/courses/${encodeURIComponent(courseId)}/reviews`);
}

export async function createReview(input: {
  courseId: string;
  rating: number;
  comment: string;
}): Promise<Review | null> {
  return requestJson<Review>(`/courses/${encodeURIComponent(input.courseId)}/reviews`, {
    method: 'POST',
    auth: true,
    body: JSON.stringify({ rating: input.rating, comment: input.comment }),
  });
}

export async function fetchTraceProgress(courseId: string): Promise<TraceResponse | null> {
  return requestJson<TraceResponse>(`/courses/${encodeURIComponent(courseId)}/trace`, { auth: true });
}

/**
 * 위치 정직성: 원좌표(lat/lng)는 기기 밖으로 내보내지 않는다.
 * 50m 판정·속도 계산은 기기에서 수행하고, 파생값만 서버로 전송해 검증에 사용.
 * (원스토어 위치정보 "미전송" 신고와 일치)
 */
export async function checkInSpot(input: {
  courseId: string;
  spotId: string;
  distanceMeters?: number;
  speedKmh?: number;
  isManual?: boolean;
}): Promise<ApiResult<TraceResponse>> {
  return request<TraceResponse>(`/courses/${encodeURIComponent(input.courseId)}/checkins`, {
    method: 'POST',
    auth: true,
    body: JSON.stringify({
      spotId: input.spotId,
      distanceMeters: input.distanceMeters,
      speedKmh: input.speedKmh,
      isManual: input.isManual,
    }),
  });
}

export async function completeTrace(courseId: string): Promise<TraceResponse | null> {
  return requestJson<TraceResponse>(`/courses/${encodeURIComponent(courseId)}/trace/complete`, {
    method: 'POST',
    auth: true,
  });
}

/** 서버에 저장된 내 체크인을 지우고 처음부터 다시 시작한다. */
export async function resetTrace(courseId: string): Promise<boolean> {
  const result = await requestJson<TraceResponse>(`/courses/${encodeURIComponent(courseId)}/trace`, {
    method: 'DELETE',
    auth: true,
  });
  return result !== null;
}

/** 체크인(방문 검증)한 스팟에만 별점 저장 가능 — 서버가 체크인 여부를 강제함 */
export async function rateSpotCheckIn(input: {
  courseId: string;
  spotId: string;
  rating: number;
}): Promise<{ spotId: string; rating: number } | null> {
  return requestJson(
    `/courses/${encodeURIComponent(input.courseId)}/checkins/${encodeURIComponent(input.spotId)}/rating`,
    {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ rating: input.rating }),
    },
  );
}
