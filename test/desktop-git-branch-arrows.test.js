'use strict';

// The arrows after the branch name in the title bar and the tooltip that counts the commits (docs/desktop-03860-git-branch-arrows.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the branch widget shows an arrow for outgoing and incoming commits and counts them in its tooltip', async () => {
  let branch = { label: 'main', available: true };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.desktop.gitBranch': () => branch } });
  await flush();
  const refresh = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.refreshGitHeader'); await flush(); await flush(); };
  await refresh();
  const widget = workbench.button('main');
  const arrows = () => widget.children.filter(child => child.className === 'rb-header-branch-arrows').flatMap(child => child.children.map(part => [part.className, part.textContent]));
  assert.deepEqual(arrows(), []);
  assert.equal(widget.title, 'Git Branch: main');
  branch = { label: 'main', available: true, ahead: 3 };
  await refresh();
  assert.deepEqual(arrows(), [['rb-header-branch-out', '↗']]);
  assert.equal(widget.title, 'Git Branch: main\n3 outgoing commits');
  assert.equal(widget.attributes.get('aria-label'), 'main');
  assert.equal(widget.children.at(-1).className, 'rb-header-branch-arrows', 'the arrows follow the name');
  branch = { label: 'main', available: true, ahead: 1, behind: 2 };
  await refresh();
  assert.deepEqual(arrows(), [['rb-header-branch-in', '↙'], ['rb-header-branch-out', '↗']]);
  assert.equal(widget.title, 'Git Branch: main\n2 incoming commits\n1 outgoing commit');
  // While a merge runs the widget names the merge and keeps its arrows; the name is set again on the label, not on the arrows.
  workbench.updateContext('rocketbrain.git.merging', true); await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'Merging main');
  assert.equal(widget.children.find(child => child.className === 'rb-workbench-label').textContent, 'Merging main');
  assert.deepEqual(arrows(), [['rb-header-branch-in', '↙'], ['rb-header-branch-out', '↗']]);
  branch = { label: 'main', available: true }; workbench.updateContext('rocketbrain.git.merging', false);
  await refresh();
  assert.deepEqual(arrows(), []);
  assert.equal(widget.title, 'Git Branch: main');
  workbench.dispose();
});

// Source Control's branch and sync button of the status bar stay hidden: the originals show the branch in the title bar only.
test('the status bar has no branch of Source Control', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.part\.statusbar :is\(\[id="status\.problems"\], [^)]*\[id\^="status\.scm\."\]\),[^{]*\{\s*display: none !important;/);
});

// The rows of the Git windows take the classes Code OSS gives its own file labels, so the file icon theme draws a Java file with
// the icon of its language as on the editor tab.
test('a file of a Git window row gets the classes of the file icon theme, with its language', () => {
  const path = require('node:path'), { buildSync } = require('esbuild'), module_ = { exports: {} };
  new Function('module', 'exports', buildSync({ stdin: { contents: "export { gitFileIcon } from './rocketbrainGitDialogs';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
  const { gitFileIcon } = module_.exports;
  assert.equal(gitFileIcon('Dates.java'), 'monaco-icon-label file-icon dates.java-name-file-icon name-file-icon java-ext-file-icon ext-file-icon java-lang-file-icon');
  assert.equal(gitFileIcon('types.d.ts'), 'monaco-icon-label file-icon types.d.ts-name-file-icon name-file-icon d.ts-ext-file-icon ts-ext-file-icon ext-file-icon typescript-lang-file-icon');
  assert.equal(gitFileIcon('notes.txt').split(' ').at(-1), 'plaintext-lang-file-icon');
  assert.equal(gitFileIcon('shop.sqlite.sql').split(' ').at(-1), 'rocketbrain-sqlite-lang-file-icon');
  assert.equal(gitFileIcon('Dockerfile'), 'monaco-icon-label file-icon dockerfile-name-file-icon name-file-icon ext-file-icon dockerfile-lang-file-icon');
  assert.equal(gitFileIcon('my notes.unknown'), 'monaco-icon-label file-icon my/notes.unknown-name-file-icon name-file-icon unknown-ext-file-icon ext-file-icon');
});
