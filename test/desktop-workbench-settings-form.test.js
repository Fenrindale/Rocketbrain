'use strict';

// Settings pages built from the catalog follow the form layout of IntelliJ IDEA and DataGrip.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (page, values = new Map(), workspaceValues = new Map(), extraDefaults = new Map()) => {
  const writes = [];
  const defaults = new Map([['workbench.editor.enablePreview', false], ['workbench.editor.showIcons', true],
    ['workbench.editor.wrapTabs', false], ['workbench.editor.tabSizing', 'fit'], ['workbench.editor.pinnedTabsOnSeparateRow', false],
    ['workbench.editor.tabActionLocation', 'right'], ['workbench.editor.openPositioning', 'right'], ['workbench.editor.limit.value', 10],
    ...extraDefaults]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key), workspaceValue: workspaceValues.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop').children[0];
  const all = () => descendants(dialog());
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = label => all().find(element => element.tag === 'button' && element.textContent === label);
  const row = label => all().find(element => element.className?.includes('rb-settings-field') &&
    element.children.some(child => child.className === 'rb-settings-field-name' && child.textContent === label));
  return { all, control, button, writes, row, workbench };
};
const description = row => row.children.find(child => child.className === 'rb-settings-field-description');

test('a check box option is a form row with the check box before its name and the explanation as its tooltip', async () => {
  const { control, row } = await open('editor-tabs');
  const icon = row('Show file icon');
  assert.equal(icon.dataset.kind, 'checkbox');
  assert.equal(control('Show file icon').checked, true);
  assert.equal(icon.title, 'Display file type icons in editor tabs.');
  assert.equal(description(icon).hidden, true, 'the original shows no explanation under the row');
  // Enable preview tab keeps its explanation under the row, as the original does.
  assert.equal(control('Enable preview tab').checked, false);
  assert.equal(description(row('Enable preview tab')).hidden, false);
});

test('Editor Tabs follows the original groups, and a choice shows as "Name: value" with a state note under it', async () => {
  const { all, row } = await open('editor-tabs', new Map(), new Map([['workbench.editor.tabActionLocation', 'left']]));
  const sections = all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent);
  assert.deepEqual(sections, ['Appearance', 'Tab Order', 'Opening Policy', 'Closing Policy']);
  const close = row('Close button position');
  assert.equal(close.dataset.kind, 'select');
  assert.equal(description(close).hidden, false);
  assert.match(description(close).textContent, /Current project overrides this setting\./);
  assert.equal(row('Open new tabs at the end').dataset.kind, 'checkbox');
});

test('Show tabs in is a radio group with the one-row choices under its first button', async () => {
  const { control, row, button, writes } = await open('editor-tabs');
  const show = row('Show tabs in');
  assert.equal(show.dataset.kind, 'radio');
  assert.equal(control('Show tabs in').hidden, true, 'the select keeps the value out of sight');
  const radios = show.children.find(child => child.className === 'rb-settings-radio-group');
  assert.equal(radios.attributes.get('role'), 'radiogroup');
  const choices = radios.children.filter(child => child.className === 'rb-settings-radio').map(child => child.children[1].textContent);
  assert.deepEqual(choices, ["One row, and if tabs don't fit:", 'Multiple rows']);
  // The scroll and squeeze choices sit under the first button and have no name of their own.
  const slot = radios.children[1];
  assert.equal(slot.className, 'rb-settings-radio-slot');
  assert.ok(slot.children[0].classList.contains('rb-settings-nested-field'));
  const scroll = control('Scroll the tabs panel'), squeeze = control('Squeeze tabs');
  assert.equal(scroll.checked, true);
  assert.equal(scroll.disabled, false);
  // Multiple rows turns the one-row choices off; the change waits for Apply.
  const multiple = control('Multiple rows');
  multiple.checked = true; multiple.listeners.get('change')();
  assert.equal(control('Show tabs in').value, 'true');
  assert.equal(squeeze.disabled, true);
  assert.equal(scroll.disabled, true);
  assert.deepEqual(writes, []);
  button('Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.at(-1), ['workbench.editor.wrapTabs', true, 2]);
});

test('the title of the window and the layout of the tool windows are settings of the application', async () => {
  const defaults = new Map([['window.title', '${rootNameShort}${separator}${activeEditorShort}'], ['rocketbrain.toolWindows.sideBySideRight', false], ['rocketbrain.toolWindows.widescreen', false]]), { control, button, writes } = await open('appearance', new Map(), new Map(), defaults);
  for (const label of ['Always show full path in window header', 'Side-by-side layout on the right', 'Widescreen tool window layout']) { const box = control(label); box.checked = true; box.listeners.get('change')(); } button('Apply').click(); for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, [['window.title', '${rootNameShort}${separator}${activeEditorLong}', 2], ['rocketbrain.toolWindows.sideBySideRight', true, 2], ['rocketbrain.toolWindows.widescreen', true, 2]]);
});

test('Appearance has the rows, groups and columns of the original page', async () => {
  // orig-idea/settings-appearance-0222.png and orig-dg/settings-appearance-0222.png show the same page.
  const defaults = new Map([['workbench.colorTheme', 'Dark 2026'], ['window.autoDetectColorScheme', false],
    ['workbench.list.smoothScrolling', true], ['workbench.tree.renderIndentGuides', 'none'],
    ['window.title', '${rootNameShort}${separator}${activeEditorShort}'], ...['sideBySideLeft', 'sideBySideRight', 'widescreen', 'rememberSize'].map(name => [`rocketbrain.toolWindows.${name}`, false])]);
  const { all, control, button, writes, row } = await open('appearance', new Map(), new Map(), defaults);
  const name = element => element.children.find(child => child.className?.startsWith('rb-settings-field-name'))?.textContent ??
    element.children[0].textContent;
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['UI Options', 'Tree Views', 'Tool Windows', 'Presentation Mode', 'Antialiasing']);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false, 'no note of Rocketbrain own');
  assert.equal(control('Settings scope'), undefined, 'application settings only');
  // First lines: Theme with Sync with OS beside it, the editor scheme and tool window background under it, then the font.
  const lines = all().filter(element => element.className === 'rb-settings-line').map(line => line.children.map(name));
  assert.deepEqual(lines, [['Theme', 'Sync with OS'], ['Use custom font:', 'Font', 'Size']]);
  assert.equal(control('Theme').value, 'Dark 2026');
  assert.equal(control('Theme').disabled, false);
  assert.ok(row('Editor color scheme').classList.contains('rb-settings-indented-field'));
  assert.equal(control('Editor color scheme').value, 'Theme default');
  assert.equal(control('Editor color scheme').disabled, true);
  assert.ok(all().find(element => element.attributes?.get('aria-label') === 'Font').disabled);
  assert.equal(row('Different tool window background').children
    .find(child => child.className === 'rb-settings-field-description').hidden, false);
  // UI Options and the other two-column groups.
  const columns = all().filter(element => element.className === 'rb-settings-columns')
    .map(body => body.children.map(column => column.children.map(name)));
  assert.deepEqual(columns, [
    [['Compact mode', 'Always show full path in window header', 'Use project colors in main toolbar',
      'Keep popups open for toggle items', 'Main menu', 'Background Image…'],
    ['Drag-and-drop with Alt pressed only', 'Smooth scrolling', 'Enable mnemonics in controls', 'Enable mnemonics in menu',
      'Display icons in menu items']],
    [['Show indent guides'], ['Use smaller indents']],
    [['IDE'], ['Editor']],
  ]);
  const tools = all().filter(element => element.className?.split(' ').includes('rb-settings-field') &&
    ['Show tool window bars', 'Show tool window names', 'Side-by-side layout on the left', 'Side-by-side layout on the right',
      'Widescreen tool window layout', 'Remember size for each tool window'].includes(name(element))).map(name);
  assert.equal(tools.length, 6);
  // Recorded values on rows without Rocketbrain behavior.
  for (const [label, checked] of [['Use project colors in main toolbar', true], ['Enable mnemonics in menu', true]]) {
    assert.equal(control(label).checked, checked, label);
    assert.equal(control(label).disabled, true, label);
  }
  // The window title and the layout of the tool windows (docs/desktop-05590-tool-window-sizes.md).
  for (const label of ['Always show full path in window header', 'Side-by-side layout on the left', 'Side-by-side layout on the right', 'Widescreen tool window layout', 'Remember size for each tool window']) { assert.equal(control(label).checked, false, label); assert.equal(control(label).disabled, false, label); }
  assert.equal(all().find(element => element.tag === 'button' && element.textContent === 'Background Image…').disabled, true);
  assert.equal(control('Zoom').value, '175%');
  assert.equal(row('Compact mode').children.find(child => child.className === 'rb-settings-field-description').textContent,
    'Controls are drawn smaller and closer together');
  assert.equal(row('Smooth scrolling').children.find(child => child.className?.includes('rb-settings-help')).title,
    'The mouse wheel and the touchpad move every view in small, even steps rather than a line at a time');
  assert.equal(control('Smooth scrolling').checked, true);
  assert.equal(control('Show indent guides').checked, false);
  // Theme, Sync with OS and indent guides are Code OSS settings written on Apply.
  control('Theme').value = 'Light 2026'; control('Theme').listeners.get('change')();
  control('Sync with OS').checked = true; control('Sync with OS').listeners.get('change')();
  control('Show indent guides').checked = true; control('Show indent guides').listeners.get('change')();
  button('Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.slice(-3).sort(), [['window.autoDetectColorScheme', true, 2], ['workbench.colorTheme', 'Light 2026', 2],
    ['workbench.tree.renderIndentGuides', 'always', 2]]);
});

test('Appearance lists a theme from elsewhere and Show tool window names follows the tool window bars', async () => {
  const defaults = new Map([['workbench.colorTheme', 'Dark 2026']]);
  const { control, button, workbench } = await open('appearance', new Map([['workbench.colorTheme', 'Solarized Dark']]),
    new Map(), defaults);
  assert.equal(control('Theme').value, 'Solarized Dark');
  assert.equal(control('Show tool window names').checked, false);
  control('Show tool window names').checked = true; control('Show tool window names').listeners.get('change')();
  button('OK').click();
  await new Promise(resolve => setImmediate(resolve));
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'appearance' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = workbench.root.querySelector('.rb-settings-backdrop').children[0];
  assert.equal(descendants(dialog).find(element => element.attributes.get('aria-label') === 'Show tool window names').checked, true);
  assert.ok(descendants(workbench.root).some(element => element.classList?.contains('rb-show-tool-window-names')));
});

test('System Settings has the rows and groups of the original page in both modes', async () => {
  // orig-idea/settings-system-0222.png and orig-dg/settings-system-0222.png show the same page.
  const defaults = new Map([['window.confirmBeforeClose', 'keyboardOnly'], ['window.restoreWindows', 'all'],
    ['rocketbrain.java.openProjectIn', 'ask'], ['rocketbrain.java.newProject.defaultParent', ''], ['files.enableTrash', true],
    ['files.autoSave', 'onWindowChange'], ['rocketbrain.workbench.saveWhenIdle', false], ['rocketbrain.workbench.saveWhenIdleSeconds', 15]]);
  const { all, control, button, writes, row } = await open('system-settings-java', new Map(), new Map(), defaults);
  const name = element => element.children.find(child => child.className?.startsWith('rb-settings-field-name'))?.textContent;
  const rows = all().filter(element => element.className?.split(' ').includes('rb-settings-field')).map(name);
  assert.deepEqual(rows, ['Confirm before exiting the IDE', 'When closing a tool window with a running process:',
    'Reopen projects on startup', 'Open project in', 'Default project directory',
    'Move files to the bin instead of deleting permanently', 'Save files if the IDE is idle for', 'Idle time in seconds',
    'Save files when switching to a different application or a built-in terminal', 'Back up files before saving',
    'Sync external changes:', 'When switching to the IDE window or opening an editor tab',
    'Periodically when the IDE is inactive (experimental)']);
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['Project', 'Files']);
  assert.equal(control('Settings scope'), undefined, 'application settings only');
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
  // Radio buttons sit on the line of their name. A program goes on without its tab only where the question itself offers it.
  const closing = row('When closing a tool window with a running process:');
  assert.ok(closing.classList.contains('rb-settings-horizontal-radio'));
  assert.deepEqual(['Terminate process', 'Disconnect', 'Ask'].map(label => [control(label).checked, control(label).disabled]),
    [[false, false], [false, true], [true, false]]);
  assert.equal(control('New window').disabled, false);
  assert.equal(control('Ask').checked, true);
  assert.equal(control('Confirm before exiting the IDE').checked, true);
  assert.equal(control('Save files when switching to a different application or a built-in terminal').checked, true);
  assert.deepEqual([control('Idle time in seconds').value, control('Idle time in seconds').disabled], ['15', true]);
  control('Save files if the IDE is idle for').checked = true; control('Save files if the IDE is idle for').listeners.get('change')();
  assert.equal(control('Idle time in seconds').disabled, false, 'the seconds go with the box');
  control('Save files if the IDE is idle for').checked = false; control('Save files if the IDE is idle for').listeners.get('change')();
  assert.equal(control('Idle time in seconds').disabled, true);
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-line').map(line => line.children.map(name)),
    [['Save files if the IDE is idle for', 'Idle time in seconds']]);
  assert.equal(description(row('Default project directory')).textContent,
    'This directory is preselected in "Open..." and "New | Project..." dialogs.');
  assert.ok(row('When switching to the IDE window or opening an editor tab').classList.contains('rb-settings-indented-field'));
  control('Save files when switching to a different application or a built-in terminal').checked = false;
  control('Save files when switching to a different application or a built-in terminal').listeners.get('change')();
  control('Confirm before exiting the IDE').checked = false; control('Confirm before exiting the IDE').listeners.get('change')();
  control('Move files to the bin instead of deleting permanently').checked = false;
  control('Move files to the bin instead of deleting permanently').listeners.get('change')();
  button('Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.slice(-3).sort(), [['files.autoSave', 'off', 2], ['files.enableTrash', false, 2],
    ['window.confirmBeforeClose', 'never', 2]]);
});

test('the Settings tree lists its groups in the order of the original IDE for each mode', async () => {
  const tree = async mode => {
    const workbench = createWorkbench(mode, false, 1, []);
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', {});
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    return descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0])
      .filter(element => element.className === 'rb-settings-group' ||
        element.tag === 'button' && element.className?.split(' ').includes('rb-settings-page') && element.attributes.get('aria-label')
          .split(' > ').length === 1)
      .map(element => element.textContent);
  };
  assert.deepEqual(await tree('intellij'), ['Appearance & Behavior', 'Keymap', 'Editor', 'Plugins', 'Version Control',
    'Build, Execution, Deployment', 'Languages & Frameworks', 'AI', 'Tools', 'Backup and Sync', 'Advanced Settings', 'Database']);
  assert.deepEqual(await tree('datagrip'), ['Database', 'Appearance & Behavior', 'Keymap', 'Editor', 'Plugins',
    'Version Control', 'Languages', 'AI', 'Tools', 'Backup and Sync', 'Advanced Settings']);
});

test('System Settings names keep their own colon and the Sync external changes rows are indented inside the group', () => {
  // The 0.226.0 installed build showed "process::" and rows under "Sync external changes:" at the group indent; the
  // general rules for names and grouped rows were more specific than the System Settings ones.
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'),
    'utf8');
  assert.ok(css.includes('.rb-settings-field.rb-settings-horizontal-radio[data-kind]:not([data-kind="checkbox"]) > ' +
    '.rb-settings-field-name::after'));
  assert.ok(css.includes('.rb-settings-field[data-kind="caption"]:not([data-kind="checkbox"]) > .rb-settings-field-name::after'));
  assert.match(css, /\.rb-settings-section-heading ~ \.rb-settings-field\.rb-settings-indented-field\[data-kind\] \{\s*margin-left: 48px;/);
});

test('Notifications has the rows of the original page: two check boxes, the location, the group list with its options, and Don\'t ask again', async () => {
  // orig-dg/settings-notifications-0228.png and orig-idea/settings-notifications-0228.png show the same page.
  const values = new Map(), writes = [];
  const defaults = new Map([['rocketbrain.database.displayBalloonNotifications', true],
    ['workbench.notifications.position', 'bottom-right']]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'notifications' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const rows = all().filter(element => element.className?.split(' ').includes('rb-settings-field'));
  assert.deepEqual(rows.map(row => [row.dataset.kind, row.children.find(child => child.className === 'rb-settings-field-name')
    ?.textContent ?? row.children[0].children.at(-1)?.attributes.get('aria-label')]),
  [['checkbox', 'Display balloon notifications'], ['checkbox', 'Enable system notifications'],
    ['select', 'Notification location'], ['list', 'Notifications'], ['select', 'Popup type'],
    ['checkbox', 'Show in tool window'], ['checkbox', 'Play sound'], ['list', "Don't ask again notifications"]]);
  assert.equal(control('Settings scope'), undefined);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
  // The group list sits in the left column and its options in the right one.
  const block = all().find(element => element.className === 'rb-settings-columns rb-settings-group-columns');
  assert.deepEqual(block.children.map(column => column.children.length), [1, 3]);
  assert.deepEqual([control('Enable system notifications').checked, control('Enable system notifications').disabled], [true, true]);
  assert.deepEqual([control('Popup type').value, control('Popup type').disabled], ['Balloon', true]);
  assert.deepEqual([control('Show in tool window').checked, control('Play sound').checked], [true, false]);
  assert.deepEqual([...control('Notification location').children].map(option => option.textContent),
    ['Bottom Right', 'Bottom Left', 'Top Right']);
  assert.equal(control('Remove').disabled, true);
  assert.equal(control("Don't ask again notifications").attributes.get('role'), 'listbox');
  control('Display balloon notifications').checked = false;
  control('Display balloon notifications').listeners.get('change')();
  control('Notification location').value = 'top-right'; control('Notification location').listeners.get('change')();
  all().find(element => element.tag === 'button' && element.textContent === 'Apply').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes.slice().sort(), [['rocketbrain.database.displayBalloonNotifications', false, 2],
    ['workbench.notifications.position', 'top-right', 2]]);
});

test('Editor > General > Appearance has the rows of the original page, and Show line numbers keeps its numbering in the list', async () => {
  // orig-idea/settings-editor-appearance-0229.png and orig-dg/settings-editor-appearance-0229.png with their -2 shots; the
  // list choices come from orig-idea/settings-editor-appearance-combo1-popup-0229.png and combo2-popup.
  for (const mode of ['intellij', 'datagrip']) {
    const page = 'editor-appearance';
    const values = new Map(), writes = [];
    const defaults = new Map([['editor.cursorBlinking', 'blink'], ['editor.cursorStyle', 'line'],
      ['editor.cursorSmoothCaretAnimation', 'off'], ['editor.lineNumbers', 'on'], ['editor.guides.indentation', true],
      ['editor.selectionHighlight', true], ['editor.renderWhitespace', 'selection'], ['editor.lightbulb.enabled', 'onCode'],
      ['rocketbrain.editor.renderDocumentationComments', false]]);
    const configurationService = {
      keys: () => ({ default: [...defaults.keys()] }),
      inspect: key => ({ defaultValue: defaults.get(key), userValue: values.get(key) }),
      async updateValue(key, value, target) { writes.push([key, value, target]); values.set(key, value); },
    };
    const workbench = createWorkbench(mode, false, 1, [], { configurationService });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
    const control = label => all().find(element => element.attributes.get('aria-label') === label);
    const press = async text => {
      all().find(element => element.tag === 'button' && element.textContent === text).click();
      await new Promise(resolve => setImmediate(resolve));
    };
    const change = (label, value) => {
      const target = control(label);
      if (typeof value === 'boolean') target.checked = value; else target.value = value;
      target.listeners.get('change')();
    };
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
    assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
      ['Caret', 'Code Structure', 'Presentation', 'Code Assistance'], mode);
    const rows = all().filter(element => element.className?.split(' ').includes('rb-settings-field'));
    assert.deepEqual(rows.map(row => row.children.find(child => child.className?.split(' ').includes('rb-settings-field-name'))
      ?.textContent), ['Caret blinking (ms):', 'Caret blinking period', 'Use smooth caret blinking', 'Use block caret',
      'Use full line height caret', 'Use smooth caret movement', 'Smooth caret movement style',
      'Show hard wrap and visual guides (configured in Code Style options)', 'Show line numbers:', 'Line numbering',
      mode === 'intellij' ? 'Show method separators' : 'Show lines between statements or functions', 'Show indent guides',
      'Highlight occurrences of selected text', 'Show whitespaces', 'Leading', 'Inner', 'Trailing', 'Selection',
      'Render documentation comments', 'Use editor font for inlay hints', 'Enable HTML/XML tag tree highlighting',
      'Levels to highlight', 'Opacity', ...mode === 'intellij' ? ['Show CSS color preview as background'] : [],
      'Show intention bulb', 'Show preview for intention actions when available', 'Show code lens on scrollbar hover'], mode);
    assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
    // Values as the originals open: the caret blinks every 500 ms, numbers are absolute, whitespaces are hidden.
    assert.deepEqual(['Caret blinking (ms):', 'Use block caret', 'Use smooth caret movement', 'Show line numbers:',
      'Show whitespaces', 'Show intention bulb'].map(label => control(label).checked), [true, false, false, true, false, true]);
    assert.deepEqual([control('Caret blinking period').value, control('Caret blinking period').disabled], ['500', true]);
    assert.deepEqual([control('Smooth caret movement style').value, control('Smooth caret movement style').disabled,
      [...control('Smooth caret movement style').children].map(option => option.textContent)], ['snappy', true, ['Snappy', 'Gliding']]);
    assert.deepEqual([...control('Line numbering').children].map(option => [option.textContent, option.disabled]),
      [['Absolute', false], ['Relative', false], ['Hybrid', true]]);
    assert.equal(control('Line numbering').value, 'on');
    assert.deepEqual(['Leading', 'Selection', 'Enable HTML/XML tag tree highlighting'].map(label =>
      [control(label).checked, control(label).disabled]), [[true, true], [true, true], [true, true]]);
    assert.deepEqual([control('Levels to highlight').value, control('Opacity').value, control('Opacity').disabled], ['6', '0.1', true]);
    // The two spinners of the original keep their up and down buttons; the caret blinking period is a plain text field there.
    assert.deepEqual(['Levels to highlight', 'Opacity', 'Caret blinking period'].map(label => control(label).className),
      ['rb-settings-input rb-settings-spinner', 'rb-settings-input rb-settings-spinner', 'rb-settings-input'], mode);
    const documentation = rows.find(row => row.children.some(child => child.textContent === 'Render documentation comments'));
    assert.equal(documentation.children.find(child => child.className === 'rb-settings-suffix').textContent, 'Reader mode uses it too');
    // The check box and the list share editor.lineNumbers: off without the check box, the listed numbering with it.
    change('Show line numbers:', false); change('Use block caret', true); change('Show whitespaces', true);
    change('Show intention bulb', false); change('Caret blinking (ms):', false); change('Use smooth caret movement', true);
    assert.deepEqual([control('Render documentation comments').checked, control('Render documentation comments').disabled], [false, false]); change('Render documentation comments', true);
    await press('OK');
    assert.deepEqual(writes.slice().sort(), [['editor.cursorBlinking', 'solid', 2], ['editor.cursorSmoothCaretAnimation', 'on', 2],
      ['editor.cursorStyle', 'block', 2], ['editor.lightbulb.enabled', 'off', 2], ['editor.lineNumbers', 'off', 2],
      ['editor.renderWhitespace', 'all', 2], ['rocketbrain.editor.renderDocumentationComments', true, 2]], mode);
    writes.length = 0;
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
    assert.deepEqual([control('Show line numbers:').checked, control('Line numbering').value], [false, 'on']);
    change('Line numbering', 'relative');
    change('Show line numbers:', true);
    await press('Apply');
    assert.deepEqual(writes, [['editor.lineNumbers', 'relative', 2]], mode);
    await press('Cancel');
  }
});

test('Editor Tabs has every row of the original page, and the Database group only in DataGrip', async () => {
  // orig-idea/settings-editor-tabs-0229.png and orig-dg/settings-editor-tabs-0229.png with the -2 shot of the lower half.
  for (const mode of ['intellij', 'datagrip']) {
    const defaults = new Map([['workbench.editor.showIcons', true], ['workbench.editor.wrapTabs', false],
      ['workbench.editor.tabSizing', 'fit'], ['workbench.editor.pinnedTabsOnSeparateRow', false],
      ['workbench.editor.tabActionLocation', 'right'], ['workbench.editor.openPositioning', 'right'],
      ['workbench.editor.enablePreview', false], ['workbench.editor.limit.value', 10],
      ...Object.entries(require('../package.json').contributes.configuration.properties).filter(([key]) => /^rocketbrain\.(?:workbench\.editorTab|database\.editorTabs\.)/u.test(key)).map(([key, item]) => [key, item.default])]);
    const writes = [], configurationService = {
      keys: () => ({ default: [...defaults.keys()] }),
      inspect: key => ({ defaultValue: defaults.get(key) }),
      async updateValue(key, value) { writes.push([key, value]); },
    };
    const workbench = createWorkbench(mode, false, 1, [], { configurationService });
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-tabs' });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
    const control = label => all().find(element => element.attributes.get('aria-label') === label);
    assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
      ['Appearance', 'Tab Order', 'Opening Policy', 'Closing Policy', ...mode === 'datagrip' ? ['Database'] : []], mode);
    const names = all().filter(element => element.className?.split(' ').includes('rb-settings-field') && element.dataset.kind === 'checkbox')
      .map(row => row.children.find(child => child.className === 'rb-settings-field-name').textContent);
    assert.deepEqual(names, ['Show pinned tabs in a separate row', 'Show file icon', 'Show file extension',
      'Show directory for non-unique file names', 'Mark modified', 'Show full path on mouse hover', 'Sort tabs alphabetically',
      'Open new tabs at the end', 'Enable preview tab', ...mode === 'datagrip'
        ? ['Always show qualified names for database objects in tab titles', 'Shorten datasource and object names in tab titles'] : []], mode);
    assert.deepEqual(['Show file extension', 'Mark modified', 'Sort tabs alphabetically'].map(label =>
      [control(label).checked, Boolean(control(label).disabled)]), [[true, false], [false, false], [false, false]]);
    if (mode === 'datagrip') assert.deepEqual([control('Shorten datasource and object names in tab titles').checked,
      control('Always show qualified names for database objects in tab titles').checked], [true, false]);
    assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
    const set = (label, checked) => { control(label).checked = checked; control(label).listeners.get('change')(); };
    set('Show file extension', false); set('Mark modified', true); if (mode === 'datagrip') set('Shorten datasource and object names in tab titles', false);
    all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(writes, [['rocketbrain.workbench.editorTabExtension', false], ['rocketbrain.workbench.editorTabMarkModified', true], ...mode === 'datagrip' ? [['rocketbrain.database.editorTabs.shortenNames', false]] : []]);
  }
});

// The settings of the rows that work (package.json, docs/desktop-04860-smart-keys.md).
const smartKeyDefaults = Object.entries(require('../package.json').contributes.configuration.properties).filter(([key]) => key.startsWith('rocketbrain.editor.smartKeys.')).map(([key, item]) => [key, item.default]);

test('Smart Keys has the rows of the original DataGrip page, and the rows after the Enter group return to the left edge', async () => {
  // orig-dg/settings-smart-keys-0230.png; the list choices come from settings-smart-keys-combo1-popup-0230.png and combo2-popup.
  const defaults = new Map([['editor.autoClosingBrackets', 'languageDefined'], ['editor.autoClosingQuotes', 'languageDefined'],
    ['editor.autoSurround', 'languageDefined'], ...smartKeyDefaults]), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key) }),
    async updateValue(key, value) { writes.push([key, value]); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const content = all().find(element => element.className === 'rb-settings-content');
  const order = content.children.map(child => child.className === 'rb-settings-section-heading' ? `# ${child.textContent}`
    : child.className === 'rb-settings-section-end' ? '#end'
    : child.children.find(item => item.className === 'rb-settings-field-name')?.textContent).filter(Boolean);
  assert.deepEqual(order, ['Home moves caret to first non-whitespace character', 'End on blank line moves caret to indent position',
    'Insert paired brackets (), [], {}, <>', 'Insert pair quote', "Reformat block on typing '}'", 'Use "CamelHumps" words',
    'Honor "CamelHumps" words settings when selecting on double click', 'Surround selection on typing quote or brace',
    'Add multiple carets on double Ctrl with arrow keys', 'Jump outside closing bracket/quote with Tab when typing', '# Enter',
    'Smart indent', "Insert pair '}'", 'Close block comment', '#end', 'Unindent on Backspace', 'Reformat on paste',
    'Reformat again to remove custom line breaks']);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
  assert.deepEqual(['Home moves caret to first non-whitespace character', 'Use "CamelHumps" words', 'Honor "CamelHumps" words settings when selecting on double click', 'Add multiple carets on double Ctrl with arrow keys', 'Reformat again to remove custom line breaks'].map(name => [control(name).checked, control(name).disabled]),
    [[true, false], [false, false], [true, false], [true, false], [false, false]]);
  // In DataGrip the row of the closing brace shows the recorded mark only: the block that is laid out is a Java one.
  assert.deepEqual([control("Reformat block on typing '}'").checked, control("Reformat block on typing '}'").disabled], [true, true]);
  assert.deepEqual([control('Smart indent').checked, control('Smart indent').disabled, control('Insert paired brackets (), [], {}, <>').disabled], [true, false, false]);
  assert.deepEqual([...control('Unindent on Backspace').children].map(option => option.textContent),
    ['Disabled', 'To proper indent position', 'To nearest indent position']);
  assert.deepEqual([control('Unindent on Backspace').value, control('Unindent on Backspace').disabled], ['proper', false]);
  assert.deepEqual([...control('Reformat on paste').children].map(option => option.textContent),
    ['None', 'Indent block', 'Indent each line', 'Reformat block']);
  const paste = control('Reformat on paste'); assert.deepEqual([paste.value, paste.disabled, [...paste.children].map(option => option.disabled === true)], ['indentEachLine', false, [false, false, false, false]]);
  paste.value = 'reformatBlock'; paste.listeners.get('change')({ target: paste }); all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, [['rocketbrain.editor.smartKeys.reformatOnPaste', 'reformatBlock']]);
});

test('Smart Keys in Java mode adds the IDEA rows: the documentation stub under Enter and the JavaDoc and Kotlin groups', async () => {
  // orig-idea/settings-smart-keys-0230.png and settings-smart-keys-2-0230.png.
  const configurationService = {
    keys: () => ({ default: ['editor.autoClosingBrackets', 'editor.autoClosingQuotes', 'editor.autoSurround', 'rocketbrain.java.reformatBlockOnBrace', ...smartKeyDefaults.map(([key]) => key)] }),
    inspect: key => ({ defaultValue: key === 'rocketbrain.java.reformatBlockOnBrace' ? true : new Map(smartKeyDefaults).get(key) ?? 'languageDefined' }),
    async updateValue() {},
  };
  const workbench = createWorkbench('intellij', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-smart-keys' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const content = all().find(element => element.className === 'rb-settings-content');
  const order = content.children.map(child => child.className === 'rb-settings-section-heading' ? `# ${child.textContent}`
    : child.className === 'rb-settings-section-end' ? '#end'
    : child.children.find(item => item.className === 'rb-settings-field-name')?.textContent).filter(Boolean);
  assert.deepEqual(order.slice(10), ['# Enter', 'Smart indent', "Insert pair '}'", 'Close block comment',
    'Insert documentation comment stub', '#end', 'Unindent on Backspace', 'Reformat on paste',
    'Reformat again to remove custom line breaks', '# JavaDoc', 'Automatically insert closing tag in JavaDoc', '# Kotlin',
    'Convert pasted Java code to Kotlin', "Don't show Java to Kotlin conversion dialog on paste",
    "Auto add 'val' keyword to data/value class constructor parameters"]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  assert.deepEqual(["Don't show Java to Kotlin conversion dialog on paste", 'Convert pasted Java code to Kotlin']
    .map(label => control(label).checked), [false, true]);
  // The row of the closing brace is a setting of the Java editor here: on at first, and it can be switched off.
  assert.deepEqual([order[4], control("Reformat block on typing '}'").checked, control("Reformat block on typing '}'").disabled], ["Reformat block on typing '}'", true, false]);
  assert.equal(require('../package.json').contributes.configuration.properties['rocketbrain.java.reformatBlockOnBrace'].default, true);
  const tags = control('Automatically insert closing tag in JavaDoc');
  assert.deepEqual([tags.checked, tags.disabled], [true, false]);
});

const dataEditorDefaults = () => Object.entries(require('../package.json').contributes.configuration.properties).flatMap(([key, { default: value }]) =>
  /\.dataEditor\.(?:customFont|font|lineHeight|alternate|boolean|transpose|decimal|grouping|infinity|nan|number|date|time|prefetch|maxBytes|showFirst|previewRows|detect|immediate|sortBy|primaryKey|addColumns|editJoins|joinDml|open|assume)/u.test(key) ? [[key, value]] : []);
test('Data Editor and Viewer has the groups and rows of the original DataGrip page', async () => {
  // orig-dg/settings-data-editor-0230.png and settings-data-editor-p1-0230.png to -p4-0230.png.
  const defaults = new Map([['rocketbrain.database.dataEditor.pageSize', 500],
    ['rocketbrain.database.dataEditor.filterHistorySize', 10], ['rocketbrain.database.dataEditor.inEditorPagingByDefault', false],
    ['rocketbrain.database.dataEditor.paginationPosition', 'gridBottom'],
    ['rocketbrain.database.dataEditor.showQuickActionsPopupToolbar', true],
    ['rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar', true],
    ['rocketbrain.database.dataEditor.localFilterByDefault', true], ['rocketbrain.database.dataEditor.sortViaOrderBy', true],
    ['rocketbrain.database.dataEditor.submitChangesImmediately', false], ...dataEditorDefaults()]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key) }),
    async updateValue() {},
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['Limitations', 'Controls Customization', 'Data Presentation', 'Custom Number Formats', 'Custom Date/Time Formats',
      'Data Sorting', 'Data Modification', 'URL Click Settings']);
  const names = all().filter(element => element.className?.split(' ').includes('rb-settings-field'))
    .map(row => row.children.find(child => child.className?.split(' ').includes('rb-settings-field-name'))?.textContent);
  assert.deepEqual(names.slice(0, 12), ['Limit page size to:', 'Page size', 'Result set prefetch size', 'Filter history size',
    'Maximum number of bytes loaded per value', 'Show first', 'Rows in preview', 'Enable paging in in-editor results by default',
    'Position of the grid pagination control', 'Show the quick actions popup toolbar for cells',
    'Enable customization of the quick actions popup toolbar', 'Use custom font:']);
  assert.deepEqual(names.slice(-6), ['Enable editing for queries with JOIN clauses',
    'Show DML preview before submitting changes for queries with JOIN clauses', 'Allow opening:', 'Secure links (HTTPS)',
    'Standard links (HTTP)', 'Local file links', 'If no protocol is specified, assume HTTP for URLs'].slice(-6));
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
  assert.deepEqual([control('Limit page size to:').checked, control('Limit page size to:').disabled, control('Page size').value,
    control('Page size').disabled, control('Page size').type], [true, false, '500', false, 'number']);
  assert.deepEqual(['Result set prefetch size', 'Maximum number of bytes loaded per value', 'Rows in preview', 'Size', 'Line height']
    .map(label => control(label).value), ['100', '204800', '10', '13', '1.2']);
  assert.equal(control('Filter history size').value, '10');
  const preview = all().find(element => element.className?.split(' ').includes('rb-settings-field') &&
    element.children.some(child => child.textContent === 'Rows in preview'));
  assert.equal(preview.children.find(child => child.className === 'rb-settings-suffix').textContent, 'data rows in preview');
  assert.deepEqual(['Text', 'UUID', 'Enable immediate completion in grid text cells', 'Show geometry values as hex strings']
    .map(label => control(label).checked), [true, true, true, false]);
  assert.deepEqual([control('Datetime/timestamp pattern').value, control('Date pattern').value], ['yyyy-MM-dd HH:mm:ss', 'yyyy-MM-dd']);
  assert.equal(control('Add columns to sorting with').value, 'altClick');
  assert.equal(control('Enable customization of the quick actions popup toolbar').disabled, false);
});

test('Data Editor and Viewer saves fonts and formats, shows a sample, and refuses a date pattern that cannot be read', async () => {
  const { formatSample } = require('../src/db/grid-formats');
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  const values = new Map(), defaults = new Map(dataEditorDefaults()), writes = [], P = 'rocketbrain.database.dataEditor.';
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService: { keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), ...(values.has(key) && { userValue: values.get(key) }) }),
    getValue: key => key === 'editor.fontFamily' ? "'JetBrains Mono', Consolas" : values.get(key) ?? defaults.get(key),
    async updateValue(key, value) { writes.push([key.slice(P.length), value]); values.set(key, value); } } });
  const execute = workbench.commands.executeCommand.bind(workbench.commands);
  workbench.commands.executeCommand = async (id, ...args) => id === 'rocketbrain.results.formatSample' ? formatSample(args[0]) : execute(id, ...args);
  await execute('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]), all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const turn = (label, on) => { control(label).checked = on; control(label).listeners.get('change')(); };
  const type = (label, text) => { control(label).value = text; control(label).listeners.get(control(label).tag === 'select' ? 'change' : 'input')(); };
  const sample = label => all().find(row => row.className?.split(' ').includes('rb-settings-field') && descendants(row).includes(control(label))).children.find(child => child.className === 'rb-settings-suffix');
  const apply = async () => { all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await flush(); };
  assert.deepEqual([control('Font').disabled, control('Size').disabled, control('Grouping separator value').disabled, control('Date pattern').disabled], [true, true, true, true]);
  assert.equal(sample('Number pattern value').textContent, '123456789.123');
  assert.match(sample('Date pattern').textContent, /^\d{4}-\d\d-\d\d$/u);
  turn('Use custom font:', true); type('Size', '15');
  assert.equal(control('Font').disabled, false);
  assert.equal(control('Font').value, '', 'the font of the editor');
  turn('Grouping separator:', true); type('Grouping separator value', ','); await flush();
  assert.equal(sample('Number pattern value').textContent, '123,456,789.123', 'the sample follows the separators');
  turn('Number pattern', true); type('Number pattern value', '#,##0.00'); await flush();
  assert.equal(sample('Number pattern value').textContent, '123,456,789.12');
  type('Automatically transpose tables', 'oneRow');
  turn('Date', true); type('Date pattern', 'yyyy I'); await flush();
  assert.match(sample('Date pattern').textContent, /^Invalid pattern: the letter I/u);
  assert.equal(sample('Date pattern').dataset.problem, 'true');
  await apply();
  assert.deepEqual(writes, [], 'nothing is saved');
  assert.ok(all().some(element => /^Cannot save Date pattern\. Invalid pattern: the letter I/u.test(element.textContent)));
  type('Date pattern', 'dd.MM.yy'); type('Number pattern value', '0.0.0');
  await apply();
  assert.deepEqual(new Map(writes), new Map([['customFont', true], ['fontSize', 15], ['transposeTables', 'oneRow'], ['groupingSeparatorEnabled', true], ['groupingSeparator', ','],
    ['numberPatternEnabled', true], ['numberPattern', '0.0.0'], ['datePatternEnabled', true], ['datePattern', 'dd.MM.yy']]), 'a wrong number pattern is saved, as in the original');
  // A wrong pattern behind a clear box is not in use.
  writes.length = 0; type('Time pattern', 'HH I'); await apply();
  assert.deepEqual(writes, [['timePattern', 'HH I']]);
});

test('Limit page size to: is a box with a number, and a clear box is no limit', async () => {
  const key = 'rocketbrain.database.dataEditor.pageSize', flush = () => new Promise(resolve => setImmediate(resolve));
  const open = async stored => {
    let value = stored;
    const writes = [], workbench = createWorkbench('datagrip', false, 1, [], { configurationService: { keys: () => ({ default: [key] }), inspect: () => ({ defaultValue: 500, ...(value !== undefined && { userValue: value }) }),
      async updateValue(_key, next) { writes.push(next); value = next; } } });
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'data-editor-viewer' });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]), all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
    const control = label => all().find(element => element.attributes.get('aria-label') === label);
    return { writes, box: () => control('Limit page size to:'), size: () => control('Page size'),
      turn(on) { this.box().checked = on; this.box().listeners.get('change')(); }, type(text) { this.size().value = text; this.size().listeners.get('input')(); },
      async apply() { all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await flush(); await flush(); } };
  };
  const page = await open();
  page.type('37'); await page.apply();
  assert.deepEqual(page.writes, [37]);
  page.turn(false);
  assert.equal(page.size().disabled, true);
  await page.apply();
  assert.deepEqual(page.writes, [37, 0]);
  const all = await open(0);
  assert.deepEqual([all.box().checked, all.size().disabled, all.size().value], [false, true, '500']);
  all.turn(true); all.type('1200'); await all.apply();
  assert.deepEqual(all.writes, [1200]);
  for (const wrong of ['-1', '', '2147483648']) { all.type(wrong); await all.apply(); assert.deepEqual(all.writes, [1200], wrong); }
  const { minimum, maximum } = require('../package.json').contributes.configuration.properties[key];
  assert.deepEqual([minimum, maximum], [0, 2147483647]);
});

test('Query Execution is one page with the Execute list and the options of the chosen entry', async () => {
  // orig-dg/settings-query-execution-0232.png, -e2-0232.png and -e3-0232.png.
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const defaults = new Map([['rocketbrain.database.executeCaretInside', 'Ask what to execute'],
    ['rocketbrain.database.executeCaretOutside', 'Nothing'],
    ['rocketbrain.database.executeSelection', 'Exactly as separate statements'],
    ['rocketbrain.database.openResultsInNewTab', false],
    ['rocketbrain.database.splitGenericAnsi', 'Into valid ANSI SQL statements or by separator'],
    ['rocketbrain.database.reviewParameters', true], ['rocketbrain.database.showExecutionTime', true],
    ['rocketbrain.database.warnUnsafeQueries', true]]);
  for (const n of [2, 3]) for (const [key, value] of [['caretInside', 'Ask what to execute'], ['caretOutside', 'Nothing'], ['selection', 'Exactly as separate statements'], ['openResultsInNewTab', false]]) defaults.set(`rocketbrain.database.execute${n}.${key}`, value);
  const writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-query-execute' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const tree = all().filter(element => element.attributes.get('role') === 'treeitem')
    .map(element => element.attributes.get('aria-label'));
  assert.ok(tree.includes('Database > Query Execution'));
  assert.equal(tree.some(label => /Execute/.test(label)), false, 'the Execute actions are not rows of the tree');
  const list = control('Execute actions');
  assert.equal(list.attributes.get('role'), 'listbox');
  assert.deepEqual(list.children.map(option => [option.textContent, option.attributes.get('aria-selected')]),
    [['Execute', 'true'], ['Execute (2)', 'false'], ['Execute (3)', 'false']]);
  assert.equal(list.children[0].children[0].textContent, 'Ctrl+Enter');
  const link = () => all().find(element => element.className === 'rb-settings-link');
  assert.equal(link().textContent, 'Ctrl+Enter');
  const inside = 'When caret inside statement execute:';
  assert.deepEqual([inside, 'When caret outside statement execute:', 'For selection execute:']
    .map(label => [control(label).value, control(label).disabled]),
  [['Ask what to execute', false], ['Nothing', false], ['Exactly as separate statements', false]]);
  assert.equal(control('Open results in new tab').checked, false);
  assert.equal(control('Settings scope'), undefined, 'the original page has no Settings for row');
  control(inside).value = 'Smallest statement'; control(inside).listeners.get('change')();
  let prevented = 0;
  list.listeners.get('keydown')({ key: 'ArrowDown', preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  assert.deepEqual(control('Execute actions').children.map(option => option.attributes.get('aria-selected')),
    ['false', 'true', 'false']);
  assert.equal(link().textContent, 'Assign');
  assert.deepEqual([control(inside).value, control(inside).disabled, control('For selection execute:').value,
    control('Open results in new tab').disabled], ['Ask what to execute', false, 'Exactly as separate statements', false], 'Execute (2) has choices of its own');
  assert.deepEqual([...control(inside).children].filter(option => option.disabled), [], 'every choice can be taken');
  control(inside).value = 'Whole script'; control(inside).listeners.get('change')();
  control('Execute actions').children[2].listeners.get('click')();
  assert.equal(control('Execute actions').children[2].attributes.get('aria-selected'), 'true');
  control('Execute actions').listeners.get('keydown')({ key: 'ArrowDown', preventDefault() { prevented++; } });
  assert.equal(prevented, 1, 'the last entry stays chosen');
  control('Execute actions').children[0].listeners.get('click')();
  assert.equal(control(inside).value, 'Smallest statement', 'the staged value stays when the entry changes');
  assert.ok(all().some(element => element.className === 'rb-settings-separator'));
  const split = 'Split a script for execution in Generic and ANSI SQL dialects';
  assert.deepEqual([control(split).value, control(split).disabled], ['Into valid ANSI SQL statements or by separator', false]);
  assert.deepEqual(['Review parameters before execution', 'Show query execution time in the editor after query completion',
    'Show warning before running potentially unsafe queries'].map(label => control(label).checked), [true, true, true]);
  all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await flush();
  assert.deepEqual(writes, [['rocketbrain.database.executeCaretInside', 'Smallest statement', 2], ['rocketbrain.database.execute2.caretInside', 'Whole script', 2]]);
});

test('Output and Results has the Output, Results and Sessions groups of the original DataGrip page', async () => {
  // orig-dg/settings-output-results-0232.png and -2-0232.png.
  const defaults = new Map([['rocketbrain.database.showTimestampForQueryOutput', false],
    ['rocketbrain.database.showResultsIn', 'databaseOutput'], ['rocketbrain.database.openToolWindowAfterQueryExecution', 'allOutput'],
    ['rocketbrain.database.moveFocusToToolWindowInWindowMode', false],
    ['rocketbrain.database.activateOutputOnlyForSelectedFile', false],
    ['rocketbrain.database.newServicesTabPerSession', false], ['rocketbrain.database.showInternalSessionsInServices', false]]);
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key) }),
    async updateValue() {},
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-output-results' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['Output', 'Results', 'Sessions']);
  const names = all().filter(element => element.className?.split(' ').includes('rb-settings-field'))
    .map(row => row.children.find(child => child.className?.split(' ').includes('rb-settings-field-name'))?.textContent);
  assert.deepEqual(names, ['Show timestamp for query output', 'Enable DBMS_OUTPUT', 'Show results in:',
    'Open tool window after query execution:', 'Move focus to the tool window in window mode',
    'Activate the output pane only for the selected file', 'Result title marker in comments:',
    'Open a new Services tab for each session', 'Show internal sessions in the Services tool window']);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false);
  assert.equal(control('Settings scope'), undefined);
  assert.deepEqual([control('Enable DBMS_OUTPUT').checked, control('Enable DBMS_OUTPUT').disabled], [false, true]);
  const results = all().find(element => element.dataset?.kind === 'radio');
  const parts = results.children.map(child => child.className);
  assert.ok(parts.indexOf('rb-settings-field-description') < parts.indexOf('rb-settings-radio-group'),
    'the explanation is between the name and the choices');
  const description = results.children.find(child => child.className === 'rb-settings-field-description');
  assert.deepEqual([description.textContent, description.hidden], ['Where the results of a query appear', false]);
  const radios = results.children.find(child => child.className === 'rb-settings-radio-group');
  assert.deepEqual(radios.children.filter(child => child.className === 'rb-settings-radio-slot')
    .map(slot => slot.children[0]?.textContent), ['Results open under the query in the editor',
    'Results open in Services, next to the sessions and consoles', 'Results open in a tool window used only for them']);
  assert.equal(control('Database Output tool window').checked, true);
  assert.deepEqual([control('Result title marker in comments:').value, control('Result title marker in comments:').disabled],
    ['', true]);
});

test('User Parameters has the boxes of the original DataGrip page', async () => {
  // docs/desktop-05570-user-parameters.md; the list is drawn in test/desktop-user-parameters.test.js.
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService: {
    keys: () => ({ default: ['inConsoles', 'inLiterals', 'inStrings', 'patterns'].map(name => `rocketbrain.database.userParameters.${name}`) }), inspect: key => ({ defaultValue: key.endsWith('.patterns') ? null : !key.endsWith('.inStrings') }), async updateValue() {} } });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-user-parameters' });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  assert.deepEqual(['Enable in query consoles and SQL files', 'Enable in string literals with SQL injection',
    'Substitute inside SQL strings'].map(label => [control(label).checked, control(label).disabled]),
  [[true, false], [true, false], [false, false]]);
  assert.equal(control('Parameter patterns:').children.length, 8);
});
