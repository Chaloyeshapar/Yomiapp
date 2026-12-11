import { BlurView } from 'expo-blur';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { prefsStore } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { useColors, usePlayerTone } from '../theme';

type Props = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** A surface drawn over video; light or dark with the app theme. */
  onMedia?: boolean;
  /** Content to blur behind this surface. Without it the glass is tinted only. */
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  /** Remounts only the BlurView when switching blur targets. */
  blurKey?: string;
  /** How solid a surface over video is, 0 to 1. The rim and sheen fade with it. */
  backdrop?: number;
};

/**
 * A "liquid glass" surface: translucent tint, a light sheen and a bright rim.
 * With the setting off it uses PanelUI's popover surface.
 */
export function Glass({ children, style, onMedia, blurTarget, blurKey, backdrop }: Props) {
  const colors = useColors();
  const liquidGlass = prefsStore.useSelector((p) => p.liquidGlass) && uiConfig.enableNativeGlassBlur;
  const tone = usePlayerTone(backdrop);
  const dark = onMedia ? !tone.light : colors.dark;
  const rim = backdrop === undefined ? 1 : Math.min(1, backdrop / 0.55);

  if (!liquidGlass) {
    return (
      <View
        style={[
          onMedia
            ? { backgroundColor: tone.surface }
            : { backgroundColor: colors.popover, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
          style,
        ]}>
        {children}
      </View>
    );
  }

  const blurred = !!blurTarget;
  const solid = dark ? (blurred ? '#1C1C1E80' : '#1D1D1DE6') : blurred ? '#FFFFFF8C' : '#FFFFFFE6';
  const media = backdrop === undefined ? (dark ? '#1C1C1E8C' : '#FFFFFFD9') : tone.surface;
  const tint = onMedia ? media : solid;
  return (
    <View
      style={[
        styles.glass,
        {
          borderColor: dark ? `rgba(255,255,255,${0.19 * rim})` : colors.border,
          boxShadow: dark ? `0 6px 24px rgba(0,0,0,${0.35 * rim})` : '0 6px 24px rgba(0,0,0,0.12)',
        },
        style,
      ]}>
      {blurTarget && (
        <BlurView
          key={blurKey}
          blurTarget={blurTarget}
          // Real-time blur is only cheap from Android 12; older phones get the tint alone.
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={50}
          tint={dark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: tint,
            experimental_backgroundImage: dark
              ? `linear-gradient(160deg, rgba(255,255,255,${0.16 * rim}), rgba(255,255,255,0) 55%, rgba(255,255,255,${0.06 * rim}))`
              : 'linear-gradient(160deg, rgba(255,255,255,0.9), rgba(255,255,255,0) 55%, rgba(255,255,255,0.4))',
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  glass: { borderWidth: 1, overflow: 'hidden' },
});
