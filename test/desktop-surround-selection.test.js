'use strict';

// Surround With (Ctrl+Alt+T): which rows a place of Java and of SQL gets, what each row writes, and how the editor is led through the popup
// at the caret. The code that is surrounded here is made up for these tests.

const assert = require('node:assert/strict');
const test = require('node:test');
const { surroundOf } = require('../src/java/command-completion');
const { JAVA_LABELS, javaForm, javaPlace, javaRows } = require('../src/java/surround-forms');
const { SQL_LABELS, sqlForm, sqlPlace } = require('../src/db/surround-forms');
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
function desk(marked, { languageId = 'java', choose, types = () => [], templates = [], answers = {}, meanwhile = () => {}, options = { tabSize: 4, insertSpaces: true } } = {}) {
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
  const page = { vscode, editor, document, text, asked, ran, popups, steps, isWritable: true, surround: registerDesktopSurround(vscode, () => ({ dialect: 'mysql' })),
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
  assert.equal(page.ran[0][2], marked(SHELF, 'tag.strip();'), 'the code is selected for it');
  assert.equal(page.editor.selection.active.isEqual(page.document.positionAt(start)), true, 'with the caret in front');
  assert.deepEqual(page.steps, []);

  // Where the workbench starts nothing, the template is written by its abbreviation.
  const plain = desk(`${SHELF.slice(0, start + 3)}|${SHELF.slice(start + 3)}`, { choose: 'C . Into a call', templates: TEMPLATES });
  await plain.surround();
  assert.deepEqual(plain.ran.map(([id, request]) => [id, request]), [['rocketbrain.desktop.liveTemplates.expand', { key: 'own:C', selection: [start, end] }], ['rocketbrain.liveTemplates.insert', { prefix: 'C' }]]);
  assert.equal(plain.ran[1][2], marked(SHELF, 'tag.strip();'));
  // Where the text in front of the code reads like the abbreviation, the workbench could take it for typed: it is not asked.
  const near = SHELF.replace('load++;', 'load = RL-boxes;'), close = desk(marked(near, '-boxes'), { choose: 'RL. Under a lock', templates: TEMPLATES, answers: { 'rocketbrain.desktop.liveTemplates.expand': true } });
  await close.surround();
  assert.deepEqual(close.ran.map(([id, request]) => [id, request]), [['rocketbrain.liveTemplates.insert', { prefix: 'RL' }]]);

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
