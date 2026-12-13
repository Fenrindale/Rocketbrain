'use strict';

// Advanced Settings as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-advanced-rows-0237.txt,
// orig-dg/advanced-0237/*.png, orig-idea/settings-advanced-rows-0237.txt, orig-idea/advanced-0237/*.png).

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const dataGripSections = ['Appearance', 'Bookmarks', 'Code Completion', 'Code Review Tools',
  'Container Environments: WSL, Docker', 'Database', 'Debugger', 'Documentation Components', 'Editor', 'Editor Tabs',
  'Find/Replace', 'IDE', 'Markdown', 'Mermaid', 'Project View', 'Run/Debug', 'SSH', 'Search Everywhere',
  'Search Scopes in Find, Replace, Rename', 'Startup', 'Suggested refactoring', 'Terminal', 'Tool Windows', 'User Interface',
  'Version Control', 'Version Control. Git', 'Welcome Screen'];

const open = async (product, user = new Map()) => {
  const key = 'rocketbrain.workbench.findPreviewMaxResults';
  const workbench = createWorkbench(product, false, 1, [], {
    configurationService: {
      keys: () => ({ default: [key] }),
      inspect: selected => selected === key ? { defaultValue: 100, userValue: user.get(key) } : {},
      getValue: selected => selected === key ? user.get(key) ?? 100 : undefined,
      async updateValue(selected, value) { user.set(selected, value); },
    },
  });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const field = label => all().find(element => element.attributes.get('aria-label') === label);
  const headings = () => all().filter(element => element.className === 'rb-settings-section-heading')
    .map(element => element.textContent);
  const search = value => { field('Search advanced settings').value = value; field('Search advanced settings').listeners.get('input')(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  return { workbench, dialog, all, field, headings, search };
};

test('DataGrip Advanced Settings lists every recorded row with its value, disabled unless Rocketbrain has the behavior', async () => {
  const { all, field, headings } = await open('datagrip');
  assert.deepEqual(headings(), dataGripSections);
  assert.equal(all().some(element => element.className === 'rb-settings-note'), false, 'no Rocketbrain note');
  const searchField = field('Search advanced settings');
  assert.equal(searchField.placeholder, 'Search advanced settings');
  assert.equal(field('Show modified only').type, 'checkbox');
  assert.equal(field('Show modified only').checked, false);
  // Recorded values, disabled.
  assert.equal(field('Show Database tab in Search Everywhere').checked, false);
  assert.equal(field('Show Database tab in Search Everywhere').disabled, true);
  assert.equal(field('Reset details of objects above the schema introspection level').checked, true);
  assert.equal(field('Open file as table if detected by scripted loader').value, 'All');
  assert.equal(field('Open file as table if detected by scripted loader').disabled, true);
  assert.equal(field('Related Rows action behavior').value, 'Navigate and filter all');
  assert.equal(field('Duration of storing changes in Local History').value, '5');
  assert.equal(field('Show the Quick Tour banner on the non-modal Welcome screen').checked, true);
  assert.ok(all().some(element => element.className === 'rb-settings-suffix' && element.textContent === 'days'));
  const restart = all().find(element => element.className === 'rb-settings-field-description' &&
    element.textContent === 'Takes effect after a restart');
  assert.equal(restart.hidden, false, 'the explanation stays under the row');
  // The two rows with Rocketbrain behavior.
  const doubleClick = field("Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab");
  assert.equal(doubleClick.checked, true, 'on by default, as in the originals');
  assert.equal(doubleClick.disabled, false);
  const preview = field('Maximum number of results to show in Find in Files/Show Usages preview');
  assert.equal(preview.value, '100');
  assert.equal(preview.disabled, false);
  assert.equal(field('Run using Gradle'), undefined, 'IntelliJ IDEA rows are not in DataGrip');
});

test('Advanced Settings search keeps matching rows or whole sections, marks the match, and Escape clears it', async () => {
  const { workbench, dialog, all, field, headings, search } = await open('datagrip');
  search('Terminal');
  assert.deepEqual(headings(), ['Run/Debug', 'Terminal']);
  assert.ok(field('Confirm rerun with process termination'), 'a stem of the word matches');
  assert.equal(field('Temporary configurations limit'), undefined);
  assert.ok(field('Typeahead'), 'a section named by the search shows all its rows');
  assert.ok(all().some(element => element.className === 'rb-settings-match' && element.textContent === 'termin'));
  assert.equal(workbench.root.ownerDocument.activeElement, field('Search advanced settings'), 'typing keeps the focus');
  assert.ok(field('Clear search'));

  search('Tool Windows');
  assert.deepEqual(headings(), ['Editor Tabs', 'Tool Windows', 'Version Control']);
  assert.ok(field('Enable Commit tool window'));
  search('Search Scopes in Find');
  assert.deepEqual(headings(), ['Search Scopes in Find, Replace, Rename']);
  search('Container Environments');
  assert.deepEqual(headings(), ['Container Environments: WSL, Docker'], 'a section without rows is its heading');
  search('zzqqxx');
  assert.deepEqual(headings(), []);
  assert.ok(all().some(element => element.className === 'rb-advanced-settings-empty' && element.textContent === 'Nothing found'));

  let prevented = false;
  field('Search advanced settings').listeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; },
    stopPropagation() {} });
  assert.equal(prevented, true);
  assert.ok(dialog(), 'the first Escape only clears the search');
  assert.equal(field('Search advanced settings').value, '');
  assert.deepEqual(headings(), dataGripSections);
  search('IDE');
  field('Clear search').click();
  assert.deepEqual(headings(), dataGripSections);
});

test('Advanced Settings Show modified only lists the rows changed from their defaults, drafts included', async () => {
  const user = new Map();
  const { all, field, headings, workbench } = await open('datagrip', user);
  const modified = () => { field('Show modified only').checked = !field('Show modified only').checked;
    field('Show modified only').listeners.get('change')(); };
  modified();
  assert.deepEqual(headings(), []);
  assert.ok(all().some(element => element.textContent === 'Nothing found'));
  modified();
  const preview = 'Maximum number of results to show in Find in Files/Show Usages preview';
  field(preview).value = '150'; field(preview).listeners.get('input')();
  const doubleClick = "Perform 'Hide All Tool Windows' / 'Restore Windows' with double-click on editor tab";
  field(doubleClick).checked = false; field(doubleClick).listeners.get('change')();
  modified();
  assert.deepEqual(headings(), ['Editor Tabs', 'Find/Replace']);
  assert.equal(field(preview).value, '150', 'the draft stays');
  assert.deepEqual(all().filter(element => element.className === 'rb-settings-field-name').map(element => element.textContent),
    [doubleClick, preview]);
  all().find(element => element.tag === 'button' && element.textContent === 'Apply').click(); await flush();
  assert.equal(user.get('rocketbrain.workbench.findPreviewMaxResults'), 150);
  assert.equal(workbench.root.querySelector('.rb-settings-backdrop') !== undefined, true);
});

test('IntelliJ IDEA Advanced Settings has its own sections and recorded values', async () => {
  const { field, headings } = await open('intellij');
  const sections = headings();
  assert.equal(sections.length, 40);
  assert.deepEqual(sections.slice(0, 8), ['Appearance', 'Bookmarks', 'Build Tools. Gradle', 'Code Completion',
    'Code Review Tools', 'Compiler', 'Container Environments: WSL, Docker', 'Database']);
  assert.ok(sections.includes('Java') && sections.includes('Kotlin') && sections.includes('Maven'));
  assert.equal(sections.includes('Welcome Screen'), false);
  assert.equal(field('Open file as table if detected by scripted loader').value, 'Table-first formats');
  assert.equal(field('Show Database tab in Search Everywhere'), undefined);
  assert.equal(field('Delegated build lifecycle phase').value, 'process-test-classes');
  assert.equal(field('GitHub host aliases').value, 'github.com');
  assert.equal(field('Use simplified splash screen').checked, false);
  assert.equal(field('Highlight the current element in browser on caret change').checked, true);
});
