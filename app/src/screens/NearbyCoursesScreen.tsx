import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { CourseMapPreview } from '../components/map/CourseMapPreview';
import { Screen } from '../components/ui/Glass';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Badge } from '../components/ui/primitives';
import { LinearGradient } from 'expo-linear-gradient';
import { CourseCover } from '../components/ui/CourseCover';
import { SpotList } from '../components/detail/SpotList';
import { BottomBar, Button } from '../components/ui/Button';
import { formatDistanceM } from '../utils/distance';
import { colors, radius, space, type } from '../theme';

type Nav = NativeStackNavigationProp<RootStackParamList, 'NearbyCourses'>;
type ScreenRoute = RouteProp<RootStackParamList, 'NearbyCourses'>;

export function NearbyCoursesScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<ScreenRoute>();
  // 회전·폴더블 화면에서도 페이지 폭이 맞도록 고정값 대신 현재 창 크기를 쓴다
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const courses = params.courses;
  const current = courses[page];

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page && next >= 0 && next < courses.length) setPage(next);
  };

  return (
    <Screen>
      <ScreenHeader
        eyebrow="내 주변 추천"
        title={`${params.placeName} 주변`}
        onBack={() => navigation.goBack()}
        right={
          <Text style={styles.pager}>
            {page + 1} / {courses.length}
          </Text>
        }
      />

      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll}>
        {courses.map((course) => {
          return (
            <ScrollView
              key={course.id}
              style={{ width }}
              contentContainerStyle={styles.page}
              showsVerticalScrollIndicator={false}
            >
              <CourseCover course={course} style={styles.cover}>
                <LinearGradient colors={['#00000000', '#000000e6']} style={styles.overlay}>
                  <Badge label={course.theme} tone="glass" />
                  <Text style={styles.title}>{course.title}</Text>
                  <Text style={styles.meta}>
                    {course.spotCount}개 장소 · {course.distance} · {course.transport ?? '도보'}
                  </Text>
                  {course.distanceMeters != null && (
                    <Text style={styles.distance}>가장 가까운 지점까지 {formatDistanceM(course.distanceMeters)}</Text>
                  )}
                </LinearGradient>
              </CourseCover>

              {/* 지도는 보고 있는 코스에만 띄운다 (코스마다 WebView를 만들지 않도록) */}
              <CourseMapPreview
                key={course.id === current?.id ? 'live' : 'diagram'}
                spots={course.spots}
                height={240}
                live={course.id === current?.id}
              />

              <SpotList spots={course.spots} />
            </ScrollView>
          );
        })}
      </ScrollView>

      {current && (
        <BottomBar>
          <View style={styles.actions}>
            <Button
              title="상세 보기"
              variant="outline"
              color={colors.text}
              onPress={() => navigation.navigate('CourseDetail', { courseId: current.id })}
              style={styles.flex}
            />
            <Button
              title="바로 시작"
              onPress={() => navigation.navigate('Trace', { courseId: current.id })}
              style={styles.flex2}
            />
          </View>
        </BottomBar>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flex2: { flex: 2 },
  pager: { color: colors.text, fontSize: 14, fontWeight: '800' },
  page: { padding: space.lg, paddingBottom: space.xxl },
  cover: { borderRadius: radius.lg, marginBottom: space.md },
  overlay: { padding: space.xl, paddingTop: 64 },
  title: { ...type.title, color: 'white', marginTop: space.sm },
  meta: { ...type.caption, color: 'white', fontSize: 13, marginTop: 4 },
  distance: { fontSize: 13, fontWeight: '700', color: '#ffffff', marginTop: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
});
