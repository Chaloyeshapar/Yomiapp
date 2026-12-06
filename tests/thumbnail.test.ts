/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CancelledError, RangeFatalError, readRangeResumable, type FetchLike } from '../src/lib/r2-range';
import { videosWithPosters } from '../src/lib/r2-utils';
import { thumbnailConfigFromPreferences } from '../src/lib/thumbnail-config-values';
import { BUDGET, thumbnailParts, TooLarge } from '../src/lib/thumbnail-parts';

const box = (type: string, body: Buffer | number) => {
  const content = typeof body === 'number' ? Buffer.alloc(body) : body;
  const header = Buffer.alloc(8);
  header.writeUInt32BE(content.length + 8);
  header.write(type, 4);
  return Buffer.concat([header, content]);
};
const words = (...values: number[]) => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => buffer.writeUInt32BE(value, i * 4));
  return buffer;
};
const index = (offset: number, size: number, padding = 0) => {
  const handler = Buffer.concat([words(0, 0), Buffer.from('vide'), Buffer.alloc(12)]);
  const table = box('stbl', Buffer.concat([box('stsz', words(0, 0, 1, size)), box('stco', words(0, 1, offset))]));
  const track = box('trak', box('mdia', Buffer.concat([box('hdlr', handler), box('minf', table)])));
  return box('moov', Buffer.concat([track, box('free', padding)]));
};
const ftyp = box('ftyp', 16);

async function fetched(file: Buffer) {
  let total = 0;
  const read = async (offset: number, length: number) => {
    total += length;
    return file.subarray(offset, offset + length);
  };
  const parts = await thumbnailParts(file.length, read).catch((error) => {
    assert.ok(error instanceof TooLarge);
    return null;
  });
  return { parts, total };
}

/** The pieces must rebuild the first frame exactly. */
function holds(parts: { offset: number; bytes: Uint8Array }[], file: Buffer, offset: number, size: number) {
  const copy = Buffer.alloc(file.length);
  parts.forEach((part) => copy.set(part.bytes, part.offset));
  assert.deepEqual(copy.subarray(offset, offset + size), file.subarray(offset, offset + size));
}

test('downloads only the index and the first frame, wherever the index is', async () => {
  const media = Buffer.alloc(2_000_000, 7);
  const start = ftyp.length + index(0, 0).length + 8;
  const front = Buffer.concat([ftyp, index(start, 30_000), box('mdat', media)]);
  const end = Buffer.concat([ftyp, box('mdat', media), index(ftyp.length + 8, 30_000, 40_000)]);
  for (const [file, offset] of [[front, start], [end, ftyp.length + 8]] as const) {
    const { parts, total } = await fetched(file);
    assert.ok(total < 100_000, `fetched ${total}`);
    holds(parts!, file, offset, 30_000);
  }
});

test('never goes over the data limit', async () => {
  const hugeFrame = Buffer.concat([ftyp, index(5000, BUDGET), box('mdat', 2_000_000)]);
  const hugeIndex = Buffer.concat([ftyp, box('mdat', 1_000_000), index(40, 10, BUDGET)]);
  for (const file of [hugeFrame, hugeIndex]) {
    const { parts, total } = await fetched(file);
    assert.equal(parts, null);
    assert.ok(total <= BUDGET);
  }
  assert.equal((await fetched(Buffer.alloc(2_000_000))).total, BUDGET);
});

test('matches small pictures to videos of the same name', () => {
  const object = (key: string, size = 10) => ({ key, size, lastModified: 0 });
  const result = videosWithPosters([object('a/Film.mp4'), object('a/Film.jpg'), object('Big.mkv'), object('Big.png', 5_000_000)]);
  assert.deepEqual(result.map((o) => [o.key, o.poster?.key]), [['a/Film.mp4', 'a/Film.jpg'], ['Big.mkv', undefined]]);
});

test('thumbnail preferences use defaults and stay within safe limits', () => {
  assert.deepEqual(thumbnailConfigFromPreferences({}), { maxKB: 500, width: 160, quality: 30 });
  assert.deepEqual(thumbnailConfigFromPreferences({ thumbnailMaxKB: 256, thumbnailWidth: 120, thumbnailQuality: 20 }), { maxKB: 256, width: 120, quality: 20 });
  assert.deepEqual(thumbnailConfigFromPreferences({ thumbnailMaxKB: 99999, thumbnailWidth: 12, thumbnailQuality: 0 }), { maxKB: 2048, width: 64, quality: 10 });
  assert.deepEqual(thumbnailConfigFromPreferences({ thumbnailMaxKB: 'bad', thumbnailWidth: null, thumbnailQuality: Number.NaN }), { maxKB: 500, width: 160, quality: 30 });
});

test('a lower limit is respected', async () => {
  let total = 0;
  await thumbnailParts(2_000_000, async (_, length) => {
    total += length;
    return Buffer.alloc(length);
  }, 100_000);
  assert.equal(total, 100_000);
});

test('non-MP4 stops early when a smaller progressive prefix decodes', async () => {
  const mkv = Buffer.alloc(1_000_000, 3);
  let total = 0;
  const attempts: number[] = [];
  const parts = await thumbnailParts(
    mkv.length,
    async (offset, length) => {
      total += length;
      return mkv.subarray(offset, offset + length);
    },
    BUDGET,
    async (current) => {
      const bytes = current.reduce((sum, part) => sum + part.bytes.length, 0);
      attempts.push(bytes);
      return true;
    },
  );
  assert.deepEqual(attempts, [96 * 1024]);
  assert.equal(total, 96 * 1024);
  holds(parts, mkv, 0, 96 * 1024);
});

test('non-MP4 continues up to budget when prefixes cannot decode yet', async () => {
  const file = Buffer.alloc(1_000_000, 5);
  let total = 0;
  const attempts: number[] = [];
  const parts = await thumbnailParts(
    file.length,
    async (offset, length) => {
      total += length;
      return file.subarray(offset, offset + length);
    },
    BUDGET,
    async (current) => {
      attempts.push(current.reduce((sum, part) => sum + part.bytes.length, 0));
      return false;
    },
  );
  assert.deepEqual(attempts, [96 * 1024, 224 * 1024]);
  assert.equal(total, BUDGET);
  holds(parts, file, 0, BUDGET);
});

function streamResponse(status: number, chunks: (Uint8Array | Error)[], delayMs = 0) {
  let index = 0;
  return {
    status,
    body: {
      getReader: () => ({
        async read() {
          if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
          if (index >= chunks.length) return { done: true, value: undefined };
          const next = chunks[index++];
          if (next instanceof Error) throw next;
          return { done: false, value: next };
        },
        async cancel() {},
        releaseLock() {},
      }),
      async cancel() {},
    },
    async bytes() {
      return new Uint8Array(0);
    },
  };
}

test('readRangeResumable resumes from partial bytes after a dropped stream', async () => {
  const source = Buffer.from('abcdefghijklmnopqrstuvwxyz0123456789');
  const ranges: string[] = [];
  let call = 0;
  const fetchImpl: FetchLike = async (_url, init) => {
    ranges.push(init.headers.Range);
    call += 1;
    if (call === 1) {
      return streamResponse(206, [source.subarray(4, 10), new Error('ECONNRESET')]);
    }
    return streamResponse(206, [source.subarray(10, 16), source.subarray(16, 20)]);
  };
  const result = await readRangeResumable('https://example.com/v.mp4', 4, 16, {
    fetchImpl,
    retryDelayMs: () => 0,
  });
  assert.deepEqual(ranges, ['bytes=4-19', 'bytes=10-19']);
  assert.deepEqual(Buffer.from(result), source.subarray(4, 20));
});

test('readRangeResumable survives slow trickling chunks without timing out early', async () => {
  const source = Buffer.from('0123456789abcdef');
  const fetchImpl: FetchLike = async () =>
    streamResponse(
      206,
      [source.subarray(0, 4), source.subarray(4, 8), source.subarray(8, 12), source.subarray(12, 16)],
      15,
    );
  const result = await readRangeResumable('https://example.com/v.mp4', 0, 16, {
    fetchImpl,
    stallTimeoutMs: 50,
    maxReadMs: 500,
  });
  assert.deepEqual(Buffer.from(result), source);
});

test('readRangeResumable stops immediately on cancellation or non-206 refusal', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => readRangeResumable('https://example.com/v.mp4', 0, 16, { signal: controller.signal }),
    (error: unknown) => error instanceof CancelledError,
  );

  let calls = 0;
  const refusedFetch: FetchLike = async () => {
    calls += 1;
    return streamResponse(200, [Buffer.alloc(16)]);
  };
  await assert.rejects(
    () => readRangeResumable('https://example.com/v.mp4', 0, 16, { fetchImpl: refusedFetch, maxRetries: 2 }),
    (error: unknown) => error instanceof RangeFatalError,
  );
  assert.equal(calls, 1);
});

test('readRangeResumable retries transient 503 responses and succeeds', async () => {
  let calls = 0;
  const payload = Buffer.from('hello-r2');
  const fetchImpl: FetchLike = async () => {
    calls += 1;
    if (calls === 1) return streamResponse(503, []);
    return streamResponse(206, [payload]);
  };
  const result = await readRangeResumable('https://example.com/v.mp4', 0, payload.length, {
    fetchImpl,
    retryDelayMs: () => 0,
  });
  assert.equal(calls, 2);
  assert.deepEqual(Buffer.from(result), payload);
});
