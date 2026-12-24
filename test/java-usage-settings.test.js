'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { test } = require('node:test');
const { createUsageSearch } = require('../src/java/usage-vscode');
const { ROW, registerRowKeys } = require('../src/java/row-keys-vscode');

const files = {
  'src/demo/Shape.java': 'package demo;\n\ninterface Shape {\n  double area(int scale);\n}\nclass Circle implements Shape {\n  double radius;\n  Circle(double radius) { this.radius = radius; }\n  public double area(int scale) { return scale * radius; }\n  double getRadius() { return radius; }\n}\n',
  'src/demo/Plan.java': 'package demo;\n\nclass Plan {\n  // area of a Circle\n  double sum(Shape shape, Circle circle) { return shape.area(1) + circle.area(2) + new Circle(3).getRadius(); }\n}\n',
  'notes.txt': 'demo.Circle is round.\nIts radius and its area, demo.Circle again; not aDemo.Circle.\n',
};
/** A Java engine that knows every name of the files above by its declaration. */
async function project(t, { saved, answer, scopes, around = [] } = {}) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-usage-settings-')));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
  const parse = value => ({ scheme: 'file', authority: '', query: '', fragment: '', path: new URL(value).pathname, fsPath: fileURLToPath(value), toString: () => value });
  const uriOf = name => parse(pathToFileURL(path.join(root, name)).href), documents = new Map();
  for (const [name, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true }); await fs.writeFile(path.join(root, name), text);
    const uri = uriOf(name), document = { uri, languageId: name.endsWith('.java') ? 'java' : 'plaintext', version: 1, text, getText: () => document.text, validatePosition: at => at };
    documents.set(uri.toString(), document);
  }
  const calls = [], registered = new Map(), state = new Map(saved ? [['rocketbrain.java.findUsagesOptions', saved]] : []);
  const range = (text, from, length) => { const at = offset => { const before = text.slice(0, offset).split('\n'); return { line: before.length - 1, character: before.at(-1).length }; }; return { start: at(from), end: at(from + length) }; };
  const declarations = { Shape: ['src/demo/Shape.java', 'Shape {'], Circle: ['src/demo/Shape.java', 'Circle implements'], radius: ['src/demo/Shape.java', 'radius;'], getRadius: ['src/demo/Shape.java', 'getRadius'], area: ['src/demo/Shape.java', 'area(int scale);'], sum: ['src/demo/Plan.java', 'sum('] };
  const wordAt = ({ textDocument, position }) => {
    const text = documents.get(textDocument.uri).getText(), line = text.split('\n')[position.line];
    for (const match of line.matchAll(/\w+/g)) if (match.index <= position.character && position.character <= match.index + match[0].length) return { word: match[0], text, offset: text.split('\n').slice(0, position.line).join('\n').length + (position.line ? 1 : 0) + match.index };
  };
  const place = (name, marker, length) => { const uri = uriOf(name).toString(), text = documents.get(uri).getText(); return { uri, range: range(text, text.indexOf(marker), length) }; };
  const java = {
    start: async () => ({ state: 'running', runtimeIdentity: 'engine' }), getState: () => ({ state: 'running', runtimeIdentity: 'engine' }), spring: { analyze: async () => ({}) },
    async navigationLocations(kind, params) {
      const { word, text, offset } = wordAt(params) ?? { word: '', text: '', offset: 0 }, own = declarations[word]; calls.push(kind + ' ' + word);
      const isConstructor = text.startsWith('Circle(double', offset), isOverride = text.startsWith('area(int scale) {', offset);
      if (kind === 'declaration') return isConstructor || isOverride ? [{ uri: params.textDocument.uri, range: range(text, offset, word.length) }] : own ? [place(...own, word.length)] : [];
      if (kind === 'super') return isOverride ? [place(...declarations.area, 4)] : [];
      if (kind === 'implementation') return word === 'area' ? [place('src/demo/Shape.java', 'area(int scale) {', 4)] : word === 'Shape' ? [place('src/demo/Shape.java', 'Circle implements', 6)] : [];
      if (isConstructor) return [place('src/demo/Plan.java', 'new Circle(3)', 13)];
      // For a name that it does not know the engine takes the method or the field around it.
      if (!own) return around.map(at => place(...at));
      const found = [];
      for (const [uri, document] of documents) if (document.languageId === 'java') for (const match of document.text.matchAll(new RegExp('\\b' + word + '\\b', 'g'))) {
        const rest = document.text.slice(match.index);
        if (uri === uriOf(own[0]).toString() && match.index === document.text.indexOf(own[1]) || document.text.slice(0, match.index).split('\n').at(-1).includes('//') || /^Circle\(double/.test(rest)) continue;
        // A call through the interface is no call of the class's own method.
        if (word === 'area' && (rest.startsWith('area(int') || isOverride !== (document.text[match.index - 2] === 'e' && document.text.slice(match.index - 7, match.index) === 'circle.'))) continue;
        if (word === 'radius' && /^radius[);] ?(?:\{|$)/.test(rest) && document.text.slice(match.index - 7, match.index) === 'double ') continue;
        found.push({ uri, range: range(document.text, match.index, word.length) });
      }
      return found;
    },
  };
  const list = scopes ?? [{ id: 'all', label: 'All Places', off: true }, { id: 'project', label: 'Project Files' }, { id: 'module:app', label: "Module 'app'" }, { id: 'current', label: 'Current File' }];
  const vscode = {
    env: { appName: 'Rocketbrain' }, Uri: { parse, file: file => parse(pathToFileURL(file).href) }, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } },
    Range: class { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }, RelativePattern: class { constructor(folder, pattern) { Object.assign(this, { folder, pattern }); } },
    CancellationTokenSource: class { token = { isCancellationRequested: false }; cancel() {} dispose() {} }, EventEmitter: class { event = () => ({ dispose() {} }); fire() {} dispose() {} },
    TreeItem: class {}, TreeItemCollapsibleState: {}, ThemeIcon: class {},
    workspace: { isTrusted: true, workspaceFolders: [{ uri: parse(pathToFileURL(root).href), name: 'app' }], textDocuments: [...documents.values()],
      getWorkspaceFolder(uri) { return uri.fsPath.startsWith(root) ? this.workspaceFolders[0] : undefined; }, findFiles: async () => Object.keys(files).map(uriOf), openTextDocument: async uri => documents.get(uri.toString()) },
    window: { createTreeView: () => ({ selection: [], async reveal() {}, dispose() {} }), showErrorMessage(message) { throw Error(message); }, async showInformationMessage(message) { calls.push('say ' + message); },
      async showTextDocument(document, options) { calls.push(['show', path.basename(document.uri.fsPath), options.selection.start.line]); } },
    commands: { registerCommand(id, action) { registered.set(id, action); return { dispose() {} }; }, async executeCommand(id, ...args) {
      if (id === 'rocketbrain.project.findScopes') return list;
      if (id === 'rocketbrain.project.findScope') return args[0].id === 'module:app' ? { folders: [path.join(root, 'src')] } : {};
      calls.push([id.replace('rocketbrain.', ''), ...args]);
      if (id === 'rocketbrain.desktop.projectItemDialog') return answer(args[0]);
      if (id === 'rocketbrain.desktop.chooseRecentUsages') return answer(args[0]);
    } },
  };
  const service = createUsageSearch(vscode, java, (_title, work) => work({ isCancellationRequested: false }), { get: key => state.get(key), update: async (key, value) => void state.set(key, value) });
  t.after(() => service.dispose());
  const at = (name, marker, shift = 1) => { const document = documents.get(uriOf(name).toString()), { start } = range(document.text, document.text.indexOf(marker) + shift, 1); vscode.window.activeTextEditor = { document, selection: { active: start } }; };
  const taken = name => calls.filter(call => Array.isArray(call) && call[0] === name).map(call => call.slice(1));
  const shown = () => { const [usages] = taken('desktop.findUsagesWindow').at(-1); return { ...usages, places: usages.places.map(item => `${path.basename(new URL(item.uri).pathname)}:${item.line} ${item.type}${item.nonCode ? ' (words)' : ''}`) }; };
  return { service, vscode, calls, taken, at, shown, state, registered, documents, uriOf };
}

test('Find Usages shows the kinds of usages of a class, and its name in other files under a heading of its own', async t => {
  const p = await project(t); p.at('src/demo/Plan.java', 'Circle circle'); await p.service.choose();
  const { title, caption, name, detail, where, heading, places } = p.shown();
  assert.deepEqual([title, caption, name, detail, where, heading], ['demo.Circle in Project Files', 'Class', 'Circle', 'of demo', 'Project Files', 'Usages in Project Files']);
  assert.deepEqual(places, ['notes.txt:1 Unclassified (words)', 'notes.txt:2 Unclassified (words)', 'Plan.java:5 Method parameter declaration', 'Plan.java:5 New instance creation']);
  assert.deepEqual(p.taken('desktop.projectItemDialog'), []);
});

test('The window searches with its boxes and its scope, and a plain search keeps them', async t => {
  let asked; const p = await project(t, { answer: request => { asked = request; return { action: 'ok', checks: ['usages', 'overriding'], scope: 'module:app', tab: false }; } });
  p.at('src/demo/Plan.java', 'area(1)'); await p.service.showSettings();
  assert.deepEqual({ ...asked, checks: asked.checks.map(item => item.label + (item.checked ? ' *' : '')), scopes: asked.scopes.value }, { kind: 'form', title: 'Find Usages', ok: 'Find', width: 374, subject: { kind: 'Abstract method', name: 'area(int) of interface demo.Shape' }, caption: 'Find:',
    checks: ['Usages *', 'Search for base method usages *', 'Implementing methods', 'Text occurrences', 'Skip results tab with one usage'], scopes: 'project', tab: 'off' });
  assert.deepEqual([p.shown().heading, p.shown().places], ["Usages or implementing methods in Module 'app'", ['Plan.java:5 Unclassified', 'Shape.java:9 Unclassified']]);
  p.at('src/demo/Shape.java', 'area(int scale) {'); await p.service.choose();
  assert.equal(p.shown().heading, "Usages or overriding methods in Module 'app'"); assert.deepEqual(p.shown().places, ['Plan.java:5 Unclassified', 'Shape.java:9 Unclassified']);
  assert.deepEqual([...p.state.values()], [{ boxes: { method: { usages: true, base: false, overriding: true, text: false, single: false } }, within: { id: 'module:app', label: "Module 'app'" } }]);
  p.at('src/demo/Shape.java', 'Shape {'); await p.service.showSettings(); assert.deepEqual([asked.tab, asked.scopes.value], ['on', 'module:app'], 'the kept scope is chosen, and there are results now');
});

test('The members, the accessors, the base method and the heirs are searched when they are asked for', async t => {
  const p = await project(t), search = (chosen, from, marker) => { p.at(from, marker); const { document, selection } = p.vscode.window.activeTextEditor; return p.service.inspect({ uri: document.uri, position: selection.active, scope: 'workspace', chosen }); };
  const places = async (...args) => (await search(...args)).targets.map(item => `${path.basename(item.displayPath)}:${item.range.start.line + 1} ${item.label}`);
  assert.deepEqual(await places(['usages', 'base'], 'src/demo/Shape.java', 'area(int scale) {'), ['Plan.java:5 Unclassified', 'Plan.java:5 Unclassified'], 'the call through the interface as well');
  assert.deepEqual(await places(['constructors'], 'src/demo/Shape.java', 'Circle implements'), ['Plan.java:5 New instance creation'], 'only where it is made, once');
  assert.deepEqual(await places(['usages'], 'src/demo/Shape.java', 'Circle implements'), ['Plan.java:5 Method parameter declaration'], 'without the places where it is made');
  assert.deepEqual(await places(['implementing'], 'src/demo/Shape.java', 'Shape {'), ['Shape.java:6 Value read']); assert.deepEqual(await places(['derivedInterfaces'], 'src/demo/Shape.java', 'Shape {'), []);
  assert.deepEqual(await places(['accessors', 'text'], 'src/demo/Shape.java', 'radius;'), ['notes.txt:2 Unclassified', 'Plan.java:5 Unclassified', 'Shape.java:8 Value write', 'Shape.java:8 Value read', 'Shape.java:9 Value read', 'Shape.java:10 Value read']);
  assert.deepEqual(await places(['methods'], 'src/demo/Shape.java', 'Circle implements'), ['Plan.java:5 Value read', 'Plan.java:5 Value read']);
});

test('Nothing found is said beside the tool window, and one usage can be opened at once', async t => {
  const p = await project(t, { saved: { boxes: { method: { single: true } } } });
  p.at('src/demo/Plan.java', 'sum('); await p.service.choose();
  assert.deepEqual(p.taken('desktop.findNothing'), [[{ heading: 'Usages or usages of base method of sum(Shape, Circle)', where: 'Project Files', notes: [] }]]); assert.deepEqual(p.taken('desktop.findUsagesWindow'), []);
  p.at('src/demo/Shape.java', 'getRadius'); await p.service.choose();
  assert.deepEqual([p.taken('show'), p.taken('desktop.findUsagesWindow')], [[['Plan.java', 4]], []]);
});

test('A name that the engine cannot resolve does not get the usages of the method around it', async t => {
  const p = await project(t, { around: [['src/demo/Shape.java', 'area(int scale) {', 4], ['src/demo/Plan.java', 'area(1)', 4]] }), plan = p.documents.get(p.uriOf('src/demo/Plan.java').toString());
  plan.text = plan.text.replace('Circle circle', 'Elsewhere circle'); p.at('src/demo/Plan.java', 'Elsewhere'); await p.service.choose();
  assert.deepEqual(p.taken('desktop.findUsagesWindow'), []); assert.deepEqual(p.taken('desktop.findNothing').map(([{ heading }]) => heading), ['Usages of Elsewhere']);
});

test('Each usage key on a text file of the Project view says that nothing was found', async t => {
  const { vscode, service, registered, taken, uriOf } = await project(t); vscode.FileType = { File: 1, Directory: 2 }; vscode.workspace.fs = { stat: async uri => ({ type: (await fs.stat(uri.fsPath)).isDirectory() ? 2 : 1 }), readDirectory: async () => [] };
  registerRowKeys(vscode, { java: { workbench: { getSnapshot: () => ({ projects: [] }) } }, usages: service }); const said = () => taken('desktop.findNothing').splice(0).map(([{ heading }]) => heading);
  for (const name of ['findUsages', 'showUsages', 'usageSettings']) await registered.get(ROW + name)(uriOf('notes.txt')); assert.deepEqual(said(), Array(3).fill('Usages of notes.txt'));
  assert.equal(taken('desktop.findUsagesWindow').length, 0); await registered.get(ROW + 'findUsages')(uriOf('src')); assert.equal(said().length, 3, 'a folder has its own row in the menu');
  // A class outside of the source folders is searched for as in its editor.
  await registered.get(ROW + 'findUsages')(uriOf('src/demo/Shape.java')); assert.equal(taken('desktop.findUsagesWindow').length, 1);
});

test('A recent search runs again where the name is now', async t => {
  let recent; const p = await project(t, { answer: request => { recent = request.choices.map(item => item.label); return recent.findIndex(label => label.includes('demo.Shape')); } });
  await p.service.showRecent(); assert.deepEqual(p.taken('desktop.chooseRecentUsages'), []);
  p.at('src/demo/Shape.java', 'Shape {'); await p.service.choose(); p.at('src/demo/Shape.java', 'radius;'); await p.service.choose();
  const document = p.documents.get(p.uriOf('src/demo/Shape.java').toString()); document.text = document.text.replace('\n\n', '\n\n// moved\n');
  await p.service.showRecent();
  assert.deepEqual(recent, ["Field 'radius of class demo.Circle' in Project Files", "Interface 'demo.Shape' in Project Files"]);
  assert.deepEqual([p.shown().title, p.shown().places.filter(item => item.startsWith('Plan'))], ['demo.Shape in Project Files', ['Plan.java:5 Method parameter declaration']]);
  document.text = document.text.replaceAll('Shape', 'Form'); recent = undefined;
  await assert.rejects(p.service.showRecent(), /demo\.Shape is not where it was/);
});

test('The gear of a result tab asks for the same boxes again, and a new tab stays apart', async t => {
  const answers = [{ action: 'ok', checks: ['usages'], scope: 'project', tab: true }, { action: 'ok', checks: ['usages', 'implementing'], scope: 'project', tab: false }, undefined], asked = [];
  const p = await project(t, { answer: request => { asked.push(request); return answers.shift(); } });
  p.at('src/demo/Shape.java', 'radius;'); await p.service.choose(); p.at('src/demo/Shape.java', 'Shape {'); await p.service.showSettings();
  const opened = p.taken('desktop.findUsagesWindow'); assert.deepEqual(opened.map(([usages, newTab]) => [usages.id, usages.caption, newTab]), [['1', 'Field', undefined], ['2', 'Interface', true]]);
  p.vscode.window.activeTextEditor = undefined;
  await p.registered.get('rocketbrain.java.findUsages.options')({ id: '2' });
  assert.deepEqual(asked[1].checks.filter(item => item.checked).map(item => item.id), ['usages']); assert.deepEqual([p.shown().id, p.shown().heading], ['2', 'Usages or implementing classes in Project Files']);
  const before = p.calls.length; await p.registered.get('rocketbrain.java.findUsages.options')({ id: '2' }); assert.equal(p.taken('desktop.findUsagesWindow').length, 3); assert.ok(p.calls.length > before, 'Cancel searches nothing');
  assert.equal(p.registered.get('rocketbrain.java.findUsages.close') instanceof Function, true); await p.registered.get('rocketbrain.java.findUsages.close')({ id: 'other' }); assert.equal(p.service.resultsView.hasSession(), true);
  await p.registered.get('rocketbrain.java.findUsages.close')({ id: '1' }); await p.registered.get('rocketbrain.java.findUsages.close')({ id: '2' }); assert.equal(p.service.resultsView.hasSession(), false);
});
