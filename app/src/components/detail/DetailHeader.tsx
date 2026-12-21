import React from 'react';
import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { Course } from '../../types/course';
import { getCourseImage } from '../../data/courseImages';
import { formatAverageRating, formatCompletionRate } from '../../utils/courseMetrics';
import { BackButton } from '../ui/ScreenHeader';
import { Badge, StatRow } from '../ui/primitives';
import { accentFor, colors, radius, space } from '../../theme';

export function DetailHeader({ course, onBack }: { course: Course; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const imageUrl = getCourseImage(course);
  const hasActivity = course.performers > 0;

  const inner = (
    <LinearGradient
      colors={['rgba(15,23,42,0.55)', 'rgba(15,23,42,0.05)', 'rgba(15,23,42,0.78)']}
      locations={[0, 0.4, 1]}
      style={[styles.inner, { paddingTop: insets.top + space.sm }]}
    >
      <StatusBar style="light" />
      <BackButton onPress={onBack} floating />
      <View style={styles.content}>
        <View style={styles.badges}>
          <Badge label={course.theme} tone="glass" />
          <Badge label={course.area} tone="glass" />
          {course.transport ? <Badge label={course.transport} tone="glass" /> : null}
        </View>
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header">{course.title}</Text>
        <Text style={styles.meta}>{course.distance} · 장소 {course.spotCount}곳</Text>
      </View>
      {hasActivity && (
        <View style={styles.stats}>
          <StatRow
            dark
            items={[
              { label: '수행자', value: `${course.performers}명` },
              { label: '평균 평점', value: `★ ${formatAverageRating(course)}` },
              { label: '완주율', value: formatCompletionRate(course) },
            ]}
          />
        </View>
      )}
    </LinearGradient>
  );

  return imageUrl ? (
    <ImageBackground source={{ uri: imageUrl }} style={styles.container} resizeMode="cover">
      {inner}
    </ImageBackground>
  ) : (
    <View style={[styles.container, { backgroundColor: accentFor(course.theme) }]}>{inner}</View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#1f2937', minHeight: 300 },
  inner: { flex: 1, paddingHorizontal: space.xl, paddingBottom: space.xl, justifyContent: 'space-between' },
  content: { paddingTop: space.xxxl + space.lg, paddingBottom: space.lg },
  badges: { flexDirection: 'row', gap: 6, marginBottom: space.sm + 2 },
  title: { color: colors.textOnDark, fontSize: 26, fontWeight: '800', lineHeight: 33, letterSpacing: -0.6 },
  meta: { color: colors.textOnDarkMuted, fontSize: 14, fontWeight: '600', marginTop: 6 },
  stats: {
    backgroundColor: 'rgba(15,23,42,0.45)',
    borderRadius: radius.md,
    paddingVertical: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
});
