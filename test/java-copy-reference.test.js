'use strict';

const assert = require('node:assert/strict');
const { mkdtemp, realpath, rmdir, unlink, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { createCopyReference } = require('../src/java/copy-reference');

function uri(file) {
  const url = pathToFileURL(file);
  return { scheme:'file', fsPath:file, path:url.pathname, toString:() => url.href };
}

function source(file, text) {
  const lines = text.split('\n');
  return {
    languageId:'java', uri:uri(file), version:1, isClosed:false,
    getText:() => text,
    offsetAt:point => lines.slice(0,point.line).join('\n').length + Number(point.line > 0) + point.character,
    positionAt:offset => {
      const before = text.slice(0,offset).split('\n');
      return { line:before.length - 1, character:before.at(-1).length };
    },
    validatePosition:point => ({
      line:Math.min(point.line,lines.length - 1),
      character:Math.min(point.character,lines[Math.min(point.line,lines.length - 1)].length)
    })
  };
}

const selection = point => ({ start:point, end:point, anchor:point, active:point });

async function fixture(t) {
  const root = await mkdtemp(path.join(await realpath(os.tmpdir()),'rb-copy-reference-'));
  const origin = source(path.join(root,'Source.java'),'class Source {\n    void run() { Target.call(); }\n    // Target\n}');
  const target = source(path.join(root,'Target.java'),'class Target {\n    static void call() {}\n}');
  t.after(async () => {
    await Promise.all([unlink(origin.uri.fsPath),unlink(target.uri.fsPath)]);
    await rmdir(root);
  });
  await Promise.all([origin,target].map(document => writeFile(document.uri.fsPath,document.getText(),{flag:'wx'})));
  const folder = { uri:uri(root),name:'Fixture' };
  const writes = [];
  const editor = { document:origin, selection:selection({line:1,character:25}) };
  Object.defineProperty(editor,'selections',{ get:() => [editor.selection] });
  const vscode = {
    window:{ activeTextEditor:editor },
    workspace:{
      isTrusted:true, textDocuments:[origin,target],
      getWorkspaceFolder:item => (item.fsPath === origin.uri.fsPath || item.fsPath === target.uri.fsPath) ? folder : undefined,
      openTextDocument:async item => item.fsPath === origin.uri.fsPath ? origin : target
    },
    Uri:{ parse:value => uri(fileURLToPath(value)) },
    Position:class { constructor(line,character) { this.line=line; this.character=character; } },
    CancellationTokenSource:class { token={}; cancel() {} dispose() {} },
    env:{ clipboard:{ writeText:async value => writes.push(value) } }
  };
  const java = { getState:() => ({ state:'running',runtimeIdentity:'test' }) };
  const hit = { uri:target.uri.toString(),range:{ start:{line:1,character:16},end:{line:1,character:20} } };
  return { vscode,java,editor,origin,target,hit,writes };
}

test('Java Copy Reference prefers the exact JDT declaration and falls back on comments or ambiguity', async t => {
  const { vscode,java,editor,origin,target,hit,writes } = await fixture(t);
  let observed;
  java.navigationLocations = async (kind,params) => {
    observed = { kind,params };
    return [hit];
  };
  const run = createCopyReference(vscode,java);
  assert.equal(await run(),target.uri.fsPath + ':2');
  assert.equal(observed.kind,'declaration');
  assert.equal(observed.params.position.line,1);
  assert.equal(origin.getText().split('\n')[1].slice(observed.params.position.character, observed.params.position.character+4),'call');
  observed = undefined;
  editor.selection = selection({line:2,character:9});
  assert.equal(await run(),origin.uri.fsPath + ':3');
  assert.equal(observed,undefined);
  editor.selection = selection({line:1,character:25});
  java.navigationLocations = async () => [hit,{ ...hit,range:{start:{line:0,character:6},end:{line:0,character:12}} }];
  assert.equal(await run(),origin.uri.fsPath + ':2');
  assert.deepEqual(writes,[target.uri.fsPath + ':2',origin.uri.fsPath + ':3',origin.uri.fsPath + ':2']);
});

test('Copy Reference does not overwrite the clipboard when the Java editor changes during resolution', async t => {
  const { vscode,java,editor,hit,writes } = await fixture(t);
  java.navigationLocations = async () => {
    editor.selection = selection({line:2,character:9});
    return [hit];
  };
  assert.equal(await createCopyReference(vscode,java)(),undefined);
  assert.deepEqual(writes,[]);
});
