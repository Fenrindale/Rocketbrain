'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { archiveFile } = require('../src/java/library-source');
const { registerLibrarySources } = require('../src/java/library-source-vscode');

async function storedJar(file, className) {
  const name = Buffer.from(`org/example/${className}.class`);
  const local = Buffer.alloc(30), record = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(name.length, 26);
  record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6);
  record.writeUInt16LE(0x800, 8); record.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(record.length + name.length, 12); end.writeUInt32LE(local.length + name.length, 16);
  await fs.writeFile(file, Buffer.concat([local, name, record, name, end]));
}

async function fixture(t, className = 'Service') {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rb-library-project-open-'));
  t.after(async () => {
    const real = await fs.realpath(root);
    assert.equal(path.dirname(real), parent);
    assert.match(path.basename(real), /^rb-library-project-open-/);
    await fs.rm(real, { recursive: true, force: true });
  });
  const first = path.join(root, 'first.jar'), second = path.join(root, 'second.jar');
  await storedJar(first, className); await storedJar(second, className);
  const makeUri = jar => {
    const value = `jdt://contents/${path.basename(jar)}/org.example/${className}.class?=Project`;
    return { scheme: 'jdt', authority: 'contents', path: new URL(value).pathname, toString: () => value };
  };
  const firstUri = makeUri(first), secondUri = makeUri(second);
  const binaries = new Map([[firstUri.toString(), first], [secondUri.toString(), second]]);
  const opened = [], shown = [], commands = new Map();
  let readContent = async () => '// Source code is decompiled from a .class file by FernFlower\nclass Service {}';
  const vscode = {
    EventEmitter: class { event() {} fire() {} dispose() {} },
    commands: {
      registerCommand(name, callback) { commands.set(name, callback); return { dispose() { commands.delete(name); } }; },
      async executeCommand(name) {
        assert.equal(name, 'vscode.executeWorkspaceSymbolProvider');
        return [firstUri, secondUri].map(uri => ({ name: className, location: { uri } }));
      }
    },
    languages: { async setTextDocumentLanguage() {} },
    workspace: { isTrusted: true, textDocuments: [],
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      onDidOpenTextDocument: () => ({ dispose() {} }),
      async openTextDocument(uri) { opened.push(uri); return { uri, isClosed: false }; } },
    window: { async showTextDocument(document, options) { shown.push({ document, options }); return document; },
      async showErrorMessage() {} }
  };
  const service = registerLibrarySources(vscode, { output: { appendLine() {} },
    java: { async executeWorkspaceCommand(name, request) {
      assert.equal(name, 'java.project.resolveSourceAttachment');
      return { attributes: { jarPath: binaries.get(request.classFileUri) } };
    } }, readContent: uri => readContent(uri) });
  t.after(() => service.dispose());
  return { first, second, firstUri, secondUri, opened, shown, commands, service,
    setContent(callback) { readContent = callback; } };
}

test('Project library class opens the JDT URI for the selected JAR when class names collide', async t => {
  const h = await fixture(t);
  const request = { libraryPath: h.second, classPath: 'org/example/Service.class',
    expectedIdentity: (await archiveFile(h.second)).identity };
  await h.service.openProjectClass(request);
  assert.deepEqual(h.opened.map(uri => uri.toString()), [h.secondUri.toString()]);
  assert.equal(h.shown[0].options.preview, false);
  assert.ok(h.commands.has('rocketbrain.java.openProjectLibraryClass'));
});

test('Project library class accepts a Java class name beginning with underscore', async t => {
  const h = await fixture(t, '_Helper');
  await h.service.openProjectClass({ libraryPath: h.second, classPath: 'org/example/_Helper.class',
    expectedIdentity: (await archiveFile(h.second)).identity });
  assert.deepEqual(h.opened.map(uri => uri.toString()), [h.secondUri.toString()]);
});

test('Project library class without an attached source opens JDT decompiled text', async t => {
  const h = await fixture(t);
  let contents = 0;
  h.setContent(async () => { contents++; return '// Source code is decompiled from a .class file by FernFlower\nclass Service {}'; });
  await h.service.openProjectClass({ libraryPath: h.first, classPath: 'org/example/Service.class',
    expectedIdentity: (await archiveFile(h.first)).identity });
  assert.equal(contents, 1);
  assert.equal(h.shown[0].document.uri.toString(), h.firstUri.toString());
});

test('Project library class rejects changed JAR before lookup and during JDT content retrieval', async t => {
  const h = await fixture(t);
  const request = { libraryPath: h.first, classPath: 'org/example/Service.class',
    expectedIdentity: (await archiveFile(h.first)).identity };
  await fs.appendFile(h.first, Buffer.from('changed'));
  await assert.rejects(h.service.openProjectClass(request), /JAR changed/);
  assert.equal(h.opened.length, 0);
  request.expectedIdentity = (await archiveFile(h.first)).identity;
  h.setContent(async () => { await fs.appendFile(h.first, Buffer.from('again')); return 'class Service {}'; });
  await assert.rejects(h.service.openProjectClass(request), /JAR changed/);
  assert.equal(h.opened.length, 0);
});
