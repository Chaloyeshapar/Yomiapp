/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createThrottle } from '../src/lib/throttle';

function fakeTimers() {
  let now = 10_000;
  let pending: (() => void) | undefined;
  return {
    advance: (ms: number) => { now += ms; },
    fire: () => { const run = pending; pending = undefined; run?.(); },
    pending: () => Boolean(pending),
    timers: { now: () => now, set: (run: () => void) => (pending = run), clear: () => { pending = undefined; } },
  };
}

test('keeps updating when timers never fire, as in the background', () => {
  const clock = fakeTimers();
  let runs = 0;
  const throttle = createThrottle(() => { runs++; }, 1000, clock.timers);

  throttle.request();
  clock.advance(100);
  throttle.request(); // Too soon: waits on a timer that is now frozen.
  clock.advance(1000);
  throttle.request();

  assert.equal(runs, 2);
  assert.equal(clock.pending(), false);
});

test('coalesces quick calls into one delayed run, and flush runs at once', () => {
  const clock = fakeTimers();
  let runs = 0;
  const throttle = createThrottle(() => { runs++; }, 1000, clock.timers);

  throttle.request();
  clock.advance(100);
  throttle.request();
  throttle.request();
  assert.equal(runs, 1);
  clock.fire();
  assert.equal(runs, 2);

  throttle.request();
  throttle.flush();
  assert.equal(runs, 3);
  assert.equal(clock.pending(), false);
});
