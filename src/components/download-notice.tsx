import { router, useSegments } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDownloadProgress, percentOf } from '../lib/downloads';
import { formatSize, formatTime } from '../lib/format';
import { downloadJobsStore } from '../lib/store';
import { useColors } from '../theme';
import { TAB_BAR_HEIGHT } from './tab-bar';
import { Icon } from './ui';

import type { DownloadJob } from '../lib/types';

const sizeLabel = (bytes: number) => bytes === 0 ? '0 B' : formatSize(bytes);

function ActiveDownloadNotice({ job, queued, tabRoute }: { job: DownloadJob; queued: number; tabRoute: boolean }) {
  const progress = useDownloadProgress();
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const metrics = progress[job.uri];
  const bytes = Math.min(job.size, Math.max(0, metrics?.bytes ?? 0));
  const remaining = Math.max(0, job.size - bytes);
  const percent = percentOf(job, bytes);
  const active = job.status === 'active';
  const speed = metrics?.bytesPerSecond ?? 0;
  const eta = metrics?.secondsRemaining;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active
        ? 'Downloading ' + job.name + '. ' + sizeLabel(job.size) + ' total, ' + sizeLabel(remaining) + ' remaining, ' + (speed > 0 ? sizeLabel(speed) + ' per second' : 'measuring speed') + ', ' + (eta != null ? formatTime(eta) + ' remaining' : 'estimating time') + '. Open downloads.'
        : job.name + ' is waiting in the download queue. Open downloads.'}
      onPress={() => router.navigate('/downloads')}
      style={({ pressed }) => [
        styles.anchor,
        { bottom: insets.bottom + (tabRoute ? TAB_BAR_HEIGHT + 20 : 16), opacity: pressed ? 0.9 : 1 },
      ]}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.heading}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{job.name}</Text>
            <Text numberOfLines={1} style={[styles.meta, { color: colors.muted }]}>
              {active
                ? sizeLabel(job.size) + ' total · ' + sizeLabel(remaining) + ' remaining'
                : sizeLabel(job.size) + ' total · Waiting in queue'}
            </Text>
          </View>
          <Icon name={active ? 'arrow-down-circle' : 'time-outline'} color={colors.primary} size={22} />
        </View>
        <View style={[styles.track, { backgroundColor: colors.fill }]}>
          <View style={[styles.fill, { width: `${percent}%`, backgroundColor: colors.primary }]} />
        </View>
        <View style={styles.footer}>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {active ? (speed > 0 ? sizeLabel(speed) + '/s' : 'Measuring speed…') : queued + ' download' + (queued === 1 ? '' : 's') + ' queued'}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {active ? (eta != null ? formatTime(eta) + ' remaining' : 'Calculating time…') : 'Tap to view queue'}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** A compact, app-wide download status notice. Tap it to open the full queue. */
export function DownloadNotice() {
  const job = downloadJobsStore.useSelector((jobs) => jobs.find((item) => item.status === 'active') ?? jobs.find((item) => item.status === 'queued'));
  const queued = downloadJobsStore.useSelector((jobs) => jobs.filter((item) => item.status === 'active' || item.status === 'queued').length);
  const segments = useSegments();

  if (!job || segments.includes('player') || segments.includes('downloads')) return null;

  return <ActiveDownloadNotice job={job} queued={queued} tabRoute={segments.includes('(tabs)')} />;
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 16, right: 16, zIndex: 50, elevation: 8 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 11 },
  track: { height: 4, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
