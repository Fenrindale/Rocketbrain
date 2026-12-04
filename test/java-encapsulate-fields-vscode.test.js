'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { createFieldEncapsulation, offsetAt } = require('../src/java/encapsulate-fields-vscode');

const carUri = pathToFileURL(path.join(os.tmpdir(), 'rocketbrain-encapsulate-virtual', 'Car.java')).href;
const garageUri = pathToFileURL(path.join(os.tmpdir(), 'rocketbrain-encapsulate-virtual', 'Garage.java')).href;
const car = 'package fixture;\npublic class Car {\n    public String color;\n    public String own() { return color; }\n}\n';
const garage = 'package fixture;\npublic class Garage {\n    private Car car;\n    public void repaint(String value) {\n        car.color = value;\n    }\n    public String see() { return car.color; }\n}\n';

function position(text, start) {
  const prefix = text.slice(0, start), lines = prefix.split('\n');
  return { line: lines.length - 1, character: lines.at(-1).length };
}
function location(uri, text, after) {
  const start = text.indexOf('color', after);
  return { uri, range: { start: position(text, start), end: position(text, start + 5) } };
}
function fixture() {
  const sources = [{ uri: carUri, text: car, sha: 'car' }, { uri: garageUri, text: garage, sha: 'garage' }];
  const uri = { scheme: 'file', toString: () => carUri };
  const document = { uri, languageId: 'java', isClosed: false, isDirty: false, version: 1,
    getText: () => car, offsetAt: point => offsetAt(car, point) };
  const calls = [], project = { id: 'reviewed' };
  const java = {
    getState: () => ({ runtimeIdentity: 'jdt-1' }),
    navigationLocations: async (kind, params) => {
      calls.push({ kind, params });
      return [location(carUri, car, car.indexOf('return ')),
        location(garageUri, garage, garage.indexOf('car.color')),
        location(garageUri, garage, garage.indexOf('return car.color'))];
    },
    refactoring: { previewWorkspaceEdit: async (edit, options) => ({ edit, options, id: 'review' }) }
  };
  const api = createFieldEncapsulation({}, { java, assertReady() {},
    projects: async () => ({ javaHome: 'jdk', runtimeIdentity: 'jdt-1', projects: [project] }),
    findProject: () => project, classSources: async () => sources, classpaths: async () => [],
    compile: async () => ({ errors: [], methods: [], classpathFingerprint: 'same', classpathEntries: [],
      validateClasspath() {} }), assertUnchangedSourceSnapshots() {},
    operation: (_title, run) => run() });
  return { api, document, calls, sources };
}

test('the editor workflow asks JDT for bound references and previews all changed files', async () => {
  const f = fixture();
  const report = await f.api.inspect({ document: f.document, position: position(car, car.indexOf('class Car')) });
  assert.deepEqual(report.fields.map(field => field.name), ['color']);
  const plan = await f.api.prepare(report, { selected: [{ name: 'color', getter: true, setter: true }] });
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].kind, 'references');
  assert.equal(f.calls[0].params.context.includeDeclaration, false);
  assert.deepEqual(plan.edit.documentChanges.map(change => change.textDocument.uri), [carUri, garageUri]);
  assert.equal(plan.encapsulation.boundReferences, 3);
  await plan.options.validate();
  plan.options.preApply();
});

test('an editor change after inspection stops field generation before any preview', async () => {
  const f = fixture();
  const report = await f.api.inspect({ document: f.document, position: position(car, car.indexOf('class Car')) });
  f.document.version++;
  await assert.rejects(f.api.prepare(report, { selected: [{ name: 'color', getter: true, setter: true }] }),
    /source or engine changed/);
  assert.equal(f.calls.length, 0);
});
