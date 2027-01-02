'use strict';

// The status bar's Aggregator, Grid Position, Power Save Mode, Memory Indicator and File System Sync (desktop/workbench/rocketbrainStatusWidgets.ts).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');

function load() {
  const module_ = { exports: {} }, [file] = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainStatusWidgets.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' }).outputFiles;
  new Function('module', 'exports', file.text)(module_, module_.exports);
  return module_.exports;
}
const status = { row: 1, column: 2, cells: 6, rows: 3, aggregator: 'SUM', value: '66', all: false, copy: true };

test('the texts of the grid widgets', () => {
  const { gridStatusTexts } = load(), texts = more => Object.values(gridStatusTexts({ ...status, ...more }));
  assert.deepEqual(texts(), ['SUM: 66', '6 cells, 3 rows     1:2']);
  assert.deepEqual(texts({ cells: 3, rows: 1 }), ['SUM: 66', '3 cells, 1 row     1:2']);
  assert.deepEqual(texts({ cells: 1, rows: 1, aggregator: 'AVG', value: 'Not enough values' }), ['AVG: Not enough values', '1:2']);
});

test('the widgets follow the grid, power saving and the memory', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { connectStatusWidgets, statusWidgetIds } = load(), commands = {}, shown = {}, hidden = [], ran = [], menus = [], back = [], kept = new Map(), styles = {}; let saving = false, used = 157286400;
  const item = id => ({ getBoundingClientRect: () => ({ left: 700, top: 820 }), style: { setProperty: (name, value) => { styles[id] = [name, value]; } }, classList: { toggle: (name, on) => { styles[id] = [name, on]; } } });
  const root = { addEventListener() {}, removeEventListener() {}, ownerDocument: { activeElement: 'the grid', defaultView: { setInterval: (...args) => setInterval(...args), clearInterval: id => clearInterval(id), setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id), performance: { memory: { get usedJSHeapSize() { return used; }, jsHeapSizeLimit: 2097152000 } } } }, querySelector: selector => item(/id="([^"]+)"/.exec(selector)[1]) };
  const open = () => connectStatusWidgets({ root, command: (id, run) => { commands[id] = run; return { dispose: () => delete commands[id] }; }, run: async (...args) => { ran.push(args); }, menu: (point, label, entries) => menus.push([point, label, entries]),
    add: (widget, id) => { shown[id] = widget; return { update: next => { shown[id] = next; }, dispose: () => delete shown[id] }; }, visible: id => !hidden.includes(id), hide: id => hidden.push(id), saving: () => saving, focusBack: previous => back.push(previous), read: key => kept.get(key) ?? null, write: (key, value) => kept.set(key, value) });
  const widgets = open(), say = value => commands['rocketbrain.desktop.gridStatus'](value), texts = () => Object.fromEntries(Object.entries(shown).map(([id, widget]) => [id, widget.text]));
  // Power Save Mode, Memory Indicator and File System Sync are hidden once, and then as the user wants them.
  assert.deepEqual(hidden, [statusWidgetIds.power, statusWidgetIds.memory, statusWidgetIds.sync]);
  assert.deepEqual(texts(), { [statusWidgetIds.power]: '$(eye)', [statusWidgetIds.memory]: '150 of 2000M', [statusWidgetIds.sync]: '$(sync)' }); const sync = value => { commands['rocketbrain.desktop.statusWidget.sync'](value); return [shown[statusWidgetIds.sync].text, styles[statusWidgetIds.sync][1]]; };
  assert.deepEqual([sync(true), sync(true), sync(false), sync(false), sync(false), sync(true), sync(false)], [['$(sync~spin)', false], ['$(sync~spin)', false], ['$(sync~spin)', false], ['$(sync)', true], ['$(sync)', true], ['$(sync~spin)', false], ['$(sync)', true]]); assert.deepEqual(styles[statusWidgetIds.memory], ['--rb-memory', '7.5%']);
  used *= 2; t.mock.timers.tick(2000); assert.equal(shown[statusWidgetIds.memory].text, '150 of 2000M', 'a hidden one is not read'); hidden.length = 0; t.mock.timers.tick(2000); assert.equal(shown[statusWidgetIds.memory].text, '300 of 2000M');
  saving = true; widgets.refresh(); assert.deepEqual([shown[statusWidgetIds.power].tooltip, styles[statusWidgetIds.power]], ['Power save mode: on', ['rb-saving', true]]);
  // A grid speaks while it has the focus. The widgets stay a moment for the press on them.
  assert.equal(widgets.grid, false); say(status); assert.equal(widgets.grid, true); assert.equal(shown[statusWidgetIds.aggregator].text, 'SUM: 66');
  say(undefined); assert.equal(widgets.grid, true); commands['rocketbrain.desktop.statusWidget.aggregator'](); commands['rocketbrain.desktop.statusWidget.position'](); t.mock.timers.tick(400); assert.equal(widgets.grid, false); assert.deepEqual(Object.keys(shown), [statusWidgetIds.power, statusWidgetIds.memory, statusWidgetIds.sync]);
  assert.deepEqual(ran, [['rocketbrain.db.gridStatusAction', 'goToRow']]); assert.deepEqual(back, ['the grid']);
  const [[point, label, entries]] = menus; assert.deepEqual([point, label, entries.map(entry => entry === '-' ? '-' : `${entry.checked ? '+' : ''}${entry.title}${entry.run ? '' : ' off'}`)], [{ x: 700, y: 820 }, 'Aggregator',
    ['Copy Aggregation Result (SUM)', '-', 'AVG', 'COEFFICIENT_OF_VARIATION', 'COLS', 'COUNT', 'COUNT_NUMS', 'MAX', 'MEDIAN', 'MIN', 'ROWS', '+SUM', '-', 'Show All Aggregators off']]);
  entries.find(entry => entry.title === 'MAX').run(); assert.deepEqual(ran.at(-1), ['rocketbrain.db.gridStatusAction', 'MAX']);
  // What is no status says nothing, and a grid that took the focus in time keeps the widgets.
  for (const wrong of [{ ...status, row: '1' }, { ...status, aggregator: 'X' }, 'text', null]) { say(wrong); assert.equal(widgets.grid, false); }
  // With nothing selected only the aggregator stands there.
  say({ ...status, cells: 0, rows: 0, value: 'Not enough values' }); assert.deepEqual([shown[statusWidgetIds.aggregator].text, shown[statusWidgetIds.position]], ['SUM: Not enough values', undefined]);
  say(status); say(undefined); say({ ...status, row: 9 }); t.mock.timers.tick(400); assert.match(shown[statusWidgetIds.position].text, /9:2$/u);
  widgets.dispose(); assert.deepEqual([Object.keys(commands), Object.keys(shown)], [[], []]); open().dispose(); assert.deepEqual(hidden, []);
});

test('a widget of the extension opens its popup above itself and hears the chosen row', () => {
  const { connectStatusWidgets, readStatusWidgetMenu } = load(), commands = {}, ran = [], menus = [];
  const root = { addEventListener() {}, removeEventListener() {}, ownerDocument: { activeElement: null, defaultView: { setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, performance: {} } },
    querySelector: selector => (selector.includes('rocketbrain-local.rocketbrain.jsonSchema') ? { getBoundingClientRect: () => ({ left: 1180, top: 970 }) } : null) };
  const widgets = connectStatusWidgets({ root, command: (id, run) => { commands[id] = run; return { dispose: () => delete commands[id] }; }, run: async (...args) => { ran.push(args); },
    menu: (point, label, entries) => menus.push([point, label, entries]), add: () => ({ update() {}, dispose() {} }), visible: () => true, hide() {}, saving: () => false,
    focusBack() {}, read: () => '1', write() {} });
  const request = { entry: 'rocketbrain-local.rocketbrain.jsonSchema', label: 'JSON Schema', answer: 'rocketbrain.desktop.jsonSchemaWidget.answer', rows: [
    { id: 'ignore', title: 'Ignore JSON schema for file', disabled: true }, { id: 'mappings', title: 'New Schema Mapping…' }, '-', { caption: 'Registered schemas' }, { id: 'schema:TSConfig', title: 'TSConfig' }] };
  assert.equal(commands['rocketbrain.desktop.statusWidget.menu'](request), true);
  const [[point, label, entries]] = menus;
  assert.deepEqual([point, label], [{ x: 1180, y: 970 }, 'JSON Schema']);
  assert.deepEqual(entries.map(entry => entry === '-' ? '-' : entry.caption ?? `${entry.title}${entry.run ? '' : ' off'}`),
    ['Ignore JSON schema for file off', 'New Schema Mapping…', '-', 'Registered schemas', 'TSConfig']);
  entries[4].run();
  assert.deepEqual(ran, [['rocketbrain.desktop.jsonSchemaWidget.answer', 'schema:TSConfig']]);
  // What is not such a popup opens nothing.
  for (const wrong of [undefined, 'rows', { ...request, rows: [{ id: 1, title: 'x' }] }, { ...request, answer: '' }, { ...request, rows: new Array(301).fill('-') }]) {
    assert.equal(readStatusWidgetMenu(wrong), undefined);
    assert.equal(commands['rocketbrain.desktop.statusWidget.menu'](wrong), false);
  }
  assert.equal(menus.length, 1);
  widgets.dispose();
});

test('the status bar hides the Code OSS widgets the originals do not have, the language status braces among them', () => {
  const css = require('node:fs').readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const rule = /\/\* Code OSS widgets the originals do not have[^]*?\*\/\n([^{]+)\{\s*display: none !important;/.exec(css);
  assert.ok(rule, 'the rule that hides them');
  for (const id of ['status.problems', 'status.problemsVisibility', 'status.editor.mode', 'status.languageStatus'])
    assert.ok(rule[1].includes(`[id="${id}"]`), id);
});

test('the bell of the Database mode opens and hides the Notifications tool window and looks pressed while it is open', () => {
  const { connectStatusWidgets } = load(), listeners = new Map(), classes = {}; let mode = 'database', open = false, runs = 0;
  const bell = { closest: selector => selector.includes('status.notifications') ? bell : null, classList: { toggle: (name, on) => { classes[name] = on; } } };
  const root = { addEventListener: (kind, run, capture) => { assert.equal(capture, true); listeners.set(kind, run); }, removeEventListener: kind => listeners.delete(kind),
    ownerDocument: { activeElement: null, defaultView: { setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, performance: {} } }, querySelector: selector => selector.includes('status.notifications') ? bell : null };
  const widgets = connectStatusWidgets({ root, command: () => ({ dispose() {} }), run: async () => undefined, menu() {}, add: () => ({ update() {}, dispose() {} }), visible: () => true, hide() {}, saving: () => false,
    focusBack() {}, read: () => '1', write() {}, mode: () => mode, bell: { run: () => { runs++; open = !open; }, pressed: () => open } });
  const press = (kind, more = {}) => { const event = { target: bell, preventDefault() { event.stopped = true; }, stopImmediatePropagation() {}, ...more }; listeners.get(kind)(event); return event.stopped === true; };
  assert.equal(press('click'), true); assert.equal(runs, 1); widgets.tint(); assert.equal(classes['rb-pressed'], true);
  assert.equal(press('click'), true); widgets.tint(); assert.deepEqual([runs, classes['rb-pressed']], [2, false]);
  // Other keys, other places and the other mode are left to Code OSS.
  assert.equal(press('keydown', { key: 'Enter' }), true); assert.equal(press('keydown', { key: 'a' }), false); assert.equal(runs, 3); open = false;
  assert.equal(press('click', { target: { closest: () => null } }), false);
  mode = 'java'; assert.equal(press('click'), false); assert.equal(runs, 3);
  widgets.dispose(); assert.equal(listeners.size, 0);
});
