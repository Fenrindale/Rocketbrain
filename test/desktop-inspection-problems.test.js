'use strict';

// What the inspection profile does to the problems on their way into the marker service (desktop/workbench/rocketbrainInspectionProblems.ts).

const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: turn } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { problemTable } = require('../src/inspections/checks');

const commands = new Map(), module_ = { exports: {} };
const code = buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainInspectionProblems.ts')], bundle: true, write: false, format: 'cjs', platform: 'node',
  external: ['../../base/*', '../../editor/*', '../../platform/*', '../contrib/*'] }).outputFiles[0].text;
new Function('module', 'exports', 'require', code)(module_, module_.exports, name => /commands\.js$/.test(name) ? { CommandsRegistry: { registerCommand: (id, run) => commands.set(id, run) }, ICommandService: 'commands' }
  : /uri\.js$/.test(name) ? { URI: { parse: text => ({ toString: () => text.replace('%3A', ':') }) } } : /model\.js$/.test(name) ? { IModelService: 'models' } : { IMarkerService: 'markers' });
const { createInspectionProblems, inImport, problemFamily, syntaxError } = module_.exports;

const uri = name => ({ toString: () => `file:///${name}` });
const state = (on, shown = 'warning', look = '') => ({ on, shown, look });
const java = (code, extra = {}) => ({ source: 'Java', code, severity: 4, message: code, startLineNumber: 1, ...extra });
// Code OSS hands out a stand-in for a service that it makes later. The stand-in keeps every function it was asked for once, so a function
// that is set afterwards only reaches the service behind it. The extension host has reported problems before the first profile arrives.
function delayed(real) {
  const seen = new Proxy(Object.create(null), {
    get(target, key) { if (key in target) return target[key]; const value = real[key]; return typeof value === 'function' ? target[key] = value.bind(real) : value; },
    set(_target, key, value) { real[key] = value; return true; },
  });
  void seen.changeOne; void seen.changeAll; void seen.remove;
  return seen;
}
// The service as the rest of the workbench sees it.
function service(before = []) {
  const shown = new Map(), calls = [];
  const key = (owner, resource) => `${owner} ${resource}`;
  const api = { read: () => before,
    changeOne(owner, resource, data, options) { calls.push(options); if (data.length) shown.set(key(owner, resource), data); else shown.delete(key(owner, resource)); },
    changeAll(owner, data) { for (const name of [...shown.keys()]) if (name.startsWith(`${owner} `)) shown.delete(name); for (const { resource, marker } of data) shown.set(key(owner, resource), [...shown.get(key(owner, resource)) ?? [], marker]); } };
  return { api: delayed(api), calls, list: (owner, name) => (shown.get(key(owner, uri(name))) ?? []).map(({ code, severity, tags }) => [code, severity, ...tags ? [tags] : []]) };
}

test('a problem of an inspection is dropped or gets its severity and look; every other one passes through', () => {
  const markers = service(), problems = createInspectionProblems(markers.api, { line: () => undefined, scopes: async () => ({}) });
  const own = [java('1'), java('2', { tags: [1] }), java('3'), java('4'), { source: 'ESLint', code: '1', severity: 8 }, { code: '1', severity: 2 }];
  markers.api.changeOne('jdt', uri('A.java'), own, { isTruncated: true });
  assert.equal(markers.list('jdt', 'A.java').length, 6, 'before a profile is known');
  assert.deepEqual(markers.calls, [{ isTruncated: true }]);
  const table = { scoped: false, problems: { 'java:1': 'One', 'java:2': 'Two', 'java:3': 'Three' }, rows: { One: { name: 'One', ...state(false) }, Two: { name: 'Two', ...state(true, 'error', 'DEPRECATED_ATTRIBUTES') }, Three: { name: 'Three', ...state(true, 'none') } } };
  problems.use(table);
  assert.deepEqual(markers.list('jdt', 'A.java'), [['2', 8, [2]], ['4', 4], ['1', 8], ['1', 2]]);
  assert.deepEqual(markers.calls.at(-1), { isTruncated: true });
  problems.use({ ...table, rows: { ...table.rows, One: { name: 'One', ...state(true, 'info', 'NOT_USED_ELEMENT_ATTRIBUTES') }, Two: { name: 'Two', ...state(true, 'warning') } } });
  assert.deepEqual(markers.list('jdt', 'A.java').slice(0, 2), [['1', 2, [1]], ['2', 4, [1]]], 'the first look stays where the profile names none');
  assert.equal(problems.inspection(java('1'), uri('A.java')), 'One');
  assert.equal(problems.inspection(java('4'), uri('A.java')), undefined);
  // Fixed in the file: nothing comes back when the profile changes.
  markers.api.changeOne('jdt', uri('A.java'), []);
  problems.use(table);
  assert.deepEqual(markers.list('jdt', 'A.java'), []);
});

test('a whole owner is replaced and cleared at once', () => {
  const markers = service(), problems = createInspectionProblems(markers.api, { line: () => undefined, scopes: async () => ({}) });
  const table = on => ({ scoped: false, problems: { 'java:1': 'One' }, rows: { One: { name: 'One', ...state(on) } } });
  problems.use(table(false));
  markers.api.changeAll('jdt', [{ resource: uri('A'), marker: java('1') }, { resource: uri('A'), marker: java('5') }, { resource: uri('B'), marker: java('1') }]);
  assert.deepEqual([markers.list('jdt', 'A'), markers.list('jdt', 'B')], [[['5', 4]], []]);
  problems.use(table(true));
  assert.deepEqual([markers.list('jdt', 'A').length, markers.list('jdt', 'B').length], [2, 1]);
  markers.api.changeAll('jdt', []);
  problems.use(table(false)); problems.use(table(true));
  assert.deepEqual([markers.list('jdt', 'A'), markers.list('jdt', 'B')], [[], []]);
});

test('what was there before the profile arrived is judged too', () => {
  const markers = service([{ ...java('1'), owner: 'jdt', resource: uri('A') }, { source: 'other', code: '1', severity: 8, owner: 'x', resource: uri('A') }]);
  const problems = createInspectionProblems(markers.api, { line: () => undefined, scopes: async () => ({}) });
  problems.use({ scoped: false, problems: { 'java:1': 'One' }, rows: { One: { name: 'One', ...state(true, 'error') } } });
  assert.deepEqual(markers.list('jdt', 'A'), [['1', 8]]);
  assert.deepEqual(markers.list('x', 'A'), [], 'not written again');
});

test('a file in a scope follows the first one of the profile, others the rest', async () => {
  const markers = service(), asked = [];
  const problems = createInspectionProblems(markers.api, { line: () => undefined, scopes: async list => { asked.push(list); return { 'file:///T': ['Production', 'Tests'], 'file:///P': ['Production'] }; } });
  const rows = { One: { name: 'One', ...state(false), scopes: [{ name: 'Tests', ...state(true, 'error') }, { name: 'Production', ...state(true, 'info') }] } };
  problems.use({ scoped: true, problems: { 'java:1': 'One' }, rows });
  for (const name of ['T', 'P', 'O']) markers.api.changeOne('jdt', uri(name), [java('1')]);
  await turn(); await turn();
  assert.deepEqual(asked, [['file:///T', 'file:///P', 'file:///O']], 'all at once');
  assert.deepEqual(['T', 'P', 'O'].map(name => markers.list('jdt', name)), [[['1', 8]], [['1', 2]], []]);
  markers.api.changeOne('jdt', uri('T'), [java('1'), java('1')]);
  assert.equal(asked.length, 1, 'known already');
  assert.equal(markers.list('jdt', 'T').length, 2);
});

test('an unused name in an import belongs to the inspection of the imports', () => {
  const lines = ["import { a, b } from './x';", 'import {', '  c,', "} from './y';", 'const d = 1;', 'function e() {', '  const f = import(d);', '}'];
  const line = number => lines[number - 1];
  assert.deepEqual(lines.map((_, index) => inImport(line, index + 1)), [true, true, true, true, false, false, false, false]);
  const markers = service(), problems = createInspectionProblems(markers.api, { line: (_, number) => line(number), scopes: async () => ({}) });
  const table = problemTable(), [unused, imported] = [table['script:6133'], table['import:6133']];
  assert.ok(unused && imported && unused !== imported);
  problems.use({ scoped: false, problems: table, rows: { [unused]: { name: 'u', ...state(true, 'info') }, [imported]: { name: 'i', ...state(false) } } });
  const at = startLineNumber => ({ source: 'ts', code: '6133', severity: 1, startLineNumber });
  markers.api.changeOne('ts', uri('a.ts'), [at(1), at(3), at(5)]);
  assert.deepEqual(markers.list('ts', 'a.ts'), [['6133', 2]]);
});

// The commands keep the first filter that they make.
const shared = (markers => ({ markers, services: { markers: markers.api, models: { getModel: () => null }, commands: { executeCommand: async () => ({}) } } }))(service());
test('the sources of the tools are known, and the command keeps one filter', () => {
  assert.deepEqual(['Java', 'ts', 'scss', 'jsonc', 'Rocketbrain SQL · cached metadata', 'Rocketbrain', 'ESLint', undefined].map(source => problemFamily({ source })),
    ['java', 'script', 'css', 'json', 'sql', 'own', undefined, undefined]);
  assert.deepEqual([{ code: 'link.no-such-file' }, { code: { value: 'link.no-such-file' } }, { code: '1' }, {}].map(problemFamily), ['markdown', 'markdown', undefined, undefined], 'the Markdown tools do not say their name');
  const { markers, services } = shared;
  const use = table => commands.get('rocketbrain.desktop.inspections.use')({ get: id => services[id] }, table);
  use(undefined); use({});
  assert.equal(markers.calls.length, 0);
  const rows = on => ({ scoped: false, problems: { 'java:1': 'One' }, rows: { One: { name: 'One', ...state(on) } } });
  use(rows(true)); markers.api.changeOne('jdt', uri('A'), [java('1')]);
  const calls = markers.calls.length; use(rows(false));
  assert.equal(markers.calls.length, calls + 1, 'written once');
  assert.deepEqual(markers.list('jdt', 'A'), []);
});

test('an open Java file leaves its inspections to the live ones, and a problem tells its inspection', () => {
  const { markers, services } = shared, run = (id, ...args) => commands.get(id)({ get: id => services[id] }, ...args);
  run('rocketbrain.desktop.inspections.use', { scoped: false, problems: { 'java:1': 'One', 'own:Two': 'Two', 'sql:Three:unused': 'Three:unused' }, rows: { One: { name: 'One shown', ...state(true) }, Two: { name: 'Two shown', ...state(true) }, 'Three:unused': { name: 'Three shown', ...state(true) } } });
  const own = [java('1'), java('7', { severity: 8 })], found = { source: 'Rocketbrain', code: 'Two', severity: 4, startLineNumber: 1 }, list = name => [...markers.list('jdt', name), ...markers.list('live', name)].map(([code]) => code);
  for (const name of ['d:/L.java', 'd:/M.java']) { markers.api.changeOne('jdt', uri(name), own); markers.api.changeOne('live', uri(name), [found]); } assert.deepEqual(list('d:/L.java'), ['1', '7', 'Two']);
  // The address may be written otherwise; errors without an inspection stay, and so does what comes later.
  run('rocketbrain.desktop.inspections.live', 'file:///d%3A/L.java', true); assert.deepEqual([list('d:/L.java'), list('d:/M.java')], [['7', 'Two'], ['1', '7', 'Two']]); markers.api.changeOne('jdt', uri('d:/L.java'), [java('1'), java('8', { severity: 8 })]); assert.deepEqual(list('d:/L.java'), ['8', 'Two']);
  assert.deepEqual([...run('rocketbrain.desktop.inspections.of', 'file:///d%3A/L.java', [java('1'), undefined, java('7'), found])], [{ id: 'One', name: 'One shown' }, undefined, undefined, { id: 'Two', name: 'Two shown' }]);
  // What keeps its own look is the same inspection to the profile, the settings and Run Inspection.
  assert.deepEqual([...run('rocketbrain.desktop.inspections.of', 'file:///d%3A/a.sql', [{ source: 'Rocketbrain SQL', code: 'Three:unused', severity: 4, startLineNumber: 1 }])], [{ id: 'Three', name: 'Three shown' }]);
  run('rocketbrain.desktop.inspections.live', 'file:///d%3A/L.java', false); assert.deepEqual(list('d:/L.java'), ['1', '8', 'Two']);
});

test('a file at the level None shows nothing and at Syntax only what cannot be read; All Problems brings everything back', () => {
  const before = [{ source: 'Lint', code: 'x', severity: 4, owner: 'lint', resource: uri('A.java'), startLineNumber: 3 }];
  const markers = service(before), problems = createInspectionProblems(markers.api, { line: () => undefined, scopes: async () => ({}) });
  markers.api.changeOne('lint', uri('A.java'), before);
  const own = [java(String(0x40000000 + 240), { severity: 8 }), java('50', { severity: 8 }), java('1'), java('2', { severity: 8 })];
  markers.api.changeOne('jdt', uri('A.java'), own); markers.api.changeOne('jdt', uri('B.java'), [java('1')]);
  problems.use({ scoped: false, problems: { 'java:2': 'Two' }, rows: { Two: { name: 'Two', ...state(true, 'error') } } });
  assert.equal(problems.level(uri('A.java')), 'all');
  problems.setLevel(uri('A.java'), 'none');
  assert.deepEqual([markers.list('jdt', 'A.java'), markers.list('lint', 'A.java'), markers.list('jdt', 'B.java').length], [[], [], 1]);
  // What arrives meanwhile is kept for later.
  markers.api.changeOne('lint', uri('A.java'), [{ source: 'Lint', code: 'y', severity: 4 }, { source: 'Lint', code: 'z', severity: 8 }]); assert.deepEqual(markers.list('lint', 'A.java'), []);
  problems.setLevel(uri('A.java'), 'syntax'); assert.equal(problems.level(uri('A.java')), 'syntax');
  assert.deepEqual([markers.list('jdt', 'A.java').map(([code]) => Number(code)), markers.list('lint', 'A.java')], [[0x40000000 + 240], [['z', 8]]]);
  problems.setLevel(uri('A.java'), 'all');
  assert.deepEqual([markers.list('jdt', 'A.java').length, markers.list('lint', 'A.java')], [4, [['y', 4], ['z', 8]]]);
  // The level of an earlier session is there before the problems are.
  problems.keepLevel('file:///C.java', 'none'); markers.api.changeOne('lint', uri('C.java'), [{ source: 'Lint', code: 'y', severity: 4 }]); assert.deepEqual(markers.list('lint', 'C.java'), []);
  assert.deepEqual([syntaxError({ source: 'ts', code: '1005', severity: 8 }, false), syntaxError({ source: 'ts', code: '2304', severity: 8 }, false)], [true, false]);
});
