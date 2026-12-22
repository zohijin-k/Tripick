import React, { useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getCourseImage, LAKE_IMAGE, NIGHT_IMAGE } from '../../data/courseImages';
import type { Course } from '../../types/course';

// 팀 사진은 첫 화면을 오프라인에서도 볼 수 있도록 앱에 포함한다.
const bundled: Partial<Record<string, ImageSourcePropType>> = {
  [NIGHT_IMAGE]: require('../../../assets/night.jpg'),
  [LAKE_IMAGE]: require('../../../assets/deokjin.jpg'),
};

export function CourseCover({
  course,
  style,
  children,
  fallback,
}: React.PropsWithChildren<{
  course: Course;
  fallback?: React.ReactElement;
  style: StyleProp<ViewStyle>;
}>) {
  const [failed, setFailed] = useState<string[]>([]);
  const uri = getCourseImage(failed.length === 0 ? course : {
    ...course,
    imageUrl: course.imageUrl && !failed.includes(course.imageUrl) ? course.imageUrl : undefined,
    spots: course.spots.filter((s) => !s.imageUrl || !failed.includes(s.imageUrl)),
  });
  const source = uri && !failed.includes(uri) ? bundled[uri] ?? { uri } : null;
  if (!source && fallback) return fallback;
  return (
    <View style={[styles.cover, style]}>
      <LinearGradient
        colors={['#181818', '#777777', '#282828']}
        start={{ x: 0, y: 1 }}
        end={{ x: 1, y: 0 }}
        style={styles.fallback}
      >
        <Ionicons name="trail-sign-outline" color="#ffffff99" size={36} />
      </LinearGradient>
      {source && uri && (
        <Image source={source} style={styles.photo} resizeMode="cover" onError={() => setFailed((prev) => [...prev, uri])} />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  cover: { overflow: 'hidden' },
  fallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
