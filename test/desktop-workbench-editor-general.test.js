'use strict';

// Editor > General as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-editor-general-0245.json with the scrolled
// shots settings-editor-general-0/-420/-840-0245.png, and the same files in orig-idea.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { editorSettingDefaults } = require('./helpers/editor-setting-defaults');

const defaults = () => new Map([['editor.mouseWheelZoom', false], ['editor.dragAndDrop', true], ['editor.wrappingIndent', 'same'],
  ['editor.scrollBeyondLastLine', false], ['editor.cursorSurroundingLines', 1], ['editor.smoothScrolling', true],
  ['editor.copyWithSyntaxHighlighting', true], ['files.trimTrailingWhitespace', true], ['files.trimFinalNewlines', false],
  ['rocketbrain.editor.trailingSpacesLines', 'changed'], ['rocketbrain.editor.keepTrailingSpacesOnCaretLine', true],
  ['files.insertFinalNewline', false], ['editor.fontSize', 14], ['editor.wordWrap', 'off'], ...editorSettingDefaults()]);
const open = async ({ mode = 'datagrip', options = { page: 'editor-general' } } = {}) => {
  const writes = [], values = new Map(), known = defaults();
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push(JSON.parse(JSON.stringify([key, value, target]))); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = label => all().find(element => element.tag === 'button' && element.textContent === label);
  const name = element => element.children.find(child => child.className?.startsWith('rb-settings-field-name'))?.textContent;
  const rows = () => all().filter(element => element.className?.split(' ').includes('rb-settings-field'));
  const row = label => rows().find(element => name(element) === label);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { workbench, writes, all, control, button, name, rows, row, flush };
};
const check = (control, checked) => { control.checked = checked; control.listeners.get('change')(); };

test('Editor > General has the groups and rows of the original form', async () => {
  const { all, rows, name } = await open();
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['Mouse Control', 'Soft Wraps', 'Virtual Space', 'Scroll Offset', 'Caret Movement', 'Scrolling', 'Rich-Text Copy', 'On Save']);
  assert.deepEqual(rows().map(name), ['Change font size with Ctrl+Mouse Wheel in:', 'Change the font size in',
    'Move code fragments with drag-and-drop', 'Soft-wrap these files:', 'Soft-wrap file patterns',
    "Use the original line's indent for wrapped fragments", 'Add additional indent:',
    'Only show soft-wrap indicators for the current line', 'Allow caret placement:', 'After the end of line', 'Inside tabs',
    'Show virtual space at the bottom of the file', 'Vertical scroll offset:', 'Vertical scroll jump:', 'Horizontal scroll offset:',
    'Horizontal scroll jump:', 'When moving by words:', 'Upon line break:', 'Enable smooth scrolling', 'Caret behavior:',
    'Copy (Ctrl+C) as rich text', 'Color scheme for copied fragment:', 'Remove trailing spaces on:',
    'Lines to remove trailing spaces on', 'Keep trailing spaces on caret line',
    'Remove trailing blank lines at the end of saved files', 'Ensure every saved file ends with a line break']);
  // The Rocketbrain-only Soft wrap row and the font size, now in Editor > Font, are gone.
  assert.equal(rows().some(element => ['Soft wrap', 'Font size'].includes(name(element))), false);
  // Rows on one line in the original: the patterns after their check box, the two caret places after their caption, and the
  // lines choice after Remove trailing spaces on.
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-line').map(line => line.children.map(name)),
    [['Soft-wrap these files:', 'Soft-wrap file patterns'], ['Allow caret placement:', 'After the end of line', 'Inside tabs'],
      ['Remove trailing spaces on:', 'Lines to remove trailing spaces on']]);
});

test('the rows show the editor settings and keep the recorded value where Rocketbrain has no behavior', async () => {
  const { control, row } = await open();
  const state = label => [control(label).checked, control(label).disabled];
  assert.deepEqual(state('Change font size with Ctrl+Mouse Wheel in:'), [false, false]);
  // The choice waits for the check box above it, as in the original.
  assert.deepEqual([state('Active editor'), state('All editors')], [[true, true], [false, true]]);
  assert.ok(row('Change the font size in').classList.contains('rb-settings-indented-field'));
  assert.deepEqual(state('Move code fragments with drag-and-drop'), [true, false]);
  assert.equal(row('Move code fragments with drag-and-drop').children.find(child => child.className === 'rb-settings-suffix')
    .textContent, 'Hold Ctrl while dragging to copy instead');
  assert.deepEqual(state('Soft-wrap these files:'), [true, false]);
  assert.deepEqual([control('Soft-wrap file patterns').value, control('Soft-wrap file patterns').disabled],
    ['*.md; *.txt; *.rst; *.adoc', false]);
  const hint = row('Soft-wrap file patterns').children.find(child => child.className === 'rb-settings-field-description');
  assert.deepEqual([hint.textContent, hint.hidden], ['* and ? match any text and one character; put ; between patterns', false]);
  assert.deepEqual(state("Use the original line's indent for wrapped fragments"), [true, false]);
  assert.deepEqual([control('Add additional indent:').value, control('Add additional indent:').disabled], ['0', false]);
  assert.ok(row('Add additional indent:').classList.contains('rb-settings-indented-field'));
  assert.deepEqual(state('Only show soft-wrap indicators for the current line'), [true, false]);
  assert.deepEqual([state('After the end of line'), state('Inside tabs')], [[false, true], [false, true]]);
  assert.deepEqual(state('Show virtual space at the bottom of the file'), [false, false]);
  assert.deepEqual(['Vertical scroll offset:', 'Vertical scroll jump:', 'Horizontal scroll offset:', 'Horizontal scroll jump:']
    .map(label => [control(label).value, control(label).disabled]), [['1', false], ['0', false], ['3', false], ['0', false]]);
  assert.deepEqual(['When moving by words:', 'Upon line break:'].map(label => {
    const select = control(label); return [select.children.find(option => option.value === select.value)?.textContent, select.disabled];
  }), [['Jump to the current word boundaries (DataGrip default)', false],
    ['Jump to the next/previous line boundaries (DataGrip default)', false]]);
  assert.deepEqual(state('Enable smooth scrolling'), [true, false]);
  assert.deepEqual([state('Keep the caret in place, scroll editor canvas'), state('Move caret, minimize editor scrolling')],
    [[true, false], [false, false]]);
  assert.deepEqual(state('Copy (Ctrl+C) as rich text'), [true, false]);
  assert.equal(control('Color scheme for copied fragment:').disabled, true);
  assert.deepEqual(state('Remove trailing spaces on:'), [true, false]);
  assert.deepEqual([control('Lines to remove trailing spaces on').value, control('Lines to remove trailing spaces on').disabled],
    ['changed', false]);
  assert.deepEqual(state('Keep trailing spaces on caret line'), [true, false]);
  assert.deepEqual(state('Remove trailing blank lines at the end of saved files'), [false, false]);
  assert.deepEqual(state('Ensure every saved file ends with a line break'), [false, false]);
});

test('IntelliJ IDEA names the IDE in the Caret Movement values', async () => {
  const { control } = await open({ mode: 'intellij' });
  assert.deepEqual(['When moving by words:', 'Upon line break:'].map(label => {
    const select = control(label); return select.children.find(option => option.value === select.value)?.textContent;
  }), ['Jump to the current word boundaries (IDE default)', 'Jump to the next/previous line boundaries (IDE default)']);
});

test('the editor rows stage their changes and Apply writes them', async () => {
  const { control, button, writes, flush } = await open();
  check(control('Change font size with Ctrl+Mouse Wheel in:'), true);
  check(control('Move code fragments with drag-and-drop'), false);
  check(control("Use the original line's indent for wrapped fragments"), false);
  check(control('Show virtual space at the bottom of the file'), true);
  const offset = control('Vertical scroll offset:'); offset.value = '3'; offset.listeners.get('input')();
  check(control('Enable smooth scrolling'), false);
  check(control('Copy (Ctrl+C) as rich text'), false);
  const lines = control('Lines to remove trailing spaces on'); lines.value = 'all'; lines.listeners.get('change')();
  check(control('Keep trailing spaces on caret line'), false);
  // Both have a meaning only while spaces are removed at all.
  check(control('Remove trailing spaces on:'), false);
  assert.deepEqual([lines.disabled, control('Keep trailing spaces on caret line').disabled], [true, true]);
  check(control('Remove trailing blank lines at the end of saved files'), true);
  check(control('Ensure every saved file ends with a line break'), true);
  assert.deepEqual(writes, []);
  button('Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['editor.copyWithSyntaxHighlighting', false, 2], ['editor.cursorSurroundingLines', 3, 2],
    ['editor.dragAndDrop', false, 2], ['editor.mouseWheelZoom', true, 2], ['editor.scrollBeyondLastLine', true, 2],
    ['editor.smoothScrolling', false, 2], ['editor.wrappingIndent', 'none', 2], ['files.insertFinalNewline', true, 2],
    ['files.trimFinalNewlines', true, 2], ['files.trimTrailingWhitespace', false, 2],
    ['rocketbrain.editor.keepTrailingSpacesOnCaretLine', false, 2], ['rocketbrain.editor.trailingSpacesLines', 'all', 2]]);
});

test('opening Settings at an Editor > General setting focuses its row', async () => {
  const { workbench, control } = await open({ options: { page: 'editor-general', settingKey: 'editor.cursorSurroundingLines' } });
  assert.equal(workbench.root.ownerDocument.activeElement, control('Vertical scroll offset:'));
});

test('the value boxes and lists have the widths of the original form, and the Scroll Offset and Caret Movement values share a column', async () => {
  // Installed 0.246.0 (s94): the boxes and lists took the widths of their text and stood after their own names.
  for (const mode of ['datagrip', 'intellij']) {
    const { control } = await open({ mode });
    const width = label => control(label).style.width;
    assert.deepEqual(['Soft-wrap file patterns', 'Add additional indent:', 'Vertical scroll offset:', 'Vertical scroll jump:',
      'Horizontal scroll offset:', 'Horizontal scroll jump:', 'When moving by words:', 'Upon line break:',
      'Color scheme for copied fragment:', 'Lines to remove trailing spaces on'].map(width),
    ['402px', '49px', '72px', '72px', '72px', '72px', '374px', '374px', '185px', '128px']);
    const holder = label => control(label).parentElement.parentElement;
    const scroll = ['Vertical scroll offset:', 'Vertical scroll jump:', 'Horizontal scroll offset:', 'Horizontal scroll jump:'].map(holder);
    const caret = ['When moving by words:', 'Upon line break:'].map(holder);
    assert.deepEqual([...scroll, ...caret].map(element => element.className), Array(6).fill('rb-settings-aligned'));
    assert.ok(scroll.every(element => element === scroll[0]) && caret.every(element => element === caret[0]) && scroll[0] !== caret[0]);
    assert.equal(scroll[0].children.length, 4);
    assert.equal(caret[0].children.length, 2);
    // The pattern box and the trailing spaces list stand 6 px after the check box name, closer than the line's usual 16 px.
    assert.deepEqual(['Soft-wrap file patterns', 'Lines to remove trailing spaces on'].map(label => control(label).parentElement.style.marginLeft),
      ['-10px', '-10px']);
    // The rows without align stay outside the column groups.
    assert.notEqual(holder('Add additional indent:').className, 'rb-settings-aligned');
  }
});

test('Configure Soft Wraps of the gutter opens Editor > General searched for Soft Wraps, with that group marked', async () => {
  // IntelliJ IDEA 2026.3 (orig-idea/pages-0340/g2.png): the search field holds "Soft Wraps", keeps the focus, and the group name is marked.
  const { workbench, all } = await open({ mode: 'intellij', options: { page: 'editor-general', search: 'Soft Wraps' } });
  const search = all().find(element => element.className === 'rb-settings-search');
  assert.equal(search.value, 'Soft Wraps');
  assert.equal(workbench.root.ownerDocument.activeElement, search);
  const heading = all().find(element => element.className === 'rb-settings-section-heading' && element.textContent === 'Soft Wraps');
  assert.deepEqual(heading.children.map(child => [child.className, child.textContent]), [['rb-settings-found', 'Soft Wraps']]);
  assert.equal(all().find(element => element.className === 'rb-settings-section-heading' && element.textContent === 'Mouse Control').children.length, 0);
});

test('the rows for wraps, scrolling and the caret write settings of their own', async () => {
  const { control, button, writes, flush } = await open({ mode: 'intellij' }), type = (label, value) => { const box = control(label); box.value = value; (box.listeners.get('input') ?? box.listeners.get('change'))(); };
  // The names of the lists are those of the original, in its order.
  assert.deepEqual(['When moving by words:', 'Upon line break:'].map(label => control(label).children.map(option => option.textContent)), [
    ['Jump to the current word boundaries (IDE default)', 'Always jump to the word start (Windows default)', 'Always jump to the word end', 'Jump to the next/previous word boundaries', 'Stop at both word boundaries'],
    ['Jump to the next/previous line boundaries (IDE default)', 'Ignore line breaks (Unix default)', 'Stop at both line boundaries (Windows default)', 'Jump to the current line boundaries', 'Always jump to the line start', 'Always jump to the line end']]);
  check(control('Change font size with Ctrl+Mouse Wheel in:'), true); assert.equal(control('All editors').disabled, false); check(control('All editors'), true);
  type('Soft-wrap file patterns', '*.log'); type('Add additional indent:', '4'); check(control('Only show soft-wrap indicators for the current line'), false); type('Vertical scroll jump:', '5'); type('Horizontal scroll offset:', '8');
  const list = control('When moving by words:'); list.value = 'both'; list.listeners.get('change')(); check(control('Move caret, minimize editor scrolling'), true); button('Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['editor.mouseWheelZoom', true, 2], ['rocketbrain.editor.caretBehavior', 'move', 2], ['rocketbrain.editor.caretStopWords', 'both', 2], ['rocketbrain.editor.horizontalScrollOffset', 8, 2], ['rocketbrain.editor.softWrapAdditionalIndent', 4, 2],
    ['rocketbrain.editor.softWrapFilePatterns', '*.log', 2], ['rocketbrain.editor.softWrapSignsOnCaretLineOnly', false, 2], ['rocketbrain.editor.verticalScrollJump', 5, 2], ['rocketbrain.editor.wheelZoomEditors', 'all', 2]]);
});
