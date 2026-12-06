import { File } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { naturalCompare, safeDecode } from './format';
import { readPages } from './read-pages';
import { prefsStore, type Prefs } from './store';
import type { Folder, Video } from './types';

type State = {
  status: 'loading' | 'denied' | 'ready' | 'error';
  canAskAgain: boolean;
  /** Android 14+: the user shared only some videos with Yomi. */
  limited: boolean;
  /** Why the last scan failed, to show on screen. */
  error: string;
  videos: Video[];
};

let state: State = { status: 'loading', canAskAgain: true, limited: false, error: '', videos: [] };
const listeners = new Set<() => void>();
const update = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

const sizes = new Map<string, number>();
export function fileSize(uri: string): number {
  let size = sizes.get(uri);
  if (size === undefined) {
    try {
      size = new File(uri).size ?? 0;
    } catch {
      size = 0;
    }
    sizes.set(uri, size);
  }
  return size;
}

function toVideo(a: MediaLibrary.Asset, albums: Map<string, string>): Video {
  const path = safeDecode(a.uri.replace(/^file:\/\//, ''));
  return {
    id: a.id,
    uri: a.uri,
    title: a.filename,
    folder: Platform.OS === 'ios' ? `/${albums.get(a.id) ?? 'All videos'}` : path.slice(0, path.lastIndexOf('/')),
    duration: a.duration,
    width: a.width,
    height: a.height,
    modified: a.modificationTime,
  };
}

async function scan(onProgress: (videos: Video[]) => void): Promise<Video[]> {
  const albums = new Map<string, string>();
  if (Platform.OS === 'ios') {
    // iOS has no folders; albums stand in for them.
    for (const album of await MediaLibrary.getAlbumsAsync()) {
      const page = await MediaLibrary.getAssetsAsync({ album, mediaType: 'video', first: 1000 });
      page.assets.forEach((a) => albums.set(a.id, album.title));
    }
  }
  const videos: Video[] = [];
  await readPages(
    (first, after) => MediaLibrary.getAssetsAsync({ mediaType: 'video', first, after }),
    (assets) => {
      for (const a of assets) videos.push(toVideo(a, albums));
      onProgress(videos);
    },
  );
  return videos;
}

function sameVideos(a: Video[], b: Video[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.uri !== y.uri ||
      x.title !== y.title ||
      x.folder !== y.folder ||
      x.duration !== y.duration ||
      x.width !== y.width ||
      x.height !== y.height ||
      x.modified !== y.modified
    ) {
      return false;
    }
  }
  return true;
}

const AUTO_REFRESH_COOLDOWN_MS = 30_000;
let loading: Promise<void> | null = null;
let lastScannedAt = 0;

export function refreshLibrary(ask = false): Promise<void> {
  loading ??= (async () => {
    try {
      const permission = ask
        ? await MediaLibrary.requestPermissionsAsync(false, ['video'])
        : await MediaLibrary.getPermissionsAsync(false, ['video']);
      if (!permission.granted) {
        update({ status: 'denied', canAskAgain: permission.canAskAgain, videos: [] });
        return;
      }
      update({ limited: permission.accessPrivileges === 'limited' });
      // The first scan shows videos as they are found; later ones swap the list once done.
      const first = !state.videos.length;
      let lastProgressAt = 0;
      const videos = await scan((found) => {
        if (!first || !found.length) return;
        const now = Date.now();
        if (lastProgressAt === 0 || now - lastProgressAt >= 400) {
          lastProgressAt = now;
          update({ status: 'ready', videos: found.slice() });
        }
      });
      lastScannedAt = Date.now();
      const unchanged = state.status === 'ready' && !state.error && sameVideos(state.videos, videos);
      if (!unchanged) {
        // Only drop cached sizes for videos that were removed or modified.
        const prevModified = new Map(state.videos.map((v) => [v.uri, v.modified]));
        const nextUris = new Set(videos.map((v) => v.uri));
        for (const uri of sizes.keys()) {
          if (!nextUris.has(uri)) sizes.delete(uri);
        }
        for (const v of videos) {
          const prev = prevModified.get(v.uri);
          if (prev !== undefined && prev !== v.modified) sizes.delete(v.uri);
        }
        update({ status: 'ready', error: '', videos });
      }
    } catch (error) {
      console.warn('Could not scan videos', error);
      const message = error instanceof Error ? error.message : String(error);
      // A failed refresh keeps the videos already listed.
      update(state.videos.length ? { error: message } : { status: 'error', error: message });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Android 14+: lets the user share more videos with Yomi. */
export async function chooseMoreVideos() {
  try {
    await MediaLibrary.presentPermissionsPickerAsync(['video']);
  } catch (error) {
    console.warn('Could not open the video picker', error);
  }
  await refreshLibrary();
}

export const deleteVideos = async (videos: Video[]) => {
  const done = await MediaLibrary.deleteAssetsAsync(videos.map((v) => v.id));
  if (done) await refreshLibrary();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useLibrary() {
  const current = useSyncExternalStore(subscribe, () => state);
  const excluded = prefsStore.useSelector((p) => p.excludedFolders);
  const videos = useMemo(() => {
    if (!excluded.length) return current.videos;
    const blocked = new Set(excluded);
    return current.videos.filter((v) => !blocked.has(v.folder));
  }, [current.videos, excluded]);
  return { ...current, videos, allVideos: current.videos };
}

/** Mount once: loads the library and keeps it fresh. */
export function useLibrarySync() {
  useEffect(() => {
    refreshLibrary(true);
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active' && (state.status !== 'ready' || Date.now() - lastScannedAt > AUTO_REFRESH_COOLDOWN_MS)) {
        void refreshLibrary();
      }
    });
    return () => app.remove();
  }, []);
}

export function groupFolders(videos: Video[]): Folder[] {
  const map = new Map<string, Folder>();
  for (const video of videos) {
    let folder = map.get(video.folder);
    if (!folder) {
      folder = { path: video.folder, name: video.folder.split('/').pop() || 'Storage', videos: [], duration: 0, modified: 0 };
      map.set(video.folder, folder);
    }
    folder.videos.push(video);
    folder.duration += video.duration;
    folder.modified = Math.max(folder.modified, video.modified);
  }
  return [...map.values()];
}

type SortPrefs = Pick<Prefs, 'sortBy' | 'ascending'>;

export function sortVideos(videos: Video[], { sortBy, ascending }: SortPrefs): Video[] {
  const byTitle = (a: Video, b: Video) => naturalCompare(a.title, b.title);
  const dir = ascending ? 1 : -1;
  if (sortBy === 'size') {
    const sizeMap = new Map<string, number>();
    for (const v of videos) sizeMap.set(v.uri, fileSize(v.uri));
    return [...videos].sort((a, b) => dir * ((sizeMap.get(a.uri)! - sizeMap.get(b.uri)!) || byTitle(a, b)));
  }
  const compare: Record<Exclude<SortPrefs['sortBy'], 'size'>, (a: Video, b: Video) => number> = {
    title: byTitle,
    duration: (a, b) => a.duration - b.duration || byTitle(a, b),
    path: (a, b) => naturalCompare(a.uri, b.uri),
    date: (a, b) => a.modified - b.modified || byTitle(a, b),
  };
  return [...videos].sort((a, b) => dir * compare[sortBy](a, b));
}

export function sortFolders(folders: Folder[], { sortBy, ascending }: SortPrefs): Folder[] {
  const byName = (a: Folder, b: Folder) => naturalCompare(a.name, b.name);
  const dir = ascending ? 1 : -1;
  if (sortBy === 'size') {
    const sizeMap = new Map<Folder, number>();
    for (const f of folders) {
      let sum = 0;
      for (const v of f.videos) sum += fileSize(v.uri);
      sizeMap.set(f, sum);
    }
    return [...folders].sort((a, b) => dir * ((sizeMap.get(a)! - sizeMap.get(b)!) || byName(a, b)));
  }
  const compare: Record<Exclude<SortPrefs['sortBy'], 'size'>, (a: Folder, b: Folder) => number> = {
    title: byName,
    duration: (a, b) => a.duration - b.duration || byName(a, b),
    path: (a, b) => naturalCompare(a.path, b.path),
    date: (a, b) => a.modified - b.modified || byName(a, b),
  };
  return [...folders].sort((a, b) => dir * compare[sortBy](a, b));
}

/**
 * One level of the folder tree: the child directories of `path` that contain videos, and
 * the videos directly inside it. Chains with a single child are collapsed.
 */
export function treeLevel(videos: Video[], path: string) {
  const prefix = `${path}/`;
  const direct: Video[] = [];
  const children = new Map<string, Video[]>();
  for (const v of videos) {
    if (v.folder === path) {
      direct.push(v);
      continue;
    }
    if (!v.folder.startsWith(prefix)) continue;
    const slash = v.folder.indexOf('/', prefix.length);
    const child = slash < 0 ? v.folder : v.folder.slice(0, slash);
    let bucket = children.get(child);
    if (!bucket) {
      bucket = [];
      children.set(child, bucket);
    }
    bucket.push(v);
  }
  const folders: Folder[] = [...children].map(([childPath, list]) => {
    let deepest = childPath;
    while (!list.some((v) => v.folder === deepest)) {
      const prefixLen = deepest.length + 1;
      let single: string | null = null;
      let multiple = false;
      for (const v of list) {
        const nextSlash = v.folder.indexOf('/', prefixLen);
        const seg = nextSlash < 0 ? v.folder.slice(prefixLen) : v.folder.slice(prefixLen, nextSlash);
        if (single === null) single = seg;
        else if (single !== seg) {
          multiple = true;
          break;
        }
      }
      if (multiple || single === null) break;
      deepest = `${deepest}/${single}`;
    }
    let duration = 0;
    let modified = 0;
    for (const v of list) {
      duration += v.duration;
      if (v.modified > modified) modified = v.modified;
    }
    return {
      path: deepest,
      name: deepest.split('/').pop() || deepest,
      videos: list,
      duration,
      modified,
    };
  });
  return { folders, videos: direct };
}

export function treeRoot(videos: Video[]): string {
  if (!videos.length) return '';
  let common = videos[0].folder.split('/');
  for (const v of videos) {
    const parts = v.folder.split('/');
    let i = 0;
    while (i < common.length && common[i] === parts[i]) i++;
    common = common.slice(0, i);
  }
  return common.join('/');
}
