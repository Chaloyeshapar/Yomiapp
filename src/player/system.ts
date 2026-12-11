import * as Brightness from 'expo-brightness';
import { Platform } from 'react-native';

import { clamp } from '../lib/format';

type VolumeApi = typeof import('react-native-volume-manager');

// Not part of Expo Go, so the player still has to work without it.
let volumeApi: VolumeApi | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  volumeApi = require('react-native-volume-manager') as VolumeApi;
} catch {
  volumeApi = null;
}

let writtenAt = 0;

export async function readVolume(): Promise<number | null> {
  try {
    return (await volumeApi?.getVolume())?.volume ?? null;
  } catch {
    return null;
  }
}

export function writeVolume(value: number): boolean {
  if (!volumeApi) return false;
  writtenAt = Date.now();
  volumeApi.setVolume(clamp(value, 0, 1), { showUI: false }).catch(() => {});
  return true;
}

/** Calls back when the media volume changes, such as from the phone's volume keys. */
export function watchVolume(onChange: (volume: number) => void): () => void {
  try {
    const subscription = volumeApi?.addVolumeListener(({ volume, type }) => {
      // Android also reports ring, alarm and notification changes.
      if (type && type !== 'music') return;
      // A swipe on the video already shows its own level; ignore its echo.
      if (Date.now() - writtenAt < 600) return;
      onChange(clamp(volume, 0, 1));
    });
    return () => subscription?.remove();
  } catch {
    return () => {};
  }
}

export function showSystemVolumeUI(enabled: boolean) {
  volumeApi?.showNativeVolumeUI({ enabled }).catch(() => {});
}

export const readBrightness = () => Brightness.getBrightnessAsync().catch(() => 0.5);

export function writeBrightness(value: number) {
  Brightness.setBrightnessAsync(clamp(value, 0, 1)).catch(() => {});
}

export function releaseBrightness(original: number | null) {
  if (Platform.OS === 'android') Brightness.restoreSystemBrightnessAsync().catch(() => {});
  else if (original !== null) writeBrightness(original);
}
