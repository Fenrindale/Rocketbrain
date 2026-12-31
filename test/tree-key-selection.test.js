'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { anchor, marks, patchListMarks, patchTreeKeys, selecting } = require('../desktop/tree-key-selection.cjs');
const { groups, overlay, patchTreeMenuSelection, patchTreePlace, patchTreeRowMenus, rowMenus } = require('../desktop/tree-key-selection.cjs');
const { placeValue, serverPlace } = require('../src/db/tree-place');

test('every row of a Database context menu sees the same SQLite selection, including a schema selected first', () => {
  const source = `${groups}
    const result = [];
    for (const element of elements) {
${overlay}
      result.push(contextKeyService.get('rocketbrain.db.sqliteSelection'));
    }
    return result;`;
  const patched = patchTreeMenuSelection(source);
  const run = new Function('elements', patched.replace(groups, ''));
  const show = (names, id = 'rocketbrain.databases') => run.call({ id, getElementOverlayContexts: () => new Map(),
    contextKeyService: { createOverlay: ctx => ctx } }, names.map(name => ({ contextValue: 'rocketbrain.' + name })));
  const sourceRow = 'sqliteProfileActive', schema = 'tree.sqlite.schema';
  assert.deepEqual(show([sourceRow]), [undefined]);
  assert.deepEqual(show([sourceRow, sourceRow]), ['sources', 'sources']);
  assert.deepEqual(show([schema, sourceRow]), ['schema', 'schema']);
  assert.deepEqual(show([sourceRow, schema, sourceRow]), ['schema', 'schema', 'schema']);
  assert.deepEqual(show([sourceRow, 'jdbcProfile']), ['mixed', 'mixed']);
  assert.deepEqual(show([sourceRow, 'tree.sqlite.table']), ['mixed', 'mixed']);
  assert.deepEqual(show([sourceRow, sourceRow], 'another.view'), [undefined, undefined]);
  assert.throws(() => patchTreeMenuSelection(patched), /not unique/u);
});

// Runs the added lines with a tree and a container that stand in for the ones of Code OSS.
function made() {
  const code = patchTreeKeys(`${selecting}\t}\nBEFORE\n${anchor}`).split('BEFORE\n')[1].split('\n').slice(0, -1).join('\n').replace(': KeyboardEvent | undefined', '').replaceAll('treeContainer!', 'treeContainer');
  const listeners = {}, selections = []; let focus;
  const view = { treeContainer: {}, treeDisposables: { add() {} }, tree: { onDidChangeFocus(run) { focus = run; }, setSelection(rows) { selections.push(rows); } } };
  new Function('DOM', code).call(view, { addDisposableListener(_node, name, run, capture) { assert.equal(capture, true); listeners[name] = run; } });
  return { selections, focus: (...elements) => focus({ elements }), key: (key, more = {}) => listeners.keydown({ key, ...more }), press: () => listeners.mousedown() };
}

test('the arrow keys and a typed name select the row they go to', () => {
  const tree = made();
  tree.focus('start'); assert.deepEqual(tree.selections, [], 'what the program does stays as it is');
  tree.key('ArrowDown'); tree.focus('a'); tree.key('c'); tree.focus('calc'); tree.key('C', { shiftKey: true }); tree.focus('Calc');
  assert.deepEqual(tree.selections, [['a'], ['calc'], ['Calc']]);
});

test('Shift and Ctrl with an arrow key and the mouse keep their own selection', () => {
  const tree = made();
  tree.key('ArrowDown', { shiftKey: true }); tree.focus('a'); tree.key('ArrowDown', { ctrlKey: true }); tree.focus('b');
  tree.key('ArrowDown'); tree.focus(); tree.press(); tree.focus('c');
  assert.deepEqual(tree.selections, []);
});

test('the arrow keys go on from a row the program selected', () => {
  const calls = [], tree = { setSelection: rows => calls.push(['selection', rows]), setFocus: rows => calls.push(['focus', rows]) };
  const body = patchTreeKeys(`${selecting}\t}\n${anchor}`).split('\n').slice(1, 3).join('\n');
  new Function('items', body).call({ tree }, ['renamed']); assert.deepEqual(calls, [['selection', ['renamed']], ['focus', ['renamed']]]);
  new Function('items', body).call({}, ['renamed']);
});

const code = patchTreePlace(anchor).slice(0, -anchor.length).replace('(key: string, to: string | boolean)', '(key, to)').replace('(isChosenNow: boolean)', '(isChosenNow)');
function databaseTree() {
  const choose = (values, { id = 'rocketbrain.databases', focus = 0, visible = true } = {}) => {
    const told = {}, heard = {}, rows = values.map(contextValue => ({ contextValue })), on = name => run => { heard[name] = run; }, short = key => key.replace('rocketbrain.', '');
    const context = { getContextKeyValue: key => told[short(key)], onDidChangeContext: on('context') }, set = (key, to) => { told[short(key)] = to; heard.context({ affectsSome: keys => keys.has(key) }); };
    const view = { id, visible, treeDisposables: { add() {} }, contextKeyService: context, commandService: { async executeCommand(command, key, to) { assert.equal(command, '_setContext'); set(key, to); } }, _onDidCompleteRefresh: { event: on('refresh') },
      tree: { onDidChangeSelection: on('selection'), getSelection: () => rows, getFocus: () => rows.slice(focus, focus + 1) } };
    new Function(code).call(view); heard.selection?.(); return { told, rows, set, refreshed: () => heard.refresh(), chosen: () => heard.selection() };
  };
  const below = place => ({ databaseTreePlace: place, databaseTreeSeveral: false, databaseTreeRow: 'other', databaseRowSelected: true, 'db.explorer.profileSelected': false, 'db.explorer.consoleSourceSelected': false });
  return { choose, below };
}

test('the place of a chosen database row is known at once, as the extension tells it later', () => {
  const { choose: chooseIn, below } = databaseTree(), choose = (...args) => chooseIn(...args).told;
  const table = placeValue({ family: 'mysql', place: 'table', other: true, fixed: true }), user = { kind: 'serverObject', contextValue: 'rocketbrain.server.user.fixed' };
  assert.deepEqual(choose([table]), below('mysql.table.other.fixed')); assert.deepEqual(choose([user.contextValue]), below(serverPlace(user))); assert.equal(serverPlace(user), 'server-user.fixed');
  // Of a data source only what the row before allowed goes away. The row with the keyboard is the one that counts.
  assert.deepEqual(choose(['rocketbrain.connectionProfileActive']), { databaseTreePlace: '', databaseTreeSeveral: false }); assert.deepEqual(choose([undefined]), { databaseTreePlace: '', databaseTreeSeveral: false });
  assert.deepEqual(choose(['rocketbrain.tree.jdbc.view', 'rocketbrain.tree.jdbc.table'], { focus: 1 }), { ...below('jdbc.table'), databaseTreeSeveral: true }); assert.deepEqual(choose([]), {}, 'a refresh takes the rows away for a moment'); assert.deepEqual(choose([table], { id: 'rocketbrain.project' }), {});
  assert.throws(() => patchTreePlace('x'), /not unique/u); assert.throws(() => patchTreePlace(anchor + anchor), /not unique/u);
});

test('what the extension told of the row before does not count after a click', () => {
  const { choose, below } = databaseTree(), sequence = 'names-sequence.h2', view = choose(['rocketbrain.tree.jdbc.check.h2#1.2.3']); assert.deepEqual(view.told, below('jdbc.check.h2'));
  const late = () => { view.set('rocketbrain.databaseTreePlace', sequence); view.set('rocketbrain.db.explorer.profileSelected', true); view.set('rocketbrain.databaseTreeRow', ''); view.set('rocketbrain.databaseRowSelected', false); view.set('rocketbrain.databaseTreeSeveral', true); };
  late(); assert.deepEqual(view.told, below('jdbc.check.h2'));
  // A row that was read again may have become another one, such as one of a source that is read-only now.
  view.rows[0].contextValue = 'rocketbrain.tree.jdbc.check.h2.fixed'; assert.equal(view.told.databaseTreePlace, 'jdbc.check.h2'); view.refreshed(); assert.equal(view.told.databaseTreePlace, 'jdbc.check.h2.fixed');
  // Of a data source, of no row and of a view that is not shown the extension knows.
  view.rows[0].contextValue = 'rocketbrain.connectionProfileActive'; view.chosen(); assert.equal(view.told.databaseTreePlace, ''); view.set('rocketbrain.db.explorer.profileSelected', true); view.refreshed(); assert.equal(view.told['db.explorer.profileSelected'], true);
  const none = choose([]); none.set('rocketbrain.databaseTreePlace', sequence); assert.equal(none.told.databaseTreePlace, sequence); const hidden = choose(['rocketbrain.tree.jdbc.table'], { visible: false }); hidden.set('rocketbrain.databaseTreePlace', ''); assert.equal(hidden.told.databaseTreePlace, '');
});

test('a tree draws its rows and hears of conditions with the buttons of the rows alone, and opens the whole menu', () => {
  const source = `${rowMenus[0]}
    getResourceActions(elements) { ${rowMenus[1]} return actions.primary; }
    getResourceContextActions(elements) { return this.getActions(this.getMenuId(), elements).secondary; }
    getEntireMenuContexts() { ${rowMenus[2]} }
    getMenuId() { return MenuId.ViewItemContext; }
    getActions(menu, elements) { asked.push(menu); return { primary: ['button of ' + elements], secondary: ['row'] }; }
  }`;
  const asked = [], MenuId = { ViewItemContext: 'whole', for: id => id }, Menus = new Function('MenuId', 'asked', patchTreeRowMenus(source).replace(' implements IDisposable', '') + '\nreturn TreeMenus;')(MenuId, asked);
  const menus = new Menus(); menus.menuService = { getMenuContexts: menu => { asked.push('keys of ' + menu); return new Set(); } };
  assert.deepEqual(menus.getResourceActions(['a']), ['button of a']); menus.getEntireMenuContexts(); assert.deepEqual(menus.getResourceContextActions(['a']), ['row']);
  assert.deepEqual(asked, ['RocketbrainTreeInline', 'keys of RocketbrainTreeInline', 'whole']);
  assert.throws(() => patchTreeRowMenus('x'), /not unique/u); assert.throws(() => patchTreeRowMenus(source + source), /not unique/u);
});

test('a selected row that is drawn again leaves the rows below it selected', () => {
  // The pinned copying of the marks, with the types taken out.
  const body = ['const diff = elements.length - deleteCount, end = start + deleteCount, sortedIndexes = []; let i = 0;',
    'while (i < this.sortedIndexes.length && this.sortedIndexes[i] < start) sortedIndexes.push(this.sortedIndexes[i++]);',
    'for (let j = 0; j < elements.length; j++) if (elements[j]) sortedIndexes.push(j + start);',
    marks, '\t\t\tsortedIndexes.push(this.sortedIndexes[i++] + diff);', '\t\t}', 'this.sortedIndexes = sortedIndexes;'].join('\n');
  const after = (code, ...changes) => { const trait = { sortedIndexes: [8, 9, 12] }, splice = new Function('start', 'deleteCount', 'elements', code); for (const change of changes) splice.apply(trait, change); return trait.sortedIndexes; };
  assert.deepEqual(after(body, [8, 1, [true]]), [8], 'what Code OSS does');
  assert.deepEqual(after(patchListMarks(body), [8, 1, [true]]), [8, 9, 12]);
  assert.deepEqual(after(patchListMarks(body), [12, 1, [true]], [9, 1, [true]], [8, 1, [true]], [3, 1, [false]]), [8, 9, 12]);
  assert.deepEqual(after(patchListMarks(body), [8, 2, [false]]), [11], 'a removed row is not selected any more');
  assert.throws(() => patchListMarks('x'), /not unique/u); assert.throws(() => patchListMarks(marks + marks), /not unique/u);
});

test('the source build applies the patch last, and refuses another source', () => {
  assert.throws(() => patchTreeKeys(anchor), /not unique/u); assert.throws(() => patchTreeKeys(selecting), /not unique/u); assert.throws(() => patchTreeKeys(selecting + anchor + anchor), /not unique/u); assert.throws(() => patchTreeKeys(selecting + selecting + anchor), /not unique/u);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /writeFileSync\(listFile, patchListMarks\(listPatched\)\)/u);
  assert.match(patcher, /patchTreeRowMenus\(patchLevelRows\(patchTreePlace\(patchTreeMenuSelection\(patchTreeKeys\(patchTreeRows\(patchSchemaCountAction\(schemaCountAction\)\)\)\)\)/u);
});
