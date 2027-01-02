'use strict';

// Sort By and Group by Inspection of Problems: the model, the filter and the tree of Code OSS as the build patches them (desktop/problem-rows.cjs).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { files } = require('../desktop/problem-rows.cjs');
const { patchSource } = require('../desktop/detected-indent.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, skip = checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS';
async function load(t, exported) {
  const root = path.resolve(checkout), patched = new Map(files.map(file => [path.join(root, file.sourcePath).toLowerCase(), patchSource(file, fs.readFileSync(path.join(root, file.sourcePath), 'utf8'))]));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-problem-rows-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents: exported, resolveDir: path.join(root, path.dirname(files[0].sourcePath)), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent', tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } },
    plugins: [{ name: 'patched', setup(build) { build.onLoad({ filter: /markers[A-Za-z]+\.ts$/ }, args => { const contents = patched.get(args.path.toLowerCase()); return contents === undefined ? undefined : { contents, loader: 'ts' }; }); } }] });
  const file = path.join(folder, 'made.cjs'); fs.writeFileSync(file, text); return require(file);
}

test('the order of the problems, their groups and what the filter leaves of them', { skip }, async t => {
  const { MarkersModel, problemRows, ProblemGroup, URI, FilterOptions } = await load(t, "export { MarkersModel, problemRows, ProblemGroup } from './markersModel'; export { URI } from '../../../../base/common/uri'; export { FilterOptions } from './markersFilterOptions';"); void FilterOptions;
  const one = URI.file('/shop/Lamp.java'), two = URI.file('/shop/Base.java'), marker = (resource, message, severity, startLineNumber, code) => ({ resource, owner: 'java', message, severity, code, startLineNumber, startColumn: 1, endLineNumber: startLineNumber, endColumn: 5 });
  const model = new MarkersModel(), list = [marker(one, 'unused import', 4, 3, 'import'), marker(one, 'b missing', 8, 20), marker(one, 'a missing', 8, 30), marker(one, 'never used', 4, 9, 'unused'), marker(one, 'also never used', 4, 12, 'unused'), marker(one, 'typo', 2, 1)];
  model.setResourceMarkers([[two, [marker(two, 'only a warning', 4, 1, 'unused')]], [one, list]]); const [lamp] = model.resourceMarkers, texts = () => lamp.rows.map(row => row instanceof ProblemGroup ? [row.name, ...row.markers.map(item => item.marker.message)] : row.marker.message);
  assert.equal(lamp.name, 'Lamp.java', 'the file with an error comes first'); assert.deepEqual(texts(), ['b missing', 'a missing', 'unused import', 'never used', 'also never used', 'typo']);
  const order = (severity, name) => { problemRows.turn++; problemRows.compare = (a, b) => (severity ? b.severity - a.severity : 0) || (name ? a.message.localeCompare(b.message) : 0); };
  order(false, false); assert.deepEqual(texts(), ['typo', 'unused import', 'never used', 'also never used', 'b missing', 'a missing']); order(true, true); assert.deepEqual(texts(), ['a missing', 'b missing', 'also never used', 'never used', 'unused import', 'typo']);
  order(false, false); model.setResourceMarkers([[two, [marker(two, 'only a warning', 4, 1, 'unused')]]]); assert.deepEqual(model.resourceMarkers.map(row => row.name), ['Lamp.java', 'Base.java'], 'the files stay by the worst problem');
  problemRows.groupOf = item => ({ import: 'Unused import', unused: 'Unused declaration' })[item.code]; order(true, false); const before = lamp.rows; assert.deepEqual(texts(), ['b missing', 'a missing', 'typo', ['Unused declaration', 'never used', 'also never used'], ['Unused import', 'unused import']]);
  model.setResourceMarkers([[one, list.filter(item => item.startLineNumber !== 9)]]); assert.deepEqual(texts().slice(3), [['Unused declaration', 'also never used'], ['Unused import', 'unused import']]); assert.equal(lamp.rows[3], before[3], 'an open group stays the same row'); assert.equal(new Set(lamp.rows.map(row => row.id)).size, lamp.rows.length);
  delete problemRows.compare; delete problemRows.groupOf; problemRows.turn++; assert.equal(texts().length, 5);
});
