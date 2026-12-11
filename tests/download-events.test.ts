/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emitDownloadEvent, subscribeDownloadEvents } from '../src/lib/download-events';
import type { DownloadJob } from '../src/lib/types';

const job: DownloadJob = {
  uri: 'r2://storage/video.mp4',
  storageId: 'storage',
  storageName: 'Videos',
  key: 'video.mp4',
  name: 'video.mp4',
  size: 1024,
  fileUri: 'file:///downloads/video.mp4.part',
  status: 'active',
};

test('download event listeners receive real lifecycle events and can unsubscribe', () => {
  const received: string[] = [];
  const unsubscribe = subscribeDownloadEvents((event) => received.push(event.type));

  emitDownloadEvent({ type: 'started', job });
  emitDownloadEvent({ type: 'paused', uri: job.uri });
  unsubscribe();
  emitDownloadEvent({ type: 'cancelled', uri: job.uri });

  assert.deepEqual(received, ['started', 'paused']);
});

test('a broken observer cannot prevent other download observers from running', () => {
  let called = false;
  const unsubscribeBroken = subscribeDownloadEvents(() => {
    throw new Error('notification observer failed');
  });
  const unsubscribeGood = subscribeDownloadEvents((event) => {
    called = event.type === 'cancelled';
  });

  try {
    assert.doesNotThrow(() => emitDownloadEvent({ type: 'cancelled', uri: job.uri }));
    assert.equal(called, true);
  } finally {
    unsubscribeBroken();
    unsubscribeGood();
  }
});
