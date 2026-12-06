'use strict';

const path = require('node:path');
const { STORAGE_KEY, filePatternOptions, validPattern, validLanguage, matchingEntry,
  normalizeEntries, unknownTextFile, shebangLanguage } = require('./project-file-types');

const MODE_OPTIONS = Object.freeze([
  { label: 'Open matching files as text and auto-detect file type by content', value: 'text' },
  { label: 'Open matching files in Rocketbrain', value: 'ide' },
  { label: 'Open matching files in associated application', value: 'external' }
]);
const commonLanguages = ['java', 'kotlin', 'sql', 'javascript', 'typescript', 'python', 'json', 'jsonc',
  'xml', 'yaml', 'markdown', 'properties', 'plaintext', 'shellscript'];

function createProjectFileTypes(context, vscode, { isDisposed = () => false } = {}) {
  const fallback = new Map();
  const state = context.globalState || {
    get: (key, defaultValue) => fallback.get(key) ?? defaultValue,
    update: async (key, value) => { fallback.set(key, value); }
  };
  const listeners = [];
  const entries = () => normalizeEntries(state.get(STORAGE_KEY, []));
  const config = scope => vscode.workspace.getConfiguration('files', scope);
  const settingsValue = scope => {
    const value = config(scope).get('associations', {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  };
  const globalValue = () => {
    const value = config().inspect?.('associations')?.globalValue;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  };
  const target = vscode.ConfigurationTarget?.Global ?? true;
  const alive = check => !isDisposed() && (!check || check());

  async function languages(preferred) {
    const offered = await vscode.languages?.getLanguages?.() || commonLanguages;
    const available = new Set(offered.filter(validLanguage));
    const order = [...new Set([preferred, ...commonLanguages, ...offered].filter(value => available.has(value)))];
    return { available, options: order.slice(0, 95).map(value => ({ label: value, value })) };
  }

  async function save(nextEntries, oldEntry, replacement) {
    const original = { ...globalValue() };
    const revised = { ...original };
    if (oldEntry && oldEntry.mode !== 'external' &&
        revised[oldEntry.pattern] === (oldEntry.mode === 'text' ? 'plaintext' : oldEntry.language)) {
      delete revised[oldEntry.pattern];
    }
    if (replacement && replacement.mode !== 'external') {
      revised[replacement.pattern] = replacement.mode === 'text' ? 'plaintext' : replacement.language;
    }
    if (JSON.stringify(original) !== JSON.stringify(revised)) await config().update('associations', revised, target);
    try { await state.update(STORAGE_KEY, nextEntries); }
    catch (error) {
      if (JSON.stringify(original) !== JSON.stringify(revised)) {
        try { await config().update('associations', original, target); } catch { /* Keep the primary error. */ }
      }
      throw error;
    }
  }

  async function apply(entry, oldPattern, check) {
    if (!validPattern(entry?.pattern) || !['text', 'ide', 'external'].includes(entry.mode) ||
        entry.mode === 'ide' && !validLanguage(entry.language)) throw Error('Choose a file pattern and recognized file type.');
    if (!alive(check)) return { status: 'cancelled' };
    if (entry.mode === 'ide') {
      const offered = await languages(entry.language);
      if (!offered.available.has(entry.language)) throw Error('Choose an installed editor file type.');
    }
    const current = entries();
    const old = current.find(row => row.pattern === oldPattern);
    const duplicate = current.find(row => row.pattern.toLowerCase() === entry.pattern.toLowerCase() &&
      row.pattern !== oldPattern);
    if (duplicate) throw Error('This file pattern is already associated. Edit its existing entry.');
    if (!alive(check)) return { status: 'cancelled' };
    const next = current.filter(row => row.pattern !== oldPattern && row.pattern !== entry.pattern);
    next.push(entry);
    await save(next, old, entry);
    return { status: 'saved', entry };
  }

  async function remove(pattern, check) {
    if (!alive(check)) return { status: 'cancelled' };
    const current = entries();
    const old = current.find(entry => entry.pattern === pattern);
    if (!old) return { status: 'missing' };
    await save(current.filter(entry => entry.pattern !== pattern), old);
    return { status: 'removed' };
  }

  async function replaceAll(request) {
    const previous = entries();
    if (!request || JSON.stringify(previous) !== JSON.stringify(request.expected)) {
      throw Error('File type associations changed. Reopen Settings before applying.');
    }
    if (!Array.isArray(request.entries) || request.entries.length > 100) {
      throw Error('Choose at most 100 file type patterns.');
    }
    const next = normalizeEntries(request.entries);
    if (next.length !== request.entries.length ||
        new Set(next.map(row => row.pattern.toLowerCase())).size !== next.length) {
      throw Error('File type patterns must be valid and unique.');
    }
    const available = (await languages()).available;
    if (next.some(row => row.mode === 'ide' && !available.has(row.language))) {
      throw Error('Choose an installed editor file type.');
    }
    const before = { ...globalValue() }, after = { ...before };
    for (const row of previous) {
      const expected = row.mode === 'text' ? 'plaintext' : row.language;
      if (row.mode !== 'external' && after[row.pattern] === expected) delete after[row.pattern];
    }
    for (const row of next) if (row.mode !== 'external') {
      after[row.pattern] = row.mode === 'text' ? 'plaintext' : row.language;
    }
    if (JSON.stringify(before) !== JSON.stringify(after)) await config().update('associations', after, target);
    try { await state.update(STORAGE_KEY, next); }
    catch (error) {
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        try { await config().update('associations', before, target); } catch { /* Keep the primary error. */ }
      }
      throw error;
    }
    return { status: 'saved', entries: next };
  }

  async function associationDialog(uri, { automatic = false, check } = {}) {
    if (uri?.scheme !== 'file' || typeof uri.fsPath !== 'string' || !path.isAbsolute(uri.fsPath)) {
      throw Error('Choose a local Project file.');
    }
    const choices = filePatternOptions(uri.fsPath);
    const current = matchingEntry(entries(), uri.fsPath);
    const offered = await languages(current?.language || 'plaintext');
    if (!alive(check)) return { status: 'cancelled' };
    const response = await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
      title: 'Register New File Type Association',
      description: automatic ? `Choose how to open ${path.basename(uri.fsPath)}.` :
        `Choose how Rocketbrain should open ${path.basename(uri.fsPath)}.`,
      fields: [
        { name: 'filePattern', label: 'File pattern', type: 'select', value: current?.pattern || choices[0],
          options: [...new Set([...choices, ...(current ? [current.pattern] : [])])].map(value => ({ label: value, value })) },
        { name: 'openAs', label: 'Open matching files', type: 'select', value: current?.mode || 'ide',
          options: MODE_OPTIONS },
        { name: 'language', label: 'File type', type: 'select', value: current?.language || 'plaintext',
          options: offered.options }
      ],
      actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'OK', primary: true }]
    });
    if (response?.action !== 'ok' || !alive(check)) return { status: 'cancelled' };
    const pattern = String(response.values?.filePattern || '');
    const mode = String(response.values?.openAs || '');
    const language = String(response.values?.language || '');
    if (!choices.includes(pattern)) throw Error('Choose the current name or its extension pattern.');
    // Choosing a single-file pattern should not delete an existing extension-wide rule.
    const oldPattern = current && (current.pattern === pattern || !current.pattern.startsWith('*.')) ?
      current.pattern : undefined;
    const saved = await apply({ pattern, mode, ...(mode === 'ide' ? { language } : {}) }, oldPattern, check);
    const active = vscode.window.activeTextEditor?.document;
    if (saved.status === 'saved' && active?.uri?.toString() === uri.toString() && mode !== 'external') {
      await languageDocument(active, saved.entry);
    }
    return saved;
  }

  async function settingsDialog(check) {
    for (;;) {
      if (!alive(check)) return;
      const current = entries();
      const response = await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
        title: 'Settings · Editor · File Types',
        description: 'Manage user file name patterns. Changes apply after OK and remain after reopening Rocketbrain.',
        fields: current.length ? [{ name: 'pattern', label: 'File name patterns', type: 'select',
          value: current[0].pattern, options: current.slice(0, 100).map(row => ({
            label: `${row.pattern}  →  ${row.mode === 'ide' ? row.language : row.mode}`, value: row.pattern })) }] : [],
        actions: [{ id: 'close', label: 'Close' }, { id: 'add', label: 'Add' },
          ...(current.length ? [{ id: 'edit', label: 'Edit' }, { id: 'remove', label: 'Remove' }] : [])]
      });
      if (!response || response.action === 'close' || !alive(check)) return;
      const old = response.action === 'add' ? undefined :
        current.find(row => row.pattern === response.values?.pattern);
      if (response.action === 'remove' && old) {
        const answer = await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
          title: 'Remove File Type Association', description: `Remove ${old.pattern}?`, fields: [],
          actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'remove', label: 'Remove', primary: true }]
        });
        if (answer?.action === 'remove' && alive(check)) await remove(old.pattern, check);
        continue;
      }
      if (!['add', 'edit'].includes(response.action)) continue;
      const offered = await languages(old?.language || 'plaintext');
      const answer = await vscode.commands.executeCommand('rocketbrain.desktop.promptForm', {
        title: response.action === 'add' ? 'Add File Type Association' : 'Edit File Type Association',
        fields: [
          { name: 'filePattern', label: 'File name pattern', type: 'text', required: true,
            maxLength: 255, value: old?.pattern || '', placeholder: '*.extension or file.extension' },
          { name: 'openAs', label: 'Open matching files', type: 'select',
            value: old?.mode || 'ide', options: MODE_OPTIONS },
          { name: 'language', label: 'File type', type: 'select',
            value: old?.language || 'plaintext', options: offered.options }
        ], actions: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'OK', primary: true }]
      });
      if (answer?.action !== 'ok' || !alive(check)) continue;
      const pattern = String(answer.values?.filePattern || '');
      const mode = String(answer.values?.openAs || '');
      const language = String(answer.values?.language || '');
      await apply({ pattern, mode, ...(mode === 'ide' ? { language } : {}) }, old?.pattern, check);
    }
  }

  async function languageDocument(document, entry) {
    if (!entry || entry.mode === 'external') return document;
    const desired = entry.mode === 'text' ? shebangLanguage(document.getText?.()) || 'plaintext' : entry.language;
    if (document.languageId === desired || !vscode.languages?.setTextDocumentLanguage) return document;
    return vscode.languages.setTextDocumentLanguage(document, desired);
  }

  async function resolveProjectOpen(uri, loadDocument, check) {
    if (!alive(check)) return { kind: 'cancelled' };
    let entry = matchingEntry(entries(), uri.fsPath);
    if (entry?.mode === 'external') {
      if (!await vscode.env?.openExternal?.(uri)) throw Error('The associated application could not open this file.');
      return { kind: 'external' };
    }
    let document = await loadDocument();
    if (!entry && document.languageId === 'plaintext' &&
        unknownTextFile(document, uri.fsPath, settingsValue(uri))) {
      const result = await associationDialog(uri, { automatic: true, check });
      if (result.status !== 'saved') return { kind: 'cancelled' };
      entry = result.entry;
    }
    if (!alive(check)) return { kind: 'cancelled' };
    if (entry?.mode === 'external') {
      if (!await vscode.env?.openExternal?.(uri)) throw Error('The associated application could not open this file.');
      return { kind: 'external' };
    }
    document = await languageDocument(document, entry);
    return { kind: 'document', document };
  }

  if (vscode.workspace.onDidOpenTextDocument) listeners.push(vscode.workspace.onDidOpenTextDocument(document => {
    const entry = document?.uri?.scheme === 'file' ? matchingEntry(entries(), document.uri.fsPath) : undefined;
    if (entry?.mode !== 'text') return;
    void languageDocument(document, entry).catch(error =>
      vscode.window.showWarningMessage?.(`File type detection: ${error.message}`));
  }));

  return { associationDialog, settingsDialog, resolveProjectOpen, apply, remove, replaceAll, entries,
    dispose() { for (const listener of listeners) listener.dispose?.(); } };
}

module.exports = { MODE_OPTIONS, createProjectFileTypes };
