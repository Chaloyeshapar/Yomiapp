import '../global.css';

import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, type ErrorBoundaryProps, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Button, EmptyState, PanelUIProvider, PanelUITheme, Text } from 'panelui-native';
import { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';

import { DialogHost } from '../components/dialog-host';
import { DownloadNotice } from '../components/download-notice';
import { Icon } from '../components/ui';
import { startDownloadNotifications } from '../lib/download-notification';
import { tidyDownloads } from '../lib/downloads';
import { useLibrarySync } from '../lib/library';
import { checkAndFetchOtaUpdate, reloadWithOtaUpdate } from '../lib/ota';
import { forgetLegacySharedR2Credentials } from '../lib/shared-drive';
import { syncReminders } from '../lib/reminders';
import { hydrateStores, prefsStore, setStoresInBackground } from '../lib/store';
import { useColors } from '../theme';

SplashScreen.preventAutoHideAsync();

export const unstable_settings = { initialRouteName: '(tabs)' };

// Before Android 13 the default screen change is a zooming pop (react-native-screens
// ships two versions), so those phones get a plain slide instead.
const screenAnimation = Platform.OS === 'android' && Number(Platform.Version) < 33 ? 'ios_from_right' : 'default';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const colors = useColors();
  const [checking, setChecking] = useState(false);
  // Shown on the page: this screen replaces the app, dialogs included.
  const [notice, setNotice] = useState('');

  const checkFix = async () => {
    if (checking) return;
    setChecking(true);
    const result = await checkAndFetchOtaUpdate();
    setChecking(false);
    if (result.status === 'updated') {
      await reloadWithOtaUpdate();
      return;
    }
    setNotice(
      result.status === 'up-to-date' ? 'The latest version for this build is already installed.'
        : result.status === 'unavailable' ? result.reason
          : result.message,
    );
  };

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState>
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <Icon name="alert-circle-outline" size={24} color={colors.danger} />
          </EmptyState.Media>
          <EmptyState.Title>Something went wrong</EmptyState.Title>
          <EmptyState.Description>{error.message || 'An unexpected error occurred.'}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button fullWidth onPress={retry}>Try again</Button>
          <Button fullWidth variant="secondary" loading={checking} onPress={() => void checkFix()}>
            <Text size="base" weight="medium">Check for OTA fix</Text>
          </Button>
          {notice ? <Text size="sm" muted className="text-center">{notice}</Text> : null}
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

function Navigator() {
  const colors = useColors();
  const base = colors.dark ? DarkTheme : DefaultTheme;
  useLibrarySync();
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: colors.background,
          card: colors.background,
          text: colors.text,
          primary: colors.primary,
          border: colors.border,
        },
      }}>
      <View className="flex-1 bg-background">
        <StatusBar style={colors.dark ? 'light' : 'dark'} hidden={false} />
        <Stack
          screenOptions={{
            animation: screenAnimation,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.primary,
            headerTitleStyle: { color: colors.text, fontWeight: '700' },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="player" options={{ headerShown: false, animation: 'fade' }} />
        </Stack>
        <DownloadNotice />
        {Platform.OS !== 'web' ? <ReminderTapHandler /> : null}
      </View>
    </ThemeProvider>
  );
}

AppState.addEventListener('change', (state) => {
  setStoresInBackground(state !== 'active');
  // Keep the scheduled reminders in step (the exact-alarm permission may have just been granted).
  if (state === 'active') void syncReminders();
});

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/** Opens the Reminders screen when a reminder notification is tapped. */
function ReminderTapHandler() {
  const response = Notifications.useLastNotificationResponse();
  const id = response?.notification.request.identifier;
  const kind = (response?.notification.request.content.data as { kind?: string } | undefined)?.kind;
  useEffect(() => {
    if (kind === 'reminder') router.push('/reminders');
  }, [id, kind]);
  return null;
}

let startup: Promise<void> | null = null;

/**
 * Once per run of the app. Closing Yomi while it downloads leaves it running, and opening
 * it again draws a new screen: housekeeping then would mark the live download as paused.
 */
function startUp() {
  startup ??= hydrateStores().then(() => {
    try {
      tidyDownloads();
    } catch (error) {
      // Housekeeping must never keep the app on the splash screen.
      console.warn('Could not tidy downloads', error);
    }
    void forgetLegacySharedR2Credentials();
    startDownloadNotifications();
    void syncReminders();
  });
  return startup;
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const themePref = prefsStore.useSelector((p) => p.theme);

  useEffect(() => {
    PanelUITheme.setTheme(themePref);
  }, [themePref]);

  useEffect(() => {
    startUp().finally(() => {
      PanelUITheme.setTheme(prefsStore.get().theme);
      setReady(true);
      SplashScreen.hideAsync();
    });
  }, []);

  return (
    <PanelUIProvider>
      {ready ? <Navigator /> : null}
      <DialogHost />
    </PanelUIProvider>
  );
}
