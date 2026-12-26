'use strict';

// File Structure and Structure of SQL texts between the extension and the window: what the popup is given, what its answer does, which
// statements the outline has, and the popup itself in a browser (docs/desktop-04970-sql-structure.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const { test } = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');
const { fakeDocument, Position, Range } = require('./helpers/fake-document');
const { registerSqlStructure } = require('../src/db/sql-structure-vscode');

const TEXT = `create package shop_tools as
  max_rows constant number := 10;
  function price_of(item_id number) return number;
end;
/
select 1 from dual;
update shelf set id = 1;
create table shelf (id number primary key);
commit;
`;
const POPUP = 'rocketbrain.desktop.fileStructure', SHOWN = 'rocketbrain.desktop.sqlStructureShown';

function host(t, { text = TEXT, languageId = 'sql', file = '/p/x.pks', scheme = 'file', caret = 0, dialect = 'oracle', kept = {}, options, answers = [], ...more } = {}) {
  const document = Object.assign(fakeDocument(text, { languageId, path: file }), { fileName: file }); document.uri.scheme = scheme;
  const commands = new Map(), asked = [], opened = [], providers = [], store = new Map(Object.entries(kept)), listeners = [], state = { dialect };
  class Selection extends Range {}
  class DocumentSymbol { constructor(name, detail, kind, range, selectionRange) { assert.ok(name, 'a symbol has a name'); Object.assign(this, { name, detail, kind, range, selectionRange, children: [] }); } }
  const editor = { document, selection: { active: document.positionAt(caret) }, revealRange() {} };
  const vscode = { Position, Range, Selection, DocumentSymbol, SymbolKind: new Proxy({}, { get: (_, name) => name }), TextEditorRevealType: {}, Disposable: { from: (...items) => ({ dispose: () => items.forEach(item => item.dispose()) }) },
    window: { activeTextEditor: editor, visibleTextEditors: [editor], showTextDocument: async (own, { selection, preserveFocus }) => { opened.push([own.offsetAt(selection.start), preserveFocus]); } },
    languages: { registerDocumentSymbolProvider: (selector, provider) => { const item = { selector, provider }; providers.push(item); return { dispose: () => { providers.splice(providers.indexOf(item), 1); } }; } },
    commands: { registerCommand: (id, run) => { assert.ok(!commands.has(id), id); commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { asked.push([id, ...args]); return id === POPUP ? answers.shift() : id === 'vscode.executeDocumentSymbolProvider' ? [] : undefined; } } };
  const own = registerSqlStructure(vscode, () => options, { dialectOf: () => state.dialect, globalState: { get: key => store.get(key), update: async (key, value) => { store.set(key, value); } },
    onDidChange: listener => { listeners.push(listener); return { dispose() {} }; }, ...more });
  t.after(() => own.dispose());
  const symbols = async () => { const list = (found, depth = 0) => found.flatMap(item => [`${'  '.repeat(depth)}${item.kind} ${item.name}${item.detail && ` | ${item.detail}`}`, ...list(item.children, depth + 1)]); const found = await providers.at(-1).provider.provideDocumentSymbols(document); return found && list(found); };
  return { document, editor, commands, asked, opened, providers, store, state, symbols, vscode, popups: () => asked.filter(([id]) => id === POPUP).map(([, request]) => request), changed: () => listeners.forEach(listener => listener()),
    run: (id, ...args) => commands.get(`rocketbrain.${id}`)(...args) };
}

test('Ctrl+F12 shows the file name, four boxes with the first ticked, all rows with their box and the row at the caret; the answer is followed and kept', async t => {
  const h = host(t, { caret: TEXT.indexOf('item_id number') + 9, answers: [{ row: 7, boxes: [true, false, true, false] }, undefined, { boxes: [false, true, false, false] }] });
  await h.run('sql.fileStructure');
  const [request] = h.popups();
  assert.deepEqual([request.title, request.isSearched, request.selected], ['x.pks', true, 3]);
  assert.deepEqual(request.boxes, [{ label: 'DDL statements (Ctrl+D)', key: 'd', checked: true }, { label: 'DML statements (Ctrl+M)', key: 'm', checked: false },
    { label: 'Select statements (Ctrl+S)', key: 's', checked: false }, { label: 'Other (Ctrl+O)', key: 'o', checked: false }]);
  assert.deepEqual(request.rows, [{ depth: 0, label: 'shop_tools', icon: 'package', box: 0 }, { depth: 1, label: 'max_rows', icon: 'variable', detail: 'number' }, { depth: 1, label: 'price_of(number): number', icon: 'function' },
    { depth: 2, label: 'return number', icon: 'return', detail: 'number' }, { depth: 0, label: 'select 1 from dual', icon: 'statement', box: 2 }, { depth: 0, label: 'update shelf set id = 1', icon: 'statement', box: 1 },
    { depth: 0, label: 'shelf', icon: 'table', box: 0 }, { depth: 1, label: 'id', icon: 'key', detail: 'number' }, { depth: 0, label: 'commit', icon: 'statement', box: 3 }]);
  assert.deepEqual(h.opened, [[TEXT.indexOf('id number primary'), false]], 'the caret goes to the name');
  // The boxes stay as they were left, and Escape goes nowhere.
  h.editor.selection.active = h.document.positionAt(TEXT.indexOf('select 1') + 3);
  await h.run('files.fileStructure');
  assert.deepEqual([h.popups()[1].boxes.map(box => box.checked), h.popups()[1].selected], [[true, false, true, false], 4], 'the other command shows the same');
  await h.run('sql.fileStructure'); await h.run('sql.fileStructure');
  assert.deepEqual(h.popups()[3].boxes.map(box => box.checked), [false, true, false, false], 'also when nothing was chosen');
  assert.equal(h.opened.length, 1);
  assert.deepEqual(h.store.get('rocketbrain.sql.fileStructure.shown'), { ddl: false, dml: true, select: false, other: false });
  assert.deepEqual(host(t, { kept: Object.fromEntries(h.store) }).run('sql.structure.show'), { ddl: true, dml: true, select: true, other: true }, 'the Structure window has a choice of its own');
});

test('an answer for a text that has changed since goes nowhere', async t => {
  const h = host(t, { answers: [{ row: 0, boxes: [true, true, true, true] }] }), execute = h.vscode.commands.executeCommand;
  h.vscode.commands.executeCommand = async (id, ...args) => { const answer = await execute(id, ...args); if (id === POPUP) h.document.set('select 2;'); return answer; };
  await h.run('sql.fileStructure'); assert.deepEqual(h.opened, []);
});

test('the structure of a file that is no longer in front when it is read does not open over the next one', async t => {
  const h = host(t), asked = h.run('sql.fileStructure'); h.vscode.window.activeTextEditor = { document: fakeDocument('select 1;', { languageId: 'sql', path: '/p/y.sql' }) };
  await asked; assert.deepEqual(h.popups(), []);
});

test('the dialect: that of the document, of its language, of its file, else generic SQL, and DELIMITER means MySQL', async t => {
  const labels = async more => { const h = host(t, { dialect: null, ...more }); await h.run('files.fileStructure'); return h.popups()[0].rows.filter(row => !row.depth && row.box === 0).map(row => row.label); };
  assert.deepEqual(await labels({}), ['shelf'], 'without a dialect no package is known');
  assert.deepEqual(await labels({ dialect: 'Oracle' }), ['shop_tools', 'shelf']);
  assert.deepEqual(await labels({ languageId: 'rocketbrain-sqlite', text: 'create table [a b] (id integer);' }), ['a b']);
  assert.deepEqual(await labels({ text: 'delimiter $$\ncreate procedure p(in a int) begin select 1; end$$' }), ['p(int)']);
  assert.deepEqual(await labels({ scheme: 'rocketbrain-object-source', options: { dialect: 'mysql', sqlMode: ['ANSI_QUOTES'] }, text: 'create procedure "p"(a int) begin whatever it is; select 1; end' }), ['p(int)'], 'the text of an object is one definition');
});

test('every other file goes to the popup of files', async t => {
  const h = host(t, { languageId: 'json', file: '/p/a.json', text: '{"a": 1}' }); await h.run('files.fileStructure');
  assert.deepEqual(h.popups(), [{ title: 'a.json', rows: [{ depth: 0, label: 'a', icon: 'value', detail: '1' }], selected: 0 }]);
});

test('Structure has the statements that Show in its View Options leaves on, in all SQL languages, and what is chosen stays', async t => {
  const h = host(t);
  assert.deepEqual(h.providers[0].selector, ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'].map(language => ({ language })));
  assert.deepEqual(await h.symbols(), ['Module shop_tools', '  Variable max_rows | number', '  Function price_of(number): number', '    TypeParameter return number | number', 'Operator select 1 from dual', 'Operator update shelf set id = 1',
    'Class shelf', '  Key id | number', 'Operator commit']);
  await flush(); assert.deepEqual(h.asked, [[SHOWN, { ddl: true, dml: true, select: true, other: true }]], 'the window learns what is shown');
  const [before] = h.providers, chosen = { ddl: false, dml: true, select: true, other: false };
  assert.deepEqual(h.run('sql.structure.show', chosen), chosen);
  assert.deepEqual([h.providers.length, h.providers[0] === before], [1, false], 'another provider makes Code OSS ask again');
  assert.deepEqual(await h.symbols(), ['Operator select 1 from dual', 'Operator update shelf set id = 1']);
  assert.deepEqual(h.run('sql.structure.show', { ddl: 'yes' }), chosen, 'nothing else is taken');
  const again = host(t, { kept: Object.fromEntries(h.store) }); await flush();
  assert.deepEqual(again.asked, [[SHOWN, chosen]]); assert.deepEqual(await again.symbols(), ['Operator select 1 from dual', 'Operator update shelf set id = 1']);
});

test('a file that gets another dialect gets another outline, and only then', async t => {
  const h = host(t, { dialect: 'generic' }), [first] = h.providers;
  assert.equal((await h.symbols()).includes('Module shop_tools'), false);
  h.changed(); assert.equal(h.providers[0], first);
  h.state.dialect = 'Oracle'; h.changed(); assert.notEqual(h.providers[0], first);
  assert.equal((await h.symbols())[0], 'Module shop_tools');
});

test('a long text is read in turns and dropped when it changes or nobody waits for it any more', async t => {
  const h = host(t, { text: 'insert into people (id, name) values (1, \'one\'), (2, \'two\');\n'.repeat(30000), dialect: 'mysql' }), { provider } = h.providers[0];
  let turns = 0, isDone = false; const count = () => { if (isDone) return; turns++; setImmediate(count); }; setImmediate(count);
  const token = { isCancellationRequested: false }, answer = provider.provideDocumentSymbols(h.document, token); await flush(); token.isCancellationRequested = true;
  assert.equal(await answer, undefined);
  const late = provider.provideDocumentSymbols(h.document, {}); await flush(); h.document.set('select 1;'); assert.equal(await late, undefined); isDone = true; assert.ok(turns > 2);
  assert.deepEqual(await h.symbols(), ['Operator select 1']);
});

test('Alt+Down and Alt+Up go to the routines of a package', async t => {
  const h = host(t, { text: 'create package body p as\n  procedure a is begin null; end;\n  function b return number is begin return 1; end;\nend;\n' });
  const at = () => { const { start } = h.editor.selection; return h.document.getText().slice(h.document.offsetAt(start)).slice(0, 1); };
  for (const [direction, name] of [['next', 'a'], ['next', 'b'], ['previous', 'a']]) { assert.equal(await h.run(`sql.${direction}Routine`), true); assert.equal(at(), name); h.editor.selection.active = h.editor.selection.start; }
  assert.equal(await h.run('sql.previousRoutine'), false);
});

// ---- The popup in a browser

const runtime = browserRuntime(), options = { skip: runtime.skip }, css = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
async function page(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 760 } }), errors = []; tab.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await tab.setContent(`<!doctype html><style>${css}body{margin:0;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench" style="height:760px"><textarea id="editor"></textarea></div>`);
  await tab.addScriptTag({ content: await workbenchBundle("export { showFileStructure } from './rocketbrainTreeSearch';") });
  await tab.evaluate(() => {
    window.show = request => { window.answer = 'waiting'; const from = performance.now(); made.showFileStructure(document.querySelector('.monaco-workbench'), request, answer => { window.answer = answer ?? 'nothing'; }, () => document.getElementById('editor').focus());
      document.querySelector('.rb-file-structure').getBoundingClientRect(); return performance.now() - from; };
    window.lines = () => [...document.querySelectorAll('.rb-file-structure [role=treeitem]')];
  });
  return tab;
}
const requestOf = async (t, more) => { const h = host(t, more); await h.run('sql.fileStructure'); return h.popups()[0]; };

test('the popup: two boxes in a line as they were seen, and the rows below them', options, async t => {
  const tab = await page(t); await tab.evaluate(request => show(request), await requestOf(t, { caret: TEXT.indexOf('item_id number') + 9 }));
  const seen = await tab.evaluate(() => {
    const popup = document.querySelector('.rb-file-structure'), frame = popup.getBoundingClientRect(), place = element => { const box = element.getBoundingClientRect(); return [Math.round(box.left - frame.left), Math.round(box.top + box.height / 2 - frame.top)]; };
    return { size: [frame.width, frame.height], labels: [...popup.querySelectorAll('label')].map(label => [label.textContent, ...place(label)]), rows: lines().map(line => `${line.getAttribute('aria-selected') === 'true' ? '>' : ''}${line.textContent}`),
      first: place(lines()[0])[1], step: place(lines()[1])[1] - place(lines()[0])[1], icons: lines().map(line => line.querySelector('[data-icon]').dataset.icon) };
  });
  assert.deepEqual(seen.size, [540, 539]);
  // From the picture: the lines of the boxes at 52 and 76, the second column at 184, the first row at 105, 24 from row to row.
  assert.deepEqual(seen.labels.map(([label]) => label), ['DDL statements (Ctrl+D)', 'DML statements (Ctrl+M)', 'Select statements (Ctrl+S)', 'Other (Ctrl+O)']);
  for (const [at, [left, top]] of [[14, 52], [184, 52], [14, 76], [184, 76]].entries()) assert.ok(Math.abs(seen.labels[at][1] - left) <= 3 && Math.abs(seen.labels[at][2] - top) <= 4, String(seen.labels[at]));
  assert.ok(Math.abs(seen.first - 105) <= 4, String(seen.first)); assert.equal(seen.step, 24);
  assert.deepEqual(seen.rows, ['shop_tools', 'Vmax_rowsnumber', 'Fprice_of(number): number', '>\u03b1return numbernumber', 'shelf', 'idnumber']);
  assert.deepEqual(seen.icons, ['package', 'variable', 'function', 'return', 'table', 'key']);
  // The letters of the boxes with Ctrl, which reach no other key, and a click on a box.
  await tab.keyboard.press('Control+s'); await tab.keyboard.press('Control+o'); await tab.keyboard.press('Control+d');
  assert.deepEqual(await tab.evaluate(() => lines().map(line => `${line.getAttribute('aria-selected') === 'true' ? '>' : ''}${line.textContent}`)), ['>\u21d0select 1 from dual', '\u21d0commit']);
  await tab.click('label:has-text("DML statements")');
  assert.deepEqual(await tab.evaluate(() => [lines().length, !!document.activeElement.closest('.rb-file-structure')]), [3, true]);
  await tab.keyboard.press('End'); await tab.keyboard.press('Enter');
  assert.deepEqual(await tab.evaluate(() => [answer, document.querySelector('.rb-file-structure')]), [{ row: 8, boxes: [false, true, true, true] }, null]);
});

test('letters narrow the rows to those that fit and what holds them; Escape ends that first, then the popup', options, async t => {
  const tab = await page(t), request = await requestOf(t), rows = () => tab.evaluate(() => [document.querySelector('.rb-file-structure').firstChild.textContent, ...lines().map(line => `${line.getAttribute('aria-selected') === 'true' ? '>' : ''}${line.textContent}`)]);
  await tab.evaluate(request => show(request), request); await tab.keyboard.type('ret');
  assert.deepEqual(await rows(), ['ret', 'shop_tools', 'Fprice_of(number): number', '>\u03b1return numbernumber']);
  await tab.keyboard.type('x'); assert.deepEqual(await rows(), ['retx']); await tab.keyboard.press('Enter'); assert.equal(await tab.evaluate(() => answer), 'waiting', 'nothing is chosen where nothing is shown');
  await tab.keyboard.press('Backspace'); await tab.keyboard.press('Escape');
  assert.deepEqual(await rows(), ['x.pks', 'shop_tools', 'Vmax_rowsnumber', 'Fprice_of(number): number', '>\u03b1return numbernumber', 'shelf', 'idnumber']);
  await tab.keyboard.press('Escape'); assert.deepEqual(await tab.evaluate(() => [answer, document.activeElement.id]), ['nothing', 'editor']);
  await tab.evaluate(request => show(request), request); await tab.keyboard.press('Control+m'); await tab.keyboard.press('Escape');
  assert.deepEqual(await tab.evaluate(() => [answer, document.activeElement.id]), [{ boxes: [true, true, false, false] }, 'editor'], 'a changed box is told');
});

test('Korean letters narrow the rows while they are put together, also after a click on a row, and keys of that time belong to them', options, async t => {
  const tab = await page(t), keys = await tab.context().newCDPSession(tab), seen = () => tab.evaluate(() => [document.querySelector('.rb-file-structure').firstChild.textContent, ...lines().map(line => line.textContent)]);
  await tab.evaluate(request => show(request), await requestOf(t, { text: 'create table 주문 (번호 int);\ncreate table 재고 (번호 int);\ncreate table lot (id int);', dialect: 'mysql' }));
  await tab.click('.rb-file-structure [role=treeitem]:has-text("lot")');
  await keys.send('Input.imeSetComposition', { text: '재', selectionStart: 1, selectionEnd: 1 }); assert.deepEqual(await seen(), ['재', '재고']);
  // Escape ends the letter that is being put together, not the search and not the popup.
  await tab.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))); assert.deepEqual(await seen(), ['재', '재고']);
  await keys.send('Input.insertText', { text: '재고' }); assert.deepEqual(await seen(), ['재고', '재고']);
  await tab.keyboard.press('Escape'); assert.deepEqual(await seen(), ['x.pks', '주문', '번호int', '재고', '번호int', 'lot', 'idint']);
  await tab.keyboard.press('Space'); assert.equal((await seen())[0], 'x.pks', 'a blank is no beginning');
  await tab.keyboard.press('Enter'); assert.deepEqual(await tab.evaluate(() => answer.row), 2);
});

test('a row is opened and closed as fast as one likes, and a double click beside its arrow goes to it', options, async t => {
  const tab = await page(t), request = await requestOf(t); await tab.evaluate(request => show(request), request);
  const count = () => tab.evaluate(() => document.querySelector('.rb-file-structure') && lines().length), before = await count();
  await tab.addStyleTag({ content: '.codicon { height: 16px; }' }); await tab.dblclick('.rb-file-structure .codicon-chevron-down'); assert.equal(await count(), before);
  await tab.dblclick('.rb-file-structure [role=treeitem]:has-text("shelf")'); assert.deepEqual([await count(), await tab.evaluate(() => answer.row)], [null, 6]);
});

test('a list longer than the popup stays where it is when a row in sight is chosen', options, async t => {
  const tab = await page(t), text = Array.from({ length: 60 }, (_, at) => `create view lot_${at} as select 1;`).join('\n'); await tab.evaluate(request => show(request), await requestOf(t, { text, dialect: 'mysql' }));
  const tree = '.rb-file-structure [role=tree]', top = () => tab.evaluate(tree => document.querySelector(tree).scrollTop, tree), chosen = () => tab.evaluate(() => lines().find(line => line.getAttribute('aria-selected') === 'true').textContent);
  await tab.evaluate(tree => { document.querySelector(tree).scrollTop = 480; }, tree); const row = await tab.locator('.rb-file-structure [role=treeitem]:has-text("lot_30")').boundingBox(), x = row.x + 100, y = row.y + 12;
  await tab.mouse.click(x, y); assert.deepEqual([await top(), await chosen()], [480, 'lot_30']);
  await tab.keyboard.press('ArrowUp'); assert.deepEqual([await top(), await chosen()], [480, 'lot_29']);
  await tab.mouse.dblclick(x, y); assert.equal(await tab.evaluate(() => answer.row), 30, 'both strokes of a double click meet the same row');
});

test('a package of 5,000 lines opens at once, and 20,000 rows are drawn as far as they are in sight', options, async t => {
  const routine = at => `  function price_${at}(item_id number) return number is\n    result number;\n  begin\n${'    result := nvl(result, 0) + 1;\n'.repeat(14)}    return result;\n  end price_${at};\n\n`;
  const text = `create or replace package body shop_tools as\n${Array.from({ length: 250 }, (_, at) => routine(at)).join('')}end shop_tools;\n/\n`; assert.ok(text.split('\n').length > 5000);
  const from = performance.now(), request = await requestOf(t, { text, caret: text.indexOf('price_200(') + 3 }), read = performance.now() - from, tab = await page(t), drawn = await tab.evaluate(request => show(request), request);
  assert.deepEqual([request.rows.length, request.rows[request.selected].label], [501, 'price_200(number): number']); assert.ok(read < 1000 && drawn < 500, `${read} ms, ${drawn} ms`); t.diagnostic(`read ${Math.round(read)} ms, drawn ${Math.round(drawn)} ms`);
  const seen = () => tab.evaluate(() => { const tree = document.querySelector('.rb-file-structure [role=tree]').getBoundingClientRect(), line = lines().find(item => item.getAttribute('aria-selected') === 'true'), box = line?.getBoundingClientRect();
    return [line?.querySelector('span:nth-child(3)').textContent, !!box && box.top >= tree.top && box.bottom <= tree.bottom, lines().length < 80]; });
  assert.deepEqual(await seen(), ['price_200(number): number', true, true]);
  await tab.keyboard.press('ArrowDown'); assert.deepEqual(await seen(), ['price_201(number): number', true, true]);
  await tab.keyboard.press('End'); assert.deepEqual(await seen(), ['price_249(number): number', true, true]);
  await tab.keyboard.press('Home'); assert.deepEqual(await seen(), ['shop_tools', true, true]);
  await tab.keyboard.press('PageDown'); const [paged] = await seen(); assert.match(paged, /^price_1\d\(/u); assert.deepEqual((await seen()).slice(1), [true, true]);
  await tab.keyboard.press('PageUp'); assert.deepEqual(await seen(), ['shop_tools', true, true]); await tab.keyboard.press('PageUp'); assert.deepEqual(await seen(), ['shop_tools', true, true]);
  // The wheel draws the lines that come into sight.
  await tab.evaluate(() => { document.querySelector('.rb-file-structure [role=tree]').scrollTop = 3000; }); await tab.waitForFunction(() => lines().some(line => line.textContent.includes('price_124(')));
  await tab.keyboard.type('price_7'); assert.equal(await tab.evaluate(() => lines().length), 12); await tab.keyboard.press('Escape'); await tab.keyboard.press('Escape');
  const many = await tab.evaluate(() => { const rows = Array.from({ length: 20000 }, (_, at) => ({ depth: 0, label: `insert ${at}`, icon: 'statement', box: 0 })); return show({ title: 'dump.sql', boxes: [{ label: 'DML', key: 'm', checked: true }], rows, selected: 15000 }); });
  assert.ok(many < 1000, `${many} ms`); assert.deepEqual(await seen(), ['insert 15000', true, true]);
});
