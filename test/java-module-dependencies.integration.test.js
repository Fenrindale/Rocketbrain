'use strict';

// Apply of Project Structure with the real Java engine (docs/desktop-05730-module-dependencies.md): what is in the module files is what
// completes, compiles and is found. Needs RB_IML_JDT_JAVA_HOME (a JDK with javac and jar) and RB_IML_JDT_SERVER.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { createModuleClasspaths } = require('../src/java/iml-classpath-vscode');
const { imlLibraryJars, referencedLibraries } = require('../src/java/iml-libraries');
const { describeNewModule, describeProjectFolder } = require('../src/java/iml-engine-files');
const { registerProjectStructure } = require('../src/java/project-structure-vscode');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { collectProjects } = require('../src/java/workbench-model');
const { StdioLsp, until } = require('./helpers/stdio-lsp');

const javaHome = process.env.RB_IML_JDT_JAVA_HOME, serverPath = process.env.RB_IML_JDT_SERVER, skip = !javaHome || !serverPath, timeout = 300000;
const uriOf = file => pathToFileURL(file).href, key = uri => decodeURIComponent(uri).toLowerCase(), pauseFor = ms => new Promise(done => setTimeout(done, ms));
const iml = (roots, order) => `<?xml version="1.0" encoding="UTF-8"?>\n<module type="JAVA_MODULE" version="4">\n  <component name="NewModuleRootManager" inherit-compiler-output="true">\n    <exclude-output />\n    <content url="file://$MODULE_DIR$">\n${roots.map(([folder, isTest]) => `      <sourceFolder url="file://$MODULE_DIR$/${folder}" isTestSource="${isTest}" />\n`).join('')}    </content>\n    <orderEntry type="inheritedJdk" />\n    <orderEntry type="sourceFolder" forTests="false" />\n${order.map(line => `    ${line}\n`).join('')}  </component>\n</module>`;

function workspace(t) {
  const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-module-engine-'))), root = path.join(scratch, 'shop'), at = (...parts) => path.join(root, ...parts);
  const engines = [];
  // The engines hold files in the folder: they end first.
  t.after(async () => { for (const close of engines) await close(); fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const put = (file, text) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text); };
  const run = (tool, args) => { const done = spawnSync(path.join(javaHome, 'bin', tool + (process.platform === 'win32' ? '.exe' : '')), args, { windowsHide: true, encoding: 'utf8', timeout: 60000 }); assert.equal(done.status, 0, done.stderr); };
  // A JAR file with the class greet.Hello, whose only method has the name that is asked for.
  const jar = (name, method = name) => {
    const made = path.join(scratch, 'made', `${name}-${method}`), source = path.join(made, 'src', 'greet', 'Hello.java');
    fs.mkdirSync(path.join(made, 'classes'), { recursive: true }); fs.mkdirSync(path.dirname(source), { recursive: true }); fs.mkdirSync(at('jars'), { recursive: true });
    fs.writeFileSync(source, `package greet;\n\npublic class Hello {\n    /** From ${name}. */\n    public static int ${method}() { return 1; }\n}\n`);
    run('javac', ['-d', path.join(made, 'classes'), source]); run('jar', ['cf', at('jars', `${name}.jar`), '-C', path.join(made, 'classes'), '.']); run('jar', ['cf', at('jars', `${name}-sources.jar`), '-C', path.join(made, 'src'), '.']);
  };
  return { engines, scratch, root, at, put, jar };
}

/** The engine with everything that Rocketbrain puts between it and the window: the settings, its events and the commands of Project Structure. */
async function start(t, w, open) {
  const launch = resolveLaunch({ javaHome, serverPath, storagePath: path.join(w.scratch, 'storage') }), lsp = new StdioLsp(launch), settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]);
  let heard = 0, ready = false, closed = false; const close = async () => { if (closed) return; closed = true; paths.dispose(); await lsp.close(); };
  const references = referencedLibraries(imlLibraryJars([w.root])); if (references) settings.java.project = { ...settings.java.project, referencedLibraries: references };
  const command = (name, args = []) => lsp.request('workspace/executeCommand', { command: name, arguments: args }, 60000);
  const paths = createModuleClasspaths({ engine: () => ready && !closed && { owner: lsp, data: launch.data, request: command, notify: async (method, params) => lsp.notify(method, params) }, roots: () => [w.root] });
  w.engines.push(close);
  const listen = () => { if (closed) return; for (; heard < lsp.notifications.length; heard++) { const { method, params } = lsp.notifications[heard]; if (method === 'language/status' && params.type === 'ServiceReady') ready = true; if (method === 'language/eventNotification' && params.eventType === 100) paths.changed(params.data); } setTimeout(listen, 20); };
  await lsp.request('initialize', { processId: process.pid, rootUri: uriOf(w.root), workspaceFolders: [{ uri: uriOf(w.root), name: 'shop' }], capabilities: { workspace: { workspaceFolders: true, configuration: true, didChangeWatchedFiles: { dynamicRegistration: true } }, textDocument: { publishDiagnostics: {}, completion: { completionItem: {} } } },
    initializationOptions: { bundles: [], workspaceFolders: [uriOf(w.root)], settings, triggerFiles: open.map(file => uriOf(w.at(file))), extendedClientCapabilities: { classFileContentsSupport: true } } }, 90000);
  lsp.notify('initialized', {}); listen();
  await until(async () => ready || null, 120000);
  await paths.sync();
  for (const file of open) lsp.notify('textDocument/didOpen', { textDocument: { uri: uriOf(w.at(file)), languageId: 'java', version: 1, text: fs.readFileSync(w.at(file), 'utf8') } });
  let snapshot; const refresh = async () => snapshot = await collectProjects({ request: (name, args) => command(name, args), folders: [uriOf(w.root)] });
  await refresh();
  const commands = new Map(), vscode = { workspace: { isTrusted: true }, window: { async showErrorMessage(message) { throw Error(message); } }, commands: { registerCommand(name, handler) { commands.set(name.split('.').pop(), handler); return { dispose() {} }; } } };
  registerProjectStructure(vscode, { getSnapshot: () => snapshot, refresh, workspaceRoots: () => [w.root], java: { requestWorkspaceCommand: command, moduleClasspaths: paths }, state: { get() {}, async update() {} } });
  const run = (name, ...args) => commands.get(name)(...args);
  /** Apply: `change` gets the module as the window has it and gives its new dependencies or content roots. */
  const apply = async (name, change, libraries) => {
    const model = await run('open'), module = model.projects.find(item => item.name === name), answer = await run('save', { structure: { modules: [{ uri: module.uri, revision: module.fileRevision, ...change(module, model) }], ...(libraries && { libraries: { revision: model.librariesRevision, removed: [], ...libraries } }) } });
    assert.equal(answer.status, 'applied', answer.message); return answer.model;
  };
  const problems = file => (lsp.notifications.filter(item => item.method === 'textDocument/publishDiagnostics' && key(item.params.uri) === key(uriOf(w.at(file)))).at(-1)?.params.diagnostics ?? []).filter(item => item.severity === 1).map(item => `${item.range.start.line} ${item.message}`);
  // The engine checks open files again a moment after the change of a classpath.
  const settled = async (file, wanted, why) => { let last; for (let i = 0; i < 100; i++) { last = problems(file); if (last.length === wanted.length && last.every((line, index) => wanted[index].test(line))) return; await pauseFor(100); } assert.fail(`${why}: ${JSON.stringify(last)}`); };
  const complete = async (file, line, character) => { const found = await lsp.request('textDocument/completion', { textDocument: { uri: uriOf(w.at(file)) }, position: { line, character }, context: { triggerKind: 1 } }, 30000); return (found?.items ?? found ?? []).map(item => String(item.label).split('(')[0].trim()); };
  const classes = async query => ((await lsp.request('workspace/symbol', { query }, 30000)) ?? []).filter(item => item.location?.uri?.startsWith('file:')).map(item => path.basename(item.location.uri));
  return { apply, classes, command, complete, close, lsp, paths, run, settled, model: () => run('open') };
}
const jarEntry = (w, name, more = {}) => ({ type: 'jars', roots: [{ kind: 'classes', path: w.at('jars', `${name}.jar`) }], scope: 'Compile', ...more });
const none = (line, name = 'greet') => new RegExp(`^${line} ${name}(?:\\.Hello)? cannot be resolved`, 'u'), without = (line, name) => new RegExp(`^${line} The method ${name}\\(\\) is undefined`, 'u');

test('a folder of sources: libraries complete and compile in their order and scope, an excluded folder is gone, also after a restart', { skip, timeout }, async t => {
  const w = workspace(t); w.jar('alpha'); w.jar('beta');
  w.put('shop.iml', iml([['src', false], ['test', true]], [])); w.put('.idea/misc.xml', '<project version="4" />');
  w.put('src/shop/Main.java', 'package shop;\n\npublic class Main {\n    int a = greet.Hello.alpha();\n    int b = greet.Hello.beta();\n}\n');
  w.put('src/shop/old/Gone.java', 'package shop.old;\n\npublic class Gone {}\n'); w.put('test/shop/MainTest.java', 'package shop;\n\npublic class MainTest {\n    int a = greet.Hello.alpha();\n}\n');
  const main = 'src/shop/Main.java', tests = 'test/shop/MainTest.java', open = [main, tests]; let e = await start(t, w, open);
  await e.settled(main, [none(3), none(4)], 'no library yet');
  // Go to Class finds a class until its folder is excluded.
  assert.deepEqual(await e.classes('Gone'), ['Gone.java']);
  await e.apply('shop', module => ({ entries: [...module.entries, jarEntry(w, 'beta'), jarEntry(w, 'alpha')], contents: [{ ...module.contents[0], excluded: [w.at('src/shop/old')] }] }));
  await e.settled(main, [without(3, 'alpha')], 'beta comes first'); await e.settled(tests, [without(3, 'alpha')], 'also in the tests');
  assert.deepEqual(await e.classes('Gone'), []); assert.ok((await e.complete(main, 4, 24)).includes('beta')); assert.ok(!(await e.complete(main, 4, 24)).includes('alpha'));
  await e.apply('shop', module => ({ entries: [...module.entries.slice(0, 2), module.entries[3], module.entries[2]] }));
  await e.settled(main, [without(4, 'beta')], 'alpha moved up'); assert.ok((await e.complete(main, 3, 24)).includes('alpha'));
  // Test, Runtime and Provided.
  await e.apply('shop', module => ({ entries: [...module.entries.slice(0, 2), { ...module.entries[2], scope: 'Test' }] }));
  await e.settled(main, [none(3), none(4)], 'Test is not for the sources'); await e.settled(tests, [], 'Test is for the tests');
  await e.apply('shop', module => ({ entries: [...module.entries.slice(0, 2), { ...module.entries[2], scope: 'Runtime' }] }));
  await e.settled(tests, [/not accessible/u, /not accessible/u], 'Runtime is not for the sources');
  const running = async () => (await e.command('java.project.getClasspaths', [uriOf(w.root), { scope: 'runtime' }])).classpaths, jars = files => files.filter(file => file.endsWith('.jar')).map(file => path.basename(file));
  assert.deepEqual(jars(e.paths.withoutProvided(await running(), '')), ['alpha.jar'], 'Runtime runs');
  await e.apply('shop', module => ({ entries: [...module.entries.slice(0, 2), { ...module.entries[2], scope: 'Provided' }] }));
  await e.settled(tests, [], 'Provided compiles'); assert.deepEqual([jars(await running()), jars(e.paths.withoutProvided(await running(), ''))], [['alpha.jar'], []], 'Provided does not run');
  await e.close();
  e = await start(t, w, open);
  assert.equal((await e.paths.sync()).changed.length, 0, 'the engine has kept it'); await e.settled(main, [without(4, 'beta')], 'after a restart'); assert.deepEqual(await e.classes('Gone'), []);
  // A class of the module comes before one of a library, wherever its sources stand in the list.
  w.put('src/greet/Hello.java', 'package greet;\n\npublic class Hello {\n    public static int alpha() { return 1; }\n    public static int beta() { return 2; }\n}\n'); e.lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uriOf(w.at('src/greet/Hello.java')), type: 1 }] });
  await e.settled(main, [], 'the sources come first'); const last = await e.apply('shop', module => ({ entries: [module.entries[0], { ...module.entries[2], scope: 'Compile' }, module.entries[1]] }));
  assert.deepEqual(last.projects[0].entries.map(entry => entry.type), ['sdk', 'jars', 'source']); await pauseFor(1000); await e.settled(main, [], 'also behind a library');
  fs.rmSync(w.at('src/greet/Hello.java')); e.lsp.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uriOf(w.at('src/greet/Hello.java')), type: 3 }] }); await e.settled(main, [without(4, 'beta')], 'the library is there');
  await e.apply('shop', module => ({ entries: module.entries.filter(entry => entry.type !== 'jars') })); await e.settled(main, [none(3), none(4)], 'the library is gone');
});

test('a project library: its sources open, and the engine cannot undo the order by itself', { skip, timeout }, async t => {
  const w = workspace(t), main = 'src/shop/Main.java'; w.jar('alpha'); w.jar('beta');
  w.put('shop.iml', iml([['src', false]], [])); w.put('.idea/misc.xml', '<project version="4" />'); w.put(main, 'package shop;\n\npublic class Main {\n    int a = greet.Hello.alpha();\n}\n');
  const e = await start(t, w, [main]), jar = name => ({ kind: 'classes', path: w.at('jars', `${name}.jar`) });
  await e.apply('shop', module => ({ entries: [...module.entries, { type: 'library', library: 'new|1' }, jarEntry(w, 'beta')] }), { changed: [{ key: 'new|1', name: 'greetings', roots: [jar('alpha'), { kind: 'sources', path: w.at('jars', 'alpha-sources.jar') }] }] });
  await e.settled(main, [], 'the library is used');
  const [found] = await e.lsp.request('textDocument/definition', { textDocument: { uri: uriOf(w.at(main)) }, position: { line: 3, character: 26 } }, 30000);
  assert.match(await e.lsp.request('java/classFileContents', { uri: found.uri ?? found.targetUri }, 30000), /From alpha\./u);
  // The engine makes the libraries of a folder of sources anew from a setting of its own; it is told again then.
  const heard = e.lsp.notifications.length, settings = serverSettings([{ name: 'JavaSE-25', path: javaHome, default: true }]); settings.java.project = { ...settings.java.project, referencedLibraries: { include: [w.at('jars', 'beta.jar')], exclude: [], sources: {} } };
  e.lsp.notify('workspace/didChangeConfiguration', { settings }); const events = () => e.lsp.notifications.slice(heard).filter(item => item.method === 'language/eventNotification' && item.params.eventType === 100).length;
  for (let i = 0; i < 80 && events() < 2; i++) await pauseFor(100);
  assert.ok(events() >= 2, 'the change of the engine and the answer to it'); await e.settled(main, [], 'alpha still comes first'); assert.equal((await e.paths.sync()).changed.length, 0);
  // A JAR file that is not there yet.
  await e.apply('shop', module => ({ entries: [...module.entries.slice(0, 2), jarEntry(w, 'gamma')] })); await e.settled(main, [none(3)], 'nothing to take');
  assert.equal(e.paths.isMissing(w.at('jars', 'gamma.jar')), true); w.jar('gamma', 'alpha'); assert.equal((await e.paths.sync()).changed.length, 1); await e.settled(main, [], 'the JAR file has come');
  // Marked as a test root, then a folder that comes later.
  await e.apply('shop', module => ({ contents: [{ ...module.contents[0], roots: [...module.contents[0].roots, { path: w.at('more'), kind: 'test' }] }] }));
  w.put('more/shop/Later.java', 'package shop;\n\npublic class Later {}\n'); assert.equal(e.paths.isMissing(w.at('more/shop/Later.java')), true); assert.equal((await e.paths.sync()).changed.length, 1); assert.deepEqual(await e.classes('Later'), ['Later.java']);
});

test('modules with a description of their own: a module dependency, what it exports, and Mark Directory As', { skip, timeout }, async t => {
  const w = workspace(t), main = 'src/shop/Main.java', unit = 'core/src/core/Unit.java'; w.jar('alpha');
  w.put('shop.iml', iml([['src', false]], [])); w.put('core/core.iml', iml([['src', false]], []));
  w.put('.idea/modules.xml', '<project version="4">\n  <component name="ProjectModuleManager">\n    <modules>\n      <module filepath="$PROJECT_DIR$/shop.iml" />\n      <module filepath="$PROJECT_DIR$/core/core.iml" />\n    </modules>\n  </component>\n</project>');
  w.put(main, 'package shop;\n\npublic class Main {\n    core.Unit unit;\n    int a = greet.Hello.alpha();\n}\n'); w.put(unit, 'package core;\n\npublic class Unit {\n    int a = greet.Hello.alpha();\n    shop.Main main;\n}\n');
  assert.equal(describeProjectFolder(w.root), true); assert.equal(describeNewModule({ folder: w.at('core'), name: 'core' }), true);
  let e = await start(t, w, [main, unit]);
  assert.deepEqual((await e.model()).projects.map(item => [item.name, item.tool, item.canDependOn]).sort(), [['core', 'eclipse', ['shop']], ['shop', 'eclipse', ['core']]]);
  await e.settled(main, [none(3, 'core'), none(4)], 'modules do not see each other');
  await e.apply('core', module => ({ entries: [...module.entries, { ...jarEntry(w, 'alpha'), exported: false }] })); await e.settled(unit, [none(4, 'shop')], 'the library of core');
  await e.apply('shop', module => ({ entries: [...module.entries, { type: 'module', name: 'core', scope: 'Compile' }] }));
  await e.settled(main, [none(4)], 'core is seen, its library is not'); await e.apply('core', module => ({ entries: module.entries.map(entry => entry.type === 'jars' ? { ...entry, exported: true } : entry) })); await e.settled(main, [], 'an exported library is seen');
  await e.settled(unit, [none(4, 'shop')], 'not the other way round');
  const mark = (as, ...parts) => e.run('markDirectory', as, { resourceUri: { scheme: 'file', fsPath: w.at(...parts) } });
  w.put('core/extra/core/Extra.java', 'package core;\n\npublic class Extra {}\n'); await mark('source', 'core', 'extra'); assert.deepEqual(await e.classes('Extra'), ['Extra.java']);
  await mark('excluded', 'core', 'extra'); assert.deepEqual((await e.classes('Extra')), []);
  await e.close(); e = await start(t, w, [main, unit]);
  await e.settled(main, [], 'after a restart'); assert.equal((await e.paths.sync()).changed.length, 0);
});

test('several modules in one folder of sources: the engine reads them as one, each with its own file', { skip, timeout }, async t => {
  const w = workspace(t), main = 'app/src/shop/Main.java', unit = 'core/src/core/Unit.java'; w.jar('alpha'); w.jar('beta');
  w.put('app/app.iml', iml([['src', false]], [])); w.put('core/core.iml', iml([['src', false]], []));
  w.put('.idea/modules.xml', '<project version="4">\n  <component name="ProjectModuleManager">\n    <modules>\n      <module filepath="$PROJECT_DIR$/app/app.iml" />\n      <module filepath="$PROJECT_DIR$/core/core.iml" />\n    </modules>\n  </component>\n</project>');
  w.put(main, 'package shop;\n\npublic class Main {\n    int a = greet.Hello.alpha();\n}\n'); w.put(unit, 'package core;\n\npublic class Unit {}\n');
  const e = await start(t, w, [main, unit]), model = await e.model();
  assert.deepEqual(model.projects.map(item => [item.name, Boolean(item.merged), Boolean(item.part)]), [['shop', true, false], ['app', false, true], ['core', false, true]]);
  await e.apply('app', module => ({ entries: [...module.entries, jarEntry(w, 'alpha')] })); await e.settled(main, [], 'the library of app');
  await e.apply('core', module => ({ contents: [{ ...module.contents[0], excluded: [w.at('core/src/core')] }] })); assert.deepEqual(await e.classes('Unit'), []); assert.deepEqual(await e.classes('Main'), ['Main.java']);
});
