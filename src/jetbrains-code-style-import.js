'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { discoverJetBrainsProfiles, parseGlobalCodeStyleXml, readProfileCodeStyle, readZipCodeStyle,
  readZipComponentPreview, withUsualJava } =
  require('./jetbrains-settings-profiles');
const { entryPattern, ownPreview } = require('./own-settings');

const MAX_SOURCE_BYTES = 1024 * 1024;
const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;
const NOT_IMPORTED = 'The default indents and the code style of Java and SQL are supported. Keymaps, color schemes, plugins, accounts, data sources, and other settings are not imported.';

// JetBrains documents EditorConfig as an export format for IDE-level code styles.
// Only global [*] properties with direct Rocketbrain equivalents are imported. The styles of Java and SQL are read from XML files.
function parseExportedEditorConfig(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_SOURCE_BYTES) {
    throw Error('The exported EditorConfig file must be at most 1 MiB.');
  }
  const values = new Map();
  let globalSection = false;
  for (const line of text.replace(/^\uFEFF/u, '').split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
    if (trimmed.startsWith('[')) {
      globalSection = /^\[\*\]$/u.test(trimmed);
      continue;
    }
    if (!globalSection) continue;
    const match = /^([a-z_]+)\s*=\s*(.*?)\s*$/iu.exec(trimmed);
    if (match) values.set(match[1].toLowerCase(), match[2].toLowerCase());
  }
  const entries = [];
  const add = (key, value, label) => entries.push({ key, value, label });
  const indentStyle = values.get('indent_style');
  if (indentStyle === 'space' || indentStyle === 'tab') {
    add('editor.insertSpaces', indentStyle === 'space', 'Indent style');
  }
  const numericIndent = values.get('indent_size');
  const numericTab = values.get('tab_width');
  const width = indentStyle === 'tab' ? numericTab ?? numericIndent : numericIndent ?? numericTab;
  if (/^\d{1,2}$/u.test(width ?? '') && Number(width) >= 1 && Number(width) <= 16) {
    add('editor.tabSize', Number(width), 'Indent width');
  }
  const eol = values.get('end_of_line');
  if (['lf', 'crlf', 'cr'].includes(eol)) add('files.eol', { lf: '\n', crlf: '\r\n', cr: '\r' }[eol], 'Line endings');
  for (const [source, target, label] of [
    ['insert_final_newline', 'files.insertFinalNewline', 'Final newline'],
    ['trim_trailing_whitespace', 'files.trimTrailingWhitespace', 'Trim trailing whitespace'],
  ]) {
    const value = values.get(source);
    if (value === 'true' || value === 'false') add(target, value === 'true', label);
  }
  return entries;
}

function sameValue(left, right) { return JSON.stringify(left) === JSON.stringify(right); }

function createJetBrainsCodeStyleImport(vscode, options = {}) {
  const fileSystem = options.fileSystem ?? fs;
  const now = options.now ?? Date.now;
  const previews = new Map();
  const profiles = new Map();

  async function readSelectedFile(file) {
    const isXml = typeof file === 'string' && path.extname(file).toLowerCase() === '.xml';
    if (typeof file !== 'string' || !isXml && !path.basename(file).toLowerCase().endsWith('.editorconfig')) {
      throw Error('Choose a JetBrains-exported .editorconfig file or the XML file of a code style.');
    }
    const stat = await fileSystem.stat(file);
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES) throw Error('The code style must be a regular file up to 1 MiB.');
    const content = await fileSystem.readFile(file);
    if (content.byteLength > MAX_SOURCE_BYTES) throw Error('The exported EditorConfig file must be at most 1 MiB.');
    return { fingerprint: crypto.createHash('sha256').update(content).digest('hex'),
      isScheme: isXml, entries: isXml ? parseGlobalCodeStyleXml(Buffer.from(content)) : parseExportedEditorConfig(content.toString('utf8')) };
  }

  async function chooseAndPreview() {
    const selected = await vscode.window.showOpenDialog({
      title: 'Select a JetBrains Code Style',
      openLabel: 'Review Code Style',
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { 'EditorConfig, Code Style XML': ['editorconfig', 'xml'] },
    });
    if (!selected?.length) return undefined;
    const file = selected[0].fsPath;
    return previewSnapshot(() => readSelectedFile(file),
      'The default indents, the file endings and the code style of Java and SQL are supported, the latter from the XML file of a scheme or of a project (.idea/codeStyles/Project.xml). Other code style, keymaps, accounts, plugins, and data sources are not imported.',
      file);
  }

  async function sources() {
    const listed = await discoverJetBrainsProfiles({ fileSystem,
      env: options.env ?? process.env, platform: options.platform ?? process.platform, now: now() });
    // The open projects have a scheme of their own when .idea/codeStyles/Project.xml is there.
    const projects = [];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const file = folder.uri?.scheme === 'file' && path.join(folder.uri.fsPath, '.idea', 'codeStyles', 'Project.xml');
      if (file && await fileSystem.stat(file).then(stat => stat.isFile(), () => false)) projects.push({ id: `project:${file}`, label: `Project ${folder.name}`, older: false, file });
    }
    profiles.clear();
    for (const profile of [...listed, ...projects]) profiles.set(profile.id, profile);
    return [...profiles.values()].map(profile => ({ id: profile.id, label: profile.label, older: profile.older }));
  }

  async function previewSnapshot(read, excluded, fallbackSource) {
    const snapshot = await read(), valueOf = key => vscode.workspace.getConfiguration().inspect(key)?.globalValue;
    const entries = (snapshot.isScheme ? withUsualJava(snapshot.entries, valueOf) : snapshot.entries).map(({ isPart, ...item }) => {
      const previous = valueOf(item.key);
      return { ...item, value: isPart ? { ...previous, ...item.value } : item.value, previous };
    });
    const components = snapshot.components?.map(item =>
      ['global-data-sources', 'drivers'].includes(item.id) &&
      (!options.globalProfileState || typeof options.getGlobalProfiles !== 'function')
        ? { ...item, supported: false, note: 'Global database settings are unavailable in this session.' }
        : item);
    const token = crypto.randomUUID();
    previews.clear();
    previews.set(token, { read, fingerprint: snapshot.fingerprint, entries,
      components, database: snapshot.database, archive: snapshot.archive, createdAt: now() });
    return { token, source: snapshot.source || fallbackSource, entries: entries.map(item => ({ ...item,
      changed: !sameValue(item.previous, item.value) })),
    excluded, components, ...(snapshot.own ? { own: true } : {}) };
  }

  async function previewProfile(sourceId) {
    if (!profiles.size) await sources();
    const profile = profiles.get(sourceId);
    if (!profile) throw Error('Choose a detected JetBrains IDE profile.');
    return previewSnapshot(() => profile.file ? readSelectedFile(profile.file) : readProfileCodeStyle(profile, fileSystem),
      NOT_IMPORTED,
      profile.label);
  }

  async function chooseArchiveAndPreview() {
    const selection = await vscode.window.showOpenDialog({
      title: 'Select a JetBrains settings ZIP',
      openLabel: 'Review Exported Settings',
      canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
      filters: { ZIP: ['zip'] }
    });
    if (!selection?.length) return undefined;
    const file = selection[0].fsPath;
    if (path.extname(file).toLowerCase() !== '.zip') throw Error('Choose an exported settings ZIP.');
    return previewSnapshot(() => readZipCodeStyle(file, fileSystem),
      NOT_IMPORTED,
      file);
  }

  async function chooseArchiveComponentsAndPreview() {
    const selection = await vscode.window.showOpenDialog({
      title: 'Import Settings', openLabel: 'Select Settings ZIP',
      canSelectFiles: true, canSelectFolders: false, canSelectMany: false,
      filters: { ZIP: ['zip'] },
    });
    if (!selection?.length) return undefined;
    const file = selection[0].fsPath;
    if (path.extname(file).toLowerCase() !== '.zip') throw Error('Choose an exported settings ZIP.');
    return previewSnapshot(() => readZipComponentPreview(file, fileSystem, options.own && { pattern: entryPattern, preview: (...args) => ownPreview(...args, options.own) }),
      'Only listed, supported components are applied. Database sources need local credentials before connection; driver descriptions do not approve executable JARs.', file);
  }

  function globalProfiles() {
    const manager = options.getGlobalProfiles?.();
    if (!options.globalProfileState || typeof manager?.importGlobalProfiles !== 'function' ||
        typeof manager?.reviewGlobalProfileImport !== 'function') {
      throw Error('Global database settings are unavailable. Open the database workbench and retry.');
    }
    return manager;
  }

  function mergedDriverDescriptions(incoming) {
    const existing = options.globalProfileState.listDrivers();
    const byId = new Map(existing.map(item => [item.id.toLowerCase(), item]));
    let added = 0;
    for (const item of incoming) {
      const key = item.id.toLowerCase();
      const prior = byId.get(key);
      if (prior && !sameValue(prior, item)) {
        throw Error('An imported driver identity conflicts with a saved description. Review it before replacing either driver.');
      }
      if (!prior) { byId.set(key, item); added++; }
    }
    return { drivers: [...byId.values()], added };
  }

  async function applyDatabaseComponents(planned, token, selectedComponents) {
    if (planned.databaseApplying) throw Error('The database settings import is already in progress.');
    planned.databaseApplying = true;
    try {
      const latest = await planned.read();
      if (previews.get(token) !== planned) throw Error('The settings ZIP preview was cancelled.');
      if (latest.fingerprint !== planned.fingerprint) {
        throw Error('The settings ZIP changed after the preview. Review it again.');
      }
      const manager = globalProfiles();
      const sourceCandidates = selectedComponents.includes('global-data-sources')
        ? latest.database?.sources || [] : [];
      const driverCandidates = selectedComponents.includes('drivers')
        ? latest.database?.drivers || [] : [];
      if (selectedComponents.includes('global-data-sources') && !sourceCandidates.length ||
          selectedComponents.includes('drivers') && !driverCandidates.length) {
        throw Error('A selected database component no longer has supported entries. Review the ZIP again.');
      }
      const existingNames = new Set(manager.list().map(row =>
        JSON.stringify([row.profile.group, row.profile.name].map(value => value.normalize('NFC').toLowerCase()))));
      const profiles = sourceCandidates.map(source => ({
        name: source.name, group: source.group, provider: source.provider,
        host: source.host, port: source.port, database: source.database, user: source.user,
        tls: { mode: 'disabled' }
      }));
      if (profiles.some(profile => existingNames.has(JSON.stringify([
        profile.group, profile.name].map(value => value.normalize('NFC').toLowerCase()))))) {
        throw Error('A project or global data source already uses an imported name and group. Rename the existing source before applying this ZIP.');
      }
      const merged = mergedDriverDescriptions(driverCandidates);
      const payload = { format: 'RocketbrainConnectionProfiles', version: 1,
        credentialsIncluded: false, profiles };
      let imported = 0;
      if (profiles.length) {
        const review = manager.reviewGlobalProfileImport(payload);
        if (review.conflicts) throw Error('Global data sources changed after the preview. Review the ZIP again.');
        if (previews.get(token) !== planned) throw Error('The settings ZIP preview was cancelled.');
        options.globalProfileState.stageDrivers(merged.drivers);
        try {
          const result = await manager.importGlobalProfiles(payload, { review, strategy: 'skip' });
          imported = result.imported;
          if (imported !== profiles.length) throw Error('Only part of the selected global sources was imported. Review the saved list.');
        } finally { options.globalProfileState.clearStaged(); }
      } else if (merged.added) {
        if (previews.get(token) !== planned) throw Error('The settings ZIP preview was cancelled.');
        await options.globalProfileState.applyDrivers(merged.drivers);
      }
      previews.delete(token);
      return { count: imported + merged.added, sources: imported, drivers: merged.added,
        components: selectedComponents, restartRequired: false, requiresCredentials: imported > 0 };
    } finally { planned.databaseApplying = false; }
  }

  async function applyArchiveComponents(token, selectedComponents) {
    const planned = previews.get(token);
    if (!planned || now() - planned.createdAt > PREVIEW_LIFETIME_MS) {
      throw Error('The settings ZIP preview expired. Review the export again.');
    }
    if (!Array.isArray(planned.components) || !Array.isArray(selectedComponents) ||
        !selectedComponents.length || new Set(selectedComponents).size !== selectedComponents.length ||
        selectedComponents.some(id => !planned.components.some(item => item.id === id && item.supported))) {
      throw Error('Choose a supported component from this settings ZIP.');
    }
    if (planned.archive) {
      const latest = await planned.read();
      if (latest.fingerprint !== planned.fingerprint) throw Error('The settings ZIP changed after the preview. Review it again.');
      const { count, skipped, keys, sources } = await options.own.apply(planned.archive, selectedComponents);
      previews.delete(token);
      return { count: count + keys, skipped, components: selectedComponents, own: true, ...(selectedComponents.includes('data-sources') ? { sources, requiresCredentials: sources > 0 } : {}) };
    }
    if (selectedComponents.includes('code-style') && selectedComponents.length > 1) {
      throw Error('Import Code Style separately from database components so each Apply remains reviewable.');
    }
    if (!selectedComponents.includes('code-style')) {
      if (selectedComponents.some(id => !['global-data-sources', 'drivers'].includes(id))) {
        throw Error('Choose supported database components from this settings ZIP.');
      }
      return applyDatabaseComponents(planned, token, selectedComponents);
    }
    const changedKeys = planned.entries.filter(item => !sameValue(item.previous, item.value))
      .map(item => item.key);
    const result = await apply(token, changedKeys);
    return { ...result, components: ['code-style'], restartRequired: false };
  }

  async function apply(token, selectedKeys) {
    const planned = previews.get(token);
    if (!planned || now() - planned.createdAt > PREVIEW_LIFETIME_MS) {
      throw Error('The code style preview expired. Review the export again.');
    }
    if (!Array.isArray(selectedKeys) || selectedKeys.some(key =>
      typeof key !== 'string' || !planned.entries.some(item => item.key === key))) {
      throw Error('Choose only settings shown in the preview.');
    }
    if (planned.applying) throw Error('The code style import is already in progress.');
    planned.applying = true;
    try {
      const latest = await planned.read();
      if (previews.get(token) !== planned) throw Error('The code style preview was cancelled.');
      if (latest.fingerprint !== planned.fingerprint) {
        throw Error('The exported code style changed after the preview. Review it again.');
      }
      const entries = planned.entries.filter(item => selectedKeys.includes(item.key));
      for (const item of entries) {
        const current = vscode.workspace.getConfiguration().inspect(item.key)?.globalValue;
        if (!sameValue(item.previous, current)) {
          throw Error('Rocketbrain settings changed after the preview. Review them again.');
        }
      }
      const changed = entries.filter(item => !sameValue(item.previous, item.value));
      const applied = [];
      try {
        for (const item of changed) {
          if (previews.get(token) !== planned) throw Error('The code style preview was cancelled.');
          await vscode.workspace.getConfiguration().update(item.key, item.value, vscode.ConfigurationTarget.Global);
          applied.push(item);
        }
        if (previews.get(token) !== planned) throw Error('The code style preview was cancelled.');
      } catch (error) {
        const failedRollbacks = [];
        for (const item of applied.reverse()) {
          try {
            await vscode.workspace.getConfiguration().update(item.key, item.previous, vscode.ConfigurationTarget.Global);
          } catch { failedRollbacks.push(item.key); }
        }
        throw Error(failedRollbacks.length
          ? `Code style import stopped and these settings could not be restored: ${failedRollbacks.join(', ')}.`
          : `Code style import stopped; earlier changes were restored: ${error.message}`);
      }
      previews.delete(token);
      return { count: changed.length, keys: changed.map(item => item.key) };
    } finally {
      planned.applying = false;
    }
  }

  function cancel(token) {
    if (previews.get(token)?.databaseApplying) return false;
    return previews.delete(token);
  }

  return { sources, chooseAndPreview, previewProfile, chooseArchiveAndPreview,
    chooseArchiveComponentsAndPreview, applyArchiveComponents, apply, cancel };
}

function registerJetBrainsCodeStyleImport(context, vscode, options = {}) {
  const importer = createJetBrainsCodeStyleImport(vscode, options);
  const subscriptions = [
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.sources', () => importer.sources()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.chooseAndPreview', () => importer.chooseAndPreview()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.previewProfile',
      sourceId => importer.previewProfile(sourceId)),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveAndPreview',
      () => importer.chooseArchiveAndPreview()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.chooseArchiveComponentsAndPreview',
      () => importer.chooseArchiveComponentsAndPreview()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.applyArchiveComponents',
      (token, components) => importer.applyArchiveComponents(token, components)),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.apply', (token, keys) => importer.apply(token, keys)),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.cancel', token => importer.cancel(token)),
  ];
  context.subscriptions.push(...subscriptions);
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { parseExportedEditorConfig, createJetBrainsCodeStyleImport, registerJetBrainsCodeStyleImport };
