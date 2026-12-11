/**
 * Mirrors real downloader state in Android's notification area.
 *
 * Progress is coalesced to one update per second. Terminal notices are driven by
 * explicit downloader events, never inferred from a later store snapshot.
 *
 * Nothing here may wait on a timer to happen: Android pauses React Native's timers once
 * Yomi leaves the screen, while the download and its events carry on.
 */
import { requireOptionalNativeModule } from 'expo';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import { downloadNotificationText, pausedNotificationText } from './download-notification-text';
import { subscribeDownloadEvents } from './download-events';
import { downloadProgressSnapshot, pauseDownload, resumeDownload, subscribeDownloadProgress } from './downloads';
import { downloadJobsStore, prefsStore } from './store';
import { createThrottle } from './throttle';

type Native = {
  showDownload(title: string, text: string, big: string, percent: number, paused?: boolean): void;
  addListener(event: 'onDownloadAction', listener: (event: { action: string }) => void): { remove(): void };
  clearDownload(): void;
  showDownloadResult(tag: string, title: string, text: string): void;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('YomiStorage') : null;
/** Limit system-notification updates; the downloader itself keeps its own real-time byte counters. */
const INTERVAL_MS = 1000;

let started = false;
let showing = false;
let asked = false;
let shownAt = 0;
/** The download the person paused from the notification or the app, while Yomi is open. */
let pausedUri: string | null = null;

async function allowNotifications() {
  if (asked || Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  asked = true;
  try {
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as never);
  } catch {
    // Downloads must continue even when notification permission cannot be requested.
  }
}

function stop() {
  // Also clear on a fresh JS runtime: the native service may have outlived a
  // React reload even though this module's in-memory 'showing' flag did not.
  showing = false;
  try {
    native?.clearDownload();
  } catch {
    // Notifications must never interrupt the downloader.
  }
}

/**
 * Builds from before the Pause button take four arguments and reject five. An update can reach
 * those builds, so fall back to the old call instead of losing the notification.
 */
let knowsPause = true;
function show(title: string, text: string, big: string, percent: number, paused: boolean): boolean {
  if (!native) return false;
  if (knowsPause) {
    try {
      native.showDownload(title, text, big, percent, paused);
      return true;
    } catch {
      knowsPause = false;
    }
  }
  if (paused) return false;
  native.showDownload(title, text, big, percent);
  return true;
}

function ensureShowing() {
  if (showing) return;
  showing = true;
  shownAt = Date.now();
  void allowNotifications();
}

function update() {
  if (!native || !prefsStore.get().downloadNotification) {
    stop();
    return;
  }

  try {
    const jobs = downloadJobsStore.get();
    const active = jobs.find((item) => item.status === 'active');
    if (!active) {
      // Between two queued files the service stays up: Android does not let a
      // background app start it again.
      if (showing && jobs.some((item) => item.status === 'queued')) return;
      // A paused download keeps its notification, with a Resume button.
      const paused = pausedUri ? jobs.find((item) => item.uri === pausedUri && item.status === 'paused') : undefined;
      if (paused) {
        ensureShowing();
        const text = pausedNotificationText(paused, downloadProgressSnapshot()[paused.uri]?.bytes ?? 0);
        // Older builds cannot show a paused notice: remove the stale one.
        if (!show(text.title, text.text, text.big, text.percent, true)) stop();
        return;
      }
      pausedUri = null;
      // Android crashes an app that stops a service it has only just asked to start.
      if (showing && Date.now() - shownAt < INTERVAL_MS) throttle.request();
      else stop();
      return;
    }

    ensureShowing();

    const metrics = downloadProgressSnapshot()[active.uri];
    const waiting = jobs.filter((item) => item.status === 'queued').length;
    const { title, text, big, percent } = downloadNotificationText(
      active,
      metrics?.bytes ?? 0,
      metrics?.bytesPerSecond ?? 0,
      metrics?.secondsRemaining ?? null,
      waiting,
      metrics?.stalled ?? false,
    );
    show(title, text, big, percent, false);
  } catch {
    // A system-notification failure must not alter download state.
  }
}

const throttle = createThrottle(update, INTERVAL_MS);

function showTerminalResult(tag: string, title: string, text: string) {
  if (!native || !prefsStore.get().downloadNotification) return;
  try {
    native.showDownloadResult(tag, title, text);
  } catch {
    // The saved file and its final state remain authoritative if Android rejects a notice.
  }
}

export function startDownloadNotifications() {
  if (started || !native) return;
  started = true;

  subscribeDownloadProgress(throttle.request);
  downloadJobsStore.subscribe(throttle.request);
  prefsStore.subscribe(throttle.request);
  // Whatever happened while Yomi was away, the notice matches it on return.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') throttle.flush();
  });

  // The Pause and Resume buttons on the notification.
  try {
    native.addListener('onDownloadAction', ({ action }) => {
      const jobs = downloadJobsStore.get();
      if (action === 'pause') {
        const active = jobs.find((item) => item.status === 'active');
        if (active) pauseDownload(active.uri);
      } else if (action === 'resume' && pausedUri) {
        const uri = pausedUri;
        pausedUri = null;
        resumeDownload(uri);
        throttle.flush();
      }
    });
  } catch {
    // Builds from before the Pause button have no such event.
  }

  // Gopeed's notification controller listens to task terminal events. Use the same
  // principle here: a result is emitted only by the downloader's actual state transition.
  subscribeDownloadEvents((event) => {
    switch (event.type) {
      case 'completed':
        showTerminalResult(event.job.uri, 'Download complete', event.job.name);
        // At once: the progress notice must not outlive the download.
        throttle.flush();
        break;
      case 'failed':
        showTerminalResult(
          event.job.uri,
          'Download failed',
          event.error ? `${event.job.name} · ${event.error}` : event.job.name,
        );
        throttle.flush();
        break;
      case 'paused':
        pausedUri = event.uri;
        throttle.flush();
        break;
      case 'cancelled':
        if (pausedUri === event.uri) pausedUri = null;
        throttle.flush();
        break;
      case 'started':
        if (pausedUri === event.job.uri) pausedUri = null;
        throttle.request();
        break;
      case 'progress':
        throttle.request();
        break;
    }
  });

  throttle.request();
}
