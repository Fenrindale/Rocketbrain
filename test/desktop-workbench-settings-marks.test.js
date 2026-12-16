'use strict';

// The project mark of the Settings tree as recorded in DataGrip and IntelliJ IDEA 2026.3: every group unfolded by its arrow so no
// page was opened (orig-dg/settings-tree-mark-paths-0248.json, orig-idea/settings-tree-mark-paths-0248.json), and again after every
// page had been opened (settings-tree-marks-*-0248.png, settings-tree-visited-*-0248.png), when Inlay Hints and a few other rows
// lose the mark. The page title of a marked row shows the mark with the original tooltip (orig-dg/settings-file-encodings-0248.json).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const tooltip = 'Settings marked with this icon are only applied to the current project. Non-marked settings are applied to all projects.';
const open = async (mode, page) => {
  // A page is only there when its settings are: Live Templates has one.
  const configurationService = { getValue: () => undefined, inspect: key => key === 'rocketbrain.liveTemplates' ? { defaultValue: {} } : {}, updateValue: async () => {}, keys: () => ({ default: ['rocketbrain.liveTemplates'] }), onDidChangeConfiguration: () => ({ dispose() {} }) };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop'));
  const rows = () => all().filter(element => element.attributes?.get('role') === 'treeitem');
  const mark = element => element?.children.find(child => child.className?.split(' ').includes('rb-settings-project-mark'));
  const marked = () => rows().filter(row => mark(row)).map(row => row.attributes.get('aria-label'));
  const row = label => rows().find(element => element.attributes.get('aria-label') === label);
  const heading = () => all().find(element => element.className === 'rb-settings-heading');
  return { rows, marked, row, heading, mark };
};

test('the Settings tree marks the rows the originals apply to the current project only', async () => {
  const datagrip = await open('datagrip', 'editor-general');
  assert.deepEqual(datagrip.rows().map(row => row.attributes.get('aria-label')).filter(label => /^(Editor|Version Control)/.test(label)),
    ['Editor', 'Editor > General', 'Editor > Code Editing', 'Editor > Color Scheme', 'Editor > Code Style', 'Editor > Inspections', 'Editor > Live Templates', 'Editor > File Types', 'Editor > Inlay Hints',
      'Editor > Duplicates', 'Editor > Intentions', 'Editor > Language Injections', 'Editor > Natural Languages', 'Editor > Reader Mode', 'Editor > TextMate Bundles', 'Version Control']);
  // Reader Mode keeps its mark in both originals, also once opened (orig-dg/settings-reader-mode-0278.png).
  assert.deepEqual(datagrip.marked(), ['Editor > Inspections', 'Editor > Inlay Hints', 'Editor > Language Injections', 'Editor > Reader Mode', 'Version Control']);
  // The mark sits after the row name and is not read out; the row name says the page.
  const inlay = datagrip.mark(datagrip.row('Editor > Inlay Hints'));
  assert.equal(datagrip.row('Editor > Inlay Hints').children.at(-1), inlay);
  assert.deepEqual([inlay.className, inlay.attributes.get('aria-hidden')], ['rb-settings-project-mark codicon codicon-window', 'true']);
  // Editor > General applies to all projects: its title has no mark.
  assert.equal(datagrip.mark(datagrip.heading()), undefined);
  const idea = await open('intellij', 'editor-general');
  // Copyright keeps its mark too (orig-idea/settings-copyright-0278.png).
  assert.deepEqual(idea.marked(), ['Editor > Inspections', 'Editor > Copyright', 'Editor > Inlay Hints', 'Editor > Language Injections', 'Editor > Reader Mode', 'Version Control']);
  const system = await open('intellij', 'system-settings');
  assert.ok(system.marked().includes('Appearance & Behavior > System Settings'), system.marked().join(', '));
});

test('a marked page shows the mark after its title with the original tooltip', async () => {
  const { row, heading, mark } = await open('datagrip', 'editor-general');
  row('Version Control').click();
  assert.equal(heading().textContent, 'Version Control');
  const shown = mark(heading());
  assert.deepEqual([shown.className, shown.title, shown.attributes.get('role'), shown.attributes.get('aria-label')],
    ['rb-settings-project-mark codicon codicon-window', tooltip, 'img', tooltip]);
});

test('Inlay Hints loses its mark once its page has been opened, as in the originals', async () => {
  const { row, heading, mark, marked } = await open('datagrip', 'editor-general');
  assert.ok(marked().includes('Editor > Inlay Hints'));
  row('Editor > Inlay Hints').click();
  assert.equal(mark(heading()), undefined);
  assert.deepEqual(marked(), ['Editor > Inspections', 'Editor > Language Injections', 'Editor > Reader Mode', 'Version Control']);
  row('Editor > General').click();
  assert.deepEqual(marked(), ['Editor > Inspections', 'Editor > Language Injections', 'Editor > Reader Mode', 'Version Control']);
  // A dialog opened again starts with the mark.
  assert.ok((await open('datagrip', 'editor-general')).marked().includes('Editor > Inlay Hints'));
  // Opening Settings on Inlay Hints shows it without the mark from the start.
  const direct = await open('datagrip', 'editor-inlay-hints-database');
  assert.deepEqual([direct.marked(), direct.mark(direct.heading())], [['Editor > Inspections', 'Editor > Language Injections', 'Editor > Reader Mode', 'Version Control'], undefined]);
});
