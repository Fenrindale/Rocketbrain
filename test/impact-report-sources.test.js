'use strict';

// The reports of Inspect View Impact and of the usages in the catalog (src/db/view-impact-vscode.js, src/db/catalog-usages-vscode.js) belong to the
// connection of their own data source: they go with it, and stay when another source loses its connection.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerCatalogUsages } = require('../src/db/catalog-usages-vscode');
const { registerViewImpact } = require('../src/db/view-impact-vscode');
const { newEditor } = require('./helpers/catalog-window');

/** Two connections, by a letter. `lost` holds those that are over. */
function connections() {
  const lost = new Set(), isCurrent = frame => !lost.has(frame.letter);
  return { lost, isCurrent, check(frame) { if (!isCurrent(frame)) throw Error('changed'); }, frames: { a: { letter: 'a' }, b: { letter: 'b' } }, inspect: async (_, frame) => ({ value: { of: frame.letter, hits: [], opaque: [] } }) };
}

test('a report of the view impact stays when another source loses its connection', async () => {
  const { lost, frames, ...own } = connections(), { vscode } = newEditor(), gone = []; let provider;
  vscode.workspace.registerTextDocumentContentProvider = (_, given) => { provider = given; return { dispose() {} }; }; vscode.workspace.openTextDocument = async uri => ({ uri }); vscode.window.showTextDocument = async document => ({ document });
  const reports = registerViewImpact(vscode, { ...own, currentFrame: () => frames.a }), read = uri => JSON.parse(provider.provideTextDocumentContent(uri));
  provider.onDidChange(uri => { gone.push(uri.toString()); });
  const a = await reports.open({}, frames.a), b = await reports.open({}, frames.b); reports.invalidate(); assert.deepEqual([read(a.uri).of, read(b.uri).of, gone], ['a', 'b', []]);
  lost.add('a'); reports.invalidate(); assert.deepEqual([read(a.uri).status, read(b.uri).of, gone], ['unavailable', 'b', [a.uri.toString()]]);
  reports.dispose();
});

test('the locations of a usage report can be opened until its own source loses its connection', async () => {
  const { lost, frames, ...own } = connections(), opened = [], { vscode } = newEditor(), request = { target: { schema: 'crm', name: 'orders', kind: 'table' }, schemas: ['crm'] };
  own.inspect = async (_, frame) => ({ value: { hits: [{ object: { schema: 'crm', name: `close_${frame.letter}`, kind: 'procedure' }, start: 0, end: 1 }], opaque: [] } });
  const usages = registerCatalogUsages(vscode, { ...own, currentFrame: () => frames.a, captureFileUsages: async () => null, openRoutine: async (hit, frame) => { opened.push([hit.object.name, frame.letter]); } });
  const a = await usages.capture(request, frames.a), b = await usages.capture(request, frames.b);
  lost.add('a'); usages.invalidate(); await usages.open(b.reportId, 'procedure', 0); await assert.rejects(usages.open(a.reportId, 'procedure', 0), /Find usages again/u); assert.deepEqual(opened, [['close_b', 'b']]);
});
