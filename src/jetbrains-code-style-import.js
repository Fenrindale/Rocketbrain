'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_SOURCE_BYTES = 1024 * 1024;
const PREVIEW_LIFETIME_MS = 15 * 60 * 1000;

// JetBrains documents EditorConfig as an export format for IDE-level code styles.
// Only global [*] properties with direct Rocketbrain equivalents are imported.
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

  async function readSelectedFile(file) {
    if (typeof file !== 'string' || !path.basename(file).toLowerCase().endsWith('.editorconfig')) {
      throw Error('Choose a JetBrains-exported .editorconfig file.');
    }
    const stat = await fileSystem.stat(file);
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES) throw Error('The exported EditorConfig file must be a regular file up to 1 MiB.');
    const content = await fileSystem.readFile(file);
    if (content.byteLength > MAX_SOURCE_BYTES) throw Error('The exported EditorConfig file must be at most 1 MiB.');
    return { fingerprint: crypto.createHash('sha256').update(content).digest('hex'),
      entries: parseExportedEditorConfig(content.toString('utf8')) };
  }

  async function chooseAndPreview() {
    const selected = await vscode.window.showOpenDialog({
      title: 'Select a JetBrains-exported EditorConfig',
      openLabel: 'Review Code Style',
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      filters: { EditorConfig: ['editorconfig'] },
    });
    if (!selected?.length) return undefined;
    const file = selected[0].fsPath;
    const snapshot = await readSelectedFile(file);
    const entries = snapshot.entries.map(item => ({ ...item,
      previous: vscode.workspace.getConfiguration().inspect(item.key)?.globalValue }));
    const token = crypto.randomUUID();
    previews.clear();
    previews.set(token, { file, fingerprint: snapshot.fingerprint, entries, createdAt: now() });
    return { token, source: file, entries: entries.map(item => ({ ...item,
      changed: !sameValue(item.previous, item.value) })),
    excluded: 'Only global indentation and file ending preferences are supported. Other code style, keymaps, accounts, plugins, and data sources are not imported.' };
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
    const latest = await readSelectedFile(planned.file);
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
        await vscode.workspace.getConfiguration().update(item.key, item.value, vscode.ConfigurationTarget.Global);
        applied.push(item);
      }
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
  }

  return { chooseAndPreview, apply };
}

function registerJetBrainsCodeStyleImport(context, vscode, options = {}) {
  const importer = createJetBrainsCodeStyleImport(vscode, options);
  const subscriptions = [
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.chooseAndPreview', () => importer.chooseAndPreview()),
    vscode.commands.registerCommand('rocketbrain.desktop.jetbrainsCodeStyle.apply', (token, keys) => importer.apply(token, keys)),
  ];
  context.subscriptions.push(...subscriptions);
  return { dispose() { for (const item of subscriptions) item.dispose(); } };
}

module.exports = { parseExportedEditorConfig, createJetBrainsCodeStyleImport, registerJetBrainsCodeStyleImport };
