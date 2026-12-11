import { Badge, Spinner, Text } from 'panelui-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatSize, formatTime } from '../lib/format';
import { playbackStore } from '../lib/store';
import type { Video } from '../lib/types';
import {
  buildBasicVideoInfo, createCancellation, formatBitrate, formatFrameRate, formatSampleRate,
  inspectVideoInfo, resolutionLabel, type VideoInfo,
} from '../lib/video-info';
import { spacing } from '../theme';
import { Group, Sheet } from './ui';

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text size="xs" weight="medium" muted>{label}</Text>
      <Text selectable size="sm">{value}</Text>
    </View>
  );
}

function formatStreamFlags(opts: { isDefault?: boolean; isForced?: boolean; isAutoselect?: boolean }): string | null {
  const flags = [
    opts.isDefault ? 'Default' : null,
    opts.isForced ? 'Forced' : null,
    opts.isAutoselect && !opts.isDefault ? 'Auto' : null,
  ].filter(Boolean);
  return flags.length ? flags.join(' · ') : null;
}

export function VideoInfoSheet({ video, onClose }: { video: Video; onClose: () => void }) {
  const saved = playbackStore.useSelector((all) => all[video.uri]);
  const [info, setInfo] = useState<VideoInfo>(() => buildBasicVideoInfo(video));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cancellation = createCancellation();
    setInfo(buildBasicVideoInfo(video));
    setLoading(true);
    inspectVideoInfo(video, cancellation)
      .then((result) => {
        if (!cancellation.cancelled) setInfo(result);
      })
      .finally(() => {
        if (!cancellation.cancelled) setLoading(false);
      });
    return () => cancellation.cancel();
  }, [video.id, video.uri, video.modified]);

  const duration = info.duration ?? video.duration;
  const bitrateLabel = formatBitrate(info.overallBitrate);
  const trackSummary = useMemo(() => {
    if (loading && info.source === 'basic') return undefined;
    const parts: string[] = [];
    if (info.videoStreams.length) parts.push(`${info.videoStreams.length} video`);
    if (info.audioStreams.length) parts.push(`${info.audioStreams.length} audio`);
    if (info.subtitleStreams.length) parts.push(`${info.subtitleStreams.length} subtitle${info.subtitleStreams.length === 1 ? '' : 's'}`);
    if (info.otherStreams.length) parts.push(`${info.otherStreams.length} other`);
    return parts.length ? parts.join(' · ') : 'No stream details available';
  }, [loading, info]);

  const progressText = useMemo(() => {
    if (!saved || saved.duration <= 0 || saved.position <= 0) return 'Unwatched';
    const pct = Math.min(100, Math.round((saved.position / saved.duration) * 100));
    return `${formatTime(saved.position)} / ${formatTime(saved.duration)} (${pct}%)`;
  }, [saved]);

  const sizeValue = info.size > 0
    ? `${formatSize(info.size)} (${info.size.toLocaleString()} bytes)`
    : 'Unknown';

  const containerValue = info.container
    ? (info.containerMime && !info.container.toLowerCase().includes(info.containerMime.toLowerCase())
      ? `${info.container} (${info.containerMime})`
      : info.container)
    : info.containerMime;

  const showCreated = !!info.createdAt && Math.abs(info.createdAt - video.modified) > 60_000;
  const fullPath = info.localPath || `${video.folder}/${video.title}`;
  const hasTags = !!(info.tags.title || info.tags.artist || info.tags.album || info.tags.genre || info.tags.date || info.tags.writer);

  const primaryVideo = info.videoStreams[0];
  const summaryBadges = useMemo(() => {
    const list: string[] = [];
    if (info.container) list.push(info.container.replace(/^Matroska \((.+)\)$/, '$1').replace(/^MPEG-4 \((.+)\)$/, '$1'));
    const quality = resolutionLabel(info.width, info.height);
    if (quality) list.push(quality);
    if (primaryVideo && primaryVideo.codec !== 'Unknown') list.push(primaryVideo.codec);
    if (primaryVideo?.bitDepth) list.push(`${primaryVideo.bitDepth}-bit`);
    if (primaryVideo?.dynamicRange && primaryVideo.dynamicRange !== 'SDR') list.push(primaryVideo.dynamicRange);
    if (info.audioStreams.length > 0) list.push(`${info.audioStreams.length} Audio`);
    if (info.subtitleStreams.length > 0) list.push(`${info.subtitleStreams.length} Sub${info.subtitleStreams.length === 1 ? '' : 's'}`);
    return list;
  }, [info, primaryVideo]);

  return (
    <Sheet visible title="Information" onClose={onClose}>
      <View style={styles.content}>
        {summaryBadges.length > 0 && (
          <View className="flex-row flex-wrap gap-1.5 px-4 pt-1">
            {summaryBadges.map((item) => (
              <Badge key={item} variant="secondary" size="sm">{item}</Badge>
            ))}
          </View>
        )}
        <Group title="File">
          <Detail label="Name" value={video.title} />
          {containerValue ? <Detail label="Container" value={containerValue} /> : null}
          <Detail label="Location" value={video.folder} />
          {fullPath !== `${video.folder}/${video.title}` ? <Detail label="Path" value={fullPath} /> : null}
          <Detail label="Size" value={sizeValue} />
          <Detail label="Duration" value={formatTime(duration)} />
          {bitrateLabel ? <Detail label="Overall bitrate" value={`${bitrateLabel}${info.bitrateEstimated ? ' (avg)' : ''}`} /> : null}
          {trackSummary ? <Detail label="Streams" value={trackSummary} /> : null}
          <Detail label="Modified" value={new Date(video.modified).toLocaleString()} />
          {showCreated && info.createdAt ? <Detail label="Created" value={new Date(info.createdAt).toLocaleString()} /> : null}
        </Group>

        <Group title="Playback">
          <Detail label="Progress" value={progressText} />
          {saved?.lastPlayed ? <Detail label="Last played" value={new Date(saved.lastPlayed).toLocaleString()} /> : null}
          {saved?.externalSubtitle ? <Detail label="External subtitle" value={saved.externalSubtitle.name} /> : null}
        </Group>

        {loading && (
          <View style={styles.loading}>
            <Spinner size="sm" />
            <Text size="xs" muted>Reading codec and stream details…</Text>
          </View>
        )}

        {info.videoStreams.map((stream) => {
          const quality = resolutionLabel(stream.width, stream.height);
          const dims = stream.width && stream.height ? `${stream.width} × ${stream.height}` : undefined;
          const resParts = [dims, quality, stream.aspectRatio].filter(Boolean);
          const displayDiffers = !!(
            stream.displayWidth && stream.displayHeight &&
            (stream.displayWidth !== stream.width || stream.displayHeight !== stream.height)
          );
          const codecParts = [stream.codec, stream.profileLevel].filter(Boolean).join(' · ');
          const codecValue = stream.mime && !codecParts.toLowerCase().includes(stream.mime.toLowerCase())
            ? `${codecParts} (${stream.mime})`
            : codecParts;
          const fps = formatFrameRate(stream.frameRate);
          const bitrate = formatBitrate(stream.bitrate);
          const colorParts = [stream.colorSpace, stream.colorRange].filter(Boolean).join(' · ');
          const flags = formatStreamFlags({ isDefault: stream.isDefault });

          return (
            <Group
              key={`v-${stream.index}`}
              title={info.videoStreams.length > 1 ? `Video #${stream.index}` : 'Video'}>
              {stream.codec !== 'Unknown' ? <Detail label="Codec" value={codecValue} /> : null}
              {resParts.length > 0 ? <Detail label="Resolution" value={resParts.join(' · ')} /> : null}
              {displayDiffers ? <Detail label="Display size" value={`${stream.displayWidth} × ${stream.displayHeight}`} /> : null}
              {fps ? <Detail label="Frame rate" value={fps} /> : null}
              {bitrate ? <Detail label="Bitrate" value={bitrate} /> : null}
              {stream.bitDepth ? <Detail label="Bit depth" value={`${stream.bitDepth}-bit`} /> : null}
              {stream.dynamicRange ? <Detail label="Dynamic range" value={stream.dynamicRange} /> : null}
              {colorParts ? <Detail label="Color" value={colorParts} /> : null}
              {stream.rotation ? <Detail label="Rotation" value={`${stream.rotation}°`} /> : null}
              {stream.isSupported !== undefined ? (
                <Detail label="Device decoder" value={stream.isSupported ? 'Supported' : 'Software / fallback'} />
              ) : null}
              {flags ? <Detail label="Flags" value={flags} /> : null}
            </Group>
          );
        })}

        {!loading && info.audioStreams.length === 0 && info.source !== 'basic' && (
          <Group title="Audio">
            <Detail label="Tracks" value="No audio tracks found" />
          </Group>
        )}

        {info.audioStreams.map((stream) => {
          const codecValue = stream.mime && !stream.codec.toLowerCase().includes(stream.mime.toLowerCase())
            ? `${stream.codec} (${stream.mime})`
            : stream.codec;
          const sampleRate = formatSampleRate(stream.sampleRate);
          const bitrate = formatBitrate(stream.bitrate);
          const flags = formatStreamFlags({ isDefault: stream.isDefault, isForced: stream.isForced });

          return (
            <Group
              key={`a-${stream.index}`}
              title={info.audioStreams.length > 1 ? `Audio #${stream.index}` : 'Audio'}>
              <Detail label="Track" value={stream.title} />
              <Detail label="Codec" value={codecValue} />
              {stream.channelLayout ? <Detail label="Channels" value={stream.channelLayout} /> : null}
              {sampleRate ? <Detail label="Sample rate" value={sampleRate} /> : null}
              {bitrate ? <Detail label="Bitrate" value={bitrate} /> : null}
              {stream.pcmFormat ? <Detail label="Sample format" value={stream.pcmFormat} /> : null}
              {flags ? <Detail label="Flags" value={flags} /> : null}
            </Group>
          );
        })}

        {info.subtitleStreams.length > 0 && (
          <Group title={info.subtitleStreams.length > 1 ? `Subtitles (${info.subtitleStreams.length})` : 'Subtitles'}>
            {info.subtitleStreams.map((stream) => {
              const flags = formatStreamFlags({
                isDefault: stream.isDefault,
                isForced: stream.isForced,
                isAutoselect: stream.isAutoselect,
              });
              const detail = [
                stream.format,
                stream.mime && !stream.format.toLowerCase().includes(stream.mime.toLowerCase()) ? stream.mime : null,
                flags,
              ].filter(Boolean).join(' · ');
              return (
                <Detail
                  key={`s-${stream.index}`}
                  label={`#${stream.index} · ${stream.title}`}
                  value={detail}
                />
              );
            })}
          </Group>
        )}

        {info.otherStreams.length > 0 && (
          <Group title="Other tracks">
            {info.otherStreams.map((stream) => (
              <Detail key={`o-${stream.index}`} label={`Track #${stream.index}`} value={stream.mime} />
            ))}
          </Group>
        )}

        {hasTags && (
          <Group title="Metadata">
            {info.tags.title ? <Detail label="Title" value={info.tags.title} /> : null}
            {info.tags.artist ? <Detail label="Artist" value={info.tags.artist} /> : null}
            {info.tags.album ? <Detail label="Album" value={info.tags.album} /> : null}
            {info.tags.genre ? <Detail label="Genre" value={info.tags.genre} /> : null}
            {info.tags.date ? <Detail label="Date" value={info.tags.date} /> : null}
            {info.tags.writer ? <Detail label="Writer" value={info.tags.writer} /> : null}
          </Group>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.md },
  row: { paddingHorizontal: spacing.md, paddingVertical: 11, gap: 2 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md, paddingTop: spacing.md },
});
