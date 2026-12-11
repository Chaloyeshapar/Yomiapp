import { Text } from 'panelui-native';
import { useState } from 'react';

import { showAlert } from '../lib/dialog';
import { moveDownloads } from '../lib/downloads';
import { formatSize } from '../lib/format';
import { freeSpace, locationName, locationOf, sdCard, storageModuleAvailable, type StorageLocation } from '../lib/storage';
import { prefsStore, r2DownloadsStore, setPrefs } from '../lib/store';
import { Group, Row } from './ui';

/** Settings: keep downloads inside the phone or on the SD card. */
export function StorageChooser() {
  const chosen = prefsStore.use().storageLocation === 'sd' ? 'sd' : 'internal';
  const downloads = r2DownloadsStore.use();
  const [moving, setMoving] = useState(false);
  const card = sdCard();
  const elsewhere = downloads.filter((d) => locationOf(d.uri) !== chosen);

  const move = async (to: StorageLocation) => {
    if (moving) return;
    setMoving(true);
    try {
      const { moved, failed } = await moveDownloads(to);
      showAlert(
        failed ? 'Some downloads were not moved' : 'Downloads moved',
        `${moved} moved to ${locationName(to)}.${failed ? ` ${failed} stayed where they were: check the free space and the SD card.` : ''}`,
      );
    } finally {
      setMoving(false);
    }
  };

  const offerMove = (to: StorageLocation) =>
    showAlert('Move downloads too?', `Move your finished downloads to ${locationName(to)}. Keep Yomi open until it finishes.`, [
      { text: 'Keep where they are', style: 'cancel' },
      { text: 'Move', onPress: () => void move(to) },
    ]);

  const choose = (location: StorageLocation) => {
    if (moving || location === chosen) return;
    if (location === 'sd' && !card) {
      showAlert('No SD card found', storageModuleAvailable() ? 'Insert an SD card and open this screen again.' : 'Install the latest Yomi app to use an SD card.');
      return;
    }
    setPrefs({ storageLocation: location });
    if (r2DownloadsStore.get().some((d) => locationOf(d.uri) !== location)) offerMove(location);
  };

  const row = (location: StorageLocation, available: boolean) => (
    <Row
      icon={chosen === location ? 'radio-button-on' : 'radio-button-off'}
      title={locationName(location)}
      subtitle={available ? `${formatSize(freeSpace(location))} free` : 'Not found'}
      selected={chosen === location}
      onPress={() => choose(location)}
    />
  );

  return (
    <>
      <Group title="Save downloads to">
        {row('internal', true)}
        {row('sd', !!card)}
        {elsewhere.length > 0 && (
          <Row icon="swap-horizontal" title={moving ? 'Moving…' : `Move ${elsewhere.length} download${elsewhere.length === 1 ? '' : 's'} here`} onPress={() => offerMove(chosen)} />
        )}
      </Group>
      <Text size="xs" muted className="px-8 pt-2">
        App settings, playlists, passwords and the small thumbnails stay in internal storage. Uninstalling Yomi deletes its files on the SD card too.
      </Text>
    </>
  );
}
