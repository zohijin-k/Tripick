import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Course } from '../../types/course';
import { CourseCover } from '../ui/CourseCover';
import { Glass } from '../ui/Glass';
import { formatAverageRating, formatCompletionRate } from '../../utils/courseMetrics';
import { BackButton } from '../ui/ScreenHeader';
import { Badge, StatRow } from '../ui/primitives';
import { colors, space } from '../../theme';

export function DetailHeader({ course, onBack }: { course: Course; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const hasActivity = course.performers > 0;

  return (
    <CourseCover course={course} style={styles.container}>
      <LinearGradient
        colors={['#00000099', '#00000000', '#000000eb']}
        locations={[0, 0.29, 1]}
        style={[styles.inner, { paddingTop: insets.top + space.sm }]}
      >
        <View style={styles.back}>
          <BackButton onPress={onBack} floating />
        </View>
        <View style={styles.content}>
          <View style={styles.badges}>
            <Badge label={course.theme} tone="glass" />
            <Badge label={course.area} tone="glass" />
            {course.transport ? <Badge label={course.transport} tone="glass" /> : null}
          </View>
          <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
            {course.title}
          </Text>
          <Text style={styles.meta}>
            {course.distance} · 장소 {course.spotCount}곳
          </Text>
        </View>
        {hasActivity && (
          <Glass live dark curve={20} style={styles.stats}>
            <StatRow
              dark
              items={[
                { label: '수행자', value: `${course.performers}명` },
                { label: '평균 평점', value: `★ ${formatAverageRating(course)}`, color: colors.brandOnDark },
                { label: '완주율', value: formatCompletionRate(course) },
              ]}
            />
          </Glass>
        )}
      </LinearGradient>
    </CourseCover>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: 244, borderBottomLeftRadius: 34, borderBottomRightRadius: 34 },
  back: { alignSelf: 'flex-start' },
  inner: { flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: space.lg, justifyContent: 'space-between' },
  content: { paddingTop: space.xxl, paddingBottom: space.md },
  badges: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  title: { color: colors.textOnDark, fontSize: 26, fontWeight: '800', lineHeight: 33, letterSpacing: -0.6 },
  meta: { color: colors.textOnDarkMuted, fontSize: 14, fontWeight: '600', marginTop: 6 },
  stats: { paddingVertical: 9 },
});
