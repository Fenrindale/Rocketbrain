'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { ensureDefaultConsole, openProviderDefaultConsole, providerDefaultConsoleType } =
  require('../src/db/provider-default-console');

const id = '4cd0c83a-629e-4870-852b-98a12f8ca589';

function fixture(root) {
  const documents = new Map(), shown = [], bound = [];
  const uri = file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file });
  const vscode = { Uri: { file: uri },
    workspace: { async openTextDocument(file) {
      let document = documents.get(file.fsPath);
      if (!document) {
        document = { uri: file, languageId: 'sql', getText: () => fs.readFile(file.fsPath, 'utf8') };
        documents.set(file.fsPath, document);
      }
      return document;
    } },
    languages: { async setTextDocumentLanguage(document, languageId) {
      document.languageId = languageId;
      return document;
    } },
    window: { async showTextDocument(document, options) { shown.push({ document, options }); } } };
  const context = { globalStorageUri: uri(root) };
  return { context, vscode, documents, shown, bound };
}

test('provider F4 console is one durable file per saved source and never overwrites its SQL', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-provider-console-'));
  try {
    const host = fixture(root);
    for (const provider of ['jdbc', 'sqlserver', 'oracle', 'clickhouse']) {
      const options = { provider, profileId: id, content: 'SELECT 1;\n',
        assertCurrent() {}, bind: document => host.bound.push(document.uri.toString()) };
      const first = await openProviderDefaultConsole(host.context, host.vscode, options);
      assert.equal(host.shown.at(-1).options.preview, false);
      assert.equal(providerDefaultConsoleType(host.context, host.vscode,
        host.shown.at(-1).document.uri), provider);
      const file = host.shown.at(-1).document.uri.fsPath;
      await fs.writeFile(file, `SELECT '${provider}';\n`);
      const second = await openProviderDefaultConsole(host.context, host.vscode, options);
      assert.equal(second, first);
      assert.equal(await fs.readFile(file, 'utf8'), `SELECT '${provider}';\n`);
      assert.equal(host.shown.at(-1).document, host.shown.at(-2).document);
    }
    assert.equal(new Set(host.bound).size, 4);
    const restarted = fixture(root);
    await openProviderDefaultConsole(restarted.context, restarted.vscode, {
      provider: 'oracle', profileId: id, content: 'SELECT 1;\n', assertCurrent() {} });
    assert.equal(await restarted.shown[0].document.getText(), "SELECT 'oracle';\n");
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('JDBC default file has its execution language and stale sources never bind', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-provider-console-'));
  try {
    const host = fixture(root);
    let current = true;
    const options = { provider: 'jdbc', profileId: id, content: 'SELECT 1;\n',
      language: 'rocketbrain-jdbc',
      assertCurrent() { if (!current) throw Error('source changed'); },
      bind: document => host.bound.push(document.uri.toString()) };
    await openProviderDefaultConsole(host.context, host.vscode, options);
    assert.equal(host.shown[0].document.languageId, 'rocketbrain-jdbc');
    current = false;
    await assert.rejects(openProviderDefaultConsole(host.context, host.vscode, options), /source changed/);
    assert.equal(host.shown.length, 1);
    assert.equal(host.bound.length, 1);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('a source switch while the file opens leaves no editor binding', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-provider-console-'));
  try {
    const host = fixture(root);
    const originalOpen = host.vscode.workspace.openTextDocument.bind(host.vscode.workspace);
    let current = true;
    host.vscode.workspace.openTextDocument = async uri => {
      const document = await originalOpen(uri);
      current = false;
      return document;
    };
    await assert.rejects(openProviderDefaultConsole(host.context, host.vscode, {
      provider: 'sqlserver', profileId: id, content: 'SELECT 1;\n',
      assertCurrent() { if (!current) throw Error('source changed'); },
      bind: document => host.bound.push(document.uri.toString())
    }), /source changed/);
    assert.equal(host.shown.length, 0);
    assert.equal(host.bound.length, 0);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('provider console rejects path escapes and replaced files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-provider-console-'));
  try {
    const host = fixture(root);
    await assert.rejects(ensureDefaultConsole(host.context, host.vscode,
      { provider: 'oracle', profileId: '../../outside', content: '' }), /saved data source/);
    await assert.rejects(ensureDefaultConsole(host.context, host.vscode,
      { provider: 'other', profileId: id, content: '' }), /saved data source/);
    const file = (await ensureDefaultConsole(host.context, host.vscode,
      { provider: 'oracle', profileId: id, content: '' })).fsPath;
    await fs.rm(file);
    await fs.mkdir(file);
    await assert.rejects(ensureDefaultConsole(host.context, host.vscode,
      { provider: 'oracle', profileId: id, content: '' }), /regular SQL file/);
    assert.equal(providerDefaultConsoleType(host.context, host.vscode,
      { scheme: 'file', fsPath: path.join(root, '..', 'console.sql') }), null);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
