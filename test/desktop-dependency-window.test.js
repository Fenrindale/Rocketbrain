'use strict';

// Dependency Viewer, Module Dependencies and the windows that ask for a scope and for rules (desktop/workbench/rocketbrainDependencyWindow.ts
// and rocketbrainDependencyConnect.ts). The extension is stood in for by the answers below.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { findBundle, openFind } = require('./helpers/find-window-page');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const wait = async (read, want, label) => { let seen; for (let turn = 0; turn < 150; turn++) { seen = await read(); try { assert.deepEqual(seen, want); return; } catch { await new Promise(done => setTimeout(done, 20)); } } assert.deepEqual(seen, want, label); };
const own = (name, pack, more = {}) => ({ name, kind: 'class', access: 'public', package: pack, module: 'app', content: 'app', root: 'src/main/java', folder: `src/main/java${pack ? `/${pack.replaceAll('.', '/')}` : ''}`, uri: `file:///work/ps-tests/src/main/java/${pack.replaceAll('.', '/')}/${name}`, ...more });
const jdk = (name, pack) => ({ name, kind: 'final', access: 'public', package: pack, library: '< 20 >', root: 'java.base', type: `${pack}.${name.slice(0, -5)}` });
const nodes = [own('Shelf.java', 'shop'), own('Crate.java', 'shop.box', { kind: 'interface' }), own('ShelfTest.java', 'shop', { access: 'package', test: true, root: 'src/test/java', folder: 'src/test/java/shop' }), { name: 'notes.txt', module: 'app', content: 'app', folder: 'docs/more', uri: 'file:///work/ps-tests/docs/more/notes.txt' },
  jdk('String.java', 'java.lang'), jdk('Math.java', 'java.lang'), jdk('List.java', 'java.util'), { name: 'Tool.class', kind: 'class', access: 'public', package: 'kit', library: 'tools', type: 'kit.Tool' }, null, own('Far.java', 'shop.far', { module: 'app.core' })];
const look = { flatten: true, files: true, modules: true, flatModules: false, types: true, illegal: false, cyclic: true, view: 'packages', width: .5, height: .5 };
const lines = (rows, level = 0) => rows.flatMap(row => [`${'  '.repeat(level)}${row.text}${row.detail ? ` ${row.detail}` : ''}`, ...lines(row.rows ?? [], level + 1)]);
const load = async () => { const made = { exports: {} }; Function('module', 'exports', await findBundle({ format: 'cjs', platform: 'node' }))(made, made.exports); return made.exports; };

test('the files stand below their kind, module and package, or in their folders', async () => {
  const { dependencyRows } = await load(), all = nodes.map((_, at) => at), tree = (more, files = all, options = { files: true }) => lines(dependencyRows(nodes, files, { ...look, ...more }, options));
  assert.deepEqual(tree({}), ['Library Classes (4 entries)', '  < 20 > (3 entries)', '    java.lang (2 entries)', '      Math.java (1 entry)', '      String.java (1 entry)', '    java.util (1 entry)', '      List.java (1 entry)', '  tools (1 entry)', '    kit (1 entry)', '      Tool.class (1 entry)',
    'Production Classes (4 entries)', '  app (3 entries)', '    shop (1 entry)', '      Shelf.java (1 entry)', '    shop.box (1 entry)', '      Crate.java (1 entry)', '    notes.txt (1 entry)', '  app.core (1 entry)', '    shop.far (1 entry)', '      Far.java (1 entry)', 'Test Classes (1 entry)', '  app (1 entry)', '    shop (1 entry)', '      ShelfTest.java (1 entry)']);
  assert.deepEqual(tree({ flatten: false, types: false }, [0, 1, 4]), ['< 20 > (1 entry)', '  java (1 entry)', '    lang (1 entry)', '      String.java (1 entry)', 'app (2 entries)', '  <default package> (2 entries)', '    shop (2 entries)', '      box (1 entry)', '        Crate.java (1 entry)', '      Shelf.java (1 entry)']);
  assert.deepEqual(tree({ modules: false }, [1, 5], { files: false }), ['Library Classes', '  java.lang', 'Production Classes', '  shop.box', 'Test Classes'], 'without files there are no numbers');
  assert.deepEqual(tree({ view: 'project' }, [0, 3, 5, 7]), ['app (2 entries)', '  app (2 entries)', '    docs/more (1 entry)', '      notes.txt (1 entry)', '    src/main/java (1 entry)', '      shop (1 entry)', '        Shelf.java (1 entry)', 'External Dependencies (2 entries)', '  java.base (1 entry)', '    java/lang (1 entry)', '      Math.java (1 entry)', '  kit (1 entry)', '    Tool.class (1 entry)']);
  const modules = [own('A.java', 'a', { module: 'shop.core' }), own('B.java', 'a', { module: 'shop.web' })];
  assert.deepEqual(lines(dependencyRows(modules, [0, 1], { ...look, types: false }, { files: false })), ['shop', '  core', '    a', '  web', '    a']);
  assert.deepEqual(lines(dependencyRows(modules, [0, 1], { ...look, types: false, flatModules: true }, { files: false })), ['shop.core', '  a', 'shop.web', '  a']);
  assert.deepEqual(dependencyRows(nodes, [5], look, { files: true, illegal: new Set([5]) })[0].rows[0].className, 'rb-dv-illegal');
});

test('what files use, step by step or backward, and the modules above and below', async () => {
  const { dependenciesOf, moduleRows, readDependencyLook } = await load(), links = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 5]];
  const of = (more, chosen) => dependenciesOf({ kind: 'forward', depth: 0, links, ...more }, chosen);
  assert.deepEqual([of({}, [0]), of({ depth: 1 }, [0]), of({ depth: 9 }, [0]), of({}, [0, 1]), of({ kind: 'backward' }, [0])], [[1, 5], [1, 5, 2], [1, 5, 2, 3], [5, 2], [3]]);
  const modules = [{ name: 'web', uses: [{ name: 'core' }, { name: 'kit', test: true }] }, { name: 'core', uses: [{ name: 'web' }] }, { name: 'kit', uses: [] }], rows = options => lines(moduleRows(modules, { isBackward: false, hasTests: false, ...options }));
  assert.deepEqual(rows({}), ['core', '  web', '    core', 'kit', 'web', '  core', '    web']);
  assert.deepEqual(rows({ hasTests: true, only: 'web' }), ['web', '  core', '    web', '  kit']);
  assert.deepEqual(rows({ isBackward: true, hasTests: true, only: 'kit' }), ['kit', '  web', '    core', '      web']);
  assert.equal(readDependencyLook('{"view":"project","width":7,"types":false}').width, .5);
  assert.deepEqual([readDependencyLook('{"view":"project"}').view, readDependencyLook('{"types":false}').types, readDependencyLook('nonsense').view], ['project', false, 'packages']);
});

const texts = { 'src/main/java/shop/Shelf.java': 'package shop;\n\nimport shop.box.Crate;\n\npublic class Shelf {\n    Crate crate;\n    String word = "a";\n}\n', 'src/main/java/shop/box/Crate.java': 'package shop.box;\n\npublic interface Crate {\n}\n' };
async function withWindows(work, size = {}) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    const groups = Object.fromEntries(Object.keys(texts).map(name => [`/work/ps-tests/${name}`, { module: 'app', package: name.includes('box') ? 'shop.box' : 'shop' }]));
    const { calls } = await openFind(page, { files: texts, answers: { 'rocketbrain.project.findGroups': groups }, width: 1303, height: 900, ...size });
    await page.evaluate(() => {
      const root = document.querySelector('.monaco-workbench'), own = document.querySelector('.part'), store = window.store = new Map(); own.hidden = true; own.style.display = 'none'; window.acts = [];
      const part = (id, css) => {
        const made = own.cloneNode(true); made.id = id; made.hidden = false; made.style.cssText = css; made.querySelector('.title-label').textContent = id === 'viewer' ? '' : 'Module Dependencies';
        made.querySelector('.pane-body').replaceChildren(); made.querySelectorAll('.rb-terminal-tabs').forEach(item => item.remove()); made.style.display = 'none'; root.append(made); return made;
      };
      const parts = { viewer: part('viewer', 'inset:auto 0 0;height:620px'), modules: part('modules', 'inset:0 0 auto auto;width:450px;height:270px') };
      const refresh = () => { for (const id of ['viewer', 'modules']) made.update(parts[id].querySelector('.rb-tool-header-options'), parts[id].style.display === 'none' ? undefined : id); };
      const tool = id => ({ show: async () => { parts[id].style.display = 'flex'; refresh(); }, hide: () => { parts[id].style.display = 'none'; acts.push(['hide', id]); refresh(); }, pane: () => parts[id].querySelector('.pane') });
      const commands = {}, run = async (command, ...args) => {
        if (commands[command]) return commands[command](...args);
        if (command === 'rocketbrain.java.dependencies.act') { acts.push(args[0]); const answer = window.answer?.[args[0].do]; return typeof answer === 'function' ? answer(args[0]) : answer; }
        return window.run(command, ...args.map(item => item?.resourceUri ? { resourceUri: String(item.resourceUri) } : item));
      };
      const made = finding.connectDependencies({ root, mode: () => window.mode, run, say: error => acts.push(['say', String(error?.message ?? error)]), copy() {}, resource: uri => ({ toString: () => uri }), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value),
        folder: () => 'D:\\p\\', editor: () => acts.push(['editor']), part: usages => window.find.part(usages),
        menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = finding.showRecordedMenu(root, point, label, entries); }, command: (id, run) => { commands[id] = run; return { dispose() { delete commands[id]; } }; },
        dialogs: { root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: previous => previous?.focus() }, viewer: tool('viewer'), modules: tool('modules') });
      window.act = (name, ...args) => run(`rocketbrain.desktop.dependencies.${name}`, ...args); window.pageMenu = request => run('rocketbrain.desktop.pageMenu', request);
    });
    const rows = (id, at) => page.$$eval(`#${id} .rb-dv-top > .rb-gitw-tree`, (trees, at) => [...trees[at].querySelectorAll('.rb-gitw-row')].map(row => {
      const detail = row.querySelector('.rb-gitw-detail')?.textContent, level = Number(row.getAttribute('aria-level')) - 1;
      return `${'  '.repeat(level)}${row.getAttribute('aria-expanded') === 'false' ? '+ ' : ''}${row.querySelector('.rb-gitw-text').textContent}${detail ? ` ${detail}` : ''}${row.getAttribute('aria-selected') === 'true' ? ' *' : ''}`;
    }), at);
    await work({
      page, calls, rows, left: () => rows('viewer', 0), right: () => rows('viewer', 1),
      menu: () => page.$$eval('.rb-tool-window-context-menu > *', items => items.map(item => `${item.disabled || item.getAttribute('aria-disabled') === 'true' ? '(off) ' : ''}${(item.querySelector('[role=menuitem]') ?? item).textContent.trim() || '-'}`)),
      shot: name => process.env.RB_PD_SHOTS && page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }),
      row: (at, text) => page.locator('#viewer .rb-dv-top > .rb-gitw-tree').nth(at).locator(`.rb-gitw-row:has(:text-is("${text}"))`),
      act: (...args) => page.evaluate(args => window.act(...args), args), acts: () => page.evaluate(() => JSON.parse(JSON.stringify(window.acts.splice(0)))),
      button: name => page.locator('#viewer').getByRole('button', { name, exact: true }), pick: title => page.locator('.rb-tool-window-context-item', { hasText: title }).first().click(),
      start: (...args) => page.evaluate(args => { window.told = window.act(...args); }, args), told: () => page.evaluate(() => window.told),
    });
    assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}
const report = (more = {}) => ({ id: '1', kind: 'forward', title: "Dependencies of File '…\\shop\\Shelf.java'", project: 'shop', depth: 0, nodes, left: [0], links: [[0, 1], [0, 4], [0, 5], [0, 6], [1, 9]], illegal: [], ...more });
const shelf = 'file:///work/ps-tests/src/main/java/shop/Shelf.java';
const usages = { id: 'dependencies-1', title: '', caption: '', name: '', where: '', heading: 'Usages of the right tree scope selection in the left tree scope selection', actions: [], places: [{ uri: shelf, line: 3, column: 17, endLine: 3, endColumn: 22, type: 'Usage in import' }, { uri: shelf, line: 6, column: 5, endLine: 6, endColumn: 10, type: 'Field declaration' }] };
const asked = (list, what) => list.filter(item => item.do === what);

test('the viewer shows what the chosen files use and where', browser, () => withWindows(async ({ page, left, right, row, act, acts, button, menu, pick, shot }) => {
  await page.evaluate(usages => { window.answer = { usages: ({ to }) => to.includes(9) ? { ...usages, places: [] } : usages, chain: 'Shelf.java -> Crate.java -> Far.java', export: { text: '<root isBackward="false">\n</root>' } }; }, usages);
  await act('show', report());
  assert.deepEqual(await page.$$eval('#viewer [role=tab]', tabs => tabs.map(tab => tab.getAttribute('aria-label'))), ["Dependencies of File '…\\shop\\Shelf.java'"]);
  assert.deepEqual(await left(), ['Library Classes', 'Production Classes (1 entry)', '  app (1 entry)', '    shop (1 entry)', '      Shelf.java (1 entry) *', 'Test Classes'], 'a single file is chosen at once');
  assert.deepEqual(await right(), ['Library Classes (3 entries)', '  < 20 > (3 entries)', '    + java.lang (2 entries)', '    + java.util (1 entry)', 'Production Classes (1 entry)', '  app (1 entry)', '    + shop.box (1 entry)', 'Test Classes']);
  assert.match(await page.locator('.rb-dv-below').innerText(), /Choose where to look/u);
  await row(1, 'shop.box').click(); await page.locator('.rb-dv-below .rb-fw-tab').waitFor();
  await wait(() => page.$$eval('.rb-dv-below .rb-gitw-row', rows => rows.slice(0, 5).map(row => row.innerText.replace(/\s+/g, ' ').trim())), ['Usages of the right tree scope selection in the left tree scope selection 2 results', 'Field declaration 1 result', 'app 1 result', 'shop 1 result', 'Shelf.java 1 result']);
  assert.deepEqual(asked(await acts(), 'usages').map(({ from, to }) => [from, to]), [[[0], [1]]]);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Dependencies', 'the focus stays in the tree'); await shot('dependencies-forward');
  // The toggles hold for every tab and are remembered.
  for (const name of ['Flatten Packages', 'Show Files', 'Group by Scope Type']) await button(name).click();
  assert.deepEqual(await right(), ['< 20 >', '  + java', 'app', '  + <default package>']);
  assert.deepEqual(await page.evaluate(() => { const { flatten, files, types } = JSON.parse(store.get('rocketbrain.workbench.dependencyViewer.v1')); return [flatten, files, types]; }), [false, false, false]);
  for (const name of ['Flatten Packages', 'Show Files', 'Group by Scope Type']) await button(name).click();
  await page.locator('#viewer .rb-hw-scope').click(); assert.deepEqual(await menu(), ['Packages', 'Project']); await pick('Project');
  assert.deepEqual(await left(), ['app (1 entry)', '  app (1 entry)', '    src/main/java (1 entry)', '      shop (1 entry)', '        Shelf.java (1 entry) *']); assert.equal(await button('Mark Illegal').isDisabled(), true);
  await page.locator('#viewer .rb-hw-scope').click(); await pick('Packages'); await row(1, 'java.lang').click(); await acts(); await button('Mark Illegal').click();
  assert.deepEqual(asked(await acts(), 'markIllegal'), [{ do: 'markIllegal', id: '1', of: 'package:java.lang', in: 'file:#0' }]);
  await act('update', { id: '1', illegal: [[0, 5]] }); await button('Show Illegals Only').click();
  assert.deepEqual((await right()).filter(text => /entr/u.test(text)), ['Library Classes (1 entry)', '  < 20 > (1 entry)', '    + java.lang (1 entry) *']); assert.equal(await page.locator('#viewer .rb-dv-illegal').count(), 3); await button('Show Illegals Only').click();
  // Menus.
  await row(0, 'Shelf.java').click({ button: 'right' }); assert.deepEqual(await menu(), ['Jump to Source', 'Local History', 'Git', '(off) Remove from scope']); await pick('Jump to Source');
  assert.deepEqual(asked(await acts(), 'open'), [{ do: 'open', id: '1', node: 0, preserveFocus: false }]);
  await row(1, 'shop.box').click({ button: 'right' }); assert.deepEqual(await menu(), ['Local History', 'Git', 'Analyze', 'Add to scope', '(off) Select in Left Tree', '(off) Show indirect dependencies']); await pick('Add to scope');
  assert.deepEqual(asked(await acts(), 'scope'), [{ do: 'scope', id: '1', add: [1] }]);
  await row(1, '< 20 >').click({ button: 'right' }); assert.deepEqual(await menu(), ['Analyze', '(off) Add to scope', '(off) Select in Left Tree', '(off) Show indirect dependencies']); await page.keyboard.press('Escape');
  // A file that is used through others only has no usage here, but a way to it.
  await act('show', report({ depth: 1 })); await row(1, 'shop.far').locator('.rb-gitw-twisty').click(); await row(1, 'Far.java').click();
  await wait(() => page.locator('.rb-dv-below .rb-gitw-blank').allInnerTexts(), ['Nothing to show', 'Nothing to show']);
  await row(1, 'Far.java').click({ button: 'right' }); await pick('Show indirect dependencies'); await wait(menu, ['Dependencies', 'Shelf.java -> Crate.java -> Far.java']); await page.keyboard.press('Escape');
  await button('Export to Text File').click(); await page.getByRole('dialog', { name: 'Export Preview' }).waitFor(); await page.keyboard.press('Escape');
  await page.locator('#viewer .rb-dv-top > .rb-gitw-tree').first().focus(); await page.keyboard.press('Control+F5'); assert.deepEqual(asked(await acts(), 'rerun'), [{ do: 'rerun', id: '1' }]);
  await act('show', report({ id: '2', title: "Dependencies of Module 'app'", left: [0, 1, 3] })); assert.equal(await page.locator('#viewer [role=tab]').count(), 2); assert.equal((await left()).some(text => text.includes('*')), false);
  await page.locator('#viewer .rb-dv-bar').getByRole('button', { name: 'Close', exact: true }).click(); assert.deepEqual(asked(await acts(), 'close'), [{ do: 'close', id: '2' }]);
  // The menu of a row in a page of the extension, in either mode: its own rows, and those of Project for the file.
  const own = [{ title: 'Jump to Source', key: 'F4', command: 'rocketbrain.java.dependencies.act', args: [{ do: 'own' }] }, '-', { title: 'Off' }, { more: 'Git' }]; await page.evaluate(request => window.pageMenu(request), { label: 'TODO', x: 20, y: 30, uri: shelf, rows: own });
  assert.deepEqual(await menu(), ['Jump to Source', '-', '(off) Off', 'Git']); await pick('Jump to Source'); assert.deepEqual(asked(await acts(), 'own'), [{ do: 'own' }]); await page.evaluate(request => window.pageMenu(request), { label: 'TODO', x: 20, y: 30, rows: own }); await page.locator('.rb-tool-window-context-item', { hasText: 'Git' }).first().hover(); assert.equal(await page.locator('.rb-tool-window-context-submenu button:enabled:not([aria-haspopup])').count(), 0, 'without a file nothing of Git can be chosen'); await page.keyboard.press('Escape');
  await act('closeAll'); assert.deepEqual((await acts()).filter(Array.isArray).at(-1), ['hide', 'viewer']);
}));

test('cycles of packages, and backward dependencies', browser, () => withWindows(async ({ page, left, right, row, act, acts, button, shot }) => {
  await page.evaluate(usages => { window.answer = { usages: ({ heading }) => ({ ...usages, heading }) }; }, usages);
  const cycles = report({ kind: 'cyclic', title: "Cyclic Dependencies of Module 'app'", left: [0, 1], links: [], packages: [{ name: 'shop', cycles: [[{ name: 'shop', files: [0] }, { name: 'shop.box', files: [1] }]] }, { name: 'shop.box', cycles: [[{ name: 'shop.box', files: [1] }, { name: 'shop', files: [0] }]] }, { name: 'shop.calm', cycles: [] }] });
  await act('show', cycles); assert.deepEqual(await left(), ['Library Classes', 'Production Classes', '  shop', '  shop.box', 'Test Classes']); assert.match(await page.locator('.rb-dv-below').innerText(), /Choose a package on the left/u);
  await row(0, 'shop').click(); assert.deepEqual(await right(), ['cycle', '  + shop', '  + shop.box']); await row(1, 'shop').click();
  await wait(() => page.$$eval('.rb-dv-below .rb-gitw-row:first-child .rb-gitw-text', rows => rows.map(row => row.textContent)), ["Usages of package 'shop.box' in package 'shop'"]); assert.deepEqual(asked(await acts(), 'usages').map(({ from, to }) => [from, to]), [[[0], [1]]]); await shot('dependencies-cyclic');
  await button('Hide Packages Without Cyclic Dependencies').click(); assert.deepEqual(await left(), ['Library Classes', 'Production Classes', '  <default package>', '    shop', '      box', '      calm', 'Test Classes']);
  await act('show', report({ id: '3', kind: 'backward', title: "Backward Dependencies of File '…\\shop\\box\\Crate.java'", left: [1], links: [[0, 1]] })); assert.deepEqual((await right()).filter(text => text.includes('Shelf')), ['      Shelf.java (1 entry)']);
  await row(1, 'Shelf.java').click(); let seen = []; await wait(async () => { seen = [...seen, ...asked(await acts(), 'usages').map(({ from, to }) => [from, to])]; return seen; }, [[[0], [1]]]);
}));

test('the modules, what they depend on and their cycles', browser, () => withWindows(async ({ page, rows, act, calls, menu, pick, shot, acts }) => {
  const told = { project: 'shop', title: "Project 'shop'", modules: [{ name: 'web', folder: '/work/web', uses: [{ name: 'core' }, { name: 'kit', test: true }], cycles: [['web', 'core']], testCycles: [['web', 'core']] }, { name: 'core', folder: '/work/core', uses: [{ name: 'web' }], cycles: [['core', 'web']], testCycles: [['core', 'web']] }, { name: 'kit', folder: '/work/kit', uses: [], cycles: [], testCycles: [] }] };
  await act('modules', told); const tree = () => rows('modules', 0), tool = name => page.locator('#modules').getByRole('button', { name, exact: true }), kit = page.locator('#modules .rb-dv-top > .rb-gitw-tree').first().locator('.rb-gitw-row:has(:text-is("kit"))').first();
  assert.deepEqual(await tree(), ['+ core *', 'kit', '+ web']); assert.deepEqual(await rows('modules', 1), ['cycle', '  core', '  web']); assert.equal(await page.getByLabel('Chosen module').inputValue(), 'core'); await shot('dependencies-modules');
  await tool('Include Test Dependencies').click(); await tool('Backward Dependencies (Usages)').click(); await kit.click(); await page.keyboard.press('ArrowRight'); assert.deepEqual(await tree(), ['+ core', 'kit *', '  + web', '+ web']); assert.equal(await page.locator('#modules .rb-gitw-empty').innerText(), 'Nothing to show');
  await kit.click({ button: 'right' }); assert.deepEqual(await menu(), ['Expand All', 'Collapse All', 'Open Module Settings', '-', 'Analyze Dependencies…', 'Analyze Backward Dependencies…', 'Analyze Cyclic Dependencies…', 'Analyze Module Dependencies…']);
  calls.length = 0; await pick('Analyze Cyclic'); await wait(async () => calls.filter(call => JSON.stringify(call).includes('dependencies.cyclic')).length, 1); assert.match(JSON.stringify(calls), /\/work\/kit/u);
  await act('closeModules'); assert.deepEqual((await acts()).at(-1), ['hide', 'modules']);
}));

test('the windows ask for a scope and for rules', browser, () => withWindows(async ({ page, start, told, shot, act, acts, button }) => {
  const scopes = [{ id: 'all', label: 'All Places' }, { id: 'project', label: 'Project Files' }, { id: 'named:a', label: 'Mine' }], place = { kind: 'file', path: 'D:\\p\\src\\A.java', label: '…\\src\\A.java' }, dialog = page.getByRole('dialog');
  const radios = () => dialog.locator('input[type=radio]').evaluateAll(list => list.map(item => `${item.checked ? '* ' : ''}${item.closest('label').textContent.trim()}`)), press = name => dialog.getByRole('button', { name, exact: true }).click();
  await start('ask', { kind: 'forward', project: 'shop', module: 'app', place, changes: true, scopes }); await dialog.waitFor(); assert.deepEqual(await radios(), ['Whole project', "Module 'app'", 'Uncommitted files', "* File '…\\src\\A.java'", 'Custom scope:']); await shot('dependencies-scope');
  const box = await dialog.boundingBox(); assert.equal(Math.round(box.width), 513); assert.ok(Math.abs(box.height - 438) <= 14, `438 high in the original, ${box.height} here`);
  assert.deepEqual([await page.getByLabel('Custom scope', { exact: true }).isDisabled(), await page.getByLabel('Do not travel deeper than').isDisabled()], [true, true]);
  await page.getByLabel('Show transitive dependencies').check(); await page.getByLabel('Do not travel deeper than').fill('2'); await press('Analyze'); assert.deepEqual(await told(), { scope: place, tests: true, depth: 2 });
  await start('ask', { kind: 'backward', project: 'shop', module: 'app', place, scopes }); await dialog.waitFor(); assert.equal((await radios())[0], '* Whole project'); await page.getByLabel('Custom scope:').check(); await page.getByLabel('Custom scope', { exact: true }).selectOption('named:a'); await shot('dependencies-backward-scope'); await press('Analyze');
  assert.deepEqual(await told(), { scope: { kind: 'scope', id: 'named:a', label: 'Mine' }, tests: true, within: { kind: 'scope', id: 'all', label: 'All Places' } });
  await start('ask', { kind: 'cyclic', project: 'shop', module: 'app' }); await dialog.waitFor(); await shot('dependencies-cyclic-scope'); await press('OK'); assert.deepEqual(await told(), { scope: { kind: 'module', name: 'app' }, tests: false });
  await start('ask', { kind: 'cyclic', project: 'shop' }); assert.deepEqual(await told(), { scope: { kind: 'project' } });
  await start('ask', { kind: 'modules', project: 'shop', module: 'app' }); await dialog.waitFor(); await shot('dependencies-modules-scope'); await press('Cancel'); assert.equal(await told(), undefined);
  // Rules.
  await page.evaluate(() => { window.answer = { rules: { rules: [{ deny: true, of: 'tests', in: 'production' }], skipImports: false, scopes: [{ id: 'project', label: 'Project Files' }, { id: 'all', label: 'All' }, { id: 'production', label: 'Production' }, { id: 'tests', label: 'Tests' }] } }; });
  await act('show', report()); await acts(); await button('Edit Rules').click(); await dialog.waitFor(); const table = page.getByRole('grid', { name: 'Deny usages of' }), cells = () => table.getByRole('gridcell').allInnerTexts(), add = dialog.getByRole('button', { name: 'Add', exact: true });
  assert.deepEqual(await cells(), ['Tests', 'Production']); await add.first().click(); await table.locator('select').selectOption('project'); await shot('dependencies-rules'); await page.keyboard.press('Enter'); assert.deepEqual(await cells(), ['Tests', 'Production', 'Project Files', 'All']);
  await dialog.getByRole('button', { name: 'Move Up', exact: true }).first().click(); assert.deepEqual(await cells(), ['Project Files', 'All', 'Tests', 'Production']); await add.nth(1).click(); await page.keyboard.press('Escape'); await page.getByLabel('Skip import statements').check(); await press('OK');
  let seen = []; await wait(async () => { seen = [...seen, ...asked(await acts(), 'saveRules')]; return seen; }, [{ do: 'saveRules', skipImports: true, rules: [{ deny: true, of: 'project', in: 'all' }, { deny: true, of: 'tests', in: 'production' }, { deny: false, of: 'all', in: 'all' }] }]);
}));
