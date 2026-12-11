import { requireOptionalNativeModule } from 'expo';
import * as MediaLibrary from 'expo-media-library/legacy';
import { createVideoPlayer, type AudioTrack, type SubtitleTrack, type VideoTrack } from 'expo-video';

import { safeDecode } from './format';
import { cleanMetadataText, languageName } from './language';
import { fileSize } from './library';
import type { Video } from './types';
import { uiConfig } from './ui-config';

type NativeTrack = {
  index: number;
  mime?: string | null;
  trackId?: number | null;
  durationUs?: number | null;
  bitrate?: number | null;
  language?: string | null;
  isDefault?: boolean;
  isForced?: boolean;
  isAutoselect?: boolean;
  width?: number | null;
  height?: number | null;
  displayWidth?: number | null;
  displayHeight?: number | null;
  frameRate?: number | null;
  rotation?: number | null;
  profile?: number | null;
  level?: number | null;
  colorStandard?: number | null;
  colorTransfer?: number | null;
  colorRange?: number | null;
  hasHdrStaticInfo?: boolean;
  channels?: number | null;
  sampleRate?: number | null;
  aacProfile?: number | null;
  pcmEncoding?: number | null;
};

type NativeInspectResult = {
  containerMime?: string | null;
  durationMs?: number | null;
  overallBitrate?: number | null;
  width?: number | null;
  height?: number | null;
  rotation?: number | null;
  captureFrameRate?: number | null;
  bitsPerSample?: number | null;
  colorStandard?: number | null;
  colorTransfer?: number | null;
  colorRange?: number | null;
  trackCount?: number | null;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  genre?: string | null;
  date?: string | null;
  writer?: string | null;
  tracks?: NativeTrack[];
};

const native = requireOptionalNativeModule<{
  inspectVideo?: (uri: string) => Promise<NativeInspectResult>;
}>('YomiStorage');

export type VideoStreamInfo = {
  index: number;
  codec: string;
  profileLevel?: string;
  mime?: string;
  width?: number;
  height?: number;
  displayWidth?: number;
  displayHeight?: number;
  aspectRatio?: string;
  frameRate?: number;
  bitrate?: number;
  bitDepth?: number;
  rotation?: number;
  colorSpace?: string;
  dynamicRange?: string;
  colorRange?: string;
  isSupported?: boolean;
  isDefault?: boolean;
};

export type AudioStreamInfo = {
  index: number;
  title: string;
  language?: string;
  codec: string;
  mime?: string;
  channels?: number;
  channelLayout?: string;
  sampleRate?: number;
  bitrate?: number;
  pcmFormat?: string;
  isDefault?: boolean;
  isForced?: boolean;
};

export type SubtitleStreamInfo = {
  index: number;
  title: string;
  language?: string;
  format: string;
  mime?: string;
  isDefault?: boolean;
  isForced?: boolean;
  isAutoselect?: boolean;
};

export type OtherStreamInfo = {
  index: number;
  mime: string;
};

export type VideoInfo = {
  container?: string;
  containerMime?: string;
  duration?: number;
  size: number;
  overallBitrate?: number;
  bitrateEstimated?: boolean;
  width?: number;
  height?: number;
  rotation?: number;
  createdAt?: number;
  localPath?: string;
  tags: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    date?: string;
    writer?: string;
  };
  videoStreams: VideoStreamInfo[];
  audioStreams: AudioStreamInfo[];
  subtitleStreams: SubtitleStreamInfo[];
  otherStreams: OtherStreamInfo[];
  source: 'native' | 'player' | 'basic';
};

const CONTAINER_NAMES: Record<string, string> = {
  'video/x-matroska': 'Matroska (MKV)',
  'video/webm': 'WebM',
  'video/mp4': 'MPEG-4 (MP4)',
  'video/quicktime': 'QuickTime (MOV)',
  'video/mp2t': 'MPEG-TS',
  'video/mp2p': 'MPEG-PS',
  'video/mpeg': 'MPEG',
  'video/x-msvideo': 'AVI',
  'video/avi': 'AVI',
  'video/x-flv': 'Flash Video (FLV)',
  'video/3gpp': '3GPP',
  'video/3gpp2': '3GPP2',
  'video/x-ms-wmv': 'WMV',
  'video/ogg': 'Ogg',
};

const EXTENSION_CONTAINERS: Record<string, string> = {
  mkv: 'Matroska (MKV)',
  webm: 'WebM',
  mp4: 'MPEG-4 (MP4)',
  m4v: 'MPEG-4 (M4V)',
  mov: 'QuickTime (MOV)',
  ts: 'MPEG-TS',
  m2ts: 'MPEG-TS (BDAV)',
  mts: 'AVCHD / MPEG-TS',
  avi: 'AVI',
  flv: 'Flash Video (FLV)',
  wmv: 'WMV',
  asf: 'ASF / WMV',
  mpg: 'MPEG-PS',
  mpeg: 'MPEG-PS',
  vob: 'DVD Video (VOB)',
  '3gp': '3GPP',
  ogv: 'Ogg Video',
  rmvb: 'RealMedia (RMVB)',
};

const VIDEO_CODECS: Record<string, string> = {
  'video/avc': 'H.264 / AVC',
  'video/h264': 'H.264 / AVC',
  'video/hevc': 'H.265 / HEVC',
  'video/h265': 'H.265 / HEVC',
  'video/av01': 'AV1',
  'video/x-vnd.on2.vp9': 'VP9',
  'video/vp9': 'VP9',
  'video/x-vnd.on2.vp8': 'VP8',
  'video/vp8': 'VP8',
  'video/dolby-vision': 'Dolby Vision',
  'video/mp4v-es': 'MPEG-4 Part 2',
  'video/mpeg2': 'MPEG-2',
  'video/3gpp': 'H.263',
  'video/wvc1': 'VC-1',
  'video/x-ms-wmv': 'WMV',
  'video/theora': 'Theora',
  'video/x-motion-jpeg': 'Motion JPEG',
};

const AUDIO_CODECS: Record<string, string> = {
  'audio/mp4a-latm': 'AAC',
  'audio/aac': 'AAC',
  'audio/ac3': 'AC-3 (Dolby Digital)',
  'audio/eac3': 'E-AC-3 (Dolby Digital Plus)',
  'audio/eac3-joc': 'E-AC-3 JOC (Dolby Atmos)',
  'audio/ac4': 'AC-4 (Dolby AC-4)',
  'audio/vnd.dts': 'DTS',
  'audio/vnd.dts.hd': 'DTS-HD',
  'audio/vnd.dts.uhd': 'DTS:X',
  'audio/true-hd': 'Dolby TrueHD',
  'audio/opus': 'Opus',
  'audio/vorbis': 'Vorbis',
  'audio/flac': 'FLAC',
  'audio/alac': 'ALAC',
  'audio/mpeg': 'MP3',
  'audio/mpeg-L2': 'MP2',
  'audio/mpeg-L1': 'MP1',
  'audio/raw': 'PCM',
  'audio/amr-wb': 'AMR-WB',
  'audio/3gpp': 'AMR-NB',
};

const SUBTITLE_FORMATS: Record<string, string> = {
  'application/x-subrip': 'SubRip (SRT)',
  'text/x-ssa': 'ASS / SSA',
  'text/x-ass': 'ASS / SSA',
  'text/vtt': 'WebVTT',
  'application/pgs': 'PGS (Blu-ray)',
  'application/vobsub': 'VobSub (DVD)',
  'application/dvbsubs': 'DVB Subtitles',
  'application/ttml+xml': 'TTML',
  'application/cea-608': 'CEA-608',
  'application/cea-708': 'CEA-708',
  'application/x-quicktime-tx3g': 'Timed Text (TX3G)',
  'application/mp4': 'Timed Text (MP4)',
  'text/plain': 'Plain text',
};

const AVC_PROFILES: Record<number, string> = {
  0x01: 'Baseline',
  0x02: 'Main',
  0x04: 'Extended',
  0x08: 'High',
  0x10: 'High 10',
  0x20: 'High 4:2:2',
  0x40: 'High 4:4:4',
  0x10000: 'Constrained Baseline',
  0x80000: 'Constrained High',
};

const AVC_LEVELS: Record<number, string> = {
  0x01: '1', 0x02: '1b', 0x04: '1.1', 0x08: '1.2', 0x10: '1.3',
  0x20: '2', 0x40: '2.1', 0x80: '2.2',
  0x100: '3', 0x200: '3.1', 0x400: '3.2',
  0x800: '4', 0x1000: '4.1', 0x2000: '4.2',
  0x4000: '5', 0x8000: '5.1', 0x10000: '5.2',
  0x20000: '6', 0x40000: '6.1', 0x80000: '6.2',
};

const HEVC_PROFILES: Record<number, string> = {
  0x01: 'Main',
  0x02: 'Main 10',
  0x04: 'Main Still',
  0x1000: 'Main 10 HDR10',
  0x2000: 'Main 10 HDR10+',
};

const HEVC_LEVELS: Record<number, string> = {
  0x01: '1 (Main)', 0x02: '1 (High)',
  0x04: '2 (Main)', 0x08: '2 (High)',
  0x10: '2.1 (Main)', 0x20: '2.1 (High)',
  0x40: '3 (Main)', 0x80: '3 (High)',
  0x100: '3.1 (Main)', 0x200: '3.1 (High)',
  0x400: '4 (Main)', 0x800: '4 (High)',
  0x1000: '4.1 (Main)', 0x2000: '4.1 (High)',
  0x4000: '5 (Main)', 0x8000: '5 (High)',
  0x10000: '5.1 (Main)', 0x20000: '5.1 (High)',
  0x40000: '5.2 (Main)', 0x80000: '5.2 (High)',
  0x100000: '6 (Main)', 0x200000: '6 (High)',
  0x400000: '6.1 (Main)', 0x800000: '6.1 (High)',
  0x1000000: '6.2 (Main)', 0x2000000: '6.2 (High)',
};

const VP9_PROFILES: Record<number, string> = {
  0x01: 'Profile 0 (8-bit)',
  0x02: 'Profile 1 (8-bit 4:2:2/4:4:4)',
  0x04: 'Profile 2 (10/12-bit)',
  0x08: 'Profile 3 (10/12-bit 4:2:2/4:4:4)',
  0x1000: 'Profile 2 HDR',
  0x2000: 'Profile 3 HDR',
  0x4000: 'Profile 2 HDR10+',
  0x8000: 'Profile 3 HDR10+',
};

const AV1_PROFILES: Record<number, string> = {
  0x01: 'Main (8-bit)',
  0x02: 'Main (10-bit)',
  0x1000: 'Main 10 HDR10',
  0x2000: 'Main 10 HDR10+',
};

const AAC_PROFILES: Record<number, string> = {
  1: 'Main',
  2: 'LC',
  3: 'SSR',
  4: 'LTP',
  5: 'HE-AAC',
  6: 'Scalable',
  17: 'ER-LC',
  23: 'LD',
  29: 'HE-AAC v2',
  39: 'ELD',
  42: 'xHE-AAC',
};

const PCM_FORMATS: Record<number, string> = {
  2: '16-bit PCM',
  3: '8-bit PCM',
  4: '32-bit Float PCM',
  21: '24-bit PCM',
  22: '32-bit PCM',
};

const COLOR_STANDARDS: Record<number, string> = {
  1: 'BT.709',
  2: 'BT.601 (PAL)',
  4: 'BT.601 (NTSC)',
  6: 'BT.2020',
};

const COLOR_TRANSFERS: Record<number, string> = {
  1: 'Linear',
  3: 'SDR (BT.1886 / sRGB)',
  6: 'HDR10 (PQ / ST.2084)',
  7: 'HLG (Hybrid Log-Gamma)',
};

const COLOR_RANGES: Record<number, string> = {
  1: 'Full (0–255)',
  2: 'Limited (16–235)',
};

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function formatAspectRatio(width?: number, height?: number): string | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const g = gcd(width, height);
  const w = Math.round(width) / g;
  const h = Math.round(height) / g;
  const decimal = `${(width / height).toFixed(2)}:1`;
  if (w <= 32 && h <= 32) return `${w}:${h}`;
  return decimal;
}

export function formatBitrate(bps?: number | null): string | undefined {
  if (!bps || !Number.isFinite(bps) || bps <= 0) return undefined;
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  if (bps >= 1_000) return `${Math.round(bps / 1_000)} kbps`;
  return `${Math.round(bps)} bps`;
}

export function formatFrameRate(fps?: number | null): string | undefined {
  if (!fps || !Number.isFinite(fps) || fps <= 0) return undefined;
  const rounded = Math.round(fps * 1000) / 1000;
  if (Math.abs(rounded - Math.round(rounded)) < 0.02) return `${Math.round(rounded)} fps`;
  if (Math.abs(rounded - 23.976) < 0.03) return '23.976 fps';
  if (Math.abs(rounded - 29.97) < 0.03) return '29.97 fps';
  if (Math.abs(rounded - 59.94) < 0.04) return '59.94 fps';
  return `${rounded.toFixed(2)} fps`;
}

export function formatSampleRate(hz?: number | null): string | undefined {
  if (!hz || !Number.isFinite(hz) || hz <= 0) return undefined;
  return `${(hz / 1000).toFixed(hz % 1000 === 0 ? 0 : 1)} kHz`;
}

export function formatChannels(channels?: number | null): string | undefined {
  if (!channels || channels <= 0) return undefined;
  if (channels === 1) return 'Mono (1 ch)';
  if (channels === 2) return 'Stereo (2 ch)';
  if (channels === 3) return '2.1 (3 ch)';
  if (channels === 6) return '5.1 Surround (6 ch)';
  if (channels === 8) return '7.1 Surround (8 ch)';
  return `${channels} channels`;
}

export function resolutionLabel(width?: number, height?: number): string | undefined {
  if (!width || !height) return undefined;
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  if (shortSide >= 4320 || longSide >= 7680) return '8K UHD';
  if (shortSide >= 2160 || longSide >= 3840) return '4K UHD';
  if (shortSide >= 1440 || longSide >= 2560) return '1440p QHD';
  if (shortSide >= 1080 || longSide >= 1920) return '1080p FHD';
  if (shortSide >= 720 || longSide >= 1280) return '720p HD';
  return `${shortSide}p`;
}

function cleanMimeName(mime: string, prefix: string): string {
  return mime.replace(new RegExp(`^${prefix}/(x-)?`, 'i'), '').toUpperCase();
}

function containerFromFile(title: string, containerMime?: string | null): string | undefined {
  const mime = containerMime?.toLowerCase().trim();
  if (mime && CONTAINER_NAMES[mime]) return CONTAINER_NAMES[mime];
  const ext = title.split('.').pop()?.toLowerCase();
  if (ext && EXTENSION_CONTAINERS[ext]) return EXTENSION_CONTAINERS[ext];
  if (mime) return cleanMimeName(mime, 'video');
  return ext ? ext.toUpperCase() : undefined;
}

function videoProfileLevel(mime: string, profile?: number | null, level?: number | null): string | undefined {
  let profileName: string | undefined;
  let levelName: string | undefined;
  if (mime === 'video/avc' || mime === 'video/h264') {
    if (profile != null) profileName = AVC_PROFILES[profile];
    if (level != null) levelName = AVC_LEVELS[level];
  } else if (mime === 'video/hevc' || mime === 'video/h265') {
    if (profile != null) profileName = HEVC_PROFILES[profile];
    if (level != null) levelName = HEVC_LEVELS[level];
  } else if (mime === 'video/x-vnd.on2.vp9' || mime === 'video/vp9') {
    if (profile != null) profileName = VP9_PROFILES[profile];
  } else if (mime === 'video/av01') {
    if (profile != null) profileName = AV1_PROFILES[profile];
  }
  if (profileName && levelName) return `${profileName} @ L${levelName}`;
  if (profileName) return profileName;
  if (levelName) return `Level ${levelName}`;
  return undefined;
}

function inferBitDepth(
  mime: string,
  profile?: number | null,
  colorTransfer?: number | null,
  bitsPerSample?: number | null,
): number | undefined {
  if (bitsPerSample && bitsPerSample >= 8 && bitsPerSample <= 16) return bitsPerSample;
  if (mime === 'video/avc' && profile === 0x10) return 10;
  if (mime === 'video/hevc' && profile != null && [0x02, 0x1000, 0x2000].includes(profile)) return 10;
  if (mime === 'video/av01' && profile != null && [0x02, 0x1000, 0x2000].includes(profile)) return 10;
  if ((mime === 'video/x-vnd.on2.vp9' || mime === 'video/vp9') && profile != null && [0x04, 0x08, 0x1000, 0x2000, 0x4000, 0x8000].includes(profile)) return 10;
  if (colorTransfer === 6 || colorTransfer === 7) return 10;
  return undefined;
}

function dynamicRangeLabel(mime: string, colorTransfer?: number | null, hasHdrStaticInfo?: boolean, profile?: number | null): string | undefined {
  if (mime === 'video/dolby-vision') return 'Dolby Vision';
  if (profile === 0x2000 || profile === 0x4000 || profile === 0x8000) return 'HDR10+';
  if (colorTransfer === 6) return 'HDR10 (PQ)';
  if (colorTransfer === 7) return 'HLG';
  if (hasHdrStaticInfo || profile === 0x1000) return 'HDR10';
  return colorTransfer != null ? COLOR_TRANSFERS[colorTransfer] : undefined;
}

function isSubtitleMime(mime: string): boolean {
  if (!mime) return false;
  if (mime.startsWith('text/')) return true;
  return /subrip|pgs|vobsub|dvbsubs|ttml|cea-608|cea-708|tx3g|subtitle|caption|^application\/mp4$/i.test(mime);
}

function parseNativeResult(video: Video, size: number, raw: NativeInspectResult, createdAt?: number, localPath?: string): VideoInfo {
  const tracks = raw.tracks ?? [];
  const videoStreams: VideoStreamInfo[] = [];
  const audioStreams: AudioStreamInfo[] = [];
  const subtitleStreams: SubtitleStreamInfo[] = [];
  const otherStreams: OtherStreamInfo[] = [];

  for (const t of tracks) {
    const mime = (t.mime ?? '').toLowerCase();
    if (mime.startsWith('video/')) {
      const colorStandard = t.colorStandard ?? raw.colorStandard ?? null;
      const colorTransfer = t.colorTransfer ?? raw.colorTransfer ?? null;
      const colorRange = t.colorRange ?? raw.colorRange ?? null;
      const w = t.width ?? raw.width ?? (video.width || undefined);
      const h = t.height ?? raw.height ?? (video.height || undefined);
      const dw = t.displayWidth ?? undefined;
      const dh = t.displayHeight ?? undefined;
      const fps = t.frameRate && t.frameRate > 0 ? t.frameRate : (raw.captureFrameRate && raw.captureFrameRate > 0 ? raw.captureFrameRate : undefined);
      videoStreams.push({
        index: videoStreams.length + 1,
        codec: VIDEO_CODECS[mime] ?? cleanMimeName(mime, 'video'),
        profileLevel: videoProfileLevel(mime, t.profile, t.level),
        mime,
        width: w,
        height: h,
        displayWidth: dw,
        displayHeight: dh,
        aspectRatio: formatAspectRatio(dw ?? w, dh ?? h),
        frameRate: fps,
        bitrate: t.bitrate && t.bitrate > 0 ? t.bitrate : undefined,
        bitDepth: inferBitDepth(mime, t.profile, colorTransfer, raw.bitsPerSample),
        rotation: t.rotation ?? raw.rotation ?? undefined,
        colorSpace: colorStandard != null ? COLOR_STANDARDS[colorStandard] : undefined,
        dynamicRange: dynamicRangeLabel(mime, colorTransfer, t.hasHdrStaticInfo, t.profile),
        colorRange: colorRange != null ? COLOR_RANGES[colorRange] : undefined,
        isDefault: t.isDefault,
      });
    } else if (mime.startsWith('audio/')) {
      const lang = languageName(t.language);
      const aacProfile = t.aacProfile ?? (mime === 'audio/mp4a-latm' ? t.profile : null);
      const baseCodec = AUDIO_CODECS[mime] ?? cleanMimeName(mime, 'audio');
      const codec = aacProfile && AAC_PROFILES[aacProfile] ? `${baseCodec} (${AAC_PROFILES[aacProfile]})` : baseCodec;
      audioStreams.push({
        index: audioStreams.length + 1,
        title: lang || `Audio ${audioStreams.length + 1}`,
        language: lang || undefined,
        codec,
        mime,
        channels: t.channels ?? undefined,
        channelLayout: formatChannels(t.channels),
        sampleRate: t.sampleRate && t.sampleRate > 0 ? t.sampleRate : undefined,
        bitrate: t.bitrate && t.bitrate > 0 ? t.bitrate : undefined,
        pcmFormat: t.pcmEncoding != null ? PCM_FORMATS[t.pcmEncoding] : undefined,
        isDefault: t.isDefault,
        isForced: t.isForced,
      });
    } else if (isSubtitleMime(mime)) {
      const lang = languageName(t.language);
      subtitleStreams.push({
        index: subtitleStreams.length + 1,
        title: lang || `Subtitle ${subtitleStreams.length + 1}`,
        language: lang || undefined,
        format: SUBTITLE_FORMATS[mime] ?? cleanMimeName(mime, 'application'),
        mime,
        isDefault: t.isDefault,
        isForced: t.isForced,
        isAutoselect: t.isAutoselect,
      });
    } else if (mime) {
      otherStreams.push({ index: t.index + 1, mime });
    }
  }

  const duration = raw.durationMs && raw.durationMs > 0 ? raw.durationMs / 1000 : video.duration;
  const rawBitrate = raw.overallBitrate && raw.overallBitrate > 0 ? raw.overallBitrate : undefined;
  const estimatedBitrate = !rawBitrate && size > 0 && duration > 0 ? Math.round((size * 8) / duration) : undefined;

  return {
    container: containerFromFile(video.title, raw.containerMime),
    containerMime: raw.containerMime ?? undefined,
    duration,
    size,
    overallBitrate: rawBitrate ?? estimatedBitrate,
    bitrateEstimated: !rawBitrate && !!estimatedBitrate,
    width: videoStreams[0]?.width ?? raw.width ?? (video.width || undefined),
    height: videoStreams[0]?.height ?? raw.height ?? (video.height || undefined),
    rotation: videoStreams[0]?.rotation ?? raw.rotation ?? undefined,
    createdAt,
    localPath,
    tags: {
      title: cleanMetadataText(raw.title) || undefined,
      artist: cleanMetadataText(raw.artist) || undefined,
      album: cleanMetadataText(raw.album) || undefined,
      genre: cleanMetadataText(raw.genre) || undefined,
      date: cleanMetadataText(raw.date) || undefined,
      writer: cleanMetadataText(raw.writer) || undefined,
    },
    videoStreams,
    audioStreams,
    subtitleStreams,
    otherStreams,
    source: 'native',
  };
}

const VIDEO_RANGE_LABELS: Record<string, string> = {
  sdr: 'SDR',
  hlg: 'HLG',
  pq: 'HDR10 (PQ)',
};

function trackLabel(track: AudioTrack | SubtitleTrack, fallback: string): string {
  const lang = languageName(track.language);
  const name = cleanMetadataText(track.name);
  const label = cleanMetadataText(track.label);
  const generic = (v: string) => /^(audio|track|stream|subtitle|cc)(\s*#?\s*\d+)?$/i.test(v);
  if (name && !generic(name)) return lang && name.toLowerCase() !== lang.toLowerCase() ? `${lang} — ${name}` : name;
  if (lang) return lang;
  if (label && !generic(label)) return label;
  return fallback;
}

export type Cancellation = {
  readonly cancelled: boolean;
  onCancel: (listener: () => void) => () => void;
};

export function createCancellation(): Cancellation & { cancel: () => void } {
  let cancelled = false;
  const listeners = new Set<() => void>();
  return {
    get cancelled() {
      return cancelled;
    },
    onCancel(listener: () => void) {
      if (cancelled) {
        listener();
        return () => {};
      }
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      listeners.forEach((fn) => fn());
      listeners.clear();
    },
  };
}

async function inspectWithPlayer(
  video: Video,
  size: number,
  cancel: Cancellation,
  createdAt?: number,
  localPath?: string,
): Promise<VideoInfo | null> {
  const playable = video.uri.startsWith('file://')
    ? video.uri.replace(/#/g, '%23').replace(/\?/g, '%3F')
    : video.uri;

  let player: ReturnType<typeof createVideoPlayer> | null = null;
  try {
    player = createVideoPlayer(null);
    player.muted = true;
    player.volume = 0;

    const payload = await new Promise<{
      duration: number;
      availableVideoTracks: VideoTrack[];
      availableAudioTracks: AudioTrack[];
      availableSubtitleTracks: SubtitleTrack[];
    } | null>((resolve) => {
      let settled = false;
      const finish = (result: {
        duration: number;
        availableVideoTracks: VideoTrack[];
        availableAudioTracks: AudioTrack[];
        availableSubtitleTracks: SubtitleTrack[];
      } | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        loadSub.remove();
        statusSub.remove();
        unsubCancel();
        resolve(result);
      };
      const unsubCancel = cancel.onCancel(() => finish(null));
      const timer = setTimeout(() => finish(null), 3500);
      const loadSub = player!.addListener('sourceLoad', (event) => finish(event));
      const statusSub = player!.addListener('statusChange', ({ status }) => {
        if (status === 'error') finish(null);
      });
      player!.replaceAsync({ uri: playable }).catch(() => finish(null));
    });

    if (!payload || cancel.cancelled) return null;

    const duration = payload.duration > 0 ? payload.duration : video.duration;
    const videoStreams: VideoStreamInfo[] = payload.availableVideoTracks.map((t, i) => {
      const mime = (t.mimeType ?? '').toLowerCase();
      const w = t.size?.width || (video.width || undefined);
      const h = t.size?.height || (video.height || undefined);
      return {
        index: i + 1,
        codec: (mime && VIDEO_CODECS[mime]) || (mime ? cleanMimeName(mime, 'video') : 'Video'),
        mime: mime || undefined,
        width: w,
        height: h,
        aspectRatio: formatAspectRatio(w, h),
        frameRate: t.frameRate ?? undefined,
        bitrate: t.averageBitrate ?? t.peakBitrate ?? undefined,
        dynamicRange: t.videoRange ? VIDEO_RANGE_LABELS[t.videoRange] ?? t.videoRange.toUpperCase() : undefined,
        isSupported: t.isSupported,
      };
    });

    const audioStreams: AudioStreamInfo[] = payload.availableAudioTracks.map((t, i) => ({
      index: i + 1,
      title: trackLabel(t, `Audio ${i + 1}`),
      language: languageName(t.language) || undefined,
      codec: 'Audio stream',
    }));

    const subtitleStreams: SubtitleStreamInfo[] = payload.availableSubtitleTracks.map((t, i) => ({
      index: i + 1,
      title: trackLabel(t, `Subtitle ${i + 1}`),
      language: languageName(t.language) || undefined,
      format: 'Embedded subtitle',
    }));

    const estimatedBitrate = size > 0 && duration > 0 ? Math.round((size * 8) / duration) : undefined;
    return {
      container: containerFromFile(video.title),
      duration,
      size,
      overallBitrate: videoStreams[0]?.bitrate ?? estimatedBitrate,
      bitrateEstimated: !videoStreams[0]?.bitrate && !!estimatedBitrate,
      width: videoStreams[0]?.width ?? (video.width || undefined),
      height: videoStreams[0]?.height ?? (video.height || undefined),
      createdAt,
      localPath,
      tags: {},
      videoStreams,
      audioStreams,
      subtitleStreams,
      otherStreams: [],
      source: 'player',
    };
  } catch {
    return null;
  } finally {
    try {
      player?.release();
    } catch {
      // Ignore cleanup errors.
    }
  }
}

export function buildBasicVideoInfo(video: Video): VideoInfo {
  const size = fileSize(video.uri);
  const duration = video.duration;
  const estimatedBitrate = size > 0 && duration > 0 ? Math.round((size * 8) / duration) : undefined;
  const decoded = safeDecode(video.uri.replace(/^file:\/\//, ''));
  return {
    container: containerFromFile(video.title),
    duration,
    size,
    overallBitrate: estimatedBitrate,
    bitrateEstimated: !!estimatedBitrate,
    width: video.width || undefined,
    height: video.height || undefined,
    localPath: decoded,
    tags: {},
    videoStreams: video.width && video.height
      ? [{
          index: 1,
          codec: 'Unknown',
          width: video.width,
          height: video.height,
          aspectRatio: formatAspectRatio(video.width, video.height),
        }]
      : [],
    audioStreams: [],
    subtitleStreams: [],
    otherStreams: [],
    source: 'basic',
  };
}

const infoCache = new Map<string, VideoInfo>();
const MAX_CACHE = 40;

function rememberCache(key: string, value: VideoInfo) {
  if (infoCache.has(key)) infoCache.delete(key);
  infoCache.set(key, value);
  if (infoCache.size > MAX_CACHE) {
    const oldest = infoCache.keys().next().value;
    if (oldest) infoCache.delete(oldest);
  }
}

export async function inspectVideoInfo(video: Video, cancel: Cancellation): Promise<VideoInfo> {
  const size = fileSize(video.uri);
  const cacheKey = `${video.uri}|${video.modified}|${size}`;
  const cached = infoCache.get(cacheKey);
  if (cached) return cached;

  const assetInfoPromise = MediaLibrary.getAssetInfoAsync(video.id).catch(() => null);
  const nativePromise = uiConfig.enableNativeVideoInspect && native?.inspectVideo
    ? native.inspectVideo(video.uri).catch(() => null)
    : Promise.resolve(null);

  const [assetInfo, nativeRaw] = await Promise.all([assetInfoPromise, nativePromise]);
  if (cancel.cancelled) return buildBasicVideoInfo(video);

  const createdAt = assetInfo?.creationTime && assetInfo.creationTime > 0 ? assetInfo.creationTime : undefined;
  const localPath = assetInfo?.localUri
    ? safeDecode(assetInfo.localUri.replace(/^file:\/\//, ''))
    : safeDecode(video.uri.replace(/^file:\/\//, ''));

  if (nativeRaw && (nativeRaw.tracks?.length || nativeRaw.containerMime || nativeRaw.overallBitrate)) {
    const parsed = parseNativeResult(video, size, nativeRaw, createdAt, localPath);
    if (parsed.videoStreams.length > 0 || parsed.audioStreams.length > 0 || parsed.subtitleStreams.length > 0) {
      rememberCache(cacheKey, parsed);
      return parsed;
    }
  }

  const fromPlayer = await inspectWithPlayer(video, size, cancel, createdAt, localPath);
  if (fromPlayer) {
    rememberCache(cacheKey, fromPlayer);
    return fromPlayer;
  }

  const basic: VideoInfo = {
    ...buildBasicVideoInfo(video),
    containerMime: nativeRaw?.containerMime ?? undefined,
    container: containerFromFile(video.title, nativeRaw?.containerMime),
    createdAt,
    localPath,
  };
  rememberCache(cacheKey, basic);
  return basic;
}
