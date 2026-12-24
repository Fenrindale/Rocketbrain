'use strict';

// Ctrl+B and F4 on the name in a static import that means several members of its type (src/java/static-import-members.js). The engine answers
// nothing there. The real src/java/index.js with the real client library (helpers/engine-wire.js), and an engine that knows a few types.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startEngine } = require('./helpers/engine-wire');
const { askingCommands } = require('./helpers/asking-commands');
const { createDeclarationOrUsages, createJumpToSource } = require('../src/declaration-or-usages');
const { importedAt } = require('../src/java/static-import-members');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const TEXTS = {
  'Lamps.java': `package shop;

public class Lamps extends Bulbs implements Watts {
    static int dim(int step) { return step; }
    /** Not a static one, whatever this comment says. */
    int dim(long step) { return 0; }
    static int dim(int step, String room) { return dim(step); }
    static class Shade { static int dim(char sign) { return 0; } }
    static final int glow = 1;
    static void glow() {}
    enum Color { RED, WARM; static Color WARM(int kelvin) { return WARM; } }
}
`,
  'Bulbs.java': 'package shop;\n\nclass Bulbs {\n    static void screw(int turns) {}\n    static void screw(String how) {}\n}\n',
  'Watts.java': 'package shop;\n\ninterface Watts {\n    int MOST = 60;\n    static void screw(long turns) {}\n    static void count() {}\n    static void count(int from) {}\n}\n',
  'Use.java': `package shop;

import static shop.Lamps.dim;
import static shop . Lamps . glow ;
import static shop.Lamps.screw;
import static shop.Lamps.count;
import static shop.Lamps.Color.WARM;
import static shop.Lamps.*;
import shop.Lamps;

class Use { int size = dim(1); }
`
};
const placeOf = (text, word, from = 0) => { const at = text.indexOf(word, from); return { start: pointAt(text, at), end: pointAt(text, at + word.length) }; };

async function shop(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-static-import-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const uris = {}, asked = [], nameOf = uri => Object.keys(uris).find(name => uris[name] === uri), item = (name, type) => ({ name: type, kind: 5, uri: uris[name], range: placeOf(TEXTS[name], type), selectionRange: placeOf(TEXTS[name], type) });
  const wordAt = (text, point) => { const at = offsetAt(text, point), word = [...text.matchAll(/[\w$]+/gu)].find(({ index, 0: found }) => index <= at && at <= index + found.length); return word?.[0]; };
  const run = await startEngine({ initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, definitionProvider: true, referencesProvider: true } }),
    answer(method, params) {
      const name = nameOf(params?.textDocument?.uri), text = TEXTS[name]; asked.push(method);
      // As the real one: a type is known, and a name of several members is not.
      if (method === 'textDocument/definition') { const word = wordAt(text, params.position), type = { Lamps: 'class Lamps', Color: 'enum Color' }[word]; if (!type) return []; const { start, end } = placeOf(TEXTS['Lamps.java'], word, TEXTS['Lamps.java'].indexOf(type)); return [{ uri: uris['Lamps.java'], range: { start, end } }]; }
      if (method === 'textDocument/prepareTypeHierarchy') return [item(name, wordAt(text, params.position))];
      if (method === 'typeHierarchy/supertypes') return params.item.name === 'Lamps' ? [item('Bulbs.java', 'Bulbs'), item('Watts.java', 'Watts')] : [];
      return null;
    } });
  t.after(() => run.stop()); const { editor } = run, { vscode } = editor, commands = askingCommands(editor, { run: { 'rocketbrain.java.status': () => run.java.getState() } });
  vscode.Range.prototype.contains = function ({ line, character }) { return line === this.start.line && this.start.character <= character && character <= this.end.character; };
  for (const [name, text] of Object.entries(TEXTS)) { const file = path.join(root, name); fs.writeFileSync(file, text); uris[name] = String(commands.add(editor.open(file, text)).uri); }
  await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'ServiceReady' }); await run.settle(); asked.length = 0;
  /** What the editor goes to from behind some words of Use.java: "file line:column word", or what is said at the caret. */
  const press = async (command, before) => {
    const text = TEXTS['Use.java'], document = vscode.workspace.textDocuments.find(({ uri }) => String(uri) === uris['Use.java']), { line, character } = pointAt(text, text.indexOf(before) + before.length);
    vscode.window.activeTextEditor = { document, selection: { active: new vscode.Position(line, character) } }; commands.said.length = 0; await command(vscode)();
    return commands.said.map(places => Array.isArray(places) ? places.map(({ uri, range: { start, end } }) => { const name = nameOf(String(uri)); return `${name} ${start.line + 1}:${start.character + 1} ${TEXTS[name].split('\n')[start.line].slice(start.character, end.character)}`; }) : places);
  };
  return { press, asked };
}

test('the name in a static import leads to every static member that it means', async t => {
  const { press, asked } = await shop(t);
  for (const command of [createDeclarationOrUsages, createJumpToSource]) {
    assert.deepEqual(await press(command, 'import static shop.Lamps.di'), [['Lamps.java 4:16 dim', 'Lamps.java 7:16 dim']]);
    assert.deepEqual(await press(command, 'shop . Lamps . glow'), [['Lamps.java 9:22 glow', 'Lamps.java 10:17 glow']]);
    // A constant has no word that says it is static, and the type can stand within another one.
    assert.deepEqual(await press(command, 'Lamps.Color.'), [['Lamps.java 11:23 WARM', 'Lamps.java 11:42 WARM']]);
    // The members come from a type above. Static methods of an interface do not.
    assert.deepEqual(await press(command, 'shop.Lamps.scr'), [['Bulbs.java 4:17 screw', 'Bulbs.java 5:17 screw']]);
  }
  assert.deepEqual(await press(createDeclarationOrUsages, 'shop.Lamps.cou'), ['No declarations or usages found.']); assert.deepEqual(await press(createJumpToSource, 'shop.Lamps.cou'), []);
  // At every other name nothing more is asked, and what the engine knows is taken as it is.
  asked.length = 0; assert.deepEqual(await press(createJumpToSource, 'class Use { int si'), []); assert.deepEqual(asked, ['textDocument/definition']);
  asked.length = 0; assert.deepEqual(await press(createJumpToSource, 'import static shop.La'), [['Lamps.java 3:14 Lamps']]); assert.deepEqual(asked, ['textDocument/definition']);
});

test('only the last name of a whole static import is that of a member', () => {
  const at = (text, before) => importedAt(text, text.indexOf(before) + before.length);
  assert.deepEqual(at('import static a.B.c;', 'a.B.'), { name: 'c', type: 'B', typeAt: 16 }); assert.equal(at('import static a.B.c;', 'a.B.c').name, 'c');
  for (const [text, before] of [['import static a.B.c;', 'a.'], ['import static a.B.*;', 'a.B.'], ['import a.b.C;', 'a.b.'], ['import static a.B.c\nclass D {}', 'a.B.'], ['import static ;', 'static '], ['// import static a.B.c;\n', 'a.B.'], ['', '']]) assert.equal(at(text, before), undefined, text);
});
