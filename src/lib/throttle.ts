type Timers = {
  now: () => number;
  set: (run: () => void, ms: number) => unknown;
  clear: (timer: unknown) => void;
};

const realTimers: Timers = {
  now: () => Date.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/**
 * Runs at most once per interval, without depending on a timer to keep going.
 *
 * Android pauses React Native's timers while the app is in the background. So a call made
 * after the interval has passed runs at once; a timer only covers calls made too soon.
 */
export function createThrottle(run: () => void, intervalMs: number, timers: Timers = realTimers) {
  let last = -Infinity;
  let timer: unknown;
  const flush = () => {
    if (timer !== undefined) timers.clear(timer);
    timer = undefined;
    last = timers.now();
    run();
  };
  const request = () => {
    const wait = last + intervalMs - timers.now();
    if (wait <= 0) flush();
    else timer ??= timers.set(flush, wait);
  };
  return { request, flush };
}
