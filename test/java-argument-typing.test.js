'use strict';

// A row of the list belongs to the word it completes. Behind the bracket of a call another word is typed, and Enter writes that one and leaves
// the call as it is. The rows are ours (completion-list.js) and stand in the list of Code OSS as this build has it, at any speed of the keys.
// The engine here answers as the real one does: one thing after the other, and what was given up as well.

const assert = require('node:assert/strict');
const test = require('node:test');
const { engineProvider, javaEditor, vscode } = require('./helpers/java-engine-list');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();
const { Position, Range, SnippetString, CompletionItem, CompletionItemKind, TextEdit } = vscode, START = 'class Lamp {\n    |\n}\n';

/** What can stand behind each name and a dot, and what elsewhere: [name, kind, arguments, result], with the texts that the engine gives them. */
const MEMBERS = { word: [['charAt', 'Method', '(int index)', 'char'], ['concat', 'Method', '(String str)', 'String'], ['indexOf', 'Method', '(String str)', 'int']], map: [['putAll', 'Method', '(Map<? extends String,? extends Integer> m)', 'void']], Math: [['max', 'Method', '(int a, int b)', 'int']], list: [['contains', 'Method', '(Object o)', 'boolean']], System: [['out', 'Field', '', 'PrintStream']], out: [['println', 'Method', '(String x)', 'void']], String: [['charAt', 'Method', '(int)', 'char']] };
const NAMES = [['String', 'Class'], ['StringBuffer', 'Class'], ['Strange', 'Class'], ['Object', 'Class'], ['System', 'Class'], ['Math', 'Class'], ['Integer', 'Class'], ['index', 'Variable'], ['input', 'Variable'], ['map', 'Variable'], ['word', 'Variable'], ['list', 'Variable']], CREATED = [['ArrayList', 'Constructor'], ['RuntimeException', 'Constructor']];
function rows(text, position) {
  const line = text.split('\n')[position.line].slice(0, position.character), [, sign, typed] = /(\.|::|\bnew )?([\p{L}\p{N}_]*)$/u.exec(line), receiver = /(\w+)(?:\.|::)$/u.exec(line.slice(0, line.length - typed.length))?.[1], start = new Position(position.line, position.character - typed.length), range = () => ({ inserting: new Range(start, position), replacing: new Range(start, position) });
  // Behind new the engine names no class before a letter is typed, and nothing at an empty place.
  const found = sign === 'new ' ? CREATED : receiver ? MEMBERS[receiver] ?? [] : NAMES; if (!typed && !receiver) return [];
  return found.filter(([name]) => name.toLowerCase().startsWith(typed.toLowerCase())).map(([name, kind, given = '', result = ''], index) => Object.assign(new CompletionItem({ label: name, detail: given || undefined, description: result }, CompletionItemKind[kind]), {
    detail: given ? `${receiver}.${name}${given} : ${result}` : undefined, sortText: `99999${9035 + index}`, filterText: kind === 'Constructor' ? name === 'ArrayList' ? 'ArrayList<>(${0})' : `${name}(\${0})` : given ? `${name}${given} : ${result}` : name, insertText: new SnippetString(sign === '::' ? name : kind === 'Constructor' ? name === 'ArrayList' ? 'ArrayList<>(${0})' : `${name}(\${0})` : given ? `${name}(\${0})` : name), range: range(), command: { title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] }
  }));
}
/** How long each answer takes when the engine works off one question after the other. */
function oneByOne() { let free = 0; return cost => () => { const now = Date.now(); free = Math.max(free, now) + cost; return free - now; }; }

/** Keys with so much time between them, then so much time. run: what is looked at then. */
async function typed(signs, gap, pause, run, { listing = 60, telling = 30, start = START, options, ...own } = {}) {
  const { frame, list } = await sources(), clock = heldClock(), queue = oneByOne();
  try { const engine = engineProvider({ rows, listing: queue(listing), telling: queue(telling), ...own }), page = javaEditor(list, frame, start, [engine], clock.tick, options); for (const sign of signs) { page.type(sign); await page.pass(gap); } await page.pass(pause); await run(page, engine); await page.pass(2000); } finally { clock.release(); }
}

test('behind the bracket of a call the list has the argument, and Enter leaves the call', real, async () => {
  const wrong = [];
  for (const gap of [40, 140, 260]) for (const pause of [0, 700]) for (const [before, letters, first] of [['word.concat(', 'Str', 'Strange'], ['map.putAll(', 'ma', 'map'], ['Math.max(', 'in', 'index'], ['list.contains(', 'Obj', 'Object'], ['word.indexOf(', 'Str', 'Strange'], ['Math.max(index, ', 'in', 'index'], ['new ArrayList<', 'Str', 'Strange'], ['new ArrayList<>(', 'li', 'list'], ['new RuntimeException(', 'wor', 'word']]) await typed(before + letters, gap, pause, async page => {
    const line = page.line().trim(), typedLine = line.replace('|', ''); if (page.state() !== 'open') { if (pause) wrong.push([line, 'no list']); return; }
    // The editor may have closed the bracket, and nothing else stands there.
    assert.ok(typedLine.startsWith(before + letters), line); page.accept(); await page.rest(); const after = page.line().trim(); if (after !== `${before}${first}|${typedLine.slice((before + letters).length)}`) wrong.push([line, gap, pause, after]);
  });
  assert.deepEqual(wrong, []);
});

test('no row of a name stays behind a sign that is no part of it', real, async () => {
  for (const gap of [40, 140]) for (const signs of ['word.concat(', 'word.charAt()', 'String::charAt)', 'new ArrayList<>(0', 'new RuntimeException()', 'word.concat(S,', 'Math.max(index, ', 'list ', 'list;']) await typed(signs, gap, 600, page => assert.equal(page.state(), 'hidden', `${signs} ${page.rows()}`));
  // The first letter of the argument is a question of its own.
  await typed('word.concat(St', 140, 600, (_, engine) => assert.deepEqual(engine.asked.map(line => line.trim()), ['w', 'word.', 'word.concat(S']));
});

test('one word asks the engine about one row at most, and the list behind the dot waits for nothing', real, async () => {
  // Every question is worked off, also one that nobody waits for any more. A question about a row takes the engine up to a second at first.
  for (const telling of [60, 700]) await typed('System.out.pri', 140, 0, async (page, engine) => {
    assert.ok(engine.told.length <= 3, `${engine.told}`); let time = 0; while (page.state() !== 'open' && time < 5000) { await page.pass(10); time += 10; } assert.deepEqual(page.rows(), ['println(String x)']); assert.ok(time <= telling, `${telling}: ${time}`);
  }, { telling });
  // A row that every letter changes is asked about not at all, and one that stays chosen once.
  await typed('Strin', 100, 1000, (_, engine) => assert.deepEqual(engine.told, ['String'])); await typed('Stri', 100, 0, (_, engine) => assert.deepEqual(engine.told, []));
  await typed('Str', 100, 1000, async (page, engine) => { assert.deepEqual(engine.told, ['Strange']); page.escape(); });
});

test('the import of a class comes with the answer about its row, however early Enter is', real, async () => {
  const edits = name => [TextEdit.insert(new Position(0, 0), `import far.${name};\n`)];
  for (const [letters, told] of [['Stran', ['Strange']], ['String', ['Strange', 'String']]]) for (const last of [0, 60, 200, 600]) await typed(letters, 140, last, async (page, engine) => {
    page.accept(); let time = 0; while (!page.text().includes('import far.') && time < 9000) { await page.pass(10); time += 10; }
    // Before, each letter gave the question up and asked again, and the import came behind all of them.
    assert.ok(time <= 1450, `${letters} ${last}: ${time}`); assert.deepEqual(engine.told, told);
  }, { telling: 700, edits });
});

test('the import comes also when the next word is typed at once and the engine is still busy with another row', real, async () => {
  // `Strange` is the chosen row for so long that the engine is asked about it, then `String` is, and Enter comes at once. A question about that one
  // that waits for its turn comes behind the question for the next list, and by then the engine has forgotten the row.
  const edits = name => [TextEdit.insert(new Position(0, 0), `import far.${name};\n`)];
  for (const telling of [100, 700]) for (const gap of [40, 90, 140]) await typed('Str', gap, 300 - gap, async (page, engine) => {
    for (const sign of 'ing') { page.type(sign); await page.pass(20); } page.accept(); for (const sign of ' s = lis') { page.type(sign); await page.pass(gap); } await page.pass(4000);
    assert.ok(engine.told.includes('Strange')); assert.equal(page.text().split('\n')[0], 'import far.String;', `${telling} ${gap}`); assert.deepEqual([page.state(), page.rows()], ['open', ['list']]);
  }, { telling, edits });
});

test('a question that is never answered keeps no import back, and other rows for five seconds only', real, async () => {
  const { frame, list } = await sources(), edits = name => [TextEdit.insert(new Position(0, 0), `import far.${name};\n`)];
  for (const isTaken of [true, false]) {
    const clock = heldClock(); let count = 0; try {
      const engine = engineProvider({ rows, listing: 20, telling: () => ++count === 1 ? 1e8 : 30, edits }), page = javaEditor(list, frame, START, [engine], clock.tick); for (const sign of 'Stran') { page.type(sign); await page.pass(100); }
      await page.pass(600); assert.equal(count, 1); for (const sign of ';Integ') { page.type(sign); await page.pass(100); } await page.pass(600); assert.deepEqual([page.rows(), engine.told, count], [['Integer'], [], 1]);
      if (isTaken) { page.accept(); await page.pass(60); assert.ok(page.text().startsWith('import far.Integer;\n')); } else { await page.pass(5000); assert.deepEqual(engine.told, ['Integer']); }
    } finally { clock.release(); }
  }
});

test('the list of the next word stands, also when the import of the last one comes while it is typed', real, async () => {
  const edits = name => name === 'Strange' ? [TextEdit.insert(new Position(0, 0), `import far.${name};\n`)] : undefined; let late = 0;
  for (const gap of [40, 140]) for (const telling of [5, 300, 700, 1200]) for (const [signs, rows] of [[' s = lis', ['list']], [' s = word.con', ['concat(String str)']], [' s = word.', ['charAt(int index)', 'concat(String str)', 'indexOf(String str)']], [' s = ', []]]) await typed('Stran', gap, 0, async (page, engine) => {
    await page.until(() => page.state() === 'open'); page.accept(); for (const sign of signs) { page.type(sign); await page.pass(gap); } late += Number(!page.text().startsWith('import far.')); await page.pass(4000);
    // The import moves the line down, and no key is left then that would ask for the word.
    assert.ok(page.text().startsWith('import far.Strange;\n')); assert.deepEqual([page.state(), page.rows()], [rows.length ? 'open' : 'hidden', rows], `${signs} ${gap} ${telling}`); assert.ok(engine.asked.length < 20);
  }, { telling, edits });
  assert.ok(late > 5, `${late}`);
});

test('letters behind a blank get their list, however late the answer for the blank comes', real, async () => {
  for (const gap of [20, 40, 80, 140]) for (const listing of [30, 100, 300]) await typed('throw new Runt', gap, 1500, page => assert.deepEqual([page.state(), page.rows()], ['open', ['RuntimeException']], `${gap} ${listing}`), { listing, signs: ['.', ' '] });
  // With suggestions as you type switched off the letters ask for none, whatever the blank had asked for.
  for (const listing of [30, 300]) await typed('throw new Runt', 40, 1500, (page, engine) => { assert.equal(page.state(), 'hidden'); assert.ok(!engine.asked.some(line => /new R/u.test(line)), `${engine.asked}`); }, { listing, signs: ['.', ' '], options: { editorOptions: { quickSuggestions: false } } });
});

/** One row of the engine over the letters before the caret, or over more in front of them. */
const over = (position, count, name, kind, given = {}) => Object.assign(new CompletionItem({ label: name, description: given.description ?? '' }, CompletionItemKind[kind]), { sortText: '999999180', filterText: name, insertText: new SnippetString(name), range: { inserting: new Range(new Position(position.line, position.character - count), position), replacing: new Range(new Position(position.line, position.character - count), position) }, command: { title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] } }, given);

test('a word whose rows are other ones at each letter has its list, however late the answer for the first letter comes', real, async () => {
  // Behind a type the engine makes a name of the letters: nString of n, and naString of na.
  const rows = (text, position) => { const letters = /String (\w+)$/u.exec(text.split('\n')[position.line].slice(0, position.character))?.[1]; return letters ? [over(position, letters.length, `${letters}String`, 'Variable')] : []; };
  for (const gap of [20, 40, 140]) for (const listing of [5, 100, 300, 700]) await typed('String na', gap, 3000, page => { assert.deepEqual([page.state(), page.rows()], ['open', ['naString']], `${gap} ${listing}`); }, { listing, rows });
});

test('a package is written with its dot, however late the list comes', real, async () => {
  const rows = (text, position) => { const written = /[\w.]*$/u.exec(text.split('\n')[position.line].slice(0, position.character))[0]; return ['java.util.regex', 'java.util.logging'].filter(name => written && name.startsWith(written)).map(name => over(position, written.length, name, 'Module', { detail: `(package) ${name}`, description: '(package)' })); };
  for (const gap of [40, 140]) for (const listing of [5, 200, 500]) for (const [code, after] of [['|', 'java.util.regex.|'], ['|;', 'java.util.regex.|;'], ['|.Pattern p;', 'java.util.regex|.Pattern p;']]) await typed('java.util.re', gap, 2500, async page => { assert.equal(page.state(), 'open'); page.accept(); await page.rest(); assert.equal(page.line().trim(), after, `${gap} ${listing}`); }, { listing, rows, start: START.replace('|', code) });
});

test('a completed word takes the semicolon and the brackets behind it, and nothing more, however late the list comes', real, async () => {
  const words = ['return', 'break', 'while', 'new', 'if'], keywords = (text, position) => {
    const line = text.split('\n')[position.line], typedWord = /\w*$/u.exec(line.slice(0, position.character))[0], start = new Position(position.line, position.character - typedWord.length), end = new Position(position.line, position.character + /^\w*/u.exec(line.slice(position.character))[0].length);
    return words.filter(word => word.startsWith(typedWord)).map((word, index) => Object.assign(new CompletionItem(word, CompletionItemKind.Keyword), { sortText: `99999${9000 + index}`, filterText: word, insertText: new SnippetString(word), range: { inserting: new Range(start, position), replacing: new Range(start, end) }, command: { title: '', command: 'java.completion.onDidSelect', arguments: ['2', '0'] } }));
  };
  for (const [code, signs, after] of [['|;', 'ret', 'return;|'], ['|; go();', 'ret', 'return;| go();'], ['for (;;) { |; }', 'bre', 'for (;;) { break;| }'], ['|() go();', 'whi', 'while (|) go();'], ['use(| go());', 'ne', 'use(new |go());']]) for (const listing of [5, 200, 500]) for (const isTab of [false, true])
    await typed(signs, 60, 900, async page => { assert.equal(page.state(), 'open'); page.accept(isTab); await page.rest(); assert.equal(page.line().trim(), after, `${code} ${listing} ${isTab ? 'Tab' : 'Enter'}`); }, { listing, rows: keywords, start: `class Lamp {\n    void go() {\n        ${code}\n    }\n}\n` });
});
