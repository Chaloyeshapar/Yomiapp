import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Platform, View } from 'react-native';

import { Card, LayoutButton, useColumns } from '../../components/layout';
import { Empty, Fab, IconButton, Prompt, Row } from '../../components/ui';
import { showAlert } from '../../lib/dialog';
import { formatTime } from '../../lib/format';
import { play } from '../../lib/play';
import { playlistStore } from '../../lib/store';
import type { PlayItem, Playlist } from '../../lib/types';
import { useNoticeSpace } from '../../lib/notice-space';

const keyExtractor = (item: PlayItem) => item.uri;

export default function PlaylistScreen() {
  const noticeSpace = useNoticeSpace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlist = playlistStore.use().find((p) => p.id === id);
  const [renaming, setRenaming] = useState(false);
  const columns = useColumns('playlists');

  const change = useCallback((patch: Partial<Playlist>) => {
    playlistStore.set((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, [id]);

  const move = useCallback((from: number, to: number) => {
    if (!playlist) return;
    const items = [...playlist.items];
    items.splice(to, 0, ...items.splice(from, 1));
    change({ items });
  }, [playlist, change]);

  const destroy = () =>
    showAlert('Delete playlist?', 'Your video files are not touched.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { router.back(); playlistStore.set((l) => l.filter((p) => p.id !== id)); } },
    ]);

  const renderItem = useCallback(({ item, index: i }: { item: PlayItem; index: number }) => {
    if (!playlist) return null;
    const grid = columns > 1;
    const subtitle = item.duration ? formatTime(item.duration) : undefined;
    const actions = (
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={grid ? 'chevron-back' : 'chevron-up'} label="Move up" disabled={i === 0} onPress={() => move(i, i - 1)} />
        <IconButton icon={grid ? 'chevron-forward' : 'chevron-down'} label="Move down" disabled={i === playlist.items.length - 1} onPress={() => move(i, i + 1)} />
        <IconButton icon="close" label="Remove" onPress={() => change({ items: playlist.items.filter((_, x) => x !== i) })} />
      </View>
    );
    return grid ? (
      <Card columns={columns} uri={item.uri} title={item.title} subtitle={subtitle} actions={actions} onPress={() => play(playlist.items, i)} />
    ) : (
      <Row icon="film-outline" title={item.title} subtitle={subtitle} onPress={() => play(playlist.items, i)} right={actions} />
    );
  }, [playlist, columns, move, change]);

  if (!playlist) return <Empty icon="remove-circle-outline" title="This playlist no longer exists" />;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: playlist.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <LayoutButton area="playlists" />
              <IconButton icon="create-outline" label="Rename" onPress={() => setRenaming(true)} />
              <IconButton icon="trash-outline" label="Delete playlist" onPress={destroy} />
            </View>
          ),
        }}
      />
      {playlist.items.length ? (
        <FlatList
          key={columns}
          numColumns={columns}
          data={playlist.items}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          keyExtractor={keyExtractor}
          contentContainerStyle={{ paddingBottom: 96 + noticeSpace, paddingHorizontal: columns > 1 ? 6 : 0 }}
          renderItem={renderItem}
        />
      ) : (
        <Empty icon="add-circle-outline" title="Empty playlist" detail="Long-press videos in your library to add them." />
      )}
      {playlist.items.length > 0 && <Fab icon="play" label="Play all" onPress={() => play(playlist.items)} />}
      {renaming && <Prompt title="Rename playlist" label="Name" confirm="Save" initial={playlist.name} onClose={() => setRenaming(false)} onSubmit={(name) => change({ name })} />}
    </View>
  );
}
