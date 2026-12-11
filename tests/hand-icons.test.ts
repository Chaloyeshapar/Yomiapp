/// <reference types="node" />
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { handIcons } from '../src/lib/hand-icons';

const ionicons = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'), 'utf8'),
) as Record<string, number>;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : /\.tsx?$/.test(entry.name) && entry.name !== 'hand-icons.ts' ? [full] : [];
  });
}

test('every icon the app uses has a hand-drawn version', () => {
  const used = new Set<string>();
  for (const file of sourceFiles(path.join(__dirname, '../src'))) {
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/['"]([a-z0-9]+(?:-[a-z0-9]+)*)['"]/g)) {
      if (match[1] in ionicons) used.add(match[1]);
    }
  }
  // A few plain words are also icon names ("list", "text"): only names the app really draws matter,
  // and for those a missing hand-drawn version would silently fall back to the classic one.
  const missing = [...used].filter((name) => !(name in handIcons));
  assert.deepEqual(missing, []);
});

test('hand-drawn icons are valid shapes that follow the text colour', () => {
  for (const [name, body] of Object.entries(handIcons)) {
    assert.ok(name in ionicons, `${name} replaces a real icon`);
    assert.match(body, /^<(path|g) /, name);
    assert.ok(body.includes('currentColor'), `${name} takes its colour from the app`);
    assert.ok(!/<script|href=|<image/i.test(body), `${name} has only plain shapes`);
  }
});
