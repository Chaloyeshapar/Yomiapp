import { AnimatedPressable } from 'panelui-native';
import { View } from 'react-native';

import { showAlert } from '../lib/dialog';
import { prefsStore, setPrefs } from '../lib/store';
import type { Folder } from '../lib/types';
import { folderPalette, useColors } from '../theme';
import { Group, Icon, Row, SectionTitle, Sheet } from './ui';

/** Long-press actions for a folder: colour it or hide it. */
export function FolderMenu({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const colors = useColors();
  const { folderColors, excludedFolders } = prefsStore.use();
  const current = folderColors[folder.path];

  const paint = (color: string | null) => {
    const next = { ...folderColors };
    if (color) next[folder.path] = color;
    else delete next[folder.path];
    setPrefs({ folderColors: next });
    onClose();
  };

  const hide = () => {
    // A tree node covers several folders; hide every one that holds its videos.
    const paths = [...new Set([folder.path, ...folder.videos.map((v) => v.folder)])];
    setPrefs({ excludedFolders: [...new Set([...excludedFolders, ...paths])] });
    onClose();
    showAlert('Folder hidden', 'Your files are untouched. Show it again in Settings → Media library.', [
      { text: 'Undo', onPress: () => setPrefs({ excludedFolders }) },
      { text: 'OK' },
    ]);
  };

  return (
    <Sheet visible title={folder.name} onClose={onClose}>
      <SectionTitle>Folder colour</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16 }}>
        {folderPalette.map(([color, name]) => (
          <AnimatedPressable key={color} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: current === color }}
            onPress={() => paint(color)}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
            {current === color && <Icon name="checkmark" color="#fff" />}
          </AnimatedPressable>
        ))}
      </View>
      <Group>
        {current ? <Row icon="refresh" iconColor={colors.muted} title="Default colour" onPress={() => paint(null)} /> : null}
        <Row icon="eye-off" iconColor={colors.danger} title="Hide folder" onPress={hide} />
      </Group>
    </Sheet>
  );
}
