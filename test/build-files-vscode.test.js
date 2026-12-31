'use strict';

// Build files in the editor (docs/desktop-05770-build-files.md): the providers of completion, the problems and Generate of
// src/java/build-files-vscode.js over real files and repositories, with a stand-in for the editor.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { GENERATE_IN_POM, registerBuildFiles } = require('../src/java/build-files-vscode');
const { registerJavaEditing } = require('../src/java/editing-vscode');
const { chosen, classes, jar, marked, place } = require('./helpers/artifact-repository');
const { buildEditor } = require('./helpers/build-files-editor');

const CHOOSE = 'rocketbrain.desktop.refactoring.choose', WINDOW = 'rocketbrain.desktop.refactoring.window';
const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); }), until = async (test, ms = 5000) => { for (const end = Date.now() + ms; !test(); await wait(10)) if (Date.now() > end) throw Error('It did not come.'); };
const parent = '<project>\n  <groupId>org.shop</groupId>\n  <artifactId>root</artifactId>\n  <version>2.0</version>\n  <packaging>pom</packaging>\n  <modules>\n    <module>app</module>\n  </modules>\n  <dependencyManagement>\n    <dependencies>\n      <dependency>\n        <groupId>junit</groupId>\n        <artifactId>junit</artifactId>\n        <version>4.13.2</version>\n      </dependency>\n    </dependencies>\n  </dependencyManagement>\n</project>\n';
const app = '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <parent>\n    <groupId>org.shop</groupId>\n    <artifactId>root</artifactId>\n    <version>2.0</version>\n  </parent>\n  <artifactId>app</artifactId>\n  <dependencies>\n    <!-- none yet -->\n  </dependencies>\n</project>\n';

function shop(t, { files = {}, ...options } = {}) {
  const f = place(t); f.write('p/pom.xml', parent); f.write('p/app/pom.xml', app); for (const [name, text] of Object.entries(files)) f.write(`p/${name}`, text);
  f.maven('home/.m2/repository', 'com.google.guava:guava:33.0-jre', classes('com.google.common.collect.Lists')); f.maven('home/.m2/repository', 'com.google.guava:guava:31.1-jre'); f.maven('home/.m2/repository', 'junit:junit:4.13.2'); f.maven('home/.m2/repository', 'org.x:run-maven-plugin:1.0', jar({ 'a.txt': 'a', 'META-INF/maven/plugin.xml': '<plugin><mojos><mojo><goal>start</goal><phase>package</phase></mojo></mojos></plugin>' }));
  f.gradle('home/.gradle/caches/modules-2/files-2.1', 'io.example:cached:1.0');
  const editor = buildEditor(f.at('p'), options), feature = registerBuildFiles(editor.vscode, { home: f.at('home'), quiet: 5, ...options.feature }); t.after(() => feature.dispose());
  /** The list at | in a file, as the editor would ask for it. */
  async function complete(file, source) {
    const { text, offset } = marked(source); f.write(`p/${file}`, text); editor.documents.length = 0; const document = editor.open(f.at('p', file));
    const { provider } = editor.completions[/pom\.xml$/u.test(file) ? 0 : 1], list = await provider.provideCompletionItems(document, document.positionAt(offset), {}), nameOf = item => item.label.label ?? item.label; if (!list) return undefined;
    return { ...list, document, labels: list.items.map(nameOf), item: name => list.items.find(item => nameOf(item) === name), take: name => {
      const item = list.items.find(one => nameOf(one) === name), at = position => document.offsetAt(position); assert.ok(item, `${name} in ${list.items.map(nameOf).join(', ')}`); assert.equal(item.range.start.line, item.range.end.line);
      return chosen(text, { start: at(item.range.start), end: at(item.range.end), insert: item.insertText.value ?? item.insertText, isSnippet: typeof item.insertText !== 'string', extra: item.additionalTextEdits?.map(edit => ({ start: at(edit.range.start), end: at(edit.range.end), text: edit.newText })) }); } };
  }
  return { f, ...editor, feature, complete };
}

test('completion in a pom.xml has the repository, the modules and the managed versions behind it', async t => {
  const { complete, completions } = shop(t); assert.deepEqual(completions.map(item => item.selector.pattern), ['**/pom.xml', '**/{build.gradle,build.gradle.kts}']); assert.ok(completions[0].triggers.includes('<') && completions[1].triggers.includes("'"));
  const at = words => app.replace('    <!-- none yet -->', `    <dependency>\n      ${words}\n    </dependency>`);
  const list = await complete('app/pom.xml', at('<artifactId>|</artifactId>')); assert.equal(list.isIncomplete, false); assert.equal(list.take('guava'), at('<groupId>com.google.guava</groupId>\n      <artifactId>guava</artifactId>\n      <version>33.0-jre</version>')); assert.equal(list.take('junit'), at('<groupId>junit</groupId>\n      <artifactId>junit</artifactId>'));
  assert.equal(list.item('guava').label.description, 'com.google.guava'); assert.ok(!list.labels.includes('cached') && !list.labels.includes('run-maven-plugin'));
  const tags = await complete('app/pom.xml', at('<|')); assert.equal(tags.take('scope'), at('<scope></scope>')); assert.equal(tags.item('scope').command.command, 'editor.action.triggerSuggest');
  const crlf = await complete('app/pom.xml', at('<artifactId>|</artifactId>').replaceAll('\n', '\r\n')); assert.equal(crlf.take('junit'), at('<groupId>junit</groupId>\n      <artifactId>junit</artifactId>').replaceAll('\n', '\r\n'));
  const goal = app.replace('  <dependencies>', '  <build><plugins><plugin><groupId>org.x</groupId><artifactId>run-maven-plugin</artifactId><executions><execution><goals><goal>|</goal></goals></execution></executions></plugin></plugins></build>\n  <dependencies>'), goals = await complete('app/pom.xml', goal); assert.deepEqual([goals.labels, goals.items[0].detail], [['start'], 'phase package']);
  assert.ok((await complete('pom.xml', parent.replace('<module>app</module>', '<module>app</module><module>|</module>'))).labels.length === 0);
});

test('completion in a build script has both caches and the projects of the settings', async t => {
  const { complete } = shop(t, { files: { 'settings.gradle': "rootProject.name = 'g'\ninclude ':core', ':web'\n" } }), text = 'dependencies {\n    implementation("|")\n}';
  const list = await complete('core/build.gradle.kts', text); assert.ok(list.labels.includes('io.example:cached') && list.labels.includes('junit:junit')); assert.equal(list.take('io.example:cached'), text.replace('|', 'io.example:cached:1.0'));
  assert.deepEqual((await complete('core/build.gradle.kts', 'dependencies {\n    implementation(project("|"))\n}')).labels, [':web']);
  assert.equal((await complete('web/build.gradle', 'dependencies {\n    impl|\n}')).take('implementation'), "dependencies {\n    implementation ''\n}");
});

test('in a project that is not trusted nothing outside of it is read and nothing is written', async t => {
  const { complete, commands, told, show, open, f } = shop(t, { isTrusted: false }), read = fs.promises.readdir, opened = []; t.mock.method(fs.promises, 'readdir', (...args) => { opened.push(args[0]); return read(...args); });
  const list = await complete('app/pom.xml', app.replace('<!-- none yet -->', '<dependency><artifactId>|</artifactId></dependency>')); assert.deepEqual(list.labels.sort(), ['junit', 'root']); assert.ok((await complete('app/pom.xml', app.replace('<!-- none yet -->', '<|'))).labels.includes('dependency')); assert.deepEqual((await complete('build.gradle', "dependencies { implementation '|' }")).labels, []);
  assert.ok(!opened.some(folder => String(folder).startsWith(f.at('home')))); const document = open(f.at('p/app/pom.xml'), 'xml'), before = document.getText(); show(document); assert.equal(await commands.get(GENERATE_IN_POM)(), false); assert.match(told[0][1], /Trust this project/u); assert.equal(document.getText(), before);
});

test('the Java features of the desktop bring it along, and Generate of the menus passes on to it', async t => {
  const f = place(t); f.write('p/pom.xml', parent); f.write('p/app/pom.xml', app); f.write('p/app/src/main/java/A.java', 'class A { Crate crate; }'); const answers = { [CHOOSE]: request => request.rows.findIndex(row => row.label === 'Dependency Template') }, editor = buildEditor(f.at('p'), { answers }), { vscode } = editor, told = [], listeners = [];
  const nothing = () => ({ dispose() {}, refresh() {}, cancelAll() {}, hide() {}, show() {} }), filled = (target, usual) => new Proxy(target, { get: (own, name) => name in own ? own[name] : usual });
  const setting = vscode.workspace.getConfiguration; Object.assign(vscode, { StatusBarAlignment: { Left: 1, Right: 2 }, window: filled(Object.assign(vscode.window, { createOutputChannel: () => ({ appendLine: line => told.push(line), show() {}, dispose() {} }) }), nothing), workspace: filled(vscode.workspace, nothing), languages: filled(vscode.languages, nothing) }); vscode.workspace.getConfiguration = section => section === 'rocketbrain.java' ? { get: (key, usual) => key === 'maven.localRepository' ? f.at('m2') : key === 'gradleUserHome' ? f.at('g') : usual } : setting(section);
  const real = ['build-files-vscode', 'missing-class-vscode', 'iml-classpath-vscode', 'processor-start', 'processor-failure', 'rename-guard', 'open-file-problems', 'project-analysis-core', 'definition-feedback'], workbench = { getSnapshot: () => ({ projects: [] }), onDidChange: run => { listeners.push(run); return nothing(); }, async stop() {}, dispose() {} };
  const imports = new Map([['node:path', path], ['node:fs', fs], ['node:os', require('node:os')], ['node:worker_threads', { Worker: class {} }], ...real.map(name => [`./${name}`, require(`../src/java/${name}`)]), ['../project-model-changes', require('../src/project-model-changes')], ['../project-files-vscode', require('../src/project-files-vscode')], ['../workspace-mode', { isRocketbrainDesktop: () => true }], ['./workbench', { registerJavaWorkbench: () => workbench }], ['./debug', { registerJavaDebugger: () => ({ ...nothing(), async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false }) }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: f.at('global'), workspacePath: f.at('workspace') }) }], ['./desktop-runtime', { desktopJavaHome: () => undefined, discoverDesktopJdk: () => undefined, inspectDesktopRuntime: () => ({ problems: [] }) }], ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }], ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }], ['./bundled-engine', { bundledEngine: () => undefined }],
    ['./project-sdk-banner', { registerProjectSdkBanner: () => ({ ...nothing(), publishBanner() {} }) }], ['./startup', { javaEngineAllowed: () => false, registerJavaAutostart: () => ({ ...nothing(), check() {} }), registerJavaDefinitionStartup: nothing, createProjectModelRefresh: nothing, definitionUnavailableReason: () => undefined, javaDocumentSelector: [] }], ['./eclipse-isolated-model', { inspectEclipseMetadata: () => ({}), jdtMetadataKey: () => undefined, validJdtGeneratedMetadata: () => false }]]);
  const other = new Proxy({}, { get: (_, name) => String(name).startsWith('register') ? nothing : undefined }), loaded = { exports: {} }, file = path.join(__dirname, '../src/java/index.js'); vm.runInThisContext(`(function(require,module,exports){${fs.readFileSync(file, 'utf8')}\n})`, { filename: file })(name => imports.get(name) ?? other, loaded, loaded.exports);
  const java = loaded.exports.registerJavaFeatures({ workspaceState: {} }, vscode); t.after(() => java.dispose()); assert.deepEqual(told.filter(line => /Build file/u.test(line)), []); assert.deepEqual([editor.completions.length, editor.actions.length], [2, 1]);
  f.maven('m2', 'org.far:far:7'); const document = editor.open(f.at('p/app/pom.xml'), 'xml'), before = document.getText(), at = before.indexOf('    <!-- none'); editor.show(document, at);
  // The command of the Code menu and of the menu of the editor.
  const tools = registerJavaEditing({ workspaceState: { get() {} }, globalState: { get() {} }, globalStorageUri: { fsPath: f.at('storage') } }, vscode, { java }); t.after(() => tools.dispose()); await editor.commands.get('rocketbrain.java.generateMembers')(); assert.match(document.getText(), /<!-- none yet -->\n {4}<dependency>\n {6}<groupId><\/groupId>/u); document.undo();
  document.change([{ start: at, end: at, text: '<dependency><artifactId></artifactId></dependency>' }]); const list = () => editor.completions[0].provider.provideCompletionItems(document, document.positionAt(at + '<dependency><artifactId>'.length), {}), names = async () => (await list())?.items.map(item => item.label.label ?? item.label) ?? []; assert.ok((await names()).includes('far'));
  // After an import artifacts can have come: they are read again behind the next question.
  f.maven('m2', 'org.new:newer:1'); assert.ok(!(await names()).includes('newer')); workbench.getSnapshot = () => ({ projects: [], buildReadings: 1 }); for (const run of listeners) run(); await names(); for (const end = Date.now() + 5000; !(await names()).includes('newer'); await wait(20)) assert.ok(Date.now() < end, 'the new artifact did not come');
  java.setWorkspaceMode('datagrip'); assert.equal(await list(), undefined); java.setWorkspaceMode('intellij'); assert.ok((await names()).length);
});

test('the mode for databases has none of it', async t => { const { complete } = shop(t, { feature: { isActive: () => false } }); assert.equal(await complete('app/pom.xml', app.replace('<!-- none yet -->', '<|')), undefined); });

test('problems follow the text of the file and of its parent, and say nothing twice', async t => {
  const diagnostics = [], { open, problems, f, fire } = shop(t, { diagnostics }), document = open(f.at('p/app/pom.xml'), 'xml'), key = document.uri.toString(), now = () => (problems.get(key) ?? []).map(item => [item.code, item.source, document.getText(item.range)]);
  await until(() => problems.has(key)); assert.deepEqual(now(), []);
  const text = document.getText(), at = text.indexOf('    <!-- none yet -->'), put = words => document.change([{ start: 0, end: document.getText().length, text: text.slice(0, at) + words + text.slice(at) }]);
  put('    <dependency><groupId>junit</groupId><artifactId>junit</artifactId></dependency>\n    <dependency><groupId>a</groupId><artifactId>b</artifactId></dependency>\n'); await until(() => now().length); assert.deepEqual(now(), [['no-version', 'Maven', 'b']]); assert.equal(problems.get(key)[0].severity, 0);
  // Once the engine says it, one of the two is enough.
  diagnostics.push({ source: 'Java', message: "Project build error: 'dependencies.dependency.version' for a:b:jar is missing." }); fire('diagnostics', { uris: [document.uri] }); await until(() => !now().length); diagnostics.length = 0; fire('diagnostics', { uris: [document.uri] }); await until(() => now().length === 1);
  // The parent manages junit no more, while it is only written.
  const root = open(f.at('p/pom.xml'), 'xml'), own = root.getText(), from = own.indexOf('<artifactId>junit'); root.change([{ start: from, end: from + '<artifactId>junit'.length, text: '<artifactId>other' }]); await until(() => now().length === 2); assert.deepEqual(now().map(item => item[2]), ['junit', 'b']);
  await until(() => problems.get(root.uri.toString())); fs.rmSync(f.at('p/app/pom.xml')); fire('create', { files: [document.uri] }); await until(() => problems.get(root.uri.toString()).length === 1); assert.equal(problems.get(root.uri.toString())[0].code, 'no-module');
  document.isClosed = true; fire('close', document); assert.equal(problems.has(key), false);
});

test('Generate writes an element at the caret as one step of undo', async t => {
  let row = 0, asked; const answers = { [CHOOSE]: request => { asked = request; return request.title === 'Generate' ? request.rows.findIndex(item => item.label === row) : 0; } }, { open, show, commands, calls, told, f } = shop(t, { answers, files: { 'other/pom.xml': '<project>\n  <modelVersion>4.0.0</modelVersion>\n  <artifactId>x</artifactId>\n</project>\n' } });
  const document = open(f.at('p/app/pom.xml'), 'xml'), before = document.getText(), editor = show(document, before.indexOf('    <!-- none')), run = async name => { row = name; return commands.get(GENERATE_IN_POM)(); }, caret = () => { const at = document.offsetAt(editor.selection.active); return document.getText().slice(at - 9, at) + '|' + document.getText().slice(at, at + 10); };
  assert.equal(await run('Dependency Template'), true); assert.deepEqual(asked.rows.map(item => [item.label, item.off === true]), [['Dependency', false], ['Managed Dependency', false], ['Dependency Template', false], ['Plugin Template', false], ['Repository Template', false], ['Parent', true]]);
  assert.equal(document.getText(), before.replace('    <!-- none yet -->\n', '    <!-- none yet -->\n    <dependency>\n      <groupId></groupId>\n      <artifactId></artifactId>\n      <version></version>\n    </dependency>\n')); assert.equal(caret(), '<groupId>|</groupId>'); assert.equal(calls.at(-1)[0], 'editor.action.triggerSuggest'); assert.equal(document.steps, 1); document.undo(); assert.equal(document.getText(), before);
  assert.equal(await run('Plugin Template'), true); assert.match(document.getText(), /<build>\n {4}<plugins>\n {6}<plugin>\n {8}<groupId><\/groupId>/u); document.undo(); assert.equal(document.getText(), before);
  // Nothing chosen, and an unfinished file.
  assert.equal(await run('nothing'), false); assert.equal(document.getText(), before); document.change([{ start: before.length - 11, end: before.length, text: '' }]); assert.equal(await run('Plugin Template'), false); assert.match(told.at(-1)[1], /not closed yet/u);
  const other = open(f.at('p/other/pom.xml'), 'xml'), text = other.getText(); show(other, 0); assert.equal(await run('Parent'), true); assert.equal(other.getText(), text.replace('</modelVersion>\n', '</modelVersion>\n  <parent>\n    <groupId>org.shop</groupId>\n    <artifactId>root</artifactId>\n    <version>2.0</version>\n  </parent>\n')); assert.equal(other.steps, 1);
});

test('Dependency and Managed Dependency of Generate write what the window answers', async t => {
  let row, seen; const later = { commands: undefined }, answers = { [CHOOSE]: request => request.rows.findIndex(item => item.label === row), [WINDOW]: async request => {
    const ask = values => later.commands.get(request.check)(request.token, values), first = request.items.find(item => item.id === 'text'); seen = { request, all: await ask({ kind: 'artifact', text: first.value }) }; let state;
    if (row === 'Managed Dependency') { state = await ask({ text: 'jun' }); return { action: 'refactor', values: { found: state.options.found[0].id } }; }
    do { state = await ask({ kind: 'class', text: 'Lists' }); if (state.again) await wait(state.again / 10); } while (state.again); seen.found = state; return { action: 'refactor', values: { kind: 'class', text: 'Lists', found: state.options.found[0].id } }; } };
  const { open, show, commands, told, f } = shop(t, { answers }); later.commands = commands; const document = open(f.at('p/app/pom.xml'), 'xml'), before = document.getText(), own = words => before.replace('    <!-- none yet -->\n', `    <!-- none yet -->\n    <dependency>\n${words}    </dependency>\n`); show(document, 0);
  row = 'Dependency'; assert.equal(await commands.get(GENERATE_IN_POM)(), true); assert.equal(document.getText(), own('      <groupId>com.google.guava</groupId>\n      <artifactId>guava</artifactId>\n      <version>33.0-jre</version>\n')); assert.equal(seen.request.title, 'Maven Artifact Search'); assert.deepEqual(seen.all.options.found.map(item => item.label), ['com.google.guava:guava:33.0-jre', 'com.google.guava:guava:31.1-jre', 'junit:junit:4.13.2', 'org.x:run-maven-plugin:1.0']); assert.deepEqual(seen.found.options.found.map(item => item.label), ['Lists  (com.google.common.collect)  com.google.guava:guava:33.0-jre']); document.undo(); assert.equal(document.getText(), before);
  row = 'Managed Dependency'; assert.equal(await commands.get(GENERATE_IN_POM)(), true); assert.equal(document.getText(), own('      <groupId>junit</groupId>\n      <artifactId>junit</artifactId>\n')); assert.equal(document.steps, 1);
  // What is there already is not written again, and nothing is left to manage.
  row = 'Dependency'; document.undo(); document.change([{ start: before.indexOf('    <!--'), end: before.indexOf('    <!--'), text: '    <dependency><groupId>com.google.guava</groupId><artifactId>guava</artifactId></dependency>\n' }]); assert.equal(await commands.get(GENERATE_IN_POM)(), false); assert.match(told.at(-1)[1], /already/u);
});
