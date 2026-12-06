/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sampleDownloadProgress } from '../src/lib/download-progress';

test('estimates transfer speed and remaining time from cumulative bytes', () => {
  const start = sampleDownloadProgress(null, 0, 2000, 1000);
  const sample = sampleDownloadProgress(start, 500, 2000, 2000);

  assert.equal(sample.bytes, 500);
  assert.equal(sample.bytesPerSecond, 500);
  assert.equal(sample.secondsRemaining, 3);
});

test('smooths speed changes instead of jumping between callback samples', () => {
  const first = sampleDownloadProgress(null, 0, 3000, 1000);
  const second = sampleDownloadProgress(first, 500, 3000, 2000);
  const third = sampleDownloadProgress(second, 1500, 3000, 3000);

  assert.equal(third.bytesPerSecond, 675);
  assert.equal(third.secondsRemaining, 3);
});

test('waits for a useful sample interval before reporting speed', () => {
  const start = sampleDownloadProgress(null, 0, 1000, 1000);
  const early = sampleDownloadProgress(start, 200, 1000, 1200);
  const ready = sampleDownloadProgress(early, 500, 1000, 1500);

  assert.equal(early.bytesPerSecond, 0);
  assert.equal(ready.bytesPerSecond, 1000);
  assert.equal(ready.secondsRemaining, 1);
});

test('resets the estimate if the partial file moves backwards', () => {
  const start = sampleDownloadProgress(null, 800, 1000, 1000);
  const reset = sampleDownloadProgress(start, 100, 1000, 2000);

  assert.equal(reset.bytes, 100);
  assert.equal(reset.bytesPerSecond, 0);
  assert.equal(reset.secondsRemaining, null);
});

test('clamps received bytes to the advertised file size', () => {
  const progress = sampleDownloadProgress(null, 1200, 1000, 1000);

  assert.equal(progress.bytes, 1000);
  assert.equal(progress.secondsRemaining, null);
});

test('a connection that stops is shown as stalled, with no speed or time claimed', () => {
  let state = sampleDownloadProgress(null, 0, 10_000, 0);
  state = sampleDownloadProgress(state, 4000, 10_000, 1000);
  assert.ok(state.bytesPerSecond > 0);
  assert.equal(state.stalled, false);
  // Same byte count for the next four seconds: nothing is arriving.
  for (const at of [2000, 3000, 4000, 5000]) state = sampleDownloadProgress(state, 4000, 10_000, at);
  assert.equal(state.stalled, true);
  assert.equal(state.bytesPerSecond, 0);
  assert.equal(state.secondsRemaining, null);
  // And it recovers as soon as data flows again.
  state = sampleDownloadProgress(state, 5000, 10_000, 6000);
  assert.equal(state.stalled, false);
  assert.ok(state.bytesPerSecond > 0);
});
