'use strict';

const { Buffer } = require('node:buffer');

const maximumEntries = 100;
const maximumEntryBytes = 8 * 1024 * 1024;
const maximumHistoryBytes = 24 * 1024 * 1024;
const histories = new WeakMap();

function createClipboardHistory(clipboard) {
  const entries = [];
  let size = 0;

  function remember(text) {
    if (typeof text !== 'string' || text.length === 0) return;
    const bytes = Buffer.byteLength(text);
    if (bytes > maximumEntryBytes) return;
    const index = entries.findIndex(entry => entry.text === text);
    if (index >= 0) size -= entries.splice(index, 1)[0].bytes;
    entries.unshift({ text, bytes });
    size += bytes;
    while (entries.length > maximumEntries || size > maximumHistoryBytes) size -= entries.pop().bytes;
  }

  async function captureCurrent() {
    try { remember(await clipboard.readText()); }
    catch { /* Retain the in-app entries if system clipboard access is unavailable. */ }
  }

  return { remember, captureCurrent, snapshot: () => entries.map(entry => entry.text) };
}

function instrumentClipboard(clipboard) {
  const history = createClipboardHistory(clipboard);
  const instrumented = {
    readText: () => clipboard.readText(),
    async writeText(text) {
      await clipboard.writeText(text);
      history.remember(text);
    }
  };
  histories.set(instrumented, history);
  return instrumented;
}

function clipboardHistory(clipboard) {
  return histories.get(clipboard) ?? createClipboardHistory(clipboard);
}

module.exports = { clipboardHistory, createClipboardHistory, instrumentClipboard };
