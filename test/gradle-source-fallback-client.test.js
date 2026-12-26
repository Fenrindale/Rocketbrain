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
  const library = path.join(root, 'lib', 'fixture.jar');
  const shadowRoot = path.join(base, 'shadow');
  const projectRoot = path.join(shadowRoot, 'sources');
  for (const folder of [source, path.dirname(outside), path.dirname(library), projectRoot]) fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(caller, 'class Caller { Target target; }\n');
  fs.writeFileSync(target, 'class Target {}\n');
  fs.writeFileSync(outside, 'class Outside {}\n');
  fs.writeFileSync(library, 'fixture jar bytes');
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
  const classContents = new Map();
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
      return method === 'workspace/executeCommand' ? [pathToFileURL(projectRoot).href] :
        method === 'java/classFileContents' ? classContents.get(params.uri) : definitions;
    }
  }
  const options = { vscode, record: { root, shadowRoot, projectRoot, projectName: 'sources',
    sourceRoots: [source], libraryPaths: [library] }, storagePath: path.join(base, 'cache'), javaHome: base,
    serverPath: base, projectJdks: [], launchFactory: () => ({ command: 'java', args: [], options: {} }),
    protocol: () => ({ LanguageClient: FakeLanguageClient, ErrorAction: { Continue: 1 },
      CloseAction: { DoNotRestart: 2 }, RevealOutputChannelOn: { Never: 4 } }) };
  return { base, root, shadowRoot, projectRoot, caller, target, outside, library, document, vscode,
    events, requests, notifications, clients, options,
    setText(value) { text = value; document.version++; events.change.forEach(callback => callback({ document })); },
    setDefinitions(value) { definitions = value; },
    setClassContent(uri, value) { classContents.set(uri, value); } };
}

test('isolated Eclipse definitions admit only returned JDK and reviewed JAR virtual classes', async t => {
  const f = fixture(t);
  const service = createGradleSourceFallbackClient({ ...f.options, allowLibraryDefinitions: true });
  await service.start();
  const jar = 'jdt://contents/lib0.jar/library/FixtureLib.java?=Eclipse';
  const jdk = 'jdt://contents/java.base/java.lang/String.java?=Eclipse';
  const unreviewed = 'jdt://contents/other.jar/foreign/Secret.java?=Eclipse';
  const malformed = 'jdt://contents/lib0.jar/library/%2FSecret.java?=Eclipse';
  f.setDefinitions([jar, jdk, unreviewed, malformed].map(uri => ({ uri,
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } })));
  f.setClassContent(jar, 'package library; class FixtureLib {}');
  f.setClassContent(jdk, 'package java.lang; class String {}');
  const found = await service.definition(f.document, { line: 0, character: 16 });
  assert.deepEqual(found.map(item => item.uri), [jar, jdk]);
  assert.equal(f.clients[0].options.initializationOptions.extendedClientCapabilities.classFileContentsSupport,
    true);
  assert.match(await service.classFileContents(jar), /class FixtureLib/);
  assert.match(await service.classFileContents(jdk), /class String/);
  assert.equal(await service.classFileContents(unreviewed), '');
  assert.equal(await service.classFileContents(malformed), '');
  assert.equal(f.requests.filter(item => item.method === 'java/classFileContents').length, 2);
  f.vscode.workspace.isTrusted = false;
  assert.equal(await service.classFileContents(jar), '');
  f.vscode.workspace.isTrusted = true;
  await service.stop();
  assert.equal(await service.classFileContents(jar), '');
});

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
  assert.equal(client.options.initializationOptions.extendedClientCapabilities, undefined);
  f.setDefinitions([{ uri: 'jdt://contents/java.base/java.lang/String.java?=Eclipse',
    range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } },
  { uri: pathToFileURL(f.target).href, range: { start: { line: 0, character: 6 },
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

test('the source index loads Lombok for a project that uses it, and starts without it when that fails', async t => {
  const setup = fixture(t), launches = [], failures = [], lombok = { bundled: { path: 'lombok.jar', version: '1', sha256: 'f' }, places: [] }; let refuses = 1;
  const { LanguageClient, ...rest } = setup.options.protocol();
  class Refusing extends LanguageClient { async start() { if (refuses-- > 0) throw Error('The agent could not be loaded.'); } }
  const client = createGradleSourceFallbackClient({ ...setup.options, lombok, onLombokFailure: error => failures.push(error.message),
    launchFactory: options => { launches.push(options); return { command: 'java', args: [], options: {} }; }, protocol: () => ({ ...rest, LanguageClient: Refusing }) });
  t.after(() => client.stop());
  assert.equal((await client.start()).status, 'ready');
  assert.deepEqual(launches.map(({ lombok: given, trustedWorkspace }) => [given, trustedWorkspace]), [[lombok, true], [undefined, undefined]]); assert.equal(failures.length, 1);
  refuses = 2; const plain = createGradleSourceFallbackClient({ ...setup.options, onLombokFailure: () => assert.fail('there was no Lombok'), protocol: () => ({ ...rest, LanguageClient: Refusing }) });
  await assert.rejects(plain.start()); assert.equal(refuses, 1, 'without Lombok it is not tried a second time');
  refuses = 2; const broken = createGradleSourceFallbackClient({ ...setup.options, lombok, onLombokFailure: () => assert.fail('it does not work without Lombok either'), protocol: () => ({ ...rest, LanguageClient: Refusing }) });
  await assert.rejects(broken.start()); assert.equal(refuses, 0);
});

test('source client rejects engine storage inside the original project', t => {
  const f = fixture(t);
  assert.throws(() => createGradleSourceFallbackClient({ ...f.options,
    storagePath: path.join(f.root, '.rocketbrain') }), /separate/);
});

test('source client restores each alias text before a definition request for the shared file', async t => {
  const f = fixture(t);
  const service = createGradleSourceFallbackClient(f.options);
  await service.start();
  const physicalUri = pathToFileURL(fs.realpathSync.native(f.caller)).href;
  const aliasUri = physicalUri.replace('/Caller.java', '/./Caller.java');
  assert.notEqual(aliasUri, f.document.uri.toString());
  const aliasText = 'class Caller { Target fromAlias; }\n';
  const aliasDocument = { ...f.document,
    uri: { ...f.document.uri, toString: () => aliasUri },
    getText: () => aliasText };
  f.vscode.workspace.textDocuments.push(aliasDocument);
  f.setDefinitions([{ uri: pathToFileURL(f.target).href,
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } } }]);
  const changes = () => f.notifications.filter(item => item.method === 'textDocument/didChange')
    .map(item => ({ uri: item.params.textDocument.uri,
      text: item.params.contentChanges[0].text }));

  assert.equal((await service.definition(aliasDocument, { line: 0, character: 16 })).length, 1);
  assert.deepEqual(changes().at(-1), { uri: physicalUri, text: aliasText });
  assert.equal((await service.definition(f.document, { line: 0, character: 16 })).length, 1);
  assert.deepEqual(changes().at(-1), { uri: physicalUri, text: f.document.getText() },
    'an unchanged editor version still replaces text left by another alias');
  assert.equal((await service.definition(f.document, { line: 0, character: 16 })).length, 1);
  assert.equal(changes().length, 2, 'repeated requests in one alias do not resend identical text');

  await service.definition(aliasDocument, { line: 0, character: 16 });
  aliasDocument.isClosed = true;
  f.vscode.workspace.textDocuments.pop();
  f.events.close.forEach(callback => callback(aliasDocument));
  assert.equal((await service.definition(f.document, { line: 0, character: 16 })).length, 1);
  assert.deepEqual(changes().at(-1), { uri: physicalUri, text: f.document.getText() });
  await service.stop();
});

test('source client keeps another alias update behind an in-flight definition', async t => {
  const f = fixture(t);
  const service = createGradleSourceFallbackClient(f.options);
  await service.start();
  f.setDefinitions([{ uri: pathToFileURL(f.target).href,
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } } }]);
  const client = f.clients[0];
  const originalRequest = client.sendRequest.bind(client);
  let enterFirst, releaseFirst, firstRequest = true;
  const firstEntered = new Promise(resolve => { enterFirst = resolve; });
  client.sendRequest = async (method, params) => {
    if (method === 'textDocument/definition' && firstRequest) {
      firstRequest = false;
      await new Promise(resolve => { releaseFirst = resolve; enterFirst(); });
    }
    return originalRequest(method, params);
  };
  const aliasDocument = { ...f.document,
    uri: { ...f.document.uri,
      toString: () => f.document.uri.toString().replace('/Caller.java', '/./Caller.java') },
    getText: () => 'class Caller { Target otherAlias; }\n' };
  const position = { line: 0, character: 16 };
  const first = service.definition(f.document, position);
  await firstEntered;
  const second = service.definition(aliasDocument, position);
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.notifications.filter(row => row.method === 'textDocument/didChange').length, 0,
      'the shared JDT document must not change before the first request returns');
  } finally { releaseFirst(); }
  const results = await Promise.all([first, second]);
  assert.deepEqual(results.map(rows => rows.length), [1, 1]);
  assert.equal(f.notifications.filter(row => row.method === 'textDocument/didChange').length, 1);
  await service.stop();
});

test('a timed-out definition releases the source document queue for another request', async t => {
  const f = fixture(t);
  const service = createGradleSourceFallbackClient({ ...f.options, definitionTimeoutMs: 10 });
  await service.start();
  f.setDefinitions([{ uri: pathToFileURL(f.target).href,
    range: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } } }]);
  const client = f.clients[0];
  const originalRequest = client.sendRequest.bind(client);
  let firstRequest = true;
  client.sendRequest = (method, params, token) => {
    if (method === 'textDocument/definition' && firstRequest) {
      firstRequest = false;
      return new Promise(() => {});
    }
    return originalRequest(method, params, token);
  };
  await assert.rejects(service.definition(f.document, { line: 0, character: 16 }), /timed out/);
  assert.equal((await service.definition(f.document, { line: 0, character: 16 })).length, 1);
  await service.stop();
});
