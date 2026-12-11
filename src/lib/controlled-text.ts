/**
 * A text field inside a bottom sheet receives `value` one render late, because the sheet is
 * drawn through a portal. Writing that stale value back would drop characters and move the
 * cursor, so the field keeps its own text and uses this to tell its own echoes apart from a
 * real outside change (such as picking a recent search or clearing a form).
 */
export function reconcileText(pending: string[], incoming: string): { pending: string[]; adopt: boolean } {
  // Caught up with the newest text: nothing older is still on its way.
  if (pending.length && pending[pending.length - 1] === incoming) return { pending: [], adopt: false };
  const index = pending.indexOf(incoming);
  // An echo of something typed: forget it and everything typed before it.
  if (index >= 0) return { pending: pending.slice(index + 1), adopt: false };
  return { pending: [], adopt: true };
}
