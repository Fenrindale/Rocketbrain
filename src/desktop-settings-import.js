'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_SOURCE_BYTES = 1024 * 1024;
const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;
const editorSettings = new Map([
  ['editor.fontFamily', value => typeof value === 'string' && value.length > 0 && value.length <= 200],
  ['editor.fontSize', value => Number.isInteger(value) && value >= 8 && value <= 72],
  ['editor.fontLigatures', value => typeof value === 'boolean'],
  ['editor.tabSize', value => Number.isInteger(value) && value >= 1 && value <= 16],
  ['editor.insertSpaces', value => typeof value === 'boolean'],
  ['editor.wordWrap', value => ['off', 'on', 'wordWrapColumn', 'bounded'].includes(value)],
  ['editor.renderWhitespace', value => ['none', 'boundary', 'selection', 'trailing', 'all'].includes(value)],
  ['editor.rulers', value => Array.isArray(value) && value.length <= 16 &&
    value.every(column => Number.isInteger(column) && column >= 0 && column <= 500)],
]);

function stripJsonc(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_SOURCE_BYTES) {
    throw Error('The source settings file must be at most 1 MiB.');
  }
  const source = text.replace(/^\uFEFF/u, '');
  let result = '', quoted = false, escaped = false, lineComment = false, blockComment = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index], next = source[index + 1];
    if (lineComment) {
      if (char === '\n' || char === '\r') { lineComment = false; result += char; }
      else result += ' ';
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') { result += '  '; index++; blockComment = false; }
      else result += char === '\n' || char === '\r' ? char : ' ';
      continue;
    }
    if (quoted) {
      result += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') { quoted = true; result += char; continue; }
    if (char === '/' && next === '/') { result += '  '; index++; lineComment = true; continue; }
    if (char === '/' && next === '*') { result += '  '; index++; blockComment = true; continue; }
    result += char;
  }
  if (quoted || blockComment) throw Error('The source settings file has an unclosed string or comment.');
  let output = '', inString = false, escape = false;
  for (let index = 0; index < result.length; index++) {
    const char = result[index];
    if (inString) {
      output += char;
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; output += char; continue; }
    if (char === ',') {
      let next = index + 1;
      while (/\s/u.test(result[next] ?? '')) next++;
      output += result[next] === '}' || result[next] === ']' ? ' ' : char;
      continue;
    }
    output += char;
  }
  return output;
}

function parseSourceSettings(text) {
  let source;
  try { source = JSON.parse(stripJsonc(text)); }
  catch (error) { throw Error(`The source settings file is not valid JSON with comments: ${error.message}`); }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw Error('The source settings file must contain an object.');
  }
  return [...editorSettings].flatMap(([key, valid]) =>
    Object.hasOwn(source, key) && valid(source[key]) ? [{ key, value: source[key] }] : []);
}

function sourceCandidates(env, platform = process.platform) {
  if (platform !== 'win32' || !env.APPDATA) return [];
  return [
    { id: 'code', label: 'Visual Studio Code', file: path.join(env.APPDATA, 'Code', 'User', 'settings.json') },
    { id: 'vscodium', label: 'VSCodium', file: path.join(env.APPDATA, 'VSCodium', 'User', 'settings.json') },
  ];
}

function sameValue(left, right) { return JSON.stringify(left) === JSON.stringify(right); }

function createSettingsImport(vscode, options = {}) {
  const fileSystem = options.fileSystem ?? fs;
  const candidates = sourceCandidates(options.env ?? process.env, options.platform ?? process.platform);
  const previews = new Map();
  const now = options.now ?? Date.now;
  let previewRequest = 0;

  async function readCandidate(candidate) {
    const stat = await fileSystem.stat(candidate.file);
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES) throw Error('The source settings file must be a regular file up to 1 MiB.');
    const content = await fileSystem.readFile(candidate.file);
    if (content.byteLength > MAX_SOURCE_BYTES) throw Error('The source settings file must be at most 1 MiB.');
    return { fingerprint: crypto.createHash('sha256').update(content).digest('hex'),
      entries: parseSourceSettings(content.toString('utf8')) };
  }

  async function sources() {
    const available = [];
    for (const candidate of candidates) {
      try {
        const stat = await fileSystem.stat(candidate.file);
        if (stat.isFile()) available.push({ id: candidate.id, label: candidate.label });
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    return available;
  }

  async function preview(sourceId) {
    const candidate = candidates.find(item => item.id === sourceId);
    if (!candidate) throw Error('Choose an available Visual Studio Code profile.');
    const request = ++previewRequest;
    const snapshot = await readCandidate(candidate);
    if (request !== previewRequest) throw Error('A newer settings preview was requested.');
    const entries = snapshot.entries.map(item => ({ ...item,
      previous: vscode.workspace.getConfiguration().inspect(item.key)?.globalValue }));
    const token = crypto.randomUUID();
    previews.clear();
    previews.set(token, { sourceId, fingerprint: snapshot.fingerprint, entries,
      createdAt: now(), applying: false });
    return { token, source: candidate.label, entries: entries.map(item => ({
      key: item.key, value: item.value, previous: item.previous,
      changed: !sameValue(item.previous, item.value),
    })), excluded: 'Keybindings, extensions, accounts, paths and all other settings are left out.' };
  }

  function cancel(token) { return previews.delete(token); }

  async function apply(token, selectedKeys) {
    const planned = previews.get(token);
    if (!planned || now() - planned.createdAt > PREVIEW_LIFETIME_MS) {
      throw Error('The settings preview expired. Review the source again.');
    }
    if (planned.applying) throw Error('The settings import is already in progress.');
    let selected;
    if (selectedKeys !== undefined) {
      if (!Array.isArray(selectedKeys) || !selectedKeys.length ||
          selectedKeys.some(key => typeof key !== 'string') ||
          new Set(selectedKeys).size !== selectedKeys.length) {
        throw Error('Choose at least one changed editor setting to import.');
      }
      selected = new Set(selectedKeys);
      const changedKeys = new Set(planned.entries.filter(item =>
        !sameValue(item.previous, item.value)).map(item => item.key));
      if ([...selected].some(key => !changedKeys.has(key))) {
        throw Error('The selected editor settings are not in this preview. Review them again.');
      }
    }
    planned.applying = true;
    try {
      const candidate = candidates.find(item => item.id === planned.sourceId);
      const latest = await readCandidate(candidate);
      if (previews.get(token) !== planned) {
        throw Error('The settings preview was cancelled. Review the source again.');
      }
      if (latest.fingerprint !== planned.fingerprint) {
        throw Error('The source settings changed after the preview. Review them again.');
      }
      for (const item of planned.entries.filter(item => !selected || selected.has(item.key))) {
        const current = vscode.workspace.getConfiguration().inspect(item.key)?.globalValue;
        if (!sameValue(item.previous, current)) {
          throw Error('Rocketbrain settings changed after the preview. Review them again.');
        }
      }
      const changed = planned.entries.filter(item =>
        !sameValue(item.previous, item.value) && (!selected || selected.has(item.key)));
      const applied = [];
      try {
        for (const item of changed) {
          if (previews.get(token) !== planned) throw Error('The settings preview was cancelled.');
          await vscode.workspace.getConfiguration().update(item.key, item.value, vscode.ConfigurationTarget.Global);
          applied.push(item);
        }
        if (previews.get(token) !== planned) throw Error('The settings preview was cancelled.');
      } catch (error) {
        const failedRollbacks = [];
        for (const item of applied.reverse()) {
          try {
            await vscode.workspace.getConfiguration().update(item.key, item.previous,
              vscode.ConfigurationTarget.Global);
          } catch { failedRollbacks.push(item.key); }
        }
        throw Error(failedRollbacks.length
          ? `Settings import stopped and these settings could not be restored: ${failedRollbacks.join(', ')}.`
          : `Settings import stopped; earlier changes were restored: ${error.message}`);
      }
      previews.delete(token);
      return { count: changed.length, keys: changed.map(item => item.key) };
    } finally {
      planned.applying = false;
    }
  }

  return { sources, preview, cancel, apply };
}

function registerDesktopSettingsImport(context, vscode, options = {}) {
  const importer = createSettingsImport(vscode, options);
  const subscriptions = [
    vscode.commands.registerCommand('rocketbrain.desktop.settingsImport.sources', () => importer.sources()),
    vscode.commands.registerCommand('rocketbrain.desktop.settingsImport.preview', sourceId => importer.preview(sourceId)),
    vscode.commands.registerCommand('rocketbrain.desktop.settingsImport.cancel', token => importer.cancel(token)),
    vscode.commands.registerCommand('rocketbrain.desktop.settingsImport.apply', (token, selectedKeys) => importer.apply(token, selectedKeys)),
  ];
  context.subscriptions.push(...subscriptions);
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { stripJsonc, parseSourceSettings, sourceCandidates, createSettingsImport, registerDesktopSettingsImport };
