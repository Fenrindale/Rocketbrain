'use strict';

// Settings › Appearance & Behavior › File Colors in both modes and the colors it gives to editor tabs and Project rows. Originals:
// orig-idea/settings-file-colors-0286.png, -add-0286.png, -add-colors-0286.png, -color-popup-0286.png, -off-0287.png and
// -custom-0287.png, project-view-colors-tests-0286.png, editor-tab-colors-0287.png; orig-dg/settings-file-colors-0227.png, -add-0287.png.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');

const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
const runtime = browserRuntime();
// The painter asks for the rows and tabs of one drawing together, on the next timer.
const settle = async () => { for (let i = 0; i < 3; i++) await wait(5); };

// files: the scopes of each file, as src/file-colors.js would find them.
function setup(mode, { files = {}, scopes = [], profileStorage = new Map(), workspaceFolders = [folder] } = {}) {
  const calls = [], commands = { answer: true };
  const externalCommands = {
    'rocketbrain.fileColors.match': async request => {
      calls.push(JSON.parse(JSON.stringify(request)));
      if (!commands.answer) throw Error('command not found');
      return { matches: request.items.map(item => Array.from(request.scopeIds).find(id => (files[item] || []).includes(id)) ?? null) };
    },
    'rocketbrain.db.fileScopesState': () => ({ revision: 0, scopes })
  };
  const workbench = createWorkbench(mode, false, 1, [], { profileStorage, workspaceFolders, externalCommands });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const labelled = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = label => all().find(element => element.tag === 'button' && (element.textContent === label || element.attributes.get('aria-label') === label));
  const menu = name => all().find(element => element.attributes.get('role') === 'menu' && element.attributes.get('aria-label') === name);
  const items = name => (menu(name)?.children || []).filter(element => element.attributes.get('role') === 'menuitem');
  const label = element => element.attributes.get('aria-label') || element.textContent;
  const rows = () => all().filter(element => element.className?.startsWith('rb-file-color-row')).map(row => {
    const color = descendants(row).find(element => element.tag === 'select');
    return [row.attributes.get('aria-label'), color.value, row.attributes.get('aria-selected') === 'true'];
  });
  const choose = (control, value) => { control.value = value; control.listeners.get('change')(); };
  const open = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' }); await settle(); };
  const add = (scope, color) => { button('Add').click(); items('Scopes').find(item => label(item) === scope).click(); items('Colors').find(item => label(item) === color).click(); };
  const element = dataset => { const made = workbench.root.ownerDocument.createElement('div'); Object.assign(made.dataset, dataset); return made; };
  const draw = async dataset => { const made = element(dataset); workbench.drawn(made); await settle(); return made; };
  const color = made => made.dataset.rbFileColor === undefined ? undefined : made.style['--rb-file-color'];
  const stored = () => [...profileStorage].filter(([key]) => key.startsWith('rocketbrain.workbench.fileColors.'));
  return { workbench, calls, commands, files, all, labelled, button, menu, items, label, rows, choose, open, add, draw, color, stored };
}

test('each mode starts with the rows of its original and offers its scopes and colors under Add', async () => {
  const idea = setup('intellij', { scopes: [{ id: 'scope:sql', name: 'SQL files', pattern: 'file:*.sql' }] });
  await idea.open();
  assert.deepEqual(idea.rows(), [['Non-Project Files', 'yellow', false], ['Tests', 'green', false]]);
  const line = idea.all().find(element => element.className === 'rb-settings-line');
  assert.deepEqual(line.children.map(row => [row.children[0].textContent, row.children[1].checked, row.children[1].disabled]),
    [['Enable file colors', true, false], ['Use in editor tabs', true, false], ['Use in project view', true, false]]);
  const toolbar = idea.all().find(element => element.className === 'rb-file-colors-toolbar');
  assert.deepEqual(toolbar.children.map(tool => [idea.label(tool), tool.disabled]), [['Add', false], ['Remove', true], ['Up', true], ['Down', true]]);
  assert.deepEqual(idea.all().filter(element => element.attributes.get('role') === 'columnheader').map(cell => cell.textContent), ['Scope', 'Color', 'Share through VCS']);
  assert.equal(idea.labelled('Share Tests through VCS').disabled, true);
  idea.button('Add').click();
  assert.deepEqual(idea.items('Scopes').map(idea.label), ['Project Files', 'All', 'Non-Project Files', 'Scratches and Consoles', 'Production', 'Tests', 'Markdown', 'Open Files', 'SQL files']);
  assert.equal(idea.menu('Colors'), undefined);
  idea.items('Scopes')[5].click();
  assert.deepEqual(idea.items('Colors').map(idea.label), ['Blue', 'Gray', 'Green', 'Orange', 'Rose', 'Violet', 'Yellow', 'Custom']);
  assert.equal(idea.menu('Colors').style.top, '148px', 'the colors open beside the row of the scope');
  const grid = setup('datagrip');
  await grid.open();
  assert.deepEqual(grid.rows(), [['Non-Project Files', 'yellow', false]]);
  grid.button('Add').click();
  assert.deepEqual(grid.items('Scopes').map(grid.label), ['All', 'Non-Project Files', 'Scratches and Consoles', 'Markdown', 'Open Files']);
});

test('Add works from the keyboard, a scope can have more than one row, and the list keeps its order', async () => {
  const page = setup('intellij');
  await page.open();
  const press = (menu, at, key) => { let handled = 0; page.menu(menu).listeners.get('keydown')({ key, target: page.items(menu)[at], preventDefault() { handled++; }, stopPropagation() {} }); return handled; };
  page.button('Add').click();
  assert.equal(page.workbench.activeElement, page.items('Scopes')[0]);
  assert.equal(press('Scopes', 0, 'ArrowUp'), 1); assert.equal(page.workbench.activeElement, page.items('Scopes')[7]);
  assert.equal(press('Scopes', 5, 'x'), 0);
  press('Scopes', 5, 'ArrowRight'); assert.equal(page.workbench.activeElement, page.items('Colors')[0]);
  press('Colors', 0, 'ArrowLeft'); assert.equal(page.menu('Colors'), undefined); assert.ok(page.menu('Scopes'));
  press('Scopes', 0, 'Escape'); assert.equal(page.menu('Scopes'), undefined);
  page.add('Tests', 'Rose'); page.add('Markdown', 'Blue');
  assert.deepEqual(page.rows(), [['Non-Project Files', 'yellow', false], ['Tests', 'green', false], ['Tests', 'rose', false], ['Markdown', 'blue', true]]);
  page.button('Up').click(); page.button('Up').click();
  assert.deepEqual(page.rows().map(row => row[0] + (row[2] ? '*' : '')), ['Non-Project Files', 'Markdown*', 'Tests', 'Tests']);
  page.button('Down').click(); page.button('Remove').click();
  assert.deepEqual(page.rows().map(row => row[0] + (row[2] ? '*' : '')), ['Non-Project Files', 'Tests', 'Tests*']);
  page.button('Cancel').click();
  assert.deepEqual(page.stored(), [], 'Cancel saves nothing');
});

test('turning file colors off greys the two other boxes; Custom takes a color of the user, and a closed picker changes nothing', async () => {
  const page = setup('intellij');
  await page.open();
  page.labelled('Enable file colors').checked = false; page.labelled('Enable file colors').listeners.get('change')();
  assert.deepEqual(['Use in editor tabs', 'Use in project view'].map(name => [page.labelled(name).checked, page.labelled(name).disabled]), [[true, true], [true, true]]);
  page.labelled('Enable file colors').checked = true; page.labelled('Enable file colors').listeners.get('change')();
  page.choose(page.labelled('Color for Tests'), 'custom');
  assert.equal(page.labelled('Color for Tests').value, 'green', 'the box keeps its color until one is picked');
  const picker = page.labelled('Choose scope color');
  assert.deepEqual([picker.type, picker.value], ['color', '#ffffff']);
  page.choose(picker, '#AA3377');
  assert.deepEqual(page.rows()[1], ['Tests', 'custom', true]);
  assert.equal(page.labelled('Color for Tests').style.backgroundColor, '#aa3377');
  page.choose(page.labelled('Color for Non-Project Files'), 'violet');
  page.button('Apply').click(); await settle();
  assert.deepEqual(page.stored().map(([key, value]) => [key.split(':')[0], JSON.parse(value)]), [['rocketbrain.workbench.fileColors.java.v1',
    { enabled: true, editorTabs: true, projectView: true, associations: [{ scopeId: 'non-project', color: 'violet' }, { scopeId: 'tests', color: '#aa3377' }] }]]);
});

test('tabs and Project rows take the color of the first scope in the list, and follow the two boxes', async () => {
  const test1 = 'file:///workspace/demo/src/test/java/AppTest.java', notes = 'file:///workspace/demo/notes.md', outside = 'file:///elsewhere/note.txt';
  const page = setup('intellij', { files: { [test1]: ['tests', 'project-files'], [notes]: ['markdown', 'project-files'], [outside]: ['non-project'] } });
  const row = await page.draw({ rocketbrainItem: `1/${test1}` }), plain = await page.draw({ rocketbrainItem: `1/${notes}` });
  const tab = await page.draw({ rocketbrainResource: outside }), nothing = await page.draw({ rocketbrainResource: '' });
  assert.deepEqual([row, plain, tab, nothing].map(page.color), ['var(--rb-file-color-green)', undefined, 'var(--rb-file-color-yellow)', undefined]);
  assert.deepEqual(page.calls[0], { scopeIds: ['non-project', 'tests'], items: [test1] });
  // A file already asked for is painted as it is drawn, without another question.
  const count = page.calls.length, again = page.workbench.root.ownerDocument.createElement('div');
  again.dataset.rocketbrainItem = `1/${test1}`; page.workbench.drawn(again);
  assert.equal(page.color(again), 'var(--rb-file-color-green)'); assert.equal(page.calls.length, count);
  // Code OSS draws another item into the same row.
  row.dataset.rocketbrainItem = `1/${notes}`; page.workbench.drawn(row);
  assert.equal(page.color(row), undefined);
  row.dataset.rocketbrainItem = `1/${test1}`; page.workbench.drawn(row);
  await page.open();
  page.add('Project Files', 'Blue');
  assert.equal(page.color(plain), undefined, 'a staged row paints nothing');
  page.button('Apply').click(); await settle();
  assert.deepEqual([row, plain, tab].map(page.color), ['var(--rb-file-color-green)', 'var(--rb-file-color-blue)', 'var(--rb-file-color-yellow)']);
  page.button('Up').click(); page.button('Apply').click(); await settle();
  assert.equal(page.color(row), 'var(--rb-file-color-blue)', 'the scope higher in the list decides');
  page.labelled('Use in project view').checked = false; page.labelled('Use in project view').listeners.get('change')();
  page.button('Apply').click(); await settle();
  assert.deepEqual([row, plain, tab].map(page.color), [undefined, undefined, 'var(--rb-file-color-yellow)']);
  page.labelled('Enable file colors').checked = false; page.labelled('Enable file colors').listeners.get('change')();
  page.button('Apply').click(); await settle();
  assert.equal(page.color(tab), undefined);
});

test('rows of a view hidden during the change keep their place and get their color back', async () => {
  const item = 'file:///workspace/demo/src/test/java/AppTest.java';
  const page = setup('intellij', { files: { [item]: ['tests'] } });
  const row = await page.draw({ rocketbrainItem: `1/${item}` });
  assert.equal(page.color(row), 'var(--rb-file-color-green)');
  // Database mode takes the Project view out of the page; its rows are not drawn again when it returns.
  row.isConnected = false;
  page.workbench.updateContext('rocketbrain.workspaceMode', 'datagrip'); await settle();
  assert.equal(page.color(row), undefined);
  page.workbench.updateContext('rocketbrain.workspaceMode', 'intellij'); await settle();
  row.isConnected = true;
  assert.equal(page.color(row), 'var(--rb-file-color-green)');
});

test('rows drawn before the extension runs are asked for again when its revision arrives, and each mode keeps its own rows', async () => {
  const item = 'file:///workspace/demo/src/test/java/AppTest.java';
  const page = setup('intellij', { files: { [item]: ['tests'] } });
  page.commands.answer = false;
  const row = await page.draw({ rocketbrainItem: `1/${item}` });
  assert.equal(page.color(row), undefined); assert.equal(page.calls.length, 1);
  page.commands.answer = true;
  page.workbench.updateContext('rocketbrain.fileColors.revision', 1); await settle();
  assert.equal(page.color(row), 'var(--rb-file-color-green)');
  // The file left the scope: the row keeps its color until the answer, then drops it.
  page.files[item] = [];
  page.workbench.updateContext('rocketbrain.fileColors.revision', 2);
  assert.equal(page.color(row), 'var(--rb-file-color-green)');
  await settle(); assert.equal(page.color(row), undefined);
  page.files[item] = ['tests'];
  page.workbench.updateContext('rocketbrain.workspaceMode', 'datagrip'); await settle();
  assert.equal(page.color(row), undefined, 'DataGrip has no Tests row');
  await page.open(); page.add('All', 'Gray'); page.button('OK').click(); await settle();
  page.workbench.updateContext('rocketbrain.workspaceMode', 'intellij'); await settle();
  assert.equal(page.color(row), 'var(--rb-file-color-green)');
  assert.deepEqual(page.stored().map(([key]) => key.split(':')[0]), ['rocketbrain.workbench.fileColors.v1']);
});

test('Manage scopes… opens the Scopes page, and the last of 32 named scopes can be added', async () => {
  const scopes = Array.from({ length: 32 }, (_, index) => ({ id: `scope:s${index + 1}`, name: `Scope ${index + 1}`, pattern: 'file:*.sql' }));
  const page = setup('datagrip', { scopes });
  await page.open();
  page.add('Scope 32', 'Orange');
  assert.deepEqual(page.rows().at(-1), ['Scope 32', 'orange', true]);
  page.button('Manage scopes…').click(); await settle();
  assert.ok(page.all().some(element => element.textContent === 'Appearance & Behavior › Scopes'));
});

test('Notifications is a page of both modes, and hidden balloons are hidden in both', async () => {
  const key = 'rocketbrain.database.displayBalloonNotifications', values = new Map([[key, true], ['workbench.notifications.position', 'bottom-right']]);
  let changed;
  const configurationService = { keys: () => ({ default: [...values.keys()] }), getValue: name => values.get(name),
    inspect: name => ({ defaultValue: name === key ? true : 'bottom-right', userValue: values.get(name) }),
    onDidChangeConfiguration(listener) { changed = listener; return { dispose() {} }; },
    async updateValue(name, value) { values.set(name, value); changed?.({ affectsConfiguration: asked => asked === name }); } };
  for (const mode of ['intellij', 'datagrip']) {
    values.set(key, true);
    const workbench = createWorkbench(mode, false, 1, [], { configurationService, workspaceFolders: [folder] });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'notifications' }); await settle();
    const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
    const box = all().find(element => element.attributes.get('aria-label') === 'Display balloon notifications');
    assert.ok(box, mode); assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'shown');
    box.checked = false; box.listeners.get('change')();
    all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await settle();
    assert.equal(workbench.root.dataset.rocketbrainDatabaseBalloons, 'hidden', mode);
  }
});

test('a colored row is painted across the tree and a colored tab in full only while its editors are in use', { skip: runtime.skip }, async t => {
  const stylesheet = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const green = 'data-rb-file-color="x" style="--rb-file-color: var(--rb-file-color-green)"';
  await page.setContent(`<style>body { margin: 0; background: #191a1c; } .monaco-list-row { height: 22px; width: 300px; } .monaco-list-row.selected { background: rgb(40, 60, 110); }
    .tab { background: transparent !important; width: 90px; height: 30px; } .tab-fill { width: 90px; height: 30px; background: rgb(0, 0, 0); }</style>
    <main class="monaco-workbench rb-workbench vs-dark"><button id="tree">tree</button>
      <div class="monaco-list"><div id="row" class="monaco-list-row" ${green}>AppTest</div><div id="chosen" class="monaco-list-row selected" ${green}>AppTest</div><div id="plain" class="monaco-list-row">App</div></div>
      <div class="part editor"><div class="editor-group-container active">
        <div id="active" class="tab active" ${green}><div class="tab-fill"></div></div><div id="other" class="tab" ${green}><div class="tab-fill"></div></div>
        <div id="old" class="tab active" ${green}></div><div id="bare" class="tab"><div class="tab-fill"></div></div><textarea id="editor"></textarea>
      </div></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const read = () => page.evaluate(() => {
    const color = (id, inner) => { const element = document.getElementById(id); return getComputedStyle(inner ? element.querySelector('.tab-fill') : element).backgroundColor; };
    return { row: color('row'), chosen: color('chosen'), plain: color('plain'), active: color('active', true), other: color('other', true), old: color('old'), bare: color('bare', true) };
  });
  await page.focus('#tree');
  const away = await read();
  assert.equal(away.row, 'rgb(29, 40, 29)'); assert.equal(away.chosen, 'rgb(40, 60, 110)'); assert.equal(away.plain, 'rgba(0, 0, 0, 0)');
  assert.match(away.active, /0\.4\)$/u); assert.equal(away.active, away.other); assert.equal(away.bare, 'rgb(0, 0, 0)');
  await page.focus('#editor');
  const used = await read();
  assert.equal(used.active, 'rgb(29, 40, 29)'); assert.equal(used.old, 'rgb(29, 40, 29)'); assert.equal(used.other, away.other);
});

test('File Colors rows are 28 px with the color over the whole cell, and Add indents Production and Tests', { skip: runtime.skip }, async t => {
  const stylesheet = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const item = (name, extra = '') => `<button class="rb-file-colors-add-item${extra}"><span class="codicon" style="width: 16px"></span><span class="rb-file-colors-add-name">${name}</span></button>`;
  await page.setContent(`<main class="monaco-workbench rb-workbench vs-dark" style="font: 13px sans-serif"><div class="rb-settings-dialog" style="width: 800px"><div class="rb-settings-content">
    <div class="rb-file-colors-table"><div class="rb-file-colors-list">${['a', 'b'].map(id => `<div class="rb-file-color-row" id="${id}"><span class="rb-settings-field-name">Tests</span>
      <span class="rb-file-color-cell"><select class="rb-file-color-select"><option>Green</option></select></span><span><input class="rb-settings-input" type="checkbox" disabled></span></div>`).join('')}</div>
      <div class="rb-file-colors-add-menu">${item('Scratches and Consoles')}${item('Production', ' rb-file-colors-add-indent')}</div></div></div></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const read = await page.evaluate(() => {
    const box = element => { const b = element.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
    const row = document.getElementById('a'), items = [...document.querySelectorAll('.rb-file-colors-add-item')], name = document.querySelector('.rb-file-colors-add-name');
    return { row: box(row), next: box(document.getElementById('b')), cell: box(row.children[1]), select: box(row.querySelector('select')), share: box(row.querySelector('input')),
      scheme: getComputedStyle(row.querySelector('input')).colorScheme, indent: items.map(element => getComputedStyle(element).paddingLeft), size: getComputedStyle(items[0]).fontSize, cut: name.scrollWidth > name.clientWidth };
  });
  // orig-idea/settings-file-colors-0286.png: rows at 168 and 196, the color from 470 to 671 without a gap above or below.
  assert.equal(read.row[3], 28); assert.equal(read.next[1] - read.row[1], 28);
  assert.deepEqual(read.select, read.cell);
  assert.deepEqual(read.share.slice(2), [16, 16]); assert.equal(read.scheme, 'dark');
  assert.deepEqual(read.indent, ['8px', '28px']); assert.equal(read.size, '13px'); assert.equal(read.cut, false);
});
