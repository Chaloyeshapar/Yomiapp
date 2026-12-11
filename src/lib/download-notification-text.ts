import { formatSize, formatTime } from './format';

const size = (bytes: number) => (bytes > 0 ? formatSize(bytes) : '0 B');

export type NotificationText = { title: string; text: string; big: string; percent: number };

/** What the notification area shows for a download the person paused. */
export function pausedNotificationText(job: { name: string; size: number }, bytes: number): NotificationText {
  const total = Math.max(0, job.size);
  const done = total > 0 ? Math.min(Math.max(0, bytes), total) : Math.max(0, bytes);
  const percent = total > 0 && done > 0 ? Math.min(100, Math.floor((done / total) * 100)) : -1;
  const sizes = total > 0 ? `${size(done)} of ${size(total)}` : size(done);
  return { title: `Paused ${job.name}`, text: `${sizes} · Paused`, big: `${sizes}\nTap Resume to carry on.`, percent };
}

/** What the notification area shows for the file being downloaded. */
export function downloadNotificationText(
  job: { name: string; size: number },
  bytes: number,
  bytesPerSecond: number,
  secondsRemaining: number | null,
  waiting: number,
  stalled = false,
): NotificationText {
  const total = Math.max(0, job.size);
  const done = total > 0 ? Math.min(Math.max(0, bytes), total) : Math.max(0, bytes);
  const percent = total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : -1;
  const speed = stalled ? 'No data coming in' : bytesPerSecond > 0 ? `${size(bytesPerSecond)}/s` : 'Measuring speed';
  const left = stalled ? 'waiting for the connection' : secondsRemaining != null ? `${formatTime(secondsRemaining)} left` : 'Estimating time';
  const sizes = total > 0 ? `${size(done)} of ${size(total)}` : size(done);
  const text = `${sizes} · ${speed} · ${left}`;
  const lines = [
    total > 0 ? `${size(done)} of ${size(total)} (${percent}%)` : size(done),
    total > 0 ? `${size(total - done)} remaining` : '',
    `${speed} · ${left}`,
    waiting > 0 ? `${waiting} more waiting` : '',
  ].filter(Boolean);
  return { title: `Downloading ${job.name}`, text, big: lines.join('\n'), percent };
}
