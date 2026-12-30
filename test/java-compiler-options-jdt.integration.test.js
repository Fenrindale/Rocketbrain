'use strict';

// The settings of the page Java Compiler with the real Java engine: what stands in the class files after a build (src/java/compiler-settings-vscode.js, docs/desktop-05610-java-compiler.md). It needs the
// engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names. Maven works offline.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { SETTINGS } = require('../src/java/compiler-settings-vscode');
const { openWindow } = require('./helpers/engine-real');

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
