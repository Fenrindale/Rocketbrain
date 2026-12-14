'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { filePatternOptions, validPattern, matchingEntry, unknownTextFile, shebangLanguage } =
  require('../src/project-file-types');
const { createProjectFileTypes } = require('../src/project-file-types-vscode');

const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
const result = (action, values = {}) => ({ action, values });

function host(options = {}) {
  const storage = new Map(), dialogs = [], shown = [], writes = [], external = [];
  let associations = {}, activeTextEditor;
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    commands: { async executeCommand(id, request) {
      assert.equal(id, 'rocketbrain.desktop.promptForm');
      shown.push(request);
      const next = dialogs.shift();
      assert.ok(next, `No response was queued for ${request.title}`);
      return typeof next === 'function' ? next(request) : next;
    } },
    workspace: { getConfiguration(section) {
      assert.equal(section, 'files');
      return { get(key) { assert.equal(key, 'associations'); return associations; },
        inspect(key) { assert.equal(key, 'associations'); return { globalValue: associations }; },
        async update(key, value, scope) { assert.equal(key, 'associations'); assert.equal(scope, 1);
          associations = value; writes.push({ ...value }); } };
    } },
    window: { get activeTextEditor() { return activeTextEditor; },
      showWarningMessage(message) { throw Error(`Unexpected warning: ${message}`); } },
    languages: { async getLanguages() { return ['plaintext', 'java', 'json', 'python', 'shellscript']; },
      async setTextDocumentLanguage(document, languageId) { document.languageId = languageId; return document; } },
    env: { async openExternal(value) { external.push(value.fsPath); return true; } }
  };
  const context = { globalState: { get: (key, fallback) => storage.get(key) ?? fallback,
    async update(key, value) { if (options.failStorage) throw Error('storage rejected'); storage.set(key, value); } } };
  const service = createProjectFileTypes(context, vscode);
  return { service, dialogs, shown, writes, external, storage, vscode,
    get associations() { return associations; },
    set associations(value) { associations = value; },
    set activeTextEditor(value) { activeTextEditor = value; } };
}

test('file patterns prefer the current name and reject broad or path escaping masks', () => {
  assert.deepEqual(filePatternOptions(path.join('C:', 'demo', 'a.foo')), ['a.foo', '*.foo']);
  assert.equal(validPattern('*.foo'), true);
  for (const invalid of ['*', '**/*.foo', '../a.foo', 'a?.foo', 'a\\b.foo', ''])
    assert.equal(validPattern(invalid), false, invalid);
  assert.equal(matchingEntry([{ pattern: '*.foo', mode: 'text' },
    { pattern: 'a.foo', mode: 'ide', language: 'java' }], 'a.foo').language, 'java');
  assert.equal(matchingEntry([{ pattern: '*.foo', mode: 'text' }], 'b.foo').mode, 'text');
  assert.equal(unknownTextFile({ languageId: 'plaintext' }, 'a.foo', {}), true);
  assert.equal(unknownTextFile({ languageId: 'plaintext' }, 'a.txt', {}), false);
  assert.equal(unknownTextFile({ languageId: 'plaintext' }, 'a.foo', { '*.foo': 'plaintext' }), false);
  assert.equal(shebangLanguage('#!/usr/bin/env python3\nprint(1)'), 'python');
});

test('unknown Project file opens Register New File Type Association, persists extension type, and reopens', async () => {
  const h = host(), file = uri(path.join('C:', 'demo', 'example.foo'));
  const document = { uri: file, languageId: 'plaintext', getText: () => 'sample' };
  h.dialogs.push(request => {
    assert.equal(request.title, 'Register New File Type Association');
    assert.deepEqual(request.fields[0].options.map(row => row.value), ['example.foo', '*.foo']);
    assert.deepEqual(request.fields[1].options.map(row => row.value), ['text', 'ide', 'external']);
    return result('ok', { filePattern: '*.foo', openAs: 'ide', language: 'java' });
  });
  const first = await h.service.resolveProjectOpen(file, async () => document, () => true);
  assert.equal(first.kind, 'document');
  assert.equal(first.document.languageId, 'java');
  assert.equal(h.associations['*.foo'], 'java');
  assert.deepEqual(h.service.entries(), [{ pattern: '*.foo', mode: 'ide', language: 'java' }]);
  const reopened = { uri: uri(path.join('C:', 'demo', 'other.foo')), languageId: 'plaintext', getText: () => 'other' };
  const second = await h.service.resolveProjectOpen(reopened.uri, async () => reopened, () => true);
  assert.equal(second.kind, 'document');
  assert.equal(second.document.languageId, 'java');
  assert.equal(h.shown.length, 1);
});

test('automatic dialog cancellation and changed Project selection preserve settings', async () => {
  const h = host(), file = uri(path.join('C:', 'demo', 'unknown.xyz'));
  h.dialogs.push(result('cancel'));
  assert.deepEqual(await h.service.resolveProjectOpen(file,
    async () => ({ uri: file, languageId: 'plaintext', getText: () => '' }), () => true),
  { kind: 'cancelled' });
  assert.deepEqual(h.associations, {});
  let selected = true;
  h.dialogs.push(() => { selected = false;
    return result('ok', { filePattern: '*.xyz', openAs: 'ide', language: 'java' }); });
  assert.equal((await h.service.associationDialog(file, { check: () => selected })).status, 'cancelled');
  assert.equal(h.writes.length, 0);
});

test('associated system application is used on Project reopen; text option detects a supported shebang', async () => {
  const h = host(), documentFile = uri(path.join('C:', 'demo', 'tool.run'));
  await h.service.apply({ pattern: '*.run', mode: 'text' });
  const doc = { uri: documentFile, languageId: 'plaintext', getText: () => '#!/usr/bin/env python3\nprint(1)' };
  const opened = await h.service.resolveProjectOpen(documentFile, async () => doc, () => true);
  assert.equal(opened.document.languageId, 'python');
  assert.equal(h.associations['*.run'], 'plaintext');
  const binary = uri(path.join('C:', 'demo', 'diagram.run'));
  await h.service.apply({ pattern: '*.run', mode: 'external' }, '*.run');
  const later = await h.service.resolveProjectOpen(binary, () => assert.fail('System app should bypass editor'), () => true);
  assert.equal(later.kind, 'external');
  assert.deepEqual(h.external, [binary.fsPath]);
  assert.equal(h.associations['*.run'], undefined);
});

test('a current-file choice preserves the extension-wide association', async () => {
  const h = host(), file = uri(path.join('C:', 'demo', 'special.foo'));
  await h.service.apply({ pattern: '*.foo', mode: 'ide', language: 'java' });
  h.dialogs.push(result('ok', { filePattern: 'special.foo', openAs: 'ide', language: 'json' }));
  assert.equal((await h.service.associationDialog(file)).status, 'saved');
  assert.equal(h.associations['*.foo'], 'java');
  assert.equal(h.associations['special.foo'], 'json');
  assert.equal(matchingEntry(h.service.entries(), 'special.foo').language, 'json');
  assert.equal(matchingEntry(h.service.entries(), 'other.foo').language, 'java');
});

test('Settings file pattern Add, Edit and Remove preserve unrelated VS Code associations', async () => {
  const h = host(); h.associations = { '*.mine': 'json' };
  h.dialogs.push(result('add'), result('ok', { filePattern: '*.abc', openAs: 'ide', language: 'java' }),
    result('edit', { pattern: '*.abc' }),
    result('ok', { filePattern: '*.def', openAs: 'ide', language: 'json' }),
    result('remove', { pattern: '*.def' }), result('remove'), result('close'));
  await h.service.settingsDialog();
  assert.equal(h.shown[0].title, 'Settings · Editor · File Types');
  assert.equal(h.shown[1].title, 'Add File Type Association');
  assert.equal(h.shown[3].title, 'Edit File Type Association');
  assert.equal(h.associations['*.abc'], undefined);
  assert.equal(h.associations['*.def'], undefined);
  assert.equal(h.associations['*.mine'], 'json');
  assert.deepEqual(h.service.entries(), []);
});

test('Workbench File Types replacement keeps unrelated associations and rejects stale or failed writes', async () => {
  const h = host();
  h.associations = { '*.unrelated': 'json' };
  await h.service.apply({ pattern: '*.old', mode: 'ide', language: 'java' });
  const initial = h.service.entries();
  assert.deepEqual(await h.service.replaceAll({ expected: initial,
    entries: [{ pattern: '*.new', mode: 'text' }, { pattern: '*.external', mode: 'external' }] }),
  { status: 'saved', entries: [{ pattern: '*.new', mode: 'text' }, { pattern: '*.external', mode: 'external' }] });
  assert.deepEqual(h.associations, { '*.unrelated': 'json', '*.new': 'plaintext' });
  await assert.rejects(h.service.replaceAll({ expected: initial, entries: [] }), /changed/);
  await assert.rejects(h.service.replaceAll({ expected: h.service.entries(),
    entries: [{ pattern: '*.new', mode: 'ide', language: 'notinstalled' }] }), /installed/);
  assert.deepEqual(h.associations, { '*.unrelated': 'json', '*.new': 'plaintext' });

  const failed = host({ failStorage: true });
  failed.associations = { '*.unrelated': 'json' };
  await assert.rejects(failed.service.replaceAll({ expected: [],
    entries: [{ pattern: '*.new', mode: 'ide', language: 'java' }] }), /storage rejected/);
  assert.deepEqual(failed.associations, { '*.unrelated': 'json' }, 'configuration rolls back on storage failure');
  assert.deepEqual(failed.service.entries(), []);
});

test('Project file context places the association action without adding an editor-only variant', () => {
  const manifest = require('../package.json');
  const command = 'rocketbrain.project.associateFileType';
  assert.ok(manifest.contributes.commands.some(item => item.command === command));
  assert.ok(manifest.contributes.menus['view/item/context'].some(item => item.command === command &&
    item.when.includes('rocketbrain\\.project\\.file')));
  assert.equal(manifest.contributes.menus['editor/context'].some(item => item.command === command), false);
});
