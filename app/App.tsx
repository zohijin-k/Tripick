import React from 'react';
import { DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { RootStack } from './src/navigation/RootStack';
import { GlassProvider } from './src/components/ui/Glass';
import { colors } from './src/theme';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** 화면 전환 중 흰 배경이 번쩍이지 않도록 앱 배경색을 내비게이션 테마에 맞춘다 */
const navTheme: Theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.brand, text: colors.text, card: colors.surface, border: colors.border },
};

export default function App() {
  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navTheme}>
        <GlassProvider>
          <RootStack />
        </GlassProvider>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
