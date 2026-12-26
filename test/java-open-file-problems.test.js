'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { tellOpenFilesAnew } = require('../src/java/open-file-problems');

const document = (name, more) => ({ uri: { scheme: 'file', toString: () => 'file:///c:/' + name }, languageId: 'java', isClosed: false, ...more });
const editor = (documents, seen = []) => ({ window: { visibleTextEditors: seen.map(item => ({ document: item })) }, workspace: { textDocuments: documents } });

test('the engine looks at each open Java file of the disk again, first at those that are seen', async () => {
  const [a, b, c] = ['A', 'B', 'C'].map(name => document(name + '.java')), asked = []; let running = 0;
  const others = [document('D.java', { isClosed: true }), document('e.xml', { languageId: 'xml' }), document('F.java', { uri: { scheme: 'git', toString: () => 'git:/F.java' } })];
  await tellOpenFilesAnew(editor([a, b, ...others, c], [c, c]), { async sendRequest(method, { command, arguments: args }) {
    assert.equal(++running, 1, 'one after the other'); asked.push([method, command, ...args]); await null; running--;
  } });
  assert.deepEqual(asked, ['C', 'A', 'B'].map(name => ['workspace/executeCommand', 'java.project.refreshDiagnostics', `file:///c:/${name}.java`, 'thisFile', false]));
});

test('a file without an error of the compiler has nothing to lose and is not asked for', async () => {
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map(name => document(name + '.java')), told = new Map([[a, []], [b, [{ source: 'Java', severity: 0 }]], [c, [{ source: 'Java', severity: 1 }]], [d, [{ source: 'Rocketbrain', severity: 0 }]]]), asked = [];
  const view = { ...editor([a, b, c, d]), DiagnosticSeverity: { Error: 0 }, languages: { getDiagnostics: uri => [...told].find(([item]) => item.uri === uri)[1] } };
  await tellOpenFilesAnew(view, { async sendRequest(_method, { arguments: args }) { asked.push(args[0]); } }); assert.deepEqual(asked, ['file:///c:/B.java']);
});

test('a build does not fail with it and does not wait for longer than a while', async () => {
  const files = Array.from({ length: 80 }, (_, index) => document(`A${index}.java`)); let count = 0;
  await tellOpenFilesAnew(editor(files), { sendRequest: async () => { count++; } }); assert.equal(count, 50);
  await tellOpenFilesAnew(editor(files), { sendRequest: async () => { throw Error('The engine is gone.'); } });
  let answer; count = 0; await tellOpenFilesAnew(editor(files), { sendRequest: () => { count++; return new Promise(resolve => { answer = resolve; }); } }, 20);
  answer(); await new Promise(resolve => setImmediate(resolve)); assert.equal(count, 1, 'what nobody waits for any more is not asked');
});
