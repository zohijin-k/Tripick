import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  ImageBackground,
  Keyboard,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CourseCover } from '../components/ui/CourseCover';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import mockCourses from '../data/mockCourses';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RouteGlyph } from '../components/map/RouteGlyph';
import { Glass } from '../components/ui/Glass';
import { HomeDock } from '../components/HomeDock';
import { discoverCourses } from '../utils/courseDiscovery';
import type { Course } from '../types/course';
import type { RootStackParamList } from '../navigation/types';
import { deleteUserCourse, getUserCourses } from '../utils/courseStorage';
import { fetchCourses, fetchJeonjuFestivals, type JeonjuFestival } from '../api/backendApi';
import { calculateDistanceMeters } from '../utils/distance';
import { getTravelProfile } from '../utils/profileStorage';
import {
  formatAverageRating,
  formatCompletionRate,
  isVerifiedCourse,
  MIN_VERIFIED_PERFORMERS,
  scoreOf,
} from '../utils/courseMetrics';
import { PressableScale } from '../components/ui/PressableScale';
import { Badge, Skeleton, StatRow } from '../components/ui/primitives';
import { Button } from '../components/ui/Button';
import { Toast, useToast } from '../components/ui/Toast';
import { colors, hitSlop, radius, shadows, space, type } from '../theme';

type HomeNavProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;
type SyncState = 'syncing' | 'live' | 'offline';

// ─── 코스 목록 ───────────────────────────────────────────────────────────

function CourseCard({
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
  const { width } = useWindowDimensions();
  const coverHeight = Math.min(320, Math.max(184, (width - space.xl * 2) / 1.68));
  const verified = isVerifiedCourse(course);
  const departure = course.spots[0] ? `${course.spots[0].name} 출발` : '';
  const score = verified ? scoreOf(course).toFixed(1) : '';
  const metrics =
    verified && !mine
      ? `, 트리픽 ${score}점, 완주율 ${formatCompletionRate(course)}, 만족도 ${formatAverageRating(course)}, 수행자 ${course.performers}명`
      : '';
  const label = verified ? (rank ? `${rank}위` : undefined) : mine ? undefined : '신규';
  const meta = `${departure || course.area} · ${course.distance} · ${course.spotCount}곳`;
  const badges = (photo: boolean) => (
    <View style={styles.badges}>
      {label && <Badge label={label} tone={photo ? 'glass' : 'neutral'} />}
      <Badge label={course.theme} tone={photo ? 'glass' : 'neutral'} />
    </View>
  );
  return (
    <PressableScale
      style={styles.course}
      scaleTo={0.985}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityLabel={`${rank && verified ? `${rank}위 ` : ''}${course.title}, ${course.theme} 코스, ${course.distance}, ${course.spotCount}곳${departure ? `, ${departure}` : ''}${metrics}`}
      accessibilityHint={mine ? '길게 누르면 삭제할 수 있어요' : '코스 상세 보기'}
      accessibilityActions={mine ? [{ name: 'delete', label: '코스 삭제' }] : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') onLongPress?.();
      }}
    >
      <CourseCover
        course={course}
        style={styles.photoCard}
        fallback={
          <View style={styles.routeCard}>
            <RouteGlyph spots={course.spots} />
            <View style={styles.flex}>
              {badges(false)}
              <Text style={styles.routeTitle} numberOfLines={2}>
                {course.title}
              </Text>
              <Text style={type.caption}>{meta}</Text>
            </View>
          </View>
        }
      >
        <LinearGradient
          colors={['#00000022', '#00000000', '#00000022', '#000000cc']}
          locations={[0, 0.28, 0.45, 1]}
          style={[styles.shade, { minHeight: coverHeight }]}
        >
          {badges(true)}
          <View>
            <Text style={styles.photoTitle} numberOfLines={2}>
              {course.title}
            </Text>
            <Text style={styles.photoMeta} numberOfLines={2}>
              {meta}
            </Text>
          </View>
        </LinearGradient>
      </CourseCover>
      {verified && !mine && (
        <View style={styles.stats}>
          <Text style={styles.statScore}>TRIPICK {score}</Text>
          <Text style={styles.stat}>완주율 {formatCompletionRate(course)}</Text>
          <Text style={[styles.stat, { color: colors.brand }]}>★ {formatAverageRating(course)}</Text>
          <Text style={styles.stat}>수행자 {course.performers}명</Text>
        </View>
      )}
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
              <ImageBackground
                source={{ uri: f.imageUrl }}
                style={styles.festImage}
                imageStyle={styles.festImageRadius}
                resizeMode="cover"
              >
                {f.isOngoing && <Badge label="진행 중" tone="solid" />}
              </ImageBackground>
            ) : (
              <View style={[styles.festImage, styles.festFallback]}>
                <Ionicons name="calendar-outline" size={28} color={colors.textMuted} />
              </View>
            )}
            <Text style={styles.festTitle} numberOfLines={1}>
              {f.title}
            </Text>
            <Text style={styles.festDate}>
              {formatFestivalDate(f.startDate)} – {formatFestivalDate(f.endDate)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function SectionHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
    </View>
  );
}

// ─── 산정식 안내 시트 ─────────────────────────────────────────────────────────

function ScoreInfoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="닫기" />
        <Glass curve={radius.sheet} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={{ padding: space.xxl, paddingBottom: insets.bottom + space.xl }}>
            <View style={styles.grabber} />
            <Text style={styles.sheetTitle} accessibilityRole="header">
              랭킹은 이렇게 만들어져요
            </Text>
            <View style={styles.formula}>
              <Text style={styles.formulaText}>
                TRIPICK Score = (완주율 × 50% + 만족도 × 30% + 수행자 수 × 20%) × (1 + 숨은 전주 보너스)
              </Text>
            </View>
            {(
              [
                ['navigate-outline', 'GPS로 인증한 방문과 완주 기록을 기준으로 계산해요.'],
                ['checkmark-circle-outline', `수행자 ${MIN_VERIFIED_PERFORMERS}명 이상 모인 코스부터 검증 랭킹에 올라가요.`],
                ['leaf-outline', '한옥마을 밖 코스 +20%, 다른 여행자의 체크인으로 검증된 숨은 스팟 1곳당 +10% (최대 +20%)'],
              ] as const
            ).map(([icon, text]) => (
              <View key={icon} style={styles.sheetRow}>
                <Ionicons name={icon} size={19} color={colors.text} />
                <Text style={styles.sheetText}>{text}</Text>
              </View>
            ))}
            <Button title="확인" color={colors.text} onPress={onClose} style={{ marginTop: space.lg }} />
          </ScrollView>
        </Glass>
      </View>
    </Modal>
  );
}

// ─── 화면 ─────────────────────────────────────────────────────────────────────

export function HomeScreen() {
  const navigation = useNavigation<HomeNavProp>();
  const insets = useSafeAreaInsets();

  const [allCourses, setAllCourses] = useState<Course[]>(mockCourses);
  const [userCourses, setUserCourses] = useState<Course[]>([]);
  const [loadingMine, setLoadingMine] = useState(true);
  const loadId = useRef(0);
  const [festivals, setFestivals] = useState<JeonjuFestival[]>([]);
  const [sync, setSync] = useState<SyncState>('syncing');
  const [refreshing, setRefreshing] = useState(false);
  const [nearbyPrompt, setNearbyPrompt] = useState<{ placeName: string; courses: Course[] } | null>(null);
  const [scoreInfoVisible, setScoreInfoVisible] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const { params } = useRoute<RouteProp<RootStackParamList, 'Home'>>();
  const mine = params?.mine ?? false;
  const saved = params?.saved;
  const { toast, show } = useToast();
  const [latestId, setLatestId] = useState<string>();
  const myCourses = useMemo(() => {
    const latest = userCourses.find((course) => course.id === latestId);
    return latest ? [latest, ...userCourses.filter((course) => course !== latest)] : userCourses;
  }, [userCourses, latestId]);
  useEffect(() => {
    if (!saved) return;
    if (saved.kind === 'course') {
      setLatestId(saved.id);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      show(saved.localOnly ? '이 기기에만 코스를 저장했어요' : '내 코스에 저장했어요');
    } else {
      show(saved.localOnly ? '이 기기에만 취향을 저장했어요' : '여행 취향을 저장했어요');
    }
    navigation.setParams({ saved: undefined });
  }, [saved, navigation, show]);
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState<string | null>(null);
  const { ranked, rest, results, themes, verifiedCount } = useMemo(
    () => discoverCourses(allCourses, userCourses, query, theme),
    [allCourses, userCourses, query, theme],
  );
  const filtering = !!(query.trim() || theme);
  const totalPerformers = allCourses.reduce((sum, course) => sum + course.performers, 0);
  const filterRef = useRef<ScrollView>(null);
  const reset = () => {
    filterRef.current?.scrollTo({ x: 0, animated: false });
    setQuery('');
    setTheme(null);
    Keyboard.dismiss();
  };

  useEffect(() => {
    if (mine) {
      setQuery('');
      setTheme(null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [mine]);

  const load = useCallback(async () => {
    // 축제 응답이 늦어도 방금 저장한 내 코스를 먼저 보여 준다.
    const id = ++loadId.current;
    setLoadingMine(true);
    const mineRequest = getUserCourses().then((courses) => {
      if (id !== loadId.current) return;
      setUserCourses(courses);
      setLoadingMine(false);
    });
    const [, server, fest] = await Promise.all([mineRequest, fetchCourses(), fetchJeonjuFestivals()]);
    if (id !== loadId.current) return;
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
            .filter(
              (c): c is Course & { distanceMeters: number; closestSpot: Course['spots'][number] } =>
                !!c && c.distanceMeters <= 1500,
            )
            .sort(
              (a, b) =>
                Number(b.theme === profile.travelStyle) - Number(a.theme === profile.travelStyle) ||
                a.distanceMeters - b.distanceMeters,
            )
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
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: insets.bottom + 112 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} />
        }
      >
        <View style={styles.header}>
          <View style={styles.topRow}>
            <View style={styles.logo} accessible={false}>
              <Image source={require('../../assets/splash-icon.png')} style={styles.mark} />
            </View>
            <Text style={styles.brand}>TRIPICK</Text>
            <PressableScale onPress={() => navigation.navigate('Profile')} accessibilityLabel="내 여행 취향과 계정">
              <View style={styles.profileBtn}>
                <Ionicons name="person-outline" size={20} color={colors.text} />
              </View>
            </PressableScale>
          </View>
          {mine ? (
            <Button title="새 코스 만들기" variant="outline" icon="add" onPress={() => navigation.navigate('SmartCourse')} />
          ) : (
            <View style={styles.search}>
              <Ionicons name="search" color={colors.text} size={22} />
              <TextInput
                selectionColor={colors.brand}
                style={styles.searchInput}
                accessibilityLabel="코스 검색"
                placeholder="전주 코스, 장소, 테마 검색"
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
                autoCorrect={false}
              />
              {query.length > 0 && (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={hitSlop}
                  accessibilityLabel="검색어 지우기"
                  accessibilityRole="button"
                >
                  <Ionicons name="close-circle" size={21} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
          )}
        </View>

        {!mine && (
          <ScrollView
            ref={filterRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.filters}
          >
            {[null, ...themes].map((value) => {
              const selected = value === theme;
              const color = selected ? colors.brand : colors.textMuted;
              return (
                <PressableScale
                  key={value ?? 'all'}
                  style={[styles.filter, selected && styles.selected]}
                  onPress={() => {
                    setTheme(value);
                    Keyboard.dismiss();
                  }}
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.filterText, { color }, selected && styles.activeText]}>{value ?? '전체'}</Text>
                </PressableScale>
              );
            })}
          </ScrollView>
        )}
        <View style={[styles.content, mine && { paddingTop: space.xl }]}>
          {sync === 'offline' && !mine && (
            <View style={styles.syncNote} accessibilityLiveRegion="polite">
              <Ionicons name="cloud-offline-outline" size={15} color={colors.textMuted} />
              <Text style={styles.source}>오프라인 예시 · 아래로 당겨 새로고침</Text>
            </View>
          )}
          {mine ? (
            <View style={styles.section}>
              <SectionHeader
                title={`내 코스 ${userCourses.length}개`}
                right={userCourses.length > 0 && <Text style={styles.source}>길게 눌러 삭제</Text>}
              />
              {userCourses.length === 0 &&
                (loadingMine || saved?.kind === 'course' ? (
                  <Skeleton height={160} />
                ) : (
                  <Glass style={styles.empty}>
                    <Ionicons name="map-outline" color={colors.text} size={32} />
                    <Text style={type.headline}>첫 코스를 만들어 보세요</Text>
                    <Text style={type.caption}>여행 스타일과 시간을 고르면 동선을 짜 드려요.</Text>
                  </Glass>
                ))}
              {myCourses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  mine
                  onPress={() => openCourse(course.id)}
                  onLongPress={() => handleDeleteUserCourse(course)}
                />
              ))}
            </View>
          ) : filtering ? (
            <View>
              <SectionHeader
                title={`검색 결과 ${results.length}개`}
                right={
                  <Pressable onPress={reset} hitSlop={hitSlop} accessibilityRole="button">
                    <Text style={styles.reset}>전체 보기</Text>
                  </Pressable>
                }
              />
              {results.length === 0 && (
                <Glass style={styles.empty}>
                  <Text style={type.body}>다른 장소나 테마를 검색해 보세요.</Text>
                </Glass>
              )}
              {results.map((course) => (
                <CourseCard key={course.id} course={course} onPress={() => openCourse(course.id)} />
              ))}
            </View>
          ) : (
            <>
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

              {/* ── 랭킹 ── */}
              <View style={styles.section}>
                <SectionHeader
                  title={verifiedCount ? '검증된 코스 TOP 5' : '새로 열린 코스'}
                  right={
                    <Pressable
                      onPress={() => setScoreInfoVisible(true)}
                      hitSlop={hitSlop}
                      accessibilityRole="button"
                      accessibilityLabel="랭킹 산정 방식 보기"
                    >
                      <Ionicons name="information-circle-outline" size={22} color={colors.textMuted} />
                    </Pressable>
                  }
                />
                {sync === 'syncing' && ranked.length === 0 ? (
                  <>
                    <Skeleton height={184} />
                    <Skeleton height={184} />
                  </>
                ) : ranked.length === 0 ? (
                  <View style={styles.empty}>
                    <Text style={styles.emptyText}>아직 등록된 코스가 없어요</Text>
                  </View>
                ) : (
                  ranked.map((course, i) => (
                    <CourseCard key={course.id} course={course} rank={i + 1} onPress={() => openCourse(course.id)} />
                  ))
                )}
              </View>

              {rest.length > 0 && (
                <View style={styles.section}>
                  <SectionHeader title="더 많은 코스" right={<Text style={styles.source}>{rest.length}개</Text>} />

                  {rest.map((course) => (
                    <CourseCard key={course.id} course={course} onPress={() => openCourse(course.id)} />
                  ))}
                </View>
              )}
              <FestivalStrip festivals={festivals} />
              {totalPerformers >= MIN_VERIFIED_PERFORMERS && (
                <Glass style={styles.summary}>
                  <StatRow
                    items={[
                      { label: '등록 코스', value: String(allCourses.length) },
                      { label: '총 수행자', value: String(totalPerformers) },
                      { label: '검증 코스', value: String(verifiedCount) },
                    ]}
                  />
                </Glass>
              )}
            </>
          )}
        </View>
      </ScrollView>
      <HomeDock
        mine={mine}
        onSelect={(action) => {
          if (action === 'create') {
            Keyboard.dismiss();
            navigation.navigate('SmartCourse');
            return;
          }
          reset();
          navigation.setParams({ mine: action === 'mine' });
          scrollRef.current?.scrollTo({ y: 0, animated: false });
        }}
      />
      <Toast toast={toast} bottom={Math.max(insets.bottom, space.lg) + 82} />
      <ScoreInfoSheet visible={scoreInfoVisible} onClose={() => setScoreInfoVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.xs },
  root: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.lg },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  // 스플래시 로고의 투명 여백을 제외하고 심볼만 표시한다.
  logo: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mark: { width: 56, height: 56, tintColor: colors.brand },
  brand: { flex: 1, color: colors.text, fontSize: 25, fontWeight: '900', letterSpacing: -1 },
  profileBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: space.sm,
    paddingHorizontal: space.lg,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: space.md, fontWeight: '500' },
  filters: {
    gap: space.xxl,
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
    marginBottom: space.lg,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  filter: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 30,
    minHeight: 48,
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  filterText: { fontSize: 15, fontWeight: '500' },
  activeText: { fontWeight: '800' },
  selected: { borderColor: colors.brand },
  reset: { ...type.bodyStrong, color: colors.brand },
  syncNote: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: space.md },
  summary: { paddingVertical: space.lg },
  nearby: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    ...shadows.card,
  },
  nearbyPulse: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brand, borderWidth: 3, borderColor: '#ffffff' },
  nearbyTitle: { ...type.bodyStrong },
  nearbyText: { ...type.caption, marginTop: 2 },
  nearbyArrow: { color: colors.text, fontSize: 26, fontWeight: '600' },

  section: { marginBottom: space.xl },
  sectionHeader: { marginBottom: space.md },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { ...type.title, flexShrink: 1 },
  source: { ...type.micro, fontWeight: '600' },
  course: { marginBottom: space.lg },
  photoCard: { borderRadius: radius.xl - 6 },
  shade: {
    padding: space.lg,
    justifyContent: 'space-between',
    gap: 32,
  },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  photoTitle: { ...type.title, color: colors.textOnDark, fontSize: 22, lineHeight: 28 },
  photoMeta: { ...type.body, color: colors.textOnDark, fontWeight: '600', marginTop: space.xs },
  routeCard: {
    flexDirection: 'row',
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  routeTitle: { ...type.headline, fontSize: 18, marginVertical: space.xs },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 5,
    paddingHorizontal: space.xs,
    paddingTop: space.sm,
  },
  statScore: { ...type.caption, color: colors.text, fontWeight: '800' },
  stat: { ...type.caption, fontWeight: '600' },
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
  festTitle: { ...type.bodyStrong, fontSize: 13 },
  festDate: { ...type.caption, fontSize: 11.5, marginTop: 2 },

  empty: { gap: space.sm, padding: space.xxl, alignItems: 'center' },
  emptyText: { ...type.caption, fontSize: 13, fontWeight: '600' },

  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, maxHeight: '90%' },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: space.lg },
  sheetTitle: { ...type.title, fontSize: 19, marginBottom: space.md },
  formula: { backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: space.md, marginBottom: space.lg },
  formulaText: { fontSize: 13, fontWeight: '700', color: colors.text, lineHeight: 20 },
  sheetRow: { flexDirection: 'row', gap: space.md, marginBottom: space.md },
  sheetText: { ...type.body, fontSize: 13.5, flex: 1 },
});
