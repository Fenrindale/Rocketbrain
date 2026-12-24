'use strict';

// Rows of the recorded main menu that depend on what is going on (desktop/workbench/rocketbrainTitlebarMenu.ts): the coverage rows at
// the end of Run and the names of one's own migration maps.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { build } = require('esbuild');

let menu;
const load = async () => menu ??= await (async () => {
  const text = (await build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'code-oss', setup(setup) { setup.onResolve({ filter: /^\.\.\// }, ({ path: name }) => ({ path: name, external: true })); } }] })).outputFiles[0].text, made = { exports: {} };
  new Function('module', 'exports', 'require', text)(made, made.exports, name => name.startsWith('.') ? {} : require(name));
  return { ...made.exports, spec: made.exports.createMainMenuSpec(host) };
})();

const condition = evaluate => ({ evaluate, negate: () => condition(context => !evaluate(context)), serialize: () => 'a condition', keys: () => [] });
const forwarded = [], menuNames = ['file', 'edit', 'view', 'navigate', 'code', 'refactor', 'build', 'run', 'tools', 'vcs', 'window', 'help', 'homeFile', 'homeView', 'homeRecent', 'git', 'main', 'recent', 'editorContext', 'tabContext', 'treeContext', 'gutterContext', 'tabBarContext'];
const host = { key: menu => menu, menuFor: id => id, menus: () => Object.fromEntries(menuNames.map(name => [name, name])), nativeItems: () => [], registeredCommand: id => ({ id }), forward: (...args) => forwarded.push(args), modeKey: 'mode',
  expr: { false: () => condition(() => false), equals: (key, value) => condition(context => context.getValue(key) === value), notEquals: (key, value) => condition(context => context.getValue(key) !== value), and: (a, b) => condition(context => a.evaluate(context) && b.evaluate(context)), deserialize: () => condition(() => true) } };
const titles = (spec, menu, mode = 'java') => [...spec.items(menu, mode)].sort((a, b) => String(a.group).localeCompare(String(b.group)) || (a.order ?? 0) - (b.order ?? 0)).map(item => item.command?.title ?? item.title);

test('Run ends with the report and Hide Coverage while coverage is shown', async () => {
  const { spec, nameCoverageRows } = await load(), manage = 'Manage Coverage Reports…', plain = titles(spec, 'run'), at = plain.indexOf(manage); assert.ok(at > 0);
  const after = count => { nameCoverageRows(() => count); return titles(spec, 'run'); };
  assert.deepEqual(after(1).slice(at, at + 3), [manage, 'Generate Coverage Report…', 'Hide Coverage']); assert.equal(after(1).length, plain.length + 2);
  // Several suites together have no report.
  assert.deepEqual(after(2).slice(at, at + 2), [manage, 'Hide Coverage']); assert.equal(after(2).length, plain.length + 1); assert.deepEqual(after(0), plain);
  nameCoverageRows(() => 1); assert.ok(!titles(spec, 'run', 'database').includes('Hide Coverage')); nameCoverageRows(() => 0);
});

test('Run > Test History lists the earlier runs, the newest first', async () => {
  const { spec, nameTestHistoryRows } = await load(), sub = spec.items('run', 'java').find(item => item.title === 'Test History')?.submenu; assert.ok(sub);
  const [none] = spec.items(sub, 'java'); assert.deepEqual(titles(spec, sub), ['Nothing here']); assert.match(none.command.id, /unavailable/iu);
  nameTestHistoryRows(() => [{ id: 'r2', title: 'shop in store (2026-12-15 11:19)' }, { id: 'a b.xml', title: 'CrateTest (2026-12-14 9:05)' }]); assert.deepEqual(titles(spec, sub), ['shop in store (2026-12-15 11:19)', 'CrateTest (2026-12-14 9:05)']);
  assert.deepEqual(forwarded.slice(-2).map(call => call.slice(1)), [['rocketbrain.java.testRunner.show', 'r2'], ['rocketbrain.java.testRunner.show', 'a b.xml']]); const count = forwarded.length; spec.items(sub, 'java'); assert.equal(forwarded.length, count);
  nameTestHistoryRows(() => []); assert.deepEqual(titles(spec, sub), ['Nothing here']);
});

test('one\'s own migration maps stand under those that come with the app', async () => {
  const { spec, nameMigrationRows } = await load(), refactor = spec.items('refactor', 'java'), sub = refactor.find(item => /^Migrate Packages and Classes/u.test(item.title))?.submenu; assert.ok(sub);
  const plain = titles(spec, sub); nameMigrationRows(() => ['Shop to Store']); assert.ok(titles(spec, sub).includes('Shop to Store')); assert.equal(titles(spec, sub).length, plain.length + 1);
  assert.deepEqual(forwarded.at(-1).slice(1), ['rocketbrain.java.migratePackages', 'Shop to Store']); nameMigrationRows(() => []);
});

test('a row of the main menu asks for the editor in front, not for the keys of the focused editor', async () => {
  const { createMainMenuSpec } = await load(), text = value => ({ ...condition(() => true), serialize: () => value }), made = createMainMenuSpec({ ...host, expr: { ...host.expr, deserialize: text } });
  const when = made.items('run', 'database').find(item => item.command?.title === 'Execute to File').when.serialize();
  assert.match(when, /rocketbrain\.activeEditor\.langId != sql \|\| rocketbrain\.sql\.statementAtCaret/u); assert.doesNotMatch(when, /editorLangId/u);
  // The menu of the editor has the keys of its editor.
  assert.match(made.items('editorContext', 'database').find(item => item.command?.title === 'Execute to File').when.serialize(), /statementAtCaret/u);
});

test('the Emmet rows that stand in Navigate without an editor are off there', async () => {
  const { createMainMenuSpec } = await load(), key = name => ({ ...condition(context => !!context.getValue(name)), serialize: () => name }), made = createMainMenuSpec({ ...host, expr: { ...host.expr, deserialize: key } });
  for (const title of ['Next Emmet Edit Point', 'Previous Emmet Edit Point']) {
    const row = made.items('navigate', 'java').find(item => item.command?.title === title), none = { getValue: () => undefined };
    assert.deepEqual([row.when.evaluate(none), row.command.precondition?.evaluate(none)], [true, false], title);
  }
});
