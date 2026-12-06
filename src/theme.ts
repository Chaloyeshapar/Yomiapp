import { useColorScheme } from 'react-native';

import { prefsStore } from './lib/store';

// Pure white and pure black, with the logo's orange as the accent.
const light = {
  dark: false,
  background: '#FFFFFF',
  surface: '#FFFFFF',
  fill: '#78788029',
  text: '#000000',
  muted: '#6C6C70',
  border: '#3C3C4333',
  primary: '#F9744A',
  onPrimary: '#FFFFFF',
  danger: '#FF3B30',
  success: '#34C759',
};
const dark = {
  dark: true,
  background: '#000000',
  surface: '#101010',
  fill: '#7878805C',
  text: '#FFFFFF',
  muted: '#98989F',
  border: '#54545899',
  primary: '#FF8A5C',
  onPrimary: '#FFFFFF',
  danger: '#FF453A',
  success: '#30D158',
};
export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, full: 999 } as const;

/** Colours offered for folders: the logo's, plus a few plain ones. */
export const folderPalette: [string, string][] = [
  ['#FC8157', 'Orange'], ['#FE9B57', 'Amber'], ['#FB897B', 'Coral'], ['#E4A0A8', 'Rose'],
  ['#BC8C9C', 'Mauve'], ['#8B9DC0', 'Periwinkle'], ['#8CA9C6', 'Sky'], ['#8E8E93', 'Grey'],
];

export function useColors(): Colors {
  const system = useColorScheme();
  const theme = prefsStore.useSelector((p) => p.theme);
  const isDark = theme === 'system' ? system === 'dark' : theme === 'dark';
  if (!isDark) return light;
  return dark;
}
