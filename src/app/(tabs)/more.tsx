import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import { Group, Row } from '../../components/ui';
import { play } from '../../lib/play';
import { useColors } from '../../theme';
import { useNoticeSpace } from '../../lib/notice-space';

async function openFile() {
  // Not copied to the cache: videos can be many gigabytes.
  const result = await DocumentPicker.getDocumentAsync({ type: 'video/*', multiple: true, copyToCacheDirectory: false });
  if (!result.canceled) play(result.assets.map((a) => ({ uri: a.uri, title: a.name })));
}

export default function MoreScreen() {
  const noticeSpace = useNoticeSpace();
  const colors = useColors();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 120 + noticeSpace }}>
      <Group>
        <Row chevron icon="folder-open-outline" title="Open file" subtitle="Pick a video with the system file picker" onPress={openFile} />
        <Row chevron icon="time" iconColor={colors.warning} title="Watch history" onPress={() => router.push('/history')} />
        <Row chevron icon="time-outline" iconColor={colors.primary} title="Reminders" subtitle="Notify me at a set time" onPress={() => router.push('/reminders')} />
        <Row chevron icon="settings-outline" iconColor={colors.muted} title="Settings" onPress={() => router.push('/settings')} />
      </Group>
    </ScrollView>
  );
}
