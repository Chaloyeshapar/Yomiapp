import type { AudioTrack } from 'expo-video';

import { cleanMetadataText, languageName } from './language';

export function audioTrackKey(track: AudioTrack, index: number): string {
  if (track.id) return `id:${track.id}`;
  return [track.language, track.name, track.label, index]
    .map((part) => String(part ?? '').trim().toLowerCase())
    .join('|');
}

export function audioTrackName(track: AudioTrack, index: number): string {
  const language = languageName(track.language);
  const sourceName = cleanMetadataText(track.name);
  const deviceLabel = cleanMetadataText(track.label);
  const generic = (value: string) => /^(audio|track|stream)(\s*#?\s*\d+)?$/i.test(value);

  // Prefer source metadata, but never expose native placeholder labels such as "und".
  if (sourceName && !generic(sourceName)) {
    if (language && sourceName.toLowerCase() !== language.toLowerCase()) return `${language} — ${sourceName}`;
    return sourceName;
  }
  if (language) return language;
  if (deviceLabel && !generic(deviceLabel)) return deviceLabel;
  return `Audio track ${index + 1}`;
}

export function selectedAudioTrackKey(tracks: AudioTrack[], current: AudioTrack | null): string {
  if (!current) return '';
  const index = tracks.findIndex((track) =>
    (current.id && track.id === current.id) ||
    track === current ||
    (track.language === current.language && track.name === current.name && track.label === current.label),
  );
  return index < 0 ? '' : audioTrackKey(tracks[index], index);
}
