import { memo, useSyncExternalStore } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { Prefs } from '../lib/store';
import { activeText, type Cue } from '../lib/subtitles';
import type { TimeChannel } from './Controls';

type Props = {
  active: boolean;
  cues: Cue[];
  delay: number;
  timeChannel: TimeChannel;
  prefs: Prefs;
  raised: boolean;
};

function ActiveSubtitleOverlay({ cues, delay, timeChannel, prefs, raised }: Omit<Props, 'active'>) {
  const { height } = useWindowDimensions();
  const time = useSyncExternalStore(timeChannel.subscribe, timeChannel.get);
  const text = activeText(cues, time - delay);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[styles.root, { bottom: (raised ? 120 : 28) + prefs.subtitleOffset * height }]}>
      <Text
        style={[
          styles.text,
          { fontSize: prefs.subtitleSize, lineHeight: prefs.subtitleSize * 1.35, fontWeight: prefs.subtitleBold ? '700' : '400' },
          prefs.subtitleBackground && styles.background,
        ]}>
        {text}
      </Text>
    </View>
  );
}

export const SubtitleOverlay = memo(function SubtitleOverlay({ active, cues, delay, timeChannel, prefs, raised }: Props) {
  if (!active || !cues.length) return null;
  return <ActiveSubtitleOverlay cues={cues} delay={delay} timeChannel={timeChannel} prefs={prefs} raised={raised} />;
});

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  text: { color: '#fff', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 4, textShadowOffset: { width: 1, height: 1 } },
  background: { backgroundColor: '#000b', paddingHorizontal: 6 },
});
