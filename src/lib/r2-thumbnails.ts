/**
 * A tiny picture for each R2 video, fetched once. Only a small piece of the video is
 * downloaded (see thumbnail-parts), never the link handed to the system to read freely.
 * If the bucket has a small image with the video's name, that is used instead.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { fetch } from 'expo/fetch';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { sharedDriveIsUnlocked } from './shared-drive';
import { presignR2Url } from './r2';
import { sha256Hex } from './r2-crypto';
import { findDownload, r2Credentials } from './r2-library';
import { CancelledError, RangeFatalError, readRangeResumable } from './r2-range';
import { BUILTIN_R2_ID, r2Uri, type R2ListedObject } from './r2-utils';
import { getThumbnailConfig } from './thumbnail-config';
import { thumbnailParts, TooLarge, type Part } from './thumbnail-parts';

const DECODE_TIMEOUT_MS = 12_000;

/** Each try can use data, so a video that keeps failing backs off until refreshed or cooled down. */
const MAX_TRIES = 3;
const RETRY_COOLDOWN_MS = 90_000;

const memory = new Map<string, string | null>();
const hashes = new Map<string, string>();
const waiting = new Map<string, Set<(value: string | null) => void>>();
type Job = { id: string; storageId: string; object: R2ListedObject; isPoster: boolean };
const networkQueue: Job[] = [];
const localQueue: Job[] = [];
const failures = new Map<string, { count: number; at: number }>();

let runningNetwork: { id: string; abort: AbortController } | null = null;
let runningLocal = '';
let networkBusy = false;
let localBusy = false;

let retryVersion = 0;
const retryListeners = new Set<() => void>();
const subscribeRetry = (listener: () => void) => {
  retryListeners.add(listener);
  return () => void retryListeners.delete(listener);
};
const getRetryVersion = () => retryVersion;

const folder = () => new Directory(Paths.cache, 'r2-thumbnails');
function fileName(id: string): string {
  let hash = hashes.get(id);
  if (!hash) {
    hash = sha256Hex(id).slice(0, 32);
    hashes.set(id, hash);
  }
  return hash;
}
const fileFor = (id: string) => new File(folder(), `${fileName(id)}.jpg`);
// Marks a video with no readable frame within the data limit, so it is not downloaded
// again. A different limit gives those videos another chance.
const markerFor = (id: string) => new File(folder(), `${fileName(id)}.skip`);

/** What is already known on the phone, so no data is needed. */
function saved(id: string): string | null | undefined {
  if (memory.has(id)) return memory.get(id);
  const failed = failures.get(id);
  if (failed) {
    if (Date.now() - failed.at >= RETRY_COOLDOWN_MS) failures.delete(id);
    else if (failed.count >= MAX_TRIES) return null;
  }
  try {
    const file = fileFor(id);
    if (file.exists) {
      memory.set(id, file.uri);
      return file.uri;
    }
    if (markerFor(id).exists) {
      memory.set(id, null);
      return null;
    }
  } catch {
    // Treat as not saved.
  }
  return undefined;
}

/** Bounds a native operation so a stalled decoder cannot hold up the queue forever. */
function withTimeout<T>(promise: Promise<T>, timeoutMs = DECODE_TIMEOUT_MS, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelledError());
      return;
    }
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new CancelledError());
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('timeout'));
    }, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

/** iOS can only take a frame from a loaded item. */
function loaded(player: VideoPlayer) {
  return new Promise<void>((resolve, reject) => {
    if (player.status === 'error') {
      reject(new Error('unplayable'));
      return;
    }
    if (player.status === 'readyToPlay') {
      resolve();
      return;
    }
    const sourceSub = player.addListener('sourceLoad', () => {
      cleanup();
      resolve();
    });
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') {
        cleanup();
        reject(new Error('unplayable'));
      }
    });
    const cleanup = () => {
      sourceSub.remove();
      statusSub.remove();
    };
  });
}

/** Puts the pieces at their real positions; the gaps in between are never written. */
async function writeParts(file: File, parts: Part[], create = true) {
  if (create) file.create({ overwrite: true });
  const handle = file.open();
  try {
    for (const part of parts) {
      handle.offset = part.offset;
      await handle.writeBytes(part.bytes);
    }
  } finally {
    handle.close();
  }
}

async function saveFrame(
  videoUri: string,
  target: File,
  config: ReturnType<typeof getThumbnailConfig>,
  signal?: AbortSignal,
) {
  if (signal?.aborted) throw new CancelledError();
  const player = createVideoPlayer({ uri: videoUri });
  try {
    // Android reads the frame straight from the file, without waiting for the player.
    if (Platform.OS !== 'android') await withTimeout(loaded(player), DECODE_TIMEOUT_MS, signal);
    const [frame] = await withTimeout(
      player.generateThumbnailsAsync(0, { maxWidth: config.width, maxHeight: config.height }),
      DECODE_TIMEOUT_MS,
      signal,
    );
    if (!frame) throw new Error('no frame');
    try {
      const context = ImageManipulator.manipulate(frame);
      try {
        const image = await context.renderAsync();
        try {
          const result = await image.saveAsync({ compress: config.quality, format: SaveFormat.JPEG });
          if (target.exists) target.delete();
          await new File(result.uri).move(target);
        } finally {
          image.release();
        }
      } finally {
        context.release();
      }
    } finally {
      frame.release();
    }
  } finally {
    player.release();
  }
}

async function savePoster(source: File, target: File, config: ReturnType<typeof getThumbnailConfig>) {
  const context = ImageManipulator.manipulate(source.uri, { maxWidth: config.width, maxHeight: config.height });
  try {
    const image = await context.renderAsync();
    try {
      const result = await image.saveAsync({ compress: config.quality, format: SaveFormat.JPEG });
      if (target.exists) target.delete();
      await new File(result.uri).move(target);
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

async function capture({ id, storageId, object }: Job, signal?: AbortSignal): Promise<string> {
  if (signal?.aborted) throw new CancelledError();
  const config = getThumbnailConfig();
  folder().create({ idempotent: true, intermediates: true });
  const target = fileFor(id);
  if (target.exists) target.delete();

  const download = findDownload(storageId, object.key, object.size);
  if (download) {
    try {
      await saveFrame(download.uri, target, config, signal);
    } catch (error) {
      if (!(error instanceof CancelledError) && !(error instanceof Error && error.message === 'timeout')) {
        markerFor(id).create({ overwrite: true });
      }
      throw error;
    }
    return target.uri;
  }

  const poster = object.poster;
  if (poster && poster.size > 0 && poster.size <= config.maxKB * 1000) {
    const url = presignR2Url(await r2Credentials(storageId), poster.key);
    const posterFile = new File(folder(), fileName(id) + '-poster' + poster.key.slice(poster.key.lastIndexOf('.')));
    try {
      const bytes = await readRangeResumable(url, 0, poster.size, { signal, fetchImpl: fetch });
      await writeParts(posterFile, [{ offset: 0, bytes }]);
      await savePoster(posterFile, target, config);
      return target.uri;
    } finally {
      if (posterFile.exists) posterFile.delete();
    }
  }

  const sample = new File(folder(), `${fileName(id)}.${/\.([a-z0-9]{1,5})$/i.exec(object.key)?.[1] ?? 'mp4'}`);
  let writtenCount = 0;
  let decodedOnPrefix = false;
  try {
    const url = presignR2Url(await r2Credentials(storageId), object.key);
    let parts: Part[];
    try {
      parts = await thumbnailParts(
        object.size,
        (offset, length) => readRangeResumable(url, offset, length, { signal, fetchImpl: fetch }),
        config.maxKB * 1000,
        async (currentParts) => {
          if (signal?.aborted) throw new CancelledError();
          const fresh = currentParts.slice(writtenCount);
          if (fresh.length) {
            await writeParts(sample, fresh, writtenCount === 0);
            writtenCount = currentParts.length;
          }
          try {
            await saveFrame(sample.uri, target, config, signal);
            decodedOnPrefix = true;
            return true;
          } catch (error) {
            if (error instanceof CancelledError || signal?.aborted) throw new CancelledError();
            return false;
          }
        },
      );
    } catch (error) {
      // Remember videos over the data limit so even their start is not fetched again.
      if (error instanceof TooLarge) markerFor(id).create({ overwrite: true });
      throw error;
    }

    if (!decodedOnPrefix) {
      const fresh = parts.slice(writtenCount);
      if (fresh.length) {
        await writeParts(sample, fresh, writtenCount === 0);
        writtenCount = parts.length;
      }
      try {
        await saveFrame(sample.uri, target, config, signal);
      } catch (error) {
        if (error instanceof CancelledError || signal?.aborted) throw new CancelledError();
        // A decoder timeout can be temporary; only cache definitive frame/format failures on full sample.
        if (!(error instanceof Error && error.message === 'timeout') && sample.exists && sample.size > 0) {
          markerFor(id).create({ overwrite: true });
        }
        throw error;
      }
    }
    return target.uri;
  } finally {
    if (sample.exists) sample.delete();
  }
}

function removeJob(list: Job[], id: string) {
  const index = list.findIndex((job) => job.id === id);
  if (index >= 0) list.splice(index, 1);
}

/** Picks the newest poster first (tiny, fast), otherwise the newest visible video. */
function popNextNetworkJob(): Job | undefined {
  for (let i = networkQueue.length - 1; i >= 0; i--) {
    if (networkQueue[i].isPoster) return networkQueue.splice(i, 1)[0];
  }
  return networkQueue.pop();
}

function recordFailure(job: Job, error: unknown) {
  if (error instanceof CancelledError) return;
  // A job cut off by the shared storage locking does not count against the video.
  if (job.storageId === BUILTIN_R2_ID && !sharedDriveIsUnlocked()) return;
  // Permanent HTTP/range refusals don't benefit from immediate retries either, but still use normal cap.
  const prev = failures.get(job.id);
  const count = error instanceof RangeFatalError ? MAX_TRIES : (prev?.count ?? 0) + 1;
  failures.set(job.id, { count, at: Date.now() });
}

async function workLocal() {
  if (localBusy) return;
  localBusy = true;
  for (let job = localQueue.pop(); job; job = localQueue.pop()) {
    runningLocal = job.id;
    let picture: string | null = null;
    try {
      picture = await capture(job);
    } catch (error) {
      recordFailure(job, error);
    }
    runningLocal = '';
    if (picture) memory.set(job.id, picture);
    waiting.get(job.id)?.forEach((notify) => notify(picture));
    waiting.delete(job.id);
  }
  localBusy = false;
}

async function workNetwork() {
  if (networkBusy) return;
  networkBusy = true;
  // Newest request first: those rows are the ones on screen now.
  for (let job = popNextNetworkJob(); job; job = popNextNetworkJob()) {
    const abort = new AbortController();
    runningNetwork = { id: job.id, abort };
    let picture: string | null = null;
    let cancelled = false;
    try {
      picture = await capture(job, abort.signal);
    } catch (error) {
      if (abort.signal.aborted || error instanceof CancelledError) {
        cancelled = true;
      } else {
        recordFailure(job, error);
      }
    }
    runningNetwork = null;
    if (picture) memory.set(job.id, picture);
    if (!cancelled || picture) {
      waiting.get(job.id)?.forEach((notify) => notify(picture));
      waiting.delete(job.id);
    }
  }
  networkBusy = false;
}

export function clearR2Thumbnails() {
  localQueue.length = 0;
  networkQueue.length = 0;
  runningNetwork?.abort.abort();
  memory.clear();
  failures.clear();
  if (folder().exists) folder().delete();
  retryVersion += 1;
  retryListeners.forEach((listener) => listener());
}

/** Clears transient failure counts so mounted rows retry right away (e.g. after pull-to-refresh). */
export function retryR2Thumbnails() {
  failures.clear();
  retryVersion += 1;
  retryListeners.forEach((listener) => listener());
}

/** `load` is false while the list is hidden, so thumbnails do not compete with playback. */
export function useR2Thumbnail(storageId: string, object: R2ListedObject, enabled: boolean, load: boolean) {
  const uri = r2Uri(storageId, object.key);
  // A changed file or poster gets a new picture.
  const config = getThumbnailConfig();
  const posterTag = object.poster ? `${object.poster.key}:${object.poster.size}` : '';
  const id = `${uri}|${object.size}|${object.lastModified}|${posterTag}|${config.maxKB}|${config.width}|${config.quality}`;
  const currentRetry = useSyncExternalStore(subscribeRetry, getRetryVersion);
  const [result, setResult] = useState<{ id: string; retryVersion: number; picture: string | null }>();
  const objectRef = useRef(object);
  useEffect(() => {
    objectRef.current = object;
  }, [object]);

  useEffect(() => {
    if (!enabled || !load || saved(id) !== undefined) return;
    const latestObject = objectRef.current;
    const isLocal = !!findDownload(storageId, latestObject.key, latestObject.size);
    const notify = (picture: string | null) => setResult({ id, retryVersion: currentRetry, picture });
    let listeners = waiting.get(id);
    if (!listeners) {
      waiting.set(id, (listeners = new Set()));
      const isRunning = (runningNetwork?.id === id && !runningNetwork.abort.signal.aborted) || runningLocal === id;
      if (!isRunning) {
        const job: Job = {
          id,
          storageId,
          object: latestObject,
          isPoster: !!latestObject.poster && latestObject.poster.size > 0 && latestObject.poster.size <= config.maxKB * 1000,
        };
        if (isLocal) {
          removeJob(localQueue, id);
          localQueue.push(job);
        } else {
          removeJob(networkQueue, id);
          networkQueue.push(job);
        }
      }
    }
    listeners.add(notify);
    if (isLocal) void workLocal();
    else void workNetwork();
    return () => {
      const current = waiting.get(id);
      current?.delete(notify);
      if (!current || current.size) return;
      // Nobody is looking any more: drop or abort it before it uses any more data.
      waiting.delete(id);
      removeJob(localQueue, id);
      removeJob(networkQueue, id);
      if (runningNetwork?.id === id) {
        runningNetwork.abort.abort();
      }
    };
  }, [id, storageId, enabled, load, currentRetry, config.maxKB]);

  if (!enabled) return null;
  const cached = saved(id);
  if (cached !== undefined) return cached;
  if (result?.id === id && result.retryVersion === currentRetry) return result.picture;
  return null;
}
