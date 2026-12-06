/** A play order over `length` items that begins with `current`. */
export function playOrder(length: number, current: number, shuffle: boolean, random = Math.random): number[] {
  const order = Array.from({ length }, (_, i) => i);
  if (!shuffle) return order;
  const rest = order.filter((i) => i !== current);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [current, ...rest];
}

/** The neighbouring index in the play order, or null at an end when not wrapping. */
export function neighbour(order: number[], current: number, step: 1 | -1, wrap: boolean): number | null {
  const at = order.indexOf(current) + step;
  if (at >= 0 && at < order.length) return order[at];
  return wrap && order.length > 1 ? order[(at + order.length) % order.length] : null;
}

/**
 * Whether a "finished" signal really means the video on screen reached its end.
 * A signal left over from the previous video, or from a screen in the background,
 * must never move the queue on: that is what made a tap on video 1 start video 2.
 */
export function finishedForReal(state: { loaded: boolean; focused: boolean; position: number; duration: number }): boolean {
  if (!state.loaded || !state.focused || state.duration <= 0) return false;
  // Within a couple of seconds of the end, allowing for the position updating a few times a second.
  return state.position >= state.duration - 2;
}
