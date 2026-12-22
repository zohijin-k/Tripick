import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import type { RootStackParamList } from '../navigation/types';
import type { Spot } from '../types/course';
import { calculateDistanceMeters, formatDistanceM, isWithinRadius, type LatLng } from '../utils/distance';
import { clearTraceProgress, getTraceProgress, saveSpotCheckIn, saveTraceProgress } from '../utils/traceStorage';
import { hasReviewedCourse, saveReview } from '../utils/reviewStorage';
import { rateSpotCheckIn } from '../api/backendApi';
import { useCourse } from '../hooks/useCourse';
import { ReviewModal } from '../components/ReviewModal';
import { CourseMapPreview } from '../components/map/CourseMapPreview';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Screen } from '../components/ui/Glass';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Badge, Card, CardTitle, ProgressBar } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { PressableScale } from '../components/ui/PressableScale';
import { Toast, useToast } from '../components/ui/Toast';
import { colors, hitSlop, radius, space, type } from '../theme';

type TraceNavProp = NativeStackNavigationProp<RootStackParamList, 'Trace'>;
type TraceRouteProp = RouteProp<RootStackParamList, 'Trace'>;

/** 이 반경 안에 들어오면 자동 체크인 */
export const GPS_RADIUS_M = 50;
/** GPS 오차가 이보다 크면 반경 판정을 믿을 수 없어 자동 체크인을 미룬다 */
const MAX_ACCURACY_M = 50;
/** 사람이 낼 수 없는 이동 속도(40m/s ≈ 144km/h) — 넘으면 위치 조작으로 보고 체크인 보류 */
const MAX_HUMAN_SPEED_MPS = 40;
/** 서버 기록에 실패한 체크인을 다시 시도하기까지 기다리는 시간 */
const CHECKIN_RETRY_MS = 10_000;

type Permission = 'checking' | 'granted' | 'denied';
type SpotStatus = 'visited' | 'current' | 'upcoming';

// ─── 다음 목적지 + GPS 상태 ───────────────────────────────────────────────────

function NextSpotCard({
  spot,
  distanceM,
  accuracyM,
  permission,
  spoofSuspected,
  canCheckIn,
}: {
  spot: Spot;
  distanceM: number | null;
  accuracyM: number | null;
  permission: Permission;
  spoofSuspected: boolean;
  canCheckIn: boolean;
}) {
  const hasCoords = spot.lat != null && spot.lng != null;
  const weakSignal = accuracyM != null && accuracyM > MAX_ACCURACY_M;

  let status: { text: string; tone: 'ok' | 'wait' | 'warn' };
  if (permission === 'denied') status = { text: '위치 권한이 꺼져 있어 자동 체크인을 할 수 없어요', tone: 'warn' };
  else if (!hasCoords) status = { text: '이 장소는 좌표가 없어 자동 체크인할 수 없어요', tone: 'warn' };
  else if (spoofSuspected) status = { text: '비정상적인 이동 속도가 감지되어 체크인을 잠시 보류했어요', tone: 'warn' };
  else if (distanceM == null) status = { text: '현재 위치를 찾는 중…', tone: 'wait' };
  else if (weakSignal) status = { text: `GPS 신호가 약해요 (오차 ±${Math.round(accuracyM!)}m) · 실외로 이동해 주세요`, tone: 'warn' };
  else if (canCheckIn) status = { text: '도착! 체크인하는 중…', tone: 'ok' };
  else status = { text: `${GPS_RADIUS_M}m 안에 들어가면 자동으로 체크인돼요`, tone: 'wait' };

  const toneColor = status.tone === 'ok' ? colors.brand : status.tone === 'warn' ? colors.text : colors.textMuted;

  return (
    <Card>
      <View style={styles.nextHeader}>
        <Ionicons name="navigate" size={15} color={colors.text} />
        <Text style={styles.nextLabel}>다음 목적지</Text>
      </View>
      <View style={styles.nextRow}>
        <View style={styles.flex}>
          <Text style={styles.nextName} numberOfLines={2} accessibilityRole="header">{spot.name}</Text>
          {spot.address ? <Text style={styles.nextAddr} numberOfLines={1}>{spot.address}</Text> : null}
        </View>
        {distanceM != null && (
          <View style={styles.distBlock} accessible accessibilityLabel={`남은 거리 ${formatDistanceM(distanceM)}`}>
            <Text style={[styles.distValue, { color: canCheckIn ? colors.brand : colors.text }]}>{formatDistanceM(distanceM)}</Text>
            <Text style={styles.distUnit}>남음</Text>
          </View>
        )}
      </View>
      <View style={[styles.statusRow, { backgroundColor: colors.surfaceMuted }]} accessibilityLiveRegion="polite">
        <Ionicons name={status.tone === 'warn' ? 'alert-circle-outline' : status.tone === 'ok' ? 'checkmark-circle' : 'locate-outline'} size={18} color={toneColor} />
        <Text style={[styles.statusText, { color: toneColor }]}>{status.text}</Text>
      </View>
      {permission === 'denied' && (
        <Button title="설정에서 위치 권한 켜기" variant="outline" color={colors.text} onPress={() => Linking.openSettings()} style={styles.settingsBtn} />
      )}
      {permission === 'granted' && accuracyM != null && !weakSignal && (
        <Text style={styles.accuracy}>GPS 정확도 ±{Math.round(accuracyM)}m</Text>
      )}
    </Card>
  );
}

// ─── 장소 타임라인 ────────────────────────────────────────────────────────────

function SpotTimeline({ spots, statusOf }: { spots: Spot[]; statusOf: (id: string) => SpotStatus }) {
  return (
    <Card>
      <CardTitle>장소 목록</CardTitle>
      {spots.map((spot, i) => {
        const status = statusOf(spot.id);
        const last = i === spots.length - 1;
        const nextVisited = !last && statusOf(spots[i + 1].id) === 'visited';
        return (
          <View
            key={spot.id}
            style={styles.tlRow}
            accessible
            accessibilityLabel={`${i + 1}번 ${spot.name}, ${status === 'visited' ? '방문 완료' : status === 'current' ? '다음 목적지' : '예정'}`}
          >
            <View style={styles.tlRail}>
              <View
                style={[
                  styles.tlDot,
                  status === 'visited' && { backgroundColor: colors.textSecondary, borderColor: colors.textSecondary },
                  status === 'current' && { borderColor: colors.brand, backgroundColor: colors.surface },
                ]}
              >
                <Text style={[styles.tlDotText, status === 'visited' && { color: colors.textOnDark }, status === 'current' && { color: colors.brand }]}>
                  {status === 'visited' ? '✓' : i + 1}
                </Text>
              </View>
              {!last && <View style={[styles.tlLine, status === 'visited' && nextVisited && { backgroundColor: colors.textSecondary }]} />}
            </View>
            <View style={[styles.tlBody, last && { paddingBottom: 0 }]}>
              <Text
                style={[styles.tlName, status === 'visited' && styles.tlNameDone, status === 'current' && { color: colors.brand }]}
                numberOfLines={1}
              >
                {spot.name}
              </Text>
              {status === 'current' ? <Badge label="다음 목적지" tone="brand" /> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

// ─── 체크인 직후 스팟 별점 ────────────────────────────────────────────────────

function RatingPrompt({ name, onRate, onDismiss }: { name: string; onRate: (v: number) => void; onDismiss: () => void }) {
  const [hover, setHover] = useState(0);
  return (
    <Card style={styles.ratingCard}>
      <View style={styles.ratingHeader}>
        <View style={styles.flex}>
          <Text style={styles.ratingTitle}>{name}, 어땠어요?</Text>
          <Text style={styles.ratingSub}>체크인한 사람만 남길 수 있는 방문 인증 별점이에요</Text>
        </View>
        <Pressable onPress={onDismiss} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="별점 남기지 않기">
          <Text style={styles.ratingDismiss}>나중에</Text>
        </Pressable>
      </View>
      <View style={styles.starsRow} accessibilityRole="radiogroup" accessibilityLabel="별점 선택">
        {[1, 2, 3, 4, 5].map((v) => (
          <PressableScale
            key={v}
            scaleTo={0.85}
            onPressIn={() => setHover(v)}
            onPress={() => onRate(v)}
            accessibilityRole="radio"
            accessibilityLabel={`${v}점`}
            accessibilityState={{ checked: hover === v }}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
          >
            <Ionicons name={v <= hover ? 'star' : 'star-outline'} size={30} color={v <= hover ? colors.brand : colors.textMuted} />
          </PressableScale>
        ))}
      </View>
    </Card>
  );
}

// ─── 완주 카드 ────────────────────────────────────────────────────────────────

function CompletionCard({ title, total, demo, reviewed, onReview }: { title: string; total: number; demo: boolean; reviewed: boolean; onReview: () => void }) {
  return (
    <Card style={styles.doneCard}>
      <Ionicons name="trophy" size={42} color={colors.text} style={styles.trophy} />
      <Text style={styles.doneTitle} accessibilityRole="header">코스 완주!</Text>
      <Text style={styles.doneText}>
        {title}의 {total}곳을 모두 {demo ? '체험 모드로 둘러봤어요' : '방문했어요'}.
      </Text>
      {demo && <Text style={styles.doneNote}>체험 기록은 실제 랭킹에 반영되지 않아요.</Text>}
      {!reviewed && <Button title="리뷰 남기기" onPress={onReview} style={styles.doneBtn} />}
    </Card>
  );
}

// ─── 화면 ─────────────────────────────────────────────────────────────────────

export function TraceScreen() {
  const navigation = useNavigation<TraceNavProp>();
  const { courseId } = useRoute<TraceRouteProp>().params;
  const { course, status: courseStatus } = useCourse(courseId);
  const { toast, show: showToast } = useToast();

  const [isInitialized, setIsInitialized] = useState(false);
  const [visitedSpotIds, setVisitedSpotIds] = useState<string[]>([]);

  const [permission, setPermission] = useState<Permission>('checking');
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [spoofSuspected, setSpoofSuspected] = useState(false);
  const lastFixRef = useRef<{ lat: number; lng: number; t: number } | null>(null);
  const lastSpeedKmhRef = useRef<number | null>(null);
  /** 진행 중인 체크인 요청 — 같은 스팟 중복 전송과 버튼 연타를 막는다 */
  const checkingRef = useRef<string | null>(null);
  /** 서버가 기록하지 못한 체크인 — 같은 스팟은 잠시 뒤에 다시 시도한다 */
  const failedRef = useRef<{ spotId: string; at: number } | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 설정 앱에서 권한을 켜고 돌아왔을 때 GPS를 다시 시작하기 위한 값 */
  const [permissionNonce, setPermissionNonce] = useState(0);
  /** 이번 수행에서 체험 체크인이 있었는지 — 완주 문구에 사용 */
  const [usedDemo, setUsedDemo] = useState(false);

  const [ratingPrompt, setRatingPrompt] = useState<{ spotId: string; name: string } | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewed, setReviewed] = useState(true);

  // ── 파생 값 ──
  const allSpots = course?.spots ?? [];
  const totalCount = allSpots.length;
  const visitedSet = useMemo(() => new Set(visitedSpotIds), [visitedSpotIds]);
  const visitedCount = allSpots.filter((s) => visitedSet.has(s.id)).length;
  const progressPct = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;
  const currentSpot = useMemo(() => allSpots.find((s) => !visitedSet.has(s.id)) ?? null, [allSpots, visitedSet]);
  const isCompleted = totalCount > 0 && visitedCount === totalCount;

  const distanceToCurrent = useMemo(() => {
    if (!userLocation || currentSpot?.lat == null || currentSpot?.lng == null) return null;
    return calculateDistanceMeters(userLocation.lat, userLocation.lng, currentSpot.lat, currentSpot.lng);
  }, [userLocation, currentSpot]);

  const canGpsCheckIn =
    !demoMode &&
    permission === 'granted' &&
    !!userLocation &&
    !!currentSpot &&
    !spoofSuspected &&
    (accuracyM == null || accuracyM <= MAX_ACCURACY_M) &&
    isWithinRadius(userLocation, currentSpot, GPS_RADIUS_M);

  // ── 진행 기록 불러오기·저장 ──
  useEffect(() => {
    let active = true;
    getTraceProgress(courseId).then((saved) => {
      if (!active) return;
      setVisitedSpotIds(saved);
      setIsInitialized(true);
    });
    return () => { active = false; };
  }, [courseId]);

  useEffect(() => {
    if (isInitialized) void saveTraceProgress(courseId, visitedSpotIds);
  }, [isInitialized, visitedSpotIds, courseId]);

  // ── 완주하면 (아직 안 썼을 때만) 리뷰 요청 ──
  useEffect(() => {
    if (!isInitialized || !isCompleted) return;
    let active = true;
    hasReviewedCourse(courseId).then((already) => {
      if (!active) return;
      setReviewed(already);
      if (!already) setShowReviewModal(true);
    });
    return () => { active = false; };
  }, [isInitialized, isCompleted, courseId]);

  // ── 체크인 공통 처리 ──
  const checkIn = useCallback(
    async (spot: Spot, opts: { manual: boolean; distanceMeters?: number }) => {
      if (checkingRef.current) return;
      checkingRef.current = spot.id;
      try {
        // 위치 정직성: 원좌표 대신 기기에서 계산한 파생값(거리·속도)만 전송
        const outcome = await saveSpotCheckIn({
          courseId,
          spotId: spot.id,
          distanceMeters: opts.distanceMeters != null ? Number(opts.distanceMeters.toFixed(1)) : undefined,
          speedKmh: opts.manual ? undefined : lastSpeedKmhRef.current ?? undefined,
          isManual: opts.manual,
        });
        if (outcome.kind === 'rejected') {
          // 서버가 거부한 체크인(속도 검증 실패 등)은 기기에도 방문 처리하지 않고, 잠시 뒤 다시 시도
          failedRef.current = { spotId: spot.id, at: Date.now() };
          if (retryTimer.current) clearTimeout(retryTimer.current);
          retryTimer.current = setTimeout(() => setRetryTick((t) => t + 1), CHECKIN_RETRY_MS);
          showToast(
            outcome.status === 429 ? '요청이 많아요. 잠시 후 다시 체크인할게요' : '체크인이 확인되지 않았어요. 잠시 후 다시 시도할게요',
            'warning',
          );
          return;
        }
        failedRef.current = null;
        // 오프라인이거나 기기에만 저장된 코스면 기기 기록으로 진행
        setVisitedSpotIds((prev) =>
          outcome.kind === 'recorded' ? outcome.visitedSpotIds : prev.includes(spot.id) ? prev : [...prev, spot.id],
        );
        if (opts.manual) setUsedDemo(true);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(opts.manual ? `${spot.name} 도착 (체험)` : `${spot.name} 도착 · 자동 체크인 완료`);
        setRatingPrompt({ spotId: spot.id, name: spot.name });
      } finally {
        checkingRef.current = null;
      }
    },
    [courseId, showToast],
  );

  useEffect(() => {
    const failed = failedRef.current;
    if (failed && failed.spotId === currentSpot?.id && Date.now() - failed.at < CHECKIN_RETRY_MS) return;
    if (canGpsCheckIn && currentSpot) void checkIn(currentSpot, { manual: false, distanceMeters: distanceToCurrent ?? undefined });
  }, [canGpsCheckIn, currentSpot, distanceToCurrent, checkIn, retryTick]);

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  // 설정에서 위치 권한을 켜고 돌아오면 GPS 감시를 다시 시작
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && permission === 'denied') setPermissionNonce((n) => n + 1);
    });
    return () => sub.remove();
  }, [permission]);

  const exitDemoMode = useCallback(() => {
    // 체험 중 옮겨 둔 가상 위치를 지워, 실제 GPS 판정에 섞이지 않게 한다
    setDemoMode(false);
    setUserLocation(null);
    setAccuracyM(null);
    setSpoofSuspected(false);
    lastFixRef.current = null;
  }, []);

  const handleDemoCheckIn = useCallback(() => {
    if (!currentSpot) return;
    if (currentSpot.lat != null && currentSpot.lng != null) setUserLocation({ lat: currentSpot.lat, lng: currentSpot.lng });
    void checkIn(currentSpot, { manual: true, distanceMeters: 0 });
  }, [currentSpot, checkIn]);

  const handleRateSpot = useCallback(
    async (rating: number) => {
      if (!ratingPrompt) return;
      const { spotId, name } = ratingPrompt;
      setRatingPrompt(null);
      const saved = await rateSpotCheckIn({ courseId, spotId, rating });
      showToast(saved ? `${name} · 별점 ${rating}점 저장` : `${name} · 별점을 저장하지 못했어요`, saved ? 'success' : 'warning');
    },
    [courseId, ratingPrompt, showToast],
  );

  const handleDemoModeStart = useCallback(() => {
    Alert.alert(
      '체험 모드',
      '전주에 있지 않아도 코스 수행 과정을 체험할 수 있어요.\n체험 체크인은 실제 GPS 기록과 구분되어 저장되고 랭킹에 반영되지 않아요.',
      [
        { text: '취소', style: 'cancel' },
        { text: '시작하기', onPress: () => setDemoMode(true) },
      ],
    );
  }, []);

  // ── GPS 감시: 완주했거나 체험 모드면 멈춰 배터리를 아낀다 ──
  const tracking = isInitialized && !isCompleted && !demoMode;
  useEffect(() => {
    if (!tracking) return;
    let subscription: Location.LocationSubscription | null = null;
    let active = true;
    (async () => {
      const current = await Location.getForegroundPermissionsAsync();
      const granted = current.status === 'granted' ? current : await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      if (granted.status !== 'granted') {
        setPermission('denied');
        return;
      }
      setPermission('granted');
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 2000 },
        (location) => {
          const fix = { lat: location.coords.latitude, lng: location.coords.longitude, t: location.timestamp };
          const prev = lastFixRef.current;
          if (prev && fix.t > prev.t) {
            const moved = calculateDistanceMeters(prev.lat, prev.lng, fix.lat, fix.lng) ?? 0;
            const speedMps = moved / Math.max(0.5, (fix.t - prev.t) / 1000);
            lastSpeedKmhRef.current = Number((speedMps * 3.6).toFixed(1));
            setSpoofSuspected(speedMps > MAX_HUMAN_SPEED_MPS);
          }
          lastFixRef.current = fix;
          setAccuracyM(location.coords.accuracy ?? null);
          setUserLocation({ lat: fix.lat, lng: fix.lng });
        },
      );
      // 구독이 끝나기 전에 화면을 떠났다면 바로 해제
      if (!active) subscription.remove();
    })().catch(() => setPermission('denied'));
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [tracking, permissionNonce]);

  const handleReviewSubmit = useCallback(
    async (rating: number, comment: string) => {
      // 리뷰 작성 시점 완주율을 함께 저장 → 70% 미만 리뷰는 가중치 1/3로 반영
      await saveReview({ courseId, rating, comment, completionRate: progressPct });
      setShowReviewModal(false);
      setReviewed(true);
      showToast('리뷰를 남겨 주셔서 고마워요!');
    },
    [courseId, progressPct, showToast],
  );

  const handleReset = useCallback(() => {
    Alert.alert('진행 상태 초기화', '방문 기록을 모두 지우고 처음부터 다시 시작합니다.\n(작성한 리뷰는 유지됩니다)', [
      { text: '취소', style: 'cancel' },
      {
        text: '초기화',
        style: 'destructive',
        onPress: async () => {
          if (await clearTraceProgress(courseId)) {
            setVisitedSpotIds([]);
            setRatingPrompt(null);
          } else {
            Alert.alert('초기화하지 못했어요', '서버에 연결한 뒤 다시 시도해 주세요. 방문 기록은 그대로 있습니다.');
          }
        },
      },
    ]);
  }, [courseId]);

  if (!course) {
    return (
      <Screen>
        <ScreenHeader title="코스 수행" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={type.body}>{courseStatus === 'missing' ? '코스를 찾을 수 없어요.' : '코스를 불러오는 중…'}</Text>
        </View>
      </Screen>
    );
  }

  const statusOf = (id: string): SpotStatus => (visitedSet.has(id) ? 'visited' : id === currentSpot?.id ? 'current' : 'upcoming');

  return (
    <Screen>
      <ScreenHeader
        eyebrow={isCompleted ? '완주' : demoMode ? '체험 모드 · 가상 이동' : '코스 수행 중'}
        title={course.title}
        onBack={() => navigation.goBack()}
        right={<Text style={styles.headerProgress} accessibilityLabel={`${totalCount}곳 중 ${visitedCount}곳 방문`}>{visitedCount}/{totalCount}</Text>}
      />
      <View style={styles.progressStrip}>
        <ProgressBar pct={progressPct} color={colors.brand} height={7} />
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {ratingPrompt && <RatingPrompt name={ratingPrompt.name} onRate={handleRateSpot} onDismiss={() => setRatingPrompt(null)} />}

        {isCompleted ? (
          <CompletionCard
            title={course.title}
            total={totalCount}
            demo={demoMode || usedDemo}
            reviewed={reviewed}
            onReview={() => setShowReviewModal(true)}
          />
        ) : currentSpot && !demoMode ? (
          <NextSpotCard
            spot={currentSpot}
            distanceM={distanceToCurrent}
            accuracyM={accuracyM}
            permission={permission}
            spoofSuspected={spoofSuspected}
            canCheckIn={canGpsCheckIn}
          />
        ) : null}

        <CourseMapPreview
          spots={allSpots}
          visitedSpotIds={visitedSpotIds}
          activeSpotId={currentSpot?.id ?? null}
          userLocation={userLocation}
          height={240}
        />

        {!demoMode && !isCompleted && (
          <Pressable onPress={handleDemoModeStart} accessibilityRole="button" style={styles.demoEntry}>
            <Text style={styles.demoEntryText}>
              지금 전주에 없다면? <Text style={styles.demoEntryStrong}>체험 모드로 둘러보기 →</Text>
            </Text>
          </Pressable>
        )}

        <SpotTimeline spots={allSpots} statusOf={statusOf} />

        {visitedCount > 0 && (
          <Pressable onPress={handleReset} accessibilityRole="button" style={styles.resetBtn}>
            <Text style={styles.resetText}>진행 상태 초기화</Text>
          </Pressable>
        )}
      </ScrollView>

      <BottomBar>
        {isCompleted ? (
          <Button title="홈으로 돌아가기" variant="outline" onPress={() => navigation.popToTop()} />
        ) : demoMode ? (
          <>
            <Button
              title={`${currentSpot?.name ?? '다음 지점'} 도착하기`}
              subtitle="체험 모드 · 가상 이동"
              onPress={handleDemoCheckIn}
            />
            <Button title="체험 모드 끝내기" variant="ghost" color={colors.textMuted} onPress={exitDemoMode} />
          </>
        ) : (
          <View style={styles.autoBar} accessibilityLiveRegion="polite">
            <View style={[styles.liveDot, { backgroundColor: permission === 'granted' ? colors.brand : colors.textMuted }]} />
            <View style={styles.flex}>
              <Text style={styles.autoTitle}>
                GPS 자동 체크인 {permission === 'granted' ? '켜짐' : permission === 'checking' ? '준비 중' : '꺼짐'}
              </Text>
              <Text style={styles.autoSub} numberOfLines={1}>
                {currentSpot ? `다음: ${currentSpot.name}` : '다음 목적지 확인 중'}
              </Text>
            </View>
            {distanceToCurrent != null && <Text style={[styles.autoDist, { color: colors.text }]}>{formatDistanceM(distanceToCurrent)}</Text>}
          </View>
        )}
      </BottomBar>

      <Toast toast={toast} bottom={demoMode ? 172 : 116} />

      <ReviewModal
        visible={showReviewModal}
        courseTitle={course.title}
        onClose={() => setShowReviewModal(false)}
        onSubmit={handleReviewSubmit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.lg, paddingBottom: space.xxl },
  headerProgress: { color: colors.text, fontSize: 15, fontWeight: '800' },
  progressStrip: { paddingHorizontal: space.xl, paddingTop: space.sm },

  nextHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: space.sm },
  nextLabel: { ...type.bodyStrong, fontSize: 13, color: colors.text },
  nextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  nextName: { ...type.title, fontSize: 21 },
  nextAddr: { ...type.caption, marginTop: 3 },
  distBlock: { alignItems: 'flex-end' },
  distValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8 },
  distUnit: { ...type.micro, marginTop: -2 },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md + 2,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  statusText: { flex: 1, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  accuracy: { ...type.caption, fontSize: 11, marginTop: space.sm, textAlign: 'right' },
  settingsBtn: { marginTop: space.md, minHeight: 44 },

  tlRow: { flexDirection: 'row', gap: space.md },
  tlRail: { alignItems: 'center', width: 30 },
  tlDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlDotText: { fontSize: 12, fontWeight: '800', color: colors.textMuted },
  tlLine: { flex: 1, width: 2, minHeight: 14, marginVertical: 2, backgroundColor: colors.border, borderRadius: 1 },
  tlBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: 5, paddingBottom: space.lg, flexWrap: 'wrap' },
  tlName: { ...type.bodyStrong, fontSize: 14.5, flexShrink: 1 },
  tlNameDone: { color: colors.textMuted, textDecorationLine: 'line-through' },

  ratingCard: { borderWidth: 1, borderColor: colors.border },
  ratingHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  ratingTitle: { ...type.headline, fontSize: 15 },
  ratingSub: { ...type.caption, marginTop: 3 },
  ratingDismiss: { ...type.caption, fontWeight: '700' },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: space.md, marginTop: space.md },

  doneCard: { alignItems: 'center', backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border, paddingVertical: space.xxl },
  trophy: { marginBottom: space.sm },
  doneTitle: { ...type.title, fontSize: 24, color: colors.text },
  doneText: { ...type.body, textAlign: 'center', marginTop: 6 },
  doneNote: { ...type.caption, marginTop: space.sm },
  doneBtn: { marginTop: space.lg, alignSelf: 'stretch' },

  demoEntry: { alignItems: 'center', paddingVertical: space.md, marginBottom: space.md, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  demoEntryText: { ...type.caption, fontSize: 13 },
  demoEntryStrong: { color: colors.text, fontWeight: '800' },
  resetBtn: { alignItems: 'center', paddingVertical: space.sm },
  resetText: { ...type.caption, textDecorationLine: 'underline' },

  autoBar: { paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  autoTitle: { ...type.bodyStrong, fontSize: 13.5 },
  autoSub: { ...type.caption, marginTop: 1 },
  autoDist: { fontSize: 16, fontWeight: '800' },
});
