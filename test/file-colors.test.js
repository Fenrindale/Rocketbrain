'use strict';

// Settings › File Colors, extension side: the first scope of the page that holds each tab or row. Originals:
// orig-idea/project-view-colors-tests-0286.png, project-view-library-rows-0287.png, project-view-scratch-colors-0287.png,
// editor-tab-outside-0287.png.

const assert = require('node:assert/strict');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const test = require('node:test');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { registerFileColors, MATCH_COMMAND, REVISION_KEY } = require('../src/file-colors');

class EventEmitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of [...this.listeners]) listener(value); } dispose() { this.listeners.clear(); } }

const base = path.resolve(path.parse(process.cwd()).root, 'work');
const project = path.join(base, 'demo'), scratch = path.join(base, 'data', 'scratches');
const uriOf = file => pathToFileURL(file).toString();

const tabOf = (file, more) => ({ input: { uri: { fsPath: file } }, ...more });

function setup({ scopes = [], tabs = [], extensions, onDidChangeTabGroups } = {}) {
  const commands = new Map(), contexts = [], listeners = { scopes: [], tree: [], tabs: [] };
  const listen = list => listener => { list.push(listener); return { dispose() { list.splice(list.indexOf(listener), 1); } }; };
  const vscode = { EventEmitter, extensions,
    Uri: { parse(value, strict) {
      const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(value)?.[1];
      if (!scheme && strict) throw Error('Scheme is missing.');
      return { scheme, fsPath: scheme === 'file' ? fileURLToPath(value) : value.slice((scheme || '').length + 1) };
    } },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, key, value) { contexts.push([id, key, value]); } },
    workspace: { onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    window: { tabGroups: { all: [{ tabs: tabs.map(file => tabOf(file)) }], onDidChangeTabs: listen(listeners.tabs), ...onDidChangeTabGroups ? { onDidChangeTabGroups } : {} } }
  };
  const context = { subscriptions: [] }, asked = [];
  const service = registerFileColors(context, vscode, { delay: 5,
    fileScopes: { snapshot: () => ({ scopes }), onDidChange: listen(listeners.scopes) },
    projectRoots: async () => [project], specialRoots: () => [{ uri: { fsPath: scratch } }],
    sourceRootPaths: async kind => { asked.push(kind); return kind === 'test' ? [path.join(project, 'src', 'test', 'java')] : [path.join(project, 'src', 'main', 'java')]; },
    onDidChangeProject: listen(listeners.tree) });
  const match = async (scopeIds, items) => (await commands.get(MATCH_COMMAND)({ scopeIds, items })).matches;
  return { service, match, contexts, listeners, commands, asked, tabGroups: vscode.window.tabGroups };
}

test('a test source root and everything under it is in Tests, its parent folder is not', async () => {
  const { match, service } = setup();
  const at = (...parts) => uriOf(path.join(project, ...parts));
  assert.deepEqual(await match(['non-project', 'tests'], [at('src', 'test'), at('src', 'test', 'java'), at('src', 'test', 'java', 'demo'),
    at('src', 'test', 'java', 'demo', 'AppTest.java'), at('src', 'test', 'java', 'demo', 'AppTest.java') + ':member:0:3:2', at('src', 'main', 'java', 'demo', 'App.java')]),
  [null, 'tests', 'tests', 'tests', 'tests', null]);
  assert.deepEqual(await match(['production'], [at('src', 'main'), at('src', 'main', 'java', 'demo', 'App.java')]), [null, 'production']);
  service.dispose();
});

test('members gives every scope of an item, changed files come from Git, and a change is announced', async () => {
  const file = path.join(project, 'src', 'main', 'java', 'demo', 'App.java'), other = path.join(project, 'src', 'main', 'java', 'demo', 'Other.java');
  const state = new EventEmitter(), opened = new EventEmitter();
  const repository = { state: { onDidChange: state.event, indexChanges: [], workingTreeChanges: [{ uri: { fsPath: file } }], mergeChanges: [] } };
  const { service } = setup({ extensions: { getExtension: id => id === 'vscode.git' ? { isActive: true, exports: { getAPI: () => ({ repositories: [repository], onDidOpenRepository: opened.event }) } } : undefined } });
  const ask = () => service.members(['production', 'tests', 'changed'], [uriOf(file), uriOf(other), 'not an address']);
  assert.deepEqual(await ask(), [['production', 'changed'], ['production'], []]);
  let told = 0; service.onDidChange(() => told++);
  repository.state.workingTreeChanges = []; state.fire();
  await wait(40);
  assert.equal(told, 1);
  assert.deepEqual((await ask())[0], ['production']);
  service.dispose();
});

test('library files and files outside the project are Non-Project Files, scratch files are not', async () => {
  const { match, service } = setup();
  const jar = path.join(base, 'outside', 'sample-tools.jar');
  const items = ['rocketbrain.project.externalLibraries', `rocketbrain.project.library:${jar}`, `rocketbrain.project.library:${jar}!/sample/tools/Note.class`,
    `rocketbrain.project.library:${uriOf(path.join(base, 'outside', 'classes', 'Note.class'))}`, 'jdt://contents/sample-tools.jar/sample.tools/Note.class',
    uriOf(path.join(base, 'outside', 'note.txt')), uriOf(path.join(scratch, 'scratch-1.sql')), uriOf(path.join(project, 'README.md')),
    'untitled:Untitled-1', 'rocketbrain.project.specialFiles'];
  assert.deepEqual(await match(['non-project'], items),
    [null, 'non-project', 'non-project', 'non-project', 'non-project', 'non-project', null, null, null, null]);
  assert.deepEqual(await match(['scratches', 'markdown', 'project-files', 'all'], items.slice(5)), ['all', 'scratches', 'markdown', null, null]);
  service.dispose();
});

test('the first scope of the list that holds the file gives the color; named scopes and open files are scopes too', async () => {
  const open = path.join(project, 'notes.sql');
  const { match, service } = setup({ scopes: [{ id: 'scope:sql', name: 'SQL', pattern: 'file:*.sql' }, { id: 'scope:docs', name: 'Docs', pattern: 'file:docs//*' }], tabs: [open] });
  const items = [uriOf(open), uriOf(path.join(project, 'docs', 'plan.sql')), uriOf(path.join(project, 'docs')), uriOf(path.join(base, 'else.sql')), uriOf(project)];
  assert.deepEqual(await match(['scope:docs', 'scope:sql'], items), ['scope:sql', 'scope:docs', null, null, null]);
  assert.deepEqual(await match(['scope:sql', 'scope:docs', 'scope:gone'], items), ['scope:sql', 'scope:sql', null, null, null]);
  assert.deepEqual(await match(['open-files', 'project-files'], items), ['open-files', 'project-files', 'project-files', null, 'project-files']);
  service.dispose();
});

test('a change of scopes, source roots or open files counts the revision up once per burst', async () => {
  const { match, service, contexts, listeners, commands, asked, tabGroups } = setup();
  assert.deepEqual(contexts, [['setContext', REVISION_KEY, 1]]);
  await match(['tests'], []); await match(['tests'], []);
  assert.deepEqual(asked, ['test'], 'source roots are read once until something changes');
  for (const listener of listeners.tabs) listener();
  await wait(20);
  assert.equal(contexts.length, 1, 'open files do not matter while no row uses them');
  for (const listener of [...listeners.tree, ...listeners.tree, ...listeners.scopes]) listener();
  await wait(20);
  assert.deepEqual(contexts.at(-1), ['setContext', REVISION_KEY, 2]); assert.equal(contexts.length, 2);
  await match(['tests', 'open-files'], []);
  assert.deepEqual(asked, ['test', 'test']);
  tabGroups.all[0].tabs.push(tabOf(path.join(project, 'readme.md')));
  for (const listener of listeners.tabs) listener();
  await wait(20);
  assert.deepEqual(contexts.at(-1), ['setContext', REVISION_KEY, 3]);
  assert.equal(await commands.get(MATCH_COMMAND)({ scopeIds: 'all', items: [] }), undefined);
  assert.equal(await commands.get(MATCH_COMMAND)({ scopeIds: ['all'], items: Array(501).fill('file:///x') }), undefined);
  service.dispose();
  assert.equal(commands.has(MATCH_COMMAND), false); assert.deepEqual(listeners, { scopes: [], tree: [], tabs: [] });
});

test('a tab that is edited, saved, pinned, selected or moved gives no file another color, only an opened or closed file does', async () => {
  const app = path.join(project, 'App.java'), notes = path.join(project, 'notes.md'), readme = path.join(project, 'readme.md'), groups = new EventEmitter();
  const { match, service, contexts, listeners, tabGroups } = setup({ tabs: [app, notes], onDidChangeTabGroups: groups.event }), left = tabGroups.all[0];
  const revision = async () => { for (const listener of [...listeners.tabs]) listener(); await wait(20); return contexts.at(-1)[2]; }, ask = () => match(['open-files'], [app, notes, readme].map(uriOf));
  left.tabs.push(tabOf(readme)); assert.equal(await revision(), 1, 'nothing asked for the open files yet'); left.tabs.pop();
  assert.deepEqual(await ask(), ['open-files', 'open-files', null]);
  left.tabs[0] = tabOf(app, { isDirty: true }); assert.equal(await revision(), 1); left.tabs[0] = tabOf(app, { isPinned: true, isActive: true }); assert.equal(await revision(), 1);
  left.tabs.reverse(); assert.equal(await revision(), 1); left.tabs.push({ label: 'Settings', input: undefined }); assert.equal(await revision(), 1, 'a page without a file');
  tabGroups.all.push({ tabs: [tabOf(app)] }); assert.equal(await revision(), 1, 'the same file in a second group');
  left.tabs.push(tabOf(readme)); assert.equal(await revision(), 2); assert.equal(await revision(), 2); assert.deepEqual(await ask(), ['open-files', 'open-files', 'open-files']); assert.equal(await revision(), 2);
  left.tabs = [tabOf(readme)]; assert.equal(await revision(), 3); assert.deepEqual(await ask(), ['open-files', null, 'open-files']);
  // A group that closes with its tabs is told without a word about the tabs.
  tabGroups.all.pop(); groups.fire({}); await wait(20); assert.equal(contexts.at(-1)[2], 4); assert.deepEqual(await ask(), [null, null, 'open-files']);
  service.dispose(); assert.equal(groups.listeners.size, 0);
});
