'use strict';

// The settings of the page Java Compiler on their way: from the page into .idea/compiler.xml, from there to the engine, and what a build makes of them (src/java/compiler-settings-vscode.js). The engine
// is a stand-in that keeps options; test/java-compiler-options-jdt.integration.test.js has the real one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { SETTINGS, createBuildWarnings, createCompilerOptions, moduleNameOf } = require('../src/java/compiler-settings-vscode');

const C = 'org.eclipse.jdt.core.compiler.', TARGET = `${C}codegen.targetPlatform`, NAMES = `${C}codegen.methodParameters`, VARS = `${C}debug.localVariable`;
const xml = inside => `<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n${inside}</project>\n`;

/** A window on a project with modules { name: { tool, compliance, needs } }, whose engine has the options of each. */
function project(t, modules, { file, isTrusted = true } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-compiler-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); const own = path.join(root, '.idea', 'compiler.xml');
  const save = text => { fs.mkdirSync(path.dirname(own), { recursive: true }); fs.writeFileSync(own, text); }; if (file) save(file);
  const engine = {}, asked = [], log = [], told = [], commands = new Map(), values = new Map();
  const projects = Object.entries(modules).map(([name, { tool = 'java', compliance = '25', needs = [], jdk, pom }]) => {
    const folder = path.join(root, name); fs.mkdirSync(folder); if (tool === 'java') fs.writeFileSync(path.join(folder, `${name}.iml`), '<module/>'); if (pom) fs.writeFileSync(path.join(folder, 'pom.xml'), pom);
    const uri = pathToFileURL(folder).href; engine[uri] = { [`${C}compliance`]: compliance, [TARGET]: compliance, [NAMES]: 'do not generate', [VARS]: 'generate', [`${C}release`]: 'enabled' }; return { id: name, name, root: folder, uri, tool, compliance, jdk, libraries: needs.map(id => ({ projectDependency: { id } })) };
  });
  const vscode = { workspace: { isTrusted, workspaceFolders: [{ uri: { scheme: 'file', authority: '', fsPath: root } }], textDocuments: [] }, Uri: { parse: uri => ({ fsPath: fileURLToPath(uri) }) }, commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; } } };
  const options = createCompilerOptions(vscode, { projects: () => projects, roots: () => [root], memory: { get: key => values.get(key), async update(key, value) { if (value === undefined) values.delete(key); else values.set(key, value); } }, output: { appendLine: line => log.push(line) }, jdkOf: one => one.jdk, tell: text => told.push(text),
    async request(command, [uri, given]) { asked.push(command.split('.').at(-1)); if (command.endsWith('getSettings')) return Object.fromEntries(given.map(name => [name, engine[uri][name]])); Object.assign(engine[uri], given); return { status: true }; } });
  const of = name => engine[projects.find(one => one.name === name).uri], uriOf = name => projects.find(one => one.name === name).uri;
  return { root, own, save, projects, engine: of, uriOf, asked, log, told, values, vscode, options, page: request => commands.get(SETTINGS)(request), text: () => fs.readFileSync(own, 'utf8'), names: found => found.map(one => one.name) };
}

test('the page reads the file and writes what was changed, and the engine has it at once', async t => {
  const made = project(t, { web: {}, core: {}, shop: { tool: 'gradle' } }), first = await made.page({ action: 'read' });
  assert.deepEqual(first.modules, ['core', 'web'], 'Gradle compiles its modules itself'); assert.equal(first.state.level, ''); assert.equal(fs.existsSync(made.own), false);
  assert.deepEqual(await made.page({ action: 'apply', ...first }), first); assert.equal(fs.existsSync(made.own), false, 'nothing was changed');
  first.state.levels.push({ name: 'core', level: '21' }); first.state.javac.parameters = '-parameters'; const second = await made.page({ action: 'apply', ...first }); await made.options.give();
  assert.equal(made.text(), xml('  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel>\n      <module name="core" target="21" />\n    </bytecodeTargetLevel>\n  </component>\n  <component name="JavacSettings">\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-parameters" />\n  </component>\n'));
  assert.deepEqual([made.engine('web')[TARGET], made.engine('core')[TARGET], made.engine('core')[NAMES], made.engine('shop')[NAMES]], ['25', '21', 'generate', 'do not generate']); assert.deepEqual(second.state.levels, first.state.levels); assert.deepEqual(fs.readdirSync(path.dirname(made.own)), ['compiler.xml']);
  // Somebody else changed the file meanwhile, or has it open with changes.
  made.save(xml('')); await assert.rejects(made.page({ action: 'apply', ...second }), /has changed/u); assert.equal(made.text(), xml('')); const third = await made.page({ action: 'read' }); third.state.release = false;
  made.vscode.workspace.textDocuments.push({ isDirty: true, uri: { scheme: 'file', fsPath: made.own } }); await assert.rejects(made.page({ action: 'apply', ...third }), /has changed/u); made.vscode.workspace.textDocuments.pop();
  await assert.rejects(made.page({ action: 'apply', ...third, state: { ...third.state, level: 'x' } }), /not valid/u); assert.equal(made.text(), xml(''));
  // What was taken back is as the engine had it.
  await made.page({ action: 'apply', ...await made.page({ action: 'read' }) }); await made.options.give(); assert.deepEqual([made.engine('core')[TARGET], made.engine('core')[NAMES]], ['25', 'do not generate']); assert.deepEqual([...made.values.keys()], []);
});

test('a file that is damaged or behind a link is not written over, and without trust there is no page', async t => {
  const made = project(t, { web: {} }, { file: '<project version="4">' }); await assert.rejects(made.page({ action: 'read' }), /not well-formed/u); await made.options.give(); await made.options.give(); assert.equal(made.log.length, 1); assert.equal(made.text(), '<project version="4">');
  const closed = project(t, { web: {} }, { isTrusted: false }); await assert.rejects(closed.page({ action: 'read' }), /trusted local project/u);
  const linked = project(t, { web: {} }), place = path.join(linked.root, 'elsewhere'); fs.mkdirSync(place); fs.symlinkSync(place, path.join(linked.root, '.idea'), 'junction'); await assert.rejects(linked.page({ action: 'read' }), /is a link/u);
});

test('modules whose options have changed are compiled anew once', async t => {
  const made = project(t, { web: { needs: ['core'], compliance: '17' }, core: { compliance: '17' } }), { options } = made; assert.deepEqual(options.changed(), []); await options.ready(); assert.deepEqual(made.asked, [], 'the engine is asked nothing while everything is as usual');
  made.save(xml('  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel target="17">\n      <module name="core" target="21" />\n    </bytecodeTargetLevel>\n  </component>\n')); await options.ready([made.uriOf('web')]);
  // Version 17 is that of the language already.
  assert.equal(made.engine('core')[TARGET], '21'); assert.deepEqual(made.names(options.changed([made.uriOf('web')])), ['core']); assert.deepEqual(made.names(options.changed()), ['core']); assert.deepEqual(made.names(options.changed([made.uriOf('core')])), ['core']);
  options.built('CANCELLED', undefined); assert.deepEqual(made.names(options.changed()), ['core']); options.built(2, undefined); assert.deepEqual(options.changed(), []);
  // An import that sets the option back gets it again. The classes are still those of before.
  made.engine('core')[TARGET] = '17'; await options.give(); assert.equal(made.engine('core')[TARGET], '21'); assert.deepEqual(options.changed(), []);
  fs.rmSync(made.own); await options.give(); assert.equal(made.engine('core')[TARGET], '17'); assert.deepEqual(made.names(options.changed()), ['core']); options.built('SUCCEED', [made.uriOf('core')]); assert.deepEqual(options.changed(), []); assert.deepEqual([...made.values.keys()], []);
});

test('the build file of a Maven module decides its version, until another one is chosen on the page', async t => {
  const pom = '<project><!-- <artifactId>no</artifactId> --><parent><artifactId>shop</artifactId></parent><artifactId>shop-web</artifactId><dependencies><dependency><artifactId>x</artifactId></dependency></dependencies></project>';
  const made = project(t, { web: { tool: 'maven', compliance: '21', pom } }, { file: xml('  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel target="11">\n      <module name="shop-web" target="17" />\n    </bytecodeTargetLevel>\n  </component>\n  <component name="JavacSettings">\n    <option name="DEBUGGING_INFO" value="false" />\n  </component>\n') });
  assert.equal(moduleNameOf(made.projects[0]), 'shop-web'); await made.options.ready(); assert.equal(made.engine('web')[TARGET], '21'); assert.equal(made.engine('web')[VARS], 'do not generate', 'what counts for the whole project counts here too');
  const read = await made.page({ action: 'read' }); assert.deepEqual(read.modules, ['shop-web']); read.state.levels[0].level = '23'; await made.page({ action: 'apply', ...read }); await made.options.give(); assert.equal(made.engine('web')[TARGET], '23');
  fs.writeFileSync(path.join(made.projects[0].root, 'pom.xml'), pom.replace('<!--', '<!-- newer')); await made.options.give(); assert.equal(made.engine('web')[TARGET], '21');
});

test('a build that cannot go so ends with the reason, and parameters without an effect are named', async t => {
  const made = project(t, { web: { compliance: '25', jdk: 25 }, core: { compliance: '17', jdk: 21 } }), say = async (inside, uris) => { made.save(xml(inside)); await made.options.ready(uris); }, level = (target, name) => `  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel${name ? '' : ` target="${target}"`}>\n${name ? `      <module name="${name}" target="${target}" />\n` : ''}    </bytecodeTargetLevel>\n  </component>\n`, words = text => `  <component name="JavacSettings">\n    <option name="ADDITIONAL_OPTIONS_STRING" value="${text}" />\n  </component>\n`;
  await assert.rejects(say(level('22')), error => { assert.deepEqual(error.message.split('\n'), ['web cannot be compiled for Java 22, because its language level is 25.', 'core cannot be compiled for Java 22, because its JDK is Java 21.']); return true; });
  await assert.rejects(say(words('-Xfoo')), /^Error: Unknown compiler parameter for web: -Xfoo\nUnknown compiler parameter for core: -Xfoo$/u); await say(level('22', 'web'), [made.uriOf('core')]);
  assert.deepEqual(made.told, []); await say(words('-proc:none -parameters -encoding UTF-8')); assert.deepEqual(made.told, ['The Java engine has no use for these compiler parameters: -proc:none -encoding UTF-8']); assert.equal(made.engine('web')[NAMES], 'generate');
  made.engine('core')[NAMES] = undefined; const { options } = made; options.dispose(); await assert.rejects(async () => made.page({ action: 'read' }), TypeError);
});

test('each file is judged by the module that it stands in', async t => {
  const made = project(t, { web: {}, core: {} }, { file: xml('  <component name="JavacSettings">\n    <option name="DEPRECATION" value="false" />\n    <option name="ADDITIONAL_OPTIONS_OVERRIDE">\n      <module name="core" options="-Xlint:rawtypes -Werror" />\n    </option>\n  </component>\n') }), judge = made.options.judge(), at = (name, file = 'A.java') => path.join(made.root, name, 'src', file);
  assert.deepEqual([572, 103, 1401].map(number => judge.tells(number, at('core'))), [true, false, true]); assert.deepEqual([572, 103, 1401].map(number => judge.tells(number, at('web'))), [false, false, true]); assert.deepEqual([judge.isStrict(at('core')), judge.isStrict(at('web'))], [true, false]);
  assert.deepEqual([572, 103, 1401].map(number => judge.tells(number, path.join(made.root, '..', 'A.java'))), [false, true, true], 'as usual where no module is');
});

test('the editor does not get the warnings that only a build tells', () => {
  const own = createBuildWarnings({ DiagnosticSeverity: { Error: 0, Warning: 1 } }), given = [], say = (name, ...list) => own.handleDiagnostics({ toString: () => name }, list, (uri, shown) => given.push([String(uri), ...shown.map(item => item.message)]));
  const old = { message: 'old', severity: 1, code: { value: String(0x4000000 | 103) } }, unused = { message: 'unused', severity: 1, code: '268435844' }, wrong = { message: 'wrong', severity: 0, code: String(0x4000000 | 103) };
  say('a', old, unused, wrong); say('b', unused); assert.deepEqual(given, [['a', 'unused', 'wrong'], ['b', 'unused']]); assert.deepEqual(own.all().map(([uri, list]) => [String(uri), ...list.map(item => item.message)]), [['a', 'old']]);
  say('a'); assert.deepEqual(own.all(), []); say('b', old); own.clear(); assert.deepEqual(own.all(), []);
});
