export type PlayItem = {
  uri: string;
  title: string;
  duration?: number;
  headers?: Record<string, string>;
  /** Subtitle file that sits next to a network video. */
  subtitleUri?: string;
  /** Size in R2 when picked from a bucket listing, to spot an outdated offline copy. */
  size?: number;
};

export type Video = PlayItem & {
  id: string;
  folder: string;
  duration: number;
  width: number;
  height: number;
  modified: number;
};

export type Folder = {
  path: string;
  name: string;
  videos: Video[];
  duration: number;
  modified: number;
};

export type PlaybackState = {
  position: number;
  duration: number;
  lastPlayed: number;
  speed?: number;
  audioId?: string;
  /** 'off', 'external' or an embedded track key. */
  subtitle?: string;
  externalSubtitle?: { uri: string; name: string };
  subtitleDelay?: number;
};

export type HistoryEntry = PlayItem & { playedAt: number };
export type Playlist = { id: string; name: string; items: PlayItem[] };
export type Connection = { id: string; name: string; url: string; username: string };
export type R2Connection = { id: string; name: string; accountId: string; bucket: string };
export type R2Download = {
  id: string;
  storageId: string;
  storageName: string;
  key: string;
  name: string;
  uri: string;
  size: number;
  downloadedAt: number;
  galleryAssetId?: string;
};

/** A download that has not finished. Its partial file is deleted when it is cancelled. */
export type DownloadJob = {
  /** r2:// address of the video. */
  uri: string;
  storageId: string;
  storageName: string;
  key: string;
  name: string;
  size: number;
  /** The `.part` file being written. */
  fileUri: string;
  status: 'queued' | 'active' | 'paused' | 'failed';
  error?: string;
};

export type SortBy = 'title' | 'duration' | 'path' | 'size' | 'date';
export type ViewMode = 'folders' | 'tree' | 'videos';
export type ContentScale = 'fit' | 'stretch' | 'crop' | 'original';
export type LoopMode = 'off' | 'one' | 'all';
export type OrientationMode = 'auto' | 'video' | 'landscape' | 'portrait';
export type DoubleTap = 'both' | 'seek' | 'playPause' | 'none';

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

/** A reminder made inside Yomi. `at` is when it first goes off, as a timestamp in milliseconds. */
export type Reminder = {
  id: string;
  title: string;
  note?: string;
  at: number;
  repeat: Repeat;
  /** A one-off reminder that has been ticked off. */
  done?: boolean;
  /** For a repeating reminder: the occurrence that was ticked off last. */
  lastDone?: number;
};
