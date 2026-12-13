'use strict';

// Appearance & Behavior > Accessibility as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-accessibility-0274.png and
// .json, orig-dg the same). Zoom stages window.zoomLevel, Support screen readers stages editor.accessibilitySupport and each sound box
// with a Code OSS signal stages that signal's sound; Preview Sound plays the signal's sound file.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainSystemSettingsPages.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN SYSTEM SETTINGS PAGES\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN SYSTEM SETTINGS PAGES/m.exec(source)[1];
const rows = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { accessibilityRows, zoomChoices, zoomPercent, zoomLevel };`)();

const signalDefault = { sound: 'auto', announcement: 'auto' };
const open = async ({ mode = 'datagrip', values = {} } = {}) => {
  const writes = [];
  const defaults = { 'window.zoomLevel': 0, 'editor.accessibilitySupport': 'auto' };
  const configurationService = { keys: () => ({ default: [] }),
    inspect: key => ({ value: values[key], userValue: values[key],
      defaultValue: key in defaults ? defaults[key] : key.startsWith('accessibility.signals.') ? signalDefault : undefined }),
    async updateValue(...args) { writes.push(args.slice(0, 2)); } };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'accessibility' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const of = className => all().filter(element => element.className.split(/\s+/).includes(className));
  const box = text => of('rb-dbmisc-box').find(label => label.children[1]?.textContent === text).children[0];
  const tool = text => all().find(element => element.attributes.get('aria-label') === `Preview Sound: ${text}`);
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const toggle = (control, checked) => { control.checked = checked; control.listeners.get('change')(); };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { workbench, all, of, box, tool, button, toggle, apply, writes };
};

test('the rows sit where each original has them, 29 px higher under Breakpoint hit in DataGrip, which has no Build finished', () => {
  const place = (java, text) => rows.accessibilityRows(java, java ? 611 : 625, () => {}).filter(row => row.text === text).map(row => [row.kind, row.top, row.left]);
  assert.deepEqual(place(true, 'Build finished'), [['box', 423, 44]]);
  assert.deepEqual(place(false, 'Build finished'), []);
  for (const [text, idea, kind, left] of [['Events', 365, 'group', 20], ['Breakpoint hit', 394, 'box', 44], ['Test results', 452, 'box', 44],
    ['Status bar progress', 489, 'box', 20], ['Code highlighting', 526, 'group', 20], ['Warning under caret', 642, 'box', 44],
    ['Diff view', 679, 'group', 20], ['Conflict', 795, 'box', 44], ['Editor gutter', 832, 'group', 20],
    ['Editor code folding', 985, 'group', 20], ['Folded code under caret', 1043, 'box', 44]]) {
    assert.deepEqual(place(true, text), [[kind, idea, left]], text);
    assert.deepEqual(place(false, text), [[kind, text === 'Events' || text === 'Breakpoint hit' ? idea : idea - 29, left]], text);
  }
  const tools = rows.accessibilityRows(false, 625, () => {}).filter(row => row.kind === 'tool');
  assert.equal(tools.length, 17);
  assert.ok(tools.every(row => row.left === 234 && row.size === 28));
  assert.equal(tools.find(row => row.label === 'Preview Sound: Line changed').top, 735);
  for (const width of [611, 625])
    assert.ok(rows.accessibilityRows(width === 611, width, () => {}).filter(row => row.kind === 'heading').every(row => row.width === width));
});

test('Zoom names Code OSS zoom levels in percent and back', () => {
  for (const choice of rows.zoomChoices) assert.equal(rows.zoomPercent(rows.zoomLevel(choice)), choice);
  assert.equal(rows.zoomLevel('100%'), 0);
  assert.equal(rows.zoomPercent(1), '120%');
  assert.equal(rows.zoomPercent(undefined), '100%');
});

test('Zoom lists the original choices and stages window.zoomLevel; a level between them is listed in its place', async () => {
  const page = await open({ mode: 'intellij' });
  assert.equal(page.of('rb-settings-heading')[0].textContent, 'Appearance & Behavior › Accessibility');
  const zoom = page.all().find(element => element.attributes.get('aria-label') === 'Zoom:');
  assert.deepEqual([zoom.children.map(option => option.textContent), zoom.value, zoom.disabled], [rows.zoomChoices, '100%', false]);
  zoom.value = '125%'; zoom.listeners.get('change')();
  assert.equal(page.button('Apply').disabled, false);
  await page.apply();
  assert.deepEqual(page.writes, [['window.zoomLevel', Math.log(1.25) / Math.log(1.2)]]);
  const between = await open({ values: { 'window.zoomLevel': 1 } });
  const listed = between.all().find(element => element.attributes.get('aria-label') === 'Zoom:');
  assert.deepEqual([listed.children.map(option => option.textContent).slice(4, 7), listed.value], [['110%', '120%', '125%'], '120%']);
});

test('Support screen readers stages editor.accessibilitySupport on, and clearing it again leaves nothing to apply', async () => {
  const page = await open();
  const box = page.box('Support screen readers');
  assert.deepEqual([box.checked, box.disabled], [false, false]);
  page.toggle(box, true);
  assert.equal(page.button('Apply').disabled, false);
  page.toggle(box, false);
  assert.equal(page.button('Apply').disabled, true);
  page.toggle(box, true);
  await page.apply();
  assert.deepEqual(page.writes, [['editor.accessibilitySupport', 'on']]);
  const saved = await open({ values: { 'editor.accessibilitySupport': 'off' } });
  saved.toggle(saved.box('Support screen readers'), true); saved.toggle(saved.box('Support screen readers'), false);
  assert.equal(saved.button('Apply').disabled, true, 'a saved off comes back when the box is cleared');
});

test('a group box sets the sounds of its members that Code OSS has, and shows mixed when only some are on', async () => {
  const page = await open({ values: { 'accessibility.signals.lineHasError': { sound: 'on', announcement: 'auto' } } });
  const group = page.box('Code highlighting');
  assert.deepEqual([page.box('Error on current line').checked, group.checked, group.indeterminate], [true, false, true]);
  page.toggle(group, true);
  assert.deepEqual(['Error on current line', 'Error under caret', 'Warning on current line', 'Warning under caret'].map(text => page.box(text).checked),
    [true, true, true, true]);
  assert.deepEqual([group.checked, group.indeterminate], [true, false]);
  await page.apply();
  assert.deepEqual(JSON.parse(JSON.stringify(page.writes)), ['positionHasError', 'lineHasWarning', 'positionHasWarning']
    .map(name => [`accessibility.signals.${name}`, { sound: 'on', announcement: 'auto' }]));
  const events = page.box('Events');
  page.toggle(events, true);
  assert.deepEqual([page.box('Breakpoint hit').checked, page.box('Test results').checked, page.box('Test results').disabled, events.checked],
    [true, false, true, true], 'Test results has no Code OSS sound, so the group counts Breakpoint hit only');
  // Apply draws the page again.
  page.toggle(page.box('Error under caret'), false);
  assert.deepEqual([page.box('Code highlighting').checked, page.box('Code highlighting').indeterminate], [false, true]);
});

test('Preview Sound plays the Code OSS sound of the row; rows without one keep the button disabled', async () => {
  const page = await open({ mode: 'intellij' });
  assert.equal(page.tool('Breakpoint hit').disabled, false);
  page.tool('Breakpoint hit').click();
  page.tool('Folded code on current line').click();
  assert.deepEqual(page.workbench.events.filter(event => event[0] === 'play-sound'), [['play-sound', 'break.mp3', true], ['play-sound', 'foldedAreas.mp3', true]]);
  assert.deepEqual(['Build finished', 'Test results', 'Conflict', 'Folded code under caret'].map(text => page.tool(text).disabled), [true, true, true, true]);
  assert.deepEqual(['Use contrast scrollbars', 'Adjust colors for red-green vision deficiency', 'Announce notifications with screen reader']
    .map(text => [page.box(text).checked, page.box(text).disabled]), [[false, true], [false, true], [true, true]]);
  const mode = page.all().find(element => element.attributes.get('aria-label') === 'Announcement mode:');
  assert.deepEqual([mode.children.map(option => option.textContent), mode.disabled], [['After the current output finishes'], true]);
  assert.equal(page.of('rb-dbmisc-link')[0].attributes.get('aria-disabled'), 'true');
});
