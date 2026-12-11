/**
 * The download queue. One video downloads at a time; it can be paused, resumed from where
 * it stopped, or cancelled, which deletes the partial file. Unfinished downloads survive
 * closing the app and wait, paused, until the user resumes them.
 */
import { Directory, DownloadTask, File } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { showAlert } from './dialog';
import { safeDecode } from './format';
import { sampleDownloadProgress, type DownloadProgress } from './download-progress';
import { emitDownloadEvent } from './download-events';
import { lockSharedDrive, sharedDriveIsUnlocked, sharedDriveSecondsLeft, unlockSharedDrive } from './shared-drive';
import { presignR2Url } from './r2';
import { r2Credentials } from './r2-library';
import { baseName, BUILTIN_R2_ID, localFileName, r2Uri, type R2ListedObject } from './r2-utils';
import { addToSdGallery, downloadDirectory, freeSpace, locationOf, presentLocations, sdCard, type StorageLocation } from './storage';
import { downloadJobsStore, newId, playbackStore, prefsStore, r2DownloadsStore, renameItem } from './store';
import type { DownloadJob, R2Connection, R2Download } from './types';

/** Space left free on the storage being written to. */
const SPARE = 50_000_000;
/** Longest a link for a shared video is signed for, in seconds. */
const LINK_LIFE_S = 12 * 60 * 60;

/* Live progress stays in memory, so frequent native callbacks never write to disk. */
let received: Record<string, number> = {};
let progress: Record<string, DownloadProgress> = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const notify = () => listeners.forEach((listener) => listener());

function setDownloadProgress(uri: string, bytes: number, totalBytes: number, reset = false) {
  const sample = sampleDownloadProgress(reset ? null : progress[uri] ?? null, bytes, totalBytes);
  progress = { ...progress, [uri]: sample };
  received = { ...received, [uri]: sample.bytes };
  // Nobody is looking at the screens while Yomi is in the background: redrawing them would only
  // cost battery. The notification still hears about it through the event below.
  if (AppState.currentState === 'active') notify();

  const job = findJob(uri);
  if (job?.status === 'active') emitDownloadEvent({ type: 'progress', job, metrics: sample });
}

function clearDownloadProgress(uri: string) {
  const nextReceived = { ...received };
  const nextProgress = { ...progress };
  delete nextReceived[uri];
  delete nextProgress[uri];
  received = nextReceived;
  progress = nextProgress;
  notify();
}

// Back on screen: draw what happened meanwhile.
AppState.addEventListener('change', (state) => {
  if (state === 'active') notify();
});

/** How often progress is read: every second on screen, less often when only the notification shows it. */
const sampleGap = () => (AppState.currentState === 'active' ? 1000 : 3000);

export const subscribeDownloadProgress = subscribe;
export const downloadProgressSnapshot = () => progress;
export const useReceivedBytes = () => useSyncExternalStore(subscribe, () => received);
let lastPercents: Record<string, number> = {};
function percentsSnapshot() {
  const next: Record<string, number> = {};
  for (const job of downloadJobsStore.get()) next[job.uri] = percentOf(job, received[job.uri]);
  const keys = Object.keys(next);
  // The same object while no whole percent changed, so screens redraw only when something visible does.
  if (keys.length === Object.keys(lastPercents).length && keys.every((k) => lastPercents[k] === next[k])) return lastPercents;
  lastPercents = next;
  return next;
}
const subscribePercents = (listener: () => void) => {
  const off = subscribe(listener);
  const offJobs = downloadJobsStore.subscribe(listener);
  return () => { off(); offJobs(); };
};
/** Whole-percent progress of every job; changes only when a percentage does. */
export const useDownloadPercents = () => useSyncExternalStore(subscribePercents, percentsSnapshot);
export const useDownloadProgress = () => useSyncExternalStore(subscribe, () => progress);

export const percentOf = (job: DownloadJob, bytes = 0) => (job.size > 0 ? Math.min(100, Math.floor((bytes / job.size) * 100)) : 0);

const findJob = (uri: string) => downloadJobsStore.get().find((job) => job.uri === uri);
const setJob = (uri: string, patch: Partial<DownloadJob>) =>
  downloadJobsStore.set((list) => list.map((job) => (job.uri === uri ? { ...job, ...patch } : job)));

/** The file name inside a saved address. */
const nameOf = (uri: string) => safeDecode(uri.slice(uri.lastIndexOf('/') + 1));

/** Files are made through their folder: on an SD card nothing else is allowed to. */
function createEmpty(directory: Directory, name: string) {
  const file = new File(directory, name);
  if (!file.exists) directory.createFile(name, null);
}

// Native errors can quote the signed link, which should not end up on screen or in screenshots.
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/https:\/\/\S+/g, 'R2');

/*
 * Shared storage locks when its screen closes. A signed link for one video is kept in
 * memory, never saved, so its download can carry on or resume until the app is closed.
 */
const links = new Map<string, { url: string; until: number }>();
const LOCKED = 'Enter the shared storage password to continue.';

async function linkFor(job: DownloadJob): Promise<string> {
  if (job.storageId !== BUILTIN_R2_ID) return presignR2Url(await r2Credentials(job.storageId), job.key);
  if (sharedDriveIsUnlocked()) {
    const life = Math.max(1, Math.min(LINK_LIFE_S, sharedDriveSecondsLeft()));
    links.set(job.uri, { url: presignR2Url(await r2Credentials(job.storageId), job.key, life), until: Date.now() + life * 1000 });
  }
  const link = links.get(job.uri);
  if (!link || link.until <= Date.now()) throw new Error(LOCKED);
  return link.url;
}

export const needsPassword = (job: DownloadJob) =>
  job.storageId === BUILTIN_R2_ID && (links.get(job.uri)?.until ?? 0) <= Date.now();

/** From the Downloads screen: signs links for the unfinished shared videos, then locks again. */
export async function unlockSharedDownload(password: string, uri: string) {
  await unlockSharedDrive(password);
  try {
    for (const job of downloadJobsStore.get().filter((item) => item.storageId === BUILTIN_R2_ID)) await linkFor(job);
  } finally {
    lockSharedDrive();
  }
  resumeDownload(uri);
}

let current: { uri: string; stop: () => void } | null = null;

function pump() {
  if (current) return;
  const next = downloadJobsStore.get().find((job) => job.status === 'queued');
  if (next) void run(next);
}

/** Bytes really in the file. The reported count is used only if the file cannot be read. */
function onDisk(part: File, reported: number): number {
  try {
    const size = part.exists ? part.size : 0;
    return size > 0 ? size : reported;
  } catch {
    return reported;
  }
}

async function run(job: DownloadJob) {
  const { uri } = job;
  let stopped = false;
  let cancelTask = () => {};
  let abort: (error: Error) => void = () => {};
  // The native promise may never settle after a cancel, so stopping has its own.
  const aborted = new Promise<never>((_, reject) => {
    abort = reject;
  });
  aborted.catch(() => {});
  const handle = {
    uri,
    stop: () => {
      stopped = true;
      cancelTask();
      abort(new Error('stopped'));
    },
  };
  current = handle;
  setJob(uri, { status: 'active', error: undefined });
  emitDownloadEvent({ type: 'started', job: findJob(uri) ?? { ...job, status: 'active', error: undefined } });

  try {
    const location = locationOf(job.fileUri);
    if (location === 'sd' && !sdCard()) throw new Error('The SD card is not available.');
    const part = new File(job.fileUri);
    if (location === 'internal') part.parentDirectory.create({ idempotent: true, intermediates: true });
    if (part.exists && part.size > job.size) part.delete();
    const have = part.exists ? part.size : 0;
    setDownloadProgress(uri, have, job.size, true);

    if (!part.exists || have < job.size) {
      // The gallery copy is made on the phone and needs its own room.
      if (freeSpace(location) < job.size - have + SPARE) throw new Error('There is not enough free space.');
      const url = await linkFor(job);
      if (stopped) return;
      createEmpty(part.parentDirectory, nameOf(job.fileUri));
      let reported = have;
      let sampledAt = 0;
      let transferring = true;
      // Reads what is really on disk: the file never lies.
      const sample = () => {
        if (stopped || !transferring) return;
        sampledAt = Date.now();
        setDownloadProgress(uri, onDisk(part, reported), job.size);
      };
      const options = {
        // Called many times a second, so it samples at most once a second. It has to sample here:
        // Android pauses timers while Yomi is in the background, but these events keep coming.
        onProgress: ({ bytesWritten }: { bytesWritten: number }) => {
          reported = bytesWritten;
          if (Date.now() - sampledAt >= sampleGap()) sample();
        },
      };
      // The resume point is simply how much of the file is already on disk.
      const task = have > 0
        ? DownloadTask.fromSavable({ url, fileUri: part.uri, isDirectory: false, resumeData: String(have) }, options)
        : File.createDownloadTask(url, part, options);
      cancelTask = () => task.cancel();
      // A stalled connection sends no events. This tick lets it show as stalled
      // instead of freezing the last speed on screen.
      const tick = setInterval(() => {
        if (Date.now() - sampledAt >= sampleGap()) sample();
      }, 1000);
      try {
        await Promise.race([have > 0 ? task.resumeAsync() : task.downloadAsync(), aborted]);
      } finally {
        transferring = false;
        clearInterval(tick);
      }
      cancelTask = () => {};
    }
    if (stopped) return;
    await finish(job);
  } catch (error) {
    if (stopped) return;
    const message = reason(error);
    // A refused link is no use again.
    const unauthorized = /HTTP 40[13]|status(?:Code)?[=: ]+40[13]/i.test(message);
    if (unauthorized) { links.delete(uri); if (job.storageId === BUILTIN_R2_ID) lockSharedDrive(); }
    if (message === LOCKED || unauthorized) {
      setJob(uri, { status: 'paused', error: LOCKED });
      emitDownloadEvent({ type: 'paused', uri });
    } else {
      const failedJob = { ...job, status: 'failed' as const, error: message };
      setJob(uri, { status: 'failed', error: message });
      emitDownloadEvent({ type: 'failed', job: failedJob, error: message });
      showAlert(`Could not download "${job.name}"`, message);
    }
  } finally {
    if (current === handle) current = null;
    pump();
  }
}

async function finish(job: DownloadJob) {
  const part = new File(job.fileUri);
  if (!part.exists || part.size !== job.size) {
    if (part.exists) part.delete();
    throw new Error('The download is incomplete. Try again.');
  }
  const directory = part.parentDirectory;
  const fileName = nameOf(job.fileUri).replace(/\.part$/, '');
  part.rename(fileName);
  const file = new File(directory, fileName);

  const download: R2Download = {
    id: newId(), storageId: job.storageId, storageName: job.storageName, key: job.key, name: job.name,
    uri: file.uri, size: job.size, downloadedAt: Date.now(),
  };
  const replaced = (item: R2Download) => item.storageId === job.storageId && item.key === job.key;
  for (const old of r2DownloadsStore.get().filter(replaced)) {
    try {
      const oldFile = new File(old.uri);
      if (oldFile.exists) oldFile.delete();
    } catch {
      // An orphaned file only costs space.
    }
  }
  // Recorded before the gallery copy, so closing the app cannot strand the file.
  r2DownloadsStore.set((list) => [download, ...list.filter((item) => !replaced(item))]);
  downloadJobsStore.set((list) => list.filter((item) => item.uri !== job.uri));
  clearDownloadProgress(job.uri);
  links.delete(job.uri);
  emitDownloadEvent({ type: 'completed', job, download });

  if (!prefsStore.get().r2DownloadsToGallery) return;
  const onSd = locationOf(file.uri) === 'sd';
  // Not awaited: the permission question must not hold up the next download.
  void (async () => {
    try {
      // The Gallery copy goes to the same storage the download is on, never to the phone by surprise.
      const where = onSd ? 'SD card' : 'phone';
      if (freeSpace(onSd ? 'sd' : 'internal') < job.size + SPARE) throw new Error(`There is not enough free space on the ${where}.`);
      let galleryAssetId: string;
      if (onSd) {
        galleryAssetId = await addToSdGallery(file.uri, job.name);
      } else {
        const permission = await requestPermissionsAsync(true, ['video']);
        if (!permission.granted) throw new Error('Gallery permission was not granted.');
        galleryAssetId = (await Asset.create(file.uri)).id;
      }
      r2DownloadsStore.set((list) => list.map((item) => (item.id === download.id ? { ...item, galleryAssetId } : item)));
    } catch (error) {
      showAlert('Saved only in Yomi', `"${job.name}" is available offline, but was not added to the Gallery. ${reason(error)}`);
    }
  })();
}

/** Adds a video to the queue, or resumes it if it is already there. */
export async function downloadVideo(storage: R2Connection, object: R2ListedObject) {
  const uri = r2Uri(storage.id, object.key);
  const existing = findJob(uri);
  // A file replaced in R2 since the download began starts again.
  if (existing && existing.size === object.size) {
    // Sign while shared storage is open, in case this one has to wait its turn.
    if (storage.id === BUILTIN_R2_ID) await linkFor(existing).catch(() => {});
    return resumeDownload(uri);
  }
  if (existing) cancelDownload(uri);

  try {
    const directory = downloadDirectory();
    const job: DownloadJob = {
      uri, storageId: storage.id, storageName: storage.name, key: object.key, name: baseName(object.key),
      size: object.size, fileUri: new File(directory, `${newId()}-${localFileName(object.key)}.part`).uri, status: 'queued',
    };
    // Sign now, while shared storage is still open.
    if (storage.id === BUILTIN_R2_ID) await linkFor(job);
    if (findJob(uri)) return;
    downloadJobsStore.set((list) => [...list, job]);
    pump();
  } catch (error) {
    showAlert(`Could not download "${baseName(object.key)}"`, reason(error));
  }
}

export function pauseDownload(uri: string) {
  const job = findJob(uri);
  if (!job || (job.status !== 'active' && job.status !== 'queued')) return;
  setJob(uri, { status: 'paused' });
  emitDownloadEvent({ type: 'paused', uri });
  if (current?.uri === uri) current.stop();
}

export function resumeDownload(uri: string) {
  const job = findJob(uri);
  if (!job || job.status === 'active') return;
  setJob(uri, { status: 'queued', error: undefined });
  pump();
}

function deleteFile(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Swept on the next start.
  }
}

/** Stops the download and deletes what was received. */
export function cancelDownload(uri: string) {
  const job = findJob(uri);
  if (!job) return;
  downloadJobsStore.set((list) => list.filter((item) => item.uri !== uri));
  emitDownloadEvent({ type: 'cancelled', uri });
  if (current?.uri === uri) current.stop();
  links.delete(uri);
  clearDownloadProgress(uri);
  deleteFile(job.fileUri);
  // The native writer can still be closing; make sure nothing is left behind.
  setTimeout(() => deleteFile(job.fileUri), 1500);
}

export function cancelStorageDownloads(storageId: string) {
  for (const job of downloadJobsStore.get().filter((item) => item.storageId === storageId)) cancelDownload(job.uri);
}

/** Copies finished downloads to another storage, removing each original once its copy is complete. */
export async function moveDownloads(to: StorageLocation): Promise<{ moved: number; failed: number }> {
  let moved = 0;
  let failed = 0;
  for (const download of r2DownloadsStore.get()) {
    if (locationOf(download.uri) === to) continue;
    let part: File | null = null;
    try {
      const source = new File(download.uri);
      if (!source.exists) continue;
      if (freeSpace(to) < source.size + SPARE) throw new Error('full');
      const directory = downloadDirectory(to);
      if (to === 'internal') directory.create({ idempotent: true, intermediates: true });
      const name = nameOf(download.uri);
      createEmpty(directory, `${name}.part`);
      part = new File(directory, `${name}.part`);
      await source.copy(part, { overwrite: true });
      if (part.size !== source.size) throw new Error('incomplete');
      part.rename(name);
      const uri = new File(directory, name).uri;
      part = null;
      // Removed by the user while it was being copied.
      if (!r2DownloadsStore.get().some((item) => item.id === download.id)) {
        deleteFile(uri);
        continue;
      }
      r2DownloadsStore.set((list) => list.map((item) => (item.id === download.id ? { ...item, uri } : item)));
      source.delete();
      moved++;
    } catch {
      if (part) deleteFile(part.uri);
      failed++;
    }
  }
  return { moved, failed };
}

/** Start-up housekeeping, run once the stores are loaded. */
export function tidyDownloads() {
  // Earlier builds remembered progress under the file's path rather than its r2:// address.
  for (const download of r2DownloadsStore.get()) {
    if (playbackStore.get()[download.uri]) renameItem(download.uri, r2Uri(download.storageId, download.key), download.name);
  }
  // Nothing restarts by itself: that would use data without being asked.
  if (downloadJobsStore.get().some((job) => job.status === 'active' || job.status === 'queued')) {
    downloadJobsStore.set((list) =>
      list.map((job) => (job.status === 'active' || job.status === 'queued' ? { ...job, status: 'paused' as const } : job)),
    );
  }
  for (const job of downloadJobsStore.get()) {
    try {
      const part = new File(job.fileUri);
      if (part.exists) setDownloadProgress(job.uri, part.size, job.size, true);
    } catch {
      // The SD card may be out.
    }
  }
  // Delete partial files that no longer belong to any download.
  const wanted = new Set(downloadJobsStore.get().map((job) => nameOf(job.fileUri)));
  for (const location of presentLocations()) {
    try {
      const directory = downloadDirectory(location);
      if (!directory.exists) continue;
      for (const entry of directory.list()) {
        if (!(entry instanceof File)) continue;
        const name = nameOf(entry.uri);
        if (name.endsWith('.part') && !wanted.has(name)) entry.delete();
      }
    } catch {
      // Clean-up is best effort.
    }
  }
}
