'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');

// A Rocketbrain desktop editor with one SQL file; the list beside the caret answers with the row given to it.
function desktopEditor(text, caretAt, { catalog, end = caretAt, dialect, consoleCatalog, eol, style } = {}) {
  const offsetAt = position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
  const positionAt = offset => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
  const caret = positionAt(caretAt), last = positionAt(end);
  const selection = { start: caret, end: last, active: last, isEqual: other => other === selection };
  const document = { uri: { scheme: 'file', toString: () => 'file:///shelf.sql' }, languageId: 'sql', isClosed: false, version: 1, eol,
    getText: () => text, offsetAt, positionAt };
  const calls = [], answers = [], commands = {}, contexts = {}, moved = [], shown = [];
  let changedCatalog;
  class SnippetString {
    constructor() { this.parts = []; }
    appendText(value) { this.parts.push(value); return this; }
    appendChoice(values) { this.parts.push(`<${values[0]}>`); return this; }
    appendTabstop() { return this; }
  }
  const editor = { document, selection, selections: [selection], revealRange() {}, insertSnippet: async snippet => { calls.push(['snippet', snippet.parts.join('')]); return true; },
    edit: async build => {
      const changes = [];
      build({ replace: (range, value) => changes.push({ start: offsetAt(range.start), end: offsetAt(range.end), text: value }) });
      let out = text;
      for (const change of changes.sort((a, b) => b.start - a.start)) out = out.slice(0, change.start) + change.text + out.slice(change.end);
      calls.push(['edit', out]); text = out; document.version++;
      return true;
    } };
  const vscode = {
    env: { appName: 'Rocketbrain' }, SnippetString, Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    Selection: class { constructor(anchor, active) { this.anchor = anchor; this.active = active; } }, EndOfLine: { LF: 1, CRLF: 2 },
    window: { activeTextEditor: editor, onDidChangeTextEditorSelection: listener => { moved.push(listener); return { dispose() {} }; }, onDidChangeActiveTextEditor: () => ({ dispose() {} }),
      showErrorMessage: message => { throw Error(message); }, showQuickPick: () => { throw Error('The desktop shows its own list.'); } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => key === 'codeStyle' && style || fallback }), getWorkspaceFolder: () => undefined },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; },
      executeCommand: async (id, ...args) => { if (id === 'setContext') { contexts[args[0]] = args[1]; shown.push(args[0]); return; } calls.push([id, ...args]); if (['rocketbrain.desktop.refactoring.choose', 'rocketbrain.desktop.refactoring.window', 'rocketbrain.desktop.chooseUnwrap'].includes(id)) return answers.shift(); if (id === 'rocketbrain.desktop.refactoring.hint') return true; } },
  };
  const sqlAnalysis = { virtualActive: () => false, snapshot: () => ({ dialect: 'sqlite' }), prepareRename: () => undefined, catalogTargetAt: () => catalog,
    consoleCatalog: () => consoleCatalog, onDidChange(listener) { changedCatalog = listener; return { dispose() { changedCatalog = undefined; } }; } };
  const registered = registerSqlRefactorings(vscode, { database: { liveCatalogIdentity: () => ({ connection: 'shelf', epoch: 1 }) }, sqlAnalysis, dialectOf: () => dialect });
  const move = offset => { const place = positionAt(offset); editor.selection = editor.selections[0] = { start: place, end: place, active: place }; for (const listener of moved) listener({ textEditor: editor }); };
  return { calls, answers, commands, contexts, editor, move, shown, catalogChanged: doc => changedCatalog?.(doc), text: () => text, run: () => commands['rocketbrain.sql.refactorThis'](), dispose: () => registered.dispose() };
}

test('Refactor This shows "Refactor This" with numbered rows: the names, the Extract/Introduce group, a line and Copy File…', async () => {
  // DataGrip 2026.3 left Subquery as CTE out of it also inside a subquery (docs/desktop-04700-editor-object-rows.md).
  const text = 'select tray.total\nfrom (select 6 * 7 as total) tray;\n';
  const host = desktopEditor(text, text.indexOf('select 6') + 3);
  try {
    host.answers.push(0, 1, undefined);
    await host.run(); await host.run(); await host.run();
    assert.deepEqual(host.calls[0], ['rocketbrain.desktop.refactoring.choose', { title: 'Refactor This', rows: [
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', title: 'Extract/Introduce' },
      { label: 'Copy File…', key: 'F5', line: true },
    ] }]);
    assert.deepEqual(host.calls.map(call => call[0]), ['rocketbrain.desktop.refactoring.choose', 'rocketbrain.desktop.refactoring.hint', 'rocketbrain.desktop.refactoring.choose',
      'rocketbrain.db.files.copyItem', 'rocketbrain.desktop.refactoring.choose'], 'Extract Routine... says why not, Copy File… copies the file, Escape closes');
    // A file without a dialect of its own is Generic SQL, as in DataGrip.
    assert.deepEqual(host.calls[1][1], { message: 'Extract Function is not supported for Generic SQL' });
  } finally { host.dispose(); }
});

test('at a column of the database the list starts with Rename…, without Modify Column… as in DataGrip', async () => {
  const text = 'select label from crate;\n';
  const host = desktopEditor(text, 9, { catalog: { kind: 'column', database: 'main', table: 'crate', column: 'label' } });
  try {
    host.answers.push(0, 1);
    await host.run();
    assert.deepEqual(host.calls[0][1].rows, [
      { label: 'Rename…', key: 'Shift+F6' },
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', line: true, title: 'Extract/Introduce' },
      { label: 'Copy File…', key: 'F5', line: true },
    ]);
    const [id, target] = host.calls[1];
    assert.equal(id, 'rocketbrain.schema.renameColumn');
    assert.deepEqual([target.table, target.column, target.database], [{ name: 'crate' }, 'label', 'main']);
    host.calls.length = 0;
    await host.run();
    assert.deepEqual(host.calls[1], ['rocketbrain.desktop.refactoring.hint', { message: 'Extract Function is not supported for Generic SQL' }]);
  } finally { host.dispose(); }
});

test('Ctrl+F6 opens the Modify window at a table or column of the database, and says why elsewhere', async () => {
  const text = 'select label from crate;\n';
  for (const [catalog, request] of [
    [{ kind: 'table', database: 'main', table: 'crate' }, { schema: 'main', table: 'crate' }],
    [{ kind: 'column', database: 'main', table: 'crate', column: 'label' }, { schema: 'main', table: 'crate', column: 'label' }]]) {
    const host = desktopEditor(text, 20, { catalog });
    try {
      await host.commands['rocketbrain.sql.changeRoutineSignature']();
      assert.deepEqual(host.calls, [['rocketbrain.db.tree.modifyNamed', { uri: 'file:///shelf.sql', ...request }]]);
    } finally { host.dispose(); }
  }
  const host = desktopEditor(text, 2);
  try {
    await assert.rejects(host.commands['rocketbrain.sql.changeRoutineSignature'](), /./u);
    assert.deepEqual(host.calls, []);
  } finally { host.dispose(); }
});

test('at the alias of a table the list has Inline… with its key, and choosing it inlines the alias', async () => {
  const text = 'select b.id from bin b;\n';
  const host = desktopEditor(text, text.indexOf('bin b') + 4);
  try {
    host.answers.push(1);
    await host.run();
    assert.deepEqual(host.calls[0][1].rows, [
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', title: 'Extract/Introduce' },
      { label: 'Inline…', key: 'Ctrl+Alt+N' },
      { label: 'Copy File…', key: 'F5', line: true },
    ]);
    assert.deepEqual(host.calls[1], ['edit', 'select bin.id\nfrom bin;\n']);
  } finally { host.dispose(); }
});

test('Inline… lays out the statement that it changed, and no other one', async () => {
  const text = 'select 1  as a;\nwith box as (select id from crate where id>2) select b.id, 1 from box b join tray t on t.id=b.id;\nselect 2  as b;\n';
  const host = desktopEditor(text, text.indexOf('box as'), { dialect: 'PostgreSQL' });
  try {
    await host.commands['rocketbrain.sql.inline']();
    assert.deepEqual(host.calls, [['edit', 'select 1  as a;\nselect b.id, 1\nfrom (select id from crate where id > 2) b\n         join tray t on t.id = b.id;\nselect 2  as b;\n']]);
  } finally { host.dispose(); }
  // A statement with a fault is laid out as far as it is clear.
  const open = 'select b.id from bin b where b.a sideways 1;\n', broken = desktopEditor(open, open.indexOf('bin b') + 4);
  try {
    await broken.commands['rocketbrain.sql.inline']();
    assert.deepEqual(broken.calls, [['edit', 'select bin.id\nfrom bin\nwhere bin.a sideways 1;\n']]);
  } finally { broken.dispose(); }
});

test('Extract Routine asks for the name and parameters, shows the signature, and writes the routine above the statement', async () => {
  const text = "select 1;\nselect n + length(label) from (select 2 as n) t, lamps;\n", start = text.indexOf('n + length');
  const consoleCatalog = { database: 'shop', tables: [{ name: 'lamps', columns: [{ name: 'label', type: 'VARCHAR(80)' }] }], views: [] };
  const host = desktopEditor(text, start, { end: start + 'n + length(label)'.length, dialect: 'MySQL', consoleCatalog });
  try {
    let asked, answer;
    host.answers.push(new Promise(resolve => { answer = resolve; }));
    const run = host.commands['rocketbrain.sql.extractRoutine']();
    // While the window is open its check answers with the signature; an empty name leaves OK off.
    await new Promise(resolve => setImmediate(resolve));
    [[, asked]] = host.calls.filter(call => call[0] === 'rocketbrain.desktop.refactoring.window');
    assert.deepEqual(asked.items, [{ kind: 'field', id: 'name', label: 'Name:', value: 'my_function' }, { kind: 'line', text: 'Parameters' },
      { kind: 'picks', id: 'parameters', rows: [{ from: 0, name: 'n', type: 'int', on: true }, { from: 1, name: 'label', type: 'varchar(80)', on: true }], height: 142 },
      { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 176, sql: true }]);
    assert.equal(asked.title, 'Extract Routine'); assert.equal(asked.help, false); assert.equal(asked.ok, 'OK');
    const check = values => host.commands[asked.check](asked.token, values);
    assert.deepEqual(await check({ name: 'my_function', parameters: [{ from: 0, name: 'n' }, { from: 1, name: 'label' }] }),
      { code: 'create function my_function(n int, label varchar(80)) returns int', block: false });
    assert.deepEqual(await check({ name: '', parameters: [] }), { code: 'create function ``() returns int', block: true });
    // Unticked rows stay in, as in DataGrip; the renamed one is written so in the routine only.
    answer({ action: 'refactor', values: { name: 'f2', parameters: [{ from: 1, name: 'label', on: true }, { from: 0, name: 'm', on: false }] } });
    await run;
    assert.equal(host.text(), 'select 1;\ncreate function f2(label varchar(80), m int) returns int\nbegin\n    return m + length(label);\nend;\n\n' +
      'select f2(label, n) from (select 2 as n) t, lamps;\n');
    const call = host.text().indexOf('f2(label, n)');
    const column = call - host.text().lastIndexOf('\n', call) - 1;
    assert.deepEqual([host.editor.selection.anchor.character, host.editor.selection.active.character], [column + 'f2(label, n)'.length, column], 'the call is chosen, the caret at its start');
    assert.equal(await check({ name: 'x' }), undefined, 'the check ends with the window');
  } finally { host.dispose(); }
});

test('Extract Routine at the caret offers the expressions around it, and says why it cannot elsewhere', async () => {
  const text = 'select n * 2 + 1 from (select 2 as n) t;\n';
  const host = desktopEditor(text, 7, { dialect: 'mariadb' });
  try {
    host.answers.push(1, undefined);
    await host.commands['rocketbrain.sql.extractRoutine']();
    const [[id, offered], [windowId, asked]] = host.calls;
    assert.equal(id, 'rocketbrain.desktop.chooseUnwrap');
    assert.deepEqual(offered, { name: 'Expressions', choices: [{ label: 'n', keep: [[7, 8]] }, { label: 'n * 2', keep: [[7, 12]] }, { label: 'n * 2 + 1', keep: [[7, 16]] }] });
    assert.equal(windowId, 'rocketbrain.desktop.refactoring.window');
    assert.deepEqual(asked.items[2].rows, [{ from: 0, name: 'n', type: 'int', on: true }]);
    assert.equal(host.text(), text, 'Cancel changes nothing');
  } finally { host.dispose(); }
  for (const [dialect, name] of [['SQLite', 'SQLite'], ['PostgreSQL', 'PostgreSQL'], [undefined, 'Generic SQL']]) {
    const other = desktopEditor(text, 7, { end: 16, dialect });
    try {
      await other.commands['rocketbrain.sql.extractRoutine']();
      assert.deepEqual(other.calls, [['rocketbrain.desktop.refactoring.hint', { message: `Extract Function is not supported for ${name}` }]]);
    } finally { other.dispose(); }
  }
  const statement = desktopEditor(text, 0, { end: text.length - 1, dialect: 'MySQL' });
  try {
    await statement.commands['rocketbrain.sql.extractRoutine']();
    assert.deepEqual(statement.calls, [['rocketbrain.desktop.refactoring.hint', { message: 'Selected fragment must be a valid expression' }]]);
  } finally { statement.dispose(); }
});

test('the places of a new alias are right in a document with the line ends of Windows, and within quotes', async () => {
  const text = 'select id from crate where crate.id = 1;', consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [] }], views: [] };
  for (const [more, laid] of [[{ eol: 2 }, 'select id\r\nfrom crate c\r\nwhere c.id = 1;'], [{ eol: 1 }, 'select id\nfrom crate c\nwhere c.id = 1;'], [{ dialect: 'mysql', style: { QUOTE_IDENTIFIER: 2 } }, 'select `id`\nfrom `crate` `c`\nwhere `c`.`id` = 1;']]) {
    const host = desktopEditor(text, text.indexOf('crate') + 2, { consoleCatalog, ...more });
    try {
      await new Promise(resolve => setImmediate(resolve)); await host.commands['rocketbrain.sql.introduceTableAlias'](); const [[, request]] = host.calls;
      const written = [...request.edits].reverse().reduce((out, { start, end, text: words }) => out.slice(0, start) + words + out.slice(end), text); assert.equal(written, laid); assert.deepEqual(request.names.map(([start, end]) => written.slice(start, end)), ['c', 'c']);
    } finally { host.dispose(); }
  }
});
test('Table alias... stands in the menus only at a table of the data source without an alias, and writes the alias in place', async () => {
  const text = 'select crate.id, label from crate where crate.id > 1;\n', at = text.indexOf('from crate') + 7;
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [] }], views: [] };
  const host = desktopEditor(text, at, { consoleCatalog });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(host.contexts['rocketbrain.sql.tableAliasAtCaret'], true);
    await host.commands['rocketbrain.sql.introduceTableAlias']();
    // The statement is laid out with it: where stands in a line of its own, and the alias stays selected (docs/desktop-05020-sql-layout.md).
    const [[id, request]] = host.calls, laid = [...request.edits].reverse().reduce((out, { start, end, text: words }) => out.slice(0, start) + words + out.slice(end), text);
    assert.equal(laid, 'select c.id, label\nfrom crate c\nwhere c.id > 1;\n'); assert.deepEqual(request.names.map(([start, end]) => [start, laid.slice(start, end)]), [[7, 'c'], [30, 'c'], [38, 'c']]);
    const { edits, names, ...rest } = request; assert.deepEqual([id, rest], ['rocketbrain.desktop.refactoring.inplace', { uri: 'file:///shelf.sql', version: 1, kind: 'alias', primary: 1, sign: 'comments', keep: true, isSelected: true }]);
    assert.ok(edits.every(({ start, end }) => end - start < 7), 'nothing is written that stays as it was');
  } finally { host.dispose(); }
  // The same name in no catalog, or the table the caret is on as the database names it.
  const unknown = desktopEditor(text, at, { consoleCatalog: { database: 'main', tables: [], views: [] } });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.notEqual(unknown.contexts['rocketbrain.sql.tableAliasAtCaret'], true);
    await assert.rejects(unknown.commands['rocketbrain.sql.introduceTableAlias'](), /Place the caret on a table of the data source that has no alias/u);
  } finally { unknown.dispose(); }
  const resolved = desktopEditor(text, at, { catalog: { kind: 'table', database: 'main', table: 'crate' } });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(resolved.contexts['rocketbrain.sql.tableAliasAtCaret'], true);
  } finally { resolved.dispose(); }
});

test('Modify Table…, Modify View… and Modify Column… stand in the editor menu at those objects of the data source, and open the Modify window there', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  const kinds = [];
  for (const [text, word] of [['select id, label from crate;\n', 'crate'], ['select id, label from crate;\n', 'label'], ['select * from ab_view;\n', 'ab_view'], ['select id, label from crate;\n', 'select']]) {
    const host = desktopEditor(text, text.indexOf(word) + 1, { consoleCatalog });
    try {
      await new Promise(resolve => setImmediate(resolve));
      kinds.push(host.contexts['rocketbrain.sql.modifyAtCaret'] ?? '');
      if (word === 'select') await assert.rejects(host.commands['rocketbrain.sql.modifyAtCaret'](), /Put the caret on a table, view or column of the data source/u);
      else await host.commands['rocketbrain.sql.modifyAtCaret']();
      if (word !== 'select') assert.deepEqual(host.calls.at(-1), ['rocketbrain.db.tree.modifyNamed', { uri: 'file:///shelf.sql', schema: undefined, table: word === 'label' ? 'crate' : word,
        ...word === 'label' ? { column: 'label' } : {}, ...word === 'ab_view' ? { view: true } : {} }]);
    } finally { host.dispose(); }
  }
  assert.deepEqual(kinds, ['table', 'column', 'view', '']);
});

test('Ctrl+F6 at a table of a console opens its Modify window, also where the connected catalog does not reach', async () => {
  const text = 'select id from crate;\n';
  const host = desktopEditor(text, text.indexOf('crate') + 1, { consoleCatalog: { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }] }], views: [] } });
  try {
    await host.commands['rocketbrain.sql.changeRoutineSignature']();
    assert.deepEqual(host.calls.at(-1), ['rocketbrain.db.tree.modifyNamed', { uri: 'file:///shelf.sql', schema: undefined, table: 'crate' }]);
  } finally { host.dispose(); }
});

test('write statements send Ctrl+F6, Shift+F6 and F4 to the object of the SQL file without running the statement', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }],
    views: [{ name: 'ab_view', columns: [{ name: 'label' }] }] };
  for (const [marked, expected, alias = false] of [
    ['insert into cr|ate(id, label) values (1, ?);', { table: 'crate' }],
    ['insert into crate(id, la|bel) values (1, ?);', { table: 'crate', column: 'label' }],
    ['insert into crate(id, label) values (1, la|bel);', { table: 'crate', column: 'label' }],
    ['update crate set la|bel =', { table: 'crate', column: 'label' }],
    ['update [crate] set [la|bel] = ?;', { table: 'crate', column: 'label' }],
    ['update crate as c set label = ? where c.i|d = 1;', { table: 'crate', column: 'id' }],
    ['delete from main.crate where cr|ate.id = 1;', { schema: 'main', table: 'crate' }],
    ['delete from crate where id in (select id from cr|ate);', { table: 'crate' }, true],
    ['insert into crate(label) select label from ab_|view;', { table: 'ab_view', view: true }, true],
  ]) {
    const text = marked.replace('|', ''), host = desktopEditor(text, marked.indexOf('|'), { consoleCatalog, dialect: 'SQLite' });
    try {
      assert.equal(host.contexts['rocketbrain.sql.modifyAtCaret'], expected.column ? 'column' : expected.view ? 'view' : 'table', marked);
      assert.equal(host.contexts['rocketbrain.sql.canRenameAtCaret'], true, marked);
      assert.equal(!!host.contexts['rocketbrain.sql.tableAliasAtCaret'], alias, marked);
      for (const [id, target] of [['changeRoutineSignature', 'modifyNamed'], ['renameAtCaret', 'renameNamed'], ['editDataAtCaret', 'editDataNamed']]) {
        await host.commands['rocketbrain.sql.' + id]();
        assert.deepEqual(host.calls.pop(), ['rocketbrain.db.tree.' + target, { uri: 'file:///shelf.sql', schema: undefined, ...expected }], marked);
      }
      assert.equal(host.text(), text);
      assert.deepEqual(host.calls, []);
    } finally { host.dispose(); }
  }
});

test('SQLite view columns and hidden table names do not activate database actions; alias rename stays local', async () => {
  const consoleCatalog = { database: 'main', dialect: 'sqlite', tables: [{ name: 'crate', columns: [{ name: 'id' }] }],
    views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  for (const marked of ['update crate set id = (select i|d from ab_view);', 'select cr|ate.id from crate c;', 'select c|.id from crate c;']) {
    const host = desktopEditor(marked.replace('|', ''), marked.indexOf('|'), { consoleCatalog });
    try {
      assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret'], marked);
      assert.equal(!!host.contexts['rocketbrain.sql.canRenameAtCaret'], marked.includes('c|.'), marked);
      await host.commands['rocketbrain.sql.editDataAtCaret']();
      assert.deepEqual(host.calls, []);
    } finally { host.dispose(); }
  }
});

test('moving the caret reuses only SQL syntax and resolves each database command against the latest catalog', async () => {
  const consoleCatalog = { database: 'main', dialect: 'mysql', tables: [{ name: 'crate', columns: [{ name: 'label' }] }] };
  const text = 'update crate set label = "label";', offset = text.lastIndexOf('label') + 1;
  const host = desktopEditor(text, offset, { consoleCatalog });
  try {
    assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret']);
    consoleCatalog.sqlMode = ['ANSI_QUOTES'];
    host.move(offset);
    assert.equal(host.contexts['rocketbrain.sql.modifyAtCaret'], 'column');
    consoleCatalog.tables = [];
    await host.commands['rocketbrain.sql.editDataAtCaret']();
    assert.deepEqual(host.calls, []);
    host.move(offset);
    assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret']);
  } finally { host.dispose(); }
});

test('a catalog arriving after the caret stops updates the menu; Shift+F6 on a CTE stays local', async () => {
  const consoleCatalog = { database: 'main', dialect: 'sqlite', tables: [], views: [] };
  const sql = 'with crate as (select 1 as id) select * from crate';
  const host = desktopEditor(sql, sql.lastIndexOf('crate') + 1, { consoleCatalog });
  try {
    assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret']);
    consoleCatalog.tables.push({ name: 'crate', columns: [{ name: 'id' }] });
    host.catalogChanged({});
    assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret']);
    host.catalogChanged(host.editor.document);
    assert.equal(host.contexts['rocketbrain.sql.modifyAtCaret'], 'table');
    assert.ok(!host.contexts['rocketbrain.sql.tableAliasAtCaret']);
    await host.commands['rocketbrain.sql.renameAtCaret']();
    assert.deepEqual(host.calls.pop(), ['rocketbrain.refactoring.rename']);
    for (const [command, target] of [['changeRoutineSignature', 'modifyNamed'], ['editDataAtCaret', 'editDataNamed']]) {
      await host.commands['rocketbrain.sql.' + command]();
      assert.deepEqual(host.calls.pop(), ['rocketbrain.db.tree.' + target, { uri: 'file:///shelf.sql', schema: undefined, table: 'crate' }]);
    }
    consoleCatalog.tables = [];
    host.catalogChanged();
    assert.ok(!host.contexts['rocketbrain.sql.modifyAtCaret']);
  } finally { host.dispose(); }
});

test('the key of Change Signature says nothing on a keyword, a sign and an empty place', async () => {
  for (const [marked, isSilent] of [['sel|ect 1 from crate;', true], ['select 1|;  ', true], ['select 1;\n|\n', true], ['select nobo|dy from crate;', false]]) {
    const host = desktopEditor(marked.replace('|', ''), marked.indexOf('|'), { consoleCatalog: { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }] }] } }), run = by => host.commands['rocketbrain.sql.changeRoutineSignature'](by).then(() => true, () => false);
    try { assert.deepEqual([await run('key'), await run()], [isSilent, false], marked); assert.deepEqual(host.calls, []); } finally { host.dispose(); }
  }
});

test('Edit Data (F4) at a table, view or column opens its data tab, the column with its first cell chosen, and does nothing elsewhere', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  const opened = [];
  for (const [text, word] of [['select id, label from crate;\n', 'crate'], ['select id, label from crate;\n', 'label'], ['select * from ab_view;\n', 'ab_view'],
    ['select id, label from crate;\n', 'select'], ['select c.id from crate c;\n', ' c;']]) {
    const host = desktopEditor(text, text.indexOf(word) + 1, { consoleCatalog });
    try {
      await host.commands['rocketbrain.sql.editDataAtCaret']();
      opened.push(host.calls.filter(call => call[0] === 'rocketbrain.db.tree.editDataNamed').map(call => call[1]));
    } finally { host.dispose(); }
  }
  assert.deepEqual(opened, [
    [{ uri: 'file:///shelf.sql', schema: undefined, table: 'crate' }],
    [{ uri: 'file:///shelf.sql', schema: undefined, table: 'crate', column: 'label' }],
    [{ uri: 'file:///shelf.sql', schema: undefined, table: 'ab_view', view: true }],
    [], [],
  ]);
});

test('File ▸ New ▸ Column, Index, Table and View at the caret ask for the window of the object there', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  const text = 'select id, label from crate;\n';
  const host = desktopEditor(text, text.indexOf('label') + 1, { consoleCatalog });
  try {
    for (const kind of ['column', 'index', 'table', 'view']) await host.commands['rocketbrain.sql.newAtCaret'](kind);
    assert.deepEqual(host.calls.filter(call => call[0] === 'rocketbrain.db.tree.newNamed').map(call => call[1]),
      ['column', 'index', 'table', 'view'].map(kind => ({ uri: 'file:///shelf.sql', schema: undefined, table: 'crate', kind })));
  } finally { host.dispose(); }
  const nothing = desktopEditor(text, 2, { consoleCatalog });
  try {
    await assert.rejects(nothing.commands['rocketbrain.sql.newAtCaret']('table'), /Put the caret on a table, view or column of the data source/u);
  } finally { nothing.dispose(); }
});

// DataGrip 2026.3 starts Refactor This with 1 Rename… at a table, view or column of a console, and its Rename window renames the
// object in the data source (docs/desktop-04760-console-rename.md).
test('Rename… at a table, view or column of the data source opens its Rename window, and Shift+F6 renames in the text elsewhere', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  const asked = [];
  for (const [text, word] of [['select id, label from crate;\n', 'crate'], ['select id, label from crate;\n', 'label'], ['select * from ab_view;\n', 'ab_view'], ['select id, label from crate;\n', 'select']]) {
    const host = desktopEditor(text, text.indexOf(word) + 1, { consoleCatalog });
    try {
      host.answers.push(0);
      await host.run();
      const [, list] = host.calls[0];
      if (word === 'select') assert.notEqual(list.rows[0].label, 'Rename…');
      else assert.deepEqual(list.rows[0], { label: 'Rename…', key: 'Shift+F6' });
      await host.commands['rocketbrain.sql.renameAtCaret']();
      asked.push(host.calls.at(-1));
    } finally { host.dispose(); }
  }
  const named = request => ['rocketbrain.db.tree.renameNamed', { uri: 'file:///shelf.sql', schema: undefined, ...request }];
  assert.deepEqual(asked, [named({ table: 'crate' }), named({ table: 'crate', column: 'label' }), named({ table: 'ab_view', view: true }), ['rocketbrain.refactoring.rename']]);
  // The Rename… rows of the DataGrip menus run the same command in every editor; outside SQL they rename as before.
  const other = desktopEditor('crate\n', 1, { consoleCatalog });
  try {
    other.editor.document.languageId = 'markdown';
    await other.commands['rocketbrain.sql.renameAtCaret']();
    assert.deepEqual(other.calls, [['rocketbrain.refactoring.rename']]);
  } finally { other.dispose(); }
});

// Edit ▸ Refactor ▸ Rename… of DataGrip 2026.3 is on at a table, column or view of the data source, at the alias of a table and at the name
// of a query in WITH, and off at a keyword, a number, a function or an empty line (docs/desktop-04770-refactor-rows.md).
test('the caret key of Rename… holds where a name can be changed', async () => {
  const consoleCatalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
  const seen = [];
  for (const [text, at] of [['select id, label from crate;\n', 23], ['select id, label from crate;\n', 8], ['select * from ab_view;\n', 16], ['select c.id from crate c;\n', 24],
    ['select c.id from crate c;\n', 7], ['with q as (select 1) select * from q;\n', 6], ['select id, label from crate;\n', 2], ['select 12;\n', 8], ['select count(*) from crate;\n', 9], ['\n', 0],
    ['with q as (select 1) select * from q;\n', 5], ['select c.id from crate c;\n', 6]]) {
    const host = desktopEditor(text, at, { consoleCatalog });
    try {
      await new Promise(resolve => setImmediate(resolve));
      seen.push(host.contexts['rocketbrain.sql.canRenameAtCaret'] === true);
    } finally { host.dispose(); }
  }
  assert.deepEqual(seen, [true, true, true, true, true, true, false, false, false, false, true, false]);
});

test('in a long text the place of the caret is looked at once it stops, in a short one at once', async () => {
  const query = 'select tray.total\nfrom (select 6 * 7 as total) tray;\n', KEY = 'rocketbrain.sql.subqueryAtCaret', inside = query.indexOf('select 6') + 3;
  const short = desktopEditor(query, 2); try { short.move(inside); assert.equal(short.contexts[KEY], true); } finally { short.dispose(); }
  const long = desktopEditor(query + '-- a line of a long package\n'.repeat(1500), 2);
  try {
    // The first texts were looked at when the editor came to the front; no key held down reads the text again.
    let reads = 0; const { document } = long.editor, { getText } = document; document.getText = () => { reads++; return getText(); }; long.shown.length = 0;
    for (let step = 0; step < 20; step++) long.move(step % 2 ? inside : 2);
    assert.deepEqual([long.shown, long.contexts[KEY]], [[], undefined]); const walked = reads;
    await new Promise(resolve => setTimeout(resolve, 250)); assert.equal(long.contexts[KEY], true, 'the place where it stopped'); assert.ok(reads - walked <= 6, 'one place is read');
    long.move(2);
  } finally { long.dispose(); }
  long.shown.length = 0; await new Promise(resolve => setTimeout(resolve, 200)); assert.deepEqual(long.shown, [], 'a closed window looks at nothing');
});
