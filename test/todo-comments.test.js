'use strict';

// Which words of a text are a TODO item, with the lines below that belong to it (src/db/comment-pieces.js, src/db/todo-model.js). In the texts ⟦ ⟧ stand around
// what has the color: each text is read without the brackets, and what is found gets them back.

const assert = require('node:assert/strict');
const test = require('node:test');
const { kindOfLanguage } = require('../src/db/comment-pieces');
const { DEFAULT_PATTERNS, languageForFile, scanTodoText } = require('../src/db/todo-model');

function told(text, name, patterns = DEFAULT_PATTERNS, options) {
  const lines = text.split('\n');
  const parts = scanTodoText(text, name, patterns, options).flatMap(({ line, column, length, more }) => [{ line, column, length }, ...more]);
  for (const { line, column, length } of parts.sort((one, other) => other.line - one.line || other.column - one.column))
    lines[line - 1] = `${lines[line - 1].slice(0, column - 1)}⟦${lines[line - 1].slice(column - 1, column - 1 + length)}⟧${lines[line - 1].slice(column - 1 + length)}`;
  return lines.join('\n');
}
const same = (name, text, ...more) => assert.equal(told(text.replace(/[⟦⟧]/gu, ''), name, ...more), text, name);

test('an item goes from its word to the end of the comment, not of the line', () => {
  same('Box.java', 'int a; // it is a ⟦TODO weigh the lid⟧\nint b; /* ⟦todo: sides ⟧*/ int c; // ⟦FIXME⟧\n/** ⟦TODO⟧*/ int TODO = 1; // TODOS, xTODO, TODO_1');
  // Two patterns find their words in one comment, each by itself.
  const both = scanTodoText('// TODO sides FIXME lid', 'Box.java', DEFAULT_PATTERNS);
  assert.deepEqual(both.map(({ patternId, column, length }) => [patternId, column, length]), [['todo', 4, 20], ['fixme', 15, 9]]);
});

test('a line below belongs to the item when its words begin further in', () => {
  same('Box.java', '    // so ⟦TODO weigh the box⟧\n    //     ⟦and the lid⟧\n    //          ⟦twice⟧\n    //    here no more');
  same('Box.java', '    // ⟦TODO weigh⟧\n    // the box');
  same('Box.java', '    // ⟦TODO weigh⟧\n    //\n    //    the box');
  same('Box.java', '    // ⟦TODO weigh⟧\n    int a;\n    //    the box');
  // Its comment does not begin further in than that of the item; one that begins before it is good enough.
  same('Box.java', '    // so ⟦TODO weigh⟧\n     //        the box'); same('Box.java', '        // ⟦TODO weigh⟧\n    //          ⟦the box⟧');
  same('Box.java', 'int a; // ⟦TODO weigh⟧\nint b; //    ⟦the box⟧'); same('Box.java', '// ⟦TODO weigh⟧\nint b; //    the box');
  // An item of its own ends the one above it, and its further lines are its own.
  same('Box.java', '// ⟦TODO weigh⟧\n//   ⟦FIXME the box⟧\n//    ⟦and the lid⟧');
  // Letters count, not places on the screen.
  same('Box.java', '\t// ⟦TODO weigh⟧\n\t//\tthe box'); same('Box.java', '\t// ⟦TODO weigh⟧\n\t//\t\t⟦the box⟧');
});

test('the lines of one comment between its signs, with and without stars', () => {
  same('Box.java', '/**\n * ⟦TODO weigh⟧\n *  ⟦the box⟧\n  *   ⟦and the lid⟧\n * @param a ⟦TODO name it⟧\n */');
  same('Box.java', '/* so ⟦TODO weigh⟧\n         ⟦the box ⟧*/ int a;\n//        ⟦and the lid⟧'); same('Box.java', '/* ⟦TODO weigh⟧\n   the box */');
  // Another comment behind it on the line is the next one, and it is not below.
  same('Box.java', '/* ⟦TODO weigh ⟧*/ int a; // or not\n//       the box'); same('Box.java', '/* ⟦TODO weigh⟧\n        ⟦the box ⟧*/ // or not\n//       the lid');
  // Right of the item a star is a word.
  same('Box.java', '/* ⟦TODO weigh⟧\n        ⟦* the box⟧\n   * the lid\n */');
  same('Box.kt', '/** ⟦TODO weigh */⟧\n/* so /* ⟦TODO weigh */ the box ⟧*/ val a = 1 // ⟦TODO lid⟧');
  same('box.css', '/* ⟦TODO weigh ⟧*/\n/*    ⟦the box ⟧*/'); same('Box.java', '///// ⟦TODO weigh⟧\n//      ⟦the box⟧');
});

test('with the row of the settings off an item is its first line', () => {
  const text = '// TODO weigh\n//   the box\n// FIXME lid';
  assert.deepEqual(scanTodoText(text, 'Box.java', DEFAULT_PATTERNS).map(({ text, more }) => [text, more]), [['TODO weigh\nthe box', [{ line: 2, column: 6, length: 7 }]], ['FIXME lid', []]]);
  same('Box.java', '// ⟦TODO weigh⟧\n//   the box\n// ⟦FIXME lid⟧', DEFAULT_PATTERNS, { multiline: false });
});

test('strings hold no comment, whatever is written in them', () => {
  same('Box.java', 'String a = """\n  it"s // TODO no\n  \\""" // TODO no\n  """; // ⟦TODO weigh⟧\nchar b = \'"\'; // ⟦TODO lid⟧\nString c = "half // TODO no\n; // ⟦TODO the next line begins anew⟧');
  same('Box.kt', 'val a = "it\'s ${ if (b) "// TODO no" else "}" } // TODO no" // ⟦TODO weigh⟧\nval c = """\n"it\'s" // TODO no\n""" // ⟦TODO lid⟧');
  same('box.ts', 'const a = `x ${ b ? `y // TODO no` : { c: 1 }.c /* ⟦TODO weigh ⟧*/ } // TODO no\n// TODO no\n`, d = /[/]\'/g.test(e) ? 4 / 2 / 1 : 0; // ⟦TODO lid⟧');
  same('box.groovy', 'def a = \'\'\'\n// TODO no\n\'\'\', b = "${ c ? "it\'s" : 1 }", d = $/ it\'s // TODO no /$ // ⟦TODO weigh⟧\ndef e = f =~ /x\\/\\/ TODO no/ // ⟦TODO lid⟧');
  same('box.sql', 'SELECT \'it\'\'s -- TODO no\n-- TODO no\', "TODO", q\'[it\'s -- TODO no]\', `b` /* ⟦TODO weigh ⟧*/; -- ⟦TODO lid⟧\n--⟦TODO sides⟧\n--   ⟦all of them⟧\nSELECT TODO;');
  same('box.toml', 'a = \'C:\\\' # ⟦TODO weigh⟧\n#             ⟦the box⟧\nb = """\n# TODO no\n""" # ⟦TODO lid⟧');
});

test('XML, pages and Markdown', () => {
  same('box.xml', '<a b="TODO no">TODO no\n<!-- so ⟦TODO weigh⟧\n         ⟦the box⟧\n  the lid -->\n<![CDATA[ TODO no <!-- TODO no -->\n ]]><!-- ⟦TODO sides ⟧--></a>'); same('pom.xml', '<!-- ⟦TODO weigh ⟧-->\n<!--    ⟦the box ⟧-->');
  // Inside of a page the closing sign has the color, too, and a line comment has no further lines.
  same('box.html', '<a title="<!-- TODO no -->">TODO no</a><!-- ⟦TODO weigh ⟧-->\n<script type="module">\nlet a = "it\'s"; // ⟦TODO lid⟧\n//       the box\n/* ⟦TODO sides⟧\n     ⟦of it */⟧ let b = "</script>\n<style>/* ⟦TODO look */⟧</style>\n<script type="text/template">// TODO no</script><p>it\'s // TODO no</p><!-- ⟦TODO end ⟧-->');
  same('box.md', '# TODO no\n```java\n// TODO no\n```\n<!-- ⟦TODO weigh⟧\n        ⟦the box ⟧-->\n[//]: # (⟦TODO lid⟧)');
});

test('settings, scripts and other small languages', () => {
  same('box.properties', '# ⟦TODO weigh⟧\n#    the box\n  ! ⟦TODO lid⟧\na=TODO # TODO no\nb=c \\\n  # TODO no\n#⟦TODO sides⟧');
  same('box.yaml', 'a: it\'s # ⟦TODO weigh⟧\nb#TODO: \'it\'\'s # TODO no\' # ⟦TODO lid⟧\nc: >-\n  # TODO no\n\n  # TODO no\nd:\n  - |\n    # TODO no\n  - "e\n    # TODO no" # ⟦TODO sides⟧');
  same('box.json', '{ "a//": "// TODO no", "b": 1 } // ⟦TODO weigh⟧\n/* ⟦TODO lid⟧\n     ⟦and sides */⟧'); same('box.scss', '/* ⟦TODO weigh */⟧ a { b: "// TODO no" } // ⟦TODO lid⟧');
  same('box.sh', 'a=${b#TODO} c=$# # ⟦TODO weigh⟧\necho it\\\'s "\n# TODO no\n" # ⟦TODO lid⟧\ncat <<END; let d=1<<2\nit\'s # TODO no\nEND\n(e);# ⟦TODO sides⟧');
  same('Dockerfile', 'FROM box # TODO no\n# ⟦TODO weigh⟧'); same('.gitignore', '# ⟦TODO weigh⟧'); same('box.http', '### TODO no\n# ⟦TODO weigh⟧\nGET http://box/TODO // TODO lid');
  same('box.txt', '⟦TODO weigh⟧\n  ⟦the box⟧\nand the lid ⟦TODO⟧');
});

test('a request has comments before it, among its headers and before its body', () => {
  same('box.http', '// ⟦TODO weigh⟧\n@host = box # TODO no\n< {%\n  // TODO no\n%}\nPUT http://box/a // TODO no\n    ?b=c # TODO no\nA: b// TODO no\nC: d // ⟦TODO lid⟧\n# ⟦TODO sides⟧\n\n# ⟦TODO look⟧\n{ "a": 1 } // TODO no\n\n# TODO no\n> {% // TODO no %}\n### next // TODO no\n  # ⟦TODO again⟧\nhttp://box');
});

test('the words between the tags of JSX are no comments, each is a text of its own', () => {
  same('Box.jsx', 'const a = <b title="// TODO no">it\'s // ⟦TODO⟧ x {/* ⟦TODO weigh ⟧*/}</b>; // ⟦TODO lid⟧\nreturn (\n  <>\n    // ⟦TODO:⟧ in words\n    {rows.map(row => <i key={row}>{row} http://box/⟦TODO&⟧amp <br/></i> /* ⟦TODO sides ⟧*/)}\n    <Box\n      a={() => { // ⟦TODO in a function⟧\n      }} // ⟦TODO between two attributes⟧\n    />\n  </>\n); // ⟦TODO behind it⟧'.replace('TODO&⟧amp', 'TODO⟧&amp;'));
  same('Box.tsx', 'const a = <T,>(b: T) => b; // ⟦TODO weigh⟧\ntype C = <T>(b: T) => void; // ⟦TODO lid⟧\nif (a <b) d(<Box<string> e={f => f > 1}>⟦TODO⟧</Box>); // ⟦TODO sides⟧\nconst g = h as Array<string>, i = /<b>[/]/; // ⟦TODO look⟧');
  // Each line is looked at by itself, whatever stood at the end of the one before.
  same('Box.tsx', 'const wide = <Box>(the sides) and the lid</Box>;\nconst a = <T>(b: T) => b; // ⟦TODO weigh⟧');
  // In other files "<" compares, or it is a type.
  same('box.ts', 'const a = <Box>b; // ⟦TODO weigh⟧');
});

test('a file is known by its name, in any folder', () => {
  assert.deepEqual(['C:\\a.b\\Box.JAVA', '/a/Dockerfile', '/a.sql/box', 'app.gradle.kts', 'my.duckdb.sql', 'box.tsx', 'box.bin', ''].map(languageForFile), ['java', 'first', 'plain', 'kotlin', 'sql', 'tagged', undefined, undefined]);
  assert.deepEqual(['typescript', 'typescriptreact', 'javascript', 'javascriptreact', 'java', 'cobol'].map(kindOfLanguage), ['script', 'tagged', 'tagged', 'tagged', 'java', undefined]);
  // Whatever holds a text may have an item in each of its lines, but not a picture, a program or a key.
  for (const name of ['README', 'LICENSE', 'box.conf', 'box.adoc', 'box.bat', 'box.ps1', 'box.lua', 'box.other']) same(name, 'rem ⟦TODO weigh⟧\n// ⟦TODO lid⟧');
  assert.deepEqual(['a.png', 'a.CLASS', 'a.jar', 'a.pem', 'a.p12', 'a.db'].filter(languageForFile), []);
});

test('a pattern of the settings colors what it finds and no more, each time it finds it', () => {
  const patterns = [{ id: 'cost', pattern: '\\bCOST\\b', icon: 'star', caseSensitive: true }, { id: 'any', pattern: 'z*', icon: 'star', caseSensitive: false }];
  same('Box.java', '// ⟦COST⟧ 1 and ⟦COST⟧ 2, cost 3', patterns);
  const long = `// TODO ${'x'.repeat(2000)}`; assert.equal(scanTodoText(long, 'Box.java', DEFAULT_PATTERNS)[0].length, long.length - 3);
  // A word counts wherever it stands in a long line, and once.
  const far = `${'xTODO '.repeat(3000)}COST 1 COST`; assert.deepEqual(scanTodoText(far, 'box.txt', [...DEFAULT_PATTERNS, ...patterns]).map(item => item.column), [18001, 18008]);
  for (let at = 505; at < 520; at++) same('box.txt', `${'y'.repeat(at)} ⟦TODO weigh the box⟧`); for (let at = 1016; at < 1032; at++) same('box.txt', `${'y'.repeat(at)} ⟦COST⟧ ⟦COST⟧`, patterns);
});

test('the lines of an item belong to it also when only one pattern is looked for', () => {
  const only = new Set(['todo']), text = '// TODO weigh\n//   FIXME the box\n//    the lid';
  assert.deepEqual(scanTodoText(text, 'Box.java', DEFAULT_PATTERNS, { filterPatternIds: only }).map(item => item.text), ['TODO weigh']);
});

test('a line that is a whole file is read in a moment', () => {
  const read = (name, text, patterns = DEFAULT_PATTERNS) => { const since = performance.now(), { length } = scanTodoText(text, name, patterns); assert.ok(performance.now() - since < 1500, `${name} ${text.slice(0, 9)} ${performance.now() - since}`); return length; };
  assert.equal(read('box.js', 'x=(/[a;'.repeat(60000)), 0); assert.equal(read('box.js', `${'(/[/]/,'.repeat(60000)}//TODO`), 1); assert.equal(read('box.jsx', '(<T>('.repeat(60000)), 0); assert.equal(read('box.jsx', `<b>${'a TODO {b} '.repeat(20000)}</b>`), 20000);
  assert.equal(read('box.txt', 'x'.repeat(200000), [{ id: 'far', pattern: 'x+TODO', icon: 'star', caseSensitive: true }]), 0);
});

test('a text of 10,000 lines is read in a moment', () => {
  const part = '  /** What it does.\n   *  More of it. */\n  void go(String a) {\n    String b = "it\'s // no"; // so\n    // TODO weigh\n    //   the box\n  }\n', text = part.repeat(1429);
  const took = Array.from({ length: 5 }, () => { const since = performance.now(); assert.equal(scanTodoText(text, 'Box.java', DEFAULT_PATTERNS).length, 1429); return performance.now() - since; });
  assert.ok(Math.min(...took) < 250, `took ${took.map(Math.round)} ms`);
  // A file may be one line, and its signs stand far from its beginning.
  for (const [name, piece] of [['box.js', 'a=b/c;'], ['box.yaml', 'a"#b '], ['box.properties', 'a#!'], ['box.sh', 'a#"b" '], ['box.html', '<a b="c">d</a>'], ['Box.kt', '"${a}"+'], ['box.sql', '\'a\'/*b*/']]) {
    const since = performance.now(); assert.deepEqual(scanTodoText(piece.repeat(100000), name, DEFAULT_PATTERNS), []); assert.ok(performance.now() - since < 2000, name);
  }
});
