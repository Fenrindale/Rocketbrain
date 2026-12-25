'use strict';

// Enter on a row of an import writes that row and nothing else, however fast the letters came and however long the engine takes to list the
// rows and to tell more of the chosen one. Our own steps and the list of Code OSS are the real ones (test/helpers/java-engine-list.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { engineProvider, javaEditor, jdtCommand, vscode } = require('./helpers/java-engine-list');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();

const { Position, Range, SnippetString, CompletionItem, CompletionItemKind, TextEdit } = vscode, BRINGS = 'import java.util.LinkedList;\n\n';
/** The rows of the engine for two classes that are not imported. */
const rows = (text, position) => {
  const line = text.split('\n')[position.line].slice(0, position.character), typed = /\w*$/u.exec(line)[0], start = new Position(position.line, position.character - typed.length), range = () => ({ inserting: new Range(start, position), replacing: new Range(start, position) }); if (!typed) return [];
  return ['LinkedList', 'LinkedListener'].filter(name => name.startsWith(typed)).map((name, index) => Object.assign(new CompletionItem({ label: name, description: 'java.util' }, CompletionItemKind.Class), { detail: `java.util.${name}`, sortText: `99999921${index}`, filterText: name, insertText: new SnippetString(name), range: range(), command: { title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] } }));
};

/** An import line is typed: [letters, the time after each of them] one after the other, then Enter. The line afterwards, and what ran behind the row. */
async function typedImport(parts, times = {}) {
  const { frame, list } = await sources(), clock = heldClock();
  try {
    const engine = engineProvider(times), page = javaEditor(list, frame, 'import |\n\nclass Lamp { }\n', [engine], clock.tick); for (const [letters, gap, pause = 0] of parts) { for (const sign of letters) { page.type(sign); await page.pass(gap); } await page.pass(pause); }
    const shown = page.state(), rows = page.rows(), chosen = page.controller.widget.value.getFocusedItem()?.item.textLabel; page.accept(); await page.rest(); const line = page.line(); await page.pass(1500); assert.equal(page.line(), line, 'nothing comes later'); return { line, shown, rows, chosen, ran: page.ran, page };
  } finally { clock.release(); }
}

test('a package that is told about twice is still written once', real, async () => {
  // The next letter chooses the same row again while the engine still answers for the letter before.
  const { line, ran } = await typedImport([['java.util.concurrent.', 160, 500], ['ato', 160, 300]], { telling: 400 }); assert.equal(line, 'import java.util.concurrent.atomic.|');
  assert.deepEqual(ran.map(([, name]) => name.split(' ')[0]), [jdtCommand], 'what runs behind a completed name runs all the same');
});

test('a sign takes the place of the dot of a package at every caret', real, async () => {
  const { frame, list } = await sources(), body = code => `class Lamp {\n    void go() {\n        ${code}\n    }\n}\n`, named = (text, position) => {
    const line = text.split('\n')[position.line].slice(0, position.character), typed = /[\w.]*$/u.exec(line)[0], start = new Position(position.line, position.character - typed.length), isImport = line.startsWith('import '), range = { inserting: new Range(start, position), replacing: new Range(start, position) };
    return !typed ? [] : ['java.util', 'java.util.regex'].filter(name => name.startsWith(typed)).map((name, index) => Object.assign(new CompletionItem({ label: name, description: '(package)' }, CompletionItemKind.Module), { detail: `(package) ${name}`, sortText: `99999918${index}`, filterText: name, insertText: new SnippetString(isImport ? `${name}.\${0:*};` : name), range, command: { title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] } }));
  };
  // Ctrl+Space behind the letters at one or two carets, then a sign and a letter.
  const typed = async (marked, sign) => {
    const clock = heldClock(); try {
      const parts = marked.split('|'), page = twoSides({ list, frame, clock }, `${parts[0]}|${parts.slice(1).join('')}`, { providers: [engineProvider({ rows: named, listing: 20, telling: 10 })] }), { editor, model } = page;
      editor.setSelections(parts.slice(0, -1).map((_, index) => model.getPositionAt(parts.slice(0, index + 1).join('').length)).map(({ lineNumber, column }) => new list.Selection(lineNumber, column, lineNumber, column)));
      for (const letter of 'java.ut') { page.type(letter); await page.pass(80); } page.ask(); await page.pass(300); assert.equal(page.state(), 'open'); for (const key of [sign, 'x']) { page.type(key); await page.pass(150); } await page.pass(1500); return model.getValue();
    } finally { clock.release(); }
  };
  assert.equal(await typed(body('|\n        |'), '.'), body('java.util.x\n        java.util.x')); assert.equal(await typed('import |\nimport |\n', '.'), 'import java.util.x\nimport java.util.x\n');
  for (const sign of [';', ')', ' ']) assert.equal(await typed(body('Object a = |'), sign), body(`Object a = java.util${sign}x`));
});

test('a class of an import gets no semicolon, whether the list stood there before its letters or not', real, async () => {
  for (const pause of [0, 1500]) for (const telling of [8, 490]) assert.equal((await typedImport([['java.util.regex.', 160, pause], ['Pa', 160, 600]], { telling })).line, 'import java.util.regex.Pattern|', `pause ${pause}, telling ${telling}`);
});

test('the import of a completed class comes, however soon Enter is pressed', real, async () => {
  // The engine tells of the import with the row alone. The list, which asked for that, closes at Enter, and each letter before it asked anew.
  const { frame, list } = await sources(), missing = [];
  for (const letters of ['Lin', 'LinkedL']) for (const gap of [60, 160]) for (const last of [0, 30, 100, 250, 600]) for (const telling of [8, 100, 200, 300, 500, 900]) {
    const clock = heldClock(); try {
      const engine = engineProvider({ rows, telling, listing: 40, edits: name => name === 'LinkedList' ? [TextEdit.insert(new Position(0, 0), BRINGS)] : undefined }), page = javaEditor(list, frame, 'class Lamp {\n    |\n}\n', [engine], clock.tick); for (const sign of letters) { page.type(sign); await page.pass(gap); } await page.pass(last);
      if (page.state() !== 'open') continue; page.accept(); await page.pass(3000); const text = page.text(); if (text !== `${BRINGS}class Lamp {\n    LinkedList\n}\n`) missing.push([letters, gap, last, telling, text]);
    } finally { clock.release(); }
  }
  assert.deepEqual(missing, []);
  // The next name is completed while the import of the one before is still to come. The window lets the rows of a list go once that is there.
  let both = 0; for (const wait of [0, 150, 300, 500]) for (const telling of [100, 300, 500, 900]) {
    const clock = heldClock(); try {
      const engine = engineProvider({ rows, telling, listing: 40, edits: name => [TextEdit.insert(new Position(0, 0), `import ${name};\n`)] }), page = javaEditor(list, frame, 'class Lamp {\n    |\n}\n', [engine], clock.tick); page.type('Lin'); await page.pass(200); page.accept(); page.type('<'); for (const sign of 'LinkedListe') { page.type(sign); await page.pass(60); } await page.pass(wait);
      // The import that comes in closes a list that stands there then.
      if (page.state() !== 'open') continue; both++; page.accept();
      const isKnown = engine.commands.has(page.ran.at(-1)[1]); await page.pass(3000); const text = page.text(); for (const name of ['LinkedList', 'LinkedListener']) if (!text.includes(`import ${name};`)) missing.push([wait, telling, name]); if (!isKnown) missing.push([wait, telling, 'command']);
    } finally { clock.release(); }
  }
  assert.deepEqual(missing, []); assert.ok(both > 5, `${both}`);
});

test('a completed name that is taken back at once leaves no import behind', real, async () => {
  const { frame, list } = await sources(), START = 'class Lamp {\n    Linked\n}\n'; let late = 0;
  for (const telling of [8, 300, 600, 900]) for (const wait of [0, 60, 200, 800]) for (const goesOn of [false, true]) {
    const clock = heldClock(); try {
      const engine = engineProvider({ rows, telling, listing: 40, edits: () => [TextEdit.insert(new Position(0, 0), BRINGS)] }), page = javaEditor(list, frame, 'class Lamp {\n    |\n}\n', [engine], clock.tick); for (const sign of 'Linked') { page.type(sign); await page.pass(100); } await page.pass(100); assert.equal(page.state(), 'open');
      page.accept(); await page.pass(wait); const isLate = !page.text().startsWith(BRINGS); late += Number(isLate); page.undo(); if (!isLate) while (page.text() !== START && page.steps.length) page.undo(); if (goesOn) page.type(' '); await page.pass(2000); assert.equal(page.text(), goesOn ? START.replace('Linked', 'Linked ') : START, `telling ${telling}, Ctrl+Z after ${wait}`);
    } finally { clock.release(); }
  }
  assert.ok(late > 5, `${late}`);
});

test('at any speed Enter writes the row that is chosen, and that row has the typed letters', real, async () => {
  const cases = [['java.util.concurrent.', 'ato'], ['java.util.concurrent.', 'loc'], ['java.util.', 'reg'], ['java.', 'ut'], ['java.util.regex.', 'Pa'], ['java.util.', 'Lis'], ['java.util.', 'Li']], wrong = [];
  for (const [before, letters] of cases) for (const gap of [40, 160, 260]) for (const pause of [0, 500]) for (const last of [0, 100, 700]) for (const telling of [8, 250, 490]) for (const listing of [30, 190]) {
    const { line, chosen, shown } = await typedImport([[before, gap, pause], [letters, gap, last]], { telling, listing }), typed = `import ${before}${letters}|`; if (shown !== 'open' || !chosen) { if (line !== typed || last === 700) wrong.push([before + letters, gap, pause, last, telling, listing, shown, line]); continue; }
    const wanted = chosen.includes('.') ? `import ${chosen}.|` : `import ${before}${chosen}|`, fits = chosen.includes('.') ? chosen.startsWith(before) && chosen.slice(before.length).includes(letters) : chosen.includes(letters); if (line !== wanted || !fits) wrong.push([before + letters, gap, pause, last, telling, listing, chosen, line]);
  }
  assert.deepEqual(wrong, []);
});
