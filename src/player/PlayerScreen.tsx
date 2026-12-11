import { useEventListener } from 'expo';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router, useIsFocused } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView, type AudioTrack, type SubtitleTrack, type VideoSize } from 'expo-video';
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, PixelRatio, Platform, StatusBar as RNStatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Glass } from '../components/glass';
import { Button, Icon } from '../components/ui';
import { showAlert } from '../lib/dialog';
import { clamp, formatTime } from '../lib/format';
import { getQueue, setQueueIndex, subscribeQueue } from '../lib/play';
import { resolveSource } from '../lib/sources';
import { addToHistory, playbackStore, prefsStore, savePlayback, setPrefs } from '../lib/store';
import { audioTrackKey, audioTrackName, selectedAudioTrackKey } from '../lib/audio-tracks';
import { parseSubtitles, type Cue } from '../lib/subtitles';
import type { ContentScale, LoopMode, PlaybackState, PlayItem } from '../lib/types';
import { useColors, usePlayerTone } from '../theme';
import { Controls, UnlockButton, type Panel } from './Controls';
import { GestureLayer, type Feedback, type ZoomValues } from './gestures';
import { finishedForReal, neighbour, playOrder } from './queue-order';
import { Option, SidePanel } from './SidePanel';
import { SubtitleOverlay } from './SubtitleOverlay';
import { releaseBrightness, readBrightness, showSystemVolumeUI, watchVolume, writeBrightness } from './system';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4];
const SCALES: [ContentScale, string][] = [['fit', 'Best fit'], ['stretch', 'Stretch'], ['crop', 'Crop'], ['original', '100%']];
const CONTENT_FIT = { fit: 'contain', stretch: 'fill', crop: 'cover', original: 'contain' } as const;
const NEXT_LOOP: Record<LoopMode, LoopMode> = { off: 'one', one: 'all', all: 'off' };

const trackKey = (t: SubtitleTrack | AudioTrack) => `${t.language}|${t.label}`;
const trackName = (t: SubtitleTrack | AudioTrack) => t.label || t.name || t.language || 'Unknown track';
const speaks = (t: SubtitleTrack | AudioTrack, language: string) => !!language && !!t.language?.toLowerCase().startsWith(language);

function createChannel<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (next: T) => {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((l) => l());
    },
  };
}

type FeedbackChannel = ReturnType<typeof createChannel<Feedback>>;

const volumeIcon = (value: number) =>
  value <= 0 ? 'volume-mute' : value < 0.34 ? 'volume-low' : value < 0.67 ? 'volume-medium' : 'volume-high';

const FeedbackOverlay = memo(function FeedbackOverlay({ channel }: { channel: FeedbackChannel }) {
  const feedback = useSyncExternalStore(channel.subscribe, channel.get);
  const tone = usePlayerTone();
  if (!feedback) return null;
  const text = [styles.big, { color: tone.fg }];
  return (
    <View style={styles.feedback} pointerEvents="none" accessibilityLiveRegion="polite">
      <Glass onMedia style={styles.bubble}>
        {feedback.kind === 'seek' && (
          <Text style={text}>
            {formatTime(feedback.time)}  [{feedback.delta < 0 ? '-' : '+'}{formatTime(Math.abs(feedback.delta))}]
          </Text>
        )}
        {(feedback.kind === 'volume' || feedback.kind === 'brightness') && (
          <>
            <Icon name={feedback.kind === 'volume' ? volumeIcon(feedback.value) : 'sunny'} color={tone.fg} />
            <View style={[styles.levelTrack, { backgroundColor: tone.track }]}>
              <View style={[styles.levelFill, { backgroundColor: tone.fg, width: `${Math.round(feedback.value * 100)}%` }]} />
            </View>
            <Text style={[text, styles.level]}>{Math.round(feedback.value * 100)}%</Text>
          </>
        )}
        {feedback.kind === 'text' && <Text style={text}>{feedback.text}</Text>}
      </Glass>
    </View>
  );
});

export function PlayerScreen() {
  const queue = useSyncExternalStore(subscribeQueue, getQueue);
  const item: PlayItem | undefined = queue.items[queue.index];
  const prefs = prefsStore.use();
  const colors = useColors();

  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.25;
    p.keepScreenOnWhilePlaying = true;
  });
  const view = useRef<VideoView>(null);
  const focused = useRef(true);
  const isFocused = useIsFocused();
  useEffect(() => { focused.current = isFocused; }, [isFocused]);

  const timeChannel = useMemo(() => createChannel(0), []);
  const feedbackChannel = useMemo(() => createChannel<Feedback>(null), []);

  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [videoSize, setVideoSize] = useState<VideoSize | null>(null);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [audioKey, setAudioKey] = useState('');
  const [subtitle, setSubtitle] = useState('off');
  const [cues, setCues] = useState<Cue[]>([]);
  const [externalName, setExternalName] = useState('');
  const [delay, setDelay] = useState(0);
  const [speed, setSpeed] = useState(prefs.speed);
  const [scale, setScale] = useState<ContentScale>(prefs.scale);
  const [controls, setControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [inPip, setInPip] = useState(false);
  const [rotation, setRotation] = useState<'landscape' | 'portrait' | null>(null);
  const [retry, setRetry] = useState(0);

  const zoomScale = useSharedValue(1);
  const zoomX = useSharedValue(0);
  const zoomY = useSharedValue(0);
  const zoom = useMemo<ZoomValues>(() => ({ scale: zoomScale, x: zoomX, y: zoomY }), [zoomScale, zoomX, zoomY]);
  const resetZoom = useCallback(() => {
    zoomScale.value = 1;
    zoomX.value = 0;
    zoomY.value = 0;
  }, [zoomScale, zoomX, zoomY]);
  const stageZoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: zoomX.value }, { translateY: zoomY.value }, { scale: zoomScale.value }],
  }));

  const order = useMemo(
    () => playOrder(queue.items.length, getQueue().index, prefs.shuffle),
    [queue.session, queue.items.length, prefs.shuffle],
  );
  const wrap = prefs.loop === 'all';
  const next = neighbour(order, queue.index, 1, wrap);
  const previous = neighbour(order, queue.index, -1, wrap);

  // `pending` is being loaded; `loaded` is on screen and may have its progress saved.
  const pending = useRef<PlayItem | null>(null);
  const loaded = useRef<PlayItem | null>(null);
  const progress = useRef({ position: 0, duration: 0, savedAt: 0 });
  // The address actually playing: an R2 video stands for a signed link or a downloaded file.
  const source = useRef<string | null>(null);
  const boostFrom = useRef<number | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scrubbing = useRef(false);
  const seekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastSeekAt = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const lastOrientationLock = useRef<ScreenOrientation.OrientationLock | null>(null);
  const brightness = useRef<{ original: number | null; current: number | null }>({ original: null, current: null });

  const leave = useCallback(() => {
    player.pause();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [player]);

  const persist = useCallback(() => {
    const current = loaded.current;
    const { position, duration } = progress.current;
    if (!current || duration <= 0) return;
    progress.current.savedAt = Date.now();
    savePlayback(current.uri, { position, duration, lastPlayed: Date.now() });
  }, []);

  const remember = (patch: Partial<PlaybackState>) => {
    if (loaded.current && prefs.rememberSelections) savePlayback(loaded.current.uri, patch);
  };

  // Load whatever the queue points at.
  // Leaving the player must give the system bars back, or the clock and battery stay hidden.
  useEffect(() => () => {
    RNStatusBar.setHidden(false);
    if (Platform.OS === 'android') NavigationBar.setHidden(false);
  }, []);

  useEffect(() => {
    if (!item) {
      leave();
      return;
    }
    persist();
    loaded.current = null;
    pending.current = item;
    source.current = null;
    scrubbing.current = false;
    pendingSeek.current = null;
    if (seekTimer.current) { clearTimeout(seekTimer.current); seekTimer.current = undefined; }
    progress.current = { position: 0, duration: 0, savedAt: 0 };
    timeChannel.set(0);
    setError('');
    setDuration(0);
    setVideoSize(null);
    setAudioTracks([]);
    setSubtitleTracks([]);
    setAudioKey('');
    setSubtitle('off');
    setCues([]);
    setExternalName('');
    setDelay(0);
    resetZoom();
    setRotation(null);
    (async () => {
      try {
        const { uri, headers } = await resolveSource(item);
        if (pending.current !== item) return;
        source.current = uri;
        await player.replaceAsync({ uri, headers, metadata: { title: item.title } });
        if (pending.current === item) player.play();
      } catch (e) {
        if (pending.current === item) setError(e instanceof Error ? e.message : 'This video could not be opened.');
      }
    })();
  }, [item?.uri, queue.index, queue.session, retry]);

  const loadSubtitle = async (uri: string, name: string, headers?: Record<string, string>) => {
    const owner = pending.current;
    try {
      let text: string;
      if (/^https?:/i.test(uri)) {
        const response = await fetch(uri, { headers });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        text = await response.text();
      } else text = await new File(uri).text();
      const parsed = parseSubtitles(text);
      if (!parsed.length) throw new Error('No subtitle lines found. SRT, VTT and ASS files are supported.');
      if (pending.current !== owner) return false;
      setCues(parsed);
      setExternalName(name);
      setSubtitle('external');
      player.subtitleTrack = null;
      return true;
    } catch (e) {
      if (pending.current === owner) showAlert('Could not load subtitles', e instanceof Error ? e.message : String(e));
      return false;
    }
  };

  useEventListener(player, 'sourceLoad', ({ videoSource, duration: length, availableAudioTracks, availableSubtitleTracks, availableVideoTracks }) => {
    const current = pending.current;
    const uri = videoSource && typeof videoSource === 'object' ? videoSource.uri : videoSource;
    if (!current || !source.current || (uri && uri !== source.current)) return;
    loaded.current = current;

    const saved: PlaybackState | undefined = playbackStore.get()[current.uri];
    const selections = prefs.rememberSelections ? saved : undefined;
    setDuration(length);
    setAudioTracks(availableAudioTracks);
    setSubtitleTracks(availableSubtitleTracks);
    if (availableVideoTracks[0]) setVideoSize(availableVideoTracks[0].size);

    let start = 0;
    if (prefs.resume && saved && saved.position > 1 && saved.position < length - 3) start = saved.position;
    if (start) player.currentTime = start;
    timeChannel.set(start);
    progress.current = { position: start, duration: length, savedAt: 0 };

    const rate = selections?.speed ?? prefs.speed;
    player.playbackRate = rate;
    setSpeed(rate);
    player.loop = prefs.loop === 'one';
    player.preservesPitch = true;

    const savedAudioIndex = availableAudioTracks.findIndex((track, index) =>
      audioTrackKey(track, index) === selections?.audioId ||
      `${track.language}|${track.label}` === selections?.audioId,
    );
    // Without a saved or preferred track, leave the player's own choice: it skips
    // formats the phone cannot decode, which simply taking the first track would not.
    const audio = availableAudioTracks[savedAudioIndex] ?? availableAudioTracks.find((track) => speaks(track, prefs.audioLanguage));
    if (audio) player.audioTrack = audio;
    setAudioKey(selectedAudioTrackKey(availableAudioTracks, audio ?? player.audioTrack));

    setDelay(selections?.subtitleDelay ?? 0);
    const external = selections?.externalSubtitle;
    if (selections?.subtitle === 'off') {
      player.subtitleTrack = null;
    } else if (selections?.subtitle === 'external' && external) {
      loadSubtitle(external.uri, external.name);
    } else {
      const track =
        // Some builds briefly saved this key with a space after the bar.
        availableSubtitleTracks.find((t) => trackKey(t) === selections?.subtitle?.replace('| ', '|')) ??
        availableSubtitleTracks.find((t) => speaks(t, prefs.subtitleLanguage));
      if (track) {
        player.subtitleTrack = track;
        setSubtitle(trackKey(track));
      } else if (current.subtitleUri) {
        loadSubtitle(current.subtitleUri, 'Server subtitle', current.headers);
      } else if (player.subtitleTrack) {
        setSubtitle(trackKey(player.subtitleTrack));
      }
    }
    addToHistory({ ...current, duration: length });
    savePlayback(current.uri, { duration: length, lastPlayed: Date.now() });
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!loaded.current) return;
    progress.current.position = currentTime;
    if (!scrubbing.current) timeChannel.set(currentTime);
    if (Date.now() - progress.current.savedAt > 10_000) persist();
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    setPlaying(isPlaying);
    if (!isPlaying) persist();
  });
  useEventListener(player, 'statusChange', ({ status, error: failure }) => {
    if (status === 'error') setError(failure?.message ?? 'This video could not be played.');
  });
  useEventListener(player, 'videoTrackChange', ({ videoTrack }) => {
    if (videoTrack) setVideoSize(videoTrack.size);
  });
  useEventListener(player, 'availableAudioTracksChange', ({ availableAudioTracks }) => {
    setAudioTracks(availableAudioTracks);
    setAudioKey(selectedAudioTrackKey(availableAudioTracks, player.audioTrack));
  });
  useEventListener(player, 'audioTrackChange', () => {
    setAudioKey(selectedAudioTrackKey(player.availableAudioTracks, player.audioTrack));
  });
  useEventListener(player, 'availableSubtitleTracksChange', ({ availableSubtitleTracks }) => setSubtitleTracks(availableSubtitleTracks));
  useEventListener(player, 'playToEnd', () => {
    if (player.loop) return;
    // Only a real finish of the video on screen may move the queue on.
    if (!finishedForReal({ loaded: !!loaded.current && loaded.current === pending.current, focused: focused.current, ...progress.current })) return;
    progress.current.position = progress.current.duration;
    persist();
    // A finished video stays finished: nothing more to save for it.
    loaded.current = null;
    if (prefs.autoplay && next !== null) setQueueIndex(next);
    else {
      loaded.current = pending.current;
      setControls(true);
    }
  });

  useEffect(() => {
    player.loop = prefs.loop === 'one';
  }, [prefs.loop]);

  useEffect(() => {
    player.staysActiveInBackground = prefs.backgroundPlay;
    // Keep Android's media controls in the system notification shade independently
    // from whether playback is allowed to continue after leaving Yomi.
    player.showNowPlayingNotification = Platform.OS === 'android'
      ? prefs.showMediaNotification || prefs.backgroundPlay
      : prefs.backgroundPlay;
  }, [prefs.backgroundPlay, prefs.showMediaNotification]);

  // System UI, brightness and orientation are borrowed while the player is open.
  useEffect(() => {
    showSystemVolumeUI(false);
    readBrightness().then((value) => {
      brightness.current.original = value;
      const { rememberBrightness, brightness: saved } = prefsStore.get();
      if (rememberBrightness) writeBrightness(saved);
    });
    const app = AppState.addEventListener('change', (state) => state !== 'active' && persist());
    return () => {
      app.remove();
      persist();
      clearTimeout(feedbackTimer.current);
      clearTimeout(hideTimer.current);
      clearTimeout(seekTimer.current);
      showSystemVolumeUI(true);
      const { current, original } = brightness.current;
      if (current !== null && prefsStore.get().rememberBrightness) setPrefs({ brightness: current });
      releaseBrightness(original);
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.DEFAULT).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const { OrientationLock } = ScreenOrientation;
    let lock: ScreenOrientation.OrientationLock | null = null;
    const mode = rotation ?? prefs.orientation;
    if (mode === 'landscape') lock = OrientationLock.LANDSCAPE;
    else if (mode === 'portrait') lock = OrientationLock.PORTRAIT_UP;
    else if (mode === 'auto') lock = OrientationLock.DEFAULT;
    else if (videoSize?.width) lock = videoSize.width >= videoSize.height ? OrientationLock.LANDSCAPE : OrientationLock.PORTRAIT_UP;
    if (lock !== null && lock !== lastOrientationLock.current) {
      lastOrientationLock.current = lock;
      ScreenOrientation.lockAsync(lock).catch(() => {});
    }
  }, [rotation, prefs.orientation, videoSize?.width, videoSize?.height]);

  const visible = controls && !inPip;
  const hideState = useRef({ controls, playing, panel, timeout: prefs.controlsTimeout });
  useEffect(() => { hideState.current = { controls, playing, panel, timeout: prefs.controlsTimeout }; });

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    }
  }, []);

  const scheduleHideTimer = useCallback(() => {
    clearHideTimer();
    const { controls: shown, playing: active, panel: openPanel, timeout } = hideState.current;
    if (!shown || !active || openPanel || scrubbing.current) return;
    hideTimer.current = setTimeout(() => {
      hideTimer.current = undefined;
      setControls(false);
    }, timeout * 1000);
  }, [clearHideTimer]);

  useEffect(() => {
    scheduleHideTimer();
    return clearHideTimer;
  }, [controls, playing, panel, prefs.controlsTimeout, scheduleHideTimer, clearHideTimer]);

  const show = useCallback((value: Feedback, hideAfter?: number) => {
    clearTimeout(feedbackTimer.current);
    if (value) feedbackChannel.set(value);
    if (hideAfter) feedbackTimer.current = setTimeout(() => feedbackChannel.set(null), hideAfter);
    else if (!value) feedbackChannel.set(null);
  }, [feedbackChannel]);

  // The system volume bar is hidden here, so the volume keys need an on-screen level of their own.
  useEffect(() => watchVolume((value) => {
    if (focused.current) show({ kind: 'volume', value }, 1200);
  }), [show]);

  const seek = useCallback((target: number) => {
    if (!loaded.current) return;
    const position = clamp(target, 0, progress.current.duration);
    player.currentTime = position;
    progress.current.position = position;
    timeChannel.set(position);
  }, [player, timeChannel]);

  const beginScrub = useCallback(() => {
    scrubbing.current = true;
    clearHideTimer();
    player.seekTolerance = { toleranceBefore: 1, toleranceAfter: 1 };
    player.scrubbingModeOptions = { scrubbingModeEnabled: true };
  }, [clearHideTimer, player]);

  const scrubSeek = useCallback((target: number) => {
    if (!loaded.current) return;
    const position = clamp(target, 0, progress.current.duration);
    progress.current.position = position;
    timeChannel.set(position);
    const now = Date.now();
    const elapsed = now - lastSeekAt.current;
    if (elapsed >= 110) {
      lastSeekAt.current = now;
      pendingSeek.current = null;
      if (seekTimer.current) {
        clearTimeout(seekTimer.current);
        seekTimer.current = undefined;
      }
      player.currentTime = position;
    } else {
      pendingSeek.current = position;
      if (!seekTimer.current) {
        seekTimer.current = setTimeout(() => {
          seekTimer.current = undefined;
          if (pendingSeek.current !== null && scrubbing.current) {
            lastSeekAt.current = Date.now();
            player.currentTime = pendingSeek.current;
            pendingSeek.current = null;
          }
        }, 110 - elapsed);
      }
    }
  }, [player, timeChannel]);

  const endScrub = useCallback((target: number) => {
    scrubbing.current = false;
    pendingSeek.current = null;
    if (seekTimer.current) {
      clearTimeout(seekTimer.current);
      seekTimer.current = undefined;
    }
    player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
    player.scrubbingModeOptions = { scrubbingModeEnabled: false };
    if (loaded.current) {
      const position = clamp(target, 0, progress.current.duration);
      player.currentTime = position;
      progress.current.position = position;
      timeChannel.set(position);
    }
    scheduleHideTimer();
  }, [player, scheduleHideTimer, timeChannel]);

  const togglePlay = useCallback(() => {
    scheduleHideTimer();
    if (player.playing) return player.pause();
    if (progress.current.duration > 0 && progress.current.position >= progress.current.duration - 0.5) seek(0);
    player.play();
  }, [player, scheduleHideTimer, seek]);

  const goTo = useCallback((index: number | null) => {
    if (index === null) return;
    persist();
    loaded.current = null;
    setQueueIndex(index);
  }, [persist]);

  const chooseSubtitle = (track: SubtitleTrack | null) => {
    player.subtitleTrack = track;
    const key = track ? trackKey(track) : 'off';
    setSubtitle(key);
    remember({ subtitle: key });
    setPanel(null);
  };

  const openSubtitle = async () => {
    setPanel(null);
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled) return;
    const { uri, name } = result.assets[0];
    if (await loadSubtitle(uri, name)) remember({ subtitle: 'external', externalSubtitle: { uri, name } });
  };

  const changeDelay = (by: number) => {
    const value = Math.round((delay + by) * 10) / 10;
    setDelay(value);
    remember({ subtitleDelay: value });
  };

  const changeSpeed = (value: number) => {
    const rate = Math.round(clamp(value, 0.25, 4) * 100) / 100;
    player.playbackRate = rate;
    setSpeed(rate);
    remember({ speed: rate });
  };

  const onPipStart = useCallback(() => { setInPip(true); setPanel(null); }, []);
  const onPipStop = useCallback(() => setInPip(false), []);
  const onNext = useCallback(() => goTo(next), [goTo, next]);
  const onPrevious = useCallback(() => goTo(previous), [goTo, previous]);
  const onToggleRemaining = useCallback(() => setPrefs({ showRemaining: !prefsStore.get().showRemaining }), []);
  const onLock = useCallback(() => setLocked(true), []);
  const onRotate = useCallback(() => {
    const wide = videoSize ? videoSize.width >= videoSize.height : true;
    const current = rotation ?? (prefs.orientation === 'portrait' || (prefs.orientation === 'video' && !wide) ? 'portrait' : 'landscape');
    setRotation(current === 'landscape' ? 'portrait' : 'landscape');
  }, [videoSize, rotation, prefs.orientation]);
  const onLoop = useCallback(() => setPrefs({ loop: NEXT_LOOP[prefsStore.get().loop] }), []);
  const onShuffle = useCallback(() => setPrefs({ shuffle: !prefsStore.get().shuffle }), []);
  const onPip = useCallback(() => view.current?.startPictureInPicture().catch(() => showAlert('Picture-in-picture is not available')), []);
  const onBackground = useCallback(() => {
    const nextBg = !prefsStore.get().backgroundPlay;
    setPrefs({ backgroundPlay: nextBg });
    show({ kind: 'text', text: `Background playback ${nextBg ? 'on' : 'off'}` }, 1200);
  }, [show]);

  if (!item) return <View style={styles.root} />;

  const original = scale === 'original' && videoSize?.width;

  return (
    <View style={styles.root}>
      <StatusBar hidden={!visible || locked} style="light" />
      <NavigationBar hidden={!visible || locked} />

      <View style={styles.stage} pointerEvents="none">
        <Animated.View
          style={[
            original ? { width: videoSize.width / PixelRatio.get(), height: videoSize.height / PixelRatio.get() } : StyleSheet.absoluteFill,
            stageZoomStyle,
          ]}>
          <VideoView
            ref={view}
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit={CONTENT_FIT[scale]}
            nativeControls={false}
            // A texture view can be zoomed and panned like any other view.
            surfaceType="textureView"
            allowsPictureInPicture
            startsPictureInPictureAutomatically={prefs.autoPip && playing}
            onPictureInPictureStart={onPipStart}
            onPictureInPictureStop={onPipStop}
          />
        </Animated.View>
      </View>

      <SubtitleOverlay
        active={subtitle === 'external'}
        cues={cues}
        delay={delay}
        timeChannel={timeChannel}
        prefs={prefs}
        raised={visible && !locked}
      />

      {!inPip && (
        <GestureLayer
          prefs={prefs}
          locked={locked}
          zoom={zoom}
          getTime={() => progress.current.position}
          getDuration={() => progress.current.duration}
          isPlaying={() => player.playing}
          beginScrub={beginScrub}
          scrubSeek={scrubSeek}
          endScrub={endScrub}
          skip={(seconds) => seek(progress.current.position + seconds)}
          togglePlay={togglePlay}
          toggleControls={() => setControls((c) => !c)}
          setBoost={(rate) => {
            if (rate) {
              boostFrom.current = player.playbackRate;
              player.playbackRate = rate;
            } else if (boostFrom.current !== null) {
              player.playbackRate = boostFrom.current;
              boostFrom.current = null;
            }
          }}
          getPlayerVolume={() => player.volume}
          setPlayerVolume={(v) => (player.volume = v)}
          onBrightness={(v) => (brightness.current.current = v)}
          show={show}
        />
      )}

      {!inPip && <FeedbackOverlay channel={feedbackChannel} />}

      {visible && !locked && !panel && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onTouchStart={scheduleHideTimer}>
          <Controls
            title={item.title}
            playing={playing}
            timeChannel={timeChannel}
            duration={duration}
            loop={prefs.loop}
            shuffle={prefs.shuffle}
            scale={scale}
            background={prefs.backgroundPlay}
            showRemaining={prefs.showRemaining}
            hasNext={next !== null}
            hasPrevious={previous !== null}
            size={prefs.controlSize}
            opacity={prefs.controlOpacity}
            backdrop={prefs.controlBackground}
            hidden={prefs.hiddenButtons}
            onBack={leave}
            onPlayPause={togglePlay}
            onNext={onNext}
            onPrevious={onPrevious}
            onScrubStart={beginScrub}
            onScrub={scrubSeek}
            onScrubEnd={endScrub}
            onToggleRemaining={onToggleRemaining}
            onPanel={setPanel}
            onLock={onLock}
            onRotate={onRotate}
            onLoop={onLoop}
            onShuffle={onShuffle}
            onPip={onPip}
            onBackground={onBackground}
          />
        </View>
      )}

      {locked && visible && (
        <View style={styles.unlock} pointerEvents="box-none">
          <View style={{ opacity: prefs.controlOpacity }}>
            <UnlockButton size={prefs.controlSize} backdrop={prefs.controlBackground} onPress={() => setLocked(false)} />
          </View>
        </View>
      )}

      {!!error && (
        <View style={styles.error}>
          <View style={[styles.errorCard, { backgroundColor: colors.popover, borderColor: colors.border }]}>
            <Icon name="alert-circle-outline" color={colors.danger} size={48} />
            <Text style={[styles.big, { color: colors.text }]}>Cannot play this video</Text>
            <Text style={[styles.detail, { color: colors.muted }]}>{error}</Text>
            <View style={styles.errorActions}>
              <Button label="Back" quiet onPress={leave} />
              <Button label="Retry" quiet={next !== null} onPress={() => setRetry((r) => r + 1)} />
              {next !== null && <Button label="Next" onPress={() => goTo(next)} />}
            </View>
          </View>
        </View>
      )}

      {panel === 'audio' && (
        <SidePanel title="Audio track" onClose={() => setPanel(null)}>
          {audioTracks.map((track, index) => {
            const key = audioTrackKey(track, index);
            const selected = audioKey === key;
            return (
              <Option
                key={key}
                label={audioTrackName(track, index)}
                selected={selected}
                icon={selected ? 'checkmark-circle' : 'ellipse-outline'}
                onPress={() => {
                  player.audioTrack = track;
                  setAudioKey(key);
                  remember({ audioId: key });
                  setPanel(null);
                }}
              />
            );
          })}
          {!audioTracks.length && <Option icon="information-circle-outline" label="No selectable audio tracks" onPress={() => setPanel(null)} />}
        </SidePanel>
      )}

      {panel === 'subtitles' && (
        <SidePanel title="Subtitles" onClose={() => setPanel(null)}>
          <Option label="Off" selected={subtitle === 'off'} onPress={() => chooseSubtitle(null)} />
          {subtitleTracks.map((t, i) => (
            <Option key={t.id ?? i} label={trackName(t)} selected={subtitle === trackKey(t)} onPress={() => chooseSubtitle(t)} />
          ))}
          {!!cues.length && (
            <Option label={externalName} selected={subtitle === 'external'}
              onPress={() => { player.subtitleTrack = null; setSubtitle('external'); remember({ subtitle: 'external' }); setPanel(null); }} />
          )}
          <Option icon="folder-open-outline" label="Open subtitle file" onPress={openSubtitle} />
          {subtitle === 'external' && (
            <>
              <Option icon="add" label={`Delay ${delay > 0 ? '+' : ''}${delay} s: show later`} onPress={() => changeDelay(0.1)} />
              <Option icon="remove" label="Show earlier" onPress={() => changeDelay(-0.1)} />
              <Option icon="refresh" label="Reset delay" onPress={() => changeDelay(-delay)} />
            </>
          )}
        </SidePanel>
      )}

      {panel === 'speed' && (
        <SidePanel title={`Playback speed: ${speed}×`} onClose={() => setPanel(null)}>
          <Option icon="add" label="Faster by 0.05" onPress={() => changeSpeed(speed + 0.05)} />
          <Option icon="remove" label="Slower by 0.05" onPress={() => changeSpeed(speed - 0.05)} />
          {SPEEDS.map((s) => <Option key={s} label={`${s}×`} selected={speed === s} onPress={() => { changeSpeed(s); setPanel(null); }} />)}
        </SidePanel>
      )}

      {panel === 'scale' && (
        <SidePanel title="Video scale" onClose={() => setPanel(null)}>
          {SCALES.map(([value, label]) => (
            <Option key={value} label={label} selected={scale === value}
              onPress={() => { setScale(value); resetZoom(); setPrefs({ scale: value }); setPanel(null); }} />
          ))}
        </SidePanel>
      )}

      {panel === 'playlist' && (
        <SidePanel title="Up next" onClose={() => setPanel(null)}>
          {queue.items.map((entry, i) => (
            <Option key={`${entry.uri}:${i}`} icon={i === queue.index ? 'play' : 'film-outline'} label={entry.title} selected={i === queue.index}
              onPress={() => { if (i !== queue.index) goTo(i); setPanel(null); }} />
          ))}
        </SidePanel>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  stage: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  feedback: { ...StyleSheet.absoluteFill, alignItems: 'center', paddingTop: 90 },
  bubble: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 12 },
  big: { fontSize: 17, fontWeight: '700' },
  level: { minWidth: 48, textAlign: 'right', fontVariant: ['tabular-nums'] },
  levelTrack: { width: 120, height: 5, borderRadius: 3, overflow: 'hidden' },
  levelFill: { height: '100%', borderRadius: 3 },
  detail: { textAlign: 'center' },
  unlock: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 40 },
  error: { ...StyleSheet.absoluteFill, backgroundColor: '#000e', alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorCard: { width: '100%', maxWidth: 420, alignItems: 'center', gap: 12, padding: 20, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth },
  errorActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
});
