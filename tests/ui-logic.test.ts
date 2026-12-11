import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcileText } from '../src/lib/controlled-text';
import { closeDialog, currentDialog, showAlert } from '../src/lib/dialog';
import { pausedNotificationText } from '../src/lib/download-notification-text';
import { explainUpdateError, hasNothingPublished, isConnectionError } from '../src/lib/ota-errors';
import { playerTone } from '../src/lib/player-tone';
import { sections } from '../src/lib/settings-schema';

test('late echoes of typed text are ignored, outside changes are adopted', () => {
  let state = reconcileText(['a', 'ab', 'abc'], 'a');
  assert.deepEqual(state, { pending: ['ab', 'abc'], adopt: false });
  state = reconcileText(state.pending, 'abc');
  assert.deepEqual(state, { pending: [], adopt: false });
  assert.deepEqual(reconcileText(state.pending, 'recent search'), { pending: [], adopt: true });
  // Typed, deleted and caught up in one step leaves nothing behind.
  assert.deepEqual(reconcileText(['a', 'ab', 'a'], 'a'), { pending: [], adopt: false });
});

test('dialogs queue, and each button runs at most once', () => {
  let runs = 0;
  showAlert('Delete?', 'x', [{ text: 'Delete', style: 'destructive', onPress: () => runs++ }]);
  showAlert('Failed', 'y');
  showAlert('Failed', 'y');
  const first = currentDialog()!;
  closeDialog(first.id, first.buttons[0]);
  closeDialog(first.id, first.buttons[0]);
  assert.equal(runs, 1);
  const second = currentDialog()!;
  assert.equal(second.title, 'Failed');
  assert.deepEqual(second.buttons.map((b) => b.text), ['OK']);
  closeDialog(second.id);
  assert.equal(currentDialog(), undefined);
});

test('update errors are explained by their cause', () => {
  assert.ok(isConnectionError('Failed to check for update: Unable to resolve host "u.expo.dev"'));
  assert.match(explainUpdateError('Unable to resolve host', 'production'), /internet connection/);
  assert.match(explainUpdateError('HTTP 400', null), /no update channel/);
  const refused = explainUpdateError('Failed to check for update: HTTP 404', 'preview');
  assert.match(refused, /"preview" channel/);
  assert.match(refused, /Details: HTTP 404$/);
});

test('player surfaces follow the theme and keep icons readable', () => {
  assert.equal(playerTone(false, 0.55).light, true);
  assert.equal(playerTone(false).light, true);
  assert.equal(playerTone(true, 0.55).light, false);
  // With almost no background, dark icons would vanish into the video.
  assert.equal(playerTone(false, 0.1).fg, '#ffffff');
});

test('settings are merged and each setting appears once', () => {
  assert.deepEqual(Object.keys(sections), ['appearance', 'layout', 'library', 'player', 'gestures', 'sound', 'network', 'general']);
  const keys = Object.values(sections).flatMap((s) => s.groups.flatMap((g) => g.settings.map((x) => x.key)));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys.length, 46);
});

test('a paused download gets its own notification text', () => {
  const text = pausedNotificationText({ name: 'a.mp4', size: 1000 }, 250);
  assert.equal(text.title, 'Paused a.mp4');
  assert.equal(text.percent, 25);
  assert.equal(pausedNotificationText({ name: 'a.mp4', size: 0 }, 0).percent, -1);
});

test('a channel with nothing published counts as up to date, not as an error', () => {
  const message = 'Failed to check for update: Remote update request not successful: HTTP 400: There are no branches linked to the channel production.';
  assert.equal(hasNothingPublished(message), true);
  assert.equal(hasNothingPublished('Unable to resolve host u.expo.dev'), false);
  assert.equal(hasNothingPublished('HTTP 500: server error'), false);
});
