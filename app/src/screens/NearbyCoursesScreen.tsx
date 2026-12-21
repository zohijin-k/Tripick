import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { CourseMapPreview } from '../components/map/CourseMapPreview';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Badge, Card } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { formatDistanceM } from '../utils/distance';
import { accentFor, colors, space, type } from '../theme';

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
    <View style={styles.root}>
      <ScreenHeader
        eyebrow="내 주변 추천"
        title={`${params.placeName} 주변`}
        onBack={() => navigation.goBack()}
        right={<Text style={styles.pager}>{page + 1} / {courses.length}</Text>}
      />

      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll}>
        {courses.map((course) => {
          const accent = accentFor(course.theme);
          return (
            <ScrollView key={course.id} style={{ width }} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
              <Card accent={accent}>
                <Badge label={course.theme} color={`${accent}1f`} />
                <Text style={styles.title}>{course.title}</Text>
                <Text style={styles.meta}>
                  {course.spotCount}개 장소 · {course.distance} · {course.transport ?? '도보'}
                </Text>
                {course.distanceMeters != null && (
                  <Text style={[styles.distance, { color: accent }]}>📍 가장 가까운 지점까지 {formatDistanceM(course.distanceMeters)}</Text>
                )}
              </Card>

              <CourseMapPreview spots={course.spots} height={240} />

              <Card>
                <Text style={styles.sectionTitle}>코스 지점</Text>
                {course.spots.map((spot, i) => (
                  <View key={spot.id} style={styles.spotRow}>
                    <View style={[styles.num, { backgroundColor: accent }]}>
                      <Text style={styles.numText}>{i + 1}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.spotName}>{spot.name}</Text>
                      {spot.address ? <Text style={styles.address} numberOfLines={1}>{spot.address}</Text> : null}
                    </View>
                  </View>
                ))}
              </Card>
            </ScrollView>
          );
        })}
      </ScrollView>

      {current && (
        <BottomBar>
          <View style={styles.actions}>
            <Button title="상세 보기" variant="outline" color={colors.navy} onPress={() => navigation.navigate('CourseDetail', { courseId: current.id })} style={styles.flex} />
            <Button title="바로 시작" color={accentFor(current.theme)} onPress={() => navigation.navigate('Trace', { courseId: current.id })} style={styles.flex2} />
          </View>
        </BottomBar>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  flex2: { flex: 2 },
  pager: { color: colors.textOnDark, fontSize: 14, fontWeight: '800' },
  page: { padding: space.lg, paddingBottom: space.xxl },
  title: { ...type.title, marginTop: space.sm },
  meta: { ...type.caption, fontSize: 13, marginTop: 4 },
  distance: { fontSize: 13, fontWeight: '700', marginTop: space.sm },
  sectionTitle: { ...type.headline, fontSize: 15, marginBottom: space.md },
  spotRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.textOnDark, fontSize: 12, fontWeight: '800' },
  spotName: { ...type.bodyStrong },
  address: { ...type.caption, marginTop: 2 },
  actions: { flexDirection: 'row', gap: space.sm },
});
