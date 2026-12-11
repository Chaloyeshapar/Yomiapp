import { Stack } from 'expo-router';
import { memo, useCallback } from 'react';
import { FlatList, Platform, View } from 'react-native';

import { Card, LayoutButton, useColumns } from '../components/layout';
import { Empty, IconButton, Row } from '../components/ui';
import { showAlert } from '../lib/dialog';
import { formatTime } from '../lib/format';
import { play } from '../lib/play';
import { historyStore, playbackStore, prefsStore, setPrefs } from '../lib/store';
import type { HistoryEntry } from '../lib/types';
import { useNoticeSpace } from '../lib/notice-space';

const HistoryItem = memo(function HistoryItem({ item, columns }: { item: HistoryEntry; columns: number }) {
  const state = playbackStore.useSelector((all) => all[item.uri]);
  const subtitle = `${new Date(item.playedAt).toLocaleString()}${state?.duration ? ` · ${formatTime(state.position)} / ${formatTime(state.duration)}` : ''}`;
  const remove = <IconButton icon="close" label="Remove from history" onPress={() => historyStore.set((l) => l.filter((e) => e.uri !== item.uri))} />;
  return columns > 1 ? (
    <Card columns={columns} uri={item.uri} title={item.title} subtitle={subtitle} actions={remove} onPress={() => play([item])} />
  ) : (
    <Row icon="film-outline" title={item.title} subtitle={subtitle} onPress={() => play([item])} right={remove} />
  );
});

const keyExtractor = (e: HistoryEntry) => e.uri;

export default function HistoryScreen() {
  const noticeSpace = useNoticeSpace();
  const history = historyStore.use();
  const historyPaused = prefsStore.useSelector((p) => p.historyPaused);
  const columns = useColumns('history');
  const clear = () =>
    showAlert('Clear watch history?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => historyStore.set([]) },
    ]);
  const renderItem = useCallback(({ item }: { item: HistoryEntry }) => <HistoryItem item={item} columns={columns} />, [columns]);

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Watch history',
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <LayoutButton area="history" />
              <IconButton icon={historyPaused ? 'play-circle-outline' : 'pause-circle-outline'} label={historyPaused ? 'Resume history' : 'Pause history'} onPress={() => setPrefs({ historyPaused: !historyPaused })} />
              <IconButton icon="trash-outline" label="Clear history" onPress={clear} />
            </View>
          ),
        }}
      />
      <FlatList
        key={columns}
        numColumns={columns}
        data={history}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        keyExtractor={keyExtractor}
        contentContainerStyle={history.length ? { paddingBottom: noticeSpace, paddingHorizontal: columns > 1 ? 6 : 0 } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="time-outline" title={historyPaused ? 'History is paused' : 'Nothing watched yet'} />}
        renderItem={renderItem}
      />
    </>
  );
}
