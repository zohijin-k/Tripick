import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import type { Course, Spot } from '../types/course';
import { generateRecommendationReasons } from '../utils/recommendation';
import { saveUserCourse } from '../utils/courseStorage';
import { useTourSpots } from '../hooks/useTourSpots';
import { getTravelProfile } from '../utils/profileStorage';
import {
  estimateRoute,
  formatDuration,
  formatKm,
  insertSpotOptimally,
  planRoute,
  type Transport,
} from '../utils/routePlanner';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Badge, Card, StatRow } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { PressableScale } from '../components/ui/PressableScale';
import { CourseMapPreview } from '../components/map/CourseMapPreview';
import { accentFor, colors, hitSlop, radius, space, type, withAlpha } from '../theme';

type SmartNavProp = NativeStackNavigationProp<RootStackParamList, 'SmartCourse'>;

// ─── 선택지 ───────────────────────────────────────────────────────────────────

const STYLES = ['감성', '역사', '야경', '먹거리', '자연', '로컬'] as const;
const DURATIONS = ['짧은 코스', '반나절', '하루'] as const;
const TRANSPORTS = ['도보', '대중교통', '자전거'] as const satisfies readonly Transport[];

type StyleOption = (typeof STYLES)[number];
type DurationOption = (typeof DURATIONS)[number];
type TransportOption = (typeof TRANSPORTS)[number];

/** TourAPI mapCategory()와 jeonjuSpots.ts가 공유하는 category 어휘 기준 */
const STYLE_THEMES: Record<StyleOption, string[]> = {
  감성: ['카페', '예술'],
  역사: ['로컬', '역사'],
  야경: ['야경'],
  먹거리: ['시장', '음식'],
  자연: ['자연'],
  로컬: ['로컬'],
};

const DURATION_INFO: Record<DurationOption, { count: number; hint: string }> = {
  '짧은 코스': { count: 3, hint: '3곳 · 1~2시간' },
  반나절: { count: 5, hint: '5곳 · 3~4시간' },
  하루: { count: 7, hint: '7곳 · 종일' },
};

const STYLE_EMOJI: Record<StyleOption, string> = {
  감성: '🎨',
  역사: '🏯',
  야경: '🌙',
  먹거리: '🍜',
  자연: '🌿',
  로컬: '🗺️',
};

const TRANSPORT_EMOJI: Record<TransportOption, string> = { 도보: '🚶', 대중교통: '🚌', 자전거: '🚲' };

/** 서버가 받는 코스당 최대 장소 수 */
const MAX_SPOTS = 15;

const TITLE_POOL: Record<StyleOption, string[]> = {
  감성: ['감성 충전 전주 산책', '오늘의 전주, 감성 코스'],
  역사: ['전주 시간여행 코스', '골목마다 역사, 전주 걷기'],
  야경: ['불 켜진 전주의 밤', '전주 야경 한 바퀴'],
  먹거리: ['전주 미식 로드', '한 입씩, 전주 맛 코스'],
  자연: ['초록 전주 숨 고르기', '전주 자연 산책 코스'],
  로컬: ['로컬처럼 걷는 전주', '동네 사람의 전주 코스'],
};

// ─── 코스 생성 ────────────────────────────────────────────────────────────────

function buildCourse(
  allSpots: Spot[],
  style: StyleOption,
  duration: DurationOption,
  transport: TransportOption,
  seed: number,
): Course | null {
  const plan = planRoute(allSpots, {
    targetCount: DURATION_INFO[duration].count,
    themes: STYLE_THEMES[style],
    transport,
    seed,
  });
  if (!plan) return null;

  const ts = Date.now();
  const spots: Spot[] = plan.spots.map((spot, i) => ({ ...spot, id: `smart-${ts}-${i}`, visited: false }));
  const pool = TITLE_POOL[style];

  return {
    id: `smart-${ts}`,
    title: pool[seed % pool.length],
    area: '전주',
    theme: style,
    distance: formatKm(plan.distanceMeters),
    spotCount: spots.length,
    completionRate: 0,
    averageRating: 0,
    performers: 0,
    transport,
    spots,
    recommendationReasons: generateRecommendationReasons(spots, { style, duration, transport }, plan),
  };
}

/** 스팟을 추가·삭제한 뒤 거리·문구를 실제 경로에 맞게 다시 계산 */
function withRecomputedRoute(course: Course, spots: Spot[], style: StyleOption, duration: DurationOption): Course {
  const transport = (course.transport ?? '도보') as TransportOption;
  const est = estimateRoute(spots, transport);
  const themes = STYLE_THEMES[style];
  const matchedCount = spots.filter((s) => s.category && themes.includes(s.category)).length;
  return {
    ...course,
    spots,
    spotCount: spots.length,
    distance: formatKm(est.distanceMeters),
    recommendationReasons: generateRecommendationReasons(spots, { style, duration, transport }, { ...est, matchedCount }),
  };
}

// ─── 선택 칩 ──────────────────────────────────────────────────────────────────

function OptionChip({
  label,
  hint,
  emoji,
  selected,
  accent,
  onPress,
  grow,
}: {
  label: string;
  hint?: string;
  emoji?: string;
  selected: boolean;
  accent: string;
  onPress: () => void;
  grow?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      style={[
        chip.base,
        grow && chip.grow,
        selected && { backgroundColor: withAlpha(accent, 0.1), borderColor: accent },
      ]}
    >
      <View style={chip.row}>
        {emoji ? <Text style={chip.emoji}>{emoji}</Text> : null}
        <Text style={[chip.label, selected && { color: accent }]}>{label}</Text>
      </View>
      {hint ? <Text style={[chip.hint, selected && { color: accent }]}>{hint}</Text> : null}
    </PressableScale>
  );
}

const chip = StyleSheet.create({
  base: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm + 3,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  grow: { flex: 1, paddingHorizontal: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  emoji: { fontSize: 15 },
  label: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  hint: { fontSize: 11, fontWeight: '600', color: colors.textMuted, marginTop: 2 },
});

function StepCard({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <View style={styles.stepHeader}>
        <View style={styles.stepNum}>
          <Text style={styles.stepNumText}>{step}</Text>
        </View>
        <Text style={styles.stepTitle} accessibilityRole="header">{title}</Text>
      </View>
      <View accessibilityRole="radiogroup">{children}</View>
    </Card>
  );
}

// ─── 미리보기 ─────────────────────────────────────────────────────────────────

function PreviewCard({
  course,
  accent,
  coverImage,
  onPickImage,
  onTitleChange,
  onRemoveSpot,
}: {
  course: Course;
  accent: string;
  coverImage: string | null;
  onPickImage: () => void;
  onTitleChange: (title: string) => void;
  onRemoveSpot: (spotId: string) => void;
}) {
  const est = estimateRoute(course.spots, (course.transport ?? '도보') as Transport);
  return (
    <Card style={styles.previewCard}>
      {coverImage ? (
        <Pressable onPress={onPickImage} accessibilityRole="button" accessibilityLabel="대표 사진 변경">
          <ImageBackground source={{ uri: coverImage }} style={styles.cover} imageStyle={styles.coverImage}>
            <View style={styles.coverEdit}>
              <Text style={styles.coverEditText}>사진 변경</Text>
            </View>
          </ImageBackground>
        </Pressable>
      ) : (
        <Pressable
          onPress={onPickImage}
          accessibilityRole="button"
          accessibilityLabel="대표 사진 추가하기"
          style={({ pressed }) => [styles.coverPlaceholder, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.coverPlaceholderIcon}>📷</Text>
          <Text style={styles.coverPlaceholderText}>대표 사진 추가하기</Text>
          <Text style={styles.coverPlaceholderSub}>코스를 대표할 사진을 골라보세요 (선택)</Text>
        </Pressable>
      )}

      <View style={styles.previewBody}>
        <Badge label={course.theme} color={withAlpha(accent, 0.12)} />
        <TextInput
          style={styles.titleInput}
          value={course.title}
          onChangeText={onTitleChange}
          maxLength={24}
          placeholder="코스 이름"
          placeholderTextColor={colors.textDisabled}
          accessibilityLabel="코스 이름"
          accessibilityHint="눌러서 코스 이름을 바꿀 수 있어요"
        />
        <Text style={styles.titleHint}>✏️ 이름을 눌러 바꿀 수 있어요</Text>

        <View style={styles.previewStats}>
          <StatRow
            items={[
              { label: '장소', value: `${course.spots.length}곳` },
              { label: '이동 거리', value: formatKm(est.distanceMeters) },
              { label: '예상 소요', value: formatDuration(est.durationMinutes) },
            ]}
          />
        </View>
      </View>

      <CourseMapPreview spots={course.spots} height={200} embedded />

      <View style={styles.timeline}>
        {course.spots.map((spot, i) => (
          <View key={spot.id} style={styles.timelineRow}>
            <View style={styles.timelineRail}>
              <View style={[styles.timelineDot, { backgroundColor: spot.isHidden ? colors.star : accent }]}>
                <Text style={styles.timelineDotText}>{i + 1}</Text>
              </View>
              {i < course.spots.length - 1 && <View style={[styles.timelineLine, { backgroundColor: withAlpha(accent, 0.25) }]} />}
            </View>
            <View style={styles.timelineBody}>
              <Text style={styles.spotName} numberOfLines={1}>{spot.name}</Text>
              <Text style={styles.spotMeta} numberOfLines={1}>
                {spot.isHidden ? '🌱 내가 발굴한 숨은 스팟' : [spot.category, spot.address].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {spot.isHidden && (
              <Pressable
                onPress={() => onRemoveSpot(spot.id)}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={`${spot.name} 삭제`}
              >
                <Text style={styles.removeText}>삭제</Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>

      {course.recommendationReasons && course.recommendationReasons.length > 0 && (
        <View style={[styles.reasons, { backgroundColor: withAlpha(accent, 0.06) }]}>
          <Text style={[styles.reasonsTitle, { color: accent }]}>이렇게 만들었어요</Text>
          {course.recommendationReasons.map((r) => (
            <View key={r} style={styles.reasonRow}>
              <View style={[styles.reasonDot, { backgroundColor: accent }]} />
              <Text style={styles.reasonText}>{r}</Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

// ─── 화면 ─────────────────────────────────────────────────────────────────────

export function SmartCourseScreen() {
  const navigation = useNavigation<SmartNavProp>();
  const scrollRef = useRef<ScrollView>(null);

  const [selectedStyle, setSelectedStyle] = useState<StyleOption | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<DurationOption | null>(null);
  const [selectedTransport, setSelectedTransport] = useState<TransportOption | null>(null);
  const [generatedCourse, setGeneratedCourse] = useState<Course | null>(null);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const seedRef = useRef(Math.floor(Math.random() * 1000));

  const [hiddenSpotName, setHiddenSpotName] = useState('');
  const [isAddingHiddenSpot, setIsAddingHiddenSpot] = useState(false);

  const { spots: tourSpots, loading: spotsLoading, source: spotsSource } = useTourSpots();

  useEffect(() => {
    let active = true;
    getTravelProfile().then((profile) => {
      if (!active) return;
      if (STYLES.includes(profile.travelStyle as StyleOption)) setSelectedStyle(profile.travelStyle as StyleOption);
      if (DURATIONS.includes(profile.duration as DurationOption)) setSelectedDuration(profile.duration as DurationOption);
      if (TRANSPORTS.includes(profile.transport as TransportOption)) setSelectedTransport(profile.transport as TransportOption);
    });
    return () => { active = false; };
  }, []);

  const allSelected = !!(selectedStyle && selectedDuration && selectedTransport);
  const accent = accentFor(selectedStyle);

  const handleGenerate = useCallback(() => {
    if (!selectedStyle || !selectedDuration || !selectedTransport) return;
    seedRef.current += 1;
    const course = buildCourse(tourSpots, selectedStyle, selectedDuration, selectedTransport, seedRef.current);
    if (!course) {
      Alert.alert('코스 생성 실패', '좌표가 있는 관광지를 찾지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setGeneratedCourse(course);
    // 미리보기가 그려진 뒤 그 위치로 스크롤
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  }, [tourSpots, selectedStyle, selectedDuration, selectedTransport]);

  const handlePickImage = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('사진 접근 권한 필요', '설정에서 사진 접근을 허용하면 대표 사진을 넣을 수 있어요.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) setCoverImage(result.assets[0].uri);
  }, []);

  const select = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setGeneratedCourse(null); // 조건이 바뀌면 미리보기 초기화
  };

  const handleAddHiddenSpot = useCallback(async () => {
    const name = hiddenSpotName.trim();
    if (!generatedCourse || !selectedStyle || !selectedDuration || !name || isAddingHiddenSpot) return;
    setIsAddingHiddenSpot(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('위치 권한 필요', '지금 서 있는 곳을 스팟으로 추가하려면 위치 권한이 필요해요.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (position.coords.accuracy != null && position.coords.accuracy > 60) {
        Alert.alert('위치가 부정확해요', '실외로 나가 GPS 신호가 잡힌 뒤 다시 시도해 주세요.');
        return;
      }
      const spot: Spot = {
        id: `hidden-${Date.now()}`,
        name,
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        isHidden: true,
      };
      // 끝에 붙이지 않고 동선상 가장 자연스러운 자리에 끼워 넣는다
      setGeneratedCourse((prev) =>
        prev ? withRecomputedRoute(prev, insertSpotOptimally(prev.spots, spot), selectedStyle, selectedDuration) : prev,
      );
      setHiddenSpotName('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert('위치 확인 실패', '현재 위치를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsAddingHiddenSpot(false);
    }
  }, [generatedCourse, hiddenSpotName, isAddingHiddenSpot, selectedStyle, selectedDuration]);

  const handleRemoveHiddenSpot = useCallback(
    (spotId: string) => {
      if (!selectedStyle || !selectedDuration) return;
      setGeneratedCourse((prev) =>
        prev ? withRecomputedRoute(prev, prev.spots.filter((s) => s.id !== spotId), selectedStyle, selectedDuration) : prev,
      );
    },
    [selectedStyle, selectedDuration],
  );

  const handleSave = useCallback(async () => {
    if (!generatedCourse || isSaving) return;
    const title = generatedCourse.title.trim();
    if (!title) {
      Alert.alert('코스 이름 필요', '코스 이름을 입력해 주세요.');
      return;
    }
    setIsSaving(true);
    try {
      await saveUserCourse({ ...generatedCourse, title, imageUrl: coverImage ?? undefined });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('저장 완료', '내 코스 목록에 추가되었습니다.', [
        { text: '홈으로', onPress: () => navigation.navigate('Home') },
        { text: '상세 보기', onPress: () => navigation.replace('CourseDetail', { courseId: generatedCourse.id }) },
      ]);
    } catch {
      Alert.alert('저장 실패', '코스를 저장하는 데 실패했습니다. 다시 시도해 주세요.');
    } finally {
      setIsSaving(false);
    }
  }, [generatedCourse, coverImage, isSaving, navigation]);

  const generateLabel = spotsLoading ? '관광지 정보 불러오는 중…' : allSelected ? '✦  코스 생성하기' : '세 가지를 모두 골라 주세요';

  return (
    <View style={styles.root}>
      <ScreenHeader eyebrow="나만의 전주 코스" title="스마트 코스 만들기" onBack={() => navigation.goBack()} />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.sourceRow} accessibilityLiveRegion="polite">
            {spotsLoading ? (
              <>
                <ActivityIndicator size="small" color={colors.brand} />
                <Text style={styles.sourceText}>전주 관광지 정보를 불러오는 중…</Text>
              </>
            ) : (
              <Text style={styles.sourceText}>
                {spotsSource === 'backend'
                  ? `한국관광공사 TourAPI 관광지 ${tourSpots.length}곳 중에서 골라요`
                  : `오프라인 예시 관광지 ${tourSpots.length}곳으로 만들어요`}
              </Text>
            )}
          </View>

          <StepCard step={1} title="여행 스타일">
            <View style={styles.chipGrid}>
              {STYLES.map((s) => (
                <OptionChip
                  key={s}
                  label={s}
                  emoji={STYLE_EMOJI[s]}
                  selected={selectedStyle === s}
                  accent={accentFor(s)}
                  onPress={() => select(setSelectedStyle)(s)}
                />
              ))}
            </View>
          </StepCard>

          <StepCard step={2} title="소요 시간">
            <View style={styles.chipRow}>
              {DURATIONS.map((d) => (
                <OptionChip
                  key={d}
                  grow
                  label={d}
                  hint={DURATION_INFO[d].hint}
                  selected={selectedDuration === d}
                  accent={colors.navy}
                  onPress={() => select(setSelectedDuration)(d)}
                />
              ))}
            </View>
          </StepCard>

          <StepCard step={3} title="이동 방식">
            <View style={styles.chipRow}>
              {TRANSPORTS.map((t) => (
                <OptionChip
                  key={t}
                  grow
                  label={t}
                  emoji={TRANSPORT_EMOJI[t]}
                  selected={selectedTransport === t}
                  accent={colors.brand}
                  onPress={() => select(setSelectedTransport)(t)}
                />
              ))}
            </View>
          </StepCard>

          <Button
            title={generatedCourse ? '↺  다른 조합으로 다시 생성' : generateLabel}
            onPress={handleGenerate}
            disabled={!allSelected || spotsLoading}
            color={accent}
            variant={generatedCourse ? 'outline' : 'solid'}
            style={styles.generateBtn}
          />

          {!generatedCourse && (
            <Text style={styles.helper}>
              취향에 맞는 장소를 가까운 것끼리 묶고, 되돌아가지 않는 순서로 정렬해 드려요.
            </Text>
          )}

          {generatedCourse && (
            <>
              <PreviewCard
                course={generatedCourse}
                accent={accent}
                coverImage={coverImage}
                onPickImage={handlePickImage}
                onTitleChange={(title) => setGeneratedCourse((prev) => (prev ? { ...prev, title } : prev))}
                onRemoveSpot={handleRemoveHiddenSpot}
              />

              <Card style={styles.hiddenCard}>
                <Text style={styles.hiddenTitle}>🌱 숨은 스팟 발굴</Text>
                <Text style={styles.hiddenSub}>
                  나만 아는 맛집·명소에 서 있다면 지금 위치를 코스에 넣어 보세요. 다른 여행자의 체크인으로
                  검증되면 숨은 전주 보너스가 붙어요.
                </Text>
                {generatedCourse.spots.length >= MAX_SPOTS && (
                  <Text style={styles.limitText}>한 코스에는 최대 {MAX_SPOTS}곳까지 담을 수 있어요.</Text>
                )}
                <TextInput
                  style={styles.input}
                  placeholder="장소 이름 (예: 골목 안 칼국수집)"
                  placeholderTextColor={colors.textDisabled}
                  value={hiddenSpotName}
                  onChangeText={setHiddenSpotName}
                  maxLength={30}
                  returnKeyType="done"
                  onSubmitEditing={handleAddHiddenSpot}
                  accessibilityLabel="숨은 스팟 이름"
                />
                <Button
                  title="📍 현재 위치로 추가"
                  onPress={handleAddHiddenSpot}
                  disabled={!hiddenSpotName.trim() || generatedCourse.spots.length >= MAX_SPOTS}
                  loading={isAddingHiddenSpot}
                  color={colors.warning}
                  variant="outline"
                  style={styles.hiddenBtn}
                />
              </Card>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {generatedCourse && (
        <BottomBar>
          <Button
            title="이 코스 저장하기"
            subtitle={`${generatedCourse.spots.length}곳 · ${generatedCourse.distance}`}
            onPress={handleSave}
            loading={isSaving}
            color={accent}
          />
        </BottomBar>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: space.lg, paddingBottom: space.xxxl },

  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md, minHeight: 20 },
  sourceText: { ...type.caption, fontWeight: '600' },

  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },
  stepTitle: { ...type.headline, fontSize: 15 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chipRow: { flexDirection: 'row', gap: space.sm },

  generateBtn: { marginTop: space.xs, marginBottom: space.md },
  helper: { ...type.caption, textAlign: 'center', paddingHorizontal: space.xl },

  previewCard: { padding: 0, overflow: 'hidden' },
  cover: { height: 168, justifyContent: 'flex-end', alignItems: 'flex-end' },
  coverImage: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  coverEdit: {
    backgroundColor: colors.scrim,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    margin: space.md,
  },
  coverEditText: { color: colors.textOnDark, fontSize: 12, fontWeight: '700' },
  coverPlaceholder: {
    margin: space.lg,
    marginBottom: 0,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingVertical: space.xl,
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  coverPlaceholderIcon: { fontSize: 24, marginBottom: 6 },
  coverPlaceholderText: { ...type.bodyStrong, fontSize: 13 },
  coverPlaceholderSub: { ...type.caption, marginTop: 2 },

  previewBody: { padding: space.lg, paddingBottom: space.md },
  titleInput: {
    ...type.title,
    marginTop: space.sm,
    paddingVertical: space.xs,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.border,
  },
  titleHint: { ...type.caption, fontSize: 11, marginTop: space.xs },
  previewStats: {
    marginTop: space.lg,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    paddingVertical: space.md,
  },

  timeline: { paddingHorizontal: space.lg, paddingTop: space.md },
  timelineRow: { flexDirection: 'row', gap: space.md, minHeight: 52 },
  timelineRail: { alignItems: 'center', width: 26 },
  timelineDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  timelineDotText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },
  timelineLine: { flex: 1, width: 2, marginVertical: 2, borderRadius: 1 },
  timelineBody: { flex: 1, paddingTop: 3, paddingBottom: space.md },
  spotName: { ...type.bodyStrong },
  spotMeta: { ...type.caption, marginTop: 2 },
  removeText: { color: colors.danger, fontSize: 12, fontWeight: '700', paddingTop: 5 },

  reasons: { margin: space.lg, marginTop: space.xs, borderRadius: radius.md, padding: space.md + 2 },
  reasonsTitle: { fontSize: 12, fontWeight: '800', marginBottom: space.sm },
  reasonRow: { flexDirection: 'row', gap: space.sm, marginBottom: 6 },
  reasonDot: { width: 5, height: 5, borderRadius: 3, marginTop: 8 },
  reasonText: { ...type.body, fontSize: 13, lineHeight: 20, flex: 1 },

  hiddenCard: { borderWidth: 1, borderColor: colors.warningBorder },
  hiddenTitle: { ...type.headline, fontSize: 15 },
  hiddenSub: { ...type.caption, lineHeight: 18, marginTop: 6, marginBottom: space.md },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md - 1,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  hiddenBtn: { marginTop: space.sm, minHeight: 46 },
  limitText: { ...type.caption, color: colors.warning, marginBottom: space.sm },
});
