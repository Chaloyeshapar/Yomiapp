import { BlurView } from 'expo-blur';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { prefsStore } from '../lib/store';
import { useColors } from '../theme';

type Props = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Glass over video or other dark content, whatever the app theme. */
  onMedia?: boolean;
  /** Content to blur behind this surface. Without it the glass is tinted only. */
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  /** Remounts only the BlurView when switching blur targets. */
  blurKey?: string;
  /** Darkness of a surface over video, 0 to 1. The rim and sheen fade with it. */
  backdrop?: number;
};

/**
 * A "liquid glass" surface: translucent tint, a light sheen and a bright rim.
 * With the setting off it is a plain solid surface.
 */
export function Glass({ children, style, onMedia, blurTarget, blurKey, backdrop }: Props) {
  const colors = useColors();
  const liquidGlass = prefsStore.useSelector((p) => p.liquidGlass);
  const dark = onMedia || colors.dark;

  const media = backdrop === undefined ? undefined : `rgba(28,28,30,${backdrop})`;
  const rim = backdrop === undefined ? 1 : Math.min(1, backdrop / 0.55);

  if (!liquidGlass) {
    return <View style={[{ backgroundColor: onMedia ? (media ?? '#1C1C1EE6') : colors.surface }, style]}>{children}</View>;
  }

  const blurred = !!blurTarget;
  const tint = media ?? (dark ? (blurred ? '#1C1C1E80' : onMedia ? '#1C1C1E8C' : '#26262AE6') : blurred ? '#FFFFFF8C' : '#FFFFFFE6');
  return (
    <View
      style={[
        styles.glass,
        {
          borderColor: dark ? `rgba(255,255,255,${0.19 * rim})` : '#FFFFFFD0',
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
