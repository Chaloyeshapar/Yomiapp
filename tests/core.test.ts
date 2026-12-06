/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTime, naturalCompare, titleFromUri } from '../src/lib/format';
import { activeText, parseSubtitles } from '../src/lib/subtitles';
import { authHeaders, parsePropfind } from '../src/lib/webdav';
import { finishedForReal, neighbour, playOrder } from '../src/player/queue-order';

test('formats time', () => {
  assert.equal(formatTime(5), '00:05');
  assert.equal(formatTime(3725), '1:02:05');
  assert.equal(formatTime(NaN), '00:00');
});

test('sorts numbers naturally and reads titles from URLs', () => {
  assert.deepEqual(['Ep 10', 'Ep 2'].sort(naturalCompare), ['Ep 2', 'Ep 10']);
  assert.equal(titleFromUri('https://x.test/a/My%20Film.mp4?token=1'), 'My Film.mp4');
});

test('parses SRT, VTT and ASS', () => {
  const srt = parseSubtitles('1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hello</i>\r\nworld\r\n');
  assert.deepEqual(srt, [{ start: 1.5, end: 3, text: 'Hello\nworld' }]);
  const vtt = parseSubtitles('WEBVTT\n\n00:02.000 --> 00:04.000 align:start\nHi &amp; bye\n');
  assert.deepEqual(vtt, [{ start: 2, end: 4, text: 'Hi & bye' }]);
  const ass = parseSubtitles(
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:05.00,0:00:06.50,Default,,0,0,0,,{\\b1}One, two\\Nthree\n',
  );
  assert.deepEqual(ass, [{ start: 5, end: 6.5, text: 'One, two\nthree' }]);
  assert.equal(activeText(srt, 2), 'Hello\nworld');
  assert.equal(activeText(srt, 3), '');
});

test('parses a WebDAV listing without following other hosts', () => {
  const xml = `<d:multistatus xmlns:d="DAV:">
    <d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
    <d:response><d:href>/dav/Show%20A/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
    <d:response><d:href>https://evil.test/dav/a.mp4</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>12</d:getcontentlength></d:prop></d:propstat></d:response>
  </d:multistatus>`;
  assert.deepEqual(parsePropfind(xml, 'https://host.test/dav/'), [
    { name: 'Show A', url: 'https://host.test/dav/Show%20A/', isDirectory: true, size: 0 },
    { name: 'a.mp4', url: 'https://host.test/dav/a.mp4', isDirectory: false, size: 12 },
  ]);
});

test('encodes non-Latin passwords', () => {
  const header = authHeaders('u', 'پاس').Authorization.slice(6);
  assert.equal(Buffer.from(header, 'base64').toString('utf8'), 'u:پاس');
});

test('walks the play order', () => {
  const order = playOrder(4, 2, true, () => 0);
  assert.equal(order[0], 2);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  assert.equal(neighbour([0, 1, 2], 2, 1, false), null);
  assert.equal(neighbour([0, 1, 2], 2, 1, true), 0);
  assert.equal(neighbour([0, 1, 2], 0, -1, true), 2);
  assert.equal(neighbour([0], 0, 1, true), null);
});

test('uses stable audio track keys and readable labels', async () => {
  const { audioTrackKey, audioTrackName, selectedAudioTrackKey } = await import('../src/lib/audio-tracks');
  const tracks = [
    { id: 'audio-1', language: 'en', label: 'English (United States)', name: 'Original' },
    { id: 'audio-2', language: 'en', label: 'English (United States)', name: 'Commentary' },
    { language: 'ja', label: 'und', name: 'Audio 3' },
    { language: '', label: 'und', name: '' },
  ];
  assert.notEqual(audioTrackKey(tracks[0], 0), audioTrackKey(tracks[1], 1));
  assert.equal(audioTrackName(tracks[0], 0), 'English — Original');
  assert.equal(audioTrackName(tracks[1], 1), 'English — Commentary');
  assert.equal(audioTrackName(tracks[2], 2), 'Japanese');
  assert.equal(audioTrackName(tracks[3], 3), 'Audio track 4');
  assert.equal(selectedAudioTrackKey(tracks, tracks[1]), audioTrackKey(tracks[1], 1));
});

test('a stale finish signal never moves the queue on', () => {
  assert.equal(finishedForReal({ loaded: false, focused: true, position: 100, duration: 100 }), false);
  assert.equal(finishedForReal({ loaded: true, focused: false, position: 100, duration: 100 }), false);
  assert.equal(finishedForReal({ loaded: true, focused: true, position: 0, duration: 100 }), false);
  assert.equal(finishedForReal({ loaded: true, focused: true, position: 0, duration: 0 }), false);
  assert.equal(finishedForReal({ loaded: true, focused: true, position: 99.6, duration: 100 }), true);
});
