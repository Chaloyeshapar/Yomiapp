import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, BackHandler, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text,
  View,
} from 'react-native';

import { formatSize, formatTime, stripExtension } from '../lib/format';
import type { LayoutArea } from '../lib/layout';
import { deleteVideos, fileSize, refreshLibrary } from '../lib/library';
import { play } from '../lib/play';
import { playbackStore, prefsStore } from '../lib/store';
import type { Folder, PlaybackState, Video } from '../lib/types';
import { useColors } from '../theme';
import { FolderMenu } from './folder-menu';
import { Glass } from './glass';
import { useColumns } from './layout';
import { PlaylistPicker } from './playlist-picker';
import { Empty, Icon, IconButton, Row, Sheet } from './ui';

function isNew(video: Video, state: PlaybackState | undefined, days: number) {
  return !state?.lastPlayed && Date.now() - video.modified < days * 86_400_000;
}

const VideoItem = memo(function VideoItem({
  video, index, showThumbnail, showDuration, showExtension, showPath, showResolution, showSize, showProgress, newDays,
  last, grid, selected, selecting, onPress, onLongPress,
}: {
  video: Video; index: number; showThumbnail: boolean; showDuration: boolean; showExtension: boolean;
  showPath: boolean; showResolution: boolean; showSize: boolean; showProgress: boolean; newDays: number;
  last: boolean; grid: boolean; selected: boolean; selecting: boolean;
  onPress: (video: Video, index: number) => void; onLongPress: (video: Video) => void;
}) {
  const colors = useColors();
  // Each row follows only its own saved position, so playing a video does not redraw the list.
  const state: PlaybackState | undefined = playbackStore.useSelector((all) => all[video.uri]);
  const progress = state && state.duration > 0 ? Math.min(1, state.position / state.duration) : 0;
  const details = [
    showResolution && video.height ? `${Math.min(video.width, video.height)}p` : null,
    showSize ? formatSize(fileSize(video.uri)) : null,
    showPath ? video.folder : null,
  ].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={() => onPress(video, index)}
      onLongPress={() => onLongPress(video)}
      accessibilityState={{ selected }}
      android_ripple={{ color: '#8883' }}
      style={[grid ? styles.card : styles.item, selected && { backgroundColor: colors.fill }]}>
      {showThumbnail && (
        <View style={[styles.thumb, grid ? styles.thumbGrid : styles.thumbList, { backgroundColor: colors.fill }]}>
          <Icon name="film-outline" color={colors.muted} />
          {/* Glide on Android renders a frame straight from the video file. */}
          {Platform.OS === 'android' && (
            <Image
              source={video.uri}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              recyclingKey={video.id}
              decodeFormat="rgb"
              cachePolicy="memory-disk"
            />
          )}
          {showDuration && <Text style={styles.badge}>{formatTime(video.duration)}</Text>}
          {showProgress && progress > 0 && <View style={[styles.progress, { width: `${progress * 100}%` }]} />}
          {selected && <View style={styles.check}><Icon name="checkmark-circle" color="#fff" size={32} /></View>}
        </View>
      )}
      <View style={grid ? { paddingTop: 6 } : { flex: 1 }}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: last ? '800' : '500', textDecorationLine: last ? 'underline' : 'none' }}>
          {showExtension ? video.title : stripExtension(video.title)}
        </Text>
        {!!details && <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>{details}</Text>}
        {!showThumbnail && showDuration && <Text style={{ color: colors.muted, fontSize: 12 }}>{formatTime(video.duration)}</Text>}
        {isNew(video, state, newDays) && <Text style={[styles.new, { color: colors.onPrimary, backgroundColor: colors.primary }]}>NEW</Text>}
      </View>
      {selecting && !showThumbnail && <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} />}
    </Pressable>
  );
});

const FolderItem = memo(function FolderItem({
  folder, columns, folderColor, showDuration, showPath, onOpen, onMenu,
}: {
  folder: Folder; columns: number; folderColor?: string; showDuration: boolean; showPath: boolean;
  onOpen?: (folder: Folder) => void; onMenu: (folder: Folder) => void;
}) {
  const colors = useColors();
  const color = folderColor ?? colors.primary;
  if (columns > 1) {
    return (
      <Pressable
        style={[styles.card, { width: `${100 / columns}%`, alignItems: 'center' }]}
        onPress={() => onOpen?.(folder)}
        onLongPress={() => onMenu(folder)}>
        <Icon name="folder" size={96} color={color} />
        <Text numberOfLines={2} style={{ color: colors.text, textAlign: 'center' }}>{folder.name}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{folder.videos.length} videos</Text>
      </Pressable>
    );
  }
  const detail = [
    `${folder.videos.length} video${folder.videos.length === 1 ? '' : 's'}`,
    showDuration ? formatTime(folder.duration) : null,
    showPath ? folder.path : null,
  ].filter(Boolean).join(' · ');
  return (
    <Row
      left={<Icon name="folder" size={56} color={color} />}
      title={folder.name}
      subtitle={detail}
      chevron
      onPress={() => onOpen?.(folder)}
      onLongPress={() => onMenu(folder)}
    />
  );
});

type Entry = { type: 'folder'; folder: Folder } | { type: 'video'; video: Video };
const keyExtractor = (e: Entry) => (e.type === 'folder' ? `d:${e.folder.path}` : e.video.id);

/** Folders and videos in one list, with long-press multi-selection. */
export const MediaList = memo(function MediaList({ area, folders = [], videos, onOpenFolder, empty = 'No videos found', bottomSpace = 96 }: {
  area: LayoutArea; folders?: Folder[]; videos: Video[]; onOpenFolder?: (folder: Folder) => void; empty?: string; bottomSpace?: number;
}) {
  const colors = useColors();
  const prefs = prefsStore.use();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [info, setInfo] = useState<Video | null>(null);
  const [menu, setMenu] = useState<Folder | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const columns = useColumns(area);
  const picked = useMemo(() => (selected.size ? videos.filter((v) => selected.has(v.id)) : []), [videos, selected]);
  const selecting = picked.length > 0;

  const lastPlayed = playbackStore.useSelector((all) => {
    if (!prefs.markLastPlayed) return '';
    let uri = '';
    let at = 0;
    for (const key in all) if (all[key].lastPlayed > at) { at = all[key].lastPlayed; uri = key; }
    return uri;
  });

  const data = useMemo<Entry[]>(() => [
    ...folders.map((folder) => ({ type: 'folder' as const, folder })),
    ...videos.map((video) => ({ type: 'video' as const, video })),
  ], [folders, videos]);

  const clear = useCallback(() => setSelected(new Set()), []);
  const toggle = useCallback((id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    }), []);

  // Stable handlers keep the memoised rows from redrawing on every selection.
  const live = useRef({ videos, selecting });
  useEffect(() => { live.current = { videos, selecting }; }, [videos, selecting]);
  const pressVideo = useCallback((video: Video, index: number) => {
    if (live.current.selecting) toggle(video.id);
    else play(live.current.videos, index);
  }, [toggle]);
  const longPressVideo = useCallback((video: Video) => toggle(video.id), [toggle]);

  useEffect(() => {
    if (!selecting) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      clear();
      return true;
    });
    return () => back.remove();
  }, [selecting]);

  const remove = () => {
    const run = () => deleteVideos(picked).then(clear).catch(() => Alert.alert('Could not delete', 'The system refused to delete these files.'));
    // Android 11+ and iOS show their own confirmation.
    if (Platform.OS === 'android' && Number(Platform.Version) < 30) {
      Alert.alert('Delete videos?', `${picked.length} file(s) will be removed permanently.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: run },
      ]);
    } else run();
  };

  const openMenu = useCallback((folder: Folder) => setMenu(folder), []);
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    refreshLibrary().finally(() => setRefreshing(false));
  }, []);

  const renderItem = useCallback(({ item, index }: { item: Entry; index: number }) => {
    if (item.type === 'folder') {
      const { folder } = item;
      return (
        <FolderItem
          folder={folder}
          columns={columns}
          folderColor={prefs.folderColors[folder.path]}
          showDuration={prefs.showDuration}
          showPath={prefs.showPath}
          onOpen={onOpenFolder}
          onMenu={openMenu}
        />
      );
    }
    const { video } = item;
    return (
      <View style={{ width: `${100 / columns}%` }}>
        <VideoItem
          video={video}
          index={index - folders.length}
          showThumbnail={prefs.showThumbnail}
          showDuration={prefs.showDuration}
          showExtension={prefs.showExtension}
          showPath={prefs.showPath}
          showResolution={prefs.showResolution}
          showSize={prefs.showSize}
          showProgress={prefs.showProgress}
          newDays={prefs.newDays}
          last={lastPlayed === video.uri}
          grid={columns > 1}
          selected={selected.has(video.id)}
          selecting={selecting}
          onPress={pressVideo}
          onLongPress={longPressVideo}
        />
      </View>
    );
  }, [
    columns, folders.length, lastPlayed, longPressVideo, onOpenFolder, openMenu,
    prefs.folderColors, prefs.newDays, prefs.showDuration, prefs.showExtension,
    prefs.showPath, prefs.showProgress, prefs.showResolution, prefs.showSize,
    prefs.showThumbnail, pressVideo, selected, selecting,
  ]);

  return (
    <View style={{ flex: 1 }}>
      {selecting && (
        <Glass style={styles.selectionBar}>
          <IconButton icon="close" label="Clear selection" onPress={clear} />
          <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{picked.length} selected</Text>
          <IconButton icon="checkmark-done" label="Select all" onPress={() => setSelected(new Set(videos.map((v) => v.id)))} />
          <IconButton icon="play" label="Play selected" onPress={() => { play(picked); clear(); }} />
          {prefs.showPlaylists && <IconButton icon="add-circle-outline" label="Add to playlist" onPress={() => setAdding(true)} />}
          {picked.length === 1 && <IconButton icon="information-circle-outline" label="Information" onPress={() => setInfo(picked[0])} />}
          {picked.length === 1 && <IconButton icon="share-outline" label="Share" onPress={() => Sharing.shareAsync(picked[0].uri).catch(() => {})} />}
          <IconButton icon="trash-outline" label="Delete" onPress={remove} />
        </Glass>
      )}
      <FlatList
        key={columns}
        data={data}
        initialNumToRender={10}
        maxToRenderPerBatch={6}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews={Platform.OS === 'android'}
        numColumns={columns}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={keyExtractor}
        contentContainerStyle={data.length ? { paddingBottom: bottomSpace, paddingHorizontal: columns > 1 ? 6 : 0 } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="film-outline" title={empty} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        renderItem={renderItem}
      />
      {menu && <FolderMenu folder={menu} onClose={() => setMenu(null)} />}
      {adding && <PlaylistPicker items={picked} onClose={() => { setAdding(false); clear(); }} />}
      {info && (
        <Sheet visible title="Information" onClose={() => setInfo(null)}>
          <Row title="Name" subtitle={info.title} />
          <Row title="Location" subtitle={info.folder} />
          <Row title="Size" subtitle={formatSize(fileSize(info.uri))} />
          <Row title="Duration" subtitle={formatTime(info.duration)} />
          <Row title="Resolution" subtitle={info.width ? `${info.width} × ${info.height}` : 'Unknown'} />
          <Row title="Modified" subtitle={new Date(info.modified).toLocaleString()} />
        </Sheet>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  card: { padding: 6 },
  thumb: { borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbList: { width: 128, aspectRatio: 16 / 10 },
  thumbGrid: { width: '100%', aspectRatio: 16 / 10 },
  badge: { position: 'absolute', right: 4, bottom: 6, color: '#fff', backgroundColor: '#000b', fontSize: 11, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  progress: { position: 'absolute', left: 0, bottom: 0, height: 3, backgroundColor: '#FF453A' },
  check: { ...StyleSheet.absoluteFill, backgroundColor: '#0007', alignItems: 'center', justifyContent: 'center' },
  new: { alignSelf: 'flex-start', fontSize: 10, fontWeight: '800', borderRadius: 4, paddingHorizontal: 5, marginTop: 4, overflow: 'hidden' },
  selectionBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, marginHorizontal: 8, marginBottom: 4, borderRadius: 22 },
});
