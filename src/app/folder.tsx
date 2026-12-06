import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { LayoutButton } from '../components/layout';
import { MediaList } from '../components/media';
import { sortFolders, sortVideos, treeLevel, useLibrary } from '../lib/library';
import { prefsStore } from '../lib/store';

const openFolder = (f: { path: string }) => router.push({ pathname: '/folder', params: { path: f.path } });

export default function FolderScreen() {
  const { path = '' } = useLocalSearchParams<{ path: string }>();
  const sortBy = prefsStore.useSelector((p) => p.sortBy);
  const ascending = prefsStore.useSelector((p) => p.ascending);
  const viewMode = prefsStore.useSelector((p) => p.viewMode);
  const { videos } = useLibrary();

  const sort = useMemo(() => ({ sortBy, ascending }), [sortBy, ascending]);
  const level = useMemo(
    () => (viewMode === 'tree' ? treeLevel(videos, path) : { folders: [], videos: videos.filter((v) => v.folder === path) }),
    [videos, viewMode, path],
  );
  const folders = useMemo(() => sortFolders(level.folders, sort), [level.folders, sort]);
  const sortedVideos = useMemo(() => sortVideos(level.videos, sort), [level.videos, sort]);
  const screenOptions = useMemo(
    () => ({ title: path.split('/').pop() || 'Folder', headerRight: () => <LayoutButton area="folder" /> }),
    [path],
  );

  return (
    <>
      <Stack.Screen options={screenOptions} />
      <MediaList
        area="folder"
        folders={folders}
        videos={sortedVideos}
        onOpenFolder={openFolder}
      />
    </>
  );
}
