import Slider from '@react-native-community/slider';
import Constants from 'expo-constants';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';

import { StorageChooser } from '../../components/storage-chooser';
import { Button, Chip, Field, Group, Icon, Row, Sheet, Toggle } from '../../components/ui';
import { exportBackup, isEncryptedBackup, isPlainBackup, pickBackup, restoreBackup } from '../../lib/backup';
import { layoutAreas, layoutOf, setAllLayouts, setLayout, type Layout } from '../../lib/layout';
import { playerButtons } from '../../lib/player-buttons';
import { useLibrary, groupFolders } from '../../lib/library';
import { clearR2Thumbnails } from '../../lib/r2-thumbnails';
import { getThumbnailConfig } from '../../lib/thumbnail-config';
import { sections, type Setting } from '../../lib/settings-schema';
import { defaultPrefs, playbackStore, prefsStore, searchStore, setPrefs } from '../../lib/store';
import { ButtonPreview } from '../../player/Controls';
import { useColors } from '../../theme';

function SliderRow({ setting }: { setting: Extract<Setting, { type: 'slider' }> }) {
  const colors = useColors();
  const stored = prefsStore.useSelector((p) => p[setting.key]);
  const [draft, setDraft] = useState<number | null>(null);
  const value = Math.round((draft ?? stored) * 100) / 100;
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 15, flex: 1 }}>{setting.title}</Text>
        <Text style={{ color: colors.muted }}>{value}{setting.unit}</Text>
      </View>
      <Slider
        accessibilityLabel={setting.title}
        style={{ height: 40 }}
        minimumValue={setting.min}
        maximumValue={setting.max}
        step={setting.step}
        value={stored}
        minimumTrackTintColor={colors.primary}
        maximumTrackTintColor={colors.border}
        thumbTintColor={colors.primary}
        onValueChange={setDraft}
        onSlidingComplete={(v) => {
          const next = Math.round(v * 100) / 100;
          if (next !== stored) {
            setPrefs({ [setting.key]: next });
            if (setting.key === 'thumbnailMaxKB' || setting.key === 'thumbnailWidth' || setting.key === 'thumbnailQuality') {
              clearR2Thumbnails();
            }
          }
          setDraft(null);
        }}
      />
    </View>
  );
}

function LayoutChips({ value, onChange }: { value: Layout | null; onChange: (layout: Layout) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Chip label="List" active={value === 'list'} onPress={() => onChange('list')} />
      <Chip label="Grid" active={value === 'grid'} onPress={() => onChange('grid')} />
    </View>
  );
}

export default function SettingsSection() {
  const { section = '' } = useLocalSearchParams<{ section: string }>();
  const colors = useColors();
  const prefs = prefsStore.use();
  const { allVideos } = useLibrary();
  const [choosing, setChoosing] = useState<Extract<Setting, { type: 'choice' }> | null>(null);
  const [pendingBackup, setPendingBackup] = useState<unknown | null>(null);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [restoring, setRestoring] = useState(false);
  const info = sections[section];
  if (!info) return null;

  const reset = () =>
    Alert.alert('Reset all settings?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => prefsStore.set(defaultPrefs) },
    ]);
  const createBackup = () =>
    Alert.alert('Back up without a key?', 'The file holds your server and R2 passwords as readable text. Keep it somewhere only you can open.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Back up',
        onPress: () => void exportBackup().then((summary) => Alert.alert('Backup created', `Saved: ${summary}.`)).catch((error) => Alert.alert('Could not back up', error instanceof Error ? error.message : String(error))),
      },
    ]);

  const restorePlain = (backup: unknown) =>
    Alert.alert(
      'Restore backup?',
      'This replaces all saved settings, playlists, history, resume positions, searches, WebDAV servers and R2 storages with the ones in the file.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => void restoreBackup(backup)
            .then(() => Alert.alert('Restored', 'Your app data and connections have been restored.'))
            .catch((error) => Alert.alert('Could not restore', error instanceof Error ? error.message : String(error))),
        },
      ],
    );

  const restoreLegacy = (backup: unknown) =>
    Alert.alert(
      'Restore older backup?',
      'This older backup contains settings and playlists only. Existing server connections and credentials will be kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => void restoreBackup(backup)
            .then(() => Alert.alert('Restored', 'Settings and playlists have been restored.'))
            .catch((error) => Alert.alert('Could not restore', error instanceof Error ? error.message : String(error))),
        },
      ],
    );

  const chooseBackup = async () => {
    try {
      const backup = await pickBackup();
      if (!backup) return;
      if (isPlainBackup(backup)) {
        restorePlain(backup);
      } else if (isEncryptedBackup(backup)) {
        setRecoveryKey('');
        setPendingBackup(backup);
      } else if (typeof backup === 'object' && backup !== null && !('version' in backup)) {
        restoreLegacy(backup);
      } else {
        throw new Error('This Yomi backup format is not supported.');
      }
    } catch (error) {
      Alert.alert('Could not open backup', error instanceof Error ? error.message : String(error));
    }
  };

  const unlockAndRestore = async () => {
    if (!pendingBackup || restoring) return;
    setRestoring(true);
    try {
      await restoreBackup(pendingBackup, recoveryKey);
      setPendingBackup(null);
      setRecoveryKey('');
      Alert.alert('Restored successfully', 'Your settings, playlists, watch history, playback positions, search history, server connections, and saved credentials have been restored.');
    } catch (error) {
      Alert.alert('Could not restore', error instanceof Error ? error.message : String(error));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: info.title }} />
      {section === 'buttons' && (
        <View style={{ padding: 16, paddingBottom: 0 }}>
          <ButtonPreview size={prefs.controlSize} opacity={prefs.controlOpacity} backdrop={prefs.controlBackground} hidden={prefs.hiddenButtons} />
        </View>
      )}

      {section === 'layout' && (
        <>
          <Group title="All screens">
            <Row title="Set every screen" right={<LayoutChips value={Object.keys(prefs.layouts).length ? null : prefs.grid ? 'grid' : 'list'} onChange={setAllLayouts} />} />
          </Group>
          <Group title="Each screen">
            {layoutAreas.map(([area, label]) => (
              <Row key={area} title={label} right={<LayoutChips value={layoutOf(prefs, area)} onChange={(value) => setLayout(area, value)} />} />
            ))}
          </Group>
        </>
      )}

      <Group>
        {info.settings.map((s) => {
          if (s.type === 'slider') return <SliderRow key={s.key} setting={s} />;
          if (s.type === 'toggle') {
            const flip = () => setPrefs({ [s.key]: !prefs[s.key] });
            return <Row key={s.key} title={s.title} subtitle={s.summary} onPress={flip} right={<Toggle value={prefs[s.key]} onChange={flip} label={s.title} />} />;
          }
          return <Row key={s.key} chevron title={s.title} subtitle={s.options.find(([v]) => v === prefs[s.key])?.[1]} onPress={() => setChoosing(s)} />;
        })}
      </Group>

      {section === 'buttons' && (
        <Group title="Show on the player">
          {playerButtons.map((b) => {
            const hidden = prefs.hiddenButtons.includes(b.id);
            const flip = () => setPrefs({ hiddenButtons: hidden ? prefs.hiddenButtons.filter((x) => x !== b.id) : [...prefs.hiddenButtons, b.id] });
            return <Row key={b.id} left={<Icon name={b.icon} size={22} />} title={b.label} onPress={flip} right={<Toggle value={!hidden} onChange={flip} label={b.label} />} />;
          })}
        </Group>
      )}

      {section === 'library' && (
        <Group title="Shown folders">
          {groupFolders(allVideos).map((f) => {
            const hidden = prefs.excludedFolders.includes(f.path);
            const flip = () => setPrefs({ excludedFolders: hidden ? prefs.excludedFolders.filter((p) => p !== f.path) : [...prefs.excludedFolders, f.path] });
            return <Row key={f.path} left={<Icon name="folder" size={28} color={prefs.folderColors[f.path] ?? colors.primary} />} title={f.name} subtitle={f.path} onPress={flip} right={<Toggle value={!hidden} onChange={flip} label={f.name} />} />;
          })}
        </Group>
      )}

      {section === 'network' && <StorageChooser />}

      {section === 'network' && (
        <Group>
          <Row icon="trash" iconColor="#8E8E93" title="Clear saved thumbnails" subtitle={`Each new thumbnail uses at most ${getThumbnailConfig().maxKB} KB`} onPress={() => { clearR2Thumbnails(); Alert.alert('Thumbnails cleared'); }} />
        </Group>
      )}

      {section === 'general' && (
        <Group>
          <Row
            icon="cloud-upload"
            title="Back up app data and connections"
            subtitle="App data and your R2/WebDAV credentials, no key needed. Videos and offline downloads are not copied."
            onPress={createBackup}
          />
          <Row
            icon="cloud-download"
            iconColor="#FC8157"
            title="Restore from backup"
            subtitle="Pick a backup file"
            onPress={chooseBackup}
          />
          <Row icon="refresh" iconColor="#FE9B57" title="Forget resume positions" onPress={() => { playbackStore.set({}); Alert.alert('Resume positions cleared'); }} />
          <Row icon="search" iconColor="#8E8E93" title="Clear search history" onPress={() => { searchStore.set([]); Alert.alert('Search history cleared'); }} />
          <Row icon="refresh-circle" iconColor="#FF3B30" title="Reset settings" onPress={reset} />
        </Group>
      )}

      {section === 'about' && (
        <Group>
          <Row title="Yomi" subtitle={`Version ${Constants.expoConfig?.version ?? ''}`} />
          <Row chevron icon="heart" iconColor="#E4A0A8" title="Made by WhyUmar" onPress={() => Linking.openURL('https://github.com/whyumar')} />
          <Row chevron icon="code-slash" iconColor="#8E8E93" title="Source code" subtitle="github.com/whyumar/yomi" onPress={() => Linking.openURL('https://github.com/Chaloyeshapar/Yomi')} />
          <Row icon="document-text" title="License" subtitle="GNU GPL v3.0" />
        </Group>
      )}

      {pendingBackup !== null && (
        <Sheet visible title="Unlock backup" onClose={() => { if (!restoring) setPendingBackup(null); }}>
          <View style={{ paddingHorizontal: 16, gap: 10 }}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>
              This is an older encrypted backup. Enter the 64-character recovery key that was shown when it was created. Restore replaces saved settings, playlists, history, resume positions, searches and server connections. Offline video files are not copied; your actual R2 bucket contents remain in Cloudflare.
            </Text>
          </View>
          <Field
            label="Backup recovery key"
            value={recoveryKey}
            onChangeText={setRecoveryKey}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            editable={!restoring}
          />
          <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
            <Button label="Cancel" quiet onPress={() => { if (!restoring) setPendingBackup(null); }} />
            <Button label={restoring ? 'Restoring…' : 'Restore'} onPress={() => void unlockAndRestore()} />
          </View>
        </Sheet>
      )}

      {choosing && (
        <Sheet visible title={choosing.title} onClose={() => setChoosing(null)}>
          {choosing.options.map(([value, label]) => (
            <Row key={value} title={label} icon={prefs[choosing.key] === value ? 'radio-button-on' : 'ellipse-outline'}
              onPress={() => { setPrefs({ [choosing.key]: value }); setChoosing(null); }} />
          ))}
        </Sheet>
      )}
    </ScrollView>
  );
}
