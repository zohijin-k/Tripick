import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Course } from '../types/course';

export type SaveFeedback =
  | { kind: 'course'; id: string; localOnly: boolean }
  | { kind: 'profile'; localOnly: boolean };

export type RootStackParamList = {
  Home: { mine?: boolean; saved?: SaveFeedback } | undefined;
  CourseDetail: { courseId: string };
  Trace: { courseId: string };
  SmartCourse: undefined;
  Profile: undefined;
  NearbyCourses: { placeName: string; courses: Course[] };
};

export type HomeScreenProps = NativeStackScreenProps<RootStackParamList, 'Home'>;
export type CourseDetailScreenProps = NativeStackScreenProps<RootStackParamList, 'CourseDetail'>;
export type TraceScreenProps = NativeStackScreenProps<RootStackParamList, 'Trace'>;
