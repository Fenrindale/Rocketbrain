'use strict';

// The Changes tool window of Show All Affected Files (docs/desktop-03780-git-changes-window.md): where the workbench puts it,
// its menus and its button. The window itself is tried in a browser in test/desktop-git-window.test.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');

const root = path.join(__dirname, '..'), workbench = path.join(root, 'desktop', 'workbench');
const read = name => fs.readFileSync(path.join(workbench, name), 'utf8');
const layouts = () => {
  const { outputFiles: [file] } = buildSync({ entryPoints: [path.join(workbench, 'rocketbrainToolWindowLayouts.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' });
  const module = { exports: {} }; new Function('module', 'exports', file.text)(module, module.exports); return module.exports;
};

test('the Changes tool window has the Options rows of IntelliJ IDEA and DataGrip, and Close All closes its tab', () => {
  const { toolWindowMenuFor } = layouts();
  // IntelliJ IDEA 2026.3: Speed Search | Close All | View Mode, Move to, Resize | Remove from Sidebar, without Help.
  const options = ['Speed Search', '-', 'Close All', '-', ['View Mode', 0], 'Move to', 'Resize', '-', 'Remove from Sidebar'];
  for (const mode of ['java', 'database']) {
    assert.deepEqual(toolWindowMenuFor(mode, 'options', 'Changes', false).map(row => Array.isArray(row) && row[0] !== 'View Mode' ? row[0] : row), options, mode);
    assert.equal(toolWindowMenuFor(mode, 'header', 'Changes', false).at(-1), 'Hide');
  }
  assert.match(read('rocketbrainToolWindowLayouts.ts'), /Changes: \{ 'Close All': 'rocketbrain\.desktop\.gitChanges\.closeAll' \}/);
  assert.match(read('rocketbrainGitBranches.ts'), /registerCommand\('rocketbrain\.desktop\.gitChanges\.closeAll', \(\) => changing\?\.closeAll\(\)\)/);
});

test('the button of the Changes tool window stands below Commit only while the window has a tab', () => {
  const { updateToolWindowBarButtons } = layouts();
  const button = { hidden: false }, values = { 'rocketbrain.gitChanges.open': false };
  const actions = [{ label: 'Changes', button, pressed: () => false }];
  updateToolWindowBarButtons(actions, new Set(), key => values[key]);
  assert.equal(button.hidden, true);
  values['rocketbrain.gitChanges.open'] = true; updateToolWindowBarButtons(actions, new Set(), key => values[key]);
  assert.equal(button.hidden, false);
  const titlebar = read('rocketbrainTitlebar.ts');
  assert.match(titlebar, /this\.javaTools\.append\(\.\.\.\[javaTool\('Commit'\), changesTool, repositoriesTool, javaTool\('Project'\)\]/);
  assert.match(titlebar, /const changesTool = this\.toolWindow\('Changes', 'diff', gitChangesContainer, Parts\.SIDEBAR_PART, 'container'\);/);
  assert.match(titlebar, /this\.moveContainer\(gitChangesContainer, ViewContainerLocation\.Sidebar\);/);
  assert.match(titlebar, /this\.git\?\.updateChanges\(button, target\?\.id === gitChangesContainer\);/);
  // DataGrip has no button for it: the window opens in the left part, where Database Explorer is.
  assert.match(titlebar, /show: async \(\) => \{ if \(this\.currentMode\(\) === 'java'\) await showSideTool\(label\); else \{ await this\.views\.openViewContainer\(container, true\);/);
  assert.match(titlebar, /changes: gitSide\('Changes', gitChangesContainer, 'rocketbrain\.gitChanges', \(\) => this\.gitChangesContext\)/);
  assert.equal(/this\.databaseSupplementaryActions = \[[^\]]*changesTool/.test(titlebar), false);
});

test('the extension gives the Changes tool window an empty view to draw over', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(manifest.activationEvents.includes('onView:rocketbrain.gitChanges'));
  assert.deepEqual(manifest.contributes.viewsContainers.activitybar.find(item => item.id === 'rocketbrain-git-changes'), { id: 'rocketbrain-git-changes', title: 'Changes', icon: 'media/rocketbrain.svg' });
  assert.deepEqual(manifest.contributes.views['rocketbrain-git-changes'], [{ id: 'rocketbrain.gitChanges', name: 'Changes' }]);
  const { registerGitToolWindows, CHANGES_VIEW } = require('../src/vcs/git-tool-windows-vscode');
  const views = [], vscode = { window: { registerTreeDataProvider: (id, provider) => { views.push([id, provider.getChildren()]); return { dispose() {} }; } }, commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => undefined } };
  registerGitToolWindows({}, vscode).dispose();
  assert.equal(CHANGES_VIEW, 'rocketbrain.gitChanges');
  assert.deepEqual(views, [['rocketbrain.gitCommit', []], ['rocketbrain.gitChanges', []], ['rocketbrain.gitRepositories', []]]);
});

// Show Repository at Revision (docs/desktop-05990-git-details.md).
test('the Repositories tool window stands below Commit while it has a tab, with the Options of the Changes window', () => {
  const { toolWindowMenuFor, updateToolWindowBarButtons } = layouts(), titlebar = read('rocketbrainTitlebar.ts');
  for (const mode of ['java', 'database']) assert.deepEqual(toolWindowMenuFor(mode, 'options', 'Repositories', false), toolWindowMenuFor(mode, 'options', 'Changes', false), mode);
  const button = { hidden: false }, values = { 'rocketbrain.gitRepositories.open': false }, actions = [{ label: 'Repositories', button, pressed: () => false }];
  updateToolWindowBarButtons(actions, new Set(), key => values[key]); assert.equal(button.hidden, true);
  values['rocketbrain.gitRepositories.open'] = true; updateToolWindowBarButtons(actions, new Set(), key => values[key]); assert.equal(button.hidden, false);
  assert.match(read('rocketbrainToolWindowLayouts.ts'), /Repositories: \{ 'Close All': 'rocketbrain\.desktop\.gitRepositories\.closeAll' \}/);
  assert.match(titlebar, /this\.moveContainer\(gitRepositoriesContainer, ViewContainerLocation\.Sidebar\);/);
  assert.match(titlebar, /this\.git\?\.updateRepositories\(button, target\?\.id === gitRepositoriesContainer\);/);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(manifest.activationEvents.includes('onView:rocketbrain.gitRepositories'));
  assert.deepEqual(manifest.contributes.viewsContainers.activitybar.find(item => item.id === 'rocketbrain-git-repositories'), { id: 'rocketbrain-git-repositories', title: 'Repositories', icon: 'media/rocketbrain.svg' });
  assert.deepEqual(manifest.contributes.views['rocketbrain-git-repositories'], [{ id: 'rocketbrain.gitRepositories', name: 'Repositories' }]);
});
