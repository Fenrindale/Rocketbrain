'use strict';

// Editor | File Types | Ignored Files and Folders (files.exclude) in the Rocketbrain Project view and the search for files.

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ignoredPatterns, ignoredNameMatcher, excludeGlob } = require('../src/ignored-files');
const { ProjectTree } = require('../src/project-tree');

const settings = value => ({ workspace: { getConfiguration: section => ({ get: key => section === 'files' && key === 'exclude' ? value : undefined }) } });

test('the ignored patterns are the files.exclude keys turned on', () => {
  assert.deepEqual(ignoredPatterns(settings({ '**/.git': true, '**/Thumbs.db': false, '**/*.orig': true, 'bad': 'yes' })), ['**/.git', '**/*.orig']);
  assert.deepEqual(ignoredPatterns(settings(undefined)), []);
  assert.deepEqual(ignoredPatterns(settings(['**/x'])), []);
  assert.deepEqual(ignoredPatterns({ workspace: { getConfiguration() { throw Error('closed'); } } }), []);
  assert.deepEqual(ignoredPatterns(undefined), []);
});

test('a pattern of one name hides that name anywhere and leaves patterns with a folder in them alone', () => {
  const ignored = ignoredNameMatcher(['**/.git', '**/*.orig', 'build', '**/{tmp,cache}', 'docs/**', '**/a?c', 'out/bin'], false);
  for (const name of ['.git', 'x.orig', 'build', 'tmp', 'cache', 'abc']) assert.equal(ignored(name), true, name);
  for (const name of ['.github', 'orig', 'Build', 'docs', 'bin', 'out', 'abbc', 'tmpcache']) assert.equal(ignored(name), false, name);
  assert.equal(ignoredNameMatcher(['Build'], true)('build'), true);
  assert.equal(ignoredNameMatcher(['**/{open'], false)('{open'), false, 'an unclosed brace hides nothing');
  assert.equal(ignoredNameMatcher([], false)('anything'), false);
});

test('the search for files leaves out the ignored patterns and what is under them', () => {
  assert.equal(excludeGlob(['**/node_modules/**'], []), '**/node_modules/**');
  assert.equal(excludeGlob(['**/node_modules/**', '**/.git/**'], ['**/*.orig', 'build', '**/{a,b}']),
    '{**/node_modules/**,**/.git/**,**/*.orig,**/*.orig/**,**/build,**/build/**}');
});

test('the Project view hides ignored names and shows them again when the setting changes', async () => {
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => `file:///${fsPath}` });
  const root = uri(path.resolve('ignored-fixture'));
  let exclude = { '**/.git': true, '**/*.orig': true, '**/logs': true };
  const vscode = {
    FileType: { File: 1, Directory: 2 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    EventEmitter: class { fire() {} dispose() {} },
    Uri: { file: uri, joinPath: (owner, name) => uri(path.join(owner.fsPath, name)) },
    window: {},
    workspace: {
      workspaceFolders: [{ uri: root, name: 'Fixture' }],
      getConfiguration: section => ({ get: key => section === 'files' && key === 'exclude' ? exclude : undefined }),
      fs: { readDirectory: async () => [['src', 2], ['logs', 2], ['Main.java', 1], ['Main.java.orig', 1], ['.git', 2]] }
    },
    commands: { getCommands: async () => [] }
  };
  const tree = new ProjectTree(vscode);
  const names = async () => (await tree.readEntries(root)).map(([name]) => name);
  assert.deepEqual(await names(), ['src', 'Main.java']);
  exclude = { '**/.git': true, '**/*.orig': false };
  assert.deepEqual(await names(), ['logs', 'src', 'Main.java', 'Main.java.orig']);
});
