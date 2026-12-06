'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { registerHttpTools } = require('../src/http/vscode');
const { documentDigest } = require('../src/http/named-requests');

async function fixture(t, environments = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-named-http-'));
  t.after(async () => {
    const relative = path.relative(os.tmpdir(), root);
    assert.ok(relative && relative !== '..' && !relative.startsWith('..' + path.sep));
    await fs.rm(root, { recursive: true, force: true });
  });
  const hits = [];
  const server = http.createServer((request, response) => {
    hits.push(request.url);
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ path: request.url }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  const folderUri = { scheme: 'file', fsPath: root, toString: () => pathToFileURL(root).href };
  const fileUri = file => ({ scheme: 'file', fsPath: file, toString: () => pathToFileURL(file).href });
  const commands = new Map(), settings = new Map(), messages = [], outputs = [];
  const vscode = {
    Uri: {
      file: fileUri,
      parse: value => {
        const url = new URL(value);
        return { scheme: url.protocol.slice(0, -1), fsPath: url.protocol === 'file:' ? fileURLToPath(url) : undefined,
          toString: () => value };
      }
    },
    ProgressLocation: { Notification: 15 },
    commands: { registerCommand(id, action) { commands.set(id, action); return { dispose() { commands.delete(id); } }; } },
    workspace: {
      isTrusted: true,
      workspaceFolders: [{ uri: folderUri }],
      files: [],
      findFiles: async () => vscode.workspace.files,
      getWorkspaceFolder(uri) {
        const relative = uri?.fsPath && path.relative(root, uri.fsPath);
        return relative !== undefined && relative !== '..' && !relative.startsWith('..' + path.sep) &&
          !path.isAbsolute(relative) ? { uri: folderUri } : undefined;
      },
      getConfiguration: () => ({ get: (key, fallback) => key === 'environments' ? environments : fallback }),
      async openTextDocument(uri) {
        const current = await fs.readFile(uri.fsPath, 'utf8');
        return { uri, languageId: 'rocketbrain-http', isClosed: false, version: 1,
          getText: () => current,
          offsetAt: position => position.offset };
      }
    },
    window: {
      createOutputChannel(name) {
        const output = { name, lines: [], clear() { this.lines = []; }, appendLine(value) { this.lines.push(value); },
          show() {}, dispose() {} };
        outputs.push(output);
        return output;
      },
      showErrorMessage: async message => { messages.push(message); },
      showQuickPick: async () => undefined,
      withProgress: async (_options, task) => task(undefined, {
        isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} })
      })
    }
  };
  const context = {
    workspaceState: { get: (key, fallback) => settings.get(key) ?? fallback,
      update: async (key, value) => { settings.set(key, value); } },
    secrets: { get: async () => undefined }
  };
  const api = registerHttpTools(context, vscode);
  t.after(() => api.dispose());
  return { root, url: 'http://127.0.0.1:' + server.address().port, hits, fileUri, vscode, context, api, commands,
    settings, messages, outputs };
}

function mutableDocument(f, initialText) {
  let text = initialText, opened;
  const open = f.vscode.workspace.openTextDocument;
  f.vscode.workspace.openTextDocument = async uri => {
    const document = await open(uri);
    document.getText = () => text;
    opened = document;
    return document;
  };
  return {
    edit(value, incrementVersion = true) {
      text = value;
      if (incrementVersion && opened) opened.version++;
    }
  };
}

test('named request discovery and exact Run Anything handoff send only the selected loopback request', async t => {
  const f = await fixture(t);
  const file = path.join(f.root, 'requests.http');
  const source = [
    '@base = ' + f.url,
    '### Alpha',
    'GET {{base}}/alpha',
    '###',
    '# @name = Beta',
    'GET {{base}}/beta',
    ''
  ].join('\n');
  await fs.writeFile(file, source);
  f.vscode.workspace.files = [f.fileUri(file)];
  const listed = await f.commands.get('rocketbrain.http.listNamedRequests')();
  assert.deepEqual(listed.map(item => item.label), ['Alpha', 'Beta']);
  const selected = listed[1];
  const result = await f.commands.get('rocketbrain.http.runNamedRequest')({ ...selected, approved: true });
  assert.equal(result.status, 200);
  assert.deepEqual(f.hits, ['/beta']);
  assert.ok(f.outputs[0].lines.some(line => line.includes('HTTP 200')));

  await fs.writeFile(file, source.replace('/beta', '/changed'));
  await assert.rejects(f.api.namedRequests.run({ ...selected, approved: true }), /changed/);
  assert.deepEqual(f.hits, ['/beta']);
  const outside = path.join(os.tmpdir(), 'rb-named-outside-' + process.pid + '.http');
  await fs.writeFile(outside, '# @name outside\nGET ' + f.url + '/outside');
  try {
    f.vscode.workspace.files.push(f.fileUri(outside));
    const linked = path.join(f.root, 'linked-outside');
    await fs.symlink(path.dirname(outside), linked, process.platform === 'win32' ? 'junction' : 'dir');
    f.vscode.workspace.files.push(f.fileUri(path.join(linked, path.basename(outside))));
    assert.equal((await f.api.namedRequests.list()).length, 2, 'outside and escaping symlink files are not indexed');
    await assert.rejects(f.api.namedRequests.run({ ...selected, uri: f.fileUri(outside).toString(),
      digest: documentDigest(await fs.readFile(outside, 'utf8')), approved: true }), /workspace/);
    await assert.rejects(f.api.namedRequests.run({ ...selected,
      uri: f.fileUri(path.join(linked, path.basename(outside))).toString(), approved: true }), /physical workspace/);
    assert.deepEqual(f.hits, ['/beta']);
  } finally { await fs.unlink(outside); }
  f.vscode.workspace.isTrusted = false;
  await assert.rejects(f.api.namedRequests.list(), /trusted workspace/);
  await assert.rejects(f.api.namedRequests.run({ ...selected, approved: true }), /trusted workspace/);
});

test('Shift route asks for the HTTP environment and cancellation sends nothing', async t => {
  const f = await fixture(t, { staging: { host: undefined } });
  const file = path.join(f.root, 'environment.rest');
  await fs.writeFile(file, '# @name environment\nGET {{host}}/env');
  f.vscode.workspace.files = [f.fileUri(file)];
  const selected = (await f.api.namedRequests.list())[0];
  assert.equal(await f.api.namedRequests.run({ ...selected, approved: true, chooseEnvironment: true }), undefined);
  assert.deepEqual(f.hits, []);
  f.vscode.window.showQuickPick = async () => 'staging';
  const environment = f.vscode.workspace.getConfiguration().get('environments');
  environment.staging.host = f.url;
  const result = await f.api.namedRequests.run({ ...selected, approved: true, chooseEnvironment: true });
  assert.equal(result.status, 200);
  assert.deepEqual(f.hits, ['/env']);
  assert.ok([...f.settings.values()].includes('staging'));
});

test('named request edit while the progress callback is pending sends nothing', async t => {
  const f = await fixture(t);
  const file = path.join(f.root, 'progress.http');
  const source = '# @name one\nGET ' + f.url + '/good\n';
  await fs.writeFile(file, source);
  f.vscode.workspace.files = [f.fileUri(file)];
  const mutable = mutableDocument(f, source);
  const selected = (await f.api.namedRequests.list())[0];
  f.vscode.window.withProgress = async (_options, task) => {
    mutable.edit(source.replace('/good', '/wrong'));
    return task(undefined, { isCancellationRequested: false,
      onCancellationRequested: () => ({ dispose() {} }) });
  };
  await assert.rejects(f.api.namedRequests.run({ ...selected, approved: true }), /changed/);
  assert.deepEqual(f.hits, []);
});

test('named request edit during asynchronous secret resolution sends nothing', async t => {
  const f = await fixture(t);
  const file = path.join(f.root, 'secret.http');
  const source = '# @name one\nGET ' + f.url + '/good\nAuthorization: Bearer {{secret.token}}\n';
  await fs.writeFile(file, source);
  f.vscode.workspace.files = [f.fileUri(file)];
  const mutable = mutableDocument(f, source);
  const selected = (await f.api.namedRequests.list())[0];
  f.context.secrets.get = async () => {
    mutable.edit(source.replace('/good', '/wrong'), false);
    return 'test-token';
  };
  await assert.rejects(f.api.namedRequests.run({ ...selected, approved: true }), /changed/);
  assert.deepEqual(f.hits, []);
});
