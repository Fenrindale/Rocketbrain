'use strict';

// Typing on behind the completion of an anonymous class (src/java/anonymous-class.js). The original has written the methods before the next
// key counts; here the engine answers a few tenths of a second later. Whenever a key comes, its letter stands beside the letters before it, the
// caret stays where the key has put it, and nothing of the user is chosen or replaced. The window, the text, the list and our two sides are the real
// ones (helpers/two-sided-editor.js); the engine is played, with the answers that Eclipse JDT 1.63 gave for such texts.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerAnonymousClass, writeAnonymous } = require('../src/java/anonymous-class');
const { jdtCommand, runOriginalCompletionCommand } = require('../src/java/jdt-completion-acceptance');
const helper = require('./helpers/java-engine-list');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();
const { Position, Range, SnippetString, CompletionItem, CompletionItemKind } = helper.vscode, later = time => new Promise(done => { setTimeout(done, time); });

/** The types of the engine: the types behind their name, what they lack, and the package. */
const TYPES = { Runnable: ['', 'public void run()', 'java.lang'], Comparator: ['<String>', 'public int compare(String o1, String o2)', 'java.util'] };
const IMPORT = 'import java.util.Comparator;\n\n', around = (code, head = '') => `package demo;\n\n${head}class Lamp {\n    void glow() {\n        ${code}\n        int below = 1;\n        int last = 2;\n    }\n}\n`;
const rows = (text, position) => {
  const line = text.split('\n')[position.line].slice(0, position.character), typed = /\bnew (\w+)$/u.exec(line)?.[1], from = typed && new Position(position.line, position.character - typed.length), range = from && { inserting: new Range(from, position), replacing: new Range(from, position) };
  return Object.entries(TYPES).filter(([name]) => typed && name.startsWith(typed)).map(([name, [types, , home]]) => Object.assign(new CompletionItem({ label: name, description: home }, CompletionItemKind.Interface), { detail: `${home}.${name}`, sortText: '999998684', filterText: name, insertText: new SnippetString(`${name}${types}() {\n\t\${0}\n};`), range, command: { title: '', command: 'java.completion.onDidSelect', arguments: ['1', '0'] } }));
};
/**
 * The engine as it is: it has the text that the extension told it, answers for that, and takes its time. A statement without its semicolon hides
 * the class behind it, and so does a call in the braces that has none. Its methods go before the first member that it recognizes.
 */
function engineOf(page, { asking, asked }) {
  const read = ({ range: { start } }) => {
    const text = page.document.getText(), at = page.document.offsetAt(start), before = text.slice(0, at), head = /new (\w+)(?:<\w+>)?\(\) \{\s*$/u.exec(before), type = head && TYPES[head[1]]; if (!type) return { text };
    const rest = text.slice(at), inside = /^([\s\S]*?)\n {8}\}/u.exec(rest)?.[1] ?? '', isSeen = /^[\s\S]*?\n {8}\};/u.test(rest) && !/\w\([^()]*\)\s*$/u.test(inside); return { text, at, type, isSeen, isKnown: type[2] === 'java.lang' || text.includes(IMPORT), inside };
  };
  return { async request(method, params) {
    const { text, at, type, isSeen, isKnown, inside } = read(params.context?.range ? params.context : params), of = ['clone', 'equals', 'toString'].map(name => ({ name, parameters: [], unimplemented: false, declaringClass: 'java.lang.Object' })); asked.push(method); await later(asking);
    if (method === 'java/listOverridableMethods') return !type || !isSeen ? { type: 'demo.Lamp', methods: [{ name: 'dim', parameters: [], unimplemented: true, declaringClass: 'demo.Light' }] } : { type: 'demo.Lamp$1', methods: isKnown ? [...of, { name: /(\w+)\(/u.exec(type[1])[1], parameters: type[0] ? ['T', 'T'] : [], unimplemented: true, declaringClass: `${type[2]}.X` }] : of };
    assert.equal(method, 'java/addOverridableMethods'); if (!type || !isSeen) return { changes: { [page.document.uri]: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: '// for the class around it\n' }] } };
    const member = /^\s*(?=int \w|\w+\()/u.exec(inside)?.[0], place = at + (member?.length ?? 0), rowsBefore = text.slice(0, place).split('\n'), block = `@Override\n            ${type[1]} {\n${type[0] ? '                return 0;\n' : ''}            }`;
    return { changes: { [page.document.uri]: [{ range: { start: { line: 0, character: 0 }, end: { line: rowsBefore.length - 1, character: rowsBefore.at(-1).length } }, newText: `${text.slice(0, place)}${member === undefined ? `\n\n            ${block}` : `${block}\n\n            `}` }] } };
  } };
}
/**
 * `Runnable r = new Runn`, Enter, and the keys: [time behind Enter, key, does]. A letter is typed; does: what a key does that is neither a
 * letter nor an arrow. watch looks at the page every 5 ms, pressed right behind each key.
 */
async function completed(keys, { name = 'Runnable', asking = 40, isEnded = false, lag = 8, commandDelay = 0, watch = () => {}, pressed = () => {}, head = name === 'Comparator' ? IMPORT : '' } = {}) {
  const { frame, list } = await sources(), clock = heldClock(), asked = [];
  try {
    const provider = helper.engineProvider({ rows, telling: 20 }), [types] = TYPES[name], page = twoSides({ list, frame, clock }, around(isEnded ? '|;' : '|', head), { providers: [provider], lag }), pass = async time => { for (; time > 0; time -= 5) { await page.pass(5); watch(page); } };
    registerAnonymousClass(page.vscode, { java: { projectFiles: engineOf(page, { asking, asked }) } }); page.vscode.commands.registerCommand('java.completion.onDidSelect', () => {}); page.vscode.commands.registerCommand(jdtCommand, original => runOriginalCompletionCommand(page.vscode, original));
    for (const sign of `${name}${types} r = new ${name.slice(0, 4)}`) { page.type(sign); await page.pass(60); } await page.pass(400); assert.deepEqual([page.state(), page.rows().length], ['open', 1]); const before = page.text();
    page.accept(); const run = page.ran.map(([, id]) => provider.commands.get(id)).map(async ({ command, arguments: given }) => {
      if (commandDelay) await later(commandDelay);
      return page.run(command, ...given);
    }); assert.equal(run.length, 1); let time = 0;
    for (const [when, key, does] of keys) { await pass(when - time); time = when; if (does) page.press(key, { does: () => does(page) }); else if (key.length === 1 && key !== '\n') page.press(key, { does: () => page.type(key) }); else if (key === '\n') page.press('Enter', { does: () => page.type('\n') }); else page.press(key); pressed(page, key); }
    await pass(7000); await Promise.all(run); return { text: page.text(), shown: page.shown(), page, before, asked };
  } finally { clock.release(); }
}
const typing = (letters, from, gap) => [...letters].map((sign, index) => [from + index * gap, sign]);
const filled = (name, body, end = '') => around(`${name}${TYPES[name][0]} r = new ${name}${TYPES[name][0]}() {\n            @Override\n            ${TYPES[name][1]} {\n${body}\n            }\n        }${end}`, name === 'Comparator' ? IMPORT : '');

test('Enter leaves the suffix and its arguments together; Tab takes the arguments into the anonymous class', real, async () => {
  const { frame, list } = await sources();
  for (const suffix of ['', 'ge', 'xyz']) for (const tab of [false, true]) for (const shared of [false, true]) {
    const clock = heldClock();
    try {
      const args = '(size(")") + 3)', marked = around(`Gauge g = new Gau|${suffix}${args};`);
      const provider = helper.engineProvider({ rows: (_, position) => {
        const start = new Position(position.line, position.character - 3);
        const through = count => new Range(start, new Position(position.line, position.character + count));
        const range = shared ? { inserting: through(args.length), replacing: through(suffix.length + args.length) } : new Range(start, position);
        return [Object.assign(new CompletionItem({ label: 'Gauge' }, CompletionItemKind.Constructor), {
          detail: 'demo.Gauge', sortText: '999998684', filterText: 'Gauge', range,
          insertText: new SnippetString('Gauge(${1:size}) {\n\t${0}\n}')
        })];
      } });
      const page = helper.javaEditor(list, frame, marked, [provider], clock.tick, { editorOptions: { tabSize: 4 } });
      page.ask(); await page.pass(600);
      assert.equal(page.state(), 'open');
      page.accept(tab); await page.pass(100);
      const insert = suffix && !tab;
      assert.equal(page.text(), around(`Gauge g = new Gauge${insert ? '()' : args} {\n            \n        }${insert ? suffix + args : ''};`));
      page.undo(); await page.pass(50);
      assert.equal(page.text(), marked.replace('|', ''));
    } finally { clock.release(); }
  }
});

test('letters typed right behind the completion stand together in the first method, as in the original', real, async () => {
  const letters = 'int k = 5;';
  for (const [name, asking, gap, isEnded] of [['Runnable', 25, 40, false], ['Runnable', 90, 95, true], ['Comparator', 25, 95, true], ['Comparator', 90, 40, false]]) for (const from of [0, 5, 20, 45, 60, 85, 110, 130, 150, 165, 180, 195, 210, 225, 240, 260, 300, 420]) {
    const what = `${name}, asking ${asking}, a letter every ${gap} ms from ${from}, ${isEnded}`, { shown } = await completed(typing(letters, from, gap), { name, asking, isEnded });
    assert.equal(shown, filled(name, `                ${letters}|`, isEnded ? ';' : ''), what);
  }
});

test('a call, a bracket that is still open and a second line go into the method as well', real, async () => {
  for (const [letters, lines] of [['go();', ['go();']], ['// a', ['// a']], ['String a = "b";', ['String a = "b";']], ['go();\nint k = 5;', ['go();', 'int k = 5;']]]) for (const from of [20, 110, 180, 240]) {
    const { shown } = await completed(typing(letters, from, 60)), rowsOf = lines.map(line => `                ${line}`).join('\n'); assert.equal(shown, filled('Runnable', `${rowsOf}|`), `${letters} from ${from}`);
  }
});

test('a bracket or a quote that the editor closed is typed over once the methods stand around it', real, async () => {
  for (const letters of ["char c = 'x';", 'if (k) { go(); }', "a = 'b'"]) for (let from = 60; from <= 330; from += 15) {
    const { shown } = await completed(typing(letters, from, 45), { asking: 60 }); assert.equal(shown, filled('Runnable', `                ${letters}|`), `${letters} from ${from}`);
  }
});

test('an import that comes between the letters, and brackets that are open then, cost the class no methods', real, async () => {
  const bring = page => { const { lineNumber, column } = page.model.getPositionAt(page.text().indexOf('class Lamp')); page.editor.pushUndoStop(); page.editor.executeEdits('import', [{ range: { startLineNumber: lineNumber, startColumn: column, endLineNumber: lineNumber, endColumn: column }, text: IMPORT }]); page.editor.pushUndoStop(); };
  for (const isEnded of [false, true]) for (let when = 105; when <= 800; when += 30) {
    const letters = 'if (k) { go(o1, o2); }', keys = [...typing(letters, 60, 40), [when, 'import', bring]].sort((a, b) => a[0] - b[0]), { shown } = await completed(keys, { name: 'Comparator', head: '', isEnded }); assert.equal(shown, filled('Comparator', `                ${letters}|`, isEnded ? ';' : ''), `import at ${when}, ${isEnded}`);
  }
});

test('the methods wait for a letter that is being composed, however long it stands there', real, async () => {
  const composing = isIn => page => { page.editor.inComposition = isIn; };
  // A word that ends in such a letter, and somebody who thinks about it; then a blank and the next word, or nothing more.
  for (const [ends, more] of [[400, ' c'], [6500, ' c'], [6500, '']]) {
    let before; const { shown } = await completed([[120, 'begins', composing(true)], ...typing('// ab', 130, 40), [ends - 20, 'looks', page => { before = page.shown(); }], [ends, 'ends', composing(false)], ...typing(more, ends + 20, 40)]);
    assert.equal(before, around('Runnable r = new Runnable() {\n            // ab|\n        }'), 'nothing moves under the letter'); assert.equal(shown, filled('Runnable', `                // ab${more}|`), `${ends}`);
  }
});

test('who begins a member of the class writes it alone, and letters that come late stay in the class', real, async () => {
  for (const from of [5, 60, 110]) {
    const { shown } = await completed(typing('public int a;', from, 40), { asking: 400 }); assert.equal(shown, around('Runnable r = new Runnable() {\n            public int a;|\n        }'), `from ${from}`);
  }
  // An engine that is still reading the project answers after seconds.
  const { shown } = await completed(typing('int k = 5;', 1300, 60), { asking: 2000 }); assert.equal(shown, around('Runnable r = new Runnable() {\n            int k = 5;|\n        }'));
});

test('who goes on below the class at once gets the methods as well', real, async () => {
  for (const asking of [15, 90]) for (const gap of [40, 110]) for (let first = 10; first <= 250; first += 20) {
    const what = `asking ${asking}, first key ${first}, gap ${gap}`, { shown } = await completed([[first, 'ArrowDown'], [first + 12, 'ArrowDown'], ...typing('one = two; ', first + 40, gap)], { asking }), at = shown.indexOf('one = two; |'); assert.ok(at >= 0, `${what}: ${shown}`);
    assert.equal(shown.replace('one = two; |', ''), filled('Runnable', '                '), what);
  }
});

/** The text behind the caret, without the semicolon that only the engine reads. */
const behind = shown => shown.slice(shown.indexOf('|')).replace(/\};/gu, '}');
test('a caret already below the new class when the command arrives stays below its methods', real, async () => {
  for (const name of ['Comparator', 'Runnable']) {
    let moved;
    const { shown } = await completed([[0, 'ArrowDown'], [5, 'ArrowDown']], { name, commandDelay: 45, pressed: page => { moved = behind(page.shown()); } });
    assert.equal(behind(shown), moved);
    assert.equal(shown.replace('|', ''), filled(name, name === 'Comparator' ? '                return 0;' : '                '));
    const undone = await completed([[0, 'Undo', page => page.undo()]], { name, commandDelay: 45 });
    assert.equal(undone.text, undone.before);
  }
});
test('the caret stays where the arrow keys have put it, and what is typed there replaces nothing', real, async () => {
  for (const asking of [25, 70]) for (let first = 20; first <= 330; first += asking === 25 ? 10 : 25) for (const gap of [12, 26]) {
    const what = `asking ${asking}, first key ${first}, gap ${gap}`; let kept;
    const { text } = await completed([[first, 'ArrowDown'], [first + gap, 'ArrowDown'], ...typing('x();', first + gap + 900, 50)], { name: 'Comparator', asking,
      pressed(page, key) { kept = key === 'ArrowDown' ? behind(page.shown()) : undefined; }, watch(page) { if (kept !== undefined) assert.equal(behind(page.shown()), kept, what); } });
    assert.equal(text.split('x();').length, 2, what); assert.equal(text.replace('x();', ''), filled('Comparator', '                return 0;'), what);
  }
});

test('a caret that the keys have put beside a brace stays there as well', real, async () => {
  // Behind the opening brace the methods come after the caret, and the semicolon for the engine can be there or gone.
  const plain = shown => behind(shown).replace(/^\|;/u, '|').replace(/^\|\n[^]*?\n {8}\}/u, '|\n        }');
  for (const keys of [['ArrowDown', 'ArrowLeft'], ['ArrowUp', 'End']]) for (let first = 20; first <= 120; first += 10) {
    let kept; const { shown } = await completed(keys.map((key, index) => [first + index * 15, key]), { name: 'Comparator', asking: 70, pressed(page) { kept = plain(page.shown()); } }); assert.equal(plain(shown), kept, `${keys.join(', ')} from ${first}`);
  }
});

test('a Ctrl+Z at any moment leaves nothing chosen but the result of the method itself', real, async () => {
  let taken = 0; for (const asking of [25, 70]) for (let when = 10; when <= 330; when += asking === 25 ? 5 : 20) {
    const what = `asking ${asking}, Ctrl+Z at ${when}`; let isPressed = false, before; const undo = page => { before = page.text(); page.undo(); taken += Number(/@Override/u.test(before) && !/@Override/u.test(page.text())); };
    const { text } = await completed([[when, 'z', undo], [when + 300, 'x']], { name: 'Comparator', asking, pressed(_, key) { isPressed = key === 'z'; }, watch(page) { const [, chosen = ''] = /«([\s\S]*)»/u.exec(page.shown()) ?? []; if (isPressed) assert.ok(!chosen || chosen === 'return 0;', `${what}: ${page.shown()}`); } });
    // The letter is one more in the code; nothing of the lines below is gone.
    assert.match(text, /\n {8}int below = 1;\n {8}int last = 2;\n/u, what); assert.equal(text.split('x').length, 2, what);
  }
  assert.ok(taken > 5, 'the methods were taken back several times');
});
