import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ImageBackground,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import mockCourses from '../data/mockCourses';
import { getCourseImage } from '../data/courseImages';
import type { Course } from '../types/course';
import type { RootStackParamList } from '../navigation/types';
import { deleteUserCourse, getUserCourses } from '../utils/courseStorage';
import { fetchCourses, fetchJeonjuFestivals, type JeonjuFestival } from '../api/backendApi';
import { calculateDistanceMeters } from '../utils/distance';
import { getTravelProfile } from '../utils/profileStorage';
import { compareRanking, formatAverageRating, formatCompletionRate, isVerifiedCourse, MIN_VERIFIED_PERFORMERS, scoreOf } from '../utils/courseMetrics';
import { PressableScale } from '../components/ui/PressableScale';
import { Badge, Skeleton, StatRow } from '../components/ui/primitives';
import { Button } from '../components/ui/Button';
import { accentFor, colors, hitSlop, radius, shadows, space, type } from '../theme';

type HomeNavProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;
type SyncState = 'syncing' | 'live' | 'offline';


// ─── 코스 사진 카드 ───────────────────────────────────────────────────────────

function PhotoCard({
  course,
  rank,
  mine,
  onPress,
  onLongPress,
}: {
  course: Course;
  rank?: number;
  mine?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const imageUrl = getCourseImage(course);
  const verified = isVerifiedCourse(course);

  const overlay = (
    <LinearGradient
      colors={['rgba(15,23,42,0.35)', 'rgba(15,23,42,0)', 'rgba(15,23,42,0.78)']}
      locations={[0, 0.4, 1]}
      style={styles.photoOverlay}
    >
      <View style={styles.badgeRow}>
        {mine ? <Badge label="MY" tone="solid" /> : rank && verified ? <Badge label={`TOP ${rank}`} tone="solid" /> : <Badge label="신규" tone="glass" />}
        <Badge label={course.theme} tone="glass" />
      </View>
      <View>
        <Text style={styles.photoTitle} numberOfLines={1}>{course.title}</Text>
        <Text style={styles.photoMeta}>
          {course.area} · {course.distance} · {course.spotCount}곳
        </Text>
      </View>
    </LinearGradient>
  );

  return (
    <PressableScale
      style={styles.photoCard}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityLabel={`${rank && verified ? `${rank}위 ` : ''}${course.title}, ${course.theme} 코스, ${course.distance}, ${course.spotCount}곳`}
      accessibilityHint={mine ? '길게 누르면 삭제할 수 있어요' : '코스 상세 보기'}
      accessibilityActions={mine ? [{ name: 'delete', label: '코스 삭제' }] : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') onLongPress?.();
      }}
    >
      {imageUrl ? (
        <ImageBackground source={{ uri: imageUrl }} style={styles.photo} resizeMode="cover">
          {overlay}
        </ImageBackground>
      ) : (
        <View style={[styles.photo, { backgroundColor: accentFor(course.theme) }]}>{overlay}</View>
      )}
      {verified && !mine && (
        <View style={styles.photoStats}>
          <StatRow
            items={[
              { label: 'TRIPICK', value: scoreOf(course).toFixed(1), color: colors.brand },
              { label: '완주율', value: formatCompletionRate(course) },
              { label: '만족도', value: `★ ${formatAverageRating(course)}` },
              { label: '수행자', value: `${course.performers}명` },
            ]}
          />
        </View>
      )}
    </PressableScale>
  );
}

/** 상위 5위 밖 코스를 위한 한 줄 카드 */
function CourseRow({ course, onPress }: { course: Course; onPress: () => void }) {
  const imageUrl = getCourseImage(course);
  return (
    <PressableScale onPress={onPress} style={styles.row} scaleTo={0.98} accessibilityLabel={`${course.title}, ${course.theme}, ${course.distance}`}>
      {imageUrl ? (
        <ImageBackground source={{ uri: imageUrl }} style={styles.rowThumb} imageStyle={styles.rowThumbImg} />
      ) : (
        <View style={[styles.rowThumb, { backgroundColor: accentFor(course.theme) }]} />
      )}
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>{course.title}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {course.theme} · {course.distance} · {course.spotCount}곳
          {course.performers > 0 ? ` · 수행자 ${course.performers}명` : ''}
        </Text>
      </View>
      <Text style={styles.rowChevron}>›</Text>
    </PressableScale>
  );
}

// ─── 전주 축제·행사 (TourAPI) ─────────────────────────────────────────────────

function formatFestivalDate(yyyymmdd: string): string {
  if (yyyymmdd.length !== 8) return '';
  return `${parseInt(yyyymmdd.slice(4, 6), 10)}.${parseInt(yyyymmdd.slice(6, 8), 10)}`;
}

function FestivalStrip({ festivals }: { festivals: JeonjuFestival[] }) {
  if (festivals.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title="지금 전주는" right={<Text style={styles.source}>한국관광공사 TourAPI</Text>} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.festStrip}>
        {festivals.map((f) => (
          <View
            key={f.id}
            style={styles.festCard}
            accessible
            accessibilityLabel={`${f.title}, ${formatFestivalDate(f.startDate)}부터 ${formatFestivalDate(f.endDate)}까지${f.isOngoing ? ', 진행 중' : ''}`}
          >
            {f.imageUrl ? (
              <ImageBackground source={{ uri: f.imageUrl }} style={styles.festImage} imageStyle={styles.festImageRadius} resizeMode="cover">
                {f.isOngoing && <Badge label="진행 중" tone="solid" />}
              </ImageBackground>
            ) : (
              <View style={[styles.festImage, styles.festFallback]}>
                <Text style={styles.festFallbackIcon}>🎪</Text>
              </View>
            )}
            <Text style={styles.festTitle} numberOfLines={1}>{f.title}</Text>
            <Text style={styles.festDate}>
              {formatFestivalDate(f.startDate)} – {formatFestivalDate(f.endDate)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function SectionHeader({ title, right, sub }: { title: string; right?: React.ReactNode; sub?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
        {right}
      </View>
      {sub ? <Text style={styles.sectionSub}>{sub}</Text> : null}
    </View>
  );
}

// ─── 산정식 안내 시트 ─────────────────────────────────────────────────────────

function ScoreInfoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="닫기">
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + space.xl }]} onPress={() => {}} accessibilityViewIsModal>
          <View style={styles.grabber} />
          <Text style={styles.sheetTitle} accessibilityRole="header">랭킹은 이렇게 만들어져요</Text>
          <View style={styles.formula}>
            <Text style={styles.formulaText}>
              TRIPICK Score = (완주율 × 50% + 만족도 × 30% + 수행자 수 × 20%) × (1 + 숨은 전주 보너스)
            </Text>
          </View>
          {[
            ['📍', '광고나 리뷰 조작 없이, GPS로 검증된 실제 수행 데이터만 사용해요.'],
            ['✅', `수행자 ${MIN_VERIFIED_PERFORMERS}명 이상 모인 코스부터 검증 랭킹에 올라가요.`],
            ['🌱', '한옥마을 밖 코스 +20%, 다른 여행자의 체크인으로 검증된 숨은 스팟 1곳당 +10% (최대 +20%)'],
          ].map(([icon, text]) => (
            <View key={icon} style={styles.sheetRow}>
              <Text style={styles.sheetIcon}>{icon}</Text>
              <Text style={styles.sheetText}>{text}</Text>
            </View>
          ))}
          <Button title="확인" color={colors.navy} onPress={onClose} style={{ marginTop: space.lg }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ─── 화면 ─────────────────────────────────────────────────────────────────────

export function HomeScreen() {
  const navigation = useNavigation<HomeNavProp>();
  const insets = useSafeAreaInsets();

  const [allCourses, setAllCourses] = useState<Course[]>(mockCourses);
  const [userCourses, setUserCourses] = useState<Course[]>([]);
  const [festivals, setFestivals] = useState<JeonjuFestival[]>([]);
  const [sync, setSync] = useState<SyncState>('syncing');
  const [refreshing, setRefreshing] = useState(false);
  const [nearbyPrompt, setNearbyPrompt] = useState<{ placeName: string; courses: Course[] } | null>(null);
  const [scoreInfoVisible, setScoreInfoVisible] = useState(false);

  const { ranked, rest, isRankingActive, totalPerformers } = useMemo(() => {
    // 내가 만든 코스는 위 섹션에 따로 보여 주므로 아래 목록에서는 뺀다 (랭킹에 오른 경우는 유지)
    const mineIds = new Set(userCourses.map((c) => c.id));
    const verified = allCourses.filter(isVerifiedCourse).sort(compareRanking);
    const active = verified.length > 0;
    const top = (active ? verified : allCourses).slice(0, 5);
    const topIds = new Set(top.map((c) => c.id));
    return {
      ranked: top,
      rest: allCourses.filter((c) => !topIds.has(c.id) && !mineIds.has(c.id)),
      isRankingActive: active,
      totalPerformers: allCourses.reduce((s, c) => s + c.performers, 0),
    };
  }, [allCourses, userCourses]);

  const load = useCallback(async () => {
    const [mine, server, fest] = await Promise.all([getUserCourses(), fetchCourses(), fetchJeonjuFestivals()]);
    setUserCourses(mine);
    if (server) {
      if (server.length > 0) setAllCourses(server);
      setSync('live');
    } else {
      setSync('offline');
    }
    if (fest) setFestivals(fest);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleDeleteUserCourse = useCallback(
    (course: Course) => {
      Alert.alert('코스 삭제', `"${course.title}"를 삭제할까요?\n수행 기록과 리뷰도 함께 삭제됩니다.`, [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            await deleteUserCourse(course.id);
            await load();
          },
        },
      ]);
    },
    [load],
  );

  // ── 근처 코스 알림 ──
  // 코스 목록이 바뀔 때마다 위치 구독을 다시 만들지 않도록 최신 목록은 ref로 읽는다.
  const coursesRef = useRef(allCourses);
  coursesRef.current = allCourses;
  const notifiedPlaceRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let subscription: Location.LocationSubscription | null = null;

    (async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted' || !active) return;
      const profile = await getTravelProfile();
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 15000 },
        async ({ coords }) => {
          if (!active) return;
          const nearby = coursesRef.current
            .map((course) => {
              let best: { spot: Course['spots'][number]; d: number } | null = null;
              for (const spot of course.spots) {
                if (spot.lat == null || spot.lng == null) continue;
                const d = calculateDistanceMeters(coords.latitude, coords.longitude, spot.lat, spot.lng) ?? Infinity;
                if (!best || d < best.d) best = { spot, d };
              }
              return best ? { ...course, distanceMeters: best.d, closestSpot: best.spot } : null;
            })
            .filter((c): c is Course & { distanceMeters: number; closestSpot: Course['spots'][number] } => !!c && c.distanceMeters <= 1500)
            .sort((a, b) => Number(b.theme === profile.travelStyle) - Number(a.theme === profile.travelStyle) || a.distanceMeters - b.distanceMeters)
            .slice(0, 5);

          const nearest = nearby[0];
          if (!nearest || nearest.distanceMeters > 350 || notifiedPlaceRef.current === nearest.closestSpot.name) return;
          notifiedPlaceRef.current = nearest.closestSpot.name;
          setNearbyPrompt({ placeName: nearest.closestSpot.name, courses: nearby });

          const notif = await Notifications.requestPermissionsAsync();
          if (notif.status === 'granted') {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `현재 ${nearest.closestSpot.name}에 있네요!`,
                body: `${profile.nickname}님에게 추천하고 싶은 코스 ${nearby.length}개가 있어요.`,
                data: { placeName: nearest.closestSpot.name },
              },
              trigger: null,
            });
          }
        },
      );
      if (!active) subscription.remove();
    })().catch(() => {});

    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  const openCourse = (id: string) => navigation.navigate('CourseDetail', { courseId: id });

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.xxxl }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} />}
      >
        {/* ── 헤더 ── */}
        <View style={styles.topRow}>
          <View>
            <Text style={styles.brand} accessibilityRole="header">TRIPICK</Text>
            <Text style={styles.tagline}>직접 걸어서 검증하는 전주 여행 코스</Text>
          </View>
          <Pressable
            onPress={() => navigation.navigate('Profile')}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel="내 여행 취향과 계정"
            style={({ pressed }) => [styles.profileBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.profileIcon}>👤</Text>
          </Pressable>
        </View>

        {sync === 'offline' && (
          <View style={styles.syncNote} accessibilityLiveRegion="polite">
            <Text style={styles.syncText}>서버에 연결하지 못해 예시 데이터를 보여 드려요 · 아래로 당겨 새로고침</Text>
          </View>
        )}

        {totalPerformers >= MIN_VERIFIED_PERFORMERS && (
          <View style={styles.hero}>
            <StatRow
              dark
              items={[
                { label: '등록 코스', value: `${allCourses.length}` },
                { label: '총 수행자', value: `${totalPerformers}` },
                { label: '검증 코스', value: `${allCourses.filter(isVerifiedCourse).length}` },
              ]}
            />
          </View>
        )}

        {nearbyPrompt && (
          <PressableScale
            style={styles.nearby}
            onPress={() => navigation.navigate('NearbyCourses', nearbyPrompt)}
            accessibilityLabel={`현재 ${nearbyPrompt.placeName} 근처, 주변 코스 ${nearbyPrompt.courses.length}개 보기`}
          >
            <View style={styles.nearbyPulse} />
            <View style={styles.flex}>
              <Text style={styles.nearbyTitle}>현재 {nearbyPrompt.placeName}에 있네요!</Text>
              <Text style={styles.nearbyText}>취향에 맞는 주변 코스 {nearbyPrompt.courses.length}개 보기</Text>
            </View>
            <Text style={styles.nearbyArrow}>›</Text>
          </PressableScale>
        )}

        {/* ── 스마트 코스 만들기 ── */}
        <PressableScale style={styles.smart} onPress={() => navigation.navigate('SmartCourse')} accessibilityLabel="스마트 코스 만들기">
          <LinearGradient colors={[colors.brand, '#0e6b55']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.smartInner}>
            <View style={styles.flex}>
              <Text style={styles.smartTitle}>스마트 코스 만들기</Text>
              <Text style={styles.smartDesc}>스타일 · 시간 · 이동 방식만 고르면{'\n'}가까운 곳끼리 묶은 나만의 전주 코스 완성</Text>
            </View>
            <View style={styles.smartIcon}>
              <Text style={styles.smartIconText}>✦</Text>
            </View>
          </LinearGradient>
        </PressableScale>

        <FestivalStrip festivals={festivals} />

        {userCourses.length > 0 && (
          <View style={styles.section}>
            <SectionHeader title="내가 만든 코스" right={<Text style={styles.source}>{userCourses.length}개 · 길게 눌러 삭제</Text>} />
            {userCourses.map((course) => (
              <PhotoCard key={course.id} course={course} mine onPress={() => openCourse(course.id)} onLongPress={() => handleDeleteUserCourse(course)} />
            ))}
          </View>
        )}

        {/* ── 랭킹 ── */}
        <View style={styles.section}>
          <SectionHeader
            title={isRankingActive ? '검증된 코스 TOP 5' : '새로 열린 코스'}
            sub={isRankingActive ? undefined : '마음에 드는 코스의 첫 수행자가 되어 보세요'}
            right={
              <Pressable
                onPress={() => setScoreInfoVisible(true)}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel="랭킹 산정 방식 보기"
                style={styles.infoBtn}
              >
                <Text style={styles.infoBtnText}>?</Text>
              </Pressable>
            }
          />
          {sync === 'syncing' && ranked.length === 0 ? (
            <>
              <Skeleton height={208} />
              <Skeleton height={208} />
            </>
          ) : ranked.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>아직 등록된 코스가 없어요</Text>
            </View>
          ) : (
            ranked.map((course, i) => <PhotoCard key={course.id} course={course} rank={i + 1} onPress={() => openCourse(course.id)} />)
          )}
        </View>

        {rest.length > 0 && (
          <View style={styles.section}>
            <SectionHeader title="더 많은 코스" right={<Text style={styles.source}>{rest.length}개</Text>} />
            <View style={styles.rowList}>
              {rest.map((course) => (
                <CourseRow key={course.id} course={course} onPress={() => openCourse(course.id)} />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <ScoreInfoSheet visible={scoreInfoVisible} onClose={() => setScoreInfoVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { paddingHorizontal: space.xl },

  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.xl },
  brand: { ...type.display, fontSize: 28, letterSpacing: -0.8 },
  tagline: { ...type.caption, fontSize: 13, marginTop: 1 },
  profileBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadows.card,
  },
  profileIcon: { fontSize: 18 },

  syncNote: { backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: space.md, marginBottom: space.lg },
  syncText: { fontSize: 12, fontWeight: '600', color: colors.warning },

  hero: { backgroundColor: colors.navy, borderRadius: radius.lg, paddingVertical: space.lg, marginBottom: space.lg },

  nearby: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.lg,
    borderWidth: 1,
    borderColor: colors.brandBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    ...shadows.card,
  },
  nearbyPulse: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.live, borderWidth: 3, borderColor: '#d1fae5' },
  nearbyTitle: { ...type.bodyStrong, color: colors.brand },
  nearbyText: { ...type.caption, marginTop: 2 },
  nearbyArrow: { color: colors.brand, fontSize: 26, fontWeight: '600' },

  smart: { borderRadius: radius.xl, marginBottom: space.xxl, ...shadows.raised },
  smartInner: { borderRadius: radius.xl, padding: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.md },
  smartTitle: { color: colors.textOnDark, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, marginBottom: 6 },
  smartDesc: { color: colors.textOnDarkMuted, fontSize: 13, lineHeight: 19 },
  smartIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  smartIconText: { color: colors.textOnDark, fontSize: 24 },

  section: { marginBottom: space.xl },
  sectionHeader: { marginBottom: space.md },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { ...type.title, fontSize: 19 },
  sectionSub: { ...type.caption, fontSize: 13, marginTop: 3 },
  source: { ...type.micro, fontWeight: '600' },
  infoBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBtnText: { fontSize: 12, fontWeight: '800', color: colors.textMuted },

  photoCard: { borderRadius: radius.xl, marginBottom: space.lg, overflow: 'hidden', backgroundColor: colors.surface, ...shadows.raised },
  photo: { height: 208, backgroundColor: '#1f2937' },
  photoOverlay: { flex: 1, padding: space.lg, justifyContent: 'space-between' },
  badgeRow: { flexDirection: 'row', gap: 6 },
  photoTitle: { color: colors.textOnDark, fontSize: 20, fontWeight: '800', letterSpacing: -0.4, marginBottom: 3 },
  photoMeta: { color: colors.textOnDarkMuted, fontSize: 13, fontWeight: '600' },
  photoStats: { paddingVertical: space.md },

  rowList: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...shadows.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowThumb: { width: 56, height: 56, borderRadius: radius.md, overflow: 'hidden' },
  rowThumbImg: { borderRadius: radius.md },
  rowBody: { flex: 1 },
  rowTitle: { ...type.bodyStrong, fontSize: 15 },
  rowMeta: { ...type.caption, marginTop: 3 },
  rowChevron: { color: colors.textDisabled, fontSize: 24 },

  festStrip: { gap: space.md, paddingRight: space.xl },
  festCard: { width: 168 },
  festImage: {
    width: 168,
    height: 108,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md + 2,
    overflow: 'hidden',
    padding: space.sm,
    marginBottom: space.sm,
  },
  festImageRadius: { borderRadius: radius.md + 2 },
  festFallback: { alignItems: 'center', justifyContent: 'center' },
  festFallbackIcon: { fontSize: 30 },
  festTitle: { ...type.bodyStrong, fontSize: 13 },
  festDate: { ...type.caption, fontSize: 11.5, marginTop: 2 },

  empty: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xxl, alignItems: 'center' },
  emptyText: { ...type.caption, fontSize: 13, fontWeight: '600' },

  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, padding: space.xxl },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: space.lg },
  sheetTitle: { ...type.title, fontSize: 19, marginBottom: space.md },
  formula: { backgroundColor: colors.brandSoft, borderRadius: radius.md, padding: space.md, marginBottom: space.lg },
  formulaText: { fontSize: 13, fontWeight: '700', color: colors.brand, lineHeight: 20 },
  sheetRow: { flexDirection: 'row', gap: space.md, marginBottom: space.md },
  sheetIcon: { fontSize: 16, width: 22 },
  sheetText: { ...type.body, fontSize: 13.5, flex: 1 },
});
