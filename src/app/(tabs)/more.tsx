import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import { Group, Row } from '../../components/ui';
import { play } from '../../lib/play';

async function openFile() {
  // Not copied to the cache: videos can be many gigabytes.
  const result = await DocumentPicker.getDocumentAsync({ type: 'video/*', multiple: true, copyToCacheDirectory: false });
  if (!result.canceled) play(result.assets.map((a) => ({ uri: a.uri, title: a.name })));
}

export default function MoreScreen() {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
      <Group>
        <Row chevron icon="folder-open-outline" title="Open file" subtitle="Pick a video with the system file picker" onPress={openFile} />
        <Row chevron icon="time" iconColor="#FE9B57" title="Watch history" onPress={() => router.push('/history')} />
        <Row chevron icon="settings-outline" iconColor="#8E8E93" title="Settings" onPress={() => router.push('/settings')} />
      </Group>
    </ScrollView>
  );
}
