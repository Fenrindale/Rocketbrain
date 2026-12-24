'use strict';

// Surround With (Ctrl+Alt+T): which rows a place of Java and of SQL gets, what each row writes, and how the editor is led through the popup
// at the caret. The code that is surrounded here is made up for these tests.

const assert = require('node:assert/strict');
const test = require('node:test');
const { surroundOf } = require('../src/java/command-completion');
const { JAVA_LABELS, javaForm, javaPlace, javaRows } = require('../src/java/surround-forms');
const { plainName } = require('../src/db/sql-names');
const { SQL_LABELS, sqlForm, sqlPlace } = require('../src/db/surround-forms');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
const { foldForm, registerDesktopSurround, surroundRows } = require('../src/desktop-surround-selection');
const { registerLiveTemplates } = require('../src/live-templates');
const { Position, Range, fakeDocument, fakeVscode } = require('./helpers/fake-document');

const SHELF = `class Shelf {
    int load;

    Shelf() { this(2); }
    Shelf(int start) { load = start; }

    int stack(int boxes, String tag, java.util.List<String> names) {
        tag.strip();
        load++;
        int rest = boxes % 4;
        boolean full = boxes > 9;
        String shown = tag + boxes;
        shown.length();
        int left = 1, right = 2;
        Object kept = names;
        if (tag.isBlank()) load--;

        return load + rest + left + right;
    }
}
`;
const AROUND = ['if', 'ifElse', 'while', 'doWhile', 'for', 'tryCatch', 'tryFinally', 'tryCatchFinally', 'synchronized', 'runnable', 'braces'];
const STORE = `select code, weight + 1 from parcel where weight > 5;
select code from parcel where code in (select code from depot);
select 'left' from depot;
`;

/** A text after a row wrote into it, with | at the caret or [[ and ]] around what is selected. */
function written(text, { edits, select: [from, to] }) {
  let after = text; for (const [start, end, words] of [...edits].sort((a, b) => b[0] - a[0])) after = after.slice(0, start) + words + after.slice(end);
  return after.slice(0, from) + (from === to ? '|' : `[[${after.slice(from, to)}]]`) + after.slice(to);
}
/** The lines that are new in a text: those between the lines that stayed at its start and at its end. */
function fresh(before, after, eol = '\n') {
  const old = before.split(eol), now = after.split(eol); let head = 0, tail = 0;
  while (head < old.length && old[head] === now[head]) head++;
  while (tail < old.length - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  return now.slice(head, now.length - tail);
}
/** The two ends of a piece of code in a text. */
function span(text, code, nth = 1) { let at = -1; for (; nth; nth--) at = text.indexOf(code, at + 1); assert.ok(at >= 0, `${code} stands in the text`); return [at, at + code.length]; }
const javaAt = (text, code, nth) => javaPlace(text, ...span(text, code, nth)), labels = (place, type) => javaRows(place, type).map(id => JAVA_LABELS[id]);
/** The new lines of a Java text after a row. */
const java = (text, place, id, step) => fresh(text, written(text, javaForm(text, place, id, { step })));

test('one statement gets the eleven rows and each writes its form around it', () => {
  const place = javaAt(SHELF, 'tag.strip();');
  assert.deepEqual(place, { kind: 'statements', start: SHELF.indexOf('tag.strip();'), end: SHELF.indexOf('tag.strip();') + 12 });
  assert.deepEqual(labels(place), ['if', 'if / else', 'while', 'do / while', 'for', 'try / catch', 'try / finally', 'try / catch / finally', 'synchronized', 'Runnable', '{ }']);
  const caught = ['        try {', '            tag.strip();', '        } catch (Exception e) {', '            [[throw new RuntimeException(e);]]'];
  assert.deepEqual(Object.fromEntries(AROUND.map(id => [id, java(SHELF, place, id)])), {
    if: ['        if (|) {', '            tag.strip();', '        }'],
    ifElse: ['        if (|) {', '            tag.strip();', '        } else {', '        }'],
    while: ['        while ([[true]]) {', '            tag.strip();', '        }'],
    doWhile: ['        do {', '            tag.strip();', '        } while ([[true]]);'],
    for: ['        for (|) {', '            tag.strip();', '        }'],
    tryCatch: [...caught, '        }'],
    tryFinally: ['        try {', '            tag.strip();', '        } finally {', '            |', '        }'],
    tryCatchFinally: [...caught, '        } finally {', '        }'],
    synchronized: ['        synchronized (|) {', '            tag.strip();', '        }'],
    runnable: ['    int stack(int boxes, final String tag, java.util.List<String> names) {', '        Runnable [[runnable]] = new Runnable() {', '            public void run() {', '                tag.strip();', '            }', '        };'],
    braces: ['        {', '            tag.strip();', '        }|'],
  });
  assert.equal(javaForm(SHELF, place, 'runnable').isNamed, true, 'the name of the Runnable is still to be chosen');
  assert.equal(javaForm(SHELF, place, 'if').isNamed, false);
});

test('with only the caret the code of the line is taken, and nothing on an empty line', () => {
  const at = SHELF.indexOf('tag.strip();'), place = javaAt(SHELF, 'tag.strip();');
  for (const caret of [at + 5, at, at + 12, at - 3]) assert.deepEqual(javaPlace(SHELF, caret, caret), place);
  const empty = SHELF.indexOf('\n\n        return') + 1;
  assert.equal(javaPlace(SHELF, empty, empty), undefined);
  assert.equal(javaPlace(SHELF, at - 8, at - 2), undefined, 'blanks alone are no code');
  assert.deepEqual(javaPlace(SHELF, at - 4, at + 14), place, 'the blanks around a selection stay outside');
});

test('several statements go into the new one together', () => {
  const place = javaAt(SHELF, 'tag.strip();\n        load++;');
  assert.equal(place.kind, 'statements'); assert.equal(labels(place).length, 11);
  assert.deepEqual(java(SHELF, place, 'while'), ['        while ([[true]]) {', '            tag.strip();', '            load++;', '        }']);
  assert.deepEqual(java(SHELF, place, 'runnable').slice(1), ['        Runnable [[runnable]] = new Runnable() {', '            public void run() {', '                tag.strip();', '                load++;', '            }', '        };']);
  assert.deepEqual(java(SHELF, place, 'braces'), ['        {', '            tag.strip();', '            load++;', '        }|']);
});

test('a declaration that is read below stays in front, with a value only where the new statement may skip its code', () => {
  const place = javaAt(SHELF, 'int rest = boxes % 4;');
  assert.deepEqual(place.split, { start: SHELF.indexOf('rest'), end: SHELF.indexOf('rest') + 4 });
  const made = Object.fromEntries(AROUND.map(id => [id, java(SHELF, place, id)]));
  for (const id of ['if', 'while', 'for', 'tryCatch', 'tryCatchFinally']) assert.equal(made[id][0], '        int rest = 0;', id);
  for (const id of ['ifElse', 'doWhile', 'tryFinally', 'synchronized', 'braces']) assert.equal(made[id][0], '        int rest;', id);
  assert.deepEqual(made.for, ['        int rest = 0;', '        for (|) {', '            rest = boxes % 4;', '        }']);
  assert.deepEqual(made.ifElse, ['        int rest;', '        if (|) {', '            rest = boxes % 4;', '        } else {', '        }']);
  assert.deepEqual(made.doWhile, ['        int rest;', '        do {', '            rest = boxes % 4;', '        } while ([[true]]);']);
  assert.deepEqual(made.tryFinally, ['        int rest;', '        try {', '            rest = boxes % 4;', '        } finally {', '            |', '        }']);
  assert.deepEqual(made.synchronized, ['        int rest;', '        synchronized (|) {', '            rest = boxes % 4;', '        }']);
  assert.deepEqual(made.braces, ['        int rest;', '        {', '            rest = boxes % 4;', '        }|']);
  // An object keeps the declaration, and reads the parameter as a final one.
  assert.deepEqual([made.runnable[0], ...made.runnable.slice(-5)], ['    int stack(final int boxes, String tag, java.util.List<String> names) {', '        Runnable [[runnable]] = new Runnable() {', '            public void run() {', '                int rest = boxes % 4;', '            }', '        };']);

  // More statements behind it go along.
  const more = javaAt(SHELF, 'int rest = boxes % 4;\n        boolean full = boxes > 9;');
  assert.deepEqual(java(SHELF, more, 'tryCatch').slice(0, 4), ['        int rest = 0;', '        try {', '            rest = boxes % 4;', '            boolean full = boxes > 9;']);
  assert.deepEqual(java(SHELF, more, 'braces'), ['        int rest;', '        {', '            rest = boxes % 4;', '            boolean full = boxes > 9;', '        }|']);
});

test('a declaration that only the chosen code reads stays whole', () => {
  const alone = javaAt(SHELF, 'boolean full = boxes > 9;'), pair = javaAt(SHELF, 'String shown = tag + boxes;\n        shown.length();');
  assert.equal(alone.isWhole, true); assert.equal(pair.isWhole, true);
  assert.deepEqual(java(SHELF, alone, 'if'), ['        if (|) {', '            boolean full = boxes > 9;', '        }']);
  assert.deepEqual(java(SHELF, pair, 'tryCatch'), ['        try {', '            String shown = tag + boxes;', '            shown.length();', '        } catch (Exception e) {', '            [[throw new RuntimeException(e);]]', '        }']);
  assert.deepEqual(java(SHELF, pair, 'doWhile'), ['        do {', '            String shown = tag + boxes;', '            shown.length();', '        } while ([[true]]);']);
  assert.deepEqual(java(SHELF, pair, 'tryFinally'), ['        try {', '            String shown = tag + boxes;', '            shown.length();', '        } finally {', '            |', '        }']);
  assert.deepEqual(java(SHELF, pair, 'braces'), ['        {', '            String shown = tag + boxes;', '            shown.length();', '        }|']);
});

test('a comment that is chosen with statements goes where they go', () => {
  const noted = SHELF.replace('tag.strip();', '// trimmed twice\n        tag.strip(); // once').replace('load++;', '/* one more */ load++;').replace('int rest = boxes % 4;', '// what is left\n        int rest = boxes % 4; /* below four */');
  const strip = noted.indexOf('tag.strip();'), behind = javaPlace(noted, strip + 3, strip + 3);
  assert.deepEqual([behind.kind, noted.slice(behind.start, behind.end)], ['statements', 'tag.strip(); // once'], 'with only the caret the whole line is the code');
  assert.deepEqual(java(noted, behind, 'if'), ['        if (|) {', '            tag.strip(); // once', '        }']);
  assert.deepEqual(java(noted, behind, 'doWhile'), ['        do {', '            tag.strip(); // once', '        } while ([[true]]);']);
  const three = javaAt(noted, '// trimmed twice\n        tag.strip(); // once\n        /* one more */ load++;');
  assert.deepEqual(java(noted, three, 'braces'), ['        {', '            // trimmed twice', '            tag.strip(); // once', '            /* one more */ load++;', '        }|']);
  assert.deepEqual(java(noted, javaAt(noted, '/* one more */ load++;'), 'synchronized'), ['        synchronized (|) {', '            /* one more */ load++;', '        }']);
  // The comment in front of a declaration that moves out stays in front of it.
  const rest = javaAt(noted, '// what is left\n        int rest = boxes % 4; /* below four */');
  assert.equal(noted.slice(rest.start, rest.end), 'int rest = boxes % 4; /* below four */');
  assert.deepEqual(java(noted, rest, 'while'), ['        int rest = 0;', '        while ([[true]]) {', '            rest = boxes % 4; /* below four */', '        }']);
  assert.deepEqual(java(noted, rest, 'tryFinally'), ['        int rest;', '        try {', '            rest = boxes % 4; /* below four */', '        } finally {', '            |', '        }']);
  // A comment alone, a part of one, and an expression with one are no statements.
  for (const code of ['// trimmed twice', 'twice\n        tag.strip();', 'tag.strip(); // on', 'boxes > 9', 'more */ load++;']) assert.equal(javaAt(noted, code).kind === 'statements', false, code);
  const within = noted.indexOf('trimmed'); assert.equal(javaPlace(noted, within, within).kind, 'lines');
  assert.equal(javaAt(noted.replace('boxes > 9', 'boxes > 9 /* many */'), 'boxes > 9 /* many */').kind, 'lines');
});

test('code that no statement can go around gets no such rows', () => {
  for (const code of ['load++;\n        int rest = boxes % 4;', 'int left = 1, right = 2;', 'this(2);', 'tag.strip();\n        load', 'stri', 'Object', 'int load;', 'stack', 'Shelf(int start) { load = start; }']) {
    const place = javaAt(SHELF, code); assert.equal(place.kind, 'lines', code); assert.deepEqual(javaRows(place, 'int'), [], code);
  }
  // A text that can't be read as Java is still lines of text.
  assert.equal(javaPlace('class {{{ (', 6, 9).kind, 'lines');
});

/** A method with some code in it, eight blanks deep, and the place in it that is chosen between [[ and ]], or the line with the "|". */
const METHOD = code => `class Crate {\n    int size;\n\n    void fill(boolean ready, int count, Object item) {\n        ${code.replaceAll('\n', '\n        ')}\n    }\n\n    void send() { }\n    void stop() { }\n}\n`;
function inMethod(marked) {
  const source = METHOD(marked), open = source.indexOf('[['), from = open < 0 ? source.indexOf('|') : open, text = open < 0 ? source.replace('|', '') : source.replace('[[', '').replace(']]', '');
  return { text, place: javaPlace(text, from, open < 0 ? from : source.indexOf(']]') - 2) };
}
/** The code of that method after a row. Its first lines have the blanks of the method no more. */
function around(marked, id, step) { const { text, place } = inMethod(marked), after = written(text, javaForm(text, place, id, { step })); return after.slice(after.indexOf(') {\n        ') + 12, after.indexOf('\n    }\n\n    void send()')).replaceAll('\n        ', '\n'); }

test('an else stays with its own if, and a Runnable gets a block where no variable can be declared', () => {
  // A new if in front of the else would take it: the branch gets braces.
  assert.equal(around('if (ready)\n    se|nd();\nelse\n    stop();', 'if'), 'if (ready) {\n    if (|) {\n        send();\n    }\n} else\n    stop();');
  assert.equal(around('if (ready) [[send();]] else stop();', 'if'), 'if (ready) {\n    if (|) {\n        send();\n    }\n} else stop();');
  // The else of an if further out is as near to it. It stands where it stood, because it isn't the one of the loop.
  assert.equal(around('if (ready)\n    while (count > 0)\n        se|nd();\nelse\n    stop();', 'if'), 'if (ready)\n    while (count > 0) {\n        if (|) {\n            send();\n        }\n    }\nelse\n    stop();');
  for (const loop of ['while (count > 0)', 'for (int turn = 0; turn < 3; turn++)', 'again:']) assert.equal(around(`if (ready) ${loop} [[send();]] else stop();`, 'if'), `if (ready) ${loop} {\n    if (|) {\n        send();\n    }\n} else stop();`);
  assert.equal(around('if (ready)\n    stop();\nelse if (count > 3)\n    se|nd();\nelse\n    stop();', 'if'), 'if (ready)\n    stop();\nelse if (count > 3) {\n    if (|) {\n        send();\n    }\n} else\n    stop();');
  // Comments stay where they were, and several lines of a statement keep their distance.
  assert.equal(around('if (ready) // in time\n    [[send();]] // once\nelse\n    stop();', 'if'), 'if (ready) { // in time\n    if (|) {\n        send();\n    }\n} // once\nelse\n    stop();');
  assert.equal(around('if (ready) [[size = Math.max(size,\n        count);]]\nelse stop();', 'if'), 'if (ready) {\n    if (|) {\n        size = Math.max(size,\n                count);\n    }\n} else stop();');
  // Without an else behind it, and around code that has its own, the new statement stands alone as before.
  assert.equal(around('if (ready)\n    se|nd();', 'if'), 'if (ready)\n    if (|) {\n        send();\n    }');
  assert.equal(around('if (ready)\n    se|nd();\nelse\n    stop();', 'ifElse'), 'if (ready)\n    if (|) {\n        send();\n    } else {\n    }\nelse\n    stop();');
  for (const id of ['while', 'doWhile', 'for', 'tryCatch', 'tryFinally', 'tryCatchFinally', 'synchronized', 'braces']) assert.match(around('if (ready)\n    se|nd();\nelse\n    stop();', id), /^if \(ready\)\n {4}[^\n]+\n {8}send\(\);\n[^]*\nelse\n {4}stop\(\);$/u, id);
  assert.equal(around('if (ready) {\n    se|nd();\n} else {\n    stop();\n}', 'if'), 'if (ready) {\n    if (|) {\n        send();\n    }\n} else {\n    stop();\n}');

  const runnable = (deep, code) => ['Runnable [[runnable]] = new Runnable() {', '    public void run() {', `        ${code}`, '    }', '};'].map(line => deep + line).join('\n');
  assert.equal(around('while (size > 3)\n    si|ze--;', 'runnable'), `while (size > 3) {\n${runnable('    ', 'size--;')}\n}`);
  assert.equal(around('if (ready) send();\nelse [[stop();]]', 'runnable'), `if (ready) send();\nelse {\n${runnable('    ', 'stop();')}\n}`);
  assert.equal(around('if (ready)\n    se|nd();\nelse\n    stop();', 'runnable'), `if (ready) {\n${runnable('    ', 'send();')}\n} else\n    stop();`);
  assert.equal(around('do\n    si|ze++;\nwhile (size < 9);', 'runnable'), `do {\n${runnable('    ', 'size++;')}\n} while (size < 9);`);
  assert.equal(around('for (int turn = 0; turn < 3; turn++)\n  se|nd();', 'runnable', '  '), 'for (int turn = 0; turn < 3; turn++) {\n  Runnable [[runnable]] = new Runnable() {\n    public void run() {\n      send();\n    }\n  };\n}');
  assert.equal(around('again: [[send();]]', 'runnable'), `again: {\n${runnable('    ', 'send();')}\n}`);
  assert.equal(around('se|nd();', 'runnable'), runnable('', 'send();'), 'in a block it needs none');
  // The word final in front of the parameters is counted where the name is selected.
  const { text, place } = inMethod('while (count > size)\n    [[System.out.println(count);]]');
  assert.match(written(text, javaForm(text, place, 'runnable')), /fill\(boolean ready, final int count, Object item\) \{\n {8}while \(count > size\) \{\n {12}Runnable \[\[runnable\]\] = new Runnable\(\) \{/u);
});

test('a name that a later group of a switch reads stays in front as well', () => {
  const choice = 'switch (count) {\n    case 1:\n        [[int left = 1;]]\n        break;\n    case 2:\n        left = 3;\n        size = left;\n}';
  assert.equal(inMethod(choice).place.split !== undefined, true);
  assert.equal(around(choice, 'braces'), 'switch (count) {\n    case 1:\n        int left;\n        {\n            left = 1;\n        }|\n        break;\n    case 2:\n        left = 3;\n        size = left;\n}');
  for (const [id, head] of [['if', 'if (|) {'], ['tryCatch', 'try {'], ['while', 'while ([[true]]) {']]) assert.ok(around(choice, id).includes(`case 1:\n        int left = 0;\n        ${head}\n            left = 1;\n        }`), id);
  // What can't be split has the comments alone. A name that is known in its own group only stays whole.
  assert.equal(inMethod(choice.replace('int left', 'final int left').replace('left = 3;', '')).place.kind, 'lines');
  assert.equal(inMethod('switch (count) {\n    case 1:\n        [[int left = 1;]]\n        break;\n    default:\n        stop();\n}\nint left = 2;\nsize = left;').place.isWhole, true, 'behind the switch it is another one');
});

test('a class or the variable of a test that is known behind the code leaves only the comments', () => {
  for (const code of ['[[record Pair(int one, int two) { }]]\nitem = new Pair(1, 2);', '[[class Pair { }]]\nPair pair = null;', '[[final class Pair { }]]\nitem = Pair.class;', '[[enum Pair { ONE, TWO }]]\nitem = Pair.ONE;', '[[interface Pair { }]]\nitem = (Pair) item;', '[[send();\nclass Pair { }]]\nitem = new Pair();']) {
    const { place } = inMethod(code); assert.equal(place.kind, 'lines', code); assert.deepEqual(javaRows(place), []);
  }
  for (const code of ['[[class Pair { }]]\nsend();', '[[class Pair { }\nitem = new Pair();]]\nsend();', '[[class Pair { }]]\nitem = this.Pair;']) assert.equal(inMethod(code).place.kind, 'statements', code);

  // Behind these the test was true, or the code would not go on: its variable is known there.
  for (const code of ['[[if (!(item instanceof String word)) return;]]', '[[if (!(item instanceof String word)) { stop(); throw new IllegalStateException(); }]]', '[[if (item == null || !(item instanceof String word)) return;]]', '[[if (!(item instanceof String word && word.length() > count)) return;]]',
    '[[if (!(item instanceof String word)) if (ready) return; else throw new IllegalStateException();]]', '[[while (!(item instanceof String word)) item = "";]]', '[[do item = ""; while (!(item instanceof String word));]]', '[[if (!(item instanceof Pair(int size, String word))) return;]]', '[[if (!(item instanceof java.util.List<?> word)) return;]]', '[[send();\nif (!(item instanceof String word)) return;]]',
    '[[if (item instanceof String word) stop(); else return;]]', '[[if (ready && item instanceof String word) { stop(); } else { throw new IllegalStateException(); }]]', '[[if (!(item instanceof String word)) return; else stop();]]', '[[if (!(item instanceof String word)) synchronized (this) { return; }]]', '[[if (!(item instanceof String word)) { try { return; } finally { stop(); } }]]', '[[if (!(item instanceof String word)) try { stop(); } finally { return; }]]'])
    assert.equal(inMethod(`${code}\nsize = word.hashCode();`).place.kind, 'lines', code);
  // Behind these it is not, so the name below is another one: many tests give their variable the same name.
  for (const code of ['[[if (item instanceof String word) stop();]]', '[[if (item instanceof String word) return;]]', '[[if (!(item instanceof String word)) stop();]]', '[[if (!(item instanceof String word)) stop(); else return;]]', '[[if (item instanceof String word) return; else stop();]]', '[[if (item instanceof String word || ready) stop(); else return;]]', '[[if (!(item instanceof String word)) try { return; } catch (RuntimeException e) { stop(); }]]', '[[if (ready && !(item instanceof String word)) return;]]', '[[if (!(item instanceof String)) return;]]',
    '[[while (!(item instanceof String word)) break;]]', '[[while (ready) if (!(item instanceof String word)) return;]]'])
    assert.equal(inMethod(`${code}\nif (item instanceof String word) size = word.hashCode();`).place.kind, 'statements', code);
  assert.equal(inMethod('[[if (!(item instanceof String word)) return;]]\nsend();').place.kind, 'statements', 'nobody reads it');
  // They are known in their own group of a switch, and a later one has others of the same name.
  for (const [code, again, use] of [['if (!(item instanceof String word)) break;', 'if (item instanceof String word) stop();', 'size = word.length();'], ['class Pair { }', 'class Pair { int size; }', 'item = new Pair();']]) {
    assert.equal(inMethod(`switch (count) {\n    case 1:\n        [[${code}]]\n        send();\n        break;\n    case 2:\n        ${again}\n}`).place.kind, 'statements', code);
    assert.equal(inMethod(`switch (count) {\n    case 1:\n        [[${code}]]\n        ${use}\n        break;\n    case 2:\n        ${again}\n}`).place.kind, 'lines', code);
  }
});

test('the names of a new clause and of a new object are free ones of their method', () => {
  // The same row in one method after the other: a name of another method is no reason for a second choice.
  const text = `class Crate {\n${['one', 'two', 'three'].map(name => `    void ${name}() {\n        send();\n    }\n`).join('')}}\n`;
  for (const [id, mark] of [['tryCatch', /catch \((\w+ \w+)\)/gu], ['runnable', /Runnable (\w+) =/gu]]) {
    let now = text; for (const name of ['one', 'two', 'three']) { const at = now.indexOf('send();', now.indexOf(`void ${name}(`)); now = written(now, javaForm(now, javaPlace(now, at, at), id)).replace(/\[\[|\]\]/gu, ''); }
    assert.deepEqual([...now.matchAll(mark)].map(found => found[1]), Array(3).fill(id === 'runnable' ? 'runnable' : 'Exception e'));
  }
  assert.match(around('try {\n    stop();\n} catch (Exception e) {\n    se|nd();\n}', 'tryCatch'), /catch \(Exception ex\) \{\n {8}\[\[throw new RuntimeException\(ex\);/u, 'one that is known at the statement is taken');
});

test('an expression gets the rows of its type', () => {
  const condition = javaAt(SHELF, 'boxes > 9'), list = javaAt(SHELF, 'names', 2), joined = javaAt(SHELF, 'tag + boxes'), call = javaAt(SHELF, 'tag.isBlank()'), number = javaAt(SHELF, 'boxes % 4');
  const line = (place, id) => java(SHELF, place, id).join('\n').trim();
  assert.deepEqual(labels(condition, 'boolean'), ['(expr)', '((Type)expr)', '!(expr)']);
  assert.deepEqual(['brackets', 'cast', 'not'].map(id => line(condition, id)), ['boolean full = (boxes > 9)|;', 'boolean full = ((|) (boxes > 9));', 'boolean full = !(boxes > 9)|;']);
  assert.deepEqual(labels(list, 'List<String>'), ['(expr)', '((Type)expr)', '!(expr instanceof Type)']);
  assert.deepEqual(['brackets', 'cast', 'notInstance'].map(id => line(list, id)), ['Object kept = (names)|;', 'Object kept = ((|) names);', 'Object kept = !(names instanceof |);']);
  // What is put together of parts gets brackets of its own where it becomes a part.
  assert.deepEqual(['cast', 'notInstance'].map(id => line(joined, id)), ['String shown = ((|) (tag + boxes));', 'String shown = !((tag + boxes) instanceof |);']);
  assert.deepEqual(['brackets', 'cast', 'not'].map(id => line(call, id)), ['if ((tag.isBlank())|) load--;', 'if (((|) tag.isBlank())) load--;', 'if (!(tag.isBlank())|) load--;']);
  assert.deepEqual(labels(number, 'int'), ['(expr)', '((Type)expr)']);
  assert.deepEqual(labels(number, 'null'), ['(expr)', '((Type)expr)']);
  for (const type of [undefined, '', 'void', '<unknown>']) assert.deepEqual(labels(number, type), [], String(type));
  // A call without its semicolon is an expression, with it a statement.
  assert.equal(javaAt(SHELF, 'tag.strip()').kind, 'expression'); assert.equal(javaAt(SHELF, 'tag.strip();').kind, 'statements');
});

test('tabs, the line ends of Windows and a selection that ends inside a line', () => {
  const tabbed = SHELF.replace(/ {4}/gu, '\t').replace(/\n/gu, '\r\n'), place = javaAt(tabbed, 'int rest = boxes % 4;'), after = id => written(tabbed, javaForm(tabbed, place, id, { step: '\t' }));
  assert.deepEqual(fresh(tabbed, after('synchronized'), '\r\n'), ['\t\tint rest;', '\t\tsynchronized (|) {', '\t\t\trest = boxes % 4;', '\t\t}']);
  assert.deepEqual(fresh(tabbed, after('tryCatch'), '\r\n'), ['\t\tint rest = 0;', '\t\ttry {', '\t\t\trest = boxes % 4;', '\t\t} catch (Exception e) {', '\t\t\t[[throw new RuntimeException(e);]]', '\t\t}']);
  const pair = javaAt(tabbed, 'String shown = tag + boxes;\r\n\t\tshown.length();');
  assert.deepEqual(fresh(tabbed, written(tabbed, javaForm(tabbed, pair, 'if', { step: '\t' })), '\r\n'), ['\t\tif (|) {', '\t\t\tString shown = tag + boxes;', '\t\t\tshown.length();', '\t\t}']);
  assert.deepEqual(fresh(tabbed, written(tabbed, foldForm(tabbed, place, 'fold', '//')), '\r\n'), ['\t\t//<editor-fold desc="[[Description]]">', '\t\tint rest = boxes % 4;', '\t\t//</editor-fold>']);
  for (const id of ['synchronized', 'tryCatch', 'runnable']) assert.equal(/[^\r]\n/u.test(after(id)), false, `${id} writes the line ends of the file`);
  assert.equal(/[^\r]\n/u.test(written(tabbed, foldForm(tabbed, place, 'region', '//'))), false);

  const crowded = SHELF.replace('load++;', 'load++; boxes--;'), first = javaAt(crowded, 'load++;');
  assert.equal(first.kind, 'statements');
  assert.deepEqual(java(crowded, first, 'if'), ['        if (|) {', '            load++;', '        } boxes--;']);
  assert.deepEqual(java(crowded, javaAt(crowded, 'boxes--;'), 'braces'), ['        load++; {', '            boxes--;', '        }|']);
  assert.deepEqual(fresh(crowded, written(crowded, foldForm(crowded, first, 'region', '//'))), ['        //region [[Description]]', '        load++; boxes--;', '        //endregion'], 'the comments take the whole line');
});

test('Surround With and command completion write the same around a statement', () => {
  const place = javaAt(SHELF, 'tag.strip();'), split = javaAt(SHELF, 'int rest = boxes % 4;');
  for (const id of AROUND) assert.deepEqual(javaForm(SHELF, place, id, { step: '  ' }), surroundOf(SHELF, { start: place.start, end: place.end }, id, { step: '  ' }), id);
  for (const id of ['if', 'while', 'for', 'tryCatch', 'tryCatchFinally', 'runnable']) assert.deepEqual(javaForm(SHELF, split, id), surroundOf(SHELF, { start: split.start, end: split.end }, id), id);
});

test('the two comments stand around whole lines, as deep as the first of them', () => {
  const place = javaAt(SHELF, 'boxes > 9'), lines = javaAt(SHELF, 'tag.strip();\n        load');
  assert.deepEqual(fresh(SHELF, written(SHELF, foldForm(SHELF, place, 'fold', '//'))), ['        //<editor-fold desc="[[Description]]">', '        boolean full = boxes > 9;', '        //</editor-fold>']);
  assert.deepEqual(fresh(SHELF, written(SHELF, foldForm(SHELF, place, 'region', '//'))), ['        //region [[Description]]', '        boolean full = boxes > 9;', '        //endregion']);
  assert.deepEqual(fresh(SHELF, written(SHELF, foldForm(SHELF, lines, 'region', '//'))), ['        //region [[Description]]', '        tag.strip();', '        load++;', '        //endregion']);
  const whole = sqlPlace(STORE, 0, STORE.indexOf('\n'));
  assert.deepEqual(fresh(STORE, written(STORE, foldForm(STORE, whole, 'fold', '-- '))), ['-- <editor-fold desc="[[Description]]">', 'select code, weight + 1 from parcel where weight > 5;', '-- </editor-fold>']);
  assert.deepEqual(fresh(STORE, written(STORE, foldForm(STORE, whole, 'region', '-- '))), ['-- region [[Description]]', 'select code, weight + 1 from parcel where weight > 5;', '-- endregion']);
  // The last line of a file has no line end behind it.
  assert.equal(written('load();', foldForm('load();', { start: 0, end: 7 }, 'region', '//')), '//region [[Description]]\nload();\n//endregion');
});

test('SQL: every selection gets brackets, a call and quotes, whole statements the comments, a query in brackets its own row', () => {
  const rows = place => place.rows.map(id => SQL_LABELS[id] ?? id), sql = (text, place, id) => fresh(text, written(text, sqlForm(text, place, id))).join('\n');
  const first = sqlPlace(STORE, 0, STORE.indexOf('\n')), end = STORE.indexOf('\n');
  assert.deepEqual([first.start, first.end, rows(first)], [0, end, ['(expr)', 'fun(expr)', 'Quote', 'fold', 'region']]);
  assert.deepEqual(['brackets', 'call', 'quote'].map(id => sql(STORE, first, id)), ['(select code, weight + 1 from parcel where weight > 5;)|', '|(select code, weight + 1 from parcel where weight > 5;)', '"select code, weight + 1 from parcel where weight > 5;"|']);
  // With only the caret the statement around it is taken, with its semicolon.
  for (const caret of [0, 9, end - 1, end]) assert.deepEqual(sqlPlace(STORE, caret, caret), first, String(caret));
  const two = sqlPlace(STORE, 0, STORE.indexOf('\nselect \'left\''));
  assert.deepEqual(rows(two), ['(expr)', 'fun(expr)', 'Quote', 'fold', 'region']);
  assert.equal(sql(STORE, two, 'brackets'), '(select code, weight + 1 from parcel where weight > 5;\nselect code from parcel where code in (select code from depot);)|');

  const sum = sqlPlace(STORE, ...span(STORE, 'weight + 1')), condition = sqlPlace(STORE, ...span(STORE, 'weight > 5')), word = sqlPlace(STORE, ...span(STORE, "'left'")), open = sqlPlace(STORE, 0, end - 1);
  for (const place of [sum, condition, word, open]) assert.deepEqual(rows(place), ['(expr)', 'fun(expr)', 'Quote']);
  assert.deepEqual(['brackets', 'call', 'quote'].map(id => sql(STORE, sum, id)), ['select code, (weight + 1)| from parcel where weight > 5;', 'select code, |(weight + 1) from parcel where weight > 5;', 'select code, "weight + 1"| from parcel where weight > 5;']);
  assert.equal(sql(STORE, condition, 'call'), 'select code, weight + 1 from parcel where |(weight > 5);');
  assert.equal(sql(STORE, word, 'quote'), 'select "\'left\'"| from depot;');

  const inner = sqlPlace(STORE, ...span(STORE, 'select code from depot'));
  assert.deepEqual(rows(inner), ['(expr)', 'fun(expr)', 'Quote', 'select * from ...']);
  assert.equal(sql(STORE, inner, 'query'), 'select code from parcel where code in (select * from (select code from depot) dc|);');
  assert.equal(sql(STORE, inner, 'brackets'), 'select code from parcel where code in ((select code from depot)|);');
  // The new table is named after the table of the query and its first column where that is a plain name.
  const alias = text => sqlPlace(text, text.indexOf('(') + 1, text.lastIndexOf(')'))?.alias;
  assert.deepEqual(['select 1 from t where a in (select distinct stock.Bin.slot from stock.Bin)', 'select 1 from t where a in (select * from `Crate`)', 'select 1 from t where a in (select max(slot) from bin)', 'select 1 from t where a in (select 2)', 'select 1 from t where a in (select slot from bin) or (b)'].map(alias),
    ['bs', 'c', 'b', undefined, undefined]);

  // A selection that cuts a word, a caret in a comment or between two statements: nothing.
  const noted = 'select code -- which one\nfrom parcel;\n\nselect 2;';
  assert.equal(sqlPlace(STORE, 2, 9), undefined);
  assert.equal(sqlPlace(noted, noted.indexOf('which'), noted.indexOf('which')), undefined);
  assert.equal(sqlPlace(noted, noted.indexOf('\n\n') + 1, noted.indexOf('\n\n') + 1), undefined);
  assert.equal(sqlPlace(noted, 0, 0).end, noted.indexOf(';') + 1, 'a semicolon in a comment ends nothing');
  // A text no analysis reads still gets its rows: an open quote, double quotes of a mode nobody told.
  assert.deepEqual(rows(sqlPlace("select 'open from parcel", 3, 3)), ['(expr)', 'fun(expr)', 'Quote', 'fold', 'region']);
  assert.deepEqual(rows(sqlPlace('select "a" from parcel;', 7, 10)), ['(expr)', 'fun(expr)', 'Quote']);
  // # begins a comment in MySQL only.
  assert.equal(sqlPlace('select 1 # one\n;', 12, 12, { dialect: 'mysql' }), undefined);
  assert.equal(sqlPlace('select 1 # one\n;', 12, 12, { dialect: 'postgresql' }).end, 16);
});

/** What a row makes of a SQL text with one | or with [[ ]] in it, and the rows of the place. dialect: as the console of a source gives it. */
function sqlAt(marked, dialect) {
  const open = marked.indexOf('[['), text = open < 0 ? marked.replace('|', '') : marked.replace('[[', '').replace(']]', ''), from = open < 0 ? marked.indexOf('|') : open, place = sqlPlace(text, from, open < 0 ? from : marked.indexOf(']]') - 2, { dialect });
  return { place, rows: place?.rows.join(' '), made: id => written(text, sqlForm(text, place, id)) };
}
const PART = 'brackets call quote', WHOLE = `${PART} fold region`;

test('SQL: each dialect has its own comments, quotes and statements', () => {
  // # begins a comment in MySQL and MariaDB. Elsewhere it is the first sign of a temporary table, or one of an operator.
  assert.equal(sqlAt('select code| from #crates;\nselect 2;', 'sqlserver').made('brackets'), '(select code from #crates;)|\nselect 2;');
  assert.equal(sqlAt("select data #|>> '{a}' from crate;", 'postgresql').made('brackets'), "(select data #>> '{a}' from crate;)|");
  for (const dialect of [undefined, null, 'mysql', 'mariadb', 'MySQL', 'MariaDB']) { assert.equal(sqlAt('select 1 # o|ne;\n;', dialect).place, undefined, String(dialect)); assert.equal(sqlAt("select| 'it\\'s; one';\nselect 2;", dialect).made('call'), "|(select 'it\\'s; one';)\nselect 2;"); }
  assert.equal(sqlAt("select| 'C:\\' as path;\nselect 2;", 'postgresql').made('brackets'), "(select 'C:\\' as path;)|\nselect 2;", 'a backslash is a letter there');
  // The names of the dialects of SQL files are those of SQL Dialects.
  for (const dialect of ['TSQL', 'AZURE', 'sqlserver']) assert.equal(sqlAt('select| [odd;name] from #crates;\nselect 2;', dialect).made('brackets'), '(select [odd;name] from #crates;)|\nselect 2;', dialect);
  for (const dialect of ['PostgreSQL', 'Redshift', 'Greenplum', 'Cockroach', 'postgresql']) assert.equal(sqlAt("select| E'\\';', 1 /* a /* b */ ; */;\nselect 2;", dialect).made('brackets'), "(select E'\\';', 1 /* a /* b */ ; */;)|\nselect 2;", dialect);
  for (const dialect of ['Oracle', 'OracleSqlPlus']) assert.equal(sqlAt("select| q'[it's; one]' from dual;\nselect 2 from dual;", dialect).made('brackets'), "(select q'[it's; one]' from dual;)|\nselect 2 from dual;", dialect);
  for (const dialect of ['Snowflake', 'GenericSQL', 'Vertica']) assert.equal(sqlAt("select| 'C:\\' from crate;\nselect 2;", dialect).made('brackets'), "(select 'C:\\' from crate;)|\nselect 2;", dialect);
  // The comments that MySQL runs are code.
  assert.equal(sqlAt("/*!40101 set names| utf8 */;\nselect 2;", 'mysql').made('brackets'), '(/*!40101 set names utf8 */;)|\nselect 2;');
  assert.equal(sqlAt('/*!40101 set names| utf8 */;\nselect 2;', 'postgresql').place, undefined);
  assert.equal(sqlAt('select code from box where code in ([[select code from #crates]]);', 'sqlserver').made('query'), 'select code from box where code in (select * from (select code from #crates) cc|);');
});

test('SQL: a function goes into the new code whole, with the semicolons of its body', () => {
  const body = 'create function f() returns int as $$\nbegin\n  perform 1; -- one\n  return 2;\nend\n$$ language plpgsql;', behind = '\nselect 2;';
  for (const at of ['create fun|ction', 'perf|orm', 'retu|rn 2', 'langu|age']) { const marked = body.replace(at.replace('|', ''), at) + behind; assert.equal(sqlAt(marked, 'postgresql').made('brackets'), `(${body})|${behind}`, at); assert.equal(sqlAt(marked, 'postgresql').rows, WHOLE); }
  const routine = 'create procedure fill()\nbegin\n  insert into crate values (1);\n  update crate set code = 2;\nend';
  for (const [text, dialect] of [[`${routine};`, 'mysql'], [`${routine};`, 'mariadb'], ['create trigger t after insert on crate begin update crate set code = 2; delete from box; end;', 'sqlite'], ['begin\n  delete from box;\n  delete from crate;\nend;', 'oracle']])
    assert.equal(sqlAt(`${text.slice(0, 5)}|${text.slice(5)}${behind}`, dialect).made('call'), `|(${text})${behind}`, dialect);
  // The lines that only a client reads are no part of a statement. A selection of whole statements can have them in it.
  assert.equal(sqlAt(`delimiter //\n${routine.replace('fill', 'fi|ll')}//\ndelimiter ;${behind}`, 'mysql').made('brackets'), `delimiter //\n(${routine})|//\ndelimiter ;${behind}`);
  assert.equal(sqlAt('delimi|ter //\nselect 1//', 'mysql').place, undefined);
  // A name can have a $ in it, but the signs that end a statement are none of its letters.
  for (const chosen of [routine.replace('fill', 'fi|ll'), `[[${routine}]]`]) { const { made, rows } = sqlAt(`delimiter $$\n${chosen}$$\ndelimiter ;${behind}`, 'mysql'); assert.equal(rows, WHOLE); assert.equal(made('brackets'), `delimiter $$\n(${routine})|$$\ndelimiter ;${behind}`); }
  assert.equal(sqlAt(`delimiter $$\nselect code from crate$$\nselect a$b| from crate$$\ndelimiter ;`, 'mysql').made('brackets'), 'delimiter $$\nselect code from crate$$\n(select a$b from crate)|$$\ndelimiter ;');
  assert.equal(sqlAt('select 1\nGO\nsel|ect 2\nGO\n', 'sqlserver').made('brackets'), 'select 1\nGO\n(select 2)|\nGO\n');
  for (const [marked, dialect] of [[`[[delimiter //\n${routine}//\ndelimiter ;]]${behind}`, 'mysql'], [`delimiter //\n[[${routine}//]]\ndelimiter ;`, 'mysql'], ['[[select 1\nGO\nselect 2\nGO]]\n', 'sqlserver'], [`[[-- why\n${body}]]${behind}`, 'postgresql']]) assert.equal(sqlAt(marked, dialect).rows, WHOLE, marked);
  // What a selection cuts is no whole statement. One in the body of a function is.
  for (const marked of [`[[${body.replace('perform 1;', 'perform 1;]]')}`, body.replace('perform 1; -- one\n  return 2;\nend\n$$ language plpgsql;', '[[perform 1; -- one\n  return 2;\nend\n$$ language plpgsql;]]'), body.replace('perform 1', '[[perform 1]]'), body.replace('begin\n  perform 1;', 'begin [[\n  perform]] 1;')]) assert.equal(sqlAt(marked + behind, 'postgresql').rows, PART, marked);
  for (const [marked, dialect] of [[body.replace('perform 1;', '[[perform 1;]]'), 'postgresql'], [body.replace('perform 1; -- one\n  return 2;', '[[perform 1; -- one\n  return 2;]]'), 'postgresql'], [routine.replace('update crate set code = 2;', '[[update crate set code = 2;]]'), 'mysql']]) assert.equal(sqlAt(`${marked};`, dialect).rows, WHOLE, marked);
  assert.equal(sqlAt(body.replace('return 2', 'return ([[2 + 1]])'), 'postgresql').made('call'), body.replace('return 2', 'return (|(2 + 1))'), 'the body is code');
  assert.equal(sqlAt("select $$it's; one|$$;\nselect 2;", 'postgresql').made('brackets'), "(select $$it's; one$$;)|\nselect 2;", 'and what is open in it ends with it');
  // Behind an open quote every semicolon ends a statement, and before it they are read as ever.
  const open = `${routine};\nselect 'open; `; assert.equal(sqlAt(open.replace('fill', 'fi|ll'), 'mysql').made('brackets'), `(${routine};)|\nselect 'open; `);
  assert.equal(sqlAt("select 1;\nsel|ect 'open", 'mysql').made('brackets'), "select 1;\n(select 'open)|");
});

test('SQL: a comment at the end of the chosen code stays behind the bracket', () => {
  const where = 'select code from crate\nwhere [[code > 1 -- small\n  and code < 5 -- big]]\n;';
  assert.equal(sqlAt(where).made('brackets'), 'select code from crate\nwhere (code > 1 -- small\n  and code < 5)| -- big\n;');
  assert.equal(sqlAt(where).made('call'), 'select code from crate\nwhere |(code > 1 -- small\n  and code < 5) -- big\n;');
  assert.equal(sqlAt(where).made('quote'), 'select code from crate\nwhere "code > 1 -- small\n  and code < 5 -- big"|\n;', 'quotes hold a comment like any text');
  assert.equal(sqlAt('select [[1 # one\n/* two */ -- three]]\n;', 'mysql').made('brackets'), 'select (1)| # one\n/* two */ -- three\n;');
  assert.equal(sqlAt('select 1 from box where code in ([[-- all\nselect code from crate -- of them]]\n);').made('query'), 'select 1 from box where code in (select * from (-- all\nselect code from crate) cc| -- of them\n);');
  // A whole statement with its comment is one all the same.
  for (const text of ['select code from crate; -- why', '-- why\nselect code from crate; /* so */ -- there', 'select code from crate -- no semicolon']) assert.equal(sqlAt(`[[${text}]]\n`).rows, WHOLE, text);
  assert.equal(sqlAt('[[select code from crate; -- why]]').made('brackets'), '(select code from crate;)| -- why');
  assert.equal(sqlAt('select [[code -- why]]\nfrom crate;').rows, PART);
  assert.equal(sqlAt('select code [[-- why]]\nfrom crate;').place, undefined, 'comments alone are no code');
});

test('SQL: the new table never gets a word of SQL for its name', t => {
  const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(':memory:'); t.after(() => db.close());
  const alias = query => { const { place, made } = sqlAt(`select 1 from box where code in ([[${query}]]);`), text = made('query').replace('|', ''), table = /from\s+(\S+)$/u.exec(query)[1], column = /^select (?:distinct )?(\S+)/u.exec(query)[1];
    db.exec(`create table if not exists box (code); drop table if exists ${table}; create table ${table} (${column})`); assert.doesNotThrow(() => db.prepare(text), text); return place.alias; };
  // First table, first column: two letters that make a word give way to the letter of the table alone.
  assert.deepEqual([['orders', 'name'], ['items', 'name'], ['accounts', 'status'], ['items', 'sku'], ['orders', 'region'], ['bills', 'year'], ['issues', 'flag'], ['orders', 'freight'], ['tags', 'owner'], ['days', 'open'], ['notes', 'owner'], ['archive', 'tag'], ['goods', 'origin']].map(([table, column]) => alias(`select ${column} from ${table}`)),
    ['o', 'i', 'a', 'i', 'o', 'b', 'i', 'o', 't', 'd', 'n', 'a', 'g']);
  assert.deepEqual(['select `2020` from `1st`', 'select `2020` from `7`', 'select slot from `1st`', 'select distinct name from orders'].map(alias), ['s', 't', 's', 'o'], 'a name begins with a letter');
  assert.deepEqual(['select slot from bin', 'select name from boxes'].map(alias), ['bs', 'bn'], 'any other two letters stay');
  assert.equal(plainName('do'), false, 'PostgreSQL keeps it for itself'); assert.equal(plainName('bs'), true);
});

test('the rows have numbers and letters, the live templates their abbreviation', () => {
  const templates = [{ key: 'a', abbreviation: 'C', description: 'Into a call' }, { key: 'b', abbreviation: 'RL', description: 'Under a lock' }, { key: 'c', abbreviation: 'rx', description: 'Again' }];
  const shown = rows => rows.map(row => `${row.line ? '--- ' : ''}${row.head ? `<${row.head}> ` : ''}${row.sign ?? ''}${row.sign ? ' ' : ''}${row.label}${row.key ? ` (${row.key})` : ''}`);
  assert.deepEqual(shown(surroundRows([...AROUND, 'fold', 'region'], templates)), ['1. if (1)', '2. if / else (2)', '3. while (3)', '4. do / while (4)', '5. for (5)', '6. try / catch (6)', '7. try / finally (7)', '8. try / catch / finally (8)', '9. synchronized (9)', '0. Runnable (0)', 'A. { } (A)',
    'B. <editor-fold...> Comments (B)', 'C. region...endregion Comments (C)', '--- <Live Templates> C . Into a call', 'RL. Under a lock (R)', 'rx . Again', '--- Configure Live Templates…']);
  // Where no form has the letter, the template is taken by it.
  assert.deepEqual(shown(surroundRows(['brackets', 'cast', 'not', 'fold', 'region'], templates.slice(0, 2))), ['1. (expr) (1)', '2. ((Type)expr) (2)', '3. !(expr) (3)', '4. <editor-fold...> Comments (4)', '5. region...endregion Comments (5)', '--- <Live Templates> C. Into a call (C)', 'RL. Under a lock (R)', '--- Configure Live Templates…']);
  assert.deepEqual(shown(surroundRows(['brackets', 'call', 'quote', 'query'])), ['1. (expr) (1)', '2. fun(expr) (2)', '3. Quote (3)', '4. select * from ... (4)'], 'without live templates there is no way to their settings');
  const [row] = surroundRows(['if'], templates).slice(1);
  assert.deepEqual([row.template, row.abbreviation], ['a', 'C']);
});

// ----- In the editor

/** Like the selection of the host: its ends are in order and it knows where the caret is. */
class Selection extends Range {
  constructor(anchor, active = anchor) { const isBack = active.isBefore(anchor); super(isBack ? active : anchor, isBack ? anchor : active); this.anchor = anchor; this.active = active; }
  isEqual(other) { return this.start.isEqual(other.start) && this.end.isEqual(other.end); }
}
/**
 * An editor and what Surround With asks of others. marked: the code with | at the caret, or [[ and ]] around what is selected.
 * choose: the row that is taken in the popup, as it reads there; without it the popup is closed. types: what the Java engine answers.
 * templates: the live templates that go around the code, or what answers for them. answers: what the commands of others give back.
 * meanwhile: what happens in the editor while the popup is open.
 */
function desk(marked, { languageId = 'java', choose, types = () => [], templates = [], answers = {}, meanwhile = () => {}, options = { tabSize: 4, insertSpaces: true }, dialect = 'mysql' } = {}) {
  const open = marked.indexOf('[['), text = marked.replace('[[', '').replace(']]', '').replace('|', ''), from = open < 0 ? marked.indexOf('|') : open, to = open < 0 ? from : marked.indexOf(']]') - 2;
  const document = fakeDocument(text, { languageId, path: languageId === 'java' ? '/p/Shelf.java' : '/p/console.sql' }), asked = [], ran = [], popups = [], steps = [];
  const editor = { document, options, selection: new Selection(document.positionAt(from), document.positionAt(to)), get selections() { return [this.selection]; }, revealRange() {},
    edit: async make => { const edits = []; make({ replace: (range, words) => edits.push([document.offsetAt(range.start), document.offsetAt(range.end), words]) }); steps.push(edits.length); document.set(written(document.getText(), { edits, select: [0, 0] }).slice(1)); return true; } };
  const reads = row => `${row.sign ?? ''}${row.sign ? ' ' : ''}${row.label}`, own = {
    'rocketbrain.java.expressionTypes': (uri, code, at) => { asked.push(['types', uri === document.uri && code === text, at]); return types(at); },
    'rocketbrain.liveTemplates.list': request => { asked.push(['templates', request]); return typeof templates === 'function' ? templates(request) : { rows: templates }; },
    'rocketbrain.desktop.chooseUnwrap': request => { popups.push(request); meanwhile(page); const index = request.choices.findIndex(row => reads(row) === choose); return index < 0 ? undefined : index; } };
  const vscode = { Position, Range, Selection, window: { activeTextEditor: editor }, workspace: { fs: { isWritableFileSystem: () => page.isWritable } },
    commands: { executeCommand: async (id, ...args) => { if (own[id]) return own[id](...args); ran.push([id, ...args, page.marks()]); return answers[id]; } } };
  const page = { vscode, editor, document, text, asked, ran, popups, steps, isWritable: true, surround: registerDesktopSurround(vscode, () => dialect),
    /** The text with the caret or the selection in it. */
    marks() { const now = document.getText(), start = document.offsetAt(editor.selection.start), end = document.offsetAt(editor.selection.end); return start === end ? `${now.slice(0, start)}|${now.slice(start)}` : `${now.slice(0, start)}[[${now.slice(start, end)}]]${now.slice(end)}`; },
    /** The rows of the popup as they read. */
    rows: () => popups.at(-1).choices.map(row => `${row.line ? '--- ' : ''}${row.head ? `<${row.head}> ` : ''}${reads(row)}`) };
  return page;
}
const TEMPLATES = [{ key: 'own:C', abbreviation: 'C', description: 'Into a call' }, { key: 'own:RL', abbreviation: 'RL', description: 'Under a lock' }];
const marked = (text, code, nth) => { const [from, to] = span(text, code, nth); return `${text.slice(0, from)}[[${code}]]${text.slice(to)}`; };

test('the popup lists the rows at the caret and the chosen one is written in one step', async () => {
  const at = SHELF.indexOf('tag.strip();') + 4, page = desk(`${SHELF.slice(0, at)}|${SHELF.slice(at)}`, { choose: '6. try / catch', templates: TEMPLATES });
  assert.equal(await page.surround(), true);
  assert.equal(page.popups[0].name, 'Surround With');
  assert.deepEqual(page.rows(), ['1. if', '2. if / else', '3. while', '4. do / while', '5. for', '6. try / catch', '7. try / finally', '8. try / catch / finally', '9. synchronized', '0. Runnable', 'A. { }', 'B. <editor-fold...> Comments', 'C. region...endregion Comments',
    '--- <Live Templates> C . Into a call', 'RL. Under a lock', '--- Configure Live Templates…']);
  assert.deepEqual(page.popups[0].choices.map(row => row.key), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'A', 'B', 'C', undefined, 'R', undefined]);
  assert.deepEqual(fresh(SHELF, page.marks()), ['        try {', '            tag.strip();', '        } catch (Exception e) {', '            [[throw new RuntimeException(e);]]', '        }']);
  assert.deepEqual(page.steps, [1], 'one change, which one Undo takes back');
  const [start, end] = span(SHELF, 'tag.strip();');
  assert.deepEqual(page.asked, [['templates', { uri: 'file:///p/Shelf.java', offset: end, selection: [start, end], surround: true }]], 'the engine is not asked for the type of a statement');
  assert.deepEqual(page.ran, []);
});

test('the step of the indentation is the one of the editor', async () => {
  const narrow = desk(marked(SHELF, 'load++;'), { choose: 'A. { }', options: { tabSize: 2, insertSpaces: true } }), tabs = desk(marked(SHELF, 'load++;'), { choose: '1. if', options: { tabSize: 4, insertSpaces: false } });
  await narrow.surround(); await tabs.surround();
  assert.deepEqual(fresh(SHELF, narrow.marks()), ['        {', '          load++;', '        }|']);
  assert.deepEqual(fresh(SHELF, tabs.marks()), ['        if (|) {', '\t        load++;', '        }']);
});

test('the Indent of the code style is the step, not the size of a tab', async () => {
  const page = desk(marked(SHELF, 'load++;'), { choose: '1. if', options: { tabSize: 4, indentSize: 2, insertSpaces: true } }); await page.surround();
  assert.deepEqual(fresh(SHELF, page.marks()), ['        if (|) {', '          load++;', '        }']);
  const whole = desk(marked(SHELF, 'load++;'), { choose: 'A. { }', options: { tabSize: 3, indentSize: 'tabSize', insertSpaces: true } }); await whole.surround();
  assert.deepEqual(fresh(SHELF, whole.marks()), ['        {', '           load++;', '        }|']);
});

test('the Java engine says which rows an expression gets', async () => {
  const [start, end] = span(SHELF, 'boxes > 9'), types = () => [{ start, end: start + 5, type: 'int' }, { start, end, type: 'boolean' }];
  const page = desk(marked(SHELF, 'boxes > 9'), { choose: '3. !(expr)', types });
  await page.surround();
  assert.deepEqual(page.rows(), ['1. (expr)', '2. ((Type)expr)', '3. !(expr)', '4. <editor-fold...> Comments', '5. region...endregion Comments']);
  assert.deepEqual(page.asked[0], ['types', true, start], 'asked with the text of the editor, at a letter of the expression');
  assert.deepEqual(fresh(SHELF, page.marks()), ['        boolean full = !(boxes > 9)|;']);

  const cast = desk(marked(SHELF, 'tag + boxes'), { choose: '2. ((Type)expr)', types: () => [{ ...Object.fromEntries(['start', 'end'].map((key, index) => [key, span(SHELF, 'tag + boxes')[index]])), type: 'String' }], templates: TEMPLATES });
  await cast.surround();
  assert.deepEqual(cast.rows(), ['1. (expr)', '2. ((Type)expr)', '3. !(expr instanceof Type)', '4. <editor-fold...> Comments', '5. region...endregion Comments', '--- <Live Templates> C. Into a call', 'RL. Under a lock', '--- Configure Live Templates…']);
  assert.deepEqual(fresh(SHELF, cast.marks()), ['        String shown = ((|) (tag + boxes));']);

  // Without an answer of the engine, or for a part it knows no type of, only the comments are left.
  for (const answer of [() => undefined, () => { throw Error('The engine is not running.'); }, () => [{ start, end: start + 5, type: 'int' }], () => [{ start, end, type: '<unknown>' }]]) {
    const none = desk(marked(SHELF, 'boxes > 9'), { types: answer }); await none.surround();
    assert.deepEqual(none.rows(), ['1. <editor-fold...> Comments', '2. region...endregion Comments']);
    assert.equal(none.document.getText(), SHELF, 'and Escape leaves the text alone');
  }
  // An expression that begins with a sign is asked for at its first letter.
  const bracketed = SHELF.replace('boxes > 9', '(boxes > 9)'), asked = desk(marked(bracketed, '(boxes > 9)')); await asked.surround();
  assert.equal(asked.asked[0][2], bracketed.indexOf('(boxes > 9)') + 1);
});

test('the name of a new Runnable is chosen where it stands', async () => {
  const page = desk(marked(SHELF, 'tag.strip();'), { choose: '0. Runnable' });
  await page.surround();
  assert.deepEqual(page.steps, [2], 'the word final and the object are one change');
  assert.equal(page.ran.length, 1); const [id, state] = page.ran[0];
  assert.equal(id, 'rocketbrain.refactoring.rename');
  assert.deepEqual(fresh(SHELF, state).slice(0, 2), ['    int stack(int boxes, final String tag, java.util.List<String> names) {', '        Runnable runnable| = new Runnable() {'], 'Rename starts with the caret behind the name');
});

test('a live template goes around the chosen code, and the last row opens the settings', async () => {
  const [start, end] = span(SHELF, 'tag.strip();');
  const page = desk(marked(SHELF, 'tag.strip();'), { choose: 'RL. Under a lock', templates: TEMPLATES, answers: { 'rocketbrain.desktop.liveTemplates.expand': true } });
  assert.equal(await page.surround(), true);
  assert.deepEqual(page.ran.map(([id, request]) => [id, request]), [['rocketbrain.desktop.liveTemplates.expand', { key: 'own:RL', selection: [start, end] }]]);
  assert.equal(page.ran[0][2], marked(SHELF, 'tag.strip();'), 'what was selected stays so, and Undo brings it back');
  assert.equal(page.editor.selection.active.isEqual(page.document.positionAt(end)), true, 'with the caret at the same end');
  assert.deepEqual(page.steps, []);
  // The workbench is told the code. The caret stays where it is, for Undo brings back what was there when the template was written.
  const inside = `${SHELF.slice(0, start + 5)}|${SHELF.slice(start + 5)}`, still = desk(inside, { choose: 'RL. Under a lock', templates: TEMPLATES, answers: { 'rocketbrain.desktop.liveTemplates.expand': true } });
  assert.equal(await still.surround(), true);
  assert.deepEqual(still.ran, [['rocketbrain.desktop.liveTemplates.expand', { key: 'own:RL', selection: [start, end] }, inside]]);

  // Where the workbench starts nothing, the template is written by its abbreviation.
  const plain = desk(`${SHELF.slice(0, start + 3)}|${SHELF.slice(start + 3)}`, { choose: 'C . Into a call', templates: TEMPLATES });
  await plain.surround();
  assert.deepEqual(plain.ran.map(([id, request]) => [id, request]), [['rocketbrain.desktop.liveTemplates.expand', { key: 'own:C', selection: [start, end] }], ['rocketbrain.liveTemplates.insert', { prefix: 'C' }]]);
  assert.equal(plain.ran[1][2], marked(SHELF, 'tag.strip();'), 'the snippet goes around what is selected');
  // The workbench is named the template, so nothing in front of the code is taken for an abbreviation that was typed.
  const near = SHELF.replace('load++;', 'load = RL-boxes;'), close = desk(marked(near, '-boxes'), { choose: 'RL. Under a lock', templates: TEMPLATES, answers: { 'rocketbrain.desktop.liveTemplates.expand': true } });
  await close.surround();
  assert.deepEqual(close.ran.map(([id, request]) => [id, request]), [['rocketbrain.desktop.liveTemplates.expand', { key: 'own:RL', selection: span(near, '-boxes') }]]);

  const settings = desk(marked(SHELF, 'tag.strip();'), { choose: 'Configure Live Templates…', templates: TEMPLATES });
  await settings.surround();
  assert.deepEqual(settings.ran.map(([id, request]) => [id, request]), [['rocketbrain.desktop.settingsDialog', { page: 'editor-live-templates' }]]);
  assert.equal(settings.document.getText(), SHELF);
});

test('the live templates of Rocketbrain answer for a statement', async t => {
  const page = desk(marked(SHELF, 'tag.strip();'), { templates: request => live.vscode.commands.executeCommand('rocketbrain.liveTemplates.list', request) });
  const live = fakeVscode(page.document), templates = registerLiveTemplates(live.vscode, { isDesktop: true, releaseOf: () => 21 }); t.after(() => templates.dispose());
  await page.surround();
  const rows = page.popups[0].choices.slice(13);
  assert.equal(rows[0].head, 'Live Templates'); assert.equal(rows[0].line, true);
  for (const sign of ['C .', 'RL.', 'WL.', 'I.']) assert.ok(rows.some(row => row.sign === sign && row.label), sign);
  assert.equal(rows.at(-1).label, 'Configure Live Templates…');
});

test('SQL in the editor: the statement at the caret, and no live templates', async () => {
  const at = STORE.indexOf('weight >'), page = desk(`${STORE.slice(0, at)}|${STORE.slice(at)}`, { languageId: 'sql', choose: '4. <editor-fold...> Comments' });
  assert.equal(await page.surround(), true);
  assert.deepEqual(page.rows(), ['1. (expr)', '2. fun(expr)', '3. Quote', '4. <editor-fold...> Comments', '5. region...endregion Comments']);
  assert.deepEqual(fresh(STORE, page.marks()), ['-- <editor-fold desc="[[Description]]">', 'select code, weight + 1 from parcel where weight > 5;', '-- </editor-fold>']);
  assert.deepEqual([page.steps, page.asked, page.ran], [[2], [], []], 'both comments are one change, and nobody else is asked');

  const inner = desk(marked(STORE, 'select code from depot'), { languageId: 'sql', choose: '4. select * from ...' }); await inner.surround();
  assert.deepEqual(fresh(STORE, inner.marks()), ['select code from parcel where code in (select * from (select code from depot) dc|);']);
  const call = desk(marked(STORE, 'weight + 1'), { languageId: 'sql', choose: '2. fun(expr)' }); await call.surround();
  assert.deepEqual(call.rows(), ['1. (expr)', '2. fun(expr)', '3. Quote']);
  assert.deepEqual(fresh(STORE, call.marks()), ['select code, |(weight + 1) from parcel where weight > 5;']);
});

test('nothing opens where nothing can be surrounded, and nothing is written into a text that changed', async () => {
  const empty = SHELF.indexOf('\n\n        return') + 1, blank = desk(`${SHELF.slice(0, empty)}|${SHELF.slice(empty)}`), cut = desk(`${STORE.slice(0, 2)}[[${STORE.slice(2, 9)}]]${STORE.slice(9)}`, { languageId: 'sql' });
  const other = desk(marked(SHELF, 'load++;'), { languageId: 'plaintext' }), locked = desk(marked(SHELF, 'load++;')); locked.isWritable = false;
  for (const page of [blank, cut, other, locked]) { assert.equal(await page.surround(), undefined); assert.deepEqual([page.popups, page.asked, page.steps], [[], [], []]); }
  const two = desk(marked(SHELF, 'load++;')); Object.defineProperty(two.editor, 'selections', { get: () => [two.editor.selection, two.editor.selection] });
  assert.equal(await two.surround(), undefined); assert.deepEqual(two.popups, []);

  // While the popup is open the text is typed into, or the caret moves.
  const typed = desk(marked(SHELF, 'load++;'), { choose: '1. if', meanwhile: page => page.document.set(`${page.document.getText()} `) });
  assert.equal(await typed.surround(), undefined); assert.deepEqual([typed.popups.length, typed.steps], [1, []]); assert.equal(typed.document.getText(), `${SHELF} `);
  const moved = desk(marked(SHELF, 'load++;'), { choose: '1. if', meanwhile: page => { page.editor.selection = new Selection(page.document.positionAt(0)); } });
  assert.equal(await moved.surround(), undefined); assert.deepEqual([moved.popups.length, moved.steps], [1, []]); assert.equal(moved.document.getText(), SHELF);
  const closed = desk(marked(SHELF, 'load++;'));
  assert.equal(await closed.surround(), undefined, 'Escape'); assert.equal(closed.popups.length, 1); assert.equal(closed.document.getText(), SHELF);
});

test('SQL in the editor is read in the dialect of its console', async () => {
  const run = async (text, { dialectOf, getSqlOptions = () => null }) => {
    const page = desk(text, { languageId: 'sql', choose: '1. (expr)' }), commands = new Map(), none = { dispose() {} }, asked = [];
    // The command of the key, as the desktop registers it.
    Object.assign(page.vscode, { ThemeColor: class {}, OverviewRulerLane: { Right: 4 }, env: { clipboard: {} } }); page.vscode.commands.registerCommand = (id, run) => { commands.set(id, run); return none; };
    for (const part of ['window', 'workspace']) page.vscode[part] = new Proxy(page.vscode[part], { get: (target, key) => target[key] ?? (() => none) });
    registerDesktopEditorShortcuts(page.vscode, { subscriptions: [] }, { getSqlOptions, dialectOf: document => { asked.push(document === page.document); return dialectOf?.(document); } });
    await commands.get('rocketbrain.editor.surroundSelection')(); assert.deepEqual([...new Set(asked)], [true], 'asked for the document of the editor'); return page.marks();
  };
  const temporary = 'select code| from #crates;\nselect 2;';
  assert.equal(await run(temporary, { dialectOf: () => 'sqlserver' }), '(select code from #crates;)|\nselect 2;');
  assert.equal(await run("select data #|>> '{a}' from crate;", { dialectOf: () => 'postgresql' }), "(select data #>> '{a}' from crate;)|");
  // What the workspace says counts only for a text that has no dialect of its own.
  assert.equal(await run(temporary, { getSqlOptions: () => ({ dialect: 'sqlserver' }) }), '(select code from #crates;)|\nselect 2;');
  assert.equal(await run(temporary, { dialectOf: () => 'mysql', getSqlOptions: () => ({ dialect: 'sqlserver' }) }), '(select code from #crates;\nselect 2;)|');
  // The extension hands over the rule of its neighbours, and not a new answer for all: Reindent Lines writes only for MySQL.
  const extension = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/extension.js'), 'utf8'), wired = /registerDesktopEditorShortcuts\(vscode, context,\s*\{ getSqlOptions: \(\) => sqlAnalysis\?\.snapshot\(\), dialectOf: (document => .*),\n/u.exec(extension)?.[1];
  assert.ok(wired); assert.equal(extension.split(`dialectOf: ${wired}`).length > 2, true, 'the same as the other SQL features');
});
