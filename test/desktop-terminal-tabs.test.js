'use strict';

// What the tabs of the Terminal tool window do beside showing their sessions (docs/desktop-06010-tool-windows.md): the field for
// another name, the middle button, drawing a tab elsewhere, and the rows of the menus that Code OSS has no command for.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), test = require('node:test'), esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), folder = path.resolve(__dirname, '../desktop/workbench'), css = ['./helpers/webview-palette.css', '../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 500 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!DOCTYPE html><style>${css}</style><style>body { margin: 0 } .monaco-workbench { position: absolute; inset: 0; font: 13px "Segoe UI", sans-serif; color: var(--vscode-foreground); background: var(--vscode-editor-background) } .part { position: absolute; left: 0; right: 0; top: 200px } .part > .title { display: flex; align-items: center; height: 41px }</style>
<main class="monaco-workbench rb-workbench vs-dark"><section class="part panel pane-composite-part"><header class="composite title"><div class="title-label"><h2>Terminal</h2></div><div class="title-actions"></div><button class="rb-tool-header-options" aria-label="Options"></button><button class="rb-tool-header-hide" aria-label="Hide"></button></header></section><textarea aria-label="Shell" style="position:absolute;left:20px;top:300px"></textarea></main>`);
  await page.addScriptTag({ content: esbuild.buildSync({ entryPoints: [path.join(folder, 'rocketbrainFilesHeader.ts')], bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text });
  await page.evaluate(() => {
    const emitter = () => { const heard = new Set(), event = listener => { heard.add(listener); return { dispose: () => heard.delete(listener) }; }; event.fire = () => heard.forEach(listener => listener()); return event; };
    window.called = []; let number = 0;
    // The sessions and their groups as ITerminalGroupService of Code OSS moves them.
    const session = title => { const made = { id: ++number, title, staticTitle: title, titleSource: 0, shellLaunchConfig: {}, async rename(name) { made.title = made.staticTitle = name; made.titleSource = 0; window.called.push('name ' + name); titles.fire(); } }; return made; }, titles = emitter();
    const group = (...names) => ({ terminalInstances: names.map(session), _splitPaneContainer: { _width: 880, _height: 160, setOrientation(way) { window.called.push('way ' + way); }, layout: (width, height) => window.called.push(`size ${width} ${height}`) } });
    const groups = window.groups = { groups: [group('One'), group('Two'), group('Three')], activeGroupIndex: 0, active: undefined, onDidChangeGroups: emitter(), onDidChangeActiveGroup: emitter(), onDidChangeInstances: emitter(),
      get activeInstance() { const own = this.groups[this.activeGroupIndex]?.terminalInstances; return own?.includes(this.active) ? this.active : own?.[0]; },
      setActiveGroupByIndex(index) { this.activeGroupIndex = index; this.onDidChangeActiveGroup.fire(); },
      setActiveInstance(instance) { this.active = instance; this.setActiveGroupByIndex(this.groups.findIndex(item => item.terminalInstances.includes(instance))); },
      moveGroup(source, target) { const from = this.groups.findIndex(item => item.terminalInstances.includes(source)), to = this.groups.findIndex(item => item.terminalInstances.includes(target)), [own] = this.groups.splice(from, 1); this.groups.splice(to, 0, own); this.onDidChangeGroups.fire(); },
      moveInstance(source, target, side) { const from = this.groups.find(item => item.terminalInstances.includes(source)), to = this.groups.find(item => item.terminalInstances.includes(target)); from.terminalInstances.splice(from.terminalInstances.indexOf(source), 1); to.terminalInstances.splice(to.terminalInstances.indexOf(target) + (side === 'after' ? 1 : 0), 0, source); this.groups = this.groups.filter(item => item.terminalInstances.length); this.onDidChangeGroups.fire(); },
      unsplitInstance(instance) { const from = this.groups.find(item => item.terminalInstances.includes(instance)); from.terminalInstances.splice(from.terminalInstances.indexOf(instance), 1); this.groups.push({ ...group(), terminalInstances: [instance] }); this.onDidChangeGroups.fire(); } };
    window.view = { _terminalGroupService: groups, _terminalProfileService: { availableProfiles: [] }, _terminalService: { onAnyInstanceTitleChange: titles, async safeDisposeTerminal(instance) { window.called.push('end ' + instance.title); for (const item of groups.groups) item.terminalInstances = item.terminalInstances.filter(one => one !== instance); const active = groups.groups[groups.activeGroupIndex]; groups.groups = groups.groups.filter(item => item.terminalInstances.length); groups.activeGroupIndex = Math.max(0, groups.groups.indexOf(active)); groups.onDidChangeGroups.fire(); } } };
    window.actions = { async run(id) { window.called.push(id); if (id.endsWith('.focus')) document.querySelector('textarea').focus(); if (id.endsWith('.split')) { const own = groups.groups[groups.activeGroupIndex]; own.terminalInstances.push(session(own.terminalInstances[0].title)); groups.onDidChangeInstances.fire(); } }, menu() {}, error(error) { throw error; } };
    window.does = name => rb.runTerminalTab(window.view, name, window.actions.run); window.has = name => rb.terminalTabOption(window.view, name);
    rb.updateTerminalHeader(document.querySelector('.rb-tool-header-options'), window.view, window.actions);
  });
  const called = () => page.evaluate(() => window.called.splice(0)), tab = name => page.getByRole('tab', { name, exact: true }), tabs = () => page.$$eval('.rb-terminal-tab', list => list.map(item => (item.getAttribute('aria-selected') === 'true' ? '*' : '') + item.getAttribute('aria-label')));
  return { page, errors, called, tab, tabs, does: name => page.evaluate(name => window.does(name), name), has: name => page.evaluate(name => window.has(name), name), sessions: () => page.evaluate(() => window.groups.groups.map(item => item.terminalInstances.map(one => one.title).join('+'))) };
}

test('a second press on a tab gives its session another name', { skip: runtime.skip }, async t => {
  const { page, errors, called, tab, tabs } = await open(t), field = page.getByRole('textbox', { name: 'Session name', exact: true });
  await tab('Two').dblclick(); await field.waitFor(); await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Session name');
  assert.deepEqual(await tabs(), ['One', '*Two', 'Three']); assert.deepEqual(await page.evaluate(() => { const own = document.activeElement; return [own.value, own.selectionStart, own.selectionEnd]; }), ['Two', 0, 3]);
  const place = await page.locator('.rb-session-name').boundingBox(), own = await tab('Two').boundingBox(); assert.ok(place.y + place.height <= own.y && Math.abs(place.x + place.width / 2 - own.x - own.width / 2) < 2, JSON.stringify([place, own]));
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'terminal-name.png') });
  await called(); await field.fill('Server'); await page.keyboard.press('Enter'); assert.deepEqual(await called(), ['name Server', 'workbench.action.terminal.focus']); assert.deepEqual(await tabs(), ['One', '*Server', 'Three']); assert.equal(await field.count(), 0);
  // Another folder in the shell: Code OSS tells that the title comes from the settings now, and keeps the name.
  await page.evaluate(() => { const { groups, onDidChangeInstances } = window.groups; groups[1].terminalInstances[0].titleSource = 3; onDidChangeInstances.fire(); }); assert.deepEqual(await tabs(), ['One', '*Server', 'Three']);
  // Escape, no name at all and a press elsewhere leave it as it is.
  await page.evaluate(() => window.does('rename')); await field.fill('Other'); await page.keyboard.press('Escape'); assert.equal(await field.count(), 0);
  await page.evaluate(() => window.does('rename')); await field.fill('  '); await page.keyboard.press('Enter'); assert.equal(await field.count(), 0);
  await page.evaluate(() => window.does('rename')); await field.fill('Other'); await page.mouse.click(700, 60); assert.equal(await field.count(), 0);
  assert.deepEqual((await called()).filter(name => name.startsWith('name')), []); assert.deepEqual(await tabs(), ['One', '*Server', 'Three']); assert.deepEqual(errors, []);
});

test('the middle button ends a session, and a tab that is drawn over another one takes its place', { skip: runtime.skip }, async t => {
  const { page, errors, called, tab, tabs } = await open(t), middle = async name => { const box = await tab(name).boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
  const [x, y] = await middle('One'), [far] = await middle('Three'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 3, y); assert.deepEqual(await tabs(), ['*One', 'Two', 'Three']);
  await page.mouse.move(far + 4, y, { steps: 12 }); await page.mouse.up(); assert.deepEqual(await tabs(), ['Two', 'Three', '*One']);
  // One that is not on show keeps the other one on show: the press chooses it, as every press does.
  const [from, line] = await middle('Three'), [to] = await middle('Two'); await page.mouse.move(from, line); await page.mouse.down(); await page.mouse.move(to - 4, line, { steps: 8 }); await page.mouse.up(); assert.deepEqual((await tabs()).map(name => name.replace('*', '')), ['Three', 'Two', 'One']);
  await called(); await tab('Two').click({ button: 'middle' }); assert.deepEqual(await called(), ['end Two']); assert.deepEqual((await tabs()).map(name => name.replace('*', '')), ['Three', 'One']); assert.deepEqual(errors, []);
});

test('the rows of the menus split a session, move it beside another one and end the others', { skip: runtime.skip }, async t => {
  const { page, errors, called, tabs, does, has, sessions } = await open(t); assert.deepEqual([await has('many'), await has('split')], [true, false]);
  await does('splitRight'); assert.deepEqual(await called(), ['way 1', 'size 880 160', 'workbench.action.terminal.split']); assert.deepEqual(await sessions(), ['One+One', 'Two', 'Three']); assert.equal(await has('split'), true);
  await does('splitDown'); assert.deepEqual(await called(), ['way 0', 'size 880 160', 'workbench.action.terminal.split']); assert.deepEqual(await sessions(), ['One+One+One', 'Two', 'Three']);
  await does('unsplit'); assert.deepEqual(await sessions(), ['One', 'Two', 'Three', 'One', 'One']); assert.equal(await has('split'), false); assert.equal((await tabs())[0][0], '*'); await called();
  // The session goes to the one before it, and the first one to the one after it.
  await page.evaluate(() => window.groups.setActiveGroupByIndex(2)); await does('moveDown'); assert.deepEqual(await sessions(), ['One', 'Two+Three', 'One', 'One']); assert.deepEqual(await called(), ['way 0', 'size 880 160']); assert.equal(await page.evaluate(() => window.groups.activeInstance.title), 'Three'); assert.equal((await tabs()).findIndex(name => name[0] === '*'), 1);
  await page.evaluate(() => window.groups.setActiveGroupByIndex(0)); await does('moveRight'); assert.deepEqual(await sessions(), ['Two+Three+One', 'One', 'One']); await called();
  await does('closeOthers'); assert.deepEqual(await called(), ['end One', 'end One']); assert.deepEqual(await sessions(), ['Two+Three+One']); assert.deepEqual([await has('many'), await has('split')], [false, true]);
  // Nothing to move beside.
  await does('moveRight'); assert.deepEqual(await sessions(), ['Two+Three+One']); assert.equal(await page.evaluate(() => window.rb.terminalTabOption(undefined, 'many')), false); assert.deepEqual(errors, []);
});
