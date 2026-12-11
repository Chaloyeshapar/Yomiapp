import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Spinner } from 'panelui-native';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';

import { Card, LayoutButton, useColumns } from '../../components/layout';
import { Button, Empty, Row } from '../../components/ui';
import { formatSize, stripExtension } from '../../lib/format';
import { play } from '../../lib/play';
import { passwordKey } from '../../lib/secrets';
import { connectionStore } from '../../lib/store';
import { authHeaders, listDirectory, SUBTITLE_EXTENSIONS, VIDEO_EXTENSIONS, type DavEntry } from '../../lib/webdav';
import { useColors } from '../../theme';
import { useNoticeSpace } from '../../lib/notice-space';

export default function WebDavScreen() {
  const noticeSpace = useNoticeSpace();
  const colors = useColors();
  const { id, url, name } = useLocalSearchParams<{ id: string; url?: string; name?: string }>();
  const connection = connectionStore.use().find((c) => c.id === id);
  const [result, setResult] = useState<{ entries: DavEntry[]; headers: Record<string, string> } | null>(null);
  const [error, setError] = useState('');
  const columns = useColumns('webdav');

  // Only browse addresses on the saved server, so the password is never sent elsewhere.
  const target = connection && url?.startsWith(connection.url.split('/').slice(0, 3).join('/') + '/') ? url : connection?.url;

  const load = useCallback(async () => {
    if (!connection || !target) return;
    setError('');
    setResult(null);
    try {
      const headers = authHeaders(connection.username, (await SecureStore.getItemAsync(passwordKey(connection.id))) ?? '');
      setResult({ headers, entries: await listDirectory(target, headers) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [connection, target]);

  useEffect(() => {
    load();
  }, [load]);

  const title = <Stack.Screen options={{ title: name ?? connection?.name ?? 'Server', headerRight: () => <LayoutButton area="webdav" /> }} />;
  if (error)
    return (
      <Empty icon="cloud-offline-outline" title="Could not open folder" detail={error}>
        {title}
        <Button label="Try again" onPress={load} />
      </Empty>
    );
  if (!result) return <>{title}<View className="flex-1 items-center justify-center"><Spinner size="lg" label="Loading folder" /></View></>;

  const visible = result.entries.filter((e) => e.isDirectory || VIDEO_EXTENSIONS.test(e.name));
  const videos = visible.filter((e) => !e.isDirectory);
  const subtitles = result.entries.filter((e) => SUBTITLE_EXTENSIONS.test(e.name));
  const items = videos.map((v) => ({
    uri: v.url,
    title: v.name,
    headers: result.headers,
    subtitleUri: subtitles.find((s) => stripExtension(s.name).startsWith(stripExtension(v.name)))?.url,
  }));

  return (
    <>
      {title}
      <FlatList
        key={columns}
        numColumns={columns}
        data={visible}
        showsVerticalScrollIndicator={false}
        keyExtractor={(e) => e.url}
        contentContainerStyle={visible.length ? { paddingBottom: noticeSpace, paddingHorizontal: columns > 1 ? 6 : 0 } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="folder-open-outline" title="No videos here" />}
        renderItem={({ item }) => {
          const icon = item.isDirectory ? 'folder' : 'film';
          const subtitle = item.isDirectory ? undefined : formatSize(item.size);
          const open = () =>
            item.isDirectory
              ? router.push({ pathname: '/webdav/[id]', params: { id, url: item.url, name: item.name } })
              : play(items, videos.indexOf(item));
          return columns > 1 ? (
            <Card columns={columns} icon={icon} iconColor={item.isDirectory ? colors.primary : undefined} title={item.name} subtitle={subtitle} onPress={open} />
          ) : (
            <Row icon={icon} title={item.name} subtitle={subtitle} onPress={open} />
          );
        }}
      />
    </>
  );
}
