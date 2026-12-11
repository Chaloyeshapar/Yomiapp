import type { IconName } from '../components/ui';
import type { Prefs } from './store';

type Keys<T> = { [K in keyof Prefs]: Prefs[K] extends T ? K : never }[keyof Prefs];

export type Setting =
  | { type: 'toggle'; key: Keys<boolean>; title: string; summary?: string }
  | { type: 'choice'; key: keyof Prefs; title: string; options: [string | number, string][] }
  | { type: 'slider'; key: Keys<number>; title: string; min: number; max: number; step: number; unit?: string };

export type SettingsSection = {
  title: string; summary: string; icon: IconName; color: string;
  groups: { title?: string; settings: Setting[] }[];
};

const toggle = (key: Keys<boolean>, title: string, summary?: string): Setting => ({ type: 'toggle', key, title, summary });
const choice = (key: keyof Prefs, title: string, options: [string | number, string][]): Setting => ({ type: 'choice', key, title, options });
const slider = (key: Keys<number>, title: string, min: number, max: number, step: number, unit?: string): Setting =>
  ({ type: 'slider', key, title, min, max, step, unit });

const languages: [string, string][] = [
  ['', 'Default'], ['en', 'English'], ['hi', 'Hindi'], ['ur', 'Urdu'], ['ar', 'Arabic'], ['es', 'Spanish'], ['fr', 'French'],
  ['de', 'German'], ['pt', 'Portuguese'], ['ru', 'Russian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'],
];

export const sections: Record<string, SettingsSection> = {
  appearance: {
    title: 'Appearance', summary: 'Theme, icon style, liquid glass, tabs, downloads button', icon: 'color-palette', color: '#3b82f6',
    groups: [
      {
        settings: [
          choice('iconStyle', 'Icon style', [['hand', 'Hand-drawn'], ['classic', 'Classic']]),
          toggle('liquidGlass', 'Liquid glass', 'Translucent, blurred surfaces. Blur needs Android 12 or newer'),
          toggle('showPlaylists', 'Playlists tab', 'Show playlists in the tab bar'),
          choice('downloadsButton', 'Downloads tab', [['tab', 'Show Downloads in the bottom bar'], ['home', 'Hide tab (keep the top-right icon)']]),
        ],
      },
    ],
  },
  layout: {
    title: 'List or grid view', summary: 'Choose for each screen', icon: 'grid', color: '#686868',
    groups: [],
  },
  library: {
    title: 'Media library', summary: 'Last played, new videos, hidden folders', icon: 'film', color: '#8b5cf6',
    groups: [
      {
        settings: [
          toggle('markLastPlayed', 'Mark last played video'),
          toggle('historyPaused', 'Pause watch history'),
          slider('newDays', 'Show "NEW" for videos younger than', 0, 30, 1, ' days'),
        ],
      },
    ],
  },
  player: {
    title: 'Player', summary: 'Playback, screen and on-screen buttons', icon: 'play-circle', color: '#10b981',
    groups: [
      {
        title: 'Playback', settings: [
          toggle('resume', 'Resume where you left off'),
          toggle('autoplay', 'Autoplay next video'),
          slider('speed', 'Default playback speed', 0.25, 4, 0.25, '×'),
          toggle('rememberSelections', 'Remember tracks and speed per video'),
          toggle('autoPip', 'Picture-in-picture on leaving'),
          toggle('backgroundPlay', 'Background playback', 'Keep videos playing after you leave Yomi'),
          toggle('showMediaNotification', 'System media notification', 'Show video title and controls in Android notifications; background playback also shows this notification'),
        ],
      },
      {
        title: 'Screen', settings: [
          choice('orientation', 'Orientation', [['video', 'Match video'], ['auto', 'Automatic'], ['landscape', 'Landscape'], ['portrait', 'Portrait']]),
          choice('scale', 'Video scale', [['fit', 'Best fit'], ['stretch', 'Stretch'], ['crop', 'Crop'], ['original', '100%']]),
          toggle('rememberBrightness', 'Remember player brightness'),
          toggle('showRemaining', 'Show remaining time'),
          slider('controlsTimeout', 'Hide controls after', 2, 15, 1, ' s'),
        ],
      },
      {
        title: 'Button style', settings: [
          slider('controlSize', 'Button size', 0.8, 1.5, 0.05, '×'),
          slider('controlOpacity', 'Button opacity', 0.3, 1, 0.05),
          slider('controlBackground', 'Background behind icons', 0, 1, 0.05),
        ],
      },
    ],
  },
  gestures: {
    title: 'Gestures', summary: 'Swipe, double tap, zoom, long press', icon: 'hand-left', color: '#f59e0b',
    groups: [
      {
        settings: [
          toggle('seekGesture', 'Swipe horizontally to seek'),
          slider('seekSensitivity', 'Seek sensitivity', 0.1, 1, 0.05),
          toggle('brightnessGesture', 'Swipe left side for brightness'),
          slider('brightnessSensitivity', 'Brightness sensitivity', 0.1, 1, 0.05),
          toggle('volumeGesture', 'Swipe right side for volume'),
          slider('volumeSensitivity', 'Volume sensitivity', 0.1, 1, 0.05),
          toggle('zoomGesture', 'Pinch to zoom'),
          toggle('panGesture', 'Move zoomed video with two fingers'),
          choice('doubleTap', 'Double tap', [['both', 'Seek and play/pause'], ['seek', 'Seek only'], ['playPause', 'Play/pause only'], ['none', 'Off']]),
          slider('seekIncrement', 'Seek step', 5, 60, 5, ' s'),
          toggle('holdToSpeed', 'Hold to speed up'),
          slider('longPressSpeed', 'Hold speed', 1.25, 4, 0.25, '×'),
        ],
      },
    ],
  },
  sound: {
    title: 'Sound & captions', summary: 'Audio language and subtitle style', icon: 'chatbubbles', color: '#ec4899',
    groups: [
      {
        title: 'Audio', settings: [
          choice('audioLanguage', 'Preferred audio language', languages),
        ],
      },
      {
        title: 'Subtitles', settings: [
          choice('subtitleLanguage', 'Preferred subtitle language', languages),
          slider('subtitleSize', 'Text size (external files)', 12, 40, 1),
          toggle('subtitleBold', 'Bold text (external files)'),
          toggle('subtitleBackground', 'Text background (external files)'),
          slider('subtitleOffset', 'Raise subtitles (external files)', 0, 0.6, 0.02),
        ],
      },
    ],
  },
  network: {
    title: 'Network & downloads', summary: 'Cloud storage and offline downloads', icon: 'cloud', color: '#3b82f6',
    groups: [
      {
        settings: [
          toggle('r2Thumbnails', 'Show R2 video thumbnails', 'Uses data for each new video on screen, once. Turn off to use none.'),
          slider('thumbnailMaxKB', 'Maximum data per thumbnail', 32, 2048, 1, ' KB'),
          slider('thumbnailWidth', 'Thumbnail width', 64, 480, 1, ' px'),
          slider('thumbnailQuality', 'JPEG image quality', 10, 90, 1, '%'),
          toggle('downloadNotification', 'Download notification', 'Show size, time left and speed in the notification area, and keep downloading when you leave Yomi'),
          toggle('r2DownloadsToGallery', 'Also add new downloads to device Gallery', 'New downloads are always kept inside Yomi for offline playback. Turn this on to also save a copy to the system gallery. With the SD card selected, the Gallery copy is made on the SD card (Movies/Yomi), so it needs room there too.'),
        ],
      },
    ],
  },
  general: {
    title: 'General & about', summary: 'Backup, reset, updates and credits', icon: 'information-circle', color: '#737373',
    groups: [],
  },
};
