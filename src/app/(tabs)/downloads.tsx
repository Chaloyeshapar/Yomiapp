import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Card, Cards, LayoutButton, useColumns } from '../../components/layout';
import { Button, Empty, Field, Group, IconButton, Row, SectionTitle, Sheet } from '../../components/ui';
import {
  cancelDownload, needsPassword, pauseDownload, percentOf, resumeDownload, unlockSharedDownload, useDownloadProgress,
} from '../../lib/downloads';
import type { DownloadProgress } from '../../lib/download-progress';
import { formatSize, formatTime } from '../../lib/format';
import { play } from '../../lib/play';
import { removeDownload } from '../../lib/r2-library';
import { r2Uri } from '../../lib/r2-utils';
import { chosenLocation, freeSpace, locationName, locationOf, sdCard } from '../../lib/storage';
import { downloadJobsStore, prefsStore, r2DownloadsStore } from '../../lib/store';
import type { DownloadJob, R2Download } from '../../lib/types';
import { useColors } from '../../theme';

const label = { queued: 'Waiting', active: 'Downloading', paused: 'Paused', failed: 'Failed' };
const sizeLabel = (bytes: number) => bytes === 0 ? '0 B' : formatSize(bytes);

function JobRow({ job, bytes, progress, onPassword }: { job: DownloadJob; bytes: number; progress?: DownloadProgress; onPassword: () => void }) {
  const colors = useColors();
  const percent = percentOf(job, bytes);
  const running = job.status === 'active' || job.status === 'queued';
  const remaining = Math.max(0, job.size - bytes);
  const transfer = job.status === 'active'
    ? progress?.stalled
      ? ' · No data coming in · waiting for the connection'
      : ` · ${progress?.bytesPerSecond ? `${sizeLabel(progress.bytesPerSecond)}/s` : 'Measuring speed'} · ${progress?.secondsRemaining != null ? `${formatTime(progress.secondsRemaining)} left` : 'Calculating time'}`
    : '';
  const subtitle = `${label[job.status]} · ${percent}% · ${sizeLabel(job.size)} total · ${sizeLabel(remaining)} left${transfer}${job.error ? ` · ${job.error}` : ''}`;

  const cancel = () =>
    Alert.alert('Cancel download?', `${job.name}\n\nThe part already downloaded is deleted.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel download', style: 'destructive', onPress: () => cancelDownload(job.uri) },
    ]);

  return (
    <View>
      <Row
        icon={job.status === 'failed' ? 'alert' : 'download'}
        iconColor={job.status === 'failed' ? colors.danger : undefined}
        title={job.name}
        subtitle={subtitle}
        right={
          <View style={{ flexDirection: 'row' }}>
            {running ? (
              <IconButton icon="pause" label={`Pause ${job.name}`} onPress={() => pauseDownload(job.uri)} />
            ) : (
              <IconButton icon="play" label={`Resume ${job.name}`} onPress={() => (needsPassword(job) ? onPassword() : resumeDownload(job.uri))} />
            )}
            <IconButton icon="close-circle-outline" color={colors.danger} label={`Cancel ${job.name}`} onPress={cancel} />
          </View>
        }
      />
      <View style={{ height: 3, marginHorizontal: 16, marginBottom: 8, borderRadius: 2, backgroundColor: colors.fill }}>
        <View style={{ width: `${percent}%`, height: 3, borderRadius: 2, backgroundColor: colors.primary }} />
      </View>
    </View>
  );
}

function Password({ job, onClose }: { job: DownloadJob; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || !password.trim()) return;
    setBusy(true);
    try {
      await unlockSharedDownload(password, job.uri);
      onClose();
    } catch (error) {
      Alert.alert('Could not resume', error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Shared storage password" onClose={onClose}>
      <Field label="Password" secureTextEntry keyboardType="number-pad" value={password} onChangeText={setPassword} onSubmitEditing={submit} editable={!busy} autoFocus />
      <View style={{ padding: 16 }}>
        <Button label={busy ? 'Checking…' : 'Resume download'} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

function ActiveDownloads({ jobs, onPassword }: { jobs: DownloadJob[]; onPassword: (job: DownloadJob) => void }) {
  const progress = useDownloadProgress();
  if (!jobs.length) return null;
  return (
    <Group title="In progress">
      {jobs.map((job) => {
        const metrics = progress[job.uri];
        return <JobRow key={job.uri} job={job} bytes={metrics?.bytes ?? 0} progress={metrics} onPassword={() => onPassword(job)} />;
      })}
    </Group>
  );
}

export default function DownloadsScreen() {
  const jobs = downloadJobsStore.use();
  const downloads = r2DownloadsStore.use();
  // Re-read the storage line when the choice changes.
  const downloadsButton = prefsStore.useSelector((p) => p.downloadsButton);
  const storageLocation = prefsStore.useSelector((p) => p.storageLocation);
  const columns = useColumns('downloads');
  const [locked, setLocked] = useState<DownloadJob | null>(null);
  const colors = useColors();

  const location = chosenLocation();
  const missing = location === 'sd' && !sdCard();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const free = useMemo(() => (missing ? 0 : freeSpace(location)), [location, missing, downloads.length, storageLocation]);

  const forget = (download: R2Download) =>
    Alert.alert('Delete download?', download.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: () =>
          void removeDownload(download)
            .then((galleryRemoved) => {
              if (!galleryRemoved) Alert.alert('Offline copy deleted', 'The Gallery copy could not be removed and may still be there.');
            })
            .catch((error) => Alert.alert('Could not delete download', String(error?.message ?? error))),
      },
    ]);

  // r2:// addresses share resume positions with streaming the same video.
  const open = (index: number) => {
    if (locationOf(downloads[index].uri) === 'sd' && !sdCard()) {
      Alert.alert('SD card not found', 'This video is on the SD card. Insert it to play offline.');
      return;
    }
    play(downloads.map((d) => ({ uri: r2Uri(d.storageId, d.key), title: d.name })), index);
  };

  const detail = (d: R2Download) => `${formatSize(d.size)} · ${locationName(locationOf(d.uri))} · ${d.storageName}`;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 120, flexGrow: 1 }}>
      <Tabs.Screen
        options={{
          headerRight: () => <View style={{ paddingRight: 4 }}><LayoutButton area="downloads" /></View>,
          // Opened from the Videos header, it needs a way back.
          headerLeft: downloadsButton === 'home'
            ? () => <IconButton icon="arrow-back" label="Back to Videos" color={colors.text} onPress={() => router.navigate('/')} />
            : undefined,
        }}
      />
      <Group>
        <Row chevron icon="save" iconColor="#8E8E93" title={`Saving to ${locationName(location)}`}
          subtitle={missing ? 'SD card not found' : `${formatSize(free)} free`}
          onPress={() => router.push({ pathname: '/settings/[section]', params: { section: 'network' } })} />
      </Group>
      <ActiveDownloads jobs={jobs} onPassword={setLocked} />
      {downloads.length > 0 && (columns > 1 ? (
        <>
          <SectionTitle>Downloaded</SectionTitle>
          <Cards>
            {downloads.map((download, index) => (
              <Card key={download.id} columns={columns} uri={download.uri} title={download.name} subtitle={detail(download)}
                onPress={() => open(index)}
                actions={<IconButton icon="trash-outline" label={`Delete ${download.name}`} onPress={() => forget(download)} />} />
            ))}
          </Cards>
        </>
      ) : (
        <Group title="Downloaded">
          {downloads.map((download, index) => (
            <Row key={download.id} icon="film" title={download.name} subtitle={detail(download)}
              onPress={() => open(index)}
              right={<IconButton icon="trash-outline" label={`Delete ${download.name}`} onPress={() => forget(download)} />} />
          ))}
        </Group>
      ))}
      {!jobs.length && !downloads.length && (
        <Empty icon="download-outline" title="No downloads yet" detail="Download videos from R2 storage in the Network tab." />
      )}
      {locked && <Password job={locked} onClose={() => setLocked(null)} />}
    </ScrollView>
  );
}
