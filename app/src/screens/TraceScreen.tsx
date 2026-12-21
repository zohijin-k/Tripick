import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Alert,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import * as Location from 'expo-location';
import type { RootStackParamList } from '../navigation/types';
import type { Course, Spot } from '../types/course';
import mockCourses from '../data/mockCourses';
import { findCourse } from '../utils/courseStorage';
import {
  calculateDistanceMeters,
  isWithinRadius,
  formatDistanceM,
} from '../utils/distance';
import type { LatLng } from '../utils/distance';
import {
  getTraceProgress,
  saveTraceProgress,
  clearTraceProgress,
  saveSpotCheckIn,
} from '../utils/traceStorage';
import { saveReview, hasReviewedCourse } from '../utils/reviewStorage';
import { rateSpotCheckIn } from '../api/backendApi';
import { ReviewModal } from '../components/ReviewModal';
import { CourseMapPreview } from '../components/map/CourseMapPreview';

// ─── Navigation types ─────────────────────────────────────────────────────────

type TraceNavProp = NativeStackNavigationProp<RootStackParamList, 'Trace'>;
type TraceRouteProp = RouteProp<RootStackParamList, 'Trace'>;

// ─── Constants ────────────────────────────────────────────────────────────────

const THEME_ACCENT: Record<string, string> = {
  야경: '#0f766e',
  카페: '#166534',
  예술: '#047857',
  로컬: '#15803d',
  시장: '#0f766e',
  자연: '#065f46',
  음식: '#b45309',
  역사: '#1d4ed8',
};

const GPS_RADIUS_M = 50;

// GPS 스푸핑 탐지: 사람이 낼 수 없는 이동 속도(40m/s ≈ 144km/h) 초과 시
// 위치 조작으로 간주하고 자동 체크인을 일시 보류한다.
const MAX_HUMAN_SPEED_MPS = 40;

type LocationPermission = 'undetermined' | 'granted' | 'denied';
type SpotStatus = 'visited' | 'current' | 'upcoming';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getSpotStatus(
  spotId: string,
  visitedIds: string[],
  currentSpotId: string | null,
): SpotStatus {
  if (visitedIds.includes(spotId)) return 'visited';
  if (spotId === currentSpotId) return 'current';
  return 'upcoming';
}

// ─── ProgressBar ──────────────────────────────────────────────────────────────

function ProgressBar({ pct, color }: { pct: number; color: string }) {
  return (
    <View style={pbStyles.track}>
      <View
        style={[
          pbStyles.fill,
          {
            width: `${Math.min(100, pct)}%` as unknown as number,
            backgroundColor: color,
          },
        ]}
      />
    </View>
  );
}

const pbStyles = StyleSheet.create({
  track: { height: 8, backgroundColor: '#dce6ec', borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});

// ─── ProgressCard ─────────────────────────────────────────────────────────────

interface ProgressCardProps {
  title: string;
  theme: string;
  visited: number;
  total: number;
  progressPct: number;
  currentSpot: Spot | null;
  distanceM: number | null;
  accent: string;
  isCompleted: boolean;
}

function ProgressCard({
  title, theme, visited, total, progressPct,
  currentSpot, distanceM, accent, isCompleted,
}: ProgressCardProps) {
  return (
    <View style={[pcStyles.card, { borderTopColor: accent }]}>
      <View style={pcStyles.titleRow}>
        <View style={[pcStyles.badge, { backgroundColor: accent + '1a', borderColor: accent }]}>
          <Text style={[pcStyles.badgeText, { color: accent }]}>{theme}</Text>
        </View>
        <Text style={pcStyles.title} numberOfLines={1}>{title}</Text>
      </View>

      <View style={pcStyles.statsRow}>
        <View style={pcStyles.stat}>
          <Text style={[pcStyles.statBig, { color: accent }]}>
            {visited}<Text style={pcStyles.statSub}>/{total}</Text>
          </Text>
          <Text style={pcStyles.statLabel}>진행</Text>
        </View>
        <View style={pcStyles.statDiv} />
        <View style={pcStyles.stat}>
          <Text style={[pcStyles.statBig, { color: accent }]}>{progressPct}%</Text>
          <Text style={pcStyles.statLabel}>완주율</Text>
        </View>
        <View style={pcStyles.statDiv} />
        <View style={pcStyles.stat}>
          <Text style={[pcStyles.statBig, isCompleted ? { color: '#059669' } : { color: '#13315c' }]}>
            {isCompleted ? '완료' : `${total - visited}곳`}
          </Text>
          <Text style={pcStyles.statLabel}>남은 지점</Text>
        </View>
      </View>

      <ProgressBar pct={progressPct} color={accent} />

      {!isCompleted && currentSpot && (
        <View style={pcStyles.nextRow}>
          <View style={[pcStyles.nextDot, { backgroundColor: accent }]} />
          <Text style={pcStyles.nextLabel}>다음 목적지</Text>
          <Text style={[pcStyles.nextName, { color: accent }]} numberOfLines={1}>
            {currentSpot.name}
          </Text>
          {distanceM !== null && (
            <View style={pcStyles.distBadge}>
              <Text style={pcStyles.distText}>{formatDistanceM(distanceM)}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const pcStyles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 18,
    marginBottom: 12, borderTopWidth: 4,
    shadowColor: '#13315c', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07, shadowRadius: 8, elevation: 3,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  badge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: '#13315c' },
  statsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statBig: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
  statSub: { fontSize: 14, fontWeight: '500', color: '#8a9db0' },
  statLabel: { fontSize: 10, color: '#8a9db0', marginTop: 2 },
  statDiv: { width: 1, height: 36, backgroundColor: '#dce6ec' },
  nextRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 12, backgroundColor: '#f3f6f8',
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
  },
  nextDot: { width: 8, height: 8, borderRadius: 4 },
  nextLabel: { fontSize: 11, color: '#5c6b7a', fontWeight: '600' },
  nextName: { flex: 1, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  distBadge: {
    backgroundColor: '#13315c', borderRadius: 6,
    paddingHorizontal: 6, paddingVertical: 2, marginLeft: 4,
  },
  distText: { fontSize: 11, fontWeight: '700', color: '#fff' },
});

// ─── SpotRow ──────────────────────────────────────────────────────────────────

function SpotRow({
  spot, index, status, accent,
}: {
  spot: Spot; index: number; status: SpotStatus; accent: string;
}) {
  const isVisited = status === 'visited';
  const isCurrent = status === 'current';

  return (
    <View style={srStyles.row}>
      <View style={srStyles.leftCol}>
        {isVisited ? (
          <View style={srStyles.iconVisited}>
            <Text style={srStyles.iconVisitedText}>✓</Text>
          </View>
        ) : isCurrent ? (
          <View style={[srStyles.iconCurrent, { borderColor: accent }]}>
            <View style={[srStyles.iconCurrentDot, { backgroundColor: accent }]} />
          </View>
        ) : (
          <View style={srStyles.iconUpcoming}>
            <Text style={srStyles.iconUpcomingText}>{index + 1}</Text>
          </View>
        )}
      </View>

      <View style={srStyles.content}>
        <View style={srStyles.nameRow}>
          <Text
            style={[
              srStyles.name,
              isVisited && srStyles.nameVisited,
              isCurrent && { color: accent, fontWeight: '700' },
            ]}
            numberOfLines={1}
          >
            {spot.name}
          </Text>
          {isCurrent && (
            <View style={[srStyles.badge, { backgroundColor: accent }]}>
              <Text style={srStyles.badgeText}>현재</Text>
            </View>
          )}
          {isVisited && <Text style={srStyles.visitedLabel}>방문 완료</Text>}
        </View>
        {spot.address ? (
          <Text style={srStyles.address} numberOfLines={1}>{spot.address}</Text>
        ) : null}
      </View>
    </View>
  );
}

const srStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  leftCol: { width: 32, alignItems: 'center' },
  iconVisited: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center',
  },
  iconVisitedText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  iconCurrent: {
    width: 32, height: 32, borderRadius: 16,
    borderWidth: 2.5, alignItems: 'center', justifyContent: 'center',
  },
  iconCurrentDot: { width: 10, height: 10, borderRadius: 5 },
  iconUpcoming: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: '#e8f0f8', alignItems: 'center', justifyContent: 'center',
  },
  iconUpcomingText: { fontSize: 12, fontWeight: '700', color: '#8a9db0' },
  content: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flex: 1, fontSize: 14, fontWeight: '600', color: '#13315c' },
  nameVisited: { color: '#8a9db0', textDecorationLine: 'line-through' },
  badge: { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  visitedLabel: { fontSize: 10, color: '#059669', fontWeight: '600' },
  address: { fontSize: 11, color: '#8a9db0', marginTop: 2 },
});

// ─── GpsCard ──────────────────────────────────────────────────────────────────

interface GpsCardProps {
  permission: LocationPermission;
  userLocation: LatLng | null;
  distanceM: number | null;
  canCheckIn: boolean;
  hasSpotCoords: boolean;
  accent: string;
}

function GpsCard({
  permission, userLocation, distanceM, canCheckIn,
  hasSpotCoords, accent,
}: GpsCardProps) {
  return (
    <View style={gpsStyles.card}>
      <View style={gpsStyles.header}>
        <Text style={gpsStyles.headerIcon}>📡</Text>
        <Text style={gpsStyles.headerTitle}>GPS 체크인</Text>
        <View style={[
          gpsStyles.permBadge,
          permission === 'granted' && gpsStyles.permGranted,
          permission === 'denied' && gpsStyles.permDenied,
        ]}>
          <Text style={[
            gpsStyles.permText,
            permission === 'granted' && gpsStyles.permTextGranted,
            permission === 'denied' && gpsStyles.permTextDenied,
          ]}>
            {permission === 'undetermined' ? '권한 필요'
              : permission === 'granted' ? '권한 허용됨'
              : '권한 거부됨'}
          </Text>
        </View>
      </View>

      {permission === 'undetermined' && (
        <Text style={gpsStyles.desc}>위치 권한을 확인하고 있습니다.</Text>
      )}

      {permission === 'denied' && (
        <View style={gpsStyles.deniedBox}>
          <Text style={gpsStyles.deniedText}>
            위치 권한이 거부되었습니다. 설정 앱에서 TRIPICK의 위치 접근을 허용해 주세요.
          </Text>
        </View>
      )}

      {permission === 'granted' && (
        <>
          {userLocation ? (
            <View style={gpsStyles.coordsRow}>
              <Text style={gpsStyles.coordsLabel}>현재 위치</Text>
              <Text style={gpsStyles.coordsValue}>
                {userLocation.lat.toFixed(5)}, {userLocation.lng.toFixed(5)}
              </Text>
            </View>
          ) : (
            <Text style={gpsStyles.noLocHint}>현재 위치를 자동으로 찾고 있습니다.</Text>
          )}

          {userLocation && (
            <View style={[gpsStyles.distBox, canCheckIn ? gpsStyles.distBoxOk : gpsStyles.distBoxFar]}>
              {!hasSpotCoords ? (
                <Text style={gpsStyles.distNote}>이 장소는 좌표 정보가 없어 자동 체크인할 수 없습니다.</Text>
              ) : distanceM !== null ? (
                <>
                  <Text style={[gpsStyles.distValue, canCheckIn ? gpsStyles.distValueOk : gpsStyles.distValueFar]}>
                    목적지까지 {formatDistanceM(distanceM)}
                  </Text>
                  <Text style={[gpsStyles.distStatus, canCheckIn ? gpsStyles.distStatusOk : gpsStyles.distStatusFar]}>
                    {canCheckIn ? '도착 감지 중 · 잠시 후 자동 체크인' : `${GPS_RADIUS_M}m 이내 진입 시 자동 체크인`}
                  </Text>
                </>
              ) : null}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const gpsStyles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 18, marginBottom: 12,
    shadowColor: '#13315c', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07, shadowRadius: 8, elevation: 3,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headerIcon: { fontSize: 18 },
  headerTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#13315c' },
  permBadge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: '#f1f5f9' },
  permGranted: { backgroundColor: '#dcfce7' },
  permDenied: { backgroundColor: '#fee2e2' },
  permText: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  permTextGranted: { color: '#059669' },
  permTextDenied: { color: '#ef4444' },
  desc: { fontSize: 12, color: '#5c6b7a', lineHeight: 18, marginBottom: 12 },
  btn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginBottom: 12 },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  deniedBox: { backgroundColor: '#fef2f2', borderRadius: 8, padding: 12 },
  deniedText: { fontSize: 12, color: '#ef4444', lineHeight: 18 },
  coordsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  coordsLabel: { fontSize: 11, color: '#8a9db0', fontWeight: '600' },
  coordsValue: { fontSize: 11, color: '#334155' },
  noLocHint: { fontSize: 12, color: '#8a9db0', marginBottom: 10 },
  distBox: { borderRadius: 10, padding: 12, marginTop: 4 },
  distBoxOk: { backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0' },
  distBoxFar: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a' },
  distValue: { fontSize: 16, fontWeight: '800', marginBottom: 2 },
  distValueOk: { color: '#059669' },
  distValueFar: { color: '#b45309' },
  distStatus: { fontSize: 12, fontWeight: '600' },
  distStatusOk: { color: '#059669' },
  distStatusFar: { color: '#92400e' },
  distNote: { fontSize: 12, color: '#5c6b7a' },
});

// ─── CompletionCard ───────────────────────────────────────────────────────────

function CompletionCard({ title, total }: { title: string; total: number }) {
  return (
    <View style={ccStyles.card}>
      <Text style={ccStyles.emoji}>🎉</Text>
      <Text style={ccStyles.heading}>코스 완료!</Text>
      <Text style={ccStyles.sub}>{title}의 {total}개 장소를 모두 방문했습니다.</Text>
      <Text style={ccStyles.note}>리뷰가 저장되었거나 작성 가능합니다.</Text>
    </View>
  );
}

const ccStyles = StyleSheet.create({
  card: {
    backgroundColor: '#f0fdf4', borderRadius: 16, padding: 24, marginBottom: 12,
    alignItems: 'center', borderWidth: 1.5, borderColor: '#bbf7d0',
  },
  emoji: { fontSize: 40, marginBottom: 8 },
  heading: { fontSize: 22, fontWeight: '800', color: '#059669', marginBottom: 6 },
  sub: { fontSize: 14, color: '#065f46', textAlign: 'center', lineHeight: 20, marginBottom: 10 },
  note: { fontSize: 11, color: '#6b7280', textAlign: 'center' },
});

// ─── TraceScreen ──────────────────────────────────────────────────────────────

export function TraceScreen() {
  const navigation = useNavigation<TraceNavProp>();
  const route = useRoute<TraceRouteProp>();
  const { courseId } = route.params;

  // ── Persistent progress state ──────────────────────────────────────────────
  const [isInitialized, setIsInitialized] = useState(false);
  const [visitedSpotIds, setVisitedSpotIds] = useState<string[]>([]);

  // ── GPS state ──────────────────────────────────────────────────────────────
  const [locationPermission, setLocationPermission] = useState<LocationPermission>('undetermined');
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [checkInNotice, setCheckInNotice] = useState<string | null>(null);
  const checkingSpotIdRef = useRef<string | null>(null);

  // ── 스팟 별점: 체크인 직후에만 노출되는 프롬프트 (방문 검증된 별점) ────────
  const [ratingPrompt, setRatingPrompt] = useState<{ spotId: string; name: string } | null>(null);

  // ── 스푸핑 탐지 state ──────────────────────────────────────────────────────
  const lastFixRef = useRef<{ lat: number; lng: number; t: number } | null>(null);
  const lastSpeedKmhRef = useRef<number | null>(null);
  const [spoofSuspected, setSpoofSuspected] = useState(false);

  // ── 체험 모드 (심사·시연용: GPS 없이 가상 수행) ────────────────────────────
  const [demoMode, setDemoMode] = useState(false);

  // ── Review state ───────────────────────────────────────────────────────────
  const [showReviewModal, setShowReviewModal] = useState(false);

  // ── Course state: sync init from mockCourses, async fallback for user courses ─
  const [course, setCourse] = useState<Course | null>(
    () => mockCourses.find((c) => c.id === courseId) ?? null,
  );
  const [courseLoaded, setCourseLoaded] = useState<boolean>(
    () => mockCourses.some((c) => c.id === courseId),
  );

  useEffect(() => {
    if (courseLoaded) return;
    let active = true;
    findCourse(courseId).then((found) => {
      if (active) { setCourse(found); setCourseLoaded(true); }
    });
    return () => { active = false; };
  }, [courseId, courseLoaded]);

  // ── Derived values ─────────────────────────────────────────────────────────
  const allSpots = course?.spots ?? [];
  const totalCount = allSpots.length;
  const visitedCount = visitedSpotIds.length;
  const progressPct = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;
  const currentSpot = useMemo(
    () => allSpots.find((s) => !visitedSpotIds.includes(s.id)) ?? null,
    [allSpots, visitedSpotIds],
  );
  const isCompleted = totalCount > 0 && visitedCount === totalCount;
  const accent = THEME_ACCENT[course?.theme ?? ''] ?? '#0f8b6d';
  const hasSpotCoords = currentSpot?.lat != null && currentSpot?.lng != null;

  const distanceToCurrentSpot = useMemo<number | null>(() => {
    if (!userLocation || !currentSpot?.lat || !currentSpot?.lng) return null;
    return calculateDistanceMeters(
      userLocation.lat, userLocation.lng,
      currentSpot.lat, currentSpot.lng,
    );
  }, [userLocation, currentSpot]);

  const canGpsCheckIn = useMemo(
    () =>
      !!userLocation &&
      !!currentSpot &&
      !spoofSuspected &&
      isWithinRadius(userLocation, currentSpot, GPS_RADIUS_M),
    [userLocation, currentSpot, spoofSuspected],
  );

  // ── Load progress from AsyncStorage on mount ───────────────────────────────
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await getTraceProgress(courseId);
      if (active) {
        setVisitedSpotIds(saved);
        setIsInitialized(true);
      }
    })();
    return () => { active = false; };
  }, [courseId]);

  // ── Persist progress whenever visitedSpotIds changes (after init) ──────────
  useEffect(() => {
    if (!isInitialized) return;
    saveTraceProgress(courseId, visitedSpotIds);
  }, [isInitialized, visitedSpotIds, courseId]);

  // ── Show ReviewModal when course completes (if not already reviewed) ────────
  useEffect(() => {
    if (!isInitialized || !isCompleted) return;
    let active = true;
    (async () => {
      const already = await hasReviewedCourse(courseId);
      if (active && !already) setShowReviewModal(true);
    })();
    return () => { active = false; };
  }, [isInitialized, isCompleted, courseId]);

  const markCurrentSpotVisited = useCallback(async () => {
    if (!currentSpot || !userLocation || checkingSpotIdRef.current === currentSpot.id) return;
    checkingSpotIdRef.current = currentSpot.id;
    // 위치 정직성: 원좌표 대신 기기에서 계산한 파생값(거리·속도)만 전송
    const serverVisitedIds = await saveSpotCheckIn({
      courseId,
      spotId: currentSpot.id,
      distanceMeters:
        distanceToCurrentSpot != null ? Number(distanceToCurrentSpot.toFixed(1)) : undefined,
      speedKmh: lastSpeedKmhRef.current ?? undefined,
      isManual: false,
    });
    if (serverVisitedIds) {
      setVisitedSpotIds(serverVisitedIds);
    } else {
      setVisitedSpotIds((prev) => (prev.includes(currentSpot.id) ? prev : [...prev, currentSpot.id]));
    }
    setCheckInNotice(`${currentSpot.name} 도착 · 자동 체크인 완료`);
    setTimeout(() => setCheckInNotice(null), 3500);
    setRatingPrompt({ spotId: currentSpot.id, name: currentSpot.name });
  }, [courseId, currentSpot, userLocation, distanceToCurrentSpot]);

  useEffect(() => {
    checkingSpotIdRef.current = null;
  }, [currentSpot?.id]);

  // ── 체험 모드: 버튼으로 가상 체크인 (서버에는 isManual로 구분 기록) ────────
  const handleDemoCheckIn = useCallback(async () => {
    if (!currentSpot) return;
    const virtualLocation =
      currentSpot.lat != null && currentSpot.lng != null
        ? { lat: currentSpot.lat, lng: currentSpot.lng }
        : null;
    if (virtualLocation) setUserLocation(virtualLocation);
    const serverVisitedIds = await saveSpotCheckIn({
      courseId,
      spotId: currentSpot.id,
      distanceMeters: 0,
      isManual: true,
    });
    if (serverVisitedIds) {
      setVisitedSpotIds(serverVisitedIds);
    } else {
      setVisitedSpotIds((prev) => (prev.includes(currentSpot.id) ? prev : [...prev, currentSpot.id]));
    }
    setCheckInNotice(`${currentSpot.name} 도착 (체험) · 체크인 완료`);
    setTimeout(() => setCheckInNotice(null), 2500);
    setRatingPrompt({ spotId: currentSpot.id, name: currentSpot.name });
  }, [courseId, currentSpot]);

  // ── 스팟 별점 저장 (서버가 체크인 여부를 강제 — 방문 검증된 별점) ──────────
  const handleRateSpot = useCallback(
    async (rating: number) => {
      if (!ratingPrompt) return;
      const { spotId, name } = ratingPrompt;
      setRatingPrompt(null);
      const saved = await rateSpotCheckIn({ courseId, spotId, rating });
      setCheckInNotice(
        saved ? `${name} · 별점 ${rating}점 저장 완료` : `${name} · 별점을 저장하지 못했어요`,
      );
      setTimeout(() => setCheckInNotice(null), 2000);
    },
    [courseId, ratingPrompt],
  );

  const handleDemoModeStart = useCallback(() => {
    Alert.alert(
      '체험 모드',
      '전주에 있지 않아도 코스 수행 과정을 체험할 수 있어요.\n체험 체크인은 실제 GPS 기록과 구분되어 저장됩니다.',
      [
        { text: '취소', style: 'cancel' },
        { text: '시작하기', onPress: () => setDemoMode(true) },
      ],
    );
  }, []);

  useEffect(() => {
    let subscription: Location.LocationSubscription | null = null;
    let active = true;
    (async () => {
      const currentPermission = await Location.getForegroundPermissionsAsync();
      const permission = currentPermission.status === 'granted'
        ? currentPermission
        : await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      if (permission.status !== 'granted') {
        setLocationPermission('denied');
        return;
      }
      setLocationPermission('granted');
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 2000 },
        (location) => {
          const fix = {
            lat: location.coords.latitude,
            lng: location.coords.longitude,
            t: location.timestamp,
          };
          // 스푸핑 탐지: 직전 위치 대비 이동 속도 계산
          const prev = lastFixRef.current;
          if (prev && fix.t > prev.t) {
            const dist = calculateDistanceMeters(prev.lat, prev.lng, fix.lat, fix.lng) ?? 0;
            const seconds = Math.max(0.5, (fix.t - prev.t) / 1000);
            const speedMps = dist / seconds;
            lastSpeedKmhRef.current = Number((speedMps * 3.6).toFixed(1));
            setSpoofSuspected(speedMps > MAX_HUMAN_SPEED_MPS);
          }
          lastFixRef.current = fix;
          setUserLocation({ lat: fix.lat, lng: fix.lng });
        },
      );
    })().catch(() => setLocationPermission('denied'));
    return () => { active = false; subscription?.remove(); };
  }, []);

  useEffect(() => {
    if (canGpsCheckIn) void markCurrentSpotVisited();
  }, [canGpsCheckIn, markCurrentSpotVisited]);

  const handleReviewSubmit = useCallback(async (rating: number, comment: string) => {
    // 리뷰 작성 시점 완주율을 함께 저장 → 70% 미만 리뷰는 가중치 1/3로 반영
    await saveReview({ courseId, rating, comment, completionRate: progressPct });
    setShowReviewModal(false);
    Alert.alert('리뷰 저장 완료 🎉', '소중한 후기를 남겨 주셔서 감사합니다!');
  }, [courseId, progressPct]);

  const handleReset = useCallback(() => {
    Alert.alert(
      '진행 상태 초기화',
      '방문 기록을 모두 삭제하고 처음부터 다시 시작합니다.\n(작성한 리뷰는 유지됩니다)',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '초기화',
          style: 'destructive',
          onPress: async () => {
            if (await clearTraceProgress(courseId)) {
              setVisitedSpotIds([]);
            } else {
              Alert.alert('초기화하지 못했어요', '서버에 연결한 뒤 다시 시도해 주세요. 방문 기록은 그대로 있습니다.');
            }
          },
        },
      ],
    );
  }, [courseId]);

  // ── Not-found guard (all hooks above) ─────────────────────────────────────
  if (!courseLoaded) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.notFound}>
          <Text style={styles.notFoundText}>코스 불러오는 중…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (!course) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.notFound}>
          <Text style={styles.notFoundText}>코스를 찾을 수 없습니다.</Text>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backLink}>← 돌아가기</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      {/* ── Top bar ── */}
      <View style={[styles.topBar, { backgroundColor: accent }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.backBtnText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>코스 수행 중</Text>
        {demoMode && (
          <View style={styles.demoBadge}>
            <Text style={styles.demoBadgeText}>체험 모드</Text>
          </View>
        )}
        <Text style={styles.topBarProgress}>{visitedCount}/{totalCount}</Text>
      </View>

      {/* ── Scroll body ── */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ProgressCard
          title={course.title}
          theme={course.theme}
          visited={visitedCount}
          total={totalCount}
          progressPct={progressPct}
          currentSpot={currentSpot}
          distanceM={distanceToCurrentSpot}
          accent={accent}
          isCompleted={isCompleted}
        />

        <CourseMapPreview
          spots={allSpots}
          visitedSpotIds={visitedSpotIds}
          activeSpotId={currentSpot?.id ?? null}
          userLocation={userLocation}
          height={236}
        />

        {/* Spot list */}
        <View style={styles.spotCard}>
          <Text style={styles.spotCardTitle}>장소 목록</Text>
          {allSpots.map((spot, i) => {
            const status = getSpotStatus(spot.id, visitedSpotIds, currentSpot?.id ?? null);
            return (
              <React.Fragment key={spot.id}>
                {i > 0 && (
                  <View
                    style={[
                      styles.connector,
                      visitedSpotIds.includes(allSpots[i - 1].id)
                        ? styles.connectorVisited
                        : styles.connectorPending,
                    ]}
                  />
                )}
                <SpotRow spot={spot} index={i} status={status} accent={accent} />
              </React.Fragment>
            );
          })}
        </View>

        {!demoMode && (
          <GpsCard
            permission={locationPermission}
            userLocation={userLocation}
            distanceM={distanceToCurrentSpot}
            canCheckIn={canGpsCheckIn}
            hasSpotCoords={hasSpotCoords}
            accent={accent}
          />
        )}

        {!demoMode && spoofSuspected && (
          <View style={styles.spoofNotice}>
            <Text style={styles.spoofNoticeIcon}>⚠️</Text>
            <Text style={styles.spoofNoticeText}>
              비정상적인 이동 속도가 감지되어 자동 체크인을 잠시 보류했어요.
            </Text>
          </View>
        )}

        {!demoMode && !isCompleted && (
          <TouchableOpacity style={styles.demoEntry} onPress={handleDemoModeStart} activeOpacity={0.8}>
            <Text style={styles.demoEntryText}>
              지금 전주에 없다면? <Text style={styles.demoEntryStrong}>체험 모드로 둘러보기 →</Text>
            </Text>
          </TouchableOpacity>
        )}

        {checkInNotice && (
          <View style={styles.checkInNotice}>
            <Text style={styles.checkInNoticeIcon}>✓</Text>
            <Text style={styles.checkInNoticeText}>{checkInNotice}</Text>
          </View>
        )}

        {ratingPrompt && (
          <View style={styles.ratingPrompt}>
            <View style={styles.ratingPromptBody}>
              <Text style={styles.ratingPromptTitle}>{ratingPrompt.name}, 어땠어요?</Text>
              <Text style={styles.ratingPromptSub}>체크인한 사람만 남길 수 있는 별점이에요</Text>
              <View style={styles.ratingStarsRow}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <TouchableOpacity
                    key={value}
                    onPress={() => handleRateSpot(value)}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.ratingStar}>☆</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <TouchableOpacity
              onPress={() => setRatingPrompt(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.ratingDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {isCompleted && <CompletionCard title={course.title} total={totalCount} />}

        {/* Reset progress link */}
        <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
          <Text style={styles.resetBtnText}>진행 상태 초기화</Text>
        </TouchableOpacity>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* ── Fixed bottom bar ── */}
      {isCompleted ? (
        <View style={styles.bottomBar}>
          <TouchableOpacity style={styles.doneBtn} onPress={() => navigation.navigate('Home')}>
            <Text style={styles.doneBtnText}>홈으로 돌아가기</Text>
          </TouchableOpacity>
        </View>
      ) : demoMode ? (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.demoCheckInBtn, { backgroundColor: accent }]}
            onPress={handleDemoCheckIn}
            activeOpacity={0.85}
          >
            <Text style={styles.demoCheckInLabel}>체험 모드 · 가상 이동</Text>
            <Text style={styles.demoCheckInText} numberOfLines={1}>
              {currentSpot?.name ?? '다음 지점'} 도착하기
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.demoExitBtn} onPress={() => setDemoMode(false)}>
            <Text style={styles.demoExitText}>체험 모드 종료</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.autoBar}>
          <View style={[styles.liveDot, { backgroundColor: locationPermission === 'granted' ? '#22c55e' : '#f59e0b' }]} />
          <View style={styles.autoBarText}>
            <Text style={styles.autoBarTitle}>GPS 자동 체크인 {locationPermission === 'granted' ? '활성화' : '대기 중'}</Text>
            <Text style={styles.autoBarSpot} numberOfLines={1}>{currentSpot?.name ?? '다음 목적지 확인 중'}</Text>
          </View>
          {distanceToCurrentSpot != null && <Text style={styles.autoBarDistance}>{formatDistanceM(distanceToCurrentSpot)}</Text>}
        </View>
      )}

      {/* ── Review modal ── */}
      <ReviewModal
        visible={showReviewModal}
        courseTitle={course.title}
        onClose={() => setShowReviewModal(false)}
        onSubmit={handleReviewSubmit}
      />
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f3f6f8' },

  topBar: {
    flexDirection: 'row', alignItems: 'center',
    paddingTop: 52, paddingBottom: 14, paddingHorizontal: 20, gap: 12,
  },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  backBtnText: { color: '#fff', fontSize: 22, fontWeight: '600' },
  topBarTitle: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '700' },
  topBarProgress: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '700' },

  scroll: { flex: 1 },
  content: { padding: 16 },

  spotCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 18, marginBottom: 12,
    shadowColor: '#13315c', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07, shadowRadius: 8, elevation: 3,
  },
  spotCardTitle: { fontSize: 14, fontWeight: '700', color: '#13315c', marginBottom: 4 },
  connector: { width: 2, height: 14, marginLeft: 15, borderRadius: 1 },
  connectorVisited: { backgroundColor: '#059669' },
  connectorPending: { backgroundColor: '#dce6ec' },

  resetBtn: { alignItems: 'center', paddingVertical: 12 },
  resetBtnText: { fontSize: 13, color: '#94a3b8', textDecorationLine: 'underline' },

  bottomSpacer: { height: 120 },

  bottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#fff', paddingHorizontal: 16,
    paddingTop: 12, paddingBottom: 16,
    borderTopWidth: 1, borderTopColor: '#e8f0ec',
    shadowColor: '#000', shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 8, gap: 8,
  },
  gpsBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  gpsBtnLabel: {
    color: 'rgba(255,255,255,0.8)', fontSize: 11,
    fontWeight: '600', letterSpacing: 0.5, marginBottom: 2,
  },
  gpsBtnSpot: { color: '#fff', fontSize: 16, fontWeight: '800' },
  manualBtn: {
    borderRadius: 10, paddingVertical: 10, alignItems: 'center',
    backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0',
  },
  manualBtnText: { fontSize: 13, color: '#64748b', fontWeight: '600' },
  autoBar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', paddingHorizontal: 18, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#dce6ec' },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  autoBarText: { flex: 1 },
  autoBarTitle: { color: '#13315c', fontSize: 13, fontWeight: '800' },
  autoBarSpot: { color: '#64748b', fontSize: 11, marginTop: 2 },
  autoBarDistance: { color: '#0f8b6d', fontSize: 13, fontWeight: '800' },
  ratingPrompt: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#d1e7dd', borderRadius: 12, padding: 16, marginBottom: 12, shadowColor: '#13315c', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  ratingPromptBody: { flex: 1 },
  ratingPromptTitle: { fontSize: 14, fontWeight: '800', color: '#13315c' },
  ratingPromptSub: { fontSize: 11, color: '#0f8b6d', fontWeight: '600', marginTop: 3 },
  ratingStarsRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
  ratingStar: { fontSize: 26, color: '#f59e0b' },
  ratingDismiss: { fontSize: 14, color: '#8a9db0', fontWeight: '700' },
  checkInNotice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac', borderRadius: 8, padding: 14, marginBottom: 12 },
  checkInNoticeIcon: { color: '#047857', fontSize: 18, fontWeight: '900' },
  checkInNoticeText: { flex: 1, color: '#065f46', fontSize: 13, fontWeight: '800' },
  doneBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', backgroundColor: '#059669' },
  doneBtnText: { color: '#fff', fontSize: 17, fontWeight: '800' },

  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  notFoundText: { fontSize: 16, color: '#5c6b7a' },
  backLink: { fontSize: 14, color: '#0f8b6d', fontWeight: '600' },

  // ── 체험 모드 ──
  demoBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)', borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  demoBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  demoEntry: { alignItems: 'center', paddingVertical: 4, marginBottom: 8 },
  demoEntryText: { fontSize: 12.5, color: '#8a9db0' },
  demoEntryStrong: { color: '#0f8b6d', fontWeight: '700' },
  demoCheckInBtn: { borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  demoCheckInLabel: {
    color: 'rgba(255,255,255,0.8)', fontSize: 10,
    fontWeight: '700', letterSpacing: 0.5, marginBottom: 2,
  },
  demoCheckInText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  demoExitBtn: { alignItems: 'center', paddingVertical: 6 },
  demoExitText: { fontSize: 12, color: '#94a3b8', textDecorationLine: 'underline' },

  // ── 스푸핑 경고 ──
  spoofNotice: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a',
    borderRadius: 8, padding: 14, marginBottom: 12,
  },
  spoofNoticeIcon: { fontSize: 16 },
  spoofNoticeText: { flex: 1, color: '#92400e', fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
});
