import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { deleteAccount, enableBackendAccount, isBackendAccountDisabled } from '../api/backendApi';
import {
  DURATIONS,
  getTravelProfile,
  saveTravelProfile,
  TRANSPORTS,
  TRAVEL_STYLES,
  type TravelProfile,
} from '../utils/profileStorage';
import { Screen } from '../components/ui/Glass';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Card } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { ChoiceGroup } from '../components/ui/ChoiceGroup';
import { profilePrompt } from '../utils/travelForm';
import { useFormSave } from '../hooks/useFormSave';
import { colors, radius, space, type } from '../theme';

type ProfileNav = NativeStackNavigationProp<RootStackParamList, 'Profile'>;

export function ProfileScreen() {
  const navigation = useNavigation<ProfileNav>();
  const [profile, setProfile] = useState<TravelProfile | null>(null);
  const [initial, setInitial] = useState<TravelProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [accountDisabled, setAccountDisabled] = useState(false);
  const dirty =
    !!profile &&
    !!initial &&
    (profile.nickname.trim() !== initial.nickname ||
      profile.travelStyle !== initial.travelStyle ||
      profile.duration !== initial.duration ||
      profile.transport !== initial.transport);
  const { save, saving, failed } = useFormSave(dirty && !deleting);
  const hint = profilePrompt(profile);

  useEffect(() => {
    let active = true;
    Promise.all([getTravelProfile(), isBackendAccountDisabled()]).then(([saved, disabled]) => {
      if (!active) return;
      setProfile(saved);
      setInitial(saved);
      setAccountDisabled(disabled);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = () => {
    if (!profile || hint || deleting) return;
    void save(async () => {
      const result = await saveTravelProfile({ ...profile, nickname: profile.nickname.trim() });
      return { kind: 'profile', ...result };
    });
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      '계정과 데이터 삭제',
      '내 코스, 수행 기록, 체크인, 리뷰와 기기에 저장된 TRIPICK 데이터를 모두 삭제합니다. 이 작업은 되돌릴 수 없습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '모두 삭제',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            const deleted = await deleteAccount();
            setDeleting(false);
            if (!deleted) {
              Alert.alert('삭제 실패', '네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
              return;
            }
            setInitial(null);
            Alert.alert('삭제 완료', '계정과 관련 데이터가 삭제되었습니다.', [
              { text: '확인', onPress: () => navigation.popToTop() },
            ]);
          },
        },
      ],
    );
  };

  const reconnect = async () => {
    await enableBackendAccount();
    setAccountDisabled(false);
    const saved = await getTravelProfile();
    setInitial(saved);
    setProfile(saved);
  };

  return (
    <Screen>
      <ScreenHeader eyebrow="내 정보" title="여행 취향" onBack={() => navigation.goBack()} />
      {!profile ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            pointerEvents={saving || deleting ? 'none' : 'auto'}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <Card>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                닉네임
              </Text>
              <TextInput
                selectionColor={colors.brand}
                style={styles.input}
                value={profile.nickname}
                onChangeText={(nickname) => setProfile({ ...profile, nickname })}
                placeholder="닉네임"
                placeholderTextColor={colors.textDisabled}
                maxLength={20}
                returnKeyType="done"
                editable={!saving && !deleting}
                accessibilityLabel="닉네임"
              />
            </Card>
            <ChoiceGroup
              title="여행 스타일"
              options={TRAVEL_STYLES}
              selected={profile.travelStyle}
              onSelect={(travelStyle) => setProfile({ ...profile, travelStyle })}
            />
            <ChoiceGroup
              title="선호 소요 시간"
              options={DURATIONS}
              selected={profile.duration}
              onSelect={(duration) => setProfile({ ...profile, duration })}
            />
            <ChoiceGroup
              title="이동 방식"
              options={TRANSPORTS}
              selected={profile.transport}
              onSelect={(transport) => setProfile({ ...profile, transport })}
            />

            <View style={styles.info}>
              <Text style={styles.infoTitle}>추천에 어떻게 쓰이나요?</Text>
              <Text style={styles.infoText}>
                주변 코스 알림과 스마트 코스를 만들 때, 고른 취향에 맞는 장소와 코스를 먼저 보여 드려요.
              </Text>
            </View>

            <Card style={styles.dangerCard}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                계정 및 데이터
              </Text>
              {accountDisabled ? (
                <>
                  <Text style={styles.accountText}>서버 계정과 저장 데이터가 삭제되었고 동기화가 꺼져 있어요.</Text>
                  <Button title="새 계정으로 다시 시작" variant="outline" onPress={reconnect} />
                </>
              ) : (
                <>
                  <Text style={styles.accountText}>
                    삭제하면 내 코스, 수행 기록, 체크인과 리뷰가 서버와 이 기기에서 모두 지워져요.
                  </Text>
                  <Button
                    title="계정과 데이터 삭제"
                    variant="outline"
                    color={colors.text}
                    loading={deleting}
                    loadingTitle="삭제 중…"
                    disabled={saving}
                    onPress={confirmDeleteAccount}
                  />
                </>
              )}
            </Card>
          </ScrollView>
          <BottomBar>
            <Button
              title={failed ? '다시 저장하기' : '취향 저장'}
              icon="checkmark"
              subtitle={hint ?? (failed ? '저장하지 못했어요. 입력한 내용은 그대로예요' : undefined)}
              disabled={!!hint || deleting}
              loading={saving}
              loadingTitle="취향 저장 중…"
              onPress={handleSave}
            />
          </BottomBar>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.lg, paddingBottom: space.xxl },
  sectionTitle: { ...type.headline, fontSize: 15, marginBottom: space.md },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  info: { backgroundColor: colors.surfaceMuted, borderRadius: radius.lg, padding: space.lg, marginBottom: space.md },
  infoTitle: { ...type.bodyStrong },
  infoText: { ...type.body, fontSize: 13, marginTop: 4 },
  dangerCard: { gap: space.sm },
  accountText: { ...type.caption, lineHeight: 18, marginBottom: space.sm },
});
