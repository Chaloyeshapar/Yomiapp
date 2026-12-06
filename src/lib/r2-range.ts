/**
 * Resilient HTTP byte-range reader for weak and flaky connections.
 * Streams chunks with an inactivity (stall) timeout and resumes from the
 * last received byte instead of discarding progress on transient drops.
 */

export class CancelledError extends Error {
  constructor(message = 'cancelled') {
    super(message);
    this.name = 'CancelledError';
  }
}

export class RangeFatalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RangeFatalError';
  }
}

export type RangeReader = {
  read: () => Promise<{ done: boolean; value?: Uint8Array }>;
  cancel: () => Promise<unknown>;
  releaseLock?: () => void;
};

export type RangeResponse = {
  status: number;
  body?: {
    getReader?: () => RangeReader;
    cancel?: () => Promise<unknown>;
  } | null;
  bytes: () => Promise<Uint8Array>;
};

export type FetchLike = (
  input: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<RangeResponse>;

export type ReadRangeOptions = {
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  connectTimeoutMs?: number;
  stallTimeoutMs?: number;
  maxReadMs?: number;
  maxRetries?: number;
  retryDelayMs?: (attempt: number) => number;
};

const DEFAULT_CONNECT_TIMEOUT_MS = 20_000;
const DEFAULT_STALL_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_READ_MS = 90_000;
const DEFAULT_MAX_RETRIES = 2;
const defaultRetryDelay = (attempt: number) => Math.min(2_500, 600 * attempt);

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelledError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CancelledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function concatChunks(chunks: Uint8Array[], total: number): Uint8Array {
  if (chunks.length === 1 && chunks[0].byteLength === total) return chunks[0];
  const result = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    result.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return result;
}

/** Races an async I/O call against a timeout and an optional external abort signal. */
function raceTimeout<T>(promise: Promise<T>, ms: number, signal: AbortSignal | undefined, onTimeout: () => void): Promise<T> {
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
      onTimeout();
      reject(new Error('timeout'));
    }, Math.max(1, ms));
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

/**
 * Downloads exactly `length` bytes starting at `offset` (using HTTP Range requests).
 * Resumes from `offset + received` if a stream drops partway through.
 */
export async function readRangeResumable(
  url: string,
  offset: number,
  length: number,
  options: ReadRangeOptions = {},
): Promise<Uint8Array> {
  if (length <= 0) return new Uint8Array(0);
  const {
    signal,
    fetchImpl = fetch,
    connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
    stallTimeoutMs = DEFAULT_STALL_TIMEOUT_MS,
    maxReadMs = DEFAULT_MAX_READ_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryDelayMs = defaultRetryDelay,
  } = options;

  if (signal?.aborted) throw new CancelledError();

  const startedAt = Date.now();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let retries = 0;

  while (received < length) {
    if (signal?.aborted) throw new CancelledError();
    const remainingTotalMs = maxReadMs - (Date.now() - startedAt);
    if (remainingTotalMs <= 0) throw new Error('timeout');

    const rangeStart = offset + received;
    const rangeEnd = offset + length - 1;
    const attemptAbort = new AbortController();
    const onParentAbort = () => attemptAbort.abort();
    signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const response = await raceTimeout(
        fetchImpl(url, { headers: { Range: `bytes=${rangeStart}-${rangeEnd}` }, signal: attemptAbort.signal }),
        Math.min(connectTimeoutMs, remainingTotalMs),
        signal,
        () => attemptAbort.abort(),
      );

      // Anything other than 206 means the server ignored Range or returned an error.
      if (response.status !== 206) {
        attemptAbort.abort();
        await response.body?.cancel?.().catch(() => {});
        if (response.status === 429 || response.status >= 500) {
          throw new Error(`HTTP ${response.status}`);
        }
        throw new RangeFatalError(response.status === 200 ? 'range refused' : `HTTP ${response.status}`);
      }

      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        try {
          while (received < length) {
            const leftMs = maxReadMs - (Date.now() - startedAt);
            if (leftMs <= 0) {
              attemptAbort.abort();
              throw new Error('timeout');
            }
            const { done, value } = await raceTimeout(
              reader.read(),
              Math.min(stallTimeoutMs, leftMs),
              signal,
              () => {
                attemptAbort.abort();
                void reader.cancel().catch(() => {});
              },
            );
            if (done) break;
            if (value && value.byteLength > 0) {
              const needed = length - received;
              const slice = value.byteLength > needed ? value.subarray(0, needed) : value;
              chunks.push(new Uint8Array(slice));
              received += slice.byteLength;
              if (received >= length) {
                await reader.cancel().catch(() => {});
                break;
              }
            }
          }
        } finally {
          reader.releaseLock?.();
        }
      } else {
        const leftMs = maxReadMs - (Date.now() - startedAt);
        if (leftMs <= 0) throw new Error('timeout');
        const raw = new Uint8Array(
          await raceTimeout(
            response.bytes(),
            Math.min(stallTimeoutMs, leftMs),
            signal,
            () => attemptAbort.abort(),
          ),
        );
        const needed = length - received;
        const slice = raw.byteLength > needed ? raw.subarray(0, needed) : raw;
        if (slice.byteLength > 0) {
          chunks.push(new Uint8Array(slice));
          received += slice.byteLength;
        }
      }

      if (received < length) {
        throw new Error('truncated range');
      }
    } catch (error) {
      if (signal?.aborted || error instanceof CancelledError) {
        throw new CancelledError();
      }
      if (error instanceof RangeFatalError) {
        throw error;
      }
      if (retries >= maxRetries || Date.now() - startedAt >= maxReadMs) {
        throw error instanceof Error ? error : new Error(String(error));
      }
      retries += 1;
      await sleep(retryDelayMs(retries), signal);
    } finally {
      signal?.removeEventListener('abort', onParentAbort);
    }
  }

  return concatChunks(chunks, received);
}
