import { Stack } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { LayoutButton } from '../components/layout';
import { MediaList } from '../components/media';
import { Field, IconButton, Row, SectionTitle } from '../components/ui';
import { sortVideos, useLibrary } from '../lib/library';
import { prefsStore, searchStore } from '../lib/store';

const screenOptions = { title: 'Search', headerRight: () => <LayoutButton area="search" /> };

export default function SearchScreen() {
  const sortBy = prefsStore.useSelector((p) => p.sortBy);
  const ascending = prefsStore.useSelector((p) => p.ascending);
  const searches = searchStore.use();
  const { videos } = useLibrary();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const indexed = useMemo(
    () => videos.map((v) => ({ video: v, haystack: `${v.folder}/${v.title}`.toLowerCase() })),
    [videos],
  );
  const words = useMemo(() => deferredQuery.toLowerCase().split(/\s+/).filter(Boolean), [deferredQuery]);
  const results = useMemo(() => {
    if (!words.length) return [];
    const matched = indexed.filter((item) => words.every((w) => item.haystack.includes(w))).map((item) => item.video);
    return sortVideos(matched, { sortBy, ascending });
  }, [indexed, words, sortBy, ascending]);

  const remember = () => {
    const q = query.trim();
    if (q) searchStore.set((list) => [q, ...list.filter((s) => s !== q)].slice(0, 10));
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={screenOptions} />
      <Field label="Search videos" value={query} onChangeText={setQuery} onBlur={remember} onSubmitEditing={remember} returnKeyType="search" autoFocus />
      {words.length ? (
        <MediaList area="search" videos={results} empty="No matches" />
      ) : (
        <ScrollView>
          {searches.length > 0 && <SectionTitle>Recent searches</SectionTitle>}
          {searches.map((s) => (
            <Row key={s} icon="time-outline" title={s} onPress={() => setQuery(s)}
              right={<IconButton icon="close" label={`Remove ${s}`} onPress={() => searchStore.set((l) => l.filter((x) => x !== s))} />} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
