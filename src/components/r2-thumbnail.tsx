import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useR2Thumbnail } from '../lib/r2-thumbnails';
import type { R2ListedObject } from '../lib/r2-utils';
import { downloadJobsStore, prefsStore } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { radius, useColors } from '../theme';
import { Icon } from './ui';

/** `grid` fills the width of its card; otherwise it is the small picture of a list row. */
export function R2Thumbnail({ storageId, object, saved, grid }: { storageId: string; object: R2ListedObject; saved: boolean; grid?: boolean }) {
  const colors = useColors();
  const r2Thumbnails = prefsStore.useSelector((p) => p.r2Thumbnails);
  // Making pictures fetches and decodes video frames: it waits while a download needs the phone's effort.
  const downloading = downloadJobsStore.useSelector((jobs) => jobs.some((job) => job.status === 'active'));
  const picture = useR2Thumbnail(storageId, object, r2Thumbnails, useIsFocused() && !downloading);

  return (
    <View style={[styles.frame, grid ? styles.grid : styles.list, { backgroundColor: colors.fill, borderColor: colors.border }]}>
      {picture ? (
        <Image source={picture} contentFit="cover" recyclingKey={picture} transition={uiConfig.thumbnailTransitionMs} style={StyleSheet.absoluteFill} />
      ) : (
        <Icon name="film" size={grid ? 32 : 22} color={colors.muted} />
      )}
      {saved && (
        <View style={[styles.saved, { backgroundColor: colors.success }]}>
          <Icon name="checkmark" size={11} color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  list: { width: 88, height: 52 },
  grid: { width: '100%', aspectRatio: 16 / 10 },
  saved: { position: 'absolute', right: 3, bottom: 3, padding: 2, borderRadius: radius.full },
});
