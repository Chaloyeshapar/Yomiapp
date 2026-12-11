import Constants from 'expo-constants';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Slider as PanelSlider, Spinner, Text } from 'panelui-native';
import { Fragment, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { StorageChooser } from '../../components/storage-chooser';
import { ThemePicker } from '../../components/theme-picker';
import { Button, Chip, Field, Group, Icon, Row, Sheet, Toggle } from '../../components/ui';
import { exportBackup, isEncryptedBackup, isPlainBackup, pickBackup, restoreBackup } from '../../lib/backup';
import { showAlert } from '../../lib/dialog';
import { layoutAreas, layoutOf, setAllLayouts, setLayout, type Layout } from '../../lib/layout';
import { useLibrary, groupFolders } from '../../lib/library';
import { checkAndFetchOtaUpdate, getOtaStatus, reloadWithOtaUpdate } from '../../lib/ota';
import { playerButtons } from '../../lib/player-buttons';
import { clearR2Thumbnails } from '../../lib/r2-thumbnails';
import { getThumbnailConfig } from '../../lib/thumbnail-config';
import { sections, type Setting } from '../../lib/settings-schema';
import { defaultPrefs, playbackStore, prefsStore, searchStore, setPrefs } from '../../lib/store';
import { ButtonPreview } from '../../player/Controls';
import { useColors } from '../../theme';

function SliderRow({ setting }: { setting: Extract<Setting, { type: 'slider' }> }) {
  const stored = prefsStore.useSelector((p) => p[setting.key]);
  return (
    <View className="px-4 py-3">
      <PanelSlider
        label={setting.title}
        showValue
        formatValue={(v) => `${Math.round(v * 100) / 100}${setting.unit ?? ''}`}
        min={setting.min}
        max={setting.max}
        step={setting.step}
        value={stored}
        onValueCommit={(v) => {
          const next = Math.round(v * 100) / 100;
          if (next !== stored) {
            setPrefs({ [setting.key]: next });
            if (setting.key === 'thumbnailMaxKB' || setting.key === 'thumbnailWidth' || setting.key === 'thumbnailQuality') {
              clearR2Thumbnails();
            }
          }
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
  const [checkingOta, setCheckingOta] = useState(false);
  const info = sections[section];
  if (!info) return null;
  const ota = section === 'general' ? getOtaStatus() : null;

  const checkOtaUpdate = async () => {
    if (checkingOta) return;
    setCheckingOta(true);
    const result = await checkAndFetchOtaUpdate();
    setCheckingOta(false);
    if (result.status === 'updated') {
      showAlert('Update ready', 'A new over-the-air update was downloaded. Restart now to apply it?', [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart', onPress: () => void reloadWithOtaUpdate() },
      ]);
      return;
    }
    if (result.status === 'up-to-date') {
      showAlert('Up to date', 'You are already running the latest update.');
      return;
    }
    if (result.status === 'unavailable') {
      showAlert('Updates unavailable', result.reason);
      return;
    }
    showAlert('Could not check for updates', result.message);
  };

  const reset = () =>
    showAlert('Reset all settings?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => prefsStore.set(defaultPrefs) },
    ]);
  const createBackup = () =>
    showAlert('Back up without a key?', 'The file holds your server and R2 passwords as readable text. Keep it somewhere only you can open.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Back up',
        onPress: () => void exportBackup().then((summary) => showAlert('Backup created', `Saved: ${summary}.`)).catch((error) => showAlert('Could not back up', error instanceof Error ? error.message : String(error))),
      },
    ]);

  const restorePlain = (backup: unknown) =>
    showAlert(
      'Restore backup?',
      'This replaces all saved settings, playlists, history, resume positions, searches, WebDAV servers and R2 storages with the ones in the file.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => void restoreBackup(backup)
            .then(() => showAlert('Restored', 'Your app data and connections have been restored.'))
            .catch((error) => showAlert('Could not restore', error instanceof Error ? error.message : String(error))),
        },
      ],
    );

  const restoreLegacy = (backup: unknown) =>
    showAlert(
      'Restore older backup?',
      'This older backup contains settings and playlists only. Existing server connections and credentials will be kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => void restoreBackup(backup)
            .then(() => showAlert('Restored', 'Settings and playlists have been restored.'))
            .catch((error) => showAlert('Could not restore', error instanceof Error ? error.message : String(error))),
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
      showAlert('Could not open backup', error instanceof Error ? error.message : String(error));
    }
  };

  const unlockAndRestore = async () => {
    if (!pendingBackup || restoring) return;
    setRestoring(true);
    try {
      await restoreBackup(pendingBackup, recoveryKey);
      setPendingBackup(null);
      setRecoveryKey('');
      showAlert('Restored successfully', 'Your settings, playlists, watch history, playback positions, search history, server connections, and saved credentials have been restored.');
    } catch (error) {
      showAlert('Could not restore', error instanceof Error ? error.message : String(error));
    } finally {
      setRestoring(false);
    }
  };

  const renderSetting = (s: Setting) => {
    if (s.type === 'slider') return <SliderRow key={s.key} setting={s} />;
    if (s.type === 'toggle') {
      const flip = () => setPrefs({ [s.key]: !prefs[s.key] });
      return <Row key={s.key} title={s.title} subtitle={s.summary} onPress={flip} right={<Toggle value={prefs[s.key]} onChange={flip} label={s.title} />} />;
    }
    return <Row key={s.key} chevron title={s.title} subtitle={s.options.find(([v]) => v === prefs[s.key])?.[1]} onPress={() => setChoosing(s)} />;
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: info.title }} />
      {section === 'appearance' && <ThemePicker />}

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

      {info.groups.map((group) => (
        <Fragment key={group.title ?? 'main'}>
          {/* The sample sits right above the sliders that change it. */}
          {group.title === 'Button style' && (
            <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
              <ButtonPreview size={prefs.controlSize} opacity={prefs.controlOpacity} backdrop={prefs.controlBackground} hidden={prefs.hiddenButtons} />
            </View>
          )}
          <Group title={group.title}>{group.settings.map(renderSetting)}</Group>
        </Fragment>
      ))}

      {section === 'player' && (
        <Group title="Buttons on the player">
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
          <Row icon="trash" iconColor={colors.muted} title="Clear saved thumbnails" subtitle={`Each new thumbnail uses at most ${getThumbnailConfig().maxKB} KB`} onPress={() => { clearR2Thumbnails(); showAlert('Thumbnails cleared'); }} />
        </Group>
      )}

      {section === 'general' && (
        <Group title="Your data">
          <Row
            icon="cloud-upload"
            title="Back up app data and connections"
            subtitle="App data and your R2/WebDAV credentials, no key needed. Videos and offline downloads are not copied."
            onPress={createBackup}
          />
          <Row
            icon="cloud-download"
            iconColor={colors.info}
            title="Restore from backup"
            subtitle="Pick a backup file"
            onPress={chooseBackup}
          />
          <Row icon="refresh" iconColor={colors.warning} title="Forget resume positions" onPress={() => { playbackStore.set({}); showAlert('Resume positions cleared'); }} />
          <Row icon="search" iconColor={colors.muted} title="Clear search history" onPress={() => { searchStore.set([]); showAlert('Search history cleared'); }} />
          <Row icon="refresh-circle" iconColor={colors.danger} title="Reset settings" onPress={reset} />
        </Group>
      )}

      {section === 'general' && (
        <>
          <Group title="About">
            <Row icon="play-circle" title={Constants.expoConfig?.name ?? 'App'} subtitle={`Version ${Constants.expoConfig?.version ?? ''}`} />
            <Row
              icon="cloud-download-outline"
              iconColor={colors.info}
              title={checkingOta ? 'Checking for updates…' : 'Check for updates'}
              subtitle={
                ota?.enabled
                  ? `${ota.channel ? `Channel: ${ota.channel}` : 'OTA enabled'}${ota.updateId ? ` · ${ota.updateId.slice(0, 8)}` : ' · Embedded bundle'}`
                  : 'Available in preview and release builds'
              }
              right={checkingOta ? <Spinner size="sm" /> : undefined}
              chevron={!checkingOta}
              onPress={() => void checkOtaUpdate()}
            />
          </Group>
          <Group title="Credits">
            <Row chevron icon="heart" iconColor={colors.danger} title="Made by WhyUmar" onPress={() => Linking.openURL('https://github.com/whyumar')} />
            <Row chevron icon="code-slash" iconColor={colors.muted} title="Source code" subtitle="github.com/whyumar/yomi" onPress={() => Linking.openURL('https://github.com/whyumar/yomi')} />
            <Row icon="document-text" title="License" subtitle="GNU GPL v3.0" />
            <Row chevron icon="color-palette" iconColor={colors.muted} title="Hand-drawn icons" subtitle="Freehand set by Streamline, CC BY 4.0" onPress={() => Linking.openURL('https://github.com/webalys-hq/streamline-vectors')} />
          </Group>
        </>
      )}

      {pendingBackup !== null && (
        <Sheet visible title="Unlock backup" onClose={() => { if (!restoring) setPendingBackup(null); }}>
          <View className="gap-2.5 px-4 pb-1">
            <Text size="sm" muted>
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
