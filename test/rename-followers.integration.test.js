'use strict';

// The names that follow a class, with the real engine through the real entry of the Java features, and the result compiled by javac.
// It needs the engine of an installed build, whose extension folder ROCKETBRAIN_ENGINE_EXTENSION names. Nothing is downloaded.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { createRenameFollowers } = require('../src/java/rename-followers');
const { wordsOf } = require('../src/java/rename-guard');
const { engineEdits } = require('../src/project-files');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const { openWindow } = require('./helpers/engine-real');
const { temporary, write } = require('./helpers/lombok-fixture');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, options = { skip: !extension && 'needs an installed Java engine', timeout: 600_000 };
async function until(check, time = 180_000) { for (const end = Date.now() + time; ;) { const value = check(); if (value) return value; if (Date.now() > end) throw Error('It did not happen: ' + check); await wait(50); } }
function compile(t, files) {
  const root = write(temporary(t, 'rb-followers-javac-'), files), out = path.join(root, 'out'); fs.mkdirSync(out);
  const javac = path.join(readBundledEngine(path.resolve(extension)).javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), { stderr } = spawnSync(javac, ['-J-Duser.language=en', '-nowarn', '-d', out, ...Object.keys(files).filter(name => name.endsWith('.java')).map(name => path.join(root, name))], { encoding: 'utf8' });
  return stderr.split(/\r?\n/u).filter(line => /: error: |^error: /u.test(line));
}

const FILES = {
  'pom.xml': '<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion><groupId>shop</groupId><artifactId>shop</artifactId><version>1</version><properties><maven.compiler.source>21</maven.compiler.source><maven.compiler.target>21</maven.compiler.target></properties></project>\n',
  'src/main/java/demo/Crate.java': 'package demo;\r\n\r\n/** A {@link Crate}. */\r\npublic class Crate {\r\n    int legs;\r\n\r\n    Crate copy() {\r\n        Crate crateCopy = new Crate();\r\n        return crateCopy;\r\n    }\r\n}\r\n',
  'src/main/java/demo/TallCrate.java': 'package demo;\n\npublic class TallCrate extends Crate {\n}\n',
  'src/main/java/demo/Rack.java': 'package demo;\n\nclass Rack extends TallCrate {\n    static class CrateOfRack extends Rack {\n    }\n}\n',
  'src/main/java/demo/deep/OtherCrate.java': 'package demo.deep;\n\nimport demo.Crate;\n\nclass OtherCrate extends Crate {\n}\n\nclass SecondCrate extends OtherCrate {\n}\n',
  'src/main/java/demo/Room.java': `package demo;

import java.util.*;

class Room {
    Crate crate;
    private Crate topCrate;
    static final Crate CRATE = null, BIG_CRATE_HERE = null;
    List<Crate> crates, crateList;
    Map<String, Crate> crateByName;
    Crate[] crateRow;
    TallCrate tallCrate;

    Crate getTopCrate() {
        return topCrate;
    }

    void setTopCrate(Crate topCrate) {
        this.topCrate = topCrate;
    }

    int put(Crate newCrate, TallCrate crateOfHeight, Crate... manyCrates) {
        Crate oldCrate = crate, otherCrate = null;
        for (Crate crate1 : crates) System.out.println(crate1);
        Runnable run = () -> { Crate crateInside = newCrate; };
        java.util.function.Function<Crate, Crate> same = (Crate crateIn) -> crateIn;
        Object any = same;
        if (any instanceof Crate crateSeen && crateSeen.legs > 0) return crateSeen.legs;
        return oldCrate == otherCrate ? manyCrates.length : crateRow.length;
    }

    record Pair(Crate left, Crate rightCrate) {
        int legs() { return rightCrate.legs + left.legs; }
    }

    void clash(Crate crate) {
        Crate trunk = crate;
    }
}
`,
  'src/test/java/org/junit/Test.java': 'package org.junit;\n\npublic @interface Test {\n}\n',
  'src/test/java/demo/CrateTest.java': 'package demo;\n\nimport org.junit.Test;\n\npublic class CrateTest {\n    Crate crate = new Crate();\n\n    @Test\n    public void copies() {\n        new Room().put(crate, null);\n    }\n}\n',
  'src/test/java/demo/CrateHelper.java': 'package demo;\n\nclass CrateHelper {\n}\n'
};

test('the engine gives the names that follow a class, and the project builds with them', options, async t => {
  assert.deepEqual(compile(t, FILES), [], 'the project itself');
  const window = await openWindow(t, { extension, files: FILES }), { Uri } = window.editor.vscode, names = Object.keys(FILES).filter(name => name.endsWith('.java'));
  await window.java.start(); await until(() => window.java.getState().state === 'running' && window.java.getState().ready); assert.equal(await window.java.buildWorkspace(), 1);
  const uriOf = name => Uri.file(path.join(window.root, name)).toString(), relative = uri => path.relative(window.root, Uri.parse(uri).fsPath).split(path.sep).join('/'), ask = (...parts) => window.client().sendRequest(...parts), textOf = uri => FILES[relative(uri)];
  const MAIN = 'src/main/java/demo/Crate.java', main = FILES[MAIN], position = pointAt(main, main.indexOf('Crate {')), first = engineEdits(await ask('textDocument/rename', { textDocument: { uri: uriOf(MAIN) }, position, newName: 'Trunk' }));
  assert.deepEqual(first.renames.map(({ oldUri, newUri }) => [relative(oldUri), relative(newUri)]), [[MAIN, MAIN.replace('Crate.java', 'Trunk.java')]]);
  const places = names.map(name => [uriOf(name), [...FILES[name].matchAll(/\bCrate\b/gu)].map(item => item.index)]), windows = [], told = [];
  const make = pick => createRenameFollowers({ request: ask, read: async uri => textOf(uri), isOwn: uri => uri.startsWith('file:') && textOf(uri) !== undefined, exists: async uri => fs.existsSync(Uri.parse(uri).fsPath), patiently: (title, work) => work(), accept: async unsure => { assert.deepEqual(unsure, []); return true; },
    tell: async (title, text) => { told.push(text); return true; }, finder: { testsOf: async () => [{ uri: Uri.parse(uriOf('src/test/java/demo/CrateTest.java')), name: 'CrateTest', package: 'demo', kind: 'class', at: pointAt(FILES['src/test/java/demo/CrateTest.java'], FILES['src/test/java/demo/CrateTest.java'].indexOf('CrateTest {')) }] },
    ask: async ({ title, items: [, { rows }] }) => { windows.push([title, rows.map(row => `${row.word} ${row.name} ${row.next}`)]); return { values: { names: rows.filter(pick).map(({ id, next }) => ({ id, next })) } }; } });
  const target = { uri: uriOf(MAIN), position, old: 'Crate', next: 'Trunk', packageName: 'demo', places }, plan = await make(row => !/clash/u.test(row.name)).follow(target, ['tests', 'inheritors', 'variables']);
  assert.deepEqual(windows, [
    ['Rename Tests', ['class demo.CrateTest TrunkTest']],
    ['Rename Inheritors', ['class demo.Rack.CrateOfRack TrunkOfRack', 'class demo.deep.OtherCrate OtherTrunk', 'class demo.deep.SecondCrate SecondTrunk', 'class demo.TallCrate TallTrunk']],
    ['Rename Variables', ['field Room.BIG_CRATE_HERE BIG_TRUNK_HERE', 'field Room.CRATE TRUNK', 'field Room.crate trunk', 'parameter crate trunk', 'field CrateTest.crate trunk', 'local variable crate1 trunk1', 'local variable crateCopy trunkCopy', 'parameter crateIn trunkIn', 'local variable crateInside trunkInside', 'field Room.crateList trunkList', 'field Room.crateRow trunkRow', 'local variable crateSeen trunkSeen', 'field Room.crates trunks', 'parameter manyCrates manyTrunks', 'parameter newCrate newTrunk', 'local variable oldCrate oldTrunk', 'local variable otherCrate otherTrunk', 'field Pair.rightCrate rightTrunk', 'field Room.topCrate topTrunk', 'parameter topCrate topTrunk']]
  ]);
  // The parameter of clash() would get the name of a variable beside it.
  assert.equal(told.length, 1, told.join('\n---\n')); assert.match(told[0], /^This name cannot be changed:\n\nparameter crate: /u);
  // Everything together, as one change. The engine gives one piece from the first change of a file to the last.
  const now = { ...FILES }, all = new Map(); for (const part of [first.texts, plan.edits]) for (const [uri, edits] of part) all.set(relative(uri), [...all.get(relative(uri)) ?? [], ...edits]);
  for (const [name, edits] of all) { const text = FILES[name], list = edits.map(({ range, newText }) => ({ start: offsetAt(text, range.start), end: offsetAt(text, range.end), text: newText.replace(/\r\n|\n/gu, text.includes('\r\n') ? '\r\n' : '\n') })).flatMap(one => wordsOf(text, one)).sort((a, b) => b.start - a.start || b.end - a.end), seen = new Set(); let next = text; for (const one of list) { const key = JSON.stringify(one); if (seen.has(key)) continue; seen.add(key); next = next.slice(0, one.start) + one.text + next.slice(one.end); } now[name] = next; }
  for (const { oldUri, newUri } of [...first.renames, ...plan.moves]) { now[relative(newUri)] = now[relative(oldUri)]; delete now[relative(oldUri)]; }
  assert.deepEqual(compile(t, now), [], Object.entries(now).map(([name, text]) => `--- ${name}\n${text}`).join('\n'));
  assert.deepEqual(Object.keys(now).filter(name => !FILES[name]).sort(), ['src/main/java/demo/TallTrunk.java', 'src/main/java/demo/Trunk.java', 'src/main/java/demo/deep/OtherTrunk.java', 'src/test/java/demo/TrunkTest.java']);
  const room = now['src/main/java/demo/Room.java']; for (const words of ['Trunk trunk;', 'TRUNK = null, BIG_TRUNK_HERE = null;', 'List<Trunk> trunks, trunkList;', 'crateByName;', 'TallTrunk tallCrate;', 'this.topTrunk = topTrunk;', 'getTopCrate()', 'record Pair(Trunk left, Trunk rightTrunk)', 'rightTrunk.legs', 'void clash(Trunk crate)']) assert.ok(room.includes(words), `${words}\n${room}`);
  assert.ok(now['src/main/java/demo/deep/OtherTrunk.java'].includes('class SecondTrunk extends OtherTrunk'));
});
