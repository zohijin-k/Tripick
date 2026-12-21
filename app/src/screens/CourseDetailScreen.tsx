import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import type { Review } from '../types/course';
import { DetailHeader } from '../components/detail/DetailHeader';
import { ScoreCard } from '../components/detail/ScoreCard';
import { TrustCard } from '../components/detail/TrustCard';
import { SpotList } from '../components/detail/SpotList';
import { CourseMapPreview } from '../components/map/CourseMapPreview';
import { Badge, Card, CardTitle, Stars } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { calculateTripickScore } from '../utils/score';
import { calculateTrustScore } from '../utils/trustScore';
import { averageFromReviews, getReviewsForCourse } from '../utils/reviewStorage';
import { useCourse } from '../hooks/useCourse';
import { recordCourseView } from '../api/backendApi';
import { accentFor, colors, space, type } from '../theme';

type DetailNavProp = NativeStackNavigationProp<RootStackParamList, 'CourseDetail'>;
type DetailRouteProp = RouteProp<RootStackParamList, 'CourseDetail'>;

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function ReviewsCard({ reviews, avgRating }: { reviews: Review[]; avgRating: number | null }) {
  if (reviews.length === 0) {
    return (
      <Card>
        <CardTitle>리뷰</CardTitle>
        <Text style={styles.emptyText}>아직 리뷰가 없어요. 코스를 완주하고 첫 리뷰를 남겨 보세요.</Text>
      </Card>
    );
  }
  return (
    <Card>
      <CardTitle right={avgRating !== null ? <Badge label={`★ ${avgRating.toFixed(1)} · ${reviews.length}개`} tone="warning" /> : null}>
        리뷰
      </CardTitle>
      {reviews.map((review, i) => (
        <View key={review.id} style={[styles.review, i > 0 && styles.reviewDivider]}>
          <View style={styles.reviewHeader}>
            <Stars rating={review.rating} />
            <Text style={styles.reviewDate}>{formatDate(review.createdAt)}</Text>
          </View>
          <View style={styles.reviewMetaRow}>
            {review.authorName ? <Text style={styles.reviewAuthor}>{review.authorName}</Text> : null}
            {review.completionRate != null && review.completionRate >= 100 && <Badge label="GPS 완주 인증" tone="success" />}
          </View>
          {review.comment.length > 0 && <Text style={styles.reviewText}>{review.comment}</Text>}
        </View>
      ))}
    </Card>
  );
}

export function CourseDetailScreen() {
  const navigation = useNavigation<DetailNavProp>();
  const { courseId } = useRoute<DetailRouteProp>().params;
  const { course, status } = useCourse(courseId);

  const [reviews, setReviews] = useState<Review[]>([]);

  // 조회자 수 집계 (같은 사람은 서버가 한 번만 센다) — 화면이 열릴 때 한 번
  useEffect(() => {
    void recordCourseView(courseId);
  }, [courseId]);

  // 수행을 마치고 돌아오면 리뷰도 새로 고친다 (코스 지표는 useCourse가 갱신)
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getReviewsForCourse(courseId)
        .then((list) => { if (active) setReviews(list); })
        .catch(() => {});
      return () => { active = false; };
    }, [courseId]),
  );

  if (status === 'loading' || !course) {
    return (
      <View style={styles.center}>
        {status === 'missing' ? (
          <>
            <Text style={styles.centerText}>코스를 찾을 수 없어요.</Text>
            <Button title="돌아가기" variant="ghost" onPress={() => navigation.goBack()} />
          </>
        ) : (
          <ActivityIndicator color={colors.brand} />
        )}
      </View>
    );
  }

  const accent = accentFor(course.theme);
  const avgRating = averageFromReviews(reviews);
  // 서버가 계산한 평균이 기준. 서버 연결이 없을 때만 기기에 저장된 리뷰 평균을 쓴다.
  const effectiveRating = course.averageRating > 0 ? course.averageRating : avgRating ?? 0;
  const tripickScore = calculateTripickScore({ ...course, averageRating: effectiveRating });
  const trustScore = calculateTrustScore(course, reviews);

  return (
    <View style={styles.root}>
      <ScrollView style={styles.flex} showsVerticalScrollIndicator={false}>
        <DetailHeader course={course} onBack={() => navigation.goBack()} />

        <View style={styles.body}>
          {course.performers > 0 ? (
            <ScoreCard result={tripickScore} completionRate={course.completionRate} />
          ) : (
            <Card style={styles.firstCard}>
              <Text style={styles.firstTitle}>🚩 아직 아무도 걷지 않은 코스</Text>
              <Text style={styles.firstText}>
                첫 수행자가 되어 보세요. GPS로 검증된 수행 기록이 쌓이면 TRIPICK 점수가 계산됩니다.
              </Text>
            </Card>
          )}
          <TrustCard result={trustScore} />

          {course.recommendationReasons && course.recommendationReasons.length > 0 && (
            <Card>
              <CardTitle>추천 이유</CardTitle>
              {course.recommendationReasons.map((reason) => (
                <View key={reason} style={styles.reasonRow}>
                  <View style={[styles.reasonDot, { backgroundColor: accent }]} />
                  <Text style={styles.reasonText}>{reason}</Text>
                </View>
              ))}
            </Card>
          )}

          <CourseMapPreview spots={course.spots} height={232} />
          <SpotList spots={course.spots} accentColor={accent} />
          <ReviewsCard reviews={reviews} avgRating={avgRating} />
        </View>
      </ScrollView>

      <BottomBar>
        <Button
          title="코스 시작하기"
          subtitle={`${course.spotCount}개 장소 · ${course.distance} · 50m 이내 자동 체크인`}
          color={accent}
          onPress={() => navigation.navigate('Trace', { courseId: course.id })}
        />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  body: { padding: space.lg, paddingBottom: space.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, backgroundColor: colors.bg },
  centerText: { ...type.body },

  firstCard: { backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.brandBorder },
  firstTitle: { ...type.headline, fontSize: 15, color: colors.brand },
  firstText: { ...type.body, fontSize: 13, lineHeight: 20, marginTop: 6 },

  reasonRow: { flexDirection: 'row', gap: space.sm, marginBottom: 6 },
  reasonDot: { width: 5, height: 5, borderRadius: 3, marginTop: 8 },
  reasonText: { ...type.body, fontSize: 13, lineHeight: 20, flex: 1 },

  emptyText: { ...type.caption, lineHeight: 18 },
  review: { paddingVertical: space.md },
  reviewDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewDate: { ...type.caption, fontSize: 11 },
  reviewMetaRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4 },
  reviewAuthor: { ...type.micro, color: colors.textSecondary },
  reviewText: { ...type.body, fontSize: 13.5, marginTop: 6, color: colors.text },
});
