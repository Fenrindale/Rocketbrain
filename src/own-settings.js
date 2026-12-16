'use strict';

// File > Manage IDE Settings: Export Settings… writes the user's settings, keys and data sources into one ZIP file, Import Settings… reads
// it again, and Restore Default Settings… puts the files aside. Windows: desktop/workbench/rocketbrainIdeWindows.ts.

const nodeFs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { stripJsonc } = require('./desktop-settings-import');
const { zipArchive } = require('./zip-writer');

const FORMAT = 'RocketbrainSettings', VERSION = 1, MAX_FILE = 1024 * 1024;
const entryPattern = /^rocketbrain\/(settings|keybindings|data-sources)\.json$/iu;
// Names that can hold a secret never leave this computer.
const secret = /(?:password|passwd|passphrase|secret|credential|api.?key|access.?key|authorization|(?:^|[._-])token$|Token$)/iu;
// The first group that fits takes a setting.
const groups = [
  ['live-templates', 'Live Templates', /^rocketbrain\.liveTemplates$|^rocketbrain\.java\.liveTemplates/u],
  ['file-templates', 'File Templates', /^rocketbrain\.fileTemplate/u],
  ['code-style', 'Code Style', /^rocketbrain\.(?:java\.)?(?:codeStyle|formatter)|^rocketbrain\.sql\.|^editor\.(?:tabSize|indentSize|insertSpaces|detectIndentation|trimAutoWhitespace)$|^files\.(?:eol|encoding|insertFinalNewline|trim\w+)$/u],
  ['keymap', 'Keymap', /^rocketbrain\.(?:keymap|workbench\.keymap|desktop\.keymap|desktop\.quickLists)|^keyboard\./u],
  ['database', 'Database', /^rocketbrain\.(?:database|datagrip|oracle|localSqlAssistant|db)\b/u],
  ['java', 'Java and Build Tools', /^(?:rocketbrain\.(?:java|spring|jpa|kotlin\w*|scala|localCodeModel)|java|maven|gradle)\b/u],
  ['vcs', 'Version Control', /^(?:rocketbrain\.(?:git|github|vcs|codeReview)|git|scm|merge-conflict)\b/u],
  ['terminal', 'Terminal', /^(?:rocketbrain\.terminal|terminal)\b/u],
  ['appearance', 'Appearance', /^(?:workbench|window|zenMode|breadcrumbs|rocketbrain\.(?:workbench|desktop))\b/u],
  ['editor', 'Editor', /^(?:\[|editor|diffEditor|files|search|explorer|problems|rocketbrain\.editor)/u],
  ['other', 'Other', /^/u],
];
const groupOf = key => groups.find(([, , pattern]) => pattern.test(key))[0];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const plain = value => value && typeof value === 'object' && !Array.isArray(value);

function parse(text, empty) {
  const body = stripJsonc(text);
  return body.trim() ? JSON.parse(body) : empty;
}

async function readText(fs, file) {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > MAX_FILE) throw Error(`${path.basename(file)} is larger than 1 MiB.`);
    return await fs.readFile(file, 'utf8');
  } catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

/** Contents of an archive made by writeArchive, or undefined when the entries are not ours. */
function decodeArchive(files) {
  const text = name => { const found = files.get(`${name}`); return found && JSON.parse(found.bytes.toString('utf8')); };
  const head = text('settings');
  if (!head) return undefined;
  if (head.format !== FORMAT || !Number.isSafeInteger(head.version) || !plain(head.groups)) throw Error('The settings ZIP has an unknown Rocketbrain format.');
  if (head.version > VERSION) throw Error('The settings ZIP was written by a newer Rocketbrain.');
  const settings = Object.values(head.groups).flatMap(values => { if (!plain(values)) throw Error('The settings ZIP has an unknown Rocketbrain format.'); return Object.entries(values); });
  const keys = text('keybindings') ?? [], sources = text('data-sources');
  if (!Array.isArray(keys) || sources !== undefined && !plain(sources)) throw Error('The settings ZIP has an unknown Rocketbrain format.');
  return { settings: settings.filter(([key]) => !secret.test(key)), keys, sources };
}

function createOwnSettings(vscode, { fs = nodeFs, userFolder, getGlobalProfiles = () => undefined, now = () => new Date() } = {}) {
  const userFile = name => path.join(userFolder(), name);

  async function current() {
    const values = parse(await readText(fs, userFile('settings.json')), {}), keys = parse(await readText(fs, userFile('keybindings.json')), []);
    if (!plain(values) || !Array.isArray(keys)) throw Error('The settings files can\'t be read. Correct them first.');
    let sources;
    try { sources = getGlobalProfiles()?.exportGlobalProfiles?.(); } catch { /* A project that is not trusted keeps its sources. */ }
    return { settings: Object.entries(values).filter(([key]) => !secret.test(key)), keys, sources: sources?.profiles?.length ? sources : undefined };
  }
  const count = (number, one, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
  /** What there is of each group, by name. */
  function listed({ settings, keys, sources }) {
    return groups.map(([id, label]) => {
      const own = settings.filter(([key]) => groupOf(key) === id).length, notes = [];
      if (own) notes.push(count(own, 'setting'));
      if (id === 'keymap' && keys.length) notes.push(count(keys.length, 'key'));
      return { id, label, note: notes.join(', ') };
    }).concat({ id: 'data-sources', label: 'Global Data Sources', note: sources ? `${count(sources.profiles.length, 'source')}, without passwords` : '' })
      .filter(item => item.note).sort((a, b) => a.label.localeCompare(b.label));
  }

  async function write({ ids, file }) {
    if (!Array.isArray(ids) || !ids.length) throw Error('Choose what to export.');
    if (typeof file !== 'string' || !path.isAbsolute(file) || !/\.zip$/iu.test(file)) throw Error('Name a ZIP file with its full path.');
    const all = await current(), chosen = {};
    for (const [id] of groups) if (ids.includes(id)) chosen[id] = Object.fromEntries(all.settings.filter(([key]) => groupOf(key) === id));
    const parts = { 'rocketbrain/settings.json': JSON.stringify({ format: FORMAT, version: VERSION, groups: chosen }, null, 2) + '\n' };
    if (ids.includes('keymap') && all.keys.length) parts['rocketbrain/keybindings.json'] = JSON.stringify(all.keys, null, 2) + '\n';
    if (ids.includes('data-sources') && all.sources) parts['rocketbrain/data-sources.json'] = JSON.stringify(all.sources, null, 2) + '\n';
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, zipArchive(parts));
    return { file };
  }

  async function exists(file) { try { return (await fs.stat(file)).isFile(); } catch { return false; } }

  /** Applies the chosen groups of an archive. Settings this version does not know are counted and left out. */
  async function apply(archive, ids) {
    const configuration = () => vscode.workspace.getConfiguration(), result = { count: 0, skipped: 0, keys: 0, sources: 0 };
    for (const [key, value] of archive.settings) {
      if (!ids.includes(groupOf(key))) continue;
      try { await configuration().update(key, value, vscode.ConfigurationTarget.Global); result.count++; } catch { result.skipped++; }
    }
    if (ids.includes('keymap') && archive.keys.length) {
      const file = userFile('keybindings.json'), mine = parse(await readText(fs, file), []);
      const known = new Set(mine.map(item => JSON.stringify(item))), added = archive.keys.filter(item => plain(item) && typeof item.key === 'string' && typeof item.command === 'string' && !known.has(JSON.stringify(item)));
      if (added.length) await fs.writeFile(file, JSON.stringify([...mine, ...added], null, 2) + '\n');
      result.keys = added.length;
    }
    if (ids.includes('data-sources') && archive.sources) {
      const manager = getGlobalProfiles();
      if (typeof manager?.importGlobalProfiles !== 'function') throw Error('Global data sources are unavailable. Open the database workbench and retry.');
      const review = manager.reviewGlobalProfileImport(archive.sources);
      result.sources = (await manager.importGlobalProfiles(archive.sources, { review, strategy: 'skip' })).imported;
    }
    return result;
  }

  const two = value => String(value).padStart(2, '0');
  const backupFolder = () => { const date = now(); return path.join(path.dirname(userFolder()), 'config-backup', `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}-${two(date.getMinutes())}`); };

  /** Moves the files of the user's settings into the backup folder. The defaults stand from the next start on. */
  async function restore({ folder } = {}) {
    if (typeof folder !== 'string' || path.dirname(folder) !== path.join(path.dirname(userFolder()), 'config-backup')) throw Error('Name a backup folder of this application.');
    let place = folder;
    for (let number = 2; ; number++) { try { await fs.access(place); place = `${folder}-${number}`; } catch { break; } }
    await fs.mkdir(place, { recursive: true });
    const moved = [];
    try {
      for (const name of ['settings.json', 'keybindings.json', 'snippets']) {
        try { await fs.rename(userFile(name), path.join(place, name)); moved.push(name); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    } catch (error) {
      for (const name of moved) await fs.rename(path.join(place, name), userFile(name)).catch(() => undefined);
      throw Error(`The settings could not be put aside: ${error.message}`);
    }
    return { folder: place, moved };
  }

  return { components: async () => ({ components: listed(await current()), file: userFile('settings.zip') }), export: write, exists: ({ file }) => exists(file), listed, apply, backupFolder, restore };
}

/** The preview of one of our own archives, in the form of the import of other products' archives. */
function ownPreview(files, bytes, source, own) {
  const archive = decodeArchive(files);
  if (!archive) return undefined;
  return { fingerprint: sha(bytes), source, entries: [], database: undefined, archive, own: true, components: own.listed(archive).map(item => ({ id: item.id, label: item.label, note: item.note, supported: true })) };
}

function registerOwnSettings(vscode, options) {
  const own = createOwnSettings(vscode, options);
  return { own, registration: vscode.Disposable.from(
    vscode.commands.registerCommand('rocketbrain.settingsFile.components', () => own.components()),
    vscode.commands.registerCommand('rocketbrain.settingsFile.exists', request => own.exists(request)),
    vscode.commands.registerCommand('rocketbrain.settingsFile.export', request => own.export(request)),
    vscode.commands.registerCommand('rocketbrain.settingsFile.backupFolder', () => own.backupFolder()),
    vscode.commands.registerCommand('rocketbrain.settingsFile.restore', request => own.restore(request))) };
}

module.exports = { createOwnSettings, registerOwnSettings, decodeArchive, ownPreview, entryPattern, groupOf };
