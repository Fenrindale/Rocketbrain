'use strict';

// The settings of the page Java Compiler with the real Java engine: what stands in the class files after a build (src/java/compiler-settings-vscode.js, docs/desktop-05610-java-compiler.md). It needs the
// engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names. Maven works offline.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { SETTINGS } = require('../src/java/compiler-settings-vscode');
const { openWindow } = require('./helpers/engine-real');
const { engineOptions } = require('../src/inspections/inspections-vscode');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, repository = process.env.ROCKETBRAIN_MAVEN_TEST_REPOSITORY;
async function until(check, time = 180_000) { for (const end = Date.now() + time; ;) { const value = await check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }

const head = '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>', pom = name => `${head}<parent><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version></parent><artifactId>shop-${name}</artifactId></project>\n`;
const source = name => `package ${name};\n\npublic class Main {\n    int take(int first) {\n        int second = first + 1;\n        return second;\n    }\n}\n`;
const FILES = {
  'pom.xml': `${head}<groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><packaging>pom</packaging><modules><module>core</module><module>sea</module></modules><properties><maven.compiler.source>17</maven.compiler.source><maven.compiler.target>17</maven.compiler.target></properties></project>\n`,
  'core/pom.xml': pom('core'), 'core/src/main/java/core/Main.java': source('core'), 'sea/pom.xml': pom('sea'), 'sea/src/main/java/sea/Main.java': source('sea'),
  '.idea/compiler.xml': '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="JavacSettings">\n    <option name="DEBUGGING_INFO" value="false" />\n    <option name="ADDITIONAL_OPTIONS_STRING" value="-parameters" />\n  </component>\n</project>\n',
};

test('bytecode version, debugging info and parameter names reach the class files, and a change compiles anew', { skip: !extension && 'needs an installed Java engine', timeout: 500_000 }, async t => {
  const window = await openWindow(t, { extension, files: FILES, settings: repository ? { 'maven.localRepository': repository } : {} }), { java, root, editor } = window, page = request => editor.commands[SETTINGS](request);
  /** [version, whether the names of parameters stand there, whether those of variables do] of the class of a module. */
  const shape = name => { const bytes = fs.readFileSync(path.join(root, name, 'target', 'classes', name, 'Main.class')), all = bytes.toString('latin1'); return [bytes.readUInt16BE(6), all.includes('MethodParameters'), all.includes('LocalVariableTable')]; };
  await java.start(); await until(() => java.workbench.getSnapshot().projects.length > 1); assert.equal(await java.buildWorkspace(undefined, {}), 1); assert.deepEqual([shape('core'), shape('sea')], [[61, true, false], [61, true, false]]);
  const why = [], build = () => java.buildWorkspace(undefined, { onUncompiled: text => why.push(text) }); await build(); assert.deepEqual(why, [], 'nothing has changed');
  let read = await page({ action: 'read' }); assert.ok(read.modules.includes('shop-core') && read.modules.includes('shop-sea'), read.modules.join()); read.state.levels.push({ name: 'shop-core', level: '21' }); read = await page({ action: 'apply', ...read });
  assert.equal(await build(), 1); assert.deepEqual(why, ['The compiler options have changed: compiling everything again']); assert.deepEqual([shape('core'), shape('sea')], [[65, true, false], [61, true, false]]);
  Object.assign(read.state.javac, { debug: true, parameters: '' }); read = await page({ action: 'apply', ...read }); assert.equal(await build(), 1); assert.deepEqual([shape('core'), shape('sea')], [[65, false, true], [61, false, true]]);
  read.state.levels[0].level = '11'; read = await page({ action: 'apply', ...read }); await assert.rejects(build(), /shop-core cannot be compiled for Java 11, because its language level is 17/u);
  read.state.levels = []; read = await page({ action: 'apply', ...read }); assert.equal(await build(), 1); assert.deepEqual([shape('core'), shape('sea')], [[61, false, true], [61, false, true]]); assert.equal(window.values.get('rocketbrain.java.compilerOptions.v1'), undefined);
  assert.equal(fs.readFileSync(path.join(root, '.idea', 'compiler.xml'), 'utf8'), '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n</project>\n');
});

// A profile without any inspection. What is written for the engine has a name of its own each time, as in src/inspections/inspections-vscode.js.
const quiet = base => { let count = 0, last; return { onDidChange: () => ({ dispose() {} }), reportsCode: () => false, async engineSettingsUrl(more = {}) {
  const text = ['eclipse.preferences.version=1', ...Object.entries({ ...engineOptions({ tools: {} }), ...more }).map(([name, value]) => `${name}=${value}`)].join('\n') + '\n';
  if (text !== last?.text) { const file = path.join(base, `engine-${++count}.prefs`); fs.writeFileSync(file, text); last = { text, url: pathToFileURL(file).href }; } return last.url;
} }; };

test('a build tells what javac would warn of, though the inspections want none of it', { skip: !extension && 'needs an installed Java engine', timeout: 500_000 }, async t => {
  const { '.idea/compiler.xml': _file, ...files } = FILES; Object.assign(files, {
    'sea/src/main/java/sea/Old.java': 'package sea;\n\npublic class Old {\n    /** @deprecated It is old. */\n    @Deprecated\n    public static int old() {\n        return 1;\n    }\n\n    @Deprecated\n    void left() {\n    }\n}\n',
    'sea/src/main/java/sea/Uses.java': 'package sea;\n\nimport java.util.List;\n\npublic class Uses extends Old {\n    int now = Old.old();\n    List all;;\n\n    void left() {\n    }\n}\n' });
  const window = await openWindow(t, { extension, files, inspections: quiet, settings: repository ? { 'maven.localRepository': repository } : {} }), { java, editor } = window, page = request => editor.commands[SETTINGS](request);
  /** What the engine has for a build alone, and which of it the settings make it tell: [line, whether it is told]. */
  const found = () => java.buildWarnings.all().flatMap(([uri, list]) => list.map(item => [path.basename(uri.fsPath), item.range.start.line + 1, java.compilerOptions.judge().tells(Number(typeof item.code === 'object' ? item.code.value : item.code) & 0x1FFFFF, uri.fsPath)])).sort((a, b) => a[1] - b[1]);
  const same = async want => { let last; try { await until(() => JSON.stringify(last = found()) === JSON.stringify(want), 20_000); } catch { assert.deepEqual(last, want); } };
  await java.start(); await until(() => java.workbench.getSnapshot().projects.length > 1); assert.equal(await java.buildWorkspace(undefined, {}), 1); await same([['Uses.java', 6, true], ['Uses.java', 9, true]]);
  let read = await page({ action: 'read' }); read.state.javac.parameters = '-Xlint:rawtypes,empty'; read = await page({ action: 'apply', ...read }); assert.equal(await java.buildWorkspace(undefined, {}), 1); await same([['Uses.java', 6, true], ['Uses.java', 7, true], ['Uses.java', 7, false], ['Uses.java', 9, true]]);
  Object.assign(read.state.javac, { parameters: '', deprecation: false }); await page({ action: 'apply', ...read }); assert.equal(await java.buildWorkspace(undefined, {}), 1); await same([]);
});
