import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './ui/Button';
import { PressableScale } from './ui/PressableScale';
import { colors, radius, space, type } from '../theme';

const MAX_COMMENT = 80;

const RATING_LABELS: Record<number, string> = {
  1: '아쉬워요',
  2: '별로예요',
  3: '보통이에요',
  4: '좋았어요',
  5: '최고예요!',
};

interface Props {
  visible: boolean;
  courseTitle: string;
  onClose: () => void;
  onSubmit: (rating: number, comment: string) => void | Promise<void>;
}

export function ReviewModal({ visible, courseTitle, onClose, onSubmit }: Props) {
  const insets = useSafeAreaInsets();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setRating(0);
    setComment('');
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  // 제출이 끝날 때까지 버튼을 잠가 중복 리뷰를 막는다
  const handleSubmit = async () => {
    if (rating === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(rating, comment.trim());
      reset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="닫기" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.xl }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <Text style={styles.heading} accessibilityRole="header">코스 리뷰 남기기</Text>
          <Text style={styles.sub} numberOfLines={1}>{courseTitle}</Text>

          <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel="별점">
            {[1, 2, 3, 4, 5].map((n) => (
              <PressableScale
                key={n}
                scaleTo={0.85}
                onPress={() => setRating(n)}
                accessibilityRole="radio"
                accessibilityLabel={`${n}점, ${RATING_LABELS[n]}`}
                accessibilityState={{ checked: rating === n }}
                hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              >
                <Text style={[styles.star, n <= rating && { color: colors.star }]}>★</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={[styles.ratingLabel, rating === 0 && { color: colors.textMuted }]}>
            {rating > 0 ? RATING_LABELS[rating] : '별을 눌러 평가해 주세요'}
          </Text>

          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="한 줄 후기를 남겨 주세요 (선택)"
              placeholderTextColor={colors.textDisabled}
              value={comment}
              onChangeText={setComment}
              maxLength={MAX_COMMENT}
              returnKeyType="done"
              accessibilityLabel="한 줄 후기"
            />
            <Text style={styles.count}>{comment.length}/{MAX_COMMENT}</Text>
          </View>

          <View style={styles.btnRow}>
            <Button title="나중에" variant="outline" color={colors.textMuted} onPress={handleClose} style={styles.flex1} />
            <Button title="리뷰 등록" onPress={handleSubmit} disabled={rating === 0} loading={submitting} style={styles.flex2} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: space.xxl,
    paddingTop: space.md,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: space.xl },
  heading: { ...type.title, textAlign: 'center' },
  sub: { ...type.caption, fontSize: 13, textAlign: 'center', marginTop: 4 },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.xl },
  star: { fontSize: 40, color: colors.border },
  ratingLabel: { textAlign: 'center', fontSize: 15, fontWeight: '800', color: colors.warning, marginTop: space.sm, marginBottom: space.lg },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, fontSize: 14, color: colors.text, paddingVertical: space.md },
  count: { ...type.caption, fontSize: 11 },
  btnRow: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
});
