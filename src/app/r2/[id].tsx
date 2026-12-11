import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Spinner } from 'panelui-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, View } from 'react-native';

import { Card, LayoutButton, useColumns } from '../../components/layout';
import { R2Thumbnail } from '../../components/r2-thumbnail';
import { Button, Empty, IconButton, Prompt, Row } from '../../components/ui';
import { showAlert } from '../../lib/dialog';
import { lockSharedDrive, sharedDriveStorage } from '../../lib/shared-drive';
import { formatSize } from '../../lib/format';
import { play } from '../../lib/play';
import { listR2Bucket } from '../../lib/r2';
import {
  cancelDownload, downloadVideo, pauseDownload, useDownloadPercents,
} from '../../lib/downloads';
import { deleteVideo, findDownload, r2Credentials, renameVideo } from '../../lib/r2-library';
import { retryR2Thumbnails } from '../../lib/r2-thumbnails';
import { baseName, BUILTIN_R2_ID, r2Uri, type R2ListedObject } from '../../lib/r2-utils';
import { downloadJobsStore, prefsStore, r2DownloadsStore, r2Store, setPrefs } from '../../lib/store';
import type { DownloadJob, R2Connection } from '../../lib/types';
import { useColors } from '../../theme';
import { useNoticeSpace } from '../../lib/notice-space';

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const STATUS_LABEL = { queued: 'Waiting', active: 'Downloading', paused: 'Paused', failed: 'Failed' } as const;

const R2RowView = memo(function R2RowView({
  item, index, storage, job, percent, saved, busyLabel, columns, readOnly, onPlay, onRename, onDelete,
}: {
  item: R2ListedObject; index: number; storage: R2Connection; job?: DownloadJob; percent?: number; saved: boolean;
  busyLabel?: string; columns: number; readOnly: boolean;
  onPlay: (index: number) => void; onRename: (item: R2ListedObject) => void; onDelete: (item: R2ListedObject) => void;
}) {
  const colors = useColors();
  const uri = r2Uri(storage.id, item.key);
  const status =
    busyLabel ? busyLabel
    : job ? `${STATUS_LABEL[job.status]} ${percent ?? 0}%`
    : `${formatSize(item.size)}${saved ? ' · Downloaded' : ''}`;
  const locked = !!busyLabel || !!job;
  const grid = columns > 1;
  const size = grid ? 18 : 22;
  const actions = (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {job ? (
        <>
          {job.status === 'active' || job.status === 'queued' ? (
            <IconButton size={size} icon="pause" label={`Pause download of ${item.key}`} onPress={() => pauseDownload(uri)} />
          ) : (
            // Signs a fresh link while this storage is open, then resumes.
            <IconButton size={size} icon="play" label={`Resume download of ${item.key}`} onPress={() => void downloadVideo(storage, item)} />
          )}
          <IconButton size={size} icon="close-circle-outline" label={`Delete download of ${item.key}`} onPress={() => cancelDownload(uri)} />
        </>
      ) : (
        <IconButton size={size} icon="download-outline" label={`Download ${item.key}`} disabled={!!busyLabel || saved} onPress={() => void downloadVideo(storage, item)} />
      )}
      {!readOnly && (
        <>
          <IconButton size={size} icon="pencil-outline" label={`Rename ${item.key}`} disabled={locked} onPress={() => onRename(item)} />
          <IconButton size={size} icon="trash-outline" label={`Delete ${item.key}`} color={colors.danger} disabled={locked} onPress={() => onDelete(item)} />
        </>
      )}
    </View>
  );
  const subtitle = item.key.includes('/') ? `${status} · ${item.key.slice(0, item.key.lastIndexOf('/'))}` : status;
  return grid ? (
    <Card columns={columns} title={baseName(item.key)} subtitle={subtitle} actions={actions} onPress={() => onPlay(index)}
      thumb={<R2Thumbnail grid storageId={storage.id} object={item} saved={saved} />} />
  ) : (
    <Row left={<R2Thumbnail storageId={storage.id} object={item} saved={saved} />} title={baseName(item.key)} subtitle={subtitle}
      onPress={() => onPlay(index)} right={actions} />
  );
});

/** Subscribes to live download percents only for rows that currently have a job. */
function R2JobRow(props: Omit<Parameters<typeof R2RowView>[0], 'percent'> & { job: DownloadJob }) {
  const percents = useDownloadPercents();
  const uri = r2Uri(props.storage.id, props.item.key);
  return <R2RowView {...props} percent={percents[uri] ?? 0} />;
}

export default function R2StorageScreen() {
  const noticeSpace = useNoticeSpace();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const added = r2Store.use().find((item) => item.id === id);
  const storage = id === BUILTIN_R2_ID ? sharedDriveStorage() : added;
  const downloads = r2DownloadsStore.use();
  const jobs = downloadJobsStore.use();
  const jobByUri = useMemo(() => new Map(jobs.map((d) => [d.uri, d])), [jobs]);
  const savedSizes = useMemo(() => {
    const map = new Map<string, number>();
    if (!storage) return map;
    for (const d of downloads) {
      if (d.storageId === storage.id && findDownload(storage.id, d.key, d.size)) {
        map.set(d.key, d.size);
      }
    }
    return map;
  }, [downloads, storage]);
  const columns = useColumns('r2');
  const r2Thumbnails = prefsStore.useSelector((p) => p.r2Thumbnails);
  const [objects, setObjects] = useState<R2ListedObject[]>([]);
  const [usage, setUsage] = useState<{ usedBytes: number; fileCount: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<{ key: string; label: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<R2ListedObject | null>(null);

  const load = useCallback(async () => {
    if (!storage) return;
    setLoading(true);
    setError('');
    try {
      const bucket = await listR2Bucket(await r2Credentials(storage.id));
      setObjects(bucket.videos);
      setUsage({ usedBytes: bucket.usedBytes, fileCount: bucket.fileCount });
    } catch (cause) {
      setError(message(cause));
    } finally {
      setLoading(false);
    }
  }, [storage]);

  useEffect(() => { void load(); }, [load]);

  // Leaving the shared storage locks it. The player opens on top, so playback is unaffected.
  useEffect(() => {
    if (id !== BUILTIN_R2_ID) return;
    return lockSharedDrive;
  }, [id]);

  /** Runs a rename or delete, one at a time, then refreshes the list. */
  const change = useCallback(async (object: R2ListedObject, label: string, failure: string, action: () => Promise<void>) => {
    setBusy({ key: object.key, label });
    try {
      await action();
    } catch (cause) {
      showAlert(failure, message(cause));
    } finally {
      setBusy(null);
      await load();
    }
  }, [load]);

  const confirmDelete = useCallback((object: R2ListedObject) => {
    if (!storage) return;
    showAlert(
      'Delete from R2?',
      `${object.key}${findDownload(storage.id, object.key) ? '\n\nThe downloaded copy on this phone is kept.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void change(object, 'Deleting…', 'Could not delete', () => deleteVideo(storage.id, object.key)) },
      ],
    );
  }, [storage, change]);

  // The shared storage is for watching and downloading, not changing.
  const readOnly = storage?.id === BUILTIN_R2_ID;

  const playFrom = useCallback((index: number) => {
    if (!storage) return;
    play(objects.map((o) => ({ uri: r2Uri(storage.id, o.key), title: baseName(o.key), size: o.size })), index);
  }, [objects, storage]);

  if (!storage) {
    return <Empty icon="cloud-offline-outline" title={id === BUILTIN_R2_ID ? 'Storage is locked' : 'Storage not found'} detail={id === BUILTIN_R2_ID ? 'Open it from Network and enter the password.' : 'This R2 connection may have been removed.'}>
      <Button label="Back to Network" onPress={() => router.back()} />
    </Empty>;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: storage.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <IconButton icon={r2Thumbnails ? 'image' : 'image-outline'} label={r2Thumbnails ? 'Turn thumbnails off' : 'Turn thumbnails on'}
                onPress={() => {
                  if (!r2Thumbnails) retryR2Thumbnails();
                  setPrefs({ r2Thumbnails: !r2Thumbnails });
                }} />
              <LayoutButton area="r2" />
            </View>
          ),
        }}
      />
      {loading && !objects.length ? (
        <View className="flex-1 items-center justify-center">
          <Spinner size="lg" label="Loading R2 bucket" />
        </View>
      ) : error && !objects.length ? (
        <Empty icon="cloud-offline-outline" title="Could not open R2 bucket" detail={error}>
          <Button label="Try again" onPress={() => void load()} />
        </Empty>
      ) : (
        <FlatList
          key={columns}
          numColumns={columns}
          data={objects}
          showsVerticalScrollIndicator={false}
          // Fewer off-screen rows means fewer thumbnails fetched ahead.
          windowSize={3}
          initialNumToRender={8}
          maxToRenderPerBatch={4}
          removeClippedSubviews={Platform.OS === 'android'}
          keyExtractor={(item) => item.key}
          contentContainerStyle={objects.length ? { paddingBottom: 32 + noticeSpace, paddingHorizontal: columns > 1 ? 6 : 0 } : { flex: 1 }}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { retryR2Thumbnails(); void load(); }} tintColor={colors.primary} />}
          ListHeaderComponent={
            <>
              {usage && (
                <Row icon="server-outline" title={`${usage.usedBytes ? formatSize(usage.usedBytes) : '0 B'} used`}
                  subtitle={`${usage.fileCount} file${usage.fileCount === 1 ? '' : 's'} in this bucket · ${objects.length} video${objects.length === 1 ? '' : 's'}`} />
              )}
              {!!error && <Row icon="alert-circle" iconColor={colors.danger} title="Could not refresh" subtitle={error} onPress={() => void load()} />}
            </>
          }
          ListEmptyComponent={<Empty icon="film-outline" title="No video files" detail="This bucket does not contain supported video files." />}
          renderItem={({ item, index }) => {
            const uri = r2Uri(storage.id, item.key);
            const job = jobByUri.get(uri);
            const saved = savedSizes.get(item.key) === item.size;
            const busyLabel = busy?.key === item.key ? busy.label : undefined;
            if (job) {
              return (
                <R2JobRow
                  item={item}
                  index={index}
                  storage={storage}
                  job={job}
                  saved={saved}
                  busyLabel={busyLabel}
                  columns={columns}
                  readOnly={readOnly}
                  onPlay={playFrom}
                  onRename={setRenameTarget}
                  onDelete={confirmDelete}
                />
              );
            }
            return (
              <R2RowView
                item={item}
                index={index}
                storage={storage}
                saved={saved}
                busyLabel={busyLabel}
                columns={columns}
                readOnly={readOnly}
                onPlay={playFrom}
                onRename={setRenameTarget}
                onDelete={confirmDelete}
              />
            );
          }}
        />
      )}
      {renameTarget && (
        <Prompt
          title="Rename R2 file"
          label="New file name"
          initial={baseName(renameTarget.key)}
          confirm="Rename"
          onClose={() => setRenameTarget(null)}
          onSubmit={(value) => void change(renameTarget, 'Renaming…', 'Could not rename', () => renameVideo(storage.id, renameTarget, value))}
        />
      )}
    </>
  );
}
