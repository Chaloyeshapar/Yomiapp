export type DownloadProgress = {
  /** Cumulative bytes already written to the partial file. */
  bytes: number;
  /** Smoothed transfer speed, in bytes per second. */
  bytesPerSecond: number;
  /** Estimated seconds until the file is complete, or null until speed is known. */
  secondsRemaining: number | null;
  /** Last byte count used to calculate speed. */
  sampledBytes: number;
  /** Time of the last speed sample. */
  sampledAt: number;
  /** When bytes last actually arrived. */
  lastGrowthAt: number;
  /** True when nothing has arrived for a few seconds, so no speed or time is claimed. */
  stalled: boolean;
};

/** Seconds without new data before a download is called stalled. */
export const STALL_SECONDS = 3;

/**
 * Keeps a smoothed speed estimate without writing progress to persistent storage.
 * Samples are cumulative so resumed downloads use the same byte coordinate system.
 */
export function sampleDownloadProgress(
  previous: DownloadProgress | null,
  bytes: number,
  totalBytes: number,
  now = Date.now(),
): DownloadProgress {
  const total = Number.isFinite(totalBytes) ? Math.max(0, totalBytes) : 0;
  const received = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  const safeBytes = total > 0 ? Math.min(received, total) : received;

  if (!previous || safeBytes < previous.bytes || now < previous.sampledAt) {
    return {
      bytes: safeBytes,
      bytesPerSecond: 0,
      secondsRemaining: null,
      sampledBytes: safeBytes,
      sampledAt: now,
      lastGrowthAt: now,
      stalled: false,
    };
  }

  const elapsed = (now - previous.sampledAt) / 1000;
  const delta = Math.max(0, safeBytes - previous.sampledBytes);
  let bytesPerSecond = previous.bytesPerSecond;
  let sampledBytes = previous.sampledBytes;
  let sampledAt = previous.sampledAt;
  let lastGrowthAt = previous.lastGrowthAt;
  if (safeBytes > previous.bytes) lastGrowthAt = now;

  // Waiting for a meaningful interval avoids noisy estimates from tiny native callbacks.
  if (elapsed >= 0.5 && delta > 0) {
    const instantaneous = delta / elapsed;
    bytesPerSecond = bytesPerSecond > 0
      ? bytesPerSecond * 0.65 + instantaneous * 0.35
      : instantaneous;
    sampledBytes = safeBytes;
    sampledAt = now;
  }

  // Nothing arriving is real information: the speed falls, and after a few seconds it is zero.
  if (delta === 0 && elapsed >= 1) {
    bytesPerSecond *= 0.5;
    sampledAt = now;
  }
  const stalled = (now - lastGrowthAt) / 1000 >= STALL_SECONDS && (total <= 0 || safeBytes < total);
  if (stalled) bytesPerSecond = 0;

  const remaining = Math.max(0, total - safeBytes);
  return {
    bytes: safeBytes,
    bytesPerSecond,
    secondsRemaining: bytesPerSecond > 0 && total > 0 ? Math.ceil(remaining / bytesPerSecond) : null,
    sampledBytes,
    sampledAt,
    lastGrowthAt,
    stalled,
  };
}
