'use strict';

// Safe Delete in the Project tree with the real Java engine: what the engine names and what the texts tell are the same places. It needs
// the engine of an installed build: ROCKETBRAIN_ENGINE_EXTENSION names the folder of its extension.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { startRealEngine } = require('./helpers/engine-real');
const { contained, describeTarget } = require('../src/project-files');
const { createSafeDeleteSearch } = require('../src/safe-delete-vscode');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, options = { skip: !extension && 'needs an installed Java engine', timeout: 400_000 };
const FILES = {
  'core/Money.java': 'package core;\n\n/** Uses Purse only inside of the package. */\npublic class Money {\n    public static final Money NONE = new Money();\n    public static class Coin { }\n    Purse purse;\n}\n\nclass Purse { }\n',
  'core/part/Shape.java': 'package core.part;\n\npublic interface Shape<T> {\n    enum Size { SMALL }\n}\n',
  'shop/Till.java': 'package shop;\n\nimport core.Money;\nimport core.part.*;\nimport static core.Money.NONE;\n\n// Money in a comment\npublic class Till extends Money implements Shape<Money> {\n    Money.Coin coin = new Money.Coin();\n    core.Money other = (Money) NONE;\n    Money[] all(Money... more) { return more; }\n    String word = "core.Money";\n    boolean is(Object o) { return o instanceof Money && Money.class == o.getClass(); }\n    Shape.Size size = Shape.Size.SMALL;\n}\n',
  'shop/Docs.java': 'package shop;\n\n/** As {@link core.Money}, and {@link Till#coin} of the shop. */\nclass Docs { }\n',
  'shop/Other.java': 'package shop;\n\npublic class Other {\n    static class Money { }\n    Money mine;\n    Till till;\n}\n',
};

test('the usages the engine names are those the texts tell', options, async t => {
  const { editor, java, root } = await startRealEngine(t, { extension, modules: ['core'] }), { vscode, seen, open } = editor, source = path.join(root, 'core', 'src', 'main', 'java');
  for (const [name, text] of Object.entries(FILES)) { const file = path.join(source, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); seen('Create', file); }
  const beans = path.join(root, 'core', 'src', 'main', 'resources', 'beans.xml'); fs.mkdirSync(path.dirname(beans), { recursive: true }); fs.writeFileSync(beans, '<bean class="core.Money"/>\n');
  await java.start(); for (const end = Date.now() + 120_000; !java.getState().ready;) { if (Date.now() > end) throw Error('The engine did not start.'); await wait(50); }
  // The stand-in editor has the texts for src/java/index.js, which has no disk here.
  for (const [name, text] of Object.entries(FILES)) open(path.join(source, name), text);
  await wait(3000);
  const { token } = new vscode.CancellationTokenSource(), asked = []; vscode.ProgressLocation = { Notification: 15 }; vscode.window.withProgress = (_options, work) => work({ report() {} }, token);
  const about = { localUri: uri => uri.scheme === 'file', folderOf: file => contained(root, file) ? root : undefined };
  const real = createSafeDeleteSearch(vscode, { ...about, java: { async navigationLocations(...values) { asked.push(path.basename(values[1].textDocument.uri)); return java.navigationLocations(...values); } } }), texts = createSafeDeleteSearch(vscode, { ...about, java: undefined });
  const target = name => { const file = path.join(source, name), directory = !path.extname(name); return describeTarget({ file, directory }, { text: directory ? undefined : fs.readFileSync(file, 'utf8'), sourceRoot: source }); };
  const find = async (view, name, isJava) => { const found = await view.run([target(name)], { comments: true, texts: true }, { roots: [source], isJava }); assert.deepEqual(found.notes, []); return view.placesOf(found.usages).map(place => `${path.basename(place.uri)} ${place.line}:${place.column}-${place.endColumn} ${place.type}${place.nonCode ? ' *' : ''}`); };
  for (const [name, count] of [['core/Money.java', 16], ['core/part/Shape.java', 4], ['core/part', 4], ['core', 20], ['shop/Till.java', 2]]) {
    const named = await find(real, name, true), told = await find(texts, name, false); t.diagnostic(`${name}\n${named.join('\n')}`);
    assert.deepEqual(named, told, name); assert.equal(named.length, count, name);
  }
  // The files of a package are asked for at the same time.
  assert.deepEqual(asked.sort(), ['Money.java', 'Money.java', 'Shape.java', 'Shape.java', 'Shape.java', 'Till.java']);
});
