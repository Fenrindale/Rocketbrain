'use strict';

// Override File Type and Revert File Type Override of a file (docs/desktop-03980-override-file-type.md).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { KEY, CONTEXT, LANGUAGES, readOverrides, registerFileTypeOverrides } = require('../src/file-type-overrides-vscode');
const { ProjectTree } = require('../src/project-tree');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const root = path.resolve('override-fixture');
const notes = path.join(root, 'notes.txt'), other = path.join(root, 'other.txt');
const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });

function fixture(saved) {
  const stored = new Map(saved ? [[KEY, saved]] : []), contexts = [], languages = [], errors = [], listeners = [];
  let chosen = 'sql';
  const document = (fsPath, languageId = 'plaintext') => ({ uri: uri(fsPath), languageId, isClosed: false, lineAt: () => ({ text: '-- first' }) });
  const open = [document(notes), document(path.join(root, 'kept.sql'), 'sql')];
  const commands = new Map();
  const vscode = {
    Uri: { file: fsPath => uri(fsPath) },
    workspace: { textDocuments: open, onDidOpenTextDocument: listener => { listeners.push(listener); return { dispose() {} }; } },
    languages: { async setTextDocumentLanguage(doc, id) { languages.push([path.basename(doc.uri.fsPath), id]); doc.languageId = id; return doc; } },
    window: { async showErrorMessage(message) { errors.push(message); } },
    commands: {
      registerCommand(name, handler) { commands.set(name, handler); return { dispose() { commands.delete(name); } }; },
      async executeCommand(name, ...args) {
        if (name === 'setContext') { contexts.push(args); return; }
        if (name === 'rocketbrain.desktop.chooseFileType') return chosen;
        if (name === 'rocketbrain.desktop.usualFileType') return args[0].endsWith('.txt') ? 'plaintext' : undefined;
        throw Error('unexpected ' + name);
      }
    }
  };
  let changes = 0;
  const overrides = registerFileTypeOverrides(vscode, { state: { get: (key, value) => stored.has(key) ? stored.get(key) : value, update: async (key, value) => { stored.set(key, value); } }, changed: () => changes++ });
  return { overrides, commands, stored, contexts, languages, errors, listeners, open, document, changes: () => changes, choose: value => { chosen = value; } };
}

test('saved overrides keep only local files with a language, the first of each file', () => {
  const read = readOverrides([[notes, 'sql'], [notes, 'json'], ['relative.txt', 'sql'], [other, 'bad id'], [other, 'xml'], 'junk']);
  assert.deepEqual([...read.values()], [{ file: notes, language: 'sql' }, { file: other, language: 'xml' }]);
  assert.equal(readOverrides(undefined).size, 0);
});

test('Override File Type gives the file the chosen type until Revert File Type Override', async t => {
  const f = fixture();
  t.after(() => f.overrides.dispose());
  const override = target => f.commands.get('rocketbrain.project.overrideFileType')(target);
  const revert = target => f.commands.get('rocketbrain.project.revertFileTypeOverride')(target);
  // A Project view row and an editor tab both name the file.
  assert.deepEqual(await override({ resourceUri: uri(notes) }), { status: 'overridden', file: notes, language: 'sql' });
  assert.deepEqual(f.stored.get(KEY), [[notes, 'sql']]);
  assert.deepEqual(f.languages, [['notes.txt', 'sql']]);
  assert.deepEqual(f.contexts.slice(-2), [[LANGUAGES, { [pathToFileURL(notes).href]: 'sql' }], [CONTEXT, [pathToFileURL(notes).href]]]);
  assert.equal(f.overrides.overridden(notes), true);
  assert.equal(f.overrides.overridden(other), false);
  assert.equal(f.changes(), 1);
  // The row is Revert File Type Override now; the command refuses a second override.
  assert.equal(await override(uri(notes)), undefined);
  assert.deepEqual(f.errors, ['The file type of this file is already overridden. Revert the override first.']);
  // A file opened later takes its override.
  const later = f.document(notes);
  f.listeners[0](later);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(later.languageId, 'sql');
  // Revert gives the open file back the type its name gives it.
  assert.deepEqual(await revert(uri(notes)), { status: 'reverted', file: notes });
  assert.deepEqual(f.stored.get(KEY), []);
  assert.equal(f.open[0].languageId, 'plaintext');
  assert.deepEqual(f.contexts.slice(-2), [[LANGUAGES, {}], [CONTEXT, []]]);
  assert.equal(await revert(uri(notes)), undefined);
  // Escape in Choose File Type changes nothing.
  f.choose(undefined);
  assert.equal(await override(uri(other)), undefined);
  assert.deepEqual(f.stored.get(KEY), []);
  assert.equal(await override({ resourceUri: { scheme: 'untitled', fsPath: 'Untitled-1' } }), undefined);
  assert.equal(f.errors.at(-1), 'Choose a local file.');
});

test('overrides saved before open their files with the chosen type', async t => {
  const f = fixture([[notes, 'json']]);
  t.after(() => f.overrides.dispose());
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.languages, [['notes.txt', 'json']]);
  assert.equal(f.overrides.languageOf(notes), 'json');
});

test('the Project view row of a file with an override says ".typed"', async () => {
  const vscode = { EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} },
    workspace: { workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }], getWorkspaceFolder: () => ({ uri: { scheme: 'file', fsPath: root } }), onDidChangeTextDocument: () => ({ dispose() {} }) } };
  const tree = new ProjectTree(vscode, { fileTypeOverride: file => file === notes });
  tree.sourcePaths = async () => [];
  const kind = async file => (await tree.getTreeItem({ contextValue: 'rocketbrain.project.file', resourceUri: { scheme: 'file', fsPath: file } })).contextValue;
  assert.equal(await kind(notes), 'rocketbrain.project.file.typed');
  assert.equal(await kind(other), 'rocketbrain.project.file');
});

test('the file menu and the tab menu have Override File Type, or Revert File Type Override for a file with one', () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.project.overrideFileType': () => undefined, 'rocketbrain.project.revertFileTypeOverride': () => undefined } });
  const registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const shown = (menu, values) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0)).map(title);
  const around = (list, row) => list.slice(list.indexOf(row) - 1, list.indexOf(row) + 2);
  const file = viewItem => shown('view-item-context', { view: 'rocketbrain.project', viewItem });
  assert.deepEqual(around(file('rocketbrain.project.file'), 'Override File Type'), ['Delete…', 'Override File Type', 'Open in Right Split']);
  assert.equal(file('rocketbrain.project.file').includes('Revert File Type Override'), false);
  assert.deepEqual(around(file('rocketbrain.project.file.typed'), 'Revert File Type Override'), ['Delete…', 'Revert File Type Override', 'Open in Right Split']);
  assert.equal(file('rocketbrain.project.file.typed.source').includes('Override File Type'), false);
  const resource = pathToFileURL(notes).href, tab = overrides => shown('editor-title-context', { resource, resourceScheme: 'file', [CONTEXT]: overrides });
  assert.ok(tab([]).includes('Override File Type') && !tab([]).includes('Revert File Type Override'));
  assert.ok(tab([resource]).includes('Revert File Type Override') && !tab([resource]).includes('Override File Type'));
});

test('Choose File Type lists the languages of the editor by name, sorted as IntelliJ IDEA sorted its file types', () => {
  const out = buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainFileTypes.ts')], bundle: true, write: false, format: 'cjs', platform: 'node',
    external: ['../../*'], logLevel: 'silent' }).outputFiles[0].text;
  const loaded = { exports: {} };
  new Function('module', 'exports', 'require', out)(loaded, loaded.exports, () => ({}));
  const rows = loaded.exports.fileTypeChoiceRows([{ languageName: 'SQL', languageId: 'sql' }, { languageName: 'Plain Text', languageId: 'plaintext' },
    { languageName: 'exclude', languageId: 'ignore' }, { languageName: '.gitignore', languageId: 'gitignore' }, { languageName: 'Ignored', languageId: 'sql' },
    { languageName: 'C#', languageId: 'csharp' }, { languageName: '', languageId: 'empty' }, { languageName: 'Bad', languageId: 'bad id' }]);
  assert.deepEqual(rows.map(row => row.label), ['.gitignore', 'C#', 'exclude', 'Plain Text', 'SQL']);
  assert.deepEqual(rows.map(row => row.id), ['gitignore', 'csharp', 'ignore', 'plaintext', 'sql']);
  // The installed 0.398.0 named SQL after its first Code OSS alias and listed chat files and Rocketbrain's own languages.
  const named = loaded.exports.fileTypeChoiceRows([{ languageName: 'MS SQL', languageId: 'sql' }, { languageName: 'Agent', languageId: 'chatagent' },
    { languageName: 'Instructions', languageId: 'instructions' }, { languageName: 'Prompt', languageId: 'prompt' }, { languageName: 'Skill', languageId: 'skill' },
    { languageName: 'Search Result', languageId: 'search-result' }, { languageName: 'Code Snippets', languageId: 'snippets' },
    { languageName: 'Rocketbrain JDBC SQL', languageId: 'rocketbrain-jdbc' }, { languageName: 'Java Regular Expression', languageId: 'rocketbrain-java-regex' },
    { languageName: 'rocketbrain-answer-json', languageId: 'rocketbrain-answer-json' }, { languageName: 'SQLite SQL', languageId: 'rocketbrain-sqlite' }]);
  assert.deepEqual(named.map(row => row.label), ['SQL', 'SQLite SQL']);
});
