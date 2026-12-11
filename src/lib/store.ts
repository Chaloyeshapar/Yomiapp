import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type {
  Connection, ContentScale, DoubleTap, HistoryEntry, LoopMode, OrientationMode, PlaybackState,
  DownloadJob, PlayItem, Playlist, R2Connection, R2Download, Reminder, SortBy, ViewMode,
} from './types';

export const defaultPrefs = {
  // Appearance
  theme: 'system' as 'system' | 'light' | 'dark',
  /** 'hand' draws icons by hand; 'classic' is the original outline set. */
  iconStyle: 'hand' as 'hand' | 'classic',
  liquidGlass: false,
  /** Set once the blur has been switched off on phones that saved it as on. */
  glassReset: false,
  showPlaylists: false,
  folderColors: {} as Record<string, string>,
  // Player buttons
  controlSize: 1,
  controlOpacity: 1,
  controlBackground: 0.55,
  hiddenButtons: [] as string[],
  /** Set once the exact-alarm explanation has been shown (Reminders). */
  exactAlarmAsked: false,
  // Media library
  viewMode: 'folders' as ViewMode,
  grid: false,
  /** Per-screen 'list' or 'grid'; a screen without an entry follows `grid`. */
  layouts: {} as Record<string, string>,
  sortBy: 'title' as SortBy,
  ascending: true,
  showThumbnail: true,
  showDuration: true,
  showExtension: false,
  showPath: true,
  showResolution: false,
  showSize: false,
  showProgress: true,
  markLastPlayed: true,
  newDays: 7,
  excludedFolders: [] as string[],
  historyPaused: false,
  // Player
  resume: true,
  autoplay: true,
  autoPip: true,
  backgroundPlay: false,
  showMediaNotification: true,
  loop: 'off' as LoopMode,
  shuffle: false,
  speed: 1,
  orientation: 'video' as OrientationMode,
  scale: 'fit' as ContentScale,
  controlsTimeout: 4,
  showRemaining: false,
  rememberSelections: true,
  rememberBrightness: false,
  brightness: 0.5,
  // Gestures
  seekGesture: true,
  seekSensitivity: 0.5,
  volumeGesture: true,
  volumeSensitivity: 0.5,
  brightnessGesture: true,
  brightnessSensitivity: 0.5,
  zoomGesture: true,
  panGesture: false,
  doubleTap: 'both' as DoubleTap,
  seekIncrement: 10,
  holdToSpeed: true,
  longPressSpeed: 2,
  // Network downloads
  /** 'tab' shows Downloads in the bottom bar; 'home' hides the tab and keeps its Videos-header shortcut. */
  downloadsButton: 'tab',
  r2DownloadsToGallery: false,
  /** Progress, size, time left and speed in the phone's notification area. */
  downloadNotification: true,
  /** Maximum data used to create one cached R2 thumbnail, in KB. */
  thumbnailMaxKB: 500,
  /** Target width of cached R2 thumbnails, in pixels. */
  thumbnailWidth: 160,
  /** JPEG compression quality for cached R2 thumbnails, from 10 to 90. */
  thumbnailQuality: 30,
  /** 'internal' or 'sd': where downloads and saved thumbnails go. */
  storageLocation: 'internal',
  r2Thumbnails: false,
  // True once the user has chosen for themselves.
  r2ThumbnailsConfigured: false,
  // Audio and subtitles
  audioLanguage: '',
  subtitleLanguage: '',
  subtitleSize: 20,
  subtitleBold: true,
  subtitleBackground: false,
  subtitleOffset: 0,
};
export type Prefs = typeof defaultPrefs;

const stores: { hydrate: () => Promise<void>; flush: () => void }[] = [];
let inBackground = false;

/**
 * Android pauses timers while the app is in the background, so a delayed write would never
 * happen there. Pending changes are written on the way out, and later ones at once.
 */
export function setStoresInBackground(background: boolean) {
  inBackground = background;
  if (background) stores.forEach((store) => store.flush());
}

/** `immediate` is for records that must survive the app being closed at any moment. */
function createStore<T>(key: string, initial: T, { immediate = false } = {}) {
  let value = initial;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const get = () => value;
  const set = (next: T | ((current: T) => T)) => {
    const resolved = typeof next === 'function' ? (next as (current: T) => T)(value) : next;
    if (Object.is(resolved, value)) return;
    value = resolved;
    emit();
    persistSoon();
  };
  // Writes are batched: playback position changes every few seconds and
  // serialising the whole map each time costs more than it saves.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
  };
  const persistSoon = () => {
    if (immediate || inBackground) return write();
    if (timer) clearTimeout(timer);
    timer = setTimeout(write, 400);
  };
  const store = {
    get,
    set,
    subscribe,
    /** Writes a change that is still waiting. */
    flush() {
      if (timer) write();
    },
    /** Persist a complete replacement before publishing it to subscribers. */
    async replace(next: T) {
      await AsyncStorage.setItem(key, JSON.stringify(next));
      value = next;
      emit();
    },
    use: () => useSyncExternalStore(subscribe, get),
    /** Re-render only when the selected part changes (compare by ===). */
    useSelector: <S,>(select: (state: T) => S): S => useSyncExternalStore(subscribe, () => select(value)),
    async hydrate() {
      try {
        const saved = await AsyncStorage.getItem(key);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        // Merge objects so settings added in later versions keep their defaults.
        value = Array.isArray(initial) ? parsed : ({ ...initial, ...parsed } as T);
        // Thumbnails use data, so they stay off unless the user chose them.
        if (key === 'yomi.prefs' && !parsed.r2ThumbnailsConfigured) value = { ...value, r2Thumbnails: false };
        // Live blur redraws the whole screen every frame, which is what made the app crawl.
        // It goes off once; anyone who wants it can turn it back on in Settings.
        if (key === 'yomi.prefs' && !parsed.glassReset) {
          value = { ...value, liquidGlass: false, glassReset: true } as T;
          persistSoon();
        }
        emit();
      } catch {
        // A corrupt entry falls back to the default.
      }
    },
  };
  stores.push(store);
  return store;
}

export const prefsStore = createStore<Prefs>('yomi.prefs', defaultPrefs);
export const playbackStore = createStore<Record<string, PlaybackState>>('yomi.playback', {});
export const historyStore = createStore<HistoryEntry[]>('yomi.history', []);
export const playlistStore = createStore<Playlist[]>('yomi.playlists', []);
export const searchStore = createStore<string[]>('yomi.searches', []);
export const connectionStore = createStore<Connection[]>('yomi.connections', []);
export const r2Store = createStore<R2Connection[]>('yomi.r2.connections', []);
export const r2DownloadsStore = createStore<R2Download[]>('yomi.r2.downloads', [], { immediate: true });

export const remindersStore = createStore<Reminder[]>('yomi.reminders', [], { immediate: true });

export const downloadJobsStore = createStore<DownloadJob[]>('yomi.r2.jobs', [], { immediate: true });

export const hydrateStores = () => Promise.all(stores.map((s) => s.hydrate()));

export const setPrefs = (patch: Partial<Prefs>) =>
  prefsStore.set((p) => ({
    ...p,
    ...patch,
    ...(Object.prototype.hasOwnProperty.call(patch, 'r2Thumbnails') ? { r2ThumbnailsConfigured: true } : {}),
  }));

export function savePlayback(uri: string, patch: Partial<PlaybackState>) {
  playbackStore.set((all) => ({
    ...all,
    [uri]: { ...(all[uri] ?? { position: 0, duration: 0, lastPlayed: 0 }), ...patch },
  }));
}

export function addToHistory(item: PlayItem) {
  if (prefsStore.get().historyPaused) return;
  // Headers hold credentials, so they never go into plain storage.
  const { uri, title, duration, size } = item;
  historyStore.set((list) =>
    [{ uri, title, duration, size, playedAt: Date.now() }, ...list.filter((e) => e.uri !== uri)].slice(0, 200),
  );
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const stored = ({ uri, title, duration }: PlayItem): PlayItem => ({ uri, title, duration });

export function createPlaylist(name: string, items: PlayItem[] = []) {
  playlistStore.set((list) => [...list, { id: newId(), name, items: items.map(stored) }]);
}

export function addToPlaylist(id: string, items: PlayItem[]) {
  playlistStore.set((list) =>
    list.map((p) =>
      p.id === id
        ? { ...p, items: [...p.items, ...items.filter((i) => !p.items.some((x) => x.uri === i.uri)).map(stored)] }
        : p,
    ),
  );
}

/** Moves saved progress, history and playlist entries when a network file is renamed. */
export function renameItem(from: string, to: string, title: string) {
  playbackStore.set((all) => {
    if (!all[from]) return all;
    const { [from]: state, ...rest } = all;
    return { ...rest, [to]: state };
  });
  const move = <T extends PlayItem>(item: T): T => (item.uri === from ? { ...item, uri: to, title } : item);
  historyStore.set((list) => list.map(move));
  playlistStore.set((list) => list.map((p) => ({ ...p, items: p.items.map(move) })));
}

export const forgetHistory = (matches: (uri: string) => boolean) =>
  historyStore.set((list) => list.filter((entry) => !matches(entry.uri)));
