'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { SaxesParser } = require('saxes');
const { discoverJetBrainsProfiles, readKeymapsFromZip } = require('./jetbrains-settings-profiles');

const MAX_XML_BYTES = 1024 * 1024;
const MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;
const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;
const MAX_ACTIVE_PREVIEWS = 32;
const decoder = new TextDecoder('utf-8', { fatal: true });

// Action IDs are from the exported keymap format. Every target has a Rocketbrain
// default binding with a known context; the workbench verifies that binding again.
const ACTIONS = Object.freeze({
  GotoDeclaration: { command: 'rocketbrain.goToDeclarationOrUsages', defaultKey: 'ctrl+b', label: 'Go to Declaration or Usages' },
  FindUsages: { command: 'rocketbrain.java.findUsages', defaultKey: 'alt+f7', label: 'Find Usages (Java)' },
  ExtractMethod: { command: 'rocketbrain.java.extractMethod', defaultKey: 'ctrl+alt+m', label: 'Extract Method (Java)' },
  RecentFiles: { command: 'rocketbrain.recentFiles', defaultKey: 'ctrl+e', label: 'Recent Files' },
  GotoAction: { command: 'rocketbrain.findAction', defaultKey: 'ctrl+shift+a', label: 'Find Action' },
});

function normalizedKeystroke(value) {
  if (typeof value !== 'string' || value.length > 64) return undefined;
  const parts = value.trim().toLowerCase().split(/\s+/u);
  if (parts.length < 2 || parts.length > 4) return undefined;
  const key = parts.pop();
  if (!/^(?:[a-z0-9]|f(?:[1-9]|1[0-2])|up|down|left|right|enter|escape|space|tab)$/u.test(key)) return undefined;
  const modifiers = new Set(parts.map(part => part === 'control' ? 'ctrl' : part));
  if (modifiers.size !== parts.length || [...modifiers].some(part => !['ctrl', 'alt', 'shift'].includes(part))) return undefined;
  return [...['ctrl', 'alt', 'shift'].filter(part => modifiers.has(part)), key].join('+');
}

function parseKeymapXml(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_XML_BYTES) {
    throw Error('The keymap must be a UTF-8 XML file up to 1 MiB.');
  }
  const parser = new SaxesParser({ xmlns: false });
  const entries = [], seenActions = new Set(), seenEntries = new Set(), stack = [];
  let nodes = 0, skipped = 0, name = '';
  parser.on('doctype', () => { throw Error('Keymap XML cannot contain a document type.'); });
  parser.on('error', () => { throw Error('The keymap XML is not well formed.'); });
  parser.on('opentag', tag => {
    if (++nodes > 20000) throw Error('The keymap XML has too many nodes.');
    if (!stack.length) {
      if (tag.name !== 'keymap') throw Error('Choose a JetBrains custom keymap XML file.');
      name = typeof tag.attributes.name === 'string' ? tag.attributes.name.slice(0, 80) : '';
    } else if (stack.length === 1 && tag.name === 'action') {
      const id = tag.attributes.id;
      if (typeof id !== 'string' || id.length > 200 || seenActions.has(id)) {
        throw Error('The keymap has duplicate or invalid action IDs.');
      }
      seenActions.add(id);
    } else if (stack.length === 2 && stack[1].name === 'action' && tag.name === 'keyboard-shortcut') {
      const action = Object.hasOwn(ACTIONS, stack[1].id) ? ACTIONS[stack[1].id] : undefined;
      const key = !tag.attributes['second-keystroke'] && normalizedKeystroke(tag.attributes['first-keystroke']);
      if (!action || !key || entries.length >= 32) { skipped++; }
      else {
        const id = `${stack[1].id}:${key}`;
        if (!seenEntries.has(id)) {
          seenEntries.add(id);
          entries.push({ id, actionId: stack[1].id, command: action.command,
            defaultKey: action.defaultKey, key, label: action.label });
        }
      }
    }
    stack.push({ name: tag.name, id: tag.attributes.id });
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.write(decoder.decode(bytes)).close();
  return { name, entries, skipped };
}

function same(left, right) {
  const a = path.resolve(left), b = path.resolve(right);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

async function readProfileKeymap(profile, fileSystem = fs) {
  const root = await fileSystem.realpath(profile.directory);
  if (!same(root, profile.directory)) throw Error('The selected IDE profile changed. Find profiles again.');
  const folder = path.join(root, 'keymaps');
  let real, listing;
  try {
    real = await fileSystem.realpath(folder);
    if (!same(real, folder)) throw Error('The keymaps folder leaves the selected IDE profile.');
    listing = await fileSystem.readdir(real, { withFileTypes: true });
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw Error('This IDE profile has no custom keymap.');
    throw error;
  }
  const candidates = listing.filter(item => /^[^\\/:\x00-\x1f]+\.xml$/iu.test(item.name));
  if (candidates.some(item => item.isSymbolicLink())) {
    throw Error('The keymaps folder contains a linked custom keymap XML file.');
  }
  const names = candidates.filter(item => item.isFile());
  if (names.length !== 1) throw Error('Select a profile containing exactly one custom keymap XML file.');
  const file = path.join(real, names[0].name);
  const stat = await fileSystem.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_XML_BYTES ||
    !same(await fileSystem.realpath(file), file)) throw Error('The selected keymap changed or exceeds 1 MiB.');
  const bytes = await fileSystem.readFile(file);
  return { fingerprint: crypto.createHash('sha256').update(bytes).digest('hex'),
    source: `${profile.label} · ${names[0].name}`, ...parseKeymapXml(bytes) };
}

async function readZipKeymap(file, fileSystem = fs) {
  const stat = await fileSystem.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_ARCHIVE_BYTES) {
    throw Error('Choose a physical exported settings ZIP up to 16 MiB.');
  }
  const bytes = await fileSystem.readFile(file);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw Error('The settings ZIP exceeds 16 MiB.');
  const selected = await readKeymapsFromZip(bytes);
  return { fingerprint: crypto.createHash('sha256').update(bytes).digest('hex'),
    source: `${path.basename(file)} · ${selected.name}`, ...parseKeymapXml(selected.bytes) };
}

function createJetBrainsKeymapImport(vscode, options = {}) {
  const fileSystem = options.fileSystem ?? fs;
  const now = options.now ?? Date.now;
  const profiles = new Map(), previews = new Map();
  async function sources() {
    const listed = await discoverJetBrainsProfiles({ fileSystem,
      env: options.env ?? process.env, platform: options.platform ?? process.platform, now: now() });
    profiles.clear();
    for (const profile of listed) profiles.set(profile.id, profile);
    return listed.map(profile => ({ id: profile.id, label: profile.label, older: profile.older }));
  }
  async function preview(read) {
    const result = await read();
    for (const [oldToken, item] of previews) {
      if (now() - item.createdAt > PREVIEW_LIFETIME_MS) previews.delete(oldToken);
    }
    if (previews.size >= MAX_ACTIVE_PREVIEWS) {
      throw Error('Too many keymap previews are open. Close a preview and try again.');
    }
    const token = crypto.randomUUID();
    previews.set(token, { read, fingerprint: result.fingerprint, createdAt: now() });
    return { token, source: result.source, name: result.name, entries: result.entries, skipped: result.skipped };
  }
  async function previewProfile(id) {
    if (!profiles.size) await sources();
    const profile = profiles.get(id);
    if (!profile) throw Error('Choose a detected JetBrains IDE profile.');
    return preview(() => readProfileKeymap(profile, fileSystem));
  }
  async function chooseArchiveAndPreview() {
    const selection = await vscode.window.showOpenDialog({
      title: 'Select a JetBrains settings ZIP', openLabel: 'Review Keymap',
      canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
      filters: { ZIP: ['zip'] },
    });
    if (!selection?.length) return undefined;
    const file = selection[0].fsPath;
    if (path.extname(file).toLowerCase() !== '.zip') throw Error('Choose an exported settings ZIP.');
    return preview(() => readZipKeymap(file, fileSystem));
  }
  async function validate(token) {
    const planned = previews.get(token);
    if (!planned || now() - planned.createdAt > PREVIEW_LIFETIME_MS) {
      throw Error('The keymap preview expired. Review the source again.');
    }
    const latest = await planned.read();
    if (latest.fingerprint !== planned.fingerprint) {
      throw Error('The keymap changed after the preview. Review it again.');
    }
    return true;
  }
  function cancel(token) { return previews.delete(token); }
  return { sources, previewProfile, chooseArchiveAndPreview, validate, cancel };
}

function registerJetBrainsKeymapImport(context, vscode, options = {}) {
  const importer = createJetBrainsKeymapImport(vscode, options);
  const subscriptions = [
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsKeymap.sources', () => importer.sources()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsKeymap.previewProfile', id => importer.previewProfile(id)),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsKeymap.chooseArchiveAndPreview', () => importer.chooseArchiveAndPreview()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsKeymap.validate', token => importer.validate(token)),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsKeymap.cancel', token => importer.cancel(token)),
  ];
  context.subscriptions.push(...subscriptions);
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { ACTIONS, normalizedKeystroke, parseKeymapXml, readProfileKeymap, readZipKeymap,
  createJetBrainsKeymapImport, registerJetBrainsKeymapImport };
