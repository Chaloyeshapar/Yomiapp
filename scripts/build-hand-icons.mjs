// Builds src/lib/hand-icons.ts from the Streamline "Freehand free icons" set (CC BY 4.0)
// plus a few icons drawn in the same style for shapes the set does not have.
// Usage: node scripts/build-hand-icons.mjs path/to/@iconify-json/streamline-freehand/icons.json
import fs from 'node:fs';

const set = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).icons;

const line = (d, extra = '') =>
  `<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="${d}"${extra}/>`;
const solid = (d) => `<path fill="currentColor" stroke="currentColor" stroke-width=".7" stroke-linejoin="round" d="${d}"/>`;
/** Thickens the free set's filled outlines so they read heavier next to the drawn ones. */
const heavy = (body) => `<g stroke="currentColor" stroke-width=".75" stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
const ring = (r = 9.2) => line(`M12 ${12 - r}c5 -.2 9.4 3.8 9.2 8.9-.2 5.1-4.4 9.3-9.3 9.2-5.2-.1-9.1-4.2-9.1-9.1.1-5 4-8.8 9.2-9z`.replace(/ -/g, ' -'));

/* Shapes the free set does not have, drawn with slightly wobbly strokes to match. */
const drawn = {
  play: solid('M7.2 4.4c3.9 2.1 8.5 4.8 11.7 7.4-3.2 2.5-7.8 5.2-11.6 7.3-.5-4.9-.5-9.8-.1-14.7z'),
  pause: solid('M7.1 4.8c1-.2 2.2-.2 3 0 .3 4.9.2 9.4 0 14.3-.9.2-2.1.2-3 0-.2-4.8-.2-9.5 0-14.3zM14 4.8c1-.2 2.2-.2 3 0 .3 4.9.2 9.4 0 14.3-.9.2-2.1.2-3 0-.2-4.8-.2-9.5 0-14.3z'),
  'skip-back': solid('M17.6 5.2c-3.3 2.1-6.3 4.4-8.6 6.7 2.4 2.3 5.4 4.6 8.6 6.6.3-4.4.3-8.9 0-13.3zM5.8 5.4c.8-.2 1.7-.2 2.4 0 .2 4.4.2 8.8 0 13.2-.7.2-1.6.2-2.4 0-.2-4.4-.2-8.8 0-13.2z'),
  'skip-forward': solid('M6.4 5.2c3.3 2.1 6.3 4.4 8.6 6.7-2.4 2.3-5.4 4.6-8.6 6.6-.3-4.4-.3-8.9 0-13.3zM15.8 5.4c.8-.2 1.7-.2 2.4 0 .2 4.4.2 8.8 0 13.2-.7.2-1.6.2-2.4 0-.2-4.4-.2-8.8 0-13.2z'),
  'chevron-back': line('M15 4.6c-2.6 2.3-5 4.5-7 7.3 2.1 2.6 4.5 5 7.1 7.5'),
  'chevron-forward': line('M9 4.6c2.6 2.3 5 4.5 7 7.3-2.1 2.6-4.5 5-7.1 7.5'),
  'chevron-up': line('M4.6 15c2.3-2.6 4.5-5 7.3-7 2.6 2.1 5 4.5 7.5 7.1'),
  'chevron-down': line('M4.6 9c2.3 2.6 4.5 5 7.3 7 2.6-2.1 5-4.5 7.5-7.1'),
  check: line('M4.4 12.6c2.2 1.6 3.9 3.5 5.2 5.6 2.6-4.9 6-9 10-12.4'),
  'arrow-back': line('M20 12.2c-5 .4-10.3.3-15.4 0M10.6 5.8C8.4 7.9 6.3 9.8 4.4 12.1c2 2.2 4.1 4.2 6.3 6.2'),
  'arrow-down': line('M12.2 4c.3 5.1.2 10.3-.1 15.4M5.8 13.6c2.1 2.2 4 4.3 6.3 6.3 2.2-2 4.2-4.1 6.2-6.3'),
  'arrow-up': line('M11.8 20c-.3-5.1-.2-10.3.1-15.4M5.8 10.4c2.1-2.2 4-4.3 6.3-6.3 2.2 2 4.2 4.1 6.2 6.3'),
  swap: line('M3.8 8.4c5.4-.3 10.6-.2 16.2.1M16.4 4.6c1.6 1.2 2.9 2.4 4 3.8-1.3 1.3-2.6 2.5-4.1 3.5M20.2 15.6c-5.4.3-10.6.2-16.2-.1M7.6 19.4c-1.6-1.2-2.9-2.4-4-3.8 1.3-1.3 2.6-2.5 4.1-3.5'),
  repeat: line('M4.2 11.2c.1-3.3 2.5-5.6 5.9-5.7 3.1-.1 6.1-.1 9.7.1M16.2 2.8c1.5 1 2.7 2 3.8 2.9-1.2 1.2-2.5 2.2-4 3.1M19.8 12.8c-.1 3.3-2.5 5.6-5.9 5.7-3.1.1-6.1.1-9.7-.1M7.8 21.2c-1.5-1-2.7-2-3.8-2.9 1.2-1.2 2.5-2.2 4-3.1'),
  shuffle: line('M3.6 6.8c3.6.1 6 1.5 8 4.2 1.9 2.7 4.1 4.2 7.6 4.3M3.6 17.2c3.6-.1 6-1.5 8-4.2M15.6 7.6c1.2-.5 2.4-.7 3.8-.8M16.4 3.4c1.3.9 2.5 1.9 3.6 3.4-1.1 1.4-2.4 2.5-3.8 3.4M16.4 13.8c1.3.9 2.5 1.9 3.6 3.4-1.1 1.4-2.4 2.5-3.8 3.4'),
  refresh: line('M19.6 12.4c-.4 4.2-3.7 7.2-7.8 7.2-4.2 0-7.4-3.2-7.4-7.4 0-4.1 3.3-7.5 7.6-7.4 2.4 0 4.2.8 5.8 2.4M18.4 3.2c.1 1.9.1 3.4-.1 5.3-1.8.1-3.4.1-5.3-.2'),
  close: line('M5.4 5.2c4.2 4.1 8.1 8.3 13.2 13.6M18.4 5.4C14.3 9.6 10 14 5.6 18.7'),
  'alert-circle': `${ring()}${line('M12 7.2c.2 2.8.2 5.1 0 6.4')}${solid('M12 15.6c.9 0 1.5.6 1.5 1.3 0 .8-.6 1.4-1.5 1.4s-1.4-.6-1.4-1.4c0-.7.6-1.3 1.4-1.3z')}`,
  'checkmark-circle': `${ring()}${line('M7.6 12.4c1.5.9 2.6 2 3.4 3.4 1.6-3 3.6-5.3 6-7.2')}`,
  'close-circle': `${ring()}${line('M8.4 8.4c2.4 2.4 4.6 4.8 7.3 7.3M15.6 8.4c-2.4 2.4-4.8 4.6-7.3 7.2')}`,
  'remove-circle': `${ring()}${line('M7.8 12c2.7-.3 5.6-.3 8.4 0')}`,
  'add-circle': `${ring()}${line('M12 7.6c.2 2.9.2 5.7 0 8.6M7.6 12c2.9-.2 5.7-.2 8.6 0')}`,
  'play-circle': `${ring()}${solid('M10 8c2.1 1.2 4.1 2.6 5.5 4-1.5 1.3-3.5 2.6-5.5 3.9-.3-2.6-.3-5.3 0-7.9z')}`,
  'pause-circle': `${ring()}${line('M9.6 8.4c.2 2.5.2 4.9 0 7.3M14.4 8.4c.2 2.5.2 4.9 0 7.3')}`,
  'arrow-down-circle': `${ring()}${line('M12 7.4c.2 3 .2 6 0 8.9M8.4 13c1.3 1.2 2.4 2.4 3.6 3.6 1.2-1.2 2.4-2.4 3.6-3.6')}`,
  'refresh-circle': `${ring()}${line('M15.8 12.3c-.3 2.1-1.9 3.5-3.9 3.5-2.1 0-3.7-1.6-3.7-3.7 0-2 1.6-3.6 3.7-3.6 1.2 0 2.2.4 3 1.2M15.4 7.6c0 .9 0 1.6-.1 2.5-.9.1-1.6.1-2.5-.1')}`,
  'check-double': line('M2.8 12.8c1.900 1.300 3.300 2.900 4.400 4.700 2.200-4.100 5-7.500 8.400-10.400M10.200 15.600c.8 1 1.500 1.900 2.100 3 2.300-4.300 5.300-8 8.900-11'),
  cloud: line('M7.400 18.600c-2.700.1-4.600-1.700-4.600-4.100 0-2.200 1.700-3.900 4-4 .6-3.100 3-5.200 6-5.100 3 .1 5.300 2.300 5.700 5.200 1.900.4 3 1.900 3 3.800 0 2.300-1.900 4.200-4.500 4.200-3.200.1-6.400.1-9.600 0z'),
  'info-circle': `${ring()}${line('M12 10.800c.2 2.200.2 4.100 0 6')}${solid('M12 6.600c.9 0 1.500.6 1.500 1.300 0 .8-.6 1.400-1.500 1.400s-1.400-.6-1.400-1.400c0-.7.600-1.300 1.400-1.300z')}`,
  'radio-off': ring(),
  'radio-on': `${ring()}${solid('M12 7.8c2.4 0 4.1 1.8 4.1 4.2 0 2.3-1.8 4.1-4.1 4.1-2.4 0-4.2-1.8-4.1-4.2 0-2.3 1.8-4.1 4.1-4.1z')}`,
  ellipsis: `${solid('M5.4 10.6c1 0 1.7.7 1.7 1.5 0 .9-.7 1.6-1.6 1.6-.9 0-1.6-.7-1.6-1.6 0-.8.7-1.5 1.5-1.5zM12 10.6c1 0 1.7.7 1.7 1.5 0 .9-.7 1.6-1.6 1.6-.9 0-1.6-.7-1.6-1.6 0-.8.7-1.5 1.5-1.5zM18.6 10.6c1 0 1.7.7 1.7 1.5 0 .9-.7 1.6-1.6 1.6-.9 0-1.6-.7-1.6-1.6 0-.8.7-1.5 1.5-1.5z')}`,
  moon: line('M19.6 14.6c-1 4-5.2 6.4-9.3 5.3-4.1-1.1-6.6-5.3-5.5-9.4.6-2.2 2-3.9 3.8-5-.5 2.8.5 5.6 2.7 7.2 2.2 1.6 5 1.9 8.3 1.9z'),
  sun: `${line('M12 8.2c2.1 0 3.8 1.7 3.8 3.8s-1.7 3.8-3.8 3.8-3.8-1.7-3.8-3.8c0-2.1 1.7-3.8 3.8-3.8z')}${line('M12 2.8c.1 1.4.1 2.2 0 3.2M12 18c-.1 1.4-.1 2.2 0 3.2M2.8 12c1.4-.1 2.2-.1 3.2 0M18 12c1.4.1 2.2.1 3.2 0M5.6 5.6c.9 1 1.5 1.6 2.3 2.3M16.1 16.1c.9.9 1.5 1.5 2.3 2.3M18.4 5.6c-.9 1-1.5 1.6-2.3 2.3M7.9 16.1c-.9.9-1.5 1.5-2.3 2.3')}`,
  speedometer: `${line('M3.6 17.4C2.7 12.2 5.5 6.6 11 5.2c5.5-1.3 10.2 2.2 11 7.6.3 1.6.1 3.1-.4 4.6')}${line('M12 15.2c1.1-2.4 2.4-4.2 4.3-6')}${solid('M12 13.6c.9 0 1.6.7 1.6 1.5s-.7 1.6-1.6 1.6-1.6-.7-1.6-1.6c0-.8.7-1.5 1.6-1.5z')}`,
  resize: `${line('M14 4.2c2.2-.2 4.4-.2 6 .1.2 1.7.2 3.7 0 6M20 4.4c-4 3.6-7.4 7.1-10.6 10.8M10 19.8c-2.2.2-4.4.2-6-.1-.2-1.7-.2-3.7 0-6')}`,
  crop: line('M7.4 2.8c-.1 4.7-.1 9.4.1 14.1 4.8.2 9.5.2 14.1 0M2.8 7.4c4.8-.2 9.6-.2 14.2.1.2 4.8.2 9.6 0 14.2'),
  scale: `${line('M3.4 5.2c5.8-.3 11.6-.3 17.2 0M3.4 18.8c5.8.3 11.6.3 17.2 0')}${line('M6.2 8.4c3.8-.2 7.6-.2 11.6 0 .2 2.4.2 4.8 0 7.2-3.9.2-7.7.2-11.6 0-.2-2.4-.2-4.8 0-7.2z')}`,
  language: `${ring()}${line('M3.2 12c5.8-.3 11.6-.3 17.6 0M12 3c-3.2 3.3-3.2 14.7 0 18M12 3c3.2 3.3 3.2 14.7 0 18')}`,
  text: line('M5 6.4c4.8-.3 9.5-.3 14.2 0M12 6.6c.2 3.8.2 7.6 0 11.4M9 18.2c1.9-.2 3.9-.2 5.8 0'),
  'code-slash': line('M8.4 6.6C5.9 8.6 4.2 10.3 2.8 12c1.5 1.8 3.2 3.4 5.6 5.4M15.6 6.6c2.5 2 4.2 3.7 5.6 5.4-1.5 1.8-3.2 3.4-5.6 5.4M13.6 4.2c-1.1 5.2-2.2 10.3-3.4 15.6'),
  toggle: `${line('M7.6 6.6c3.1-.2 6.6-.2 8.8 0 3 .2 4.8 2.4 4.8 5.4s-1.8 5.2-4.8 5.4c-2.2.2-5.7.2-8.8 0-3-.2-4.8-2.4-4.8-5.4s1.8-5.2 4.8-5.4z')}${solid('M16.2 8.8c1.9 0 3.2 1.4 3.2 3.2s-1.3 3.2-3.2 3.2S13 13.800 13 12s1.300-3.200 3.200-3.200z')}`,
  move: line('M12 2.8c.1 6.100.1 12.300 0 18.400M2.8 12c6.100-.1 12.300-.1 18.400 0M9 5.800c1-1 2-2 3-3 1 1 2 2 3 3M9 18.200c1 1 2 2 3 3 1-1 2-2 3-3M5.800 9c-1 1-2 2-3 3 1 1 2 2 3 3M18.200 9c1 1 2 2 3 3-1 1-2 2-3 3'),
  'hand-left': line('M8.200 12.800V5.400c0-1.700 2.600-1.700 2.600 0V11M10.800 10.800V3.900c0-1.700 2.600-1.700 2.600 0V11M13.400 11V5c0-1.700 2.600-1.700 2.600 0v7M16 12V8.200c0-1.600 2.600-1.600 2.600 0v6.600c0 4-2.600 6.600-6.400 6.600-3 0-4.600-1.400-6-3.800L4 13.800c-.8-1.600 1.600-2.800 2.600-1.200l1.600 2.600'),
};

/* Ionicons name -> a Freehand icon, or a drawn one above. */
const map = {
  add: 'drawn:add-circle', 'add-circle-outline': 'drawn:add-circle',
  'albums-outline': 'picture-stack-landscape',
  alert: 'drawn:alert-circle', 'alert-circle': 'drawn:alert-circle', 'alert-circle-outline': 'drawn:alert-circle',
  'warning-outline': 'alerts-warning-triangle',
  'arrow-back': 'drawn:arrow-back', 'arrow-down-circle': 'drawn:arrow-down-circle',
  'chatbox-ellipses-outline': 'messages-bubble-menu', chatbubbles: 'messages-bubble-square-text',
  checkmark: 'drawn:check', 'checkmark-circle': 'drawn:checkmark-circle', 'checkmark-done': 'drawn:check-double',
  'chevron-back': 'drawn:chevron-back', 'chevron-down': 'drawn:chevron-down', 'chevron-forward': 'drawn:chevron-forward', 'chevron-up': 'drawn:chevron-up',
  close: 'drawn:close', 'close-circle-outline': 'drawn:close-circle',
  cloud: 'drawn:cloud', 'cloud-outline': 'drawn:cloud', 'cloud-download': 'cloud-data-transfer', 'cloud-download-outline': 'cloud-data-transfer',
  'cloud-offline-outline': 'cloud-disable', 'cloud-upload': 'upload-menu',
  'code-slash': 'drawn:code-slash', 'color-palette': 'color-palette', crop: 'drawn:crop',
  'create-outline': 'edit-pencil', 'document-text': 'office-file-text',
  download: 'download-brackets', 'download-outline': 'download-brackets',
  'ellipse-outline': 'drawn:radio-off', 'ellipsis-horizontal-circle': 'drawn:ellipsis', 'ellipsis-horizontal-circle-outline': 'drawn:ellipsis',
  eye: 'view-eye-1', 'eye-off': 'view-eye-off', 'eye-off-outline': 'view-eye-off',
  film: 'accessories-retro-film-1', 'film-outline': 'accessories-retro-film-1',
  folder: 'office-folder', 'folder-open-outline': 'office-folder',
  grid: 'picture-polaroid-four', 'grid-outline': 'picture-polaroid-four', 'hand-left': 'drawn:hand-left', 'headset-outline': 'headphones-1',
  heart: 'image-file-favorite-heart', 'help-circle-outline': 'help-question-circle', home: 'home',
  image: 'photo-frame-landscape', 'image-outline': 'photo-frame-landscape',
  'information-circle': 'drawn:info-circle', 'information-circle-outline': 'drawn:info-circle',
  language: 'drawn:language', library: 'book-library-shelf-1', link: 'link-paperclip',
  list: 'lists-bullets', 'list-outline': 'lists-bullets', 'lock-closed': 'lock-key-1', 'lock-open-outline': 'unlock-circle',
  moon: 'drawn:moon', 'moon-outline': 'drawn:moon', move: 'drawn:move', 'musical-notes-outline': 'music-note-1',
  'options-outline': 'controls-sliders-vertical', 'pause': 'drawn:pause', 'pause-circle-outline': 'drawn:pause-circle',
  'pencil-outline': 'edit-pencil', 'phone-landscape-outline': 'rotate-smartphone', 'phone-portrait': 'mobile-phone-smartphone', 'phone-portrait-outline': 'mobile-phone-smartphone',
  play: 'drawn:play', 'play-circle': 'drawn:play-circle', 'play-circle-outline': 'drawn:play-circle',
  'play-skip-back': 'drawn:skip-back', 'play-skip-forward': 'drawn:skip-forward',
  radio: 'drawn:radio-on', 'radio-button-off': 'drawn:radio-off', 'radio-button-on': 'drawn:radio-on',
  refresh: 'drawn:refresh', 'refresh-circle': 'drawn:refresh-circle', remove: 'remove-subtract-sign-bold', 'remove-circle-outline': 'drawn:remove-circle',
  repeat: 'drawn:repeat', resize: 'drawn:resize', save: 'floppy-disk', scale: 'drawn:scale', search: 'search-magnifier',
  server: 'server-2', 'server-outline': 'server-2', 'settings-outline': 'settings-cog', 'share-outline': 'share-circles', shuffle: 'drawn:shuffle',
  speedometer: 'drawn:speedometer', 'speedometer-outline': 'drawn:speedometer', sunny: 'drawn:sun', 'sunny-outline': 'drawn:sun',
  'swap-horizontal': 'drawn:swap', text: 'drawn:text', time: 'time-clock-circle', 'time-outline': 'time-clock-circle', toggle: 'drawn:toggle',
  trash: 'delete-bin-2', 'trash-outline': 'delete-bin-2',
  'volume-high': 'volume-control-up-1', 'volume-low': 'volume-control-down-1', 'volume-medium': 'volume-control-medium-1', 'volume-mute': 'volume-control-down-1',
};

const out = {};
for (const [name, target] of Object.entries(map)) {
  const body = target.startsWith('drawn:') ? drawn[target.slice(6)] : set[target] && heavy(set[target].body);
  if (!body) throw new Error(`No icon for ${name} -> ${target}`);
  out[name] = body;
}
const names = JSON.stringify(Object.keys(out).sort());
fs.writeFileSync(new URL('../src/lib/hand-icons.ts', import.meta.url), `/**
 * Hand-drawn icons, keyed by the Ionicons name they replace. Most come from the free
 * "Freehand" set by Streamline (CC BY 4.0, https://github.com/webalys-hq/streamline-vectors);
 * the rest are drawn in the same style. Generated by scripts/build-hand-icons.mjs: do not edit.
 */
export const handIcons: Record<string, string> = ${JSON.stringify(out, null, 1)};
`);
console.log(Object.keys(out).length, 'icons written');
// Report names the app uses that have no hand-drawn version.
const used = fs.readFileSync(new URL('./used-icons.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean);
console.log('unmapped:', used.filter((n) => !(n in out)).join(' ') || 'none');
