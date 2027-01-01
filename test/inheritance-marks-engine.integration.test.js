'use strict';

// The marks beside Java text with the real Java engine while it is busy: what an undo has brought back is not there for the engine until it has taken
// the text in. It needs the engine of an installed build: ROCKETBRAIN_ENGINE_EXTENSION names the folder of its extension.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: wait } = require('node:timers/promises');
const { startRealEngine } = require('./helpers/engine-real');
const { SET, registerInheritanceMarks } = require('../src/java/inheritance-marks-vscode');

const extension = process.env.ROCKETBRAIN_ENGINE_EXTENSION, options = { skip: !extension && 'needs an installed Java engine', timeout: 1_200_000 };
async function until(check, time = 300_000) { for (const end = Date.now() + time; !check();) { if (Date.now() > end) throw Error('It did not happen.'); await wait(20); } }
const MOOD = 'package core;\n\npublic enum Mood {\n    CALM,\n    LOUD {\n        @Override\n        String say() { return "!"; }\n    };\n\n    String say() { return ""; }\n}\n', ALL = 'overridden 2, overriding 6, overridden 9';
// A text that keeps the engine busy for seconds after each edit.
const LONG = `package core;\n\nimport java.util.*;\n\npublic class Long {\n${Array.from({ length: 30_000 }, (_, at) => `    List<String> m${at}(Map<String, List<Integer>> a, int b) { List<String> r = new ArrayList<>(); for (var e : a.entrySet()) if (e.getValue().size() > b) r.add(e.getKey()); return r; }\n`).join('')}}\n`;

test('the arrow of a method that an undo has brought back comes, also when the engine is busy', options, async t => {
  const { editor, java, root } = await startRealEngine(t, { extension, modules: ['core'] }), { vscode, seen, open, edit, offsetAt } = editor, folder = path.join(root, 'core', 'src', 'main', 'java', 'core');
  const show = (name, text) => { const file = path.join(folder, name); fs.writeFileSync(file, text); seen('Create', file); return open(file, text); };
  await java.start(); await until(() => java.getState().ready); const long = show('Long.java', LONG), mood = show('Mood.java', MOOD); await wait(3000);
  mood.positionAt = offset => { const before = mood.text.slice(0, offset).split('\n'); return new vscode.Position(before.length - 1, before.at(-1).length); }; mood.offsetAt = point => offsetAt(mood.text, point);
  let marks = ''; vscode.window.visibleTextEditors = [{ document: mood, visibleRanges: [new vscode.Range(0, 0, 20, 0)] }];
  vscode.commands.executeCommand = async (id, value) => { if (id === SET) marks = value.marks.map(({ kind, line }) => `${kind} ${line}`).join(', '); };
  const beside = registerInheritanceMarks(vscode, { java, output: { appendLine() {} } }); t.after(() => beside.dispose()); await until(() => marks === ALL);
  for (let round = 0; round < 2; round++) {
    edit(mood, 'public enum', 'public class'); await until(() => marks === '');
    for (let time = 0; time < 8; time++) { edit(long, 'public class Long {', `public class Long {\n    int x${round}_${time};`); await wait(1500); }
    edit(mood, 'public class', 'public enum'); await until(() => marks === ALL);
  }
});
