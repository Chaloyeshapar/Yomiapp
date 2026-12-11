import { router, useSegments } from 'expo-router';
import { AnimatedPressable, Card, Progress, Text } from 'panelui-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { percentOf, useDownloadProgress } from '../lib/downloads';
import { formatSize, formatTime } from '../lib/format';
import { downloadJobsStore } from '../lib/store';
import type { DownloadJob } from '../lib/types';
import { useColors } from '../theme';
import { TAB_BAR_HEIGHT } from './tab-bar';
import { Icon } from './ui';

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
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={active
        ? 'Downloading ' + job.name + '. ' + sizeLabel(job.size) + ' total, ' + sizeLabel(remaining) + ' remaining, ' + (speed > 0 ? sizeLabel(speed) + ' per second' : 'measuring speed') + ', ' + (eta != null ? formatTime(eta) + ' remaining' : 'estimating time') + '. Open downloads.'
        : job.name + ' is waiting in the download queue. Open downloads.'}
      onPress={() => router.navigate('/downloads')}
      style={[
        styles.anchor,
        { bottom: insets.bottom + (tabRoute ? TAB_BAR_HEIGHT + 20 : 16) },
      ]}>
      <Card className="gap-2 bg-popover px-3.5 py-2.5">
        <View className="flex-row items-center gap-2.5">
          <View className="flex-1 gap-0.5">
            <Text numberOfLines={1} size="sm" weight="bold">{job.name}</Text>
            <Text numberOfLines={1} size="xs" muted>
              {active
                ? sizeLabel(job.size) + ' total · ' + sizeLabel(remaining) + ' remaining'
                : sizeLabel(job.size) + ' total · Waiting in queue'}
            </Text>
          </View>
          <Icon name={active ? 'arrow-down-circle' : 'time-outline'} color={colors.primary} size={22} />
        </View>
        <Progress size="sm" value={percent} />
        <View className="flex-row items-center justify-between gap-2">
          <Text size="xs" muted>
            {active ? (speed > 0 ? sizeLabel(speed) + '/s' : 'Measuring speed…') : queued + ' download' + (queued === 1 ? '' : 's') + ' queued'}
          </Text>
          <Text size="xs" muted>
            {active ? (eta != null ? formatTime(eta) + ' remaining' : 'Calculating time…') : 'Tap to view queue'}
          </Text>
        </View>
      </Card>
    </AnimatedPressable>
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
});
