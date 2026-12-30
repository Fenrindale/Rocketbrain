'use strict';

// Editor > Font as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-editor-font-0245.png with Typography Settings
// opened (settings-editor-font-typography-0245.png), the font lists (settings-editor-font-popup-list-0245.png,
// settings-editor-font-combos-0245.json) and orig-idea/settings-editor-font-0245.png.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const classes = element => typeof element.className === 'string' ? element.className.split(' ') : [];
const open = async ({ mode = 'datagrip', values = new Map(), options = { page: 'editor-font' } } = {}) => {
  // Values made inside the workbench context have that context's objects, so writes are kept as plain JSON.
  const writes = [];
  const defaults = new Map([['editor.fontFamily', "'JetBrains Mono', monospace"], ['editor.fontSize', 13],
    ['editor.lineHeight', 1.6923], ['editor.fontLigatures', false], ['editor.fontWeight', 'normal'], ['editor.wordWrap', 'off']]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    getValue: key => values.has(key) ? values.get(key) : defaults.get(key),
    async updateValue(key, value, target) { writes.push(JSON.parse(JSON.stringify([key, value, target]))); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const byClass = name => all().filter(element => classes(element).includes(name));
  const one = name => byClass(name)[0];
  const button = text => all().find(element => element.tag === 'button' && element.textContent === text);
  const labelled = text => {
    const label = all().find(element => element.tag === 'label' && element.textContent === text);
    return all().find(element => element.id && element.id === label?.htmlFor);
  };
  const change = (control, value) => { control.value = value; control.listeners.get('change')(); };
  const type = (control, value) => { control.value = value; control.listeners.get('input')(); };
  const toggle = control => { control.checked = !control.checked; control.listeners.get('change')(); };
  const active = () => workbench.root.ownerDocument.activeElement;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, values, all, byClass, one, button, labelled, change, type, toggle, active, flush };
};
const consolas = () => new Map([['editor.fontFamily', "Consolas, 'Courier New', monospace"]]);
const optionTexts = select => descendants(select).filter(element => element.tag === 'option').map(option => option.textContent);

test('Editor > Font shows the font, size, line height, ligatures, the Reader mode note and a closed Typography Settings', async () => {
  const view = await open();
  await view.flush();
  assert.equal(view.one('rb-settings-heading').textContent, 'Editor › Font');
  assert.equal(view.labelled('Font:').value, 'JetBrains Mono');
  assert.equal(view.labelled('Size:').value, '13.0');
  assert.equal(view.labelled('Line height:').value, '1.2', 'a factor of the 18 pixels that a line of the font has by itself');
  const ligatures = view.byClass('rb-font-ligatures')[0];
  assert.equal(descendants(ligatures).find(element => element.tag === 'input').checked, false);
  assert.equal(descendants(ligatures).find(element => element.tag === 'span' && element.textContent).textContent, 'Enable ligatures');
  assert.ok(view.one('rb-font-help').title);
  const note = view.one('rb-font-hint');
  assert.deepEqual(note.children.map(child => child.textContent), ['Also used by ', 'Reader mode']);
  assert.notEqual(note.children[1].disabled, true);
  assert.ok(note.children[1].listeners.get('click'));
  const typography = view.one('rb-font-typography');
  assert.equal(typography.attributes.get('aria-expanded'), 'false');
  assert.equal(view.byClass('rb-font-typography-body').length, 0);
  const sample = view.one('rb-font-sample');
  assert.equal(sample.contentEditable, 'plaintext-only');
  assert.equal(sample.style.fontFamily, "'JetBrains Mono', monospace");
  assert.equal(sample.style.fontSize, '13px');
  assert.equal(sample.style.lineHeight, '22px');
  assert.ok(sample.children.some(line => line.children.some(run => run.tag === 'b' && run.textContent === 'Bold:')));
  assert.equal(view.one('rb-font-preview-note').textContent, 'Type here to try the font');
  const tree = view.byClass('rb-settings-page');
  assert.equal(tree.find(row => row.attributes.get('aria-label') === 'Editor > Font').attributes.get('aria-selected'), 'true');
  assert.deepEqual(optionTexts(view.labelled('Font:')), ['JetBrains Mono'], 'the font that comes along is there on every computer');
});

test('picking fonts with the keyboard keeps the fallback fonts, also after passing one of them', async () => {
  // Installed 0.245.0: going down the list through Courier New dropped it from the fallback fonts.
  const view = await open({ values: consolas() });
  view.change(view.labelled('Font:'), 'Courier New');
  view.change(view.labelled('Font:'), 'Cascadia Mono');
  view.button('Apply').click(); await view.flush();
  assert.deepEqual(view.writes, [['editor.fontFamily', "'Cascadia Mono', 'Courier New', monospace", 2]]);
});

test('the font, size, line height and ligatures stage editor settings and Apply writes them', async () => {
  const view = await open({ values: consolas() });
  view.change(view.labelled('Font:'), 'Cascadia Mono');
  view.type(view.labelled('Size:'), '14');
  view.type(view.labelled('Line height:'), '1.1');
  view.toggle(descendants(view.one('rb-font-ligatures')).find(element => element.tag === 'input'));
  assert.equal(view.one('rb-font-sample').style.fontFamily, "'Cascadia Mono', 'Courier New', monospace");
  assert.equal(view.one('rb-font-sample').style.lineHeight, '22px', '1.1 times the 20 pixels that a line has at 14');
  assert.deepEqual(view.writes, []);
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.fontFamily', "'Cascadia Mono', 'Courier New', monospace", 2], ['editor.fontSize', 14, 2],
    ['editor.lineHeight', 1.5714, 2], ['editor.fontLigatures', true, 2]]);
});

test('the line height stays the same factor when the size changes', async () => {
  const view = await open();
  view.type(view.labelled('Size:'), '20');
  assert.deepEqual([view.labelled('Line height:').value, view.one('rb-font-sample').style.lineHeight], ['1.2', '33px']);
  view.button('Apply').click(); await view.flush();
  // 21 above the line and 6 below it make 27, and 1.2 times that are 33 pixels.
  assert.deepEqual(view.writes, [['editor.fontSize', 20, 2], ['editor.lineHeight', 1.65, 2]]);
});

test('the font that comes along has its weights and variants without being installed, and no fallback font', async () => {
  const view = await open({ options: { settingKey: 'editor.fontWeight' } }); await view.flush();
  // Drawn once more, now that the installed fonts are known.
  view.one('rb-font-typography').click(); view.one('rb-font-typography').click();
  assert.deepEqual(optionTexts(view.labelled('Main weight:')), ['Regular', 'Bold']); assert.equal(view.labelled('Fallback font:').value, '');
  const variants = view.byClass('rb-font-variant').map(label => descendants(label).find(element => element.tag === 'span').textContent);
  assert.deepEqual([variants.length, ...variants.slice(0, 7)], [26, 'Stylistic Set 1', 'Stylistic Set 2', 'Stylistic Set 19', 'Stylistic Set 20', 'Slashed Zero', 'Case Sensitive Forms', 'Character Variant 1']);
});

test('a size or line height outside the original ranges is marked and not staged', async () => {
  const view = await open();
  view.type(view.labelled('Size:'), '3');
  view.type(view.labelled('Line height:'), '9');
  assert.ok(view.labelled('Size:').classList.contains('rb-font-invalid'));
  assert.ok(view.labelled('Line height:').classList.contains('rb-font-invalid'));
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, []);
});

test('Typography Settings sets the main weight and the fallback font; Bold weight has no setting', async () => {
  const view = await open({ values: consolas() });
  view.one('rb-font-typography').click();
  assert.equal(view.one('rb-font-typography').attributes.get('aria-expanded'), 'true');
  assert.ok(view.active() === view.one('rb-font-typography'));
  const main = view.labelled('Main weight:');
  assert.deepEqual(optionTexts(main), ['Regular', 'Bold']);
  assert.equal(main.value, 'normal');
  assert.equal(view.labelled('Bold weight:').disabled, true);
  assert.deepEqual(view.byClass('rb-font-typography-hint').map(hint => hint.textContent),
    ['The weight for bold text in color schemes', 'Used for symbols not supported by the main font']);
  const fallback = view.labelled('Fallback font:');
  assert.equal(fallback.value, 'Courier New');
  assert.equal(optionTexts(fallback)[0], '<None>');
  view.change(main, 'bold');
  view.change(fallback, '');
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.fontWeight', 'bold', 2], ['editor.fontFamily', 'Consolas, monospace', 2]]);
});

test('character variants are font features kept with the ligature choice', async () => {
  const view = await open({ values: new Map([['editor.fontLigatures', "'calt' off, 'liga' off, 'zero'"]]) });
  assert.equal(descendants(view.one('rb-font-ligatures')).find(element => element.tag === 'input').checked, false);
  assert.equal(view.one('rb-font-sample').style.fontFeatureSettings, "'calt' off, 'liga' off, 'zero'");
  view.toggle(descendants(view.one('rb-font-ligatures')).find(element => element.tag === 'input'));
  view.button('Apply').click();
  await view.flush();
  assert.deepEqual(view.writes, [['editor.fontLigatures', "'calt', 'liga', 'zero'", 2]]);
});

test('opening Settings at a font setting focuses its control, with Typography Settings open for the weight', async () => {
  const size = await open({ options: { settingKey: 'editor.fontSize' } });
  assert.equal(size.one('rb-settings-heading').textContent, 'Editor › Font');
  assert.ok(size.active() === size.labelled('Size:'));
  const weight = await open({ mode: 'intellij', options: { settingKey: 'editor.fontWeight' } });
  assert.equal(weight.one('rb-font-typography').attributes.get('aria-expanded'), 'true');
  assert.ok(weight.active() === weight.labelled('Main weight:'));
});

test('Editor > General no longer carries the font size', async () => {
  const view = await open({ options: { page: 'editor-general' } });
  assert.equal(view.all().some(element => element.attributes?.get('aria-label') === 'Font size'), false);
});
