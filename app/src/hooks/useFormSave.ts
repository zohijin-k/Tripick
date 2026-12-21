import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList, SaveFeedback } from '../navigation/types';

export function useFormSave(dirty: boolean) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<SaveFeedback>();
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);

  usePreventRemove(!saved && (dirty || saving), ({ data }) => {
    if (pending.current) return;
    Alert.alert('저장하지 않고 나갈까요?', '지금까지 수정한 내용이 사라져요.', [
      { text: '계속 편집', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // 저장이 끝나고 화면 이탈 보호가 해제된 뒤에만 홈으로 돌아간다.
  useEffect(() => {
    if (!saved) return;
    navigation.popTo('Home', saved.kind === 'course' ? { mine: true, saved } : { saved }, { merge: true });
  }, [navigation, saved]);

  const save = async (submit: () => Promise<SaveFeedback>) => {
    if (pending.current) return;
    pending.current = true;
    Keyboard.dismiss();
    setFailed(false);
    setSaving(true);
    try {
      setSaved(await submit());
    } catch {
      pending.current = false;
      setSaving(false);
      setFailed(true);
    }
  };

  return { save, saving, failed };
}
