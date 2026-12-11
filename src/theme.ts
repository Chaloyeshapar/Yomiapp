import { useTheme } from 'panelui-native';

import { playerTone } from './lib/player-tone';

// PanelUI default light and dark theme tokens (matching panelui-native/theme.css).
const light = {
  dark: false,
  background: '#ffffff',
  surface: '#f7f7f7',
  card: '#ffffff',
  popover: '#ffffff',
  fill: 'rgba(0, 0, 0, 0.06)',
  text: '#262626',
  muted: '#686868',
  border: 'rgba(0, 0, 0, 0.08)',
  primary: '#262626',
  onPrimary: '#fafafa',
  danger: '#ef4444',
  success: '#10b981',
  warning: '#f59e0b',
  info: '#3b82f6',
};
const dark = {
  dark: true,
  background: '#141414',
  surface: '#1c1c1c',
  card: '#191919',
  popover: '#1d1d1d',
  fill: 'rgba(255, 255, 255, 0.08)',
  text: '#f5f5f5',
  muted: '#878787',
  border: 'rgba(255, 255, 255, 0.06)',
  primary: '#f5f5f5',
  onPrimary: '#262626',
  danger: '#f15757',
  success: '#10b981',
  warning: '#f59e0b',
  info: '#3b82f6',
};
export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 6, md: 8, lg: 10, xl: 14, full: 999 } as const;

/** Colours offered for folders. */
export const folderPalette: [string, string][] = [
  ['#262626', 'Charcoal'], ['#3b82f6', 'Blue'], ['#10b981', 'Green'], ['#f59e0b', 'Amber'],
  ['#ef4444', 'Red'], ['#8b5cf6', 'Violet'], ['#ec4899', 'Pink'], ['#737373', 'Grey'],
];

export function useColors(): Colors {
  const { theme } = useTheme();
  return theme === 'dark' ? dark : light;
}

export function usePlayerTone(backdrop?: number) {
  return playerTone(useColors().dark, backdrop);
}
