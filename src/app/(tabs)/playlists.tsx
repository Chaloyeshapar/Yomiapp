import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, Cards, LayoutButton, useColumns } from '../../components/layout';
import { TAB_BAR_HEIGHT } from '../../components/tab-bar';
import { Empty, Fab, Group, Prompt, Row } from '../../components/ui';
import { createPlaylist, playlistStore } from '../../lib/store';
import { useNoticeSpace } from '../../lib/notice-space';

export default function PlaylistsScreen() {
  const noticeSpace = useNoticeSpace();
  const playlists = playlistStore.use();
  const [creating, setCreating] = useState(false);
  const columns = useColumns('playlists');
  const open = (id: string) => router.push({ pathname: '/playlist/[id]', params: { id } });
  return (
    <View style={{ flex: 1 }}>
      <Tabs.Screen options={{ headerRight: () => <View style={{ paddingRight: 4 }}><LayoutButton area="playlists" /></View> }} />
      {playlists.length ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 180 + noticeSpace }}>
          {columns > 1 ? (
            <Cards>
              {playlists.map((p) => (
                <Card key={p.id} columns={columns} icon="list" uri={p.items[0]?.uri} title={p.name} subtitle={`${p.items.length} videos`} onPress={() => open(p.id)} />
              ))}
            </Cards>
          ) : (
            <Group>
              {playlists.map((p) => (
                <Row key={p.id} chevron icon="list" title={p.name} subtitle={`${p.items.length} videos`} onPress={() => open(p.id)} />
              ))}
            </Group>
          )}
        </ScrollView>
      ) : (
        <Empty icon="add-circle-outline" title="No playlists yet" detail="Long-press videos to add them, or create an empty playlist." />
      )}
      <Fab bottom={TAB_BAR_HEIGHT + 20} icon="add" label="New playlist" onPress={() => setCreating(true)} />
      {creating && <Prompt title="New playlist" label="Name" confirm="Create" onClose={() => setCreating(false)} onSubmit={(name) => createPlaylist(name)} />}
    </View>
  );
}
