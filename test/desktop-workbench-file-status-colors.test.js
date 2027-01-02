'use strict';

// Version Control > File Status Colors as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-file-status-colors-0268.png
// and .json, -added-0268 and -hijacked-0268 for the right side, -values-0268.txt for each status's color; orig-dg the same list).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { transformSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const flush = () => new Promise(resolve => setImmediate(resolve));
const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainFileStatusColorsPage.ts'), 'utf8');
const body = /^\/\/ BEGIN ROCKETBRAIN FILE STATUS COLORS PAGE\r?\n([\s\S]+?)^\/\/ END ROCKETBRAIN FILE STATUS COLORS PAGE/m.exec(source)[1];
const page = new Function(`${transformSync(body.replace(/^export /gm, ''), { loader: 'ts', target: 'es2022' }).code}
return { hexText, fileStatusRows };`)();

const open = async (mode, stored) => {
  const writes = [], values = new Map(stored ? [['workbench.colorCustomizations', stored]] : []);
  const known = new Map([['workbench.colorCustomizations', {}]]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key), value: values.has(key) ? values.get(key) : known.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : known.get(key),
    async updateValue(key, value, ...rest) { writes.push([key, value === undefined ? undefined : JSON.parse(JSON.stringify(value)), ...rest]); if (value === undefined) values.delete(key); else values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'vcs-file-status-colors' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const find = className => all().find(element => element.className === className);
  const rows = () => all().filter(element => element.className === 'rb-fsc-row');
  const row = name => rows().find(item => item.children[1].textContent === name);
  const state = () => {
    const selected = rows().find(item => item.attributes.get('aria-selected') === 'true');
    const box = find('rb-fsc-check').children[0], swatch = find('rb-fsc-swatch'), restore = find('rb-clone-button rb-fsc-restore');
    return { selected: selected.children[1].textContent, checked: box.checked, box: box.disabled ? 'off' : 'on',
      color: swatch.textContent, swatch: swatch.disabled ? 'off' : 'on', restore: restore.disabled ? 'off' : 'on' };
  };
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const pick = async color => { const picker = find('rb-fsc-picker'); picker.value = color; picker.listeners.get('input')(); };
  const apply = async () => { button('Apply').click(); await flush(); await flush(); };
  return { rows, row, state, button, pick, apply, writes, find };
};

test('hexText writes a CSS color the way the originals show it', () => {
  assert.equal(page.hexText('#73bd79'), '73BD79');
  assert.equal(page.hexText('#abc'), 'AABBCC');
  assert.equal(page.hexText(' rgb(115, 189, 121) '), '73BD79');
  assert.equal(page.hexText('rgba(1, 2, 3, 0.5)'), '01020380');
  assert.equal(page.hexText('rgba(1, 2, 3, 1)'), '010203');
  assert.equal(page.hexText('#12345'), undefined);
  assert.equal(page.hexText('red'), undefined);
});

test('File Status Colors lists the originals\' twenty statuses with their colors, and only Git\'s six can change', async () => {
  assert.equal(page.fileStatusRows.length, 20);
  assert.deepEqual(page.fileStatusRows.filter(row => row[2]).map(row => row[0]),
    ['Added', 'Deleted', 'Ignored', 'Merged with conflicts', 'Modified', 'Unknown']);
  for (const mode of ['intellij', 'datagrip']) {
    const view = await open(mode);
    assert.deepEqual(view.rows().map(item => item.children[1].textContent), page.fileStatusRows.map(row => row[0]));
    assert.deepEqual(view.rows().map(item => item.children[0].textContent).filter(Boolean), []);
    assert.deepEqual(view.state(), { selected: 'Added', checked: true, box: 'on', color: '73BD79', swatch: 'on', restore: 'off' });
    view.row('Hijacked').listeners.get('mousedown')();
    assert.deepEqual(view.state(), { selected: 'Hijacked', checked: false, box: 'off', color: '', swatch: 'off', restore: 'off' });
    view.row('Merged').listeners.get('mousedown')();
    assert.deepEqual(view.state(), { selected: 'Merged', checked: true, box: 'off', color: 'CF84CF', swatch: 'off', restore: 'off' });
    assert.ok(view.find('rb-fsc-note').textContent.startsWith('* '));
  }
});

test('a picked color is staged in the color customizations, keeps the others and goes back with Restore Default', async () => {
  const view = await open('intellij', { 'editor.background': '#101010' });
  view.row('Modified').listeners.get('mousedown')();
  await view.pick('#112233');
  assert.equal(view.row('Modified').children[0].textContent, '*');
  assert.deepEqual(view.state(), { selected: 'Modified', checked: true, box: 'on', color: '112233', swatch: 'on', restore: 'on' });
  assert.equal(view.writes.length, 0, 'the color is staged');
  await view.apply();
  assert.deepEqual(view.writes.map(([key, value]) => [key, value]),
    [['workbench.colorCustomizations', { 'editor.background': '#101010', 'gitDecoration.modifiedResourceForeground': '#112233' }]]);
  view.button('Restore Default').click();
  assert.equal(view.row('Modified').children[0].textContent, '');
  assert.equal(view.state().restore, 'off');
  await view.apply();
  assert.deepEqual(view.writes.at(-1).slice(0, 2), ['workbench.colorCustomizations', { 'editor.background': '#101010' }]);
});

test('without File Status Color a status has the color of other text, and the box brings back what it had', async () => {
  const view = await open('intellij', { 'editor.background': '#101010' }), turn = isOn => { const box = view.find('rb-fsc-check').children[0]; box.checked = isOn; box.listeners.get('change')(); };
  view.row('Modified').listeners.get('mousedown')(); await view.pick('#112233');
  turn(false); assert.deepEqual(view.state(), { selected: 'Modified', checked: false, box: 'on', color: '', swatch: 'off', restore: 'on' }); assert.equal(view.row('Modified').children[0].textContent, '*');
  await view.apply(); const [[, value]] = view.writes; assert.equal(value['editor.background'], '#101010'); assert.match(value['gitDecoration.modifiedResourceForeground'], /^#[0-9a-f]{6}fe$/u);
  turn(true); assert.deepEqual(view.state(), { selected: 'Modified', checked: true, box: 'on', color: '112233', swatch: 'on', restore: 'on' });
  // Opened anew nothing is known of a color from before: the box gives the color of the theme.
  const later = await open('intellij', { 'gitDecoration.deletedResourceForeground': '#ccccccfe' }); later.row('Deleted').listeners.get('mousedown')(); assert.equal(later.state().checked, false);
  const box = later.find('rb-fsc-check').children[0]; box.checked = true; box.listeners.get('change')(); await later.apply(); assert.deepEqual(later.writes.map(([key, value]) => [key, value]), [['workbench.colorCustomizations', undefined]]);
});

test('Restore Default on the only customized color removes the setting, and on an unsaved pick leaves nothing pending', async () => {
  const saved = await open('datagrip', { 'gitDecoration.untrackedResourceForeground': '#FF0000' });
  saved.row('Unknown').listeners.get('mousedown')();
  assert.deepEqual(saved.state(), { selected: 'Unknown', checked: true, box: 'on', color: 'FF0000', swatch: 'on', restore: 'on' });
  assert.equal(saved.row('Unknown').children[0].textContent, '*');
  saved.button('Restore Default').click();
  await saved.apply();
  assert.deepEqual(saved.writes.map(([key, value]) => [key, value]), [['workbench.colorCustomizations', undefined]]);
  const fresh = await open('intellij');
  await fresh.pick('#00AA00');
  assert.equal(fresh.button('Apply').disabled, false);
  fresh.button('Restore Default').click();
  assert.equal(fresh.button('Apply').disabled, true);
});
