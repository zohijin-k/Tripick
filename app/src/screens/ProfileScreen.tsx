import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { deleteAccount, enableBackendAccount, isBackendAccountDisabled } from '../api/backendApi';
import { DURATIONS, getTravelProfile, saveTravelProfile, TRANSPORTS, TRAVEL_STYLES, type TravelProfile } from '../utils/profileStorage';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Card } from '../components/ui/primitives';
import { BottomBar, Button } from '../components/ui/Button';
import { PressableScale } from '../components/ui/PressableScale';
import { colors, radius, space, type, withAlpha } from '../theme';

type ProfileNav = NativeStackNavigationProp<RootStackParamList, 'Profile'>;

function Selector({
  title,
  values,
  selected,
  onSelect,
}: {
  title: string;
  values: readonly string[];
  selected: string | null;
  onSelect: (value: string) => void;
}) {
  return (
    <Card>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      <View style={styles.options} accessibilityRole="radiogroup">
        {values.map((value) => {
          const on = selected === value;
          return (
            <PressableScale
              key={value}
              onPress={() => onSelect(value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={value}
              style={[styles.option, on && styles.optionOn]}
            >
              <Text style={[styles.optionText, on && styles.optionTextOn]}>{value}</Text>
            </PressableScale>
          );
        })}
      </View>
    </Card>
  );
}

export function ProfileScreen() {
  const navigation = useNavigation<ProfileNav>();
  const [profile, setProfile] = useState<TravelProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountDisabled, setAccountDisabled] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getTravelProfile(), isBackendAccountDisabled()]).then(([saved, disabled]) => {
      if (!active) return;
      setProfile(saved);
      setAccountDisabled(disabled);
    });
    return () => { active = false; };
  }, []);

  const save = async () => {
    if (!profile) return;
    const nickname = profile.nickname.trim();
    if (!nickname) {
      Alert.alert('닉네임 필요', '닉네임을 입력해 주세요.');
      return;
    }
    if (!profile.travelStyle || !profile.duration || !profile.transport) {
      Alert.alert('취향 선택 필요', '여행 스타일, 소요 시간, 이동 방식을 모두 선택해 주세요.');
      return;
    }
    setSaving(true);
    try {
      await saveTravelProfile({ ...profile, nickname });
      Alert.alert('저장 완료', '앞으로 이 취향을 우선해 코스를 추천할게요.', [{ text: '확인', onPress: () => navigation.goBack() }]);
    } catch {
      Alert.alert('저장 실패', '잠시 후 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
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
            Alert.alert('삭제 완료', '계정과 관련 데이터가 삭제되었습니다.', [{ text: '확인', onPress: () => navigation.popToTop() }]);
          },
        },
      ],
    );
  };

  const reconnect = async () => {
    await enableBackendAccount();
    setAccountDisabled(false);
    setProfile(await getTravelProfile());
  };

  return (
    <View style={styles.root}>
      <ScreenHeader eyebrow="내 정보" title="여행 취향" onBack={() => navigation.goBack()} />
      {!profile ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <>
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Card>
                <Text style={styles.sectionTitle} accessibilityRole="header">닉네임</Text>
                <TextInput
                  style={styles.input}
                  value={profile.nickname}
                  onChangeText={(nickname) => setProfile({ ...profile, nickname })}
                  placeholder="닉네임"
                  placeholderTextColor={colors.textDisabled}
                  maxLength={20}
                  accessibilityLabel="닉네임"
                />
              </Card>
              <Selector title="여행 스타일" values={TRAVEL_STYLES} selected={profile.travelStyle} onSelect={(travelStyle) => setProfile({ ...profile, travelStyle })} />
              <Selector title="선호 소요 시간" values={DURATIONS} selected={profile.duration} onSelect={(duration) => setProfile({ ...profile, duration })} />
              <Selector title="이동 방식" values={TRANSPORTS} selected={profile.transport} onSelect={(transport) => setProfile({ ...profile, transport })} />

              <View style={styles.info}>
                <Text style={styles.infoTitle}>추천에 어떻게 쓰이나요?</Text>
                <Text style={styles.infoText}>주변 코스 알림과 스마트 코스를 만들 때, 고른 취향에 맞는 장소와 코스를 먼저 보여 드려요.</Text>
              </View>

              <Card style={styles.dangerCard}>
                <Text style={styles.sectionTitle} accessibilityRole="header">계정 및 데이터</Text>
                {accountDisabled ? (
                  <>
                    <Text style={styles.accountText}>서버 계정과 저장 데이터가 삭제되었고 동기화가 꺼져 있어요.</Text>
                    <Button title="새 계정으로 다시 시작" variant="outline" color={colors.brand} onPress={reconnect} />
                  </>
                ) : (
                  <>
                    <Text style={styles.accountText}>삭제하면 내 코스, 수행 기록, 체크인과 리뷰가 서버와 이 기기에서 모두 지워져요.</Text>
                    <Button title="계정과 데이터 삭제" variant="outline" color={colors.danger} loading={deleting} onPress={confirmDeleteAccount} />
                  </>
                )}
              </Card>
            </ScrollView>
          </KeyboardAvoidingView>
          <BottomBar>
            <Button title="취향 저장" color={colors.navy} loading={saving} onPress={save} />
          </BottomBar>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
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
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    backgroundColor: colors.surface,
  },
  optionOn: { borderColor: colors.brand, backgroundColor: withAlpha(colors.brand, 0.1) },
  optionText: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  optionTextOn: { color: colors.brand },
  info: { backgroundColor: colors.brandSoft, borderRadius: radius.lg, padding: space.lg, marginBottom: space.md },
  infoTitle: { ...type.bodyStrong, color: colors.brand },
  infoText: { ...type.body, fontSize: 13, marginTop: 4 },
  dangerCard: { gap: space.sm },
  accountText: { ...type.caption, lineHeight: 18, marginBottom: space.sm },
});
