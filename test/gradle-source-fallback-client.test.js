'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { createGradleSourceFallbackClient } = require('../src/java/gradle-source-fallback-client');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-source-client-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(base)), fs.realpathSync.native(os.tmpdir()));
    assert.ok(path.basename(base).startsWith('rb-source-client-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'original');
  const source = path.join(root, 'src/main/java');
  const caller = path.join(source, 'Caller.java');
  const target = path.join(source, 'Target.java');
  const outside = path.join(base, 'other', 'Outside.java');
  const shadowRoot = path.join(base, 'shadow');
  const projectRoot = path.join(shadowRoot, 'sources');
  for (const folder of [source, path.dirname(outside), projectRoot]) fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(caller, 'class Caller { Target target; }\n');
  fs.writeFileSync(target, 'class Target {}\n');
  fs.writeFileSync(outside, 'class Outside {}\n');
  const uri = file => ({ scheme: 'file', authority: '', query: '', fragment: '', fsPath: file,
    toString: () => pathToFileURL(file).href });
  const events = { open: [], change: [], close: [] };
  const subscribe = name => callback => {
    events[name].push(callback);
    return { dispose() { events[name] = events[name].filter(item => item !== callback); } };
  };
  let text = fs.readFileSync(caller, 'utf8');
  const document = { uri: uri(caller), languageId: 'java', version: 1, isClosed: false,
    getText: () => text };
  const vscode = { Uri: { file: uri }, workspace: { isTrusted: true,
    textDocuments: [document], onDidOpenTextDocument: subscribe('open'),
    onDidChangeTextDocument: subscribe('change'), onDidCloseTextDocument: subscribe('close') } };
  const requests = [], notifications = [], clients = [];
  let definitions = [];
  class FakeLanguageClient {
    constructor(id, name, server, options) {
      this.options = options;
      this.server = server;
      this.protocol2CodeConverter = { asDefinitionResult: async rows => rows.map(row =>
        ({ kind: 'converted', uri: row.uri || row.targetUri })) };
      clients.push(this);
    }
    async start() {}
    async stop() { this.stopped = true; }
    async sendNotification(method, params) { notifications.push({ method, params }); }
    async sendRequest(method, params) {
      requests.push({ method, params });
      return method === 'workspace/executeCommand' ? [pathToFileURL(projectRoot).href] : definitions;
    }
  }
  const options = { vscode, record: { root, shadowRoot, projectRoot, projectName: 'sources',
    sourceRoots: [source] }, storagePath: path.join(base, 'cache'), javaHome: base,
    serverPath: base, projectJdks: [], launchFactory: () => ({ command: 'java', args: [], options: {} }),
    protocol: () => ({ LanguageClient: FakeLanguageClient, ErrorAction: { Continue: 1 },
      CloseAction: { DoNotRestart: 2 } }) };
  return { base, root, shadowRoot, projectRoot, caller, target, outside, document, vscode,
    events, requests, notifications, clients, options,
    setText(value) { text = value; document.version++; events.change.forEach(callback => callback({ document })); },
    setDefinitions(value) { definitions = value; } };
}

test('source client initializes JDT only with the cache shadow and manually syncs original Java', async t => {
  const f = fixture(t);
  const service = createGradleSourceFallbackClient(f.options);
  assert.equal((await service.start()).status, 'ready');
  const client = f.clients[0];
  assert.equal(fs.realpathSync.native(client.options.workspaceFolder.uri.fsPath),
    fs.realpathSync.native(f.shadowRoot));
  assert.deepEqual(client.options.initializationOptions.workspaceFolders.map(value =>
    fs.realpathSync.native(fileURLToPath(value))), [fs.realpathSync.native(f.shadowRoot)]);
  assert.deepEqual(client.options.documentSelector, []);
  assert.equal(client.options.initializationOptions.settings.java.import.gradle.enabled, false);
  assert.equal(client.options.initializationOptions.settings.java.import.maven.enabled, false);
  assert.equal(f.notifications.find(item => item.method === 'textDocument/didOpen')
    .params.textDocument.uri, pathToFileURL(fs.realpathSync.native(f.caller)).href);
  f.setDefinitions([{ uri: pathToFileURL(f.target).href, range: { start: { line: 0, character: 6 },
    end: { line: 0, character: 12 } } }, { uri: pathToFileURL(f.outside).href,
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 13 } } }]);
  const resolved = await service.definition(f.document, { line: 0, character: 16 });
  assert.deepEqual(resolved, [{ kind: 'converted', uri: pathToFileURL(f.target).href }]);
  assert.equal(f.requests.at(-1).method, 'textDocument/definition');
  if (process.platform === 'win32') {
    const aliasedPath = path.toNamespacedPath(f.caller);
    const aliasDocument = { ...f.document, uri: { ...f.document.uri, fsPath: aliasedPath,
      toString: () => pathToFileURL(aliasedPath).href } };
    assert.notEqual(aliasDocument.uri.fsPath, f.caller);
    assert.deepEqual(await service.definition(aliasDocument, { line: 0, character: 16 }),
      [{ kind: 'converted', uri: pathToFileURL(f.target).href }]);
    assert.equal(f.requests.at(-1).method, 'textDocument/definition');
    assert.equal(f.requests.at(-1).params.textDocument.uri,
      pathToFileURL(fs.realpathSync.native(f.caller)).href,
      'the separate JDT project receives the physical source URI');
    f.events.close.forEach(callback => callback(aliasDocument));
  }
  f.setDefinitions([{ targetUri: pathToFileURL(f.target).href,
    targetRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } },
    targetSelectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } } },
  { targetUri: pathToFileURL(f.outside).href,
    targetRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 13 } },
    targetSelectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 13 } } }]);
  assert.deepEqual(await service.definition(f.document, { line: 0, character: 16 }),
    [{ kind: 'converted', uri: pathToFileURL(f.target).href }]);
  f.setText('class Caller { Target updated; }\n');
  await service.definition(f.document, { line: 0, character: 16 });
  const change = f.notifications.find(item => item.method === 'textDocument/didChange');
  assert.equal(change.params.contentChanges[0].text, f.document.getText());
  f.events.close.forEach(callback => callback(f.document));
  await service.stop();
  assert.ok(f.notifications.some(item => item.method === 'textDocument/didClose'));
  assert.equal(client.stopped, true);
  assert.deepEqual(Object.values(f.events).map(items => items.length), [0, 0, 0]);
  assert.equal(fs.existsSync(path.join(f.root, '.project')), false);
});

test('source client rejects engine storage inside the original project', t => {
  const f = fixture(t);
  assert.throws(() => createGradleSourceFallbackClient({ ...f.options,
    storagePath: path.join(f.root, '.rocketbrain') }), /separate/);
});
