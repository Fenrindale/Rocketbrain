'use strict';

// Ctrl+B at a package within the name of a type: java.util.function.Supplier at util. The engine knows only the package that the type is in. At
// one further out it answers with the usages of the type, whose places go from the first package to the type and so hold the caret. The real
// src/java/index.js with the real client library (helpers/engine-wire.js), and an engine that answers as the real one does.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { failure, startEngine } = require('./helpers/engine-wire');
const { askingCommands } = require('./helpers/asking-commands');
const { createDeclarationOrUsages } = require('../src/declaration-or-usages');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const TEXTS = {
  'Stat.java': `package demo;

import java.util.function.Supplier;
import demo.sub.Inner;
import demo . sub . Outer;

class Stat {
    Supplier<String> s = () -> "x";
    java.util.function.Supplier<String> t = s;
    Inner i;
    int size;
}
`,
  'Other.java': 'package demo;\n\nimport java.util.function.Supplier;\nimport demo.sub.Inner;\n\nclass Other { Supplier<Integer> all; Inner one; }\n',
  'Inner.java': 'package demo.sub;\n\npublic class Inner {}\n'
};
const NONE = 'No declarations or usages found.', NOT_DONE = 'The Java engine could not do this. The reason is in the Rocketbrain Java output.';

async function demo(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-packages-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const uris = {}, nameOf = uri => Object.keys(uris).find(name => uris[name] === uri);
  /** The places in all files where a pattern stands. */
  const places = pattern => Object.entries(TEXTS).flatMap(([name, text]) => [...text.matchAll(pattern)].map(({ index, 0: found }) => ({ uri: uris[name], range: { start: pointAt(text, index), end: pointAt(text, index + found.length) } })));
  const run = await startEngine({ initialize: () => ({ capabilities: { textDocumentSync: { openClose: true, change: 2 }, definitionProvider: true, referencesProvider: true } }),
    answer(method, params) {
      if (!['textDocument/definition', 'textDocument/references'].includes(method)) return null;
      const text = TEXTS[nameOf(params.textDocument.uri)], at = offsetAt(text, params.position), isIn = ({ index, 0: found }) => index <= at && at <= index + found.length;
      const chain = [...text.matchAll(/[\w$]+(?:\s*\.\s*[\w$]+)*/gu)].find(isIn), word = [...text.matchAll(/[\w$]+/gu)].find(isIn);
      const names = chain[0].split(/\s*\.\s*/u), level = chain[0].slice(0, word.index - chain.index).split('.').length - 1, type = names.at(-1), isType = /^[A-Z]/u.test(type);
      // Only at the type itself there is a declaration.
      if (method === 'textDocument/definition') return isType && level === names.length - 1 ? places(new RegExp(`(?<=class )${type}\\b`, 'gu')) : [];
      const own = names.slice(0, level + 1).join('.');
      if (isType && level === names.length - 2 || !isType && level === names.length - 1) {
        // The package that the type is in. That of a library cannot be searched without its sources.
        if (own.startsWith('java')) throw failure(-32603, 'Internal error.', 'java.lang.NullPointerException\n\tat engine.Search.run(Search.java:7)');
        return places(new RegExp(`(?<=(?:package|import) )${own.replaceAll('.', '\\s*\\.\\s*')}(?=\\s*[.;])`, 'gu'));
      }
      return places(new RegExp(`(?:[\\w$]+\\s*\\.\\s*)*(?<!class )\\b${type}\\b`, 'gu'));
    } });
  t.after(() => run.stop()); const { editor } = run, { vscode } = editor, commands = askingCommands(editor, { run: { 'rocketbrain.java.status': () => run.java.getState() } });
  vscode.Range.prototype.contains = function (point) { const before = (one, other) => one.line < other.line || one.line === other.line && one.character <= other.character; return before(this.start, point) && before(point, this.end); };
  for (const [name, text] of Object.entries(TEXTS)) {
    const file = path.join(root, name); fs.writeFileSync(file, text); const document = commands.add(editor.open(file, text)); uris[name] = String(document.uri);
    document.getText = range => range ? text.slice(offsetAt(text, range.start), offsetAt(text, range.end)) : text;
    document.getWordRangeAtPosition = point => { const at = offsetAt(text, point), word = [...text.matchAll(/[\w$]+/gu)].find(({ index, 0: found }) => index <= at && at <= index + found.length); return word && new vscode.Range(...[word.index, word.index + word[0].length].map(offset => { const { line, character } = pointAt(text, offset); return new vscode.Position(line, character); })); };
  }
  await run.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'ServiceReady' }); await run.settle();
  /** What Ctrl+B shows with the caret behind some words of a file: the places as "file line: text", or the sentence. */
  return async (before, file = 'Stat.java') => {
    const text = TEXTS[file], document = vscode.workspace.textDocuments.find(({ uri }) => String(uri) === uris[file]), { line, character } = pointAt(text, text.indexOf(before) + before.length);
    vscode.window.activeTextEditor = { document, selection: { active: new vscode.Position(line, character) } }; commands.said.length = 0; await createDeclarationOrUsages(vscode)();
    const [said, ...more] = commands.said; assert.deepEqual(more, []);
    return Array.isArray(said) ? said.map(({ uri, range }) => { const name = nameOf(String(uri)); return `${name} ${range.start.line + 1}: ${TEXTS[name].slice(offsetAt(TEXTS[name], range.start), offsetAt(TEXTS[name], range.end))}`; }) : said;
  };
}

test('Ctrl+B at a package further out does not show the usages of the type', async t => {
  const press = await demo(t);
  // In the middle of the name, and before and behind it.
  for (const before of ['import java.ut', 'import java.', 'import java.util', 'import ja', 'import dem', 'import demo . sub . Outer;\n\nclass Stat {\n    Supplier<String> s = () -> "x";\n    java.ut']) assert.equal(await press(before), NONE, before);
  assert.equal(await press('import java.ut', 'Other.java'), NONE); assert.equal(await press('import de', 'Other.java'), NONE);
});

test('the type, its package and a package of a library answer as before', async t => {
  const press = await demo(t);
  assert.deepEqual(await press('import demo.sub.In'), ['Inner.java 3: Inner']);
  assert.deepEqual(await press('import demo.su'), ['Stat.java 5: demo . sub', 'Other.java 4: demo.sub', 'Inner.java 1: demo.sub'], 'the usages of the package, whose places end with its name');
  assert.deepEqual(await press('package demo.su', 'Inner.java'), ['Stat.java 4: demo.sub', 'Stat.java 5: demo . sub', 'Other.java 4: demo.sub']);
  assert.equal(await press('import java.util.func'), NONE, 'the engine fails at each package of a library');
  // At a name in the code the failure is said.
  assert.equal(await press('    java.util.func'), NOT_DONE);
});
