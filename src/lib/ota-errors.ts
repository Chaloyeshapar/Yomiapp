/** Turns the update library's technical failures into something a person can act on. */

const OFFLINE = /unable to resolve host|network|timed? ?out|timeout|failed to connect|connection (?:reset|refused|abort)|unreachable|socket|offline|ssl|handshake/i;

/** Worth trying once more: the connection failed rather than the server saying no. */
export const isConnectionError = (message: string) => OFFLINE.test(message);

const NOTHING_PUBLISHED = /no branches? (?:are )?linked|no updates? (?:available |published |found )?(?:for|on|to) (?:the )?channel|no updates? (?:have been )?published/i;

/** The channel exists but has no update yet: the same as being up to date. */
export const hasNothingPublished = (message: string) => NOTHING_PUBLISHED.test(message);

export function explainUpdateError(message: string, channel: string | null): string {
  if (!channel) {
    return 'This install has no update channel, so the update server cannot tell which updates belong to it. Install an APK built with the EAS preview or production profile.';
  }
  if (isConnectionError(message)) {
    return 'The update server could not be reached. Check your internet connection and try again.';
  }
  // Keeps the useful end of a long native message.
  const detail = message.replace(/^Failed to (?:check for update|download new update):\s*/i, '').trim();
  const short = detail.length > 220 ? `${detail.slice(0, 220)}…` : detail;
  return `The update server refused the request for the "${channel}" channel. Make sure an update or channel with that name exists in your Expo project.${short ? `\n\nDetails: ${short}` : ''}`;
}
