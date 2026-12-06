import { memo, useMemo, useRef } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import {
  GestureDetector, useCompetingGestures, useExclusiveGestures, useLongPressGesture, usePanGesture,
  usePinchGesture, useSimultaneousGestures, useTapGesture,
} from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';

import { clamp } from '../lib/format';
import type { Prefs } from '../lib/store';
import { readBrightness, readVolume, writeBrightness, writeVolume } from './system';

export type ZoomValues = {
  scale: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
};

export type Feedback =
  | { kind: 'seek'; time: number; delta: number }
  | { kind: 'volume' | 'brightness'; value: number }
  | { kind: 'text'; text: string }
  | null;

type Props = {
  prefs: Prefs;
  locked: boolean;
  zoom: ZoomValues;
  getTime: () => number;
  getDuration: () => number;
  isPlaying: () => boolean;
  beginScrub: () => void;
  scrubSeek: (time: number) => void;
  endScrub: (time: number) => void;
  skip: (seconds: number) => void;
  togglePlay: () => void;
  toggleControls: () => void;
  setBoost: (rate: number | null) => void;
  getPlayerVolume: () => number;
  setPlayerVolume: (value: number) => void;
  onBrightness: (value: number) => void;
  show: (feedback: Feedback, hideAfter?: number) => void;
};

// Swipes that start this close to the edge belong to the system.
const EDGE = 32;

type Drag = {
  mode: 'undecided' | 'seek' | 'volume' | 'brightness' | 'move' | 'ignored';
  startX: number;
  startY: number;
  base: number;
  lastTime: number;
  ready: boolean;
};

export const GestureLayer = memo(function GestureLayer(props: Props) {
  const { prefs, locked } = props;
  const propsRef = useRef(props);
  propsRef.current = props;

  const size = useRef({ width: 1, height: 1 });
  const drag = useRef<Drag>({ mode: 'ignored', startX: 0, startY: 0, base: 0, lastTime: 0, ready: false });
  const pinchStart = useRef(1);
  const doubleSeek = useRef({ total: 0, at: 0 });
  const dragId = useRef(0);
  const boosting = useRef(false);

  const endDrag = () => {
    const { mode, lastTime } = drag.current;
    dragId.current++;
    drag.current.mode = 'ignored';
    if (mode === 'seek') propsRef.current.endScrub(lastTime);
    if (mode === 'seek' || mode === 'volume' || mode === 'brightness') propsRef.current.show(null, 600);
  };

  const panConfig = useMemo<Parameters<typeof usePanGesture>[0]>(() => ({
    runOnJS: true,
    enabled: !locked,
    minDistance: 12,
    maxPointers: 2,
    onActivate: (e) => {
      const { width, height } = size.current;
      const x = e.x - e.translationX;
      const y = e.y - e.translationY;
      const atEdge = x < EDGE || x > width - EDGE || y < EDGE || y > height - EDGE;
      dragId.current++;
      drag.current = {
        mode: atEdge ? 'ignored' : 'undecided',
        startX: e.translationX,
        startY: e.translationY,
        base: 0,
        lastTime: 0,
        ready: false,
      };
    },
    onUpdate: (e) => {
      const p = propsRef.current;
      const d = drag.current;
      if (e.numberOfPointers > 1) {
        // A second finger ends any one-finger swipe cleanly.
        if (d.mode !== 'move') endDrag();
        if (p.prefs.panGesture && p.zoom.scale.value > 1) {
          d.mode = 'move';
          p.zoom.x.value += e.changeX;
          p.zoom.y.value += e.changeY;
        }
        return;
      }
      if (d.mode === 'ignored' || d.mode === 'move') return;

      if (d.mode === 'undecided') {
        // The first update can report no movement at all, which would read as a vertical swipe.
        if (Math.max(Math.abs(e.translationX), Math.abs(e.translationY)) < 4) return;
        const horizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
        const left = e.x < size.current.width / 2;
        if (horizontal) {
          if (!p.prefs.seekGesture || p.getDuration() <= 0) return void (d.mode = 'ignored');
          d.mode = 'seek';
          d.base = p.getTime();
          d.lastTime = d.base;
          d.ready = true;
          p.beginScrub();
        } else {
          const mode = left ? 'brightness' : 'volume';
          if (!(left ? p.prefs.brightnessGesture : p.prefs.volumeGesture)) return void (d.mode = 'ignored');
          d.mode = mode;
          // Reading the current level is async; ignore movement until it arrives.
          const id = dragId.current;
          const current = left ? readBrightness() : readVolume().then((v) => v ?? p.getPlayerVolume());
          current.then((value) => {
            if (dragId.current !== id) return;
            d.base = value;
            d.ready = true;
          });
        }
        d.startX = e.translationX;
        d.startY = e.translationY;
      }
      if (!d.ready) return;

      const ratio = PixelRatio.get();
      if (d.mode === 'seek') {
        const duration = p.getDuration();
        const time = clamp(d.base + (e.translationX - d.startX) * ratio * p.prefs.seekSensitivity * 0.1, 0, duration);
        d.lastTime = time;
        p.scrubSeek(time);
        p.show({ kind: 'seek', time, delta: time - d.base });
        return;
      }
      const sensitivity = d.mode === 'volume' ? p.prefs.volumeSensitivity : p.prefs.brightnessSensitivity;
      const value = clamp(d.base + ((d.startY - e.translationY) * ratio * sensitivity) / 1000, 0, 1);
      if (d.mode === 'volume') {
        if (!writeVolume(value)) p.setPlayerVolume(value);
      } else {
        writeBrightness(value);
        p.onBrightness(value);
      }
      p.show({ kind: d.mode as 'volume' | 'brightness', value });
    },
    onFinalize: endDrag,
  }), [!locked]);

  const zoomEnabled = !locked && prefs.zoomGesture;
  const pinchConfig = useMemo<Parameters<typeof usePinchGesture>[0]>(() => ({
    runOnJS: true,
    enabled: zoomEnabled,
    onActivate: () => {
      pinchStart.current = propsRef.current.zoom.scale.value;
    },
    onUpdate: (e) => {
      const p = propsRef.current;
      const scale = clamp(pinchStart.current * e.scale, 0.25, 4);
      endDrag();
      p.zoom.scale.value = scale;
      if (scale <= 1) {
        p.zoom.x.value = 0;
        p.zoom.y.value = 0;
      }
      p.show({ kind: 'text', text: `${Math.round(scale * 100)}%` }, 800);
    },
  }), [zoomEnabled]);

  const singleTapConfig = useMemo<Parameters<typeof useTapGesture>[0]>(() => ({
    runOnJS: true,
    onActivate: () => propsRef.current.toggleControls(),
  }), []);

  const doubleTapEnabled = !locked && prefs.doubleTap !== 'none';
  const doubleTapConfig = useMemo<Parameters<typeof useTapGesture>[0]>(() => ({
    runOnJS: true,
    numberOfTaps: 2,
    enabled: doubleTapEnabled,
    onActivate: (e) => {
      const p = propsRef.current;
      const position = e.x / size.current.width;
      let action: 'back' | 'forward' | 'toggle' = 'toggle';
      if (p.prefs.doubleTap === 'seek') action = position < 0.5 ? 'back' : 'forward';
      if (p.prefs.doubleTap === 'both') action = position < 0.35 ? 'back' : position > 0.65 ? 'forward' : 'toggle';
      if (action === 'toggle') return p.togglePlay();

      const step = action === 'back' ? -p.prefs.seekIncrement : p.prefs.seekIncrement;
      const state = doubleSeek.current;
      const sameDirection = Date.now() - state.at < 750 && Math.sign(state.total) === Math.sign(step);
      doubleSeek.current = { total: (sameDirection ? state.total : 0) + step, at: Date.now() };
      p.skip(step);
      const { total } = doubleSeek.current;
      p.show({ kind: 'text', text: `${total > 0 ? '+' : ''}${total} s` }, 750);
    },
  }), [doubleTapEnabled]);

  const holdEnabled = !locked && prefs.holdToSpeed;
  const longPressConfig = useMemo<Parameters<typeof useLongPressGesture>[0]>(() => ({
    runOnJS: true,
    minDuration: 500,
    enabled: holdEnabled,
    onActivate: () => {
      const p = propsRef.current;
      if (!p.isPlaying()) return;
      boosting.current = true;
      p.setBoost(p.prefs.longPressSpeed);
      p.show({ kind: 'text', text: `${p.prefs.longPressSpeed}× speed` });
    },
    onFinalize: () => {
      if (!boosting.current) return;
      boosting.current = false;
      const p = propsRef.current;
      p.setBoost(null);
      p.show(null);
    },
  }), [holdEnabled]);

  const pan = usePanGesture(panConfig);
  const pinch = usePinchGesture(pinchConfig);
  const singleTap = useTapGesture(singleTapConfig);
  const doubleTap = useTapGesture(doubleTapConfig);
  const longPress = useLongPressGesture(longPressConfig);

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const single = useCompetingGestures(pan, longPress, taps);
  const gesture = useSimultaneousGestures(pinch, single);

  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill} collapsable={false} onLayout={(e) => (size.current = e.nativeEvent.layout)} />
    </GestureDetector>
  );
});
