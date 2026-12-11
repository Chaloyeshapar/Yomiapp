import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { AnimatedPressable, Badge, Text } from 'panelui-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';

import { showAlert } from '../lib/dialog';
import { formatSize, formatTime, stripExtension } from '../lib/format';
import type { LayoutArea } from '../lib/layout';
import { deleteVideos, fileSize, refreshLibrary } from '../lib/library';
import { play } from '../lib/play';
import { playbackStore, prefsStore } from '../lib/store';
import type { Folder, PlaybackState, Video } from '../lib/types';
import { uiConfig } from '../lib/ui-config';
import { useColors } from '../theme';
import { FolderMenu } from './folder-menu';
import { Glass } from './glass';
import { useNoticeSpace } from '../lib/notice-space';
import { useColumns } from './layout';
import { PlaylistPicker } from './playlist-picker';
import { Empty, Icon, IconButton, Row } from './ui';
import { VideoInfoSheet } from './video-info-sheet';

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
    <AnimatedPressable
      pressScale={uiConfig.enableMotionAnimations ? 0.985 : 1}
      onPress={() => onPress(video, index)}
      onLongPress={() => onLongPress(video)}
      accessibilityState={{ selected }}
      style={[grid ? styles.card : styles.item, selected && { backgroundColor: colors.fill, borderRadius: grid ? 12 : 0 }]}>
      {showThumbnail && (
        <View style={[styles.thumb, grid ? styles.thumbGrid : styles.thumbList, { backgroundColor: colors.fill, borderColor: colors.border }]}>
          <Icon name="film-outline" color={colors.muted} size={22} />
          {/* Glide on Android renders a frame straight from the video file. */}
          {Platform.OS === 'android' && (
            <Image
              source={video.uri}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              recyclingKey={video.id}
              decodeFormat="rgb"
              cachePolicy="memory-disk"
              transition={uiConfig.thumbnailTransitionMs}
            />
          )}
          {showDuration && <Text style={styles.badge}>{formatTime(video.duration)}</Text>}
          {showProgress && progress > 0 && <View style={[styles.progress, { width: `${progress * 100}%`, backgroundColor: colors.danger }]} />}
          {selected && <View style={styles.check}><Icon name="checkmark-circle" color="#fff" size={30} /></View>}
        </View>
      )}
      <View style={grid ? { paddingTop: 6 } : { flex: 1, gap: 2 }}>
        <Text
          numberOfLines={2}
          size="sm"
          weight={last ? 'bold' : 'medium'}
          style={last ? { textDecorationLine: 'underline' } : undefined}>
          {showExtension ? video.title : stripExtension(video.title)}
        </Text>
        {!!details && <Text numberOfLines={1} size="xs" muted>{details}</Text>}
        {!showThumbnail && showDuration && <Text size="xs" muted>{formatTime(video.duration)}</Text>}
        {isNew(video, state, newDays) && <Badge size="xs" className="mt-0.5">NEW</Badge>}
      </View>
      {selecting && !showThumbnail && <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} />}
    </AnimatedPressable>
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
      <AnimatedPressable
        pressScale={uiConfig.enableMotionAnimations ? 0.975 : 1}
        style={[styles.card, { width: `${100 / columns}%` }]}
        onPress={() => onOpen?.(folder)}
        onLongPress={() => onMenu(folder)}>
        <View style={[styles.thumb, styles.thumbGrid, { backgroundColor: colors.fill, borderColor: colors.border }]}>
          <Icon name="folder" size={42} color={color} />
        </View>
        <View style={{ paddingTop: 6 }}>
          <Text numberOfLines={2} size="sm" weight="medium">{folder.name}</Text>
          <Text numberOfLines={1} size="xs" muted>
            {folder.videos.length} video{folder.videos.length === 1 ? '' : 's'}
            {showDuration ? ` · ${formatTime(folder.duration)}` : ''}
          </Text>
        </View>
      </AnimatedPressable>
    );
  }
  const detail = [
    `${folder.videos.length} video${folder.videos.length === 1 ? '' : 's'}`,
    showDuration ? formatTime(folder.duration) : null,
    showPath ? folder.path : null,
  ].filter(Boolean).join(' · ');
  return (
    <Row
      left={
        <View style={[styles.folderTile, { backgroundColor: colors.fill, borderColor: colors.border }]}>
          <Icon name="folder" size={24} color={color} />
        </View>
      }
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
  const noticeSpace = useNoticeSpace();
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
  const live = useRef({ videos, selecting, selected });
  useEffect(() => { live.current = { videos, selecting, selected }; }, [videos, selecting, selected]);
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
    const run = () => deleteVideos(picked).then(clear).catch(() => showAlert('Could not delete', 'The system refused to delete these files.'));
    // Android 11+ and iOS show their own confirmation.
    if (Platform.OS === 'android' && Number(Platform.Version) < 30) {
      showAlert('Delete videos?', `${picked.length} file(s) will be removed permanently.`, [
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
          selected={live.current.selected.has(video.id)}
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
    prefs.showThumbnail, pressVideo, selecting,
  ]);

  return (
    <View style={{ flex: 1 }}>
      {selecting && (
        <Glass style={styles.selectionBar}>
          <IconButton icon="close" label="Clear selection" onPress={clear} />
          <Text size="sm" weight="semibold" className="flex-1">{picked.length} selected</Text>
          <IconButton icon="checkmark-done" label="Select all" onPress={() => setSelected(new Set(videos.map((v) => v.id)))} />
          <IconButton icon="play" label="Play selected" onPress={() => { play(picked); clear(); }} />
          {prefs.showPlaylists && <IconButton icon="add-circle-outline" label="Add to playlist" onPress={() => setAdding(true)} />}
          {picked.length === 1 && <IconButton icon="information-circle-outline" label="Information" onPress={() => setInfo(picked[0])} />}
          {picked.length === 1 && <IconButton icon="share-outline" label="Share" onPress={() => Sharing.shareAsync(picked[0].uri).catch(() => {})} />}
          <IconButton icon="trash-outline" color={colors.danger} label="Delete" onPress={remove} />
        </Glass>
      )}
      <FlatList
        key={columns}
        data={data}
        extraData={selected}
        initialNumToRender={uiConfig.listInitialNumToRender}
        maxToRenderPerBatch={uiConfig.listMaxToRenderPerBatch}
        windowSize={uiConfig.listWindowSize}
        updateCellsBatchingPeriod={uiConfig.listBatchingPeriodMs}
        removeClippedSubviews={Platform.OS === 'android'}
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        numColumns={columns}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={keyExtractor}
        contentContainerStyle={data.length ? { paddingBottom: bottomSpace + noticeSpace, paddingHorizontal: columns > 1 ? 8 : 0 } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="film-outline" title={empty} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        renderItem={renderItem}
      />
      {menu && <FolderMenu folder={menu} onClose={() => setMenu(null)} />}
      {adding && <PlaylistPicker items={picked} onClose={() => { setAdding(false); clear(); }} />}
      {info && <VideoInfoSheet video={info} onClose={() => setInfo(null)} />}
    </View>
  );
});

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  card: { padding: 6 },
  thumb: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbList: { width: 128, aspectRatio: 16 / 10 },
  thumbGrid: { width: '100%', aspectRatio: 16 / 10 },
  folderTile: { width: 50, height: 40, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 5, bottom: 5, color: '#fff', backgroundColor: 'rgba(0,0,0,0.74)', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'], paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
  progress: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  check: { ...StyleSheet.absoluteFill, backgroundColor: '#0007', alignItems: 'center', justifyContent: 'center' },
  selectionBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, marginHorizontal: 12, marginTop: 4, marginBottom: 6, borderRadius: 16 },
});
