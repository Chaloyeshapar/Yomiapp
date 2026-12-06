import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DownloadNotice } from '../components/download-notice';
import { forgetLegacySharedR2Credentials } from '../lib/shared-drive';
import { startDownloadNotifications } from '../lib/download-notification';
import { tidyDownloads } from '../lib/downloads';
import { useLibrarySync } from '../lib/library';
import { hydrateStores } from '../lib/store';
import { useColors } from '../theme';

SplashScreen.preventAutoHideAsync();

export const unstable_settings = { initialRouteName: '(tabs)' };

// Before Android 13 the default screen change is a zooming pop (react-native-screens
// ships two versions), so those phones get a plain slide instead.
const screenAnimation = Platform.OS === 'android' && Number(Platform.Version) < 33 ? 'ios_from_right' : 'default';

function Navigator() {
  const colors = useColors();
  const base = colors.dark ? DarkTheme : DefaultTheme;
  useLibrarySync();
  return (
    <ThemeProvider
      value={{ ...base, colors: { ...base.colors, background: colors.background, card: colors.background, text: colors.text, primary: colors.primary, border: colors.border } }}>
      <View style={{ flex: 1 }}>
        <StatusBar style={colors.dark ? 'light' : 'dark'} hidden={false} />
        <Stack screenOptions={{ animation: screenAnimation, headerShadowVisible: false, headerTintColor: colors.primary, headerTitleStyle: { color: colors.text, fontWeight: '700' } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="player" options={{ headerShown: false, animation: 'fade' }} />
        </Stack>
        <DownloadNotice />
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    hydrateStores().finally(() => {
      try {
        tidyDownloads();
      } catch (error) {
        // Housekeeping must never keep the app on the splash screen.
        console.warn('Could not tidy downloads', error);
      }
      void forgetLegacySharedR2Credentials();
      startDownloadNotifications();
      setReady(true);
      SplashScreen.hideAsync();
    });
  }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {ready ? <Navigator /> : null}
    </GestureHandlerRootView>
  );
}
