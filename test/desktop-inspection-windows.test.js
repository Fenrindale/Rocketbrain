'use strict';

// Inspect Code… in the workbench: the windows that ask for a scope, a name and a folder, and the results in the Problems tool window
// (desktop/workbench/rocketbrainInspectionRuns.ts, rocketbrainInspectionResults.ts and rocketbrainInspectionConnect.ts). The extension is
// stood in for by the answers below.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { findBundle, openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const load = async () => { const made = { exports: {} }; Function('module', 'exports', await findBundle({ format: 'cjs', platform: 'node' }))(made, made.exports); return made.exports; };
const wait = async (read, want, label) => { let seen; for (let turn = 0; turn < 150; turn++) { seen = await read(); try { assert.deepEqual(seen, want); return; } catch { await new Promise(done => setTimeout(done, 20)); } } assert.deepEqual(seen, want, label); };

const folder = '/work/ps-tests/src/main/java/shop', shelf = `file://${folder}/Shelf.java`, notes = 'file:///work/ps-tests/notes/data.json';
const text = ['package shop;', '', 'import java.util.List;', '', 'public class Shelf {', '    int kept[];', '', '    void put(int left[]) {', '        int right[] = left;', '    }', '', '    int one;', '    int two;', '    int three;', '    int four;', '    int five;', '', '    static class Box {', '        int inner;', '    }', '}', ''].join('\n');
const at = (line, column, length) => ({ line, column, endLine: line, endColumn: column + length });
const words = { ERROR: ['error', 'errors'], WARNING: ['warning', 'warnings'], 'WEAK WARNING': ['weak warning', 'weak warnings'] };
const array = (number, place, name, owner, quiet) => ({ number, id: 'CStyleArrayDeclaration', level: 'WARNING', message: `C-style array declaration of '${name}'`, owner, ...place, fixes: ['Replace with Java-style declaration'], quiet: [quiet, 'class'] });
const inspections = { Annotator: { name: 'Annotator', group: 'General', help: 'Reports errors.' }, CStyleArrayDeclaration: { name: 'C-style array declaration', group: 'Java > Code style issues', help: 'Reports brackets behind a name.' },
  unused: { name: 'Unused declaration', group: 'Java > Declaration redundancy', help: 'Reports what nothing uses.' }, UNUSED_IMPORT: { name: 'Unused import', group: 'Java > Imports', help: 'Reports imports nothing needs.' } };
const report = (more = {}) => ({ id: '1', title: "Inspections on Project 'shop'", project: 'shop', profile: 'Project Default', words, inspections,
  files: [{ uri: shelf, name: 'Shelf.java', path: 'D:\\p\\Shelf.java', module: 'app', folder: 'src/main/java/shop', package: 'shop',
    owners: [{ kind: 'class', access: 'public', label: 'Shelf', ...at(5, 14, 5) }, { up: 0, kind: 'field', access: 'package', label: 'kept', ...at(6, 9, 4) }, { up: 0, kind: 'method', access: 'package', label: 'put(int[])', ...at(8, 10, 3) },
      { up: 0, kind: 'class', access: 'package', isStatic: true, label: 'Box', ...at(18, 18, 3) }, { up: 3, kind: 'field', access: 'package', label: 'inner', ...at(19, 13, 5) }],
    problems: [{ number: 1, id: 'UNUSED_IMPORT', level: 'WARNING', message: 'Unused import statement', ...at(3, 1, 22), fixes: ['Delete unused import'] }, array(2, at(6, 9, 6), 'kept', 1, 'field'),
      { number: 3, id: 'unused', level: 'WARNING', message: "Field 'kept' is never used", owner: 1, isMember: true, ...at(6, 9, 4), quiet: ['field', 'class'] }, array(4, at(8, 18, 6), 'left', 2, 'method'), array(5, at(9, 13, 7), 'right', 2, 'method'),
      { number: 6, id: 'unused', level: 'WARNING', message: "Parameter 'left' is never used", owner: 2, ...at(8, 18, 4), quiet: ['method', 'class'] }, { number: 7, id: 'unused', level: 'WEAK WARNING', message: "Field 'inner' is never used", owner: 4, isMember: true, ...at(19, 13, 5), quiet: ['field', 'class'] }] },
  { uri: notes, name: 'data.json', path: 'D:\\p\\data.json', module: 'app', folder: 'notes', owners: [], problems: [{ number: 8, id: 'Annotator', level: 'ERROR', message: 'Value expected', ...at(1, 7, 1) }] }], ...more });
const flat = (rows, level = 0) => rows.flatMap(row => [`${'  '.repeat(level)}${row.text}${[row.detail, ...(row.parts ?? []).map(part => part.text)].filter(Boolean).map(item => ` ${item}`).join('')}${/rb-ir-out/.test(row.className ?? '') ? ' (out)' : ''}`, ...flat(row.rows ?? [], level + 1)]);
const look = { directory: false, severity: false, filter: true, width: .5 };

test('the problems stand below their inspection and class, or by module and severity', async () => {
  const { inspectedRows, readInspectedLook, inspectedNames } = await load(), rows = (more, gone, excluded, of = report()) => flat(inspectedRows(of, { ...look, ...more }, gone, excluded));
  assert.deepEqual(rows(), ["Inspection Results 'Project Default' profile (8 items)", '  General 1 error', '    Annotator 1 error', '      data.json 1 error', '        Value expected',
    '  Java 6 warnings 1 weak warning', '    Code style issues 3 warnings', '      C-style array declaration 3 warnings', '        Shelf 3 warnings', "          C-style array declaration of 'kept'", "          C-style array declaration of 'left'", "          C-style array declaration of 'right'",
    '    Declaration redundancy 2 warnings 1 weak warning', '      Unused declaration 2 warnings 1 weak warning', '        Shelf 2 warnings 1 weak warning', '          Box 1 weak warning', '            inner', '          kept', '          put(int[]) 1 warning', "            Parameter 'left' is never used",
    '    Imports 1 warning', '      Unused import 1 warning', '        Shelf.java 1 warning', '          Unused import statement']);
  const severe = rows({ severity: true }); assert.deepEqual(severe.filter(row => /^ {2}\S/u.test(row)), ['  Error 1 error', '  Warning 6 warnings', '  Weak Warning 1 weak warning']); assert.equal(severe[2], '    General 1 error');
  assert.deepEqual(rows({ directory: true }).slice(2, 7), ['    Annotator 1 error', '      app 1 error', '        notes 1 error', '          data.json 1 error', '            Value expected']);
  // What is fixed or excluded goes, or stays struck through when nothing is filtered.
  const gone = rows({}, new Set([2, 4]), new Set([5])); assert.ok(!gone.some(row => /style/u.test(row))); assert.equal(gone[0], "Inspection Results 'Project Default' profile (5 items)");
  const kept = rows({ filter: false }, new Set([2]), new Set([5])); assert.deepEqual(kept.filter(row => /C-style/u.test(row)), ['      C-style array declaration 1 warning', "          C-style array declaration of 'kept' (out)", "          C-style array declaration of 'left'", "          C-style array declaration of 'right' (out)"]);
  const one = report(), only = { ...one, only: 'CStyleArrayDeclaration', profile: 'C-style array declaration', files: [{ ...one.files[0], problems: one.files[0].problems.filter(item => item.id === 'CStyleArrayDeclaration') }] };
  assert.deepEqual(rows({}, undefined, undefined, only).slice(0, 2), ["'C-style array declaration' profile 3 warnings", '  Shelf 3 warnings'], 'one inspection has no groups');
  assert.deepEqual([readInspectedLook('{"severity":true,"width":7}'), readInspectedLook('nonsense'), readInspectedLook(null)], [{ ...look, severity: true }, look, look]);
  const names = ['Unused import', 'Redundant cast', 'JavaFX unused imports', 'Constant values'].map((name, id) => ({ id: String(id), name, group: 'Java', help: 'x' })), found = words => inspectedNames(names, words).map(row => row.name);
  assert.deepEqual([found('unus'), found('cast red')], [['Unused import', 'JavaFX unused imports'], ['Redundant cast']]);
});

async function withResults(work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    await openFind(page, { files: { 'src/main/java/shop/Shelf.java': text, 'notes/data.json': '{"a": }' }, width: 1303, height: 900 });
    await page.evaluate(() => {
      const root = document.querySelector('.monaco-workbench'), own = document.querySelector('.part'), store = window.store = new Map(); window.acts = [];
      const part = own.cloneNode(true); own.hidden = true; own.style.display = 'none'; part.id = 'problems'; part.style.height = '620px'; part.querySelector('.title-label').textContent = 'Problems'; part.querySelectorAll('.rb-terminal-tabs').forEach(item => item.remove());
      part.querySelector('.pane-body').innerHTML = '<div class="markers-panel"><div class="old-tree" tabindex="0">old</div></div>'; root.append(part);
      const listen = () => ({ dispose() {} }), view = { filters: { activeFile: true, showErrors: true, showWarnings: true, showInfos: true, onDidChange: listen }, element: part.querySelector('.pane'), markerService: { read: () => [], onMarkerChanged: listen } };
      const commands = {}, run = async (command, ...args) => {
        if (commands[command]) return commands[command](...args);
        if (command === 'rocketbrain.java.inspections.act') { acts.push(args[0]); const answer = window.answer?.[args[0].do]; return typeof answer === 'function' ? answer(args[0]) : answer; }
        if (command === 'rocketbrain.desktop.usualFileType') return /\.(?:sql|pks)$/u.test(args[0]) ? 'sql' : 'plaintext';
        acts.push(['run', command, ...args]); return window.ran?.(command, ...args);
      };
      let made; const refresh = window.refresh = () => finding.updateProblemsHeader(part.querySelector('.rb-tool-header-options'), view, { run, ...window.late ? {} : { extra: made.extra } });
      made = finding.connectInspections({ root, mode: () => window.mode, run, say: error => acts.push(['say', String(error?.message ?? error)]), copy() {}, read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value),
        menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = finding.showRecordedMenu(root, point, label, entries); }, command: (id, action) => { commands[id] = action; return { dispose() { delete commands[id]; } }; }, changed: refresh, show: async () => { acts.push(['show']); refresh(); },
        preview: box => window.find.preview(box), open: async (place, stay) => { acts.push(['open', place.uri.split('/').at(-1), place.line, place.column, stay]); return window.pane; }, editor: () => acts.push(['editor']),
        dialogs: { root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: previous => previous?.focus() } });
      window.act = (name, ...args) => run(`rocketbrain.desktop.inspections.${name}`, ...args); refresh();
    });
    const rows = () => page.$$eval('.rb-ir .rb-gitw-row', list => list.map(row => `${'  '.repeat(Number(row.getAttribute('aria-level')) - 1)}${row.getAttribute('aria-expanded') === 'false' ? '+ ' : ''}${[...row.querySelectorAll('.rb-gitw-text, .rb-gitw-detail')].map(item => item.textContent).join(' ')}${row.classList.contains('rb-ir-out') ? ' (out)' : ''}${row.getAttribute('aria-selected') === 'true' ? ' *' : ''}`));
    await work({
      page, rows, act: (...args) => page.evaluate(args => window.act(...args), args), acts: () => page.evaluate(() => JSON.parse(JSON.stringify(window.acts.splice(0)))),
      tabs: () => page.$$eval('#problems .rb-problems-tab', list => list.map(tab => `${tab.getAttribute('aria-label')}${tab.getAttribute('aria-selected') === 'true' ? ' *' : ''}`)),
      row: name => page.locator(`.rb-ir .rb-gitw-row:has(:text-is("${name}"))`).first(), button: name => page.locator('.rb-ir').getByRole('button', { name, exact: true }), pick: title => page.locator('.rb-tool-window-context-item', { hasText: title }).first().click(),
      menu: () => page.$$eval('.rb-tool-window-context-menu > *', items => items.map(item => `${item.disabled || item.getAttribute('aria-disabled') === 'true' ? '(off) ' : ''}${(item.querySelector('[role=menuitem]') ?? item).textContent.trim() || '-'}`)), closeMenu: () => page.evaluate(() => window.closeMenu?.()),
      head: () => page.$eval('.rb-ir-head', head => head.hidden ? [] : [...head.children].map(item => item.textContent)), words: () => page.$$eval('.rb-ir-words:not([hidden]) > *', list => list.map(item => item.textContent)),
      code: () => page.$$eval('.rb-ir-code:not([hidden]) :is(.rb-fd-there, .rb-fd-here)', list => list.map(item => item.textContent)), lines: () => page.$$eval('.rb-ir-code:not([hidden]) > div > div:not([hidden])', list => list.map(line => Number.parseInt(line.textContent, 10))),
      start: (...args) => page.evaluate(args => { window.told = window.act(...args); }, args), told: () => page.evaluate(() => window.told), shot: name => process.env.RB_PD_SHOTS && page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }),
    });
    assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}

test('the results open as a tab of Problems, and closing it gives the window back', browser, () => withResults(async ({ page, act, acts, rows, tabs, row, words }) => {
  const tab = index => page.locator('#problems .rb-problems-tab').nth(index), focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label')), behind = () => page.$eval('#problems .markers-panel', item => getComputedStyle(item).opacity);
  assert.deepEqual(await tabs(), ['File *', 'Project Errors']); await page.evaluate(() => { window.late = true; refresh(); }); assert.deepEqual(await tabs(), ['File *', 'Project Errors']); await page.evaluate(() => { window.late = false; }); await act('show', report());
  assert.deepEqual(await tabs(), ['File', 'Project Errors', "Inspections on Project 'shop' *"]); assert.deepEqual(await rows(), ["Inspection Results 'Project Default' profile (8 items) *", '  + General 1 error', '  + Java 6 warnings 1 weak warning'], 'only the first row is open'); assert.deepEqual(await words(), ['Choose an inspection to see what it found.']);
  assert.equal(await focused(), 'Found problems'); assert.equal(await behind(), '0'); await page.evaluate(() => document.querySelector('.old-tree').focus()); assert.equal(await focused(), 'Found problems', 'the tree behind passes the focus on');
  await act('show', report({ id: '2' })); await row('Java').click(); await page.keyboard.press('ArrowRight'); assert.equal((await tabs()).length, 4); await act('show', report({ id: '1', title: 'Again' })); assert.deepEqual(await tabs(), ['File', 'Project Errors', 'Again *', "Inspections on Project 'shop'"], 'a run that is repeated keeps its tab');
  await tab(3).click(); assert.equal((await rows())[3], '    + Code style issues 3 warnings', 'each tab keeps its open rows'); assert.ok((await rows())[2].endsWith(' *'));
  await tab(0).click(); assert.deepEqual((await tabs())[0], 'File *'); assert.equal(await page.$('.rb-ir'), null); assert.equal(await behind(), '1');
  await tab(2).click(); await acts(); await page.getByRole('button', { name: 'Close Again' }).click(); assert.deepEqual(await acts(), [{ do: 'close', id: '1' }]); assert.deepEqual(await tabs(), ['File', 'Project Errors', "Inspections on Project 'shop' *"]);
  await page.evaluate(() => { window.mode = 'database'; }); await act('show', report({ id: '3' })); assert.equal((await tabs()).length, 4, 'Database mode has the same results');
}));

test('problems of SQL are kept quiet for the file or the statement, also beside those of Java', browser, () => withResults(async ({ page, act, acts, row, rows, button, menu, closeMenu, pick }) => {
  const script = { uri: 'file:///work/ps-tests/sql/shop.pks', name: 'shop.pks', path: 'D:\\p\\shop.pks', module: 'app', folder: 'sql', owners: [], problems: [
    { number: 21, id: 'SqlDialectInspection', level: 'WARNING', message: 'No dialect', ...at(1, 1, 6), quiet: ['file'] }, { number: 22, id: 'SqlNoDataSourceInspection', level: 'WARNING', message: 'No source', ...at(1, 1, 6), quiet: ['file', 'statement'] },
    { number: 23, id: 'unused', level: 'WARNING', message: 'Not used', ...at(1, 1, 6), quiet: ['file', 'statement'] }, { number: 24, id: 'Annotator', level: 'ERROR', message: 'Not closed', ...at(1, 1, 6) }] };
  const all = report(); all.files.push(script); Object.assign(all.inspections, { SqlDialectInspection: { name: 'SQL dialect detection', group: 'SQL', language: 'SQL', help: 'x' }, SqlNoDataSourceInspection: { name: 'No data sources configured', group: 'SQL', language: 'SQL', help: 'x' } });
  await page.evaluate(() => { window.answer = { places: {}, suppress: ({ problems }) => ({ done: problems }) }; }); await act('show', all); await button('Expand All').click(); const quiet = async name => { await row(name).click({ button: 'right' }); const list = (await menu()).filter(item => /^Suppress/u.test(item)); await closeMenu(); return list; };
  assert.deepEqual([await quiet('No dialect'), await quiet('No source'), await quiet('Not closed')], [['Suppress for file'], ['Suppress for file', 'Suppress for statement'], []]);
  assert.deepEqual(await quiet('Unused declaration'), ['Suppress for member', 'Suppress for class', 'Suppress for file', 'Suppress for statement', 'Suppress all inspections for class']); await acts();
  for (const [title, where, problems] of [['Suppress for statement', 'statement', [23]], ['Suppress for class', 'class', [3, 6, 7]]]) { await row('Unused declaration').click({ button: 'right' }); await pick(title); await wait(async () => (await acts()).filter(item => item.do === 'suppress'), [{ do: 'suppress', id: '1', problems, where }]); }
  assert.ok(!(await rows()).some(item => /Unused declaration/u.test(item))); await row('No source').click(); await page.locator('.rb-ir-head button', { hasText: 'Suppress' }).click(); assert.deepEqual(await menu(), ['Suppress for file', 'Suppress for statement']); await pick('Suppress for file');
  await wait(async () => (await rows()).some(item => item.includes('No source')), false);
  // Its uses are those of an SQL name, unless its editor says that it is another text.
  await row('No dialect').click(); await acts(); await page.keyboard.press('Alt+F7'); await wait(async () => (await acts()).filter(item => item[0] === 'run'), [['run', 'rocketbrain.sql.findUsages']]);
  await page.evaluate(() => { window.pane = { getControl: () => ({ getModel: () => ({ getLanguageId: () => 'plaintext' }) }) }; }); await page.keyboard.press('Alt+F7'); await wait(async () => (await acts()).filter(item => item[0] === 'run'), [['run', 'rocketbrain.java.findUsages']]);
}));

test('the right side tells about an inspection or shows the code of the problems', browser, () => withResults(async ({ page, act, acts, row, head, words, code, lines, menu, button, pick, rows, closeMenu, shot }) => {
  await page.evaluate(() => { window.answer = { places: {}, suppress: { done: [4, 5] } }; }); const nth = index => page.locator('.rb-ir .rb-gitw-row').nth(index);
  await act('show', report()); await button('Expand All').click(); await row('C-style array declaration').click(); assert.deepEqual(await head(), ['3 problems:', 'Replace with Java-style declaration', 'Suppress']); assert.deepEqual(await words(), ['C-style array declaration inspection', 'Reports brackets behind a name.', 'Run inspection on…']); await shot('inspection-description');
  await nth(8).click(); await wait(code, ['kept[]', 'left[]', 'right[]']); assert.deepEqual(await lines(), [4, 5, 6, 7, 8, 9, 10, 11], 'two lines around the problems'); assert.equal((await head())[0], '3 problems:'); await shot('inspection-class');
  await row("C-style array declaration of 'kept'").click(); await wait(code, ['kept[]']); assert.equal((await lines()).length, text.split('\n').length, 'the whole file for one problem'); assert.deepEqual(await head(), ['Replace with Java-style declaration', 'Suppress']);
  await nth(14).click(); await wait(code, ['kept', 'left', 'inner']); assert.equal(await page.locator('.rb-ir-gap').count(), 1, 'a wave where lines are left out'); await shot('inspection-gap');
  await row('Declaration redundancy').click(); assert.deepEqual(await words(), ['Choose an inspection to see what it found:', 'Unused declaration']); await page.locator('.rb-ir-link').click(); assert.equal((await words())[0], 'Unused declaration inspection');
  await row('put(int[])').click({ button: 'right' }); assert.deepEqual(await menu(), ['Exclude', '-', 'Suppress for method', 'Suppress for class', '-', 'Suppress all inspections for class', '-', 'Settings…', 'Disable inspection', 'Run inspection on…']); await closeMenu();
  await row('Imports').click({ button: 'right' }); assert.deepEqual(await menu(), ['Exclude', '-', 'Settings…'], 'a group has no fixes'); await closeMenu(); await acts();
  await nth(8).click(); await page.locator('.rb-ir-head button', { hasText: 'Suppress' }).click(); assert.deepEqual(await menu(), ['Suppress for member', 'Suppress for class', '-', 'Suppress all inspections for class']); await pick('Suppress for member');
  await wait(async () => (await rows())[0], "Inspection Results 'Project Default' profile (6 items)"); assert.deepEqual((await acts()).filter(item => item.do === 'suppress'), [{ do: 'suppress', id: '1', problems: [2, 4, 5], where: 'member' }]);
}));

test('a problem with several fixes has a button and a menu row for each', browser, () => withResults(async ({ page, act, acts, row, button, menu, head, closeMenu, pick }) => {
  const several = report(), own = several.files[0].problems; own[1].fixes = ['Replace with Java-style declaration', 'Delete the brackets', 'Delete the brackets']; own.find(item => item.number === 4).fixes.push('Delete the brackets');
  await page.evaluate(() => { window.answer = { places: {}, fix: ({ problems }) => ({ done: problems }) }; }); await act('show', several); await button('Expand All').click(); await row("C-style array declaration of 'kept'").click();
  assert.deepEqual(await head(), ['Replace with Java-style declaration', 'Delete the brackets', 'Suppress']); await row("C-style array declaration of 'kept'").click({ button: 'right' }); assert.deepEqual((await menu()).filter(item => /brackets|Java-style/u.test(item)), ['Replace with Java-style declaration', 'Delete the brackets']); await closeMenu();
  await row('C-style array declaration').click(); assert.deepEqual(await head(), ['3 problems:', 'Replace with Java-style declaration', 'Delete the brackets (2 problems)', 'Suppress']);
  await button('Show Quick Fixes Alt+Enter').click(); assert.deepEqual(await menu(), ['Replace with Java-style declaration', 'Delete the brackets (2 problems)']); await acts(); await pick('Delete the brackets');
  await wait(async () => (await acts()).filter(item => item.do === 'fix'), [{ do: 'fix', id: '1', problems: [2, 4], title: 'Delete the brackets' }]);
}));

test('problems are excluded, fixed and opened with the keys of the tree', browser, () => withResults(async ({ page, act, acts, rows, row, button, pick, menu, head }) => {
  const of = (name, more = '') => `          C-style array declaration of '${name}'${more}`, has = async text => (await rows()).includes(text), opened = [];
  const opens = async want => wait(async () => { opened.push(...(await acts()).filter(Array.isArray)); return opened; }, want);
  await page.evaluate(() => { window.answer = { places: {}, fix: ({ problems }) => ({ done: problems }) }; }); await act('show', report()); await button('Expand All').click(); await row("C-style array declaration of 'kept'").click(); await acts();
  await page.keyboard.press('F4'); await opens([['open', 'Shelf.java', 6, 9, false]]); await page.keyboard.press('Alt+F7'); await opens([['open', 'Shelf.java', 6, 9, false], ['open', 'Shelf.java', 6, 9, false], ['run', 'rocketbrain.java.findUsages']]);
  await page.keyboard.press('Delete'); assert.ok(await has(of('left', ' *')), 'the next problem is chosen'); assert.equal((await rows())[0], "Inspection Results 'Project Default' profile (7 items)");
  await button('View Options').click(); assert.deepEqual(await menu(), ['Group By', 'Directory', 'Severity', '-', 'Filter resolved items']); await pick('Filter resolved items'); assert.ok(await has(of('kept', ' (out)'))); await row("C-style array declaration of 'kept'").click(); assert.deepEqual(await head(), []);
  await row("C-style array declaration of 'kept'").click({ button: 'right' }); assert.deepEqual(await menu(), ['Jump to Source', 'Find Usages', 'Include', '-', 'Settings…', 'Disable inspection', 'Run inspection on…']); await pick('Include'); assert.ok(await has(of('kept', ' *'))); await button('View Options').click(); await pick('Filter resolved items');
  await page.locator('.rb-ir .rb-gitw-tree').focus(); await page.keyboard.press('Control+Alt+ArrowDown'); assert.ok(await has(of('left', ' *'))); await page.keyboard.press('Alt+Enter'); assert.deepEqual(await menu(), ['Replace with Java-style declaration']); await acts(); await pick('Replace with');
  await wait(async () => (await rows()).some(row => row.includes("of 'left'")), false); assert.deepEqual((await acts()).filter(item => item.do === 'fix'), [{ do: 'fix', id: '1', problems: [4], title: 'Replace with Java-style declaration' }]);
  await row('Unused import statement').click(); await page.locator('.rb-ir-head button', { hasText: 'Delete unused import' }).click(); await wait(async () => (await rows()).some(row => row.includes('Imports')), false, 'a group without problems goes');
  await button('Collapse All').click(); assert.equal((await rows()).length, 3); await page.locator('.rb-ir .rb-gitw-tree').focus(); await page.keyboard.press('Home'); for (let turn = 0; turn < 2; turn++) await page.keyboard.press('Control+Alt+ArrowDown'); assert.ok(await has(of('kept', ' *')), 'closed rows open on the way');
  await acts(); await page.keyboard.press('Control+F5'); await page.keyboard.press('Escape'); assert.deepEqual((await acts()).filter(item => item.do === 'rerun' || item[0] === 'editor'), [{ do: 'rerun', id: '1' }, ['editor']]);
  await button('Settings…').click(); await button('Export').click(); assert.deepEqual(await menu(), ['HTML', 'XML', 'Sarif']); await pick('XML'); const told = await acts();
  assert.deepEqual(told.find(item => item[0] === 'run'), ['run', 'rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections', inspection: 'CStyleArrayDeclaration' }]); assert.deepEqual(told.find(item => item.do === 'export'), { do: 'export', id: '1', format: 'xml', problems: [2, 3, 5, 6, 7, 8] });
  await act('show', report({ id: '5', isOffline: true })); assert.equal(await button('Rerun Ctrl+F5').isDisabled(), true);
}));

const scopes = [{ id: 'all', label: 'All Places' }, { id: 'production', label: 'Project Production Files' }], profiles = [{ key: 'project:Project Default', name: 'Project Default', project: true }, { key: 'ide:Default', name: 'Default', project: false }];
const asked = (kind, more = {}) => ({ kind, project: 'shop', module: 'app', place: { kind: 'file', path: 'D:\\p\\src\\Shelf.java', label: '…\\src\\Shelf.java' }, changes: true, scopes, profiles, profile: 'project:Project Default', ...more });
const within = async (page, wanted) => { const seen = await page.$$eval('.rb-gitd :is(.rb-dialog-choice, .rb-insp-option, .rb-gitd-label, .rb-mk-head, button)', list => list.map(item => `${item.querySelector('input')?.checked ? '[x] ' : ''}${item.textContent.trim()}`)); assert.deepEqual(wanted.filter(item => !seen.includes(item)), [], `in ${seen.join(' | ')}`); };

test('the window before an inspection asks for the scope, the tests and the profile', browser, () => withResults(async ({ page, start, told, acts, shot }) => {
  const dialog = page.locator('.rb-gitd'), profile = dialog.getByLabel('Inspection profile');
  await start('ask', asked('inspect')); await page.getByText('Specify Inspection Scope').waitFor(); await shot('inspection-scope'); await within(page, ['Whole project', "Module 'app'", 'Uncommitted files', "[x] File '…\\src\\Shelf.java'", 'Custom scope:', '[x] Include test sources', 'Inspect injected code']);
  assert.equal(await page.getByLabel('Inspect injected code').isDisabled(), true); assert.deepEqual(await profile.locator('option').allTextContents(), ['Project Default\u00a0\u00a0Project', 'Default\u00a0\u00a0IDE']);
  await page.getByLabel("Module 'app'").check(); await page.getByLabel('Include test sources').uncheck(); await profile.selectOption('ide:Default'); await page.getByRole('button', { name: 'Analyze' }).click(); assert.deepEqual(await told(), { scope: { kind: 'module', name: 'app' }, tests: false, profile: 'ide:Default' });
  // "Configure…" opens the settings and answers when they are closed.
  await start('ask', asked('cleanup', { before: { scope: { kind: 'module', name: 'app' }, tests: false, profile: 'ide:Default' } })); await page.getByText('Specify Code Cleanup Scope').waitFor(); await within(page, ["[x] Module 'app'", 'Include test sources']); assert.equal(await profile.inputValue(), 'ide:Default');
  await page.evaluate(() => { window.ran = command => { if (command.endsWith('settingsDialog')) { dialogs.closeDialog = () => {}; setTimeout(() => { dialogs.closeDialog = undefined; }, 100); } }; }); await page.getByText('Configure…').click(); const answer = await told(); assert.deepEqual([answer.configure, answer.profile], [true, 'ide:Default']);
  assert.deepEqual((await acts()).filter(item => item[0] === 'run'), [['run', 'rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections' }]]);
  await start('ask', asked('again', { inspection: { id: 'unused', name: 'Unused declaration' } })); await within(page, ['[x] Whole project']); assert.equal(await profile.count(), 0); await page.keyboard.press('Escape'); assert.equal(await told(), undefined);
}));

test('Database mode asks for the scope without modules and tests, and for the names of SQL files', browser, () => withResults(async ({ page, start, told, menu, closeMenu }) => {
  await page.evaluate(() => { window.mode = 'database'; }); const place = { kind: 'directory', path: 'D:\\p\\sql', label: '…\\sql' }, more = { place, module: undefined, isDatabase: true };
  await start('ask', asked('inspect', more)); await page.getByText('Specify Inspection Scope').waitFor(); await within(page, ['Whole project', 'Uncommitted files', "[x] Directory '…\\sql'", 'Custom scope:', 'Inspect injected code']);
  assert.equal(await page.getByLabel('Include test sources').count(), 0); assert.equal(await page.getByText("Module '").count(), 0); await page.getByRole('button', { name: 'Analyze' }).click(); assert.deepEqual(await told(), { scope: place, tests: true, profile: 'project:Project Default' });
  await start('ask', asked('one', { ...more, inspection: { id: 'SqlResolveInspection', name: 'Unresolved reference' } })); await page.locator('.rb-ir-mask input[type=checkbox]').check(); assert.equal(await page.locator('.rb-ir-mask > .rb-dialog-input').inputValue(), '*.sql'); await page.getByRole('button', { name: 'Known File Masks' }).click(); const masks = await menu(); assert.ok(masks.includes('*.ddl') && !masks.includes('*.java'), masks.join()); await closeMenu();
  await page.getByRole('button', { name: 'OK' }).click(); assert.equal((await told()).mask, '*.sql'); await start('ask', asked('again', { ...more, inspection: { id: 'SqlResolveInspection', name: 'Unresolved reference' } })); await within(page, ['[x] Whole project']); assert.equal(await page.locator('.rb-gitd .rb-ir-boxes').count(), 0); await page.keyboard.press('Escape');
}));

test('Generate JavaDoc asks for the scope, the folder and the options of javadoc', browser, () => withResults(async ({ page, shot }) => {
  const usual = { tests: true, libraries: false, output: '', level: 'protected', tree: true, bar: true, index: true, split: true, use: false, author: false, version: false, deprecated: true, deprecatedList: true, locale: '', args: '', heap: '', open: true };
  const ask = more => page.evaluate(value => { window.ran = (command, options) => { window.picked = [command, options]; return 'D:\\docs'; }; window.told = window.javadoc(value); }, { ...usual, project: 'app', module: 'app', place: { kind: 'file', path: 'D:\\p\\Shelf.java', label: '…\\src\\Shelf.java' }, scopes: [{ id: 'all', label: 'Project and Libraries' }, { id: 'tests', label: 'Tests' }], ...more });
  const dialog = page.locator('.rb-gitd'), accept = page.getByRole('button', { name: 'Generate', exact: true }), told = () => page.evaluate(() => window.told), off = name => page.getByLabel(name, { exact: true }).isDisabled();
  await page.evaluate(() => { finding.connectCodeTools({ mode: () => window.mode, run: async (...args) => window.ran(...args), say() {}, menu() {}, command: (_, run) => { window.javadoc = run; return { dispose() {} }; }, dialogs: { root: document.querySelector('.monaco-workbench'), get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: previous => previous?.focus() } }); });
  await ask(); await page.getByText('Generate JavaDoc', { exact: true }).waitFor(); await shot('generate-javadoc');
  assert.equal(await page.evaluate(() => { const body = document.querySelector('.rb-jd'); return body.scrollHeight - body.clientHeight; }), 0, 'every line is in sight');
  await within(page, ['JavaDoc Scope', 'JavaDoc Options', 'Whole project', "Module 'app'", "[x] File '…\\src\\Shelf.java'", 'Custom scope:', '[x] Include test sources', 'Include JDK and library sources in -sourcepath', 'Link to JDK documentation (use -link option)', '[x] Generate hierarchy tree', '[x] Generate navigation bar', '[x] Generate index', '[x] Separate index per letter', '@use', '@author', '@version', '[x] @deprecated', '[x] Deprecated list', '[x] Open generated documentation in browser']);
  assert.deepEqual([await accept.isDisabled(), await off('Link to JDK documentation (use -link option)'), await page.getByLabel('Visibility level:').inputValue()], [true, true, 'protected']);
  await page.getByLabel('Generate index').uncheck(); await page.getByLabel('@deprecated').uncheck(); assert.deepEqual([await off('Separate index per letter'), await off('Deprecated list')], [true, true]); await page.getByLabel('Generate index').check();
  await dialog.locator('.rb-gitd-browse button').click(); await page.waitForFunction(() => window.picked); assert.deepEqual(await page.evaluate(() => picked), ['rocketbrain.desktop.pickPath', { folder: true, title: 'Output Directory' }]); assert.equal(await accept.isDisabled(), false);
  await page.getByLabel('Visibility level:').selectOption('private'); await page.getByLabel('Maximum heap size:').fill(' 512 '); await page.getByLabel('Locale:').fill('en_US'); await page.getByLabel('Command line arguments:').fill('-quiet'); await page.getByLabel("Module 'app'").check(); await accept.click();
  const answer = await told(); assert.deepEqual(answer, { ...usual, scope: { kind: 'module', name: 'app' }, output: 'D:\\docs', level: 'private', deprecated: false, heap: '512', locale: 'en_US', args: '-quiet' });
  // It comes back with the same answer, also with a scope that has a name.
  await ask({ ...answer, scope: { kind: 'scope', id: 'tests', label: 'Tests' } }); await within(page, ['[x] Custom scope:', '@deprecated']); assert.deepEqual([await page.getByLabel('Custom scope', { exact: true }).inputValue(), await page.getByLabel('Output directory:').inputValue()], ['tests', 'D:\\docs']);
  await page.keyboard.press('Escape'); assert.equal(await told(), undefined); await page.evaluate(() => { window.mode = 'database'; }); await ask(); assert.equal(await told(), undefined); assert.equal(await dialog.count(), 0);
}));

test('an inspection is chosen by its name, with a mask and its options', browser, () => withResults(async ({ page, start, told, shot }) => {
  const rows = [{ id: 'unused', name: 'Unused declaration', group: 'Java > Declaration redundancy', language: 'JAVA', help: 'x' }, { id: 'kt', name: 'Unused flow', group: 'Kotlin > Coroutine inspections', language: 'kotlin' }, { id: 'empty', name: 'Statement with empty body', group: 'Java > Probable bugs', language: 'JAVA', help: 'x' }];
  const list = () => page.$$eval('.rb-ir-name', items => items.map(item => `${item.classList.contains('rb-ir-off') ? '(off) ' : ''}${item.children[0].textContent} | ${item.children[1].textContent}${item.getAttribute('aria-selected') === 'true' ? ' *' : ''}`));
  await start('find', rows); assert.equal(await page.evaluate(() => document.activeElement.closest('.rb-ir-names') !== null), true); assert.equal(await page.locator('.rb-ir-list').isVisible(), false); await page.keyboard.type('unus'); await shot('inspection-names');
  assert.deepEqual(await list(), ['Unused declaration | Java | Declaration redundancy *', '(off) Unused flow | Kotlin | Coroutine inspections']); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.equal(await page.locator('.rb-ir-names').count(), 1, 'what Rocketbrain has no check for cannot run');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.equal(await told(), 'unused'); await start('find', rows); await page.keyboard.press('Escape'); assert.equal(await told(), undefined);
  await start('ask', asked('one', { inspection: { id: 'empty', name: 'Statement with empty body' }, options: { usable: ['m_reportEmptyBlocks', 'commentsAreContent', 'most'], values: { most: 5 }, controls: [{ label: 'Report empty blocks', name: 'm_reportEmptyBlocks', usual: true }, { label: 'Comments count as content', name: 'commentsAreContent', usual: false }, { label: 'Not read yet', name: 'other', usual: false }, { kind: 'number', label: 'At most|lines', name: 'most', usual: 3, min: 1, max: 9 }] } })); await shot('inspection-one');
  await within(page, ['File Name Filter', 'Inspection Options', '[x] Report empty blocks', 'Comments count as content', 'File mask(s):']); assert.equal(await page.getByLabel('Not read yet').isDisabled(), true); assert.equal(await page.getByLabel('At most lines').inputValue(), '5'); await page.locator('.rb-ir-mask input[type=checkbox]').check(); await page.locator('.rb-ir-mask > .rb-dialog-input').fill('*Test.java'); await page.getByLabel('Comments count as content').check(); await page.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await told(), { scope: { kind: 'file', path: 'D:\\p\\src\\Shelf.java', label: '…\\src\\Shelf.java' }, tests: true, profile: 'project:Project Default', mask: '*Test.java', options: { commentsAreContent: true, most: 5 } });
}));

test('the export asks for a folder, and whether the page is opened', browser, () => withResults(async ({ page, start, told, acts }) => {
  const field = page.locator('.rb-gitd .rb-dialog-input'); await page.evaluate(() => { window.ran = () => 'D:\\out'; }); await start('export', { format: 'html', title: "Inspections on Project 'shop'", folder: 'D:\\p' }); await page.getByLabel('Open generated HTML in browser').check();
  await page.locator('.rb-gitd .codicon-folder').first().click(); await wait(() => field.inputValue(), 'D:\\out'); await page.getByRole('button', { name: 'Save' }).click(); assert.deepEqual(await told(), { folder: 'D:\\out', open: true });
  assert.deepEqual((await acts()).filter(item => item[0] === 'run'), [['run', 'rocketbrain.desktop.pickPath', { folder: true, title: 'Select Output Directory', open: 'D:\\p' }]]);
  await start('export', { format: 'sarif', title: 'x', folder: 'D:\\p' }); assert.equal(await page.getByLabel('Open generated HTML in browser').count(), 0); await field.fill(' '); assert.equal(await page.getByRole('button', { name: 'Save' }).isDisabled(), true); await page.keyboard.press('Escape'); assert.equal(await told(), undefined);
}));
