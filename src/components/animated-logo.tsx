import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';

import { downloadJobsStore } from '../lib/store';

/*
 * The logo, alive but cheap: three soft colour fields from the logo drift slowly inside the tile
 * and a light sheen passes over it now and then. No shader and no extra library, only a few
 * transforms that run on the UI thread. It stands still when the screen is not showing.
 */
function Field({ size, color, x, y, drift, phase, on }: {
  size: number; color: string; x: number; y: number; drift: number; phase: number; on: boolean;
}) {
  const t = useSharedValue(phase);
  useEffect(() => {
    if (!on) { cancelAnimation(t); return; }
    t.value = withRepeat(withTiming(phase + 1, { duration: drift, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(t);
  }, [on, drift, phase, t]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.sin(t.value * Math.PI * 2) * size * 0.28 },
      { translateY: Math.cos(t.value * Math.PI * 2) * size * 0.28 },
    ],
  }));
  const r = size * 0.9;
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: r, height: r, left: x * size - r / 2, top: y * size - r / 2, borderRadius: r / 2,
        experimental_backgroundImage: `radial-gradient(circle, ${color}, rgba(0,0,0,0) 70%)` }, style]}
    />
  );
}

export function AnimatedLogo({ size = 36 }: { size?: number }) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  // Everything else gets the phone's attention while a download runs.
  const downloading = downloadJobsStore.useSelector((jobs) => jobs.some((job) => job.status === 'active'));
  const on = focused && !reduced && !downloading;
  const sheen = useSharedValue(0);
  useEffect(() => {
    if (!on) { cancelAnimation(sheen); return; }
    sheen.value = 0;
    sheen.value = withRepeat(withTiming(1, { duration: 4200, easing: Easing.inOut(Easing.quad) }), -1, false);
    return () => cancelAnimation(sheen);
  }, [on, sheen]);
  const sheenStyle = useAnimatedStyle(() => ({
    // Parked off the tile for the first half of each cycle, then it sweeps across.
    transform: [{ translateX: (sheen.value * 2.6 - 1.5) * size }, { rotate: '20deg' }],
    opacity: 0.55,
  }));

  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.22, overflow: 'hidden', backgroundColor: '#FC8157' }} accessibilityLabel="Yomi">
      <Field size={size} color="#FE9B57" x={0.2} y={0.3} drift={9000} phase={0} on={on} />
      <Field size={size} color="#8B9DC0" x={0.4} y={1.0} drift={11000} phase={0.3} on={on} />
      <Field size={size} color="#E4A0A8" x={0.95} y={0.1} drift={13000} phase={0.6} on={on} />
      <Image source={require('../../assets/images/play-mark.png')} style={StyleSheet.absoluteFill} contentFit="contain" />
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: -size * 0.3, bottom: -size * 0.3, width: size * 0.28, backgroundColor: '#fff' }, sheenStyle]}
      />
    </View>
  );
}
