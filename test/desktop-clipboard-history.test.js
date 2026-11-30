'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { clipboardHistory, createClipboardHistory, instrumentClipboard } = require('../src/desktop-clipboard-history');
const { createDesktopExtensionProfile } = require('../src/desktop-extension-profile');

test('history combines IDE writes with the latest external clipboard value without retaining older external entries', async () => {
  const state = { text: 'Clipboard from another app', readText() { return this.text; },
    async writeText(value) { this.text = value; } };
  const exposed = instrumentClipboard(state);
  const history = clipboardHistory(exposed);
  await exposed.writeText('IDE file path');
  await exposed.writeText('IDE copy');
  state.text = 'Unobserved external value';
  state.text = 'Most recent external copy';
  await history.captureCurrent();
  assert.deepEqual(history.snapshot(), ['Most recent external copy', 'IDE copy', 'IDE file path']);
  await exposed.writeText('IDE file path');
  assert.deepEqual(history.snapshot(), ['IDE file path', 'Most recent external copy', 'IDE copy']);
});

test('memory limits keep recent reasonable entries without exposing clipboard read failures', async () => {
  const history = createClipboardHistory({ readText() { throw Error('Clipboard unavailable'); } });
  for (let number = 1; number <= 101; number++) history.remember('Entry ' + number);
  history.remember('a'.repeat(8 * 1024 * 1024 + 1));
  history.remember('');
  await history.captureCurrent();
  assert.equal(history.snapshot().length, 100);
  assert.equal(history.snapshot()[0], 'Entry 101');
  assert.equal(history.snapshot().at(-1), 'Entry 2');
});

test('desktop activation preserves permission-gated API getters without reading them', async () => {
  const systemClipboard = { readText: async () => '', writeText: async () => {} };
  const env = { clipboard: systemClipboard };
  let reads = 0;
  Object.defineProperty(env, 'guardedHostValue', {
    enumerable: true, get() { reads++; throw Error('Requires a host capability'); }
  });
  const host = { env, commands: {} };
  const context = { extension: { packageJSON: { rocketbrainDesktopProfile: { version: 1 } } } };
  const desktop = createDesktopExtensionProfile(host, context).vscode;
  assert.equal(reads, 0);
  await desktop.env.clipboard.writeText('Owned action');
  assert.deepEqual(clipboardHistory(desktop.env.clipboard).snapshot(), ['Owned action']);
  assert.equal(reads, 0);
  assert.throws(() => desktop.env.guardedHostValue, /host capability/);
  assert.equal(host.env, env);
  assert.equal(host.env.clipboard, systemClipboard);
});
