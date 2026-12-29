'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ELEMENTS, listRows, moduleName, registerNewElements } = require('../src/project-new-elements');

const uri = fsPath => ({ scheme: 'file', fsPath, path: fsPath.replaceAll('\\', '/'), toString: () => pathToFileURL(fsPath).href });
const exists = file => fs.stat(file).then(() => true, () => false);
const unix = text => text.replaceAll('\r\n', '\n');

// The popups answer from `steps`: a list popup takes a row's label, a name popup a [name, kind] pair or a list of them.
async function host(t, { mode = 'java', settings = {}, last = 'project' } = {}) {
  const parent = await fs.realpath(os.tmpdir()), root = await fs.mkdtemp(path.join(parent, 'rb-new-elements-'));
  t.after(async () => { assert.equal(path.dirname(await fs.realpath(root)), parent); await fs.rm(root, { recursive: true, force: true }); });
  const source = path.join(root, 'src', 'main', 'java'), demo = path.join(source, 'demo');
  await fs.mkdir(demo, { recursive: true });
  await fs.writeFile(path.join(root, 'pom.xml'), '<project/>');
  await fs.writeFile(path.join(demo, 'App.java'), 'package demo;\n\npublic class App {\n}\n');
  const steps = [], lists = [], names = [], replies = [], refusals = [], errors = [], opened = [], contexts = new Map(), commands = new Map(), snippets = [], forms = [], formats = [];
  let refreshed = 0;
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
  class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
  const vscode = {
    Position, Range, Selection: Range, WorkspaceEdit: class { set(file, edits) { Object.assign(this, { file, edits }); } }, SnippetString: class { constructor(value) { this.value = value; } },
    Uri: { file: uri, joinPath: (owner, ...parts) => uri(path.join(owner.fsPath, ...parts)) },
    workspace: {
      async applyEdit(change) { formats.push([path.basename(change.file.fsPath), change.edits]); return true; },
      workspaceFolders: [{ uri: uri(root), name: 'sample-app' }], isTrusted: true,
      getConfiguration: section => ({ get: (key, fallback) => settings[section ? `${section}.${key}` : key] ?? fallback,
        inspect: key => ({ globalValue: settings[`${section}.${key}`], workspaceValue: settings[`project:${section}.${key}`] }) }),
      async openTextDocument(value) {
        const text = await fs.readFile(value.fsPath, 'utf8');
        return { uri: value, save: async () => true, getText: () => text, positionAt: offset => {
          const lines = text.slice(0, offset).split('\n');
          return new Position(lines.length - 1, lines.at(-1).length);
        } };
      },
      async findFiles() { return [uri(path.join(root, 'messages_ko.properties')), uri(path.join(root, 'notes_old.xml'))]; }
    },
    window: {
      activeTextEditor: { document: { uri: uri(path.join(demo, 'App.java')) } },
      async showTextDocument(document) {
        const editor = { document, async insertSnippet(snippet) { snippets.push(snippet.value); return true; }, revealRange() {} };
        opened.push(editor); return editor;
      },
      async showErrorMessage(message) { errors.push(message); }
    },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, ...args) {
        if (id === 'setContext') { contexts.set(args[0], args[1]); return undefined; }
        if (id === 'rocketbrain.desktop.lastPlace') return last;
        if (id === 'rocketbrain.desktop.newSourceInPath') { refusals.push(['source in path', await commands.get('rocketbrain.db.files.placeFolder')()]); return undefined; }
        if (id === 'vscode.executeFormatDocumentProvider') return settings.formatter ? [{ newText: ' ' }] : undefined;
        if (id === 'rocketbrain.desktop.refusalDialog') { refusals.push(args); return undefined; }
        if (id === 'rocketbrain.desktop.promptForm') { forms.push(args[0]); return steps.shift(); }
        if (id === 'rocketbrain.desktop.newEditorConfigDialog' || id === 'rocketbrain.desktop.newResourceBundleDialog') { names.push(args[0]); return steps.shift(); }
        if (id === 'rocketbrain.desktop.newListPopup') { lists.push(args[0]); const label = steps.shift(); return args[0].rows.find(row => row.label === label)?.id; }
        if (id === 'rocketbrain.desktop.newNamePopup') {
          names.push(args[0]);
          const tries = steps.shift() ?? [];
          for (const [name, kind = 0, typing = false] of Array.isArray(tries[0]) ? tries : [tries]) {
            const reply = await commands.get('rocketbrain.project.newElement.answer')({ token: args[0].token, name, kind, typing });
            replies.push(reply);
            if (reply.done) return true;
          }
          return false;
        }
        return commands.get(id)?.(...args);
      }
    }
  };
  const row = (file, name = 'rocketbrain.project.directory') => ({ resourceUri: uri(file), contextValue: name });
  const projectView = { selection: [row(demo)], activeItem: undefined };
  const modules = [];
  const api = registerNewElements({}, vscode, { project: { availableSourceRoots: async () => [uri(source)], refresh() { refreshed++; } }, projectView,
    getMode: () => mode, filesSelection: () => row(root), newModule: directory => { modules.push(directory); return 'module'; },
    copyrightHeader: async ({ name }) => settings.header ? `/* ${name} */\n` : '', now: () => new Date(2026, 11, 14, 9, 5) });
  t.after(() => api.dispose());
  const read = file => fs.readFile(path.join(root, file), 'utf8').then(unix);
  return { root, source, demo, vscode, steps, lists, names, replies, refusals, errors, opened, contexts, commands, snippets, forms, formats, modules, projectView, row, api, read,
    refreshed: () => refreshed,
    create: (id, item) => commands.get('rocketbrain.project.newElement')(id, item), list: item => commands.get('rocketbrain.project.newItem')(item) };
}

test('the Java destination tree creates a subpackage in the selected source folder only', async t => {
  const h = await host(t), run = h.commands.get('rocketbrain.project.javaDestination');
  const read = () => run({ action: 'packages', root: h.source });
  const create = (name, parent = 'demo', root = h.source) => run({ action: 'create', root, parent, name });
  assert.deepEqual((await read()).names, ['', 'demo']);
  assert.deepEqual(await create('tools.api'), { done: true });
  assert.ok(await exists(path.join(h.demo, 'tools', 'api')));
  assert.deepEqual((await read()).names, ['', 'demo', 'demo.tools', 'demo.tools.api']);
  assert.ok((await create('tools.api')).error);
  for (const bad of ['a..b', 'x/y', 'con', 'class', '.tmp', '', '..', 'x\\a']) assert.ok((await create(bad)).error);
  assert.ok((await create('other', '..')).error);
  assert.ok((await create('other', '', h.root)).error);
  assert.ok((await create('other', 'gone')).error);
  assert.ok(!await exists(path.join(h.source, 'gone')));
  const alias = path.join(h.source, 'alias');
  await fs.symlink(h.demo, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.ok((await create('escaped', 'alias')).error);
  assert.ok(!await exists(path.join(h.demo, 'escaped')));
  assert.ok(!(await read()).names.includes('alias'));
  await fs.unlink(alias);
  h.vscode.workspace.isTrusted = false;
  assert.ok((await create('forbidden')).error);
  assert.ok((await read()).error);
  assert.ok(!await exists(path.join(h.demo, 'forbidden')));
  assert.equal(h.refreshed(), 1);
});

test('class destinations include only Java files in project source roots with usable qualified names', async t => {
  const h = await host(t), run = h.commands.get('rocketbrain.project.javaDestination');
  h.vscode.workspace.findFiles = async () => ['demo/App.java', 'a/b/Sample.java', 'App.java', 'module-info.java', 'demo/package-info.java',
    'demo/App.java', '../Other.java', 'a-b/Error.java', 'demo/Other.kt'].map(file => uri(path.resolve(h.source, file)));
  assert.deepEqual((await run({ action: 'classes' })).names, ['demo.App', 'a.b.Sample', 'App']);
  const other = await host(t, { mode: 'database' });
  assert.ok((await other.commands.get('rocketbrain.project.javaDestination')({ action: 'classes' })).error);
});

test('the New list holds the rows IntelliJ IDEA and DataGrip show for each place', () => {
  const labels = (mode, place) => listRows(mode, place).map(row => row.label);
  const everywhere = ['JavaScript File', 'TypeScript File', 'HTML File', 'Stylesheet', 'Dockerfile', 'Docker Compose File', 'HTTP Request', 'OpenAPI Specification',
    'EditorConfig File', 'Resource Bundle', 'Markdown File'];
  assert.deepEqual(labels('java', { sourceRoot: 'x' }), ['Java Class', 'Kotlin Class/File', 'File', 'New Scratch File', 'Package', 'package-info.java', 'module-info.java', ...everywhere]);
  assert.deepEqual(labels('java', {}), ['File', 'New Scratch File', 'Directory', 'Kotlin Script', ...everywhere]);
  assert.equal(labels('java', { projectRoot: true })[0], 'Module…');
  const database = listRows('database', {});
  assert.deepEqual(database.map(row => row.label), ['SQL File', 'File', 'New Scratch File', 'Directory', 'Markdown File', 'Data Source in Path']);
  assert.deepEqual(database.filter(row => row.separator).map(row => row.label), ['SQL File', 'File', 'Data Source in Path']);
  assert.equal(database.at(-1).disabled, undefined);
  assert.equal(database.find(row => row.id === 'scratch').shortcut, 'Ctrl+Alt+Shift+Insert');
  for (const row of [...listRows('java', { sourceRoot: 'x' }), ...database]) assert.ok(ELEMENTS[row.id] && /^[a-z-]+(\/(blue|green|amber|violet))?$/.test(row.icon), row.id);
});

test('New Java Class makes the class in its package with the caret before the brace', async t => {
  const h = await host(t);
  h.steps.push('Java Class', ['Made']);
  await h.list();
  assert.equal(h.lists[0].search, 'Search file type', 'the list of the Project tree has a search field');
  const popup = h.names[0];
  assert.equal(popup.title, 'New Java Class');
  assert.deepEqual(popup.kinds.map(kind => kind.label), ['Class', 'Interface', 'Record', 'Enum', 'Annotation', 'Exception']);
  assert.equal(await h.read('src/main/java/demo/Made.java'), 'package demo;\n\npublic class Made {\n}\n');
  const { selection } = h.opened.at(-1);
  assert.deepEqual([selection.start.line, selection.start.character], [2, 'public class Made '.length]);
  assert.ok(h.refreshed() > 0);
  // A name may hold a package and the ending; the kind chooses the template.
  h.steps.push(['api.Port.java', 1]);
  await h.create('java-class');
  assert.equal(await h.read('src/main/java/demo/api/Port.java'), 'package demo.api;\n\npublic interface Port {\n}\n');
  assert.deepEqual(h.errors, []);
});

test('a built-in template is laid out when the project has another code style than the usual one', async t => {
  const h = await host(t, { settings: { formatter: true, 'rocketbrain.java.codeStyle': { CLASS_BRACE_STYLE: 2 } } });
  h.steps.push('Java Class', ['Made'], 'File', ['notes.txt']); await h.list(); await h.list(); assert.deepEqual(h.formats.map(([name]) => name), ['Made.java']);
  const usual = await host(t, { settings: { formatter: true, 'rocketbrain.java.codeStyle': { CLASS_BRACE_STYLE: 1 } } }); usual.steps.push('Java Class', ['Made']); await usual.list(); assert.deepEqual(usual.formats, []);
});

test('Local History is told what New has made, and the row of a new directory leaves the keyboard alone', async t => {
  const h = await host(t), told = [], shown = [];
  h.commands.set('rocketbrain.localHistory.created', files => { told.push(files.map(({ fsPath }) => path.relative(h.root, fsPath).replaceAll('\\', '/'))); throw Error('There is no history.'); });
  h.commands.set('rocketbrain.project.revealUri', (file, options) => { shown.push([path.basename(file.fsPath), options?.focus]); });
  h.steps.push('File', ['only.txt'], 'Package', ['demo.deep']); await h.list(h.row(h.demo)); await h.list(h.row(h.demo));
  assert.deepEqual([told, shown, h.errors], [[['src/main/java/demo/only.txt']], [['deep', false]], []]);
});

test('a class that is there closes the popup with Cannot Create Class; a name Java cannot use keeps it open', async t => {
  const h = await host(t);
  h.steps.push([['class'], ['1x'], ['App']]);
  await h.create('java-class');
  assert.equal(h.replies.length, 3);
  assert.ok(h.replies[0].error && h.replies[1].error);
  assert.equal(h.replies[2].done, true);
  assert.equal(h.refusals.length, 1);
  assert.equal(h.refusals[0][0], 'Cannot Create Class');
  assert.match(h.refusals[0][1], /App\.java/);
  assert.match(await h.read('src/main/java/demo/App.java'), /class App/);
});

test('New File refuses a taken name in the popup and a bad one in a dialog, and makes directories on the way', async t => {
  const h = await host(t);
  h.steps.push([['App.java'], ['a?b.txt'], ['sub/inner.txt']]);
  await h.create('file');
  assert.deepEqual(h.replies, [{ error: "'App.java' is already there" }, {}, { done: true }]);
  assert.deepEqual(h.refusals.map(row => row[0]), ['Cannot Create File']);
  assert.equal(await h.read('src/main/java/demo/sub/inner.txt'), '');
});

test('New Package starts from the selected package and warns while typing', async t => {
  const h = await host(t);
  h.steps.push([['demo', 0, true], ['demo.1a', 0, true], ['demo.', 0, true], ['demo'], ['demo.web.api']]);
  await h.create('package');
  assert.equal(h.names[0].value, 'demo.');
  assert.equal(h.names[0].live, true);
  assert.equal(h.names[0].kinds, undefined);
  assert.match(h.replies[0].note, /already there/);
  assert.ok(h.replies[1].note);
  assert.deepEqual(h.replies[2], {});
  assert.match(h.replies[3].error, /already there/);
  assert.equal(await exists(path.join(h.demo, 'web', 'api')), true);
  // A class made next goes to the new package.
  h.steps.push(['Api']);
  await h.create('java-class', h.row(path.join(h.demo, 'web', 'api')));
  assert.match(await h.read('src/main/java/demo/web/api/Api.java'), /^package demo\.web\.api;/);
});

test('New Directory offers the missing source directories of a Maven module', async t => {
  const h = await host(t);
  h.steps.push(['notes/old']);
  await h.create('directory', h.row(h.root));
  const popup = h.names[0];
  assert.match(popup.heading, /Maven/);
  assert.deepEqual(popup.kinds.map(kind => kind.value), ['resources', 'java', 'resources'].map((name, index) => path.join('src', index ? 'test' : 'main', name)));
  assert.equal(await exists(path.join(h.root, 'notes', 'old')), true);
  h.steps.push([['src']]);
  await h.create('directory', h.row(h.root));
  assert.match(h.replies.at(-1).error, /already there/);
});

test('package-info, module-info and Dockerfile are made at once', async t => {
  const h = await host(t);
  await h.create('package-info'); await h.create('module-info'); await h.create('dockerfile', h.row(h.root));
  assert.deepEqual(h.names, []);
  assert.equal(await h.read('src/main/java/demo/package-info.java'), 'package demo;\n');
  assert.match(await h.read('src/main/java/module-info.java'), /^module rb\.new\.elements\.\w+ \{/);
  assert.equal(await exists(path.join(h.root, 'Dockerfile')), true);
  await h.create('dockerfile', h.row(h.root));
  assert.deepEqual(h.refusals.map(row => row[0]), ['Cannot Create File']);
  assert.equal(moduleName('menu-observe 2'), 'menu.observe._2');
});

test('the other file rows make their kinds: Kotlin, HTML, compose, OpenAPI as JSON, README', async t => {
  const h = await host(t), at = h.row(h.root);
  h.steps.push(['Tool', 3]); await h.create('kotlin-class');
  assert.match(await h.read('src/main/java/demo/Tool.kt'), /^package demo\n\ndata class Tool\(/);
  h.steps.push(['build', 0]); await h.create('kotlin-script', at);
  assert.equal(await exists(path.join(h.root, 'build.main.kts')), true);
  h.steps.push(['index']); await h.create('html', at);
  assert.equal(h.names.at(-1).title, 'New HTML File');
  assert.equal(h.names.at(-1).kinds, undefined, 'one kind is no list');
  assert.equal(await exists(path.join(h.root, 'index.html')), true);
  h.steps.push(['docker-compose.yaml']); await h.create('docker-compose', at);
  assert.equal(h.names.at(-1).value, 'docker-compose.yaml');
  assert.equal(await exists(path.join(h.root, 'docker-compose.yaml')), true);
  h.steps.push(['api', 1]); await h.create('openapi', at);
  assert.equal(JSON.parse(await h.read('api.json')).openapi, '3.0.3');
  h.steps.push(['README.md', 1]); await h.create('markdown', at);
  assert.match(await h.read('README.md'), /^# sample-app|^# rb-new-elements/);
  assert.deepEqual(h.errors, []);
});

test('File > New and Ctrl+Alt+Insert use the editor directory once the editor had the focus', async t => {
  const h = await host(t, { last: 'editor' });
  h.projectView.selection = [h.row(h.root)];
  h.steps.push('File', ['beside.txt']);
  await h.list();
  assert.equal(h.lists[0].search, undefined);
  assert.equal(h.lists[0].title, 'New');
  assert.equal(await exists(path.join(h.demo, 'beside.txt')), true);
  await h.api.announce();
  assert.equal(h.contexts.get('rocketbrain.newPlace.editor'), 'source');
  assert.equal(h.contexts.get('rocketbrain.newPlace.tree'), 'directory');
});

test('EditorConfig File and Resource Bundle write what their dialogs return', async t => {
  const h = await host(t, { settings: { 'editor.tabSize': 2, 'files.eol': '\n' } }), at = h.row(h.root);
  h.steps.push({ root: true, standard: true });
  await h.create('editorconfig', at);
  const text = await h.read('.editorconfig');
  assert.match(text, /^root = true\n\n\[\*\]\n/);
  assert.match(text, /indent_size = 2\n/); assert.match(text, /end_of_line = lf\n/);
  h.steps.push({ name: 'labels', xml: false, locales: ['', 'ko'] });
  await h.create('resource-bundle', at);
  assert.deepEqual(h.names.at(-1).locales, ['ko'], 'the dialog gets the locales of the project');
  assert.equal(await exists(path.join(h.root, 'labels.properties')) && await exists(path.join(h.root, 'labels_ko.properties')), true);
  h.steps.push({ name: 'labels', xml: false, locales: [''] });
  await h.create('resource-bundle', at);
  assert.equal(h.refusals.at(-1)[0], 'Cannot Create File');
});

test('a file template of the user appears in New, asks for its variables and follows the scheme', async t => {
  const own = { name: 'Ticket', extension: 'txt', text: 'Ticket ${NUMBER} in ${NAME}\n', group: 'files' };
  const h = await host(t, { settings: { 'rocketbrain.fileTemplates': [own] } });
  h.steps.push('Ticket', ['first'], { value0: '42' });
  await h.list(h.row(h.root));
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.forms[0].fields.map(field => field.label), ['NUMBER']);
  assert.equal(await h.read('first.txt'), 'Ticket 42 in first\n');
  const project = await host(t, { settings: { 'rocketbrain.fileTemplates': [own], 'rocketbrain.fileTemplateScheme': 'Project' } });
  await project.list(project.row(project.root));
  assert.equal(project.lists[0].rows.some(row => row.label === 'Ticket'), false);
});

test('a template can name its file, and its child templates make their files with it', async t => {
  const templates = [
    { name: 'Feature', extension: 'java', fileName: '${NAME}Model', text: 'class ${NAME}Model { // ${TEAM}\n}\n' },
    { name: 'Feature.child.0', extension: 'java', parent: 'Feature.java', fileName: '../web/${NAME}Controller', text: 'package ${PACKAGE_NAME};\nclass ${NAME}Controller { // ${TEAM}\n}\n' },
    { name: 'Feature.child.1', extension: 'txt', parent: 'Feature.java', fileName: 'notes/${NAME}', reformat: false, text: '${FILE_NAME} of ${DIR_PATH}\n' },
    { name: 'License', extension: '', fileName: 'LICENSE', text: 'Ours\n', reformat: false },
    { name: 'Outside', extension: 'txt', fileName: '../../../../../../${NAME}', text: '' }];
  const h = await host(t, { settings: { 'rocketbrain.fileTemplates': templates, formatter: true } }), demo = path.dirname(path.join(h.root, 'src/main/java/demo/App.java'));
  h.steps.push('Feature', ['Order'], { value0: 'Shop' });
  await h.list(h.row(demo));
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.lists[0].rows.slice(-3).map(row => row.label), ['Feature', 'License', 'Outside']);
  assert.deepEqual(h.forms.map(form => form.fields.map(field => field.label)), [['TEAM']]);
  assert.equal(await h.read('src/main/java/demo/OrderModel.java'), 'class OrderModel { // Shop\n}\n');
  assert.equal(await h.read('src/main/java/web/OrderController.java'), 'package web;\nclass OrderController { // Shop\n}\n');
  assert.equal(await h.read('src/main/java/demo/notes/Order.txt'), 'Order.txt of src/main/java/demo/notes\n');
  // The template's own file opens; the files with Reformat according to style are formatted.
  assert.deepEqual(h.opened.map(editor => path.basename(editor.document.uri.fsPath)), ['OrderModel.java']);
  assert.deepEqual(h.formats.map(([file]) => file), ['OrderController.java', 'OrderModel.java']);

  // One of the files is there already: nothing is made.
  await fs.rm(path.join(h.root, 'src/main/java/demo/OrderModel.java'));
  h.steps.push('Feature', ['Order'], { value0: 'Shop' });
  await h.list(h.row(demo));
  assert.equal(h.refusals.length, 1);
  assert.equal(await exists(path.join(h.root, 'src/main/java/demo/OrderModel.java')), false);

  // A fixed file name needs no popup.
  const asked = h.names.length;
  h.steps.push('License');
  await h.list(h.row(h.root));
  assert.equal(h.names.length, asked);
  assert.equal(await h.read('LICENSE'), 'Ours\n');

  // A path may not leave the project.
  h.steps.push('Outside', ['x']);
  await h.list(h.row(h.root));
  assert.equal(h.refusals.length, 2);
});

test('the Settings page gets the built-in templates, marked with the ones DataGrip has', async t => {
  const h = await host(t), rows = await h.vscode.commands.executeCommand('rocketbrain.project.builtinTemplates');
  const names = (group, database) => rows.filter(row => row.group === group && (!database || row.database)).map(row => row.name);
  assert.equal(names('files').includes('Class'), true);
  assert.deepEqual(names('includes'), ['File Header']);
  assert.equal(names('files', true).includes('Class'), false);
  assert.deepEqual(names('code', true), []);
});

test('DataGrip: SQL File adds its ending and the list comes from the Files tree', async t => {
  const h = await host(t, { mode: 'database', last: 'files' });
  h.steps.push('SQL File', ['report']);
  await h.list();
  assert.equal(h.lists[0].search, undefined);
  assert.equal(h.names[0].title, 'New File');
  assert.equal(await exists(path.join(h.root, 'report.sql')), true);
  // Data Source in Path opens New Data Source of the workbench for the folder of the Files row (docs/desktop-04100-files-source-in-path.md).
  h.steps.push('Data Source in Path');
  await h.list();
  assert.deepEqual(h.refusals, [['source in path', h.root.replace(/^[a-z]:/u, drive => drive.toUpperCase())]]);
});

test('SQL File: a name with an ending of its own stays, folders in the name are made, and a file that is there stays as it is', async t => {
  const h = await host(t, { mode: 'database', last: 'files' }), there = name => exists(path.join(h.root, ...name.split('/')));
  const make = async (...names) => { h.steps.push('SQL File', names.map(name => [name])); await h.list(); return h.replies.splice(0); };
  assert.deepEqual(await make('x.pks'), [{ done: true }]);
  assert.deepEqual([await there('x.pks'), await there('x.pks.sql'), path.basename(h.opened.at(-1).document.uri.fsPath)], [true, false, 'x.pks'], 'nothing is added to x.pks');
  for (const [name, file] of [['y.txt', 'y.txt'], ['  월별 재고 ', '월별 재고.sql'], ['재고.pkb', '재고.pkb'], ['1. orders', '1. orders.sql'], ['shop/orders/order_tools.pks', 'shop/orders/order_tools.pks'],
    ['shop.v2\\week', 'shop.v2/week.sql']]) {
    assert.deepEqual(await make(name), [{ done: true }]); assert.equal(await there(file), true, name);
  }
  // A name that is taken keeps the popup open with the message; the next name is taken.
  await fs.writeFile(path.join(h.root, 'x.pks'), 'create table a (b int);');
  assert.deepEqual(await make('x.pks', 'x'), [{ error: "'x.pks' is already there" }, { done: true }]);
  assert.equal(await h.read('x.pks'), 'create table a (b int);');
  // A file cannot be a folder, and a name the disk cannot take makes nothing.
  assert.ok((await make('y.txt/inside'))[0].error);
  assert.deepEqual(await make('a:b.pks'), [{}]);
  assert.deepEqual(h.refusals, [['Cannot Create File', "'a:b.pks' cannot be a file name."]]);
  assert.deepEqual(h.errors, []);
});

test('SQL File after Database Explorer goes beside the open file, else into the chosen folder of Files', async t => {
  const h = await host(t, { mode: 'database', last: 'databases' });
  h.steps.push(['beside.pks']);
  await h.create('sql');
  assert.equal(await exists(path.join(h.demo, 'beside.pks')), true);
  h.vscode.window.activeTextEditor = undefined;
  h.steps.push(['free.pks']);
  await h.create('sql');
  assert.equal(await exists(path.join(h.root, 'free.pks')), true);
});

test('New makes nothing in an untrusted workspace, for a stale popup or outside the project', async t => {
  const h = await host(t);
  h.vscode.workspace.isTrusted = false;
  await h.create('file'); await h.list();
  assert.equal(h.errors.length, 2);
  h.vscode.workspace.isTrusted = true;
  assert.ok((await h.commands.get('rocketbrain.project.newElement.answer')({ token: 99, name: 'late.txt', kind: 0 })).error);
  h.projectView.selection = [h.row(os.tmpdir())];
  h.steps.push([['../../../../../escaped.txt']]);
  await h.create('file');
  assert.equal(await exists(path.join(h.root, 'escaped.txt')), false);
  assert.equal(h.names.length, 1, 'a row outside the project falls back to the editor directory');
  h.steps.push('Module…');
  await h.list(h.row(h.root));
  assert.deepEqual(h.modules, [h.root]);
});

test('a default copyright profile heads a new Java file', async t => {
  const h = await host(t, { settings: { header: true } });
  h.steps.push(['Owned']);
  await h.create('java-class');
  const text = await h.read('src/main/java/demo/Owned.java');
  assert.equal(text, '/* Owned */\npackage demo;\n\npublic class Owned {\n}\n');
  assert.equal(h.opened.at(-1).selection.start.line, 3);
});
