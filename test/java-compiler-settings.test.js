'use strict';

// .idea/compiler.xml as the page Java Compiler reads and writes it, and what the settings mean for the compiler (src/java/compiler-settings.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { LEVELS, TARGET, checkedCompiler, checksFor, levelOf, meaningFor, parametersOf, problemOf, readCompiler, wordsOf, writeCompiler } = require('../src/java/compiler-settings');

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n', C = 'org.eclipse.jdt.core.compiler.';
/** The settings of a text with one change. */
const changed = (text, change) => { const state = structuredClone(readCompiler(text)); change(state); return writeCompiler(text, state); };

test('without a file everything is as the original starts with, and nothing is written for that', () => {
  const state = readCompiler(undefined), common = { debug: true, deprecation: true, noWarnings: false, parameters: '', overrides: [] };
  assert.deepEqual(state, { compiler: 'Javac', release: true, level: '', levels: [], javac: { ownJdk: true, ...common }, eclipse: { proceed: true, ...common } });
  assert.deepEqual(readCompiler(`${HEAD}</project>`), state); assert.equal(writeCompiler(undefined, state), `${HEAD}</project>\n`); assert.deepEqual(LEVELS.slice(0, 2), ['27', '26']); assert.deepEqual(LEVELS.slice(-6), ['6', '5', '1.4', '1.3', '1.2', '1.1']);
  assert.deepEqual(['1.8', '8', '17', '1.4', '1.9', '', undefined, 'x'].map(levelOf), ['8', '8', '17', '1.4', '', '', '', '']);
});

test('a change is written in the form of the original, and without the defaults', () => {
  let text = changed(undefined, state => { state.level = '27'; state.levels.push({ name: 'core', level: '22' }); state.release = false; state.javac.ownJdk = false; state.javac.debug = false; });
  assert.equal(text, `${HEAD}  <component name="CompilerConfiguration">\n    <option name="USE_RELEASE_OPTION" value="false" />\n    <bytecodeTargetLevel target="27">\n      <module name="core" target="22" />\n    </bytecodeTargetLevel>\n  </component>\n  <component name="JavacSettings">\n    <option name="PREFER_TARGET_JDK_COMPILER" value="false" />\n    <option name="DEBUGGING_INFO" value="false" />\n  </component>\n</project>\n`);
  text = changed(text, state => { Object.assign(state.javac, { noWarnings: true, deprecation: false, parameters: '-parameters -Xlint:"a b"', overrides: [{ name: 'web', parameters: '-g:none -Werror' }] }); });
  assert.ok(text.endsWith('    <option name="DEBUGGING_INFO" value="false" />\n    <option name="GENERATE_NO_WARNINGS" value="true" />\n    <option name="DEPRECATION" value="false" />\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-parameters -Xlint:&quot;a b&quot;" />\n    <option name="ADDITIONAL_OPTIONS_OVERRIDE">\n      <module name="web" options="-g:none -Werror" />\n    </option>\n  </component>\n</project>\n'));
  assert.equal(readCompiler(text).javac.parameters, '-parameters -Xlint:"a b"'); assert.deepEqual(readCompiler(text).javac.overrides, [{ name: 'web', parameters: '-g:none -Werror' }]);
  // Back to what it was at first: the lines go, and the components with them.
  assert.equal(changed(text, state => Object.assign(state, structuredClone(readCompiler()))), `${HEAD}</project>\n`);
});

test('the other compiler has settings of its own between those of the project and of javac', () => {
  const javac = changed(undefined, state => { state.javac.deprecation = false; state.level = '1.1'; }), text = changed(javac, state => { state.compiler = 'Eclipse'; state.eclipse.proceed = false; state.eclipse.debug = false; });
  assert.equal(text, `${HEAD}  <component name="CompilerConfiguration">\n    <option name="DEFAULT_COMPILER" value="Eclipse" />\n    <bytecodeTargetLevel target="1.1" />\n  </component>\n  <component name="EclipseCompilerSettings">\n    <option name="PROCEED_ON_ERROR" value="false" />\n    <option name="DEBUGGING_INFO" value="false" />\n  </component>\n  <component name="JavacSettings">\n    <option name="DEPRECATION" value="false" />\n  </component>\n</project>\n`);
  assert.equal(changed(text, state => { state.level = ''; state.levels = [{ name: 'a&b', level: '' }]; }).match(/ *<bytecodeTargetLevel[^]*<\/bytecodeTargetLevel>\n/u)[0], '    <bytecodeTargetLevel>\n      <module name="a&amp;b" target="" />\n    </bytecodeTargetLevel>\n');
});

test('what the page does not know stays as it is, to the letter', () => {
  const text = '<?xml version="1.0" encoding="UTF-8"?>\r\n<!-- ours -->\r\n<project version="4">\r\n  <component name="AntConfiguration" />\r\n  <component name="CompilerConfiguration">\r\n    <option name="BUILD_PROCESS_HEAP_SIZE" value="900" />\r\n    <excludeFromCompile>\r\n      <file url="file://$PROJECT_DIR$/a.java" />\r\n    </excludeFromCompile>\r\n    <annotationProcessing>\r\n      <profile default="true" name="Default" enabled="true" />\r\n    </annotationProcessing>\r\n    <bytecodeTargetLevel target="1.8" />\r\n  </component>\r\n  <component name="KotlinCommonCompilerArguments"><option name="apiVersion" value="2.0" /></component>\r\n</project>';
  assert.equal(writeCompiler(text, readCompiler(text)), text); assert.equal(readCompiler(text).level, '8');
  const now = changed(text, state => { state.level = '21'; state.release = false; state.javac.parameters = '-parameters'; });
  assert.equal(now, text.replace('target="1.8"', 'target="21"').replace('    <excludeFromCompile>', '    <option name="USE_RELEASE_OPTION" value="false" />\r\n    <excludeFromCompile>').replace('  <component name="Kotlin', '  <component name="JavacSettings">\r\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-parameters" />\r\n  </component>\r\n  <component name="Kotlin'));
  assert.equal(changed(now, state => { state.level = '8'; state.release = true; state.javac.parameters = ''; }), text.replace('target="1.8"', 'target="8"'));
  // Elements without anything in them.
  assert.equal(changed('<project version="4" />\n', state => { state.release = false; }), '<project version="4">\n  <component name="CompilerConfiguration">\n    <option name="USE_RELEASE_OPTION" value="false" />\n  </component>\n</project>\n');
  assert.equal(changed('<project version="4">\n  <component name="JavacSettings" />\n</project>\n', state => { state.javac.debug = false; }), '<project version="4">\n  <component name="JavacSettings">\n    <option name="DEBUGGING_INFO" value="false" />\n  </component>\n</project>\n');
  for (const bad of ['<project version="4">', '<!DOCTYPE a><project/>', '<module/>', 'x']) assert.throws(() => readCompiler(bad), /compiler\.xml/u);
});

test('only settings that the file can hold are taken from a window', () => {
  const good = readCompiler(`${HEAD}  <component name="CompilerConfiguration">\n    <bytecodeTargetLevel target="17">\n      <module name="web" target="21" />\n    </bytecodeTargetLevel>\n  </component>\n</project>`); assert.deepEqual(checkedCompiler({ ...good, more: 1 }), good);
  for (const change of [state => { state.level = '99'; }, state => { state.levels.push({ name: 'web', level: '' }); }, state => { state.levels[0].name = ''; }, state => { state.javac.parameters = 5; }, state => { state.javac.parameters = '\0'; }, state => { delete state.eclipse; }, state => { state.release = 'yes'; }, state => { state.javac.overrides = [{ name: 'web' }]; }]) { const bad = structuredClone(good); change(bad); assert.equal(checkedCompiler(bad), undefined, String(change)); }
  assert.equal(checkedCompiler(undefined), undefined);
});

test('the parameters are read as javac reads them', () => {
  assert.deepEqual(wordsOf(' -Akey="a b"  "c d" e\\"f '), ['-Akey=a b', 'c d', 'e"f']); assert.deepEqual(wordsOf(undefined), []);
  const said = parametersOf('-parameters -g:lines,source --add-exports java.base/sun.nio=ALL-UNNAMED --release=17 -proc:none -Xlint:all,-serial -Werror -Xlint/unchecked -g/none -encoding UTF-8 --enable-preview');
  assert.deepEqual(said, { names: true, lines: true, vars: false, source: true, isStrict: true, preview: true, lint: ['all', '-serial'], unused: ['--add-exports java.base/sun.nio=ALL-UNNAMED', '--release=17', '-proc:none', '-encoding UTF-8'], unknown: ['-Xlint/unchecked', '-g/none'] });
  assert.deepEqual(parametersOf('-Xlint:nothing Main.java').unknown, ['-Xlint:nothing', 'Main.java']);
  // The compiler of Eclipse has a list of its own, of which only what both know is used.
  assert.deepEqual(parametersOf('-parameters -warn:+unused', false), { lint: [], unused: ['-warn:+unused'], unknown: [], names: true });
});

test('the settings reach the engine as options, and only where they are not as usual', () => {
  const state = readCompiler(); assert.deepEqual(meaningFor(state, 'web').settings, {});
  state.level = '17'; state.levels = [{ name: 'core', level: '8' }, { name: 'old', level: '' }]; state.release = false; state.javac.debug = false; state.javac.parameters = '-parameters'; state.javac.overrides = [{ name: 'core', parameters: '-g:none' }];
  assert.deepEqual(meaningFor(state, 'web').settings, { [TARGET]: '17', [`${C}release`]: 'disabled', [`${C}debug.localVariable`]: 'do not generate', [`${C}codegen.methodParameters`]: 'generate' });
  assert.deepEqual(meaningFor(state, 'core').settings, { [TARGET]: '1.8', [`${C}release`]: 'disabled', [`${C}debug.lineNumber`]: 'do not generate', [`${C}debug.localVariable`]: 'do not generate', [`${C}debug.sourceFile`]: 'do not generate' }); assert.equal(meaningFor(state, 'old').level, '17');
  // The build file of a module decides its version and its own parameters.
  assert.deepEqual(meaningFor(state, 'core', { isOwn: false }).settings, { [`${C}release`]: 'disabled', [`${C}debug.localVariable`]: 'do not generate', [`${C}codegen.methodParameters`]: 'generate' });
  state.compiler = 'Eclipse'; assert.equal(meaningFor(state, 'web').settings[`${C}codegen.methodParameters`], undefined, 'each compiler has parameters of its own');
});

test('a build tells the warnings that javac would tell', () => {
  const tells = (change = () => {}) => { const state = readCompiler(); change(state.javac, state); const { tells: is } = meaningFor(state, 'web'); return Object.entries({ removal: 1401, deprecation: 103, unchecked: 531, rawtypes: 572, serial: 96, other: 536870973 & 0x1fffff }).filter(([, number]) => is(number)).map(([kind]) => kind); };
  assert.deepEqual(tells(), ['removal', 'deprecation']); assert.deepEqual(tells(javac => { javac.deprecation = false; }), ['removal']); assert.deepEqual(tells(javac => { javac.noWarnings = true; }), ['removal', 'deprecation']);
  assert.deepEqual(tells(javac => { javac.parameters = '-Xlint:all'; }), ['removal', 'deprecation', 'unchecked', 'rawtypes', 'serial']); assert.deepEqual(tells(javac => { javac.parameters = '-Xlint -nowarn'; }), ['removal', 'deprecation', 'unchecked']);
  assert.deepEqual(tells(javac => { javac.parameters = '-Xlint:rawtypes,-removal'; }), ['deprecation', 'rawtypes']); assert.deepEqual(tells(javac => { javac.deprecation = false; javac.parameters = '-Xlint:none'; }), []);
  assert.deepEqual(tells((_, state) => { state.compiler = 'Eclipse'; }), ['removal', 'deprecation', 'unchecked', 'rawtypes', 'serial', 'other']); assert.deepEqual(tells((_, state) => { state.compiler = 'Eclipse'; state.eclipse.noWarnings = true; }), []);
  const strict = readCompiler(); strict.javac.parameters = '-Werror'; assert.equal(meaningFor(strict, 'web').isStrict, true); assert.equal(meaningFor(readCompiler(), 'web').isStrict, false);
});

test('a module that cannot be compiled so says why', () => {
  const problem = (change, facts) => { const state = readCompiler(); change(state); return problemOf('web', meaningFor(state, 'web'), facts); };
  assert.equal(problem(() => {}, { language: 25, jdk: 25 }), undefined); assert.equal(problem(state => { state.level = '25'; }, { language: 25, jdk: 25 }), undefined);
  assert.match(problem(state => { state.javac.parameters = '-Xfoo -parameters -Xbar'; }), /^Unknown compiler parameters for web: -Xfoo -Xbar$/u); assert.match(problem(state => { state.javac.parameters = '-Xfoo'; }), /^Unknown compiler parameter for web: -Xfoo$/u);
  assert.match(problem(state => { state.level = '22'; }, { language: 25 }), /Java 22, because its language level is 25/u); assert.match(problem(state => { state.level = '27'; }, { language: 25, jdk: 25 }), /Java 27, because its JDK is Java 25/u); assert.match(problem(state => { state.level = '1.4'; }), /oldest bytecode version is 8/u);
});

test('the engine looks for what a build may have to tell in any module', () => {
  const checks = (change = () => {}) => { const state = readCompiler(); change(state.javac, state); return Object.entries(checksFor([state])).filter(([, value]) => value === 'warning').map(([name]) => name.split('.').at(-1)); };
  assert.deepEqual(checks(), ['terminalDeprecation', 'deprecation']); assert.deepEqual(checks(javac => { javac.deprecation = false; }), ['terminalDeprecation']);
  assert.deepEqual(checks(javac => { javac.overrides.push({ name: 'web', parameters: '-Xlint:rawtypes' }); }), ['terminalDeprecation', 'deprecation', 'rawTypeReference']); assert.equal(checks(javac => { javac.parameters = '-Xlint'; }).length, 12);
  assert.deepEqual(checks((_, state) => { state.compiler = 'Eclipse'; state.eclipse.deprecation = false; }), ['terminalDeprecation', 'uncheckedTypeOperation', 'rawTypeReference', 'missingSerialVersion', 'staticAccessReceiver', 'finallyBlockNotCompletingNormally', 'varargsArgumentNeedCast']);
  assert.deepEqual(checks((_, state) => { state.compiler = 'Eclipse'; state.eclipse.noWarnings = true; }), []); assert.deepEqual(Object.values(checksFor([])), ['enabled']);
});
