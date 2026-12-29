'use strict';

// Enter, Backspace and the typed signs of Java and SQL (docs/desktop-04860-smart-keys.md). test/fixtures/smart-keys.json holds what the
// keys made of our own small texts in IntelliJ IDEA and DataGrip 2026.3: [name, keys, text with the caret at |, text afterwards].

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const seen = require('./fixtures/smart-keys.json');
const { typedPairs } = require('../src/typed-pairs');

const load = async name => { const module = { exports: {} }; Function('module', 'exports', (await esbuild.build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', `${name}.ts`)], bundle: true, write: false, format: 'cjs', logLevel: 'silent' })).outputFiles[0].text)(module, module.exports); return module.exports; };
const java = load('rocketbrainSmartKeysJava'), sql = load('rocketbrainSmartKeysSql');
const applied = (text, at, edit) => [text.slice(0, edit.start) + edit.text + text.slice(edit.end), edit.caret], split = marked => [marked.replace('|', ''), marked.indexOf('|')], joined = (text, at) => `${text.slice(0, at)}|${text.slice(at)}`;

/** What the rules make of a row, or the name of the first key that they leave to the editor. */
function after([, keys, marked], press) {
  let [text, at] = split(marked);
  for (const key of keys) { const typed = !['Enter', 'Backspace', 'Tab', 'Home', 'End'].includes(key); if (typed) { text = text.slice(0, at) + key + text.slice(at); at += key.length; } const edit = press(text, at, key); if (edit) [text, at] = applied(text, at, edit); else if (!typed) return { left: key }; }
  return { text: joined(text, at) };
}
const plainRows = rows => rows.filter(([, , marked]) => marked.split('|').length === 2);

test('Enter, Backspace and typed signs of Java do what they did in IntelliJ IDEA', async () => {
  const { javaEnter, javaBackspace, javaTyped } = await java, wrong = [], left = [];
  for (const row of plainRows(seen.java)) {
    const found = after(row, (text, at, key) => key === 'Enter' ? javaEnter(text, at, { unit: 4 }) : key === 'Backspace' ? javaBackspace(text, at, 4) : ['Tab', 'Home', 'End'].includes(key) ? undefined : javaTyped(text, at, key));
    if (found.left) { if (found.left === 'Enter' || found.left === 'Backspace') left.push(row[0]); } else if (found.text !== row[3]) wrong.push(row[0]);
  }
  // The pairs of quotes and round brackets are the editor's own. A typed } finds its place by javaClosing, and the Java engine lays out
  // the block that it closes (test/java-closing-keys.test.js).
  assert.deepEqual(wrong, ['type close brace', 'type close brace block', 'type close over', 'type quote', 'type quote over', 'type apostrophe', 'type bracket', 'brace close reindent']);
  // Here Enter and Backspace of the editor do the same as the original, but for the text block that has no end yet.
  assert.deepEqual(left, ['line comment end', 'line comment start', 'second dot', 'blank line', 'text block', 'backspace pair', 'backspace typed pair', 'backspace quotes', 'line start', 'after method blank', 'empty comment', 'char', 'backspace middle']);
});

test('JavaDoc start tags, void elements, inline tags and type parameters', async () => {
  const { javaTyped } = await java;
  const type = marked => after(['tag', ['>'], marked], javaTyped).text;
  for (const [head, name] of [['b', 'b'], ['B', 'B'], ['a href="url"', 'a'], ['my-tag', 'my-tag'], ['code', 'code'], ['p', 'p'], ['h2', 'h2'], ['li', 'li']]) {
    assert.equal(type(`/** <${head}| */`), `/** <${head}>|</${name}> */`);
  }
  assert.equal(type('/** <b|later</b> */'), '/** <b>|</b>later</b> */');
  assert.equal(type('/** @param x <i| */'), '/** @param x <i>|</i> */');
  assert.equal(type('/** {@code x} <i| */'), '/** {@code x} <i>|</i> */');
  for (const marked of ['/** <BR| */', '/** <img src="x"| */', '/** <hr| */', '/** <b/| */', '/** </b| */',
    '/** @param <T| */', '/**\n * @param <T|\n */', '/** {@literal <b|} */', '/** {@link Foo <b|} */', '/** {@code\n * <b|\n * } */',
    '/** {@code abc {x} <b|} */', '/** <a title=">"| */', '/* <b| */', '// <b|', 'String s = "/** <b| */";']) {
    assert.equal(type(marked), marked.replace('|', '>|'), marked);
  }
});

test('Enter of SQL does what it did in DataGrip', async () => {
  const { sqlEnter } = await sql;
  for (const [dialect, off, own] of [['sqlite', ['column list end'], ['line comment end', 'line comment only', 'line comment before', 'blank', 'item blank end', 'second line from', 'empty']],
    // DataGrip leaves the rest of a MySQL comment as code, which breaks the statement; here it stays a comment.
    ['mysql', ['comment', 'comment glued'], []]]) {
    const wrong = [], left = [];
    for (const row of plainRows(seen[dialect]).filter(([, keys]) => keys.join() === 'Enter')) { const found = after(row, (text, at) => sqlEnter(text, at, { unit: 4, dialect })); if (found.left) left.push(row[0]); else if (found.text !== row[3]) wrong.push(row[0]); }
    assert.deepEqual([wrong, left], [off, own], dialect);
  }
  assert.equal(joined(...applied(...split('-- one| two'), sqlEnter('-- one two', 6, { unit: 4, dialect: 'mysql' }))), '-- one\n-- |two');
});

test('the settings of Smart Keys turn single rules off', async () => {
  const { javaEnter } = await java, { sqlEnter } = await sql, run = (enter, marked, more) => { const [text, at] = split(marked), edit = enter(text, at, { unit: 4, ...more }); return edit && joined(...applied(text, at, edit)); };
  assert.equal(run(javaEnter, 'class A {|', { closeBrace: false }), 'class A {\n    |'); assert.equal(run(javaEnter, '/**|\nvoid go(int a) {}', { stub: false }), '/**\n * |\n */\nvoid go(int a) {}'); assert.equal(run(javaEnter, '/**|\nint a;', { closeComment: false }), '/**\n * |\nint a;'); assert.equal(run(javaEnter, '/*|', { closeComment: false }), undefined);
  assert.equal(run(sqlEnter, "select 'one| two'", { dialect: 'sqlite', concatenate: false }), "select 'one\n|two'"); assert.equal(run(sqlEnter, 'create trigger t after insert on a begin|', { dialect: 'sqlite', closeBlock: false }), 'create trigger t after insert on a begin\n    |');
  assert.equal(run(sqlEnter, 'CREATE PROCEDURE p() BEGIN|', { dialect: 'mysql' }), 'CREATE PROCEDURE p() BEGIN\n    |\nEND;');
});

test('an indentation of two and the depth of empty lines follow the code around them', async () => {
  const { javaEnter, javaIndent } = await java, { sqlIndent } = await sql, run = (marked, unit) => { const [text, at] = split(marked); return joined(...applied(text, at, javaEnter(text, at, { unit }))); };
  assert.equal(run('class A {\n  void go() {|\n}', 2), 'class A {\n  void go() {\n    |\n  }\n}'); assert.equal(run('class A {\n  int a = 1 +|;\n}', 2), 'class A {\n  int a = 1 +\n      |;\n}');
  const depth = (marked, unit = 4) => { const [text, at] = split(marked); return javaIndent(text, at, unit); };
  assert.deepEqual([depth('class A {\n|\n}'), depth('class A {\n    void go() {\n|\n    }\n}'), depth('class A {\n    void go() {\n        if (a)\n|\n    }\n}'), depth('|')], [4, 8, 12, 0]);
  assert.deepEqual([['select id,\n|\nfrom crate;', 4], ['select 1;\n|', 0], ['|', 0]].map(([marked, wanted]) => { const [text, at] = split(marked); return sqlIndent(text, at, { unit: 4, dialect: 'sqlite' }) === wanted; }), [true, true, true]);
});

test('Enter and Backspace go by the line that a head of several lines begins on', async () => {
  const { javaEnter, javaBackspace } = await java, run = marked => { const [text, at] = split(marked), edit = javaEnter(text, at, { unit: 4 }); return joined(...applied(text, at, edit)); };
  assert.equal(run('class Kettle {\n    void boil(int level,\n              int time) {|\n}\n'), 'class Kettle {\n    void boil(int level,\n              int time) {\n        |\n    }\n}\n');
  assert.equal(run('class Kettle {\n    void boil() {\n        if (hot &&\n                full) {|}\n    }\n}\n'), 'class Kettle {\n    void boil() {\n        if (hot &&\n                full) {\n            |\n        }\n    }\n}\n');
  assert.equal(run('class Kettle {\n    void boil() {\n        if (hot &&\n                full) {\n            pour();|\n        }\n    }\n}\n'), 'class Kettle {\n    void boil() {\n        if (hot &&\n                full) {\n            pour();\n            |\n        }\n    }\n}\n');
  assert.equal(run('class Kettle extends Pot\n        implements Tool {|'), 'class Kettle extends Pot\n        implements Tool {\n    |\n}'); assert.equal(run('class Kettle {\n    int cups =\n            switch (level) {|\n}\n'), 'class Kettle {\n    int cups =\n            switch (level) {\n                |\n            }\n}\n', 'a switch in an expression has its own line');
  const [text, at] = split('class Kettle {\n    void boil(int level,\n              int time) {\n                      |pour();\n    }\n}\n'); assert.equal(joined(...applied(text, at, javaBackspace(text, at, 4))), 'class Kettle {\n    void boil(int level,\n              int time) {\n        |pour();\n    }\n}\n');
});

test('a path in a comment and a backslash before the end of a text hide no code', async () => {
  const { javaEnter, javaTokens } = await java, run = marked => { const [text, at] = split(marked); return joined(...applied(text, at, javaEnter(text, at, { unit: 4 }))); };
  assert.equal(run('class Kettle {\n    /**\n     * Takes /cups/** and more.|\n     */\n    void boil() {\n    }\n}\n'), 'class Kettle {\n    /**\n     * Takes /cups/** and more.\n     * |\n     */\n    void boil() {\n    }\n}\n', 'no second end of the comment');
  assert.equal(run('class Kettle {\n    String text = """\n            one\\\\""";\n    void boil() {|\n}\n'), 'class Kettle {\n    String text = """\n            one\\\\""";\n    void boil() {\n        |\n    }\n}\n');
  assert.deepEqual(javaTokens('"""\n one\\\\""" + """\n two\\""" three\\\\\\""" four"""').map(token => token.value), ['"""\n one\\\\"""', '+', '"""\n two\\""" three\\\\\\""" four"""'], 'only an odd number of them takes the quote');
  assert.equal(run('class Kettle {\n    /**|\n    int boil(int level/* in cups */) {\n    }\n}\n'), 'class Kettle {\n    /**\n     * |\n     * @param level\n     * @return\n     */\n    int boil(int level/* in cups */) {\n    }\n}\n', 'one that was just begun is closed, whatever comment follows');
  assert.deepEqual(javaTokens('/* one\n int two; /* three */').map(token => [token.kind, token.open === true]), [['block', true], ['word', false], ['word', false], ['sign', false], ['block', false]], 'a comment that was never closed ends before the next one');
});

test('a text that is being written keeps Enter, Backspace and the signs from failing', async () => {
  const { javaEnter, javaBackspace, javaTyped, javaClosing, docTags } = await java, { sqlEnter } = await sql;
  const texts = ['class A { void go( { [ } ) ] "one \'a /* b', '}}}}((((', '"""', '/**', '@', 'case', 'a ? b : c ? d', '<<<>>>', 'x -> { y -> {', "select 'a", '((((select', 'begin begin end if then', '/* /* */', '"a\\', 'switch (a) { case 1 -> { default: ', '{ foo(a, b', '-> { ) {', 'enum A { B(1), C(, ) { , { D', '<T> { case A, B -> { new A<B[]>( ) {'];
  for (const text of texts) for (let at = 0; at <= text.length; at++) { for (const dialect of ['sqlite', 'mysql', 'postgresql']) sqlEnter(text, at, { unit: 4, dialect }); javaEnter(text, at, { unit: 4 }); javaBackspace(text, at, 4); for (const sign of ['{', '<', '>', ';', '"']) javaTyped(text, at, sign); for (const sign of ['}', ':']) javaClosing(text, [at], sign, 4); docTags(text.slice(at)); }
});

test('a typed } goes over the one that is there, but for one that is missing', async () => {
  const { javaTyped } = await java, method = code => `class Shelf {\n    int[] marks;\n\n    void fill(int more) {\n        ${code}\n    }\n}\n`;
  /** The code after a } was typed: over the one behind the caret, or as one more. */
  const typed = marked => { const [text, at] = split(marked), now = `${text.slice(0, at)}}${text.slice(at)}`, edit = javaTyped(now, at + 1, '}', 4); return edit ? joined(...applied(now, at + 1, edit)) : joined(now, at + 1); };
  const over = ['int[] all = {|};', 'int[] all = {1, 2|};', 'int[] all = new int[]{1|};', 'int[][] all = {{1|}, {2}};', 'int[][] all = {{1}|};', 'Runnable run = () -> {|};', 'later(() -> {|});', 'later(() -> { more(); |}, 2);', 'if (more > 1) {\n            more();\n        |}', 'if (more > 1) { |}', 'later(new Runnable() { public void run() {|} });', 'String text = "{"; if (more > 1) {|}', '// {\n        if (more > 1) {|}'];
  for (const code of over) assert.equal(typed(method(code)), method(code.replace('|}', '}|')), code);
  // One brace is missing, so the typed one is new: around it, or in the call that it stands in.
  for (const code of ['int[][] all = {{1|};', 'if (more > 1) { while (more > 2) {|}', 'later(() -> { if (more > 1) {|});', 'Runnable run = () -> { if (more > 1) {|};', 'later(() -> { if (more > 1) {\n            more();\n        |}\n        );']) assert.equal(typed(method(code)), method(code.replace('|', '}|')), code);
  for (const code of ['// {|}', '/* {|} */', 'String text = "{|}";', "char sign = '|}';", 'more();|']) assert.equal(typed(method(code)), method(code.replace('|', '}|')), code);
  assert.equal(typed('class Shelf {|}'), 'class Shelf {}|'); assert.equal(typed('class Shelf { void fill() {|}'), 'class Shelf { void fill() {}|}');
  // What { brings goes together with the keys that follow, as they are typed in one go.
  const keys = marked => { let [text, at] = split(marked); return { press(...signs) { for (const sign of signs) { text = text.slice(0, at) + sign + text.slice(at); at++; const edit = javaTyped(text, at, sign, 4); if (edit) [text, at] = applied(text, at, edit); } return joined(text, at); } }; };
  assert.equal(keys(method('int[] all = |')).press('{', '1', '}', ';'), method('int[] all = {1};|')); assert.equal(keys(method('Runnable run = () -> |')).press('{', '}', ';'), method('Runnable run = () -> {};|')); assert.equal(keys(method('int[][] all = |')).press('{', '{', '1', '}', '}'), method('int[][] all = {{1}}|'));
});

test('the signs that bring the closing one', () => {
  const pairs = typedPairs(), signs = list => list.map(pair => pair.open).join('');
  assert.equal(signs(pairs.java), '(["\''); assert.equal(signs(pairs.sql), '([{"\'`'); for (const pair of [...pairs.java, ...pairs.sql]) assert.deepEqual(pair.notIn, [2, 1], 'alone in a string and in a comment');
});

test('a quote behind a word or a number is closed too', async () => {
  // Observed in IntelliJ IDEA and in a SQLite console of DataGrip 2026.3.
  const { typedQuote } = await java, { smartSqlTokens } = await sql, run = (marked, sign, tokens) => { const [text, at] = split(marked), typed = text.slice(0, at) + sign + text.slice(at), edit = typedQuote(typed, at + 1, sign, tokens); return joined(...edit ? applied(typed, at + 1, edit) : [typed, at + 1]); };
  for (const [marked, sign, wanted] of [['name|;', '"', 'name"|";'], ['name|', "'", "name'|'"], ['int a = 1|;', '"', 'int a = 1"|";'], ['name|name;', '"', 'name"|name;'], ['String s = "a|";', '"', 'String s = "a"|";'], ['String s = "a|";', "'", 'String s = "a\'|";'], ['// it|', "'", "// it'|"], ['name|.length()', '"', 'name"|.length()'], ['name|(1)', '"', 'name"|(1)'],
    // The quote that ends a literal is not the first one of another, whatever the last sign in the literal is.
    ['char c = \'"|', "'", 'char c = \'"\'|'], ['String s = "say \'x\'|', '"', 'String s = "say \'x\'"|'], ['String s = "\'|', '"', 'String s = "\'"|'], ['s = "name = \'" + name + "\'|', '"', 's = "name = \'" + name + "\'"|'], ['String s = "`t`|', '"', 'String s = "`t`"|'], ['char c = \'"\'|', '"', 'char c = \'"\'"|"'], ['String s = "a"|', "'", 'String s = "a"\'|\''],
    // A backslash that is written with another one takes no quote for itself.
    ['String s = "a\\\\|";', '"', 'String s = "a\\\\"|;'], ["char c = '\\\\|';", "'", "char c = '\\\\'|;"], ['String s = "a\\|";', '"', 'String s = "a\\"|";'], ['String s = "\\\\\\|";', '"', 'String s = "\\\\\\"|";'], ['String s = "\\\\|"b";', '"', 'String s = "\\\\"|b";']]) assert.equal(run(marked, sign), wanted, marked);
  const read = isMySql => text => smartSqlTokens(text, isMySql);
  for (const [marked, sign, wanted, isMySql] of [['select id|;', "'", "select id'|';"], ['select x|', "'", "select x'|'"], ['select 1|;', '"', 'select 1"|";'], ["select 'a|';", '"', "select 'a\"|';"], ['-- a|', "'", "-- a'|"], ['# a|', "'", "# a'|", true],
    ["select '\"|", "'", "select '\"'|"], ["select 'say \"x\"|", "'", "select 'say \"x\"'|"], ['select "it\'s \'|', '"', 'select "it\'s \'"|'], ["select '\"|", "'", "select '\"'|", true], ["select `a'|", '`', "select `a'`|", true], ["select 'a'|", '"', "select 'a'\"|\""], ["select 'a\\\\|'", "'", "select 'a\\\\'|", true], ["select 'a\\|'", "'", "select 'a\\'|'", true], ["select 'a\\\\|''b'", "'", "select 'a\\\\'|''b'"]]) assert.equal(run(marked, sign, read(isMySql)), wanted, marked);
});
