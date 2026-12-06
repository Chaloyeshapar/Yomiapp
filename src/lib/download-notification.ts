/**
 * Mirrors the download queue in Android's notification area: file name, size, what is left
 * and the speed. While a download runs, a small service keeps the app alive so it carries
 * on when Yomi is left. Nothing here writes to disk.
 */
import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

import { downloadNotificationText } from './download-notification-text';
import { downloadProgressSnapshot, subscribeDownloadProgress } from './downloads';
import { downloadJobsStore, prefsStore, r2DownloadsStore } from './store';

type Native = {
  showDownload(title: string, text: string, big: string, percent: number): void;
  clearDownload(): void;
  showDownloadResult(title: string, text: string): void;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('YomiStorage') : null;
/** A notification at most this often: the native progress callback is much faster. */
const INTERVAL_MS = 1000;

let started = false;
let showing = false;
let asked = false;
let lastRun = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Downloads seen running, so their end can be reported. */
const seen = new Map<string, { name: string; storageId: string; key: string; since: number }>();

async function allowNotifications() {
  if (asked || Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  asked = true;
  try {
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as never);
  } catch {
    // Without it the download still works, just without a notification.
  }
}

function stop() {
  if (!showing) return;
  showing = false;
  try {
    native?.clearDownload();
  } catch {
    // The notice is only a convenience.
  }
}

function update() {
  lastRun = Date.now();
  if (!native || !prefsStore.get().downloadNotification) {
    stop();
    return;
  }
  try {
    const jobs = downloadJobsStore.get();
    const downloads = r2DownloadsStore.get();

    // Report downloads that have ended since the last update.
    for (const [uri, info] of [...seen]) {
      const job = jobs.find((item) => item.uri === uri);
      if (job?.status === 'failed') {
        native.showDownloadResult('Download failed', `${info.name}${job.error ? ` · ${job.error}` : ''}`);
        seen.delete(uri);
      } else if (!job) {
        if (downloads.some((item) => item.storageId === info.storageId && item.key === info.key && item.downloadedAt >= info.since)) {
          native.showDownloadResult('Download complete', info.name);
        }
        // Not in the finished list either: it was cancelled.
        seen.delete(uri);
      } else if (job.status === 'paused') {
        seen.delete(uri);
      }
    }

    const active = jobs.find((item) => item.status === 'active');
    if (!active) {
      stop();
      return;
    }
    if (!seen.has(active.uri)) seen.set(active.uri, { name: active.name, storageId: active.storageId, key: active.key, since: Date.now() - 1000 });
    if (!showing) void allowNotifications();

    const metrics = downloadProgressSnapshot()[active.uri];
    const waiting = jobs.filter((item) => item.status === 'queued').length;
    const { title, text, big, percent } = downloadNotificationText(
      active, metrics?.bytes ?? 0, metrics?.bytesPerSecond ?? 0, metrics?.secondsRemaining ?? null, waiting, metrics?.stalled ?? false,
    );
    native.showDownload(title, text, big, percent);
    showing = true;
  } catch {
    // Never let a notification problem touch a download.
  }
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    update();
  }, Math.max(0, INTERVAL_MS - (Date.now() - lastRun)));
}

export function startDownloadNotifications() {
  if (started || !native) return;
  started = true;
  subscribeDownloadProgress(schedule);
  downloadJobsStore.subscribe(schedule);
  prefsStore.subscribe(schedule);
  schedule();
}
