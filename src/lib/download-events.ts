import type { DownloadProgress } from './download-progress';
import type { DownloadJob, R2Download } from './types';

/** Events emitted at the point a download actually changes state. */
export type DownloadEvent =
  | { type: 'started'; job: DownloadJob }
  | { type: 'progress'; job: DownloadJob; metrics: DownloadProgress }
  | { type: 'paused'; uri: string }
  | { type: 'cancelled'; uri: string }
  | { type: 'completed'; job: DownloadJob; download: R2Download }
  | { type: 'failed'; job: DownloadJob; error: string };

type Listener = (event: DownloadEvent) => void;

const listeners = new Set<Listener>();

export function subscribeDownloadEvents(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * A notification failure must never interrupt the download state machine.
 * Take a snapshot so a listener can safely unsubscribe while handling an event.
 */
export function emitDownloadEvent(event: DownloadEvent) {
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch {
      // Observers are deliberately isolated from the downloader.
    }
  }
}
