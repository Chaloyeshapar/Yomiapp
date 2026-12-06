import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';

import { LayoutButton } from '../../components/layout';
import { Image } from 'expo-image';
import { MediaList } from '../../components/media';
import { QuickSettings } from '../../components/quick-settings';
import { TAB_BAR_HEIGHT } from '../../components/tab-bar';
import { Button, Empty, Fab, IconButton, Row } from '../../components/ui';
import { chooseMoreVideos, groupFolders, refreshLibrary, sortFolders, sortVideos, treeLevel, treeRoot, useLibrary } from '../../lib/library';
import { play } from '../../lib/play';
import { downloadJobsStore, historyStore, playbackStore, prefsStore, setPrefs } from '../../lib/store';
import type { SortBy, Video } from '../../lib/types';
import { useColors } from '../../theme';

const openFolder = (f: { path: string }) => router.push({ pathname: '/folder', params: { path: f.path } });
const ICON_SIZE = 20;
const renderHeaderLogo = () => (
  <View style={{ marginLeft: 16 }}>
    <Image source={require('../../../assets/images/logo.png')} style={{ width: 34, height: 34, borderRadius: 8 }} />
  </View>
);

function HeaderActions({ onOpenSettings }: { onOpenSettings: () => void }) {
  const downloading = downloadJobsStore.useSelector((jobs) => jobs.length > 0);
  return (
    <View style={{ flexDirection: 'row', paddingRight: 4 }}>
      <IconButton
        size={ICON_SIZE}
        icon={downloading ? 'arrow-down-circle' : 'download-outline'}
        label={downloading ? 'Downloads, unfinished downloads waiting' : 'Downloads'}
        onPress={() => router.navigate('/downloads')}
      />
      <IconButton size={ICON_SIZE} icon="search" label="Search" onPress={() => router.push('/search')} />
      <LayoutButton area="home" size={ICON_SIZE} />
      <IconButton size={ICON_SIZE} icon="options-outline" label="Quick settings" onPress={onOpenSettings} />
      <IconButton size={ICON_SIZE} icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
    </View>
  );
}

function ResumeFab({ videos, sortBy, ascending }: { videos: Video[]; sortBy: SortBy; ascending: boolean }) {
  const history = historyStore.use();
  const recentUri = playbackStore.useSelector((all) => {
    let uri = '';
    let at = -1;
    for (const e of history) {
      const t = all[e.uri]?.lastPlayed ?? 0;
      if (t > at) { at = t; uri = e.uri; }
    }
    return uri;
  });
  const recent = useMemo(() => history.find((e) => e.uri === recentUri), [history, recentUri]);
  if (!recent) return null;

  const resume = () => {
    const index = videos.findIndex((v) => v.uri === recent.uri);
    if (index < 0) return play([recent]);
    const siblings = sortVideos(videos.filter((v) => v.folder === videos[index].folder), { sortBy, ascending });
    play(siblings, siblings.findIndex((v) => v.uri === recent.uri));
  };

  return <Fab bottom={TAB_BAR_HEIGHT + 20} icon="play" label="Resume last video" onPress={resume} />;
}

export default function VideosScreen() {
  const colors = useColors();
  const sortBy = prefsStore.useSelector((p) => p.sortBy);
  const ascending = prefsStore.useSelector((p) => p.ascending);
  const viewMode = prefsStore.useSelector((p) => p.viewMode);
  const { status, videos, allVideos, canAskAgain, limited, error } = useLibrary();
  const [settings, setSettings] = useState(false);

  const sort = useMemo(() => ({ sortBy, ascending }), [sortBy, ascending]);
  const sorted = useMemo(() => (viewMode === 'videos' ? sortVideos(videos, sort) : []), [videos, sort, viewMode]);
  const level = useMemo(
    () => (viewMode === 'videos' ? { folders: [], videos: [] as Video[] } : viewMode === 'tree' ? treeLevel(videos, treeRoot(videos)) : { folders: groupFolders(videos), videos: [] as Video[] }),
    [videos, viewMode],
  );
  const levelFolders = useMemo(() => sortFolders(level.folders, sort), [level, sort]);
  const levelVideos = useMemo(() => sortVideos(level.videos, sort), [level, sort]);

  const openSettings = useCallback(() => setSettings(true), []);
  const headerRight = useCallback(() => <HeaderActions onOpenSettings={openSettings} />, [openSettings]);
  const screenOptions = useMemo(() => ({
    title: 'Yomi',
    headerLeft: renderHeaderLogo,
    headerRight,
  }), [headerRight]);

  let content;
  if (status === 'loading') content = <ActivityIndicator style={{ flex: 1 }} color={colors.text} />;
  else if (status === 'denied')
    content = (
      <Empty icon="lock-closed" title="Allow access to your videos" detail="Yomi only reads videos, to list and play them.">
        <Button label={canAskAgain ? 'Allow access' : 'Open settings'} onPress={() => (canAskAgain ? refreshLibrary(true) : Linking.openSettings())} />
      </Empty>
    );
  else if (status === 'error')
    content = (
      <Empty icon="alert-circle-outline" title="Could not read your videos" detail={error}>
        <Button label="Try again" onPress={() => refreshLibrary(true)} />
      </Empty>
    );
  else if (!videos.length && allVideos.length)
    content = (
      <Empty icon="eye-off-outline" title="All video folders are hidden">
        <Button label="Show all folders" onPress={() => setPrefs({ excludedFolders: [] })} />
      </Empty>
    );
  else if (!videos.length)
    content = (
      <Empty icon="film-outline" title="No videos found"
        detail={limited ? 'Yomi can only see the videos you picked for it.' : error || 'Videos on your phone and SD card appear here. Downloaded videos are under Downloads.'}>
        {limited && <Button label="Allow more videos" onPress={() => void chooseMoreVideos()} />}
        <Button label="Scan again" quiet={limited} onPress={() => void refreshLibrary(true)} />
        <Button label="Open app settings" quiet onPress={() => void Linking.openSettings()} />
      </Empty>
    );
  else if (viewMode === 'videos') content = <MediaList area="home" videos={sorted} bottomSpace={180} />;
  else content = <MediaList area="home" bottomSpace={180} folders={levelFolders} videos={levelVideos} onOpenFolder={openFolder} />;

  return (
    <View style={{ flex: 1 }}>
      <Tabs.Screen options={screenOptions} />
      {limited && videos.length > 0 && (
        <Row icon="eye" iconColor="#FF9F0A" title="Showing only the videos you picked" subtitle="Tap to allow more" onPress={() => void chooseMoreVideos()} />
      )}
      {content}
      <ResumeFab videos={videos} sortBy={sortBy} ascending={ascending} />
      <QuickSettings visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}
