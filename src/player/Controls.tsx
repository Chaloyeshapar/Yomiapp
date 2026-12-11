import Slider from '@react-native-community/slider';
import { memo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '../components/glass';
import { Icon, IconButton } from '../components/ui';
import { formatTime } from '../lib/format';
import { playerButtons, type PlayerButtonId } from '../lib/player-buttons';
import type { ContentScale, LoopMode } from '../lib/types';
import { radius, usePlayerTone } from '../theme';

export type Panel = 'audio' | 'subtitles' | 'speed' | 'scale' | 'playlist';
export type TimeChannel = { get: () => number; subscribe: (listener: () => void) => () => void };

type Props = {
  title: string;
  playing: boolean;
  timeChannel: TimeChannel;
  duration: number;
  loop: LoopMode;
  shuffle: boolean;
  scale: ContentScale;
  background: boolean;
  showRemaining: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
  /** Multiplier for button size; the layout wraps to fit. */
  size: number;
  opacity: number;
  /** How solid the background behind the icons is. */
  backdrop: number;
  hidden: string[];
  onBack: () => void;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onScrubStart: () => void;
  onScrub: (time: number) => void;
  onScrubEnd: (time: number) => void;
  onToggleRemaining: () => void;
  onPanel: (panel: Panel) => void;
  onLock: () => void;
  onRotate: () => void;
  onLoop: () => void;
  onShuffle: () => void;
  onPip: () => void;
  onBackground: () => void;
};

const TOP: PlayerButtonId[] = ['playlist', 'speed', 'audio', 'subtitles'];
const BOTTOM: PlayerButtonId[] = ['lock', 'scale', 'pip', 'background', 'repeat', 'shuffle', 'rotate'];

const Timeline = memo(function Timeline({
  timeChannel, duration, showRemaining, onScrubStart, onScrub, onScrubEnd, onToggleRemaining, backdrop,
}: Pick<Props, 'backdrop' | 'timeChannel' | 'duration' | 'showRemaining' | 'onScrubStart' | 'onScrub' | 'onScrubEnd' | 'onToggleRemaining'>) {
  const liveTime = useSyncExternalStore(timeChannel.subscribe, timeChannel.get);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const anchor = useRef(0);
  const active = useRef(false);

  const shownTime = scrubTime ?? liveTime;
  const tone = usePlayerTone(backdrop);
  const time = [styles.time, { color: tone.fg }];

  return (
    <View style={styles.timeline}>
      <Text style={time}>{formatTime(shownTime)}</Text>
      <Slider
        accessibilityLabel="Seek bar"
        style={{ flex: 1, height: 36 }}
        minimumValue={0}
        maximumValue={Math.max(duration, 1)}
        // eslint-disable-next-line react-hooks/refs
        value={scrubTime !== null ? anchor.current : liveTime}
        minimumTrackTintColor={tone.fg}
        maximumTrackTintColor={tone.track}
        thumbTintColor={tone.fg}
        onSlidingStart={() => {
          const start = timeChannel.get();
          anchor.current = start;
          active.current = true;
          setScrubTime(start);
          onScrubStart();
        }}
        onValueChange={(t) => {
          if (!active.current) return;
          setScrubTime(t);
          onScrub(t);
        }}
        onSlidingComplete={(t) => {
          active.current = false;
          setScrubTime(null);
          onScrubEnd(t);
        }}
      />
      <Pressable accessibilityLabel="Toggle remaining time" onPress={onToggleRemaining} hitSlop={12}>
        <Text style={time}>{showRemaining ? `-${formatTime(duration - shownTime)}` : formatTime(duration)}</Text>
      </Pressable>
    </View>
  );
});

export const Controls = memo(function Controls(p: Props) {
  const insets = useSafeAreaInsets();
  const tone = usePlayerTone(p.backdrop);
  const icon = 21 * p.size;
  const shown = (id: PlayerButtonId) => !p.hidden.includes(id);

  const actions: Partial<Record<PlayerButtonId, { run: () => void; dim?: boolean }>> = {
    playlist: { run: () => p.onPanel('playlist') },
    speed: { run: () => p.onPanel('speed') },
    audio: { run: () => p.onPanel('audio') },
    subtitles: { run: () => p.onPanel('subtitles') },
    lock: { run: p.onLock },
    scale: { run: () => p.onPanel('scale') },
    pip: { run: p.onPip },
    background: { run: p.onBackground, dim: !p.background },
    repeat: { run: p.onLoop, dim: p.loop === 'off' },
    shuffle: { run: p.onShuffle, dim: !p.shuffle },
    rotate: { run: p.onRotate },
  };

  const render = (ids: PlayerButtonId[]) =>
    ids.filter(shown).map((id) => {
      const { label } = playerButtons.find((b) => b.id === id)!;
      const action = actions[id]!;
      return (
        <View key={id}>
          <IconButton icon={playerButtons.find((b) => b.id === id)!.icon} label={id === 'repeat' ? `Repeat: ${p.loop}` : label}
            size={icon} color={action.dim ? tone.dim : tone.fg} onPress={action.run} />
          {id === 'repeat' && p.loop === 'one' && <Text pointerEvents="none" style={[styles.one, { color: tone.fg }]}>1</Text>}
        </View>
      );
    });

  const skip = (direction: 'previous' | 'next') =>
    shown(direction) && (
      <Glass onMedia backdrop={p.backdrop} style={styles.round}>
        <IconButton
          icon={direction === 'next' ? 'play-skip-forward' : 'play-skip-back'}
          label={direction === 'next' ? 'Next' : 'Previous'}
          size={26 * p.size}
          color={tone.fg}
          disabled={direction === 'next' ? !p.hasNext : !p.hasPrevious}
          onPress={direction === 'next' ? p.onNext : p.onPrevious}
        />
      </Glass>
    );

  const top = render(TOP);
  const bottom = render(BOTTOM);

  return (
    <View style={[StyleSheet.absoluteFill, { opacity: p.opacity }]} pointerEvents="box-none">
      <View
        pointerEvents="box-none"
        style={[styles.top, { top: insets.top + 8, left: insets.left + 12, right: insets.right + 12 }]}>
        <Glass onMedia backdrop={p.backdrop} style={[styles.pill, styles.titlePill]}>
          <IconButton icon="chevron-back" label="Back" size={icon} color={tone.fg} onPress={p.onBack} />
          <Text numberOfLines={1} style={[styles.title, { color: tone.fg }]}>{p.title}</Text>
        </Glass>
        {top.length > 0 && <Glass onMedia backdrop={p.backdrop} style={styles.pill}>{top}</Glass>}
      </View>

      <View style={[styles.middle, { gap: 24 * p.size }]} pointerEvents="box-none">
        {skip('previous')}
        <Glass onMedia backdrop={p.backdrop} style={styles.round}>
          <IconButton icon={p.playing ? 'pause' : 'play'} label={p.playing ? 'Pause' : 'Play'} size={34 * p.size} color={tone.fg} onPress={p.onPlayPause} />
        </Glass>
        {skip('next')}
      </View>

      <View
        pointerEvents="box-none"
        style={[styles.bottom, { bottom: insets.bottom + 8, left: insets.left + 12, right: insets.right + 12 }]}>
        <Glass onMedia backdrop={p.backdrop} style={styles.panel}>
          <Timeline
            timeChannel={p.timeChannel}
            duration={p.duration}
            showRemaining={p.showRemaining}
            onScrubStart={p.onScrubStart}
            onScrub={p.onScrub}
            onScrubEnd={p.onScrubEnd}
            onToggleRemaining={p.onToggleRemaining}
            backdrop={p.backdrop}
          />
          {bottom.length > 0 && <View style={styles.actions}>{bottom}</View>}
        </Glass>
      </View>
    </View>
  );
});

/** Shown while the controls are locked. */
export function UnlockButton({ onPress, size, backdrop }: { onPress: () => void; size: number; backdrop: number }) {
  const tone = usePlayerTone(backdrop);
  return (
    <Glass onMedia backdrop={backdrop} style={styles.round}>
      <IconButton icon="lock-closed" label="Unlock controls" size={24 * size} color={tone.fg} onPress={onPress} />
    </Glass>
  );
}

/** A non-interactive sample for the settings screen. */
export function ButtonPreview({ size, opacity, backdrop, hidden }: { size: number; opacity: number; backdrop: number; hidden: string[] }) {
  const visible = playerButtons.filter((b) => !hidden.includes(b.id));
  const tone = usePlayerTone(backdrop);
  return (
    <View style={styles.preview} pointerEvents="none">
      <View style={{ opacity }}>
        <Glass onMedia backdrop={backdrop} style={[styles.panel, { padding: 12 }]}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 * size }}>
            {visible.map((b) => <Icon key={b.id} name={b.icon} size={21 * size} color={tone.fg} />)}
          </View>
        </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'flex-end', gap: 8 },
  pill: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', borderRadius: radius.lg, paddingHorizontal: 4, maxWidth: '100%' },
  titlePill: { flexWrap: 'nowrap', flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  title: { flex: 1, fontSize: 15, fontWeight: '600', marginRight: 10 },
  middle: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: radius.full, padding: 4 },
  bottom: { position: 'absolute', alignItems: 'center' },
  panel: { width: '100%', borderRadius: radius.lg, paddingVertical: 4, paddingHorizontal: 6 },
  timeline: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  time: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly' },
  one: { position: 'absolute', right: 6, bottom: 4, fontSize: 11, fontWeight: '800' },
  preview: { minHeight: 90, backgroundColor: '#6E7681', borderRadius: radius.md, padding: 14, justifyContent: 'center' },
});
