'use strict';

// Which commands two dots list behind a piece of Java code, and what the ones write that need no window (src/java/command-completion.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const C = require('../src/java/command-completion');
const { changed } = require('../src/java/introduce');
const { commandEditor } = require('./helpers/java-command-editor');

const wrapped = (code, head = 'int fill(int more, String label)') => `package shop;\n\nimport java.util.List;\n\npublic class Crate {\n    private int weight;\n    private final String name = "crate";\n\n    ${head} {\n        ${code}\n    }\n\n    void rest() {\n    }\n}\n`;
/** The place of the "|" in a text, once the dots are typed there. */
function placed(marked, typed = '..') {
  const at = marked.indexOf('|'), text = marked.slice(0, at) + marked.slice(at + 1), found = C.dotsAt(marked.slice(0, at) + typed + marked.slice(at + 1), at + typed.length); if (found) { assert.equal(found.text, text); assert.equal(found.at, at); }
  return { text, at, found, place: found && C.placeAt(text, at) };
}
const idsAt = (marked, typed = '..') => { const { text, at, found, place } = placed(marked, typed); return found && C.commandsFor(text, place, { dots: found.dots, generated: C.generatedAt(text, at, place) }).map(item => item.id); };
const kindAt = (marked, typed) => { const { text, place } = placed(marked, typed); return place && [place.kind, text.slice(place.start, place.end)]; };
const SURROUND = ['doWhile', 'for', 'if', 'ifElse', 'runnable', 'synchronized', 'tryCatch', 'tryCatchFinally', 'tryFinally', 'while', 'braces'].map(kind => `surround:${kind}`), GENERATE = ['all', 'constructor', 'equals', 'getter', 'accessors', 'none', 'setter', 'string'].map(kind => `generate:${kind}`);
/** Edits put into the text, with the caret or the selection shown in it. */
const shown = (text, edits, [start, end]) => { const after = changed(text, edits.map(([from, to, words]) => ({ start: from, end: to, text: words }))); return start === end ? `${after.slice(0, start)}|${after.slice(start)}` : `${after.slice(0, start)}[${after.slice(start, end)}]${after.slice(end)}`; };

test('dots ask for commands only where code stands', () => {
  const dots = (source, editor) => { const at = source.indexOf('|'), found = C.dotsAt(source.replace('|', ''), at, editor); return found && [found.dots, found.filter, found.close, found.text]; };
  // Nobody closes a brace that is typed behind dots in a Java editor, so one behind the caret was written there and stays, however many the code has.
  assert.deepEqual(dots('b;..{|}'), [2, '{', 0, 'b;}']); assert.deepEqual(dots('if (a) {\n  b;..{|}\n}'), [2, '{', 0, 'if (a) {\n  b;}\n}']); assert.deepEqual(dots('s = "{"; /* { */ b;..{|}'), [2, '{', 0, 's = "{"; /* { */ b;}']);
  // A caller whose editor does close braces says so. Then one that closes a block of the code was there before the dots, and only one that is too many for the code is the editor's and goes away.
  const closing = { braces: true }; assert.deepEqual(dots('if (a) {b;..{|}', closing), [2, '{', 0, 'if (a) {b;}']); assert.deepEqual(dots('if (a) {\n  b;..{|}\n}', closing), [2, '{', 1, 'if (a) {\n  b;\n}']); assert.deepEqual(dots('b;..{|}', closing), [2, '{', 1, 'b;']);
  assert.deepEqual(dots('s = "{"; /* { */ b;..{|}', closing), [2, '{', 1, 's = "{"; /* { */ b;'], 'a brace in a string or a comment is no code'); assert.deepEqual(dots("b;..'try|'", { quotes: false }), [2, "'try", 0, "b;'"]);
  assert.deepEqual(dots('a = b..|;'), [2, '', 0, 'a = b;']); assert.deepEqual(dots('a = b.|;'), [1, '', 0, 'a = b;']); assert.deepEqual(dots('a = b.ren|;'), [1, 'ren', 0, 'a = b;']); assert.deepEqual(dots("b;..surround with 'try / |"), undefined, 'a slash begins a comment');
  assert.deepEqual(dots("b;..surround with 'tr|"), [2, "surround with 'tr", 0, 'b;']); assert.deepEqual(dots("b;..'try|'"), [2, "'try", 1, 'b;'], 'the quote that the editor closed goes away'); assert.deepEqual(dots("b;..'try'|"), [2, "'try'", 0, 'b;']); assert.deepEqual(dots('b;..no-ar|'), [2, 'no-ar', 0, 'b;']);
  // A row of dots, a number, the middle of a word, and what the dots can't stand behind.
  for (const source of ['b...|', '1.|', 'x = 12_0.|;', 'b..re|name', 'b..|.c', '"b..|"', '"b..|', "'b..|", '// b..|', '/* b..| */', '/** b..|', '"""\n b..|\n """', 'b.two words|', 'b|', '"a\\"..|"']) assert.equal(dots(source), undefined, source);
  assert.deepEqual(dots('1..|'), [2, '', 0, '1']); assert.deepEqual(dots('a1.|'), [1, '', 0, 'a1']); assert.deepEqual(dots('/* b */ c..|'), [2, '', 0, '/* b */ c']); assert.deepEqual(dots('"b"..|'), [2, '', 0, '"b"']); assert.deepEqual(dots('"""\n b\n """..|'), [2, '', 0, '"""\n b\n """']); assert.deepEqual(dots("'\"'..|"), [2, '', 0, "'\"'"]);
  assert.deepEqual(dots('a\r\n  ..if|\r\nb'), [2, 'if', 0, 'a\r\n  \r\nb']); assert.equal(C.dotsAt(`${' '.repeat(600 * 1024)}b..`, 600 * 1024 + 3), undefined, 'a text over the limit');
});

test('each kind of code has its own commands', () => {
  assert.deepEqual(idsAt(wrapped('int half = more| / 2;')), ['commentBlock', 'reformat', 'rename', 'declaration', 'safeDelete', 'typeInfo', 'extract', 'members', 'variable']);
  assert.deepEqual(idsAt(wrapped('rest();|')), ['commentBlock', 'reformat', ...SURROUND, 'delete', 'members']);
  assert.deepEqual(idsAt(wrapped('if (more > 1) {\n            rest();\n        }|')), ['commentBlock', 'commentLine', 'reformat', 'delete', 'extract', 'members']);
  assert.deepEqual(idsAt(wrapped('rest();').replace('void rest() {\n    }', 'void rest() {\n    }|')), ['commentBlock', 'commentLine', 'reformat', 'rename', 'signature', 'delete', 'move', 'members', 'inline']);
  assert.deepEqual(idsAt(wrapped('rest();').replace('int fill', 'int fill|')), ['commentBlock', 'reformat', 'rename', 'signature', 'move', 'documentation', 'usages', 'reference', 'members', 'inline']);
  assert.deepEqual(idsAt(wrapped('rest();').replace('int more', 'int more|')), ['commentBlock', 'reformat', 'rename', 'signature', 'move', 'usages', 'typeInfo', 'members']); assert.deepEqual(idsAt(wrapped('rest();').replace('String label', 'String| label')), ['commentBlock', 'reformat', 'signature', 'declaration', 'move', 'documentation', 'hierarchy', 'reference', 'members']);
  assert.deepEqual(idsAt(wrapped('rest();').replace('int weight;', 'int weight;|')), ['commentBlock', 'reformat', 'delete', 'members']); assert.deepEqual(idsAt(wrapped('rest();').replace('List;', 'List|;')), ['commentBlock', 'reformat', 'declaration', 'imports', 'documentation', 'safeDelete', 'members']);
  assert.deepEqual(idsAt(wrapped('int half = make(more|);').replace('more|)', 'more)|')), ['commentBlock', 'reformat', ...SURROUND, 'typeInfo', 'extract', 'members', 'inline', 'variable'], 'a call at the end of its statement'); assert.deepEqual(idsAt(wrapped('foo("a"|, 1);')), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'constant', 'field', 'parameter', 'variable']);
  assert.deepEqual(idsAt(wrapped('rest();\n        |\n        rest();')), ['reformat', 'imports', 'members', 'templates']);
  const fields = wrapped('rest();').replace('String name = "crate"', 'String name'); assert.deepEqual(idsAt(fields.replace('class Crate', 'class Crate|')), ['commentBlock', ...GENERATE, 'reformat', 'rename', 'copy', 'move', 'documentation', 'usages', 'hierarchy', 'reference', 'members']);
  const blank = fields.replace('String name;\n', 'String name;\n    |\n'); assert.deepEqual(idsAt(blank), [...GENERATE, 'reformat', 'imports', 'members', 'templates']); assert.deepEqual(idsAt(blank, '.').slice(0, 8), ['constructor', 'equals', 'getter', 'accessors', 'setter', 'all', 'none', 'string'].map(kind => `generate:${kind}`), 'one dot has its own order');
});

test('a record is named like a class, and each parameter is typed like the last', () => {
  // The name of a record has the members that can be made for it, and no setter.
  const named = ['reformat', 'rename', 'copy', 'move', 'documentation', 'usages', 'hierarchy', 'reference', 'members'];
  for (const marked of ['record Load|(int weight, String owner) {\n}', 'class A {\n    record Load|(int weight, String owner) {\n    }\n}']) assert.deepEqual(idsAt(marked), ['commentBlock', ...['constructor', 'equals', 'getter', 'string'].map(kind => `generate:${kind}`), ...named], marked);
  assert.deepEqual(idsAt('interface Sized| {\n}'), ['commentBlock', ...named]);
  // The class of the first parameter has the commands of the method and of the class, as the one of the last has.
  const typed = ['commentBlock', 'reformat', 'signature', 'declaration', 'move', 'documentation', 'hierarchy', 'reference', 'members']; for (const head of ['int fill(String| label, int more)', 'int fill(int more, String| label)', 'int fill(int more, String| label, int most)']) assert.deepEqual(idsAt(wrapped('rest();', head)), typed, head);
  // A text at the end of its statement can become what a text in a call can, and the statement can go into another one.
  assert.deepEqual(idsAt(wrapped('String text = "abc"|;')), ['commentBlock', 'reformat', ...SURROUND, 'typeInfo', 'extract', 'members', 'constant', 'field', 'parameter', 'variable']);
});

test('only what can be written is offered', () => {
  const at = (code, own) => idsAt(`class Crate {\n    ${code}\n}\n`.replace('class Crate', own ?? 'class Crate')).filter(id => id.startsWith('generate:')).map(id => id.slice(9));
  assert.deepEqual(at('|'), ['constructor', 'none', 'string'], 'no fields'); assert.deepEqual(at('int size;\n\n    Crate() {\n    }\n    |'), ['all', 'constructor', 'equals', 'getter', 'accessors', 'setter', 'string'], 'the empty constructor is there'); assert.deepEqual(at('final int size = 1;\n    static int made;\n    |'), ['constructor', 'equals', 'getter', 'accessors', 'none', 'setter', 'string'], 'no constructor for a constant');
  assert.deepEqual(at('|', 'interface Crate'), []); assert.deepEqual(at('|', 'record Crate(int size)'), ['constructor', 'equals', 'getter', 'string']); assert.deepEqual(at('ONE;\n    |', 'enum Crate'), ['constructor', 'none', 'string']); assert.deepEqual(at('Object o = new Object() {\n        |\n    };'), [], 'a class without a name');
  // In front of a comment sign inside the code no comment can be put.
  assert.ok(!idsAt(wrapped('foo(/* a */ 1)|;')).includes('commentBlock')); assert.ok(!idsAt(wrapped('foo("\\u002a/")|;')).includes('commentBlock')); assert.ok(idsAt(wrapped('foo("*")|;')).includes('commentBlock'));
  assert.ok(!idsAt(wrapped('weight| = 3;')).includes('variable')); assert.ok(!idsAt('class A {\n    int a = MOST|;\n}').includes('extract'), 'outside of a method'); assert.deepEqual(['inline', 'move'].filter(id => idsAt(wrapped('rest();').replace('void rest()', 'Crate|()')).includes(id)), [], 'a constructor'); assert.ok(!idsAt('interface A {\n    int size|();\n}').includes('inline'));
  assert.deepEqual(['int half|;', 'run(a| -> a);', 'run((a, b|) -> a);', 'run((int a|) -> a);'].map(code => idsAt(wrapped(code)).includes('typeInfo')), [false, true, true, false], 'a declared name is no expression');
});

test('the code before the dots is found in every form of Java', () => {
  for (const [code, kind, text] of [['int half = weight| + 1;', 'name', 'weight'], ['foo(this.weight|);', 'name', 'this.weight'], ['foo(make().weight|);', 'name', 'make().weight'], ['foo(all[0]|);', 'call', 'all[0]'], ['foo((weight + 1)|);', 'call', '(weight + 1)'], ['Object o = new Crate() {\n            int a;\n        }|;', 'call', 'new Crate() {\n            int a;\n        }'],
    ['run(() -> label|);', 'name', 'label'], ['run((a, b|) -> a);', 'declared', 'b'], ['run(a| -> a);', 'declared', 'a'], ['Runnable r = () -> { rest(); }|;', 'call', '() -> { rest(); }'], ['int a = switch (more) { default -> 1; }|;', 'call', 'switch (more) { default -> 1; }'], ['switch (more) { case 1 -> rest();| default -> {} }', 'rule', 'rest();'], ['switch (more) { default -> {} }|', 'block', 'switch (more) { default -> {} }'],
    ['switch (more) { case MOST|: rest(); }', 'name', 'MOST'], ['switch (o) { case String| s -> rest(); }', 'typeWord', 'String'], ['if (more > 1) { rest(); }| else { rest(); }', 'part', '{ rest(); }'], ['if (more > 1) { rest(); } else { rest(); }|', 'block', 'if (more > 1) { rest(); } else { rest(); }'], ['do { rest(); } while (true);|', 'statement', 'do { rest(); } while (true);'], ['{ rest(); }|', 'block', '{ rest(); }'],
    ['List<String|> all;', 'typeWord', 'String'], ['List<String> all|;', 'declared', 'all'], ['int a, b|;', 'declared', 'b'], ['for (String s| : all) {}', 'declared', 's'], ['String s = """\n            a..b\n            """|;', 'literal', '"""\n            a..b\n            """'], ["char c = '\\u0041'|;", 'literal', "'\\u0041'"], ['foo(true|);', 'literal', 'true'], ['return| more;', 'keyword', 'return'], ['Math.max|(1, 2);', 'called', 'max'],
    ['String grüße| = "";', 'declared', 'grüße']]) assert.deepEqual(kindAt(wrapped(code)), [kind, text], code);
  assert.deepEqual(kindAt('record Pair(int a, String b) {\n    |\n}\n'), ['classBlank', 'record Pair(int a, String b) {\n    \n}']); assert.deepEqual(kindAt('enum E {\n    RED|, GREEN\n}'), ['declared', 'RED']); assert.deepEqual(kindAt('@Deprecated|\nclass A {\n}'), ['typeWord', 'Deprecated']); assert.deepEqual(kindAt('interface A {\n    int size();|\n}'), ['method', 'int size();']);
  assert.deepEqual(kindAt('@Named(value = "a")\npublic final class A {\n    int a;\n}|'), ['type', '@Named(value = "a")\npublic final class A {\n    int a;\n}'], 'the last line has no end'); assert.deepEqual(kindAt('class A {\n    class B {\n        |\n    }\n}'), ['classBlank', 'class B {\n        \n    }']); assert.deepEqual(kindAt('class A<T extends Number|> {\n}'), ['typeWord', 'Number']);
  // A place that is no code of its own has no commands.
  for (const code of ['for (int i = 0;| i < 3; i++) {}', 'if (more > 1)| rest();', 'int \\u0061b| = 1;', 'label\n            |', 'loop|: while (true) break;']) assert.equal(placed(wrapped(code)).place, undefined, code); assert.equal(placed('package shop|;\nclass A {}').place, undefined); assert.equal(placed('import java|.util.List;\nclass A {}').place, undefined);
  // A line that goes on with the one above it is a chain of calls, where a dot asks for members.
  assert.equal(placed(wrapped('List.of(1)\n            |'), '.').place, undefined);
});

test('a name is declared where it is given, and only used in a value', () => {
  const used = ['commentBlock', 'reformat', 'rename', 'declaration', 'safeDelete', 'typeInfo', 'extract', 'members', 'variable'];
  // The value of a declaration uses its names like a call does.
  for (const code of ['int big = Math.max(weight, more|);', 'boolean big = weight > more|;', 'int[] all = {weight, more|, 3};', 'Object big = new Crate(weight, more|);', 'int big = weight >> more|;', 'boolean big = weight < 1 ? weight > more| : false;']) assert.deepEqual(kindAt(wrapped(code)), ['name', 'more'], code);
  for (const code of ['int big = Math.max(weight, more|);', 'int[] all = {weight, more|, 3};', 'Object big = new Crate(weight, more|);']) assert.deepEqual(idsAt(wrapped(code)), used, code);
  assert.deepEqual(kindAt(wrapped('String big = String.format("%d", more|);'), '.'), ['name', 'more'], 'behind one dot too'); assert.deepEqual(kindAt(wrapped('rest(weight < more, more > weight|);')), ['name', 'weight'], 'two comparisons are no type');
  assert.deepEqual(kindAt(wrapped('for (boolean big = weight < more ? more > weight| : false; big; ) rest();')), ['name', 'weight'], 'nor are they with a choice between them, in the head of a for');
  // What a statement, a for or a try declares, whatever its type ends in.
  for (const [code, name] of [['int big = more, small| = 2;', 'small'], ['int big = weight < more ? 1 : 2, small|;', 'small'], ['List<String>[] all| = null;', 'all'], ['for (int row = 0, column| = 9; row < column; row++) rest();', 'column'], ['for (List<String> row| : rows) rest();', 'row'], ['for (String[] row| : rows) rest();', 'row'], ['for (Map<String, ?> row| : rows) rest();', 'row'],
    ['try (List<String> all| = open()) {\n        }', 'all'], ['if (label instanceof Object[] parts|) rest();', 'parts'], ['if (label instanceof List<?> parts| && parts.isEmpty()) rest();', 'parts'], ['switch (label) { case String[] parts| -> rest(); default -> rest(); }', 'parts'], ['run((List<String> a|, int[] b) -> a);', 'a']]) {
    assert.deepEqual(kindAt(wrapped(code)), ['declared', name], code);
  }
  for (const code of ['record Pair(List<String> names|) {\n}', 'record Pair(int size, String[] names|, int more) {\n}', 'record Pair(String... names|) {\n}', 'class A {\n    record Pair(@Deprecated List<String> names|) {\n    }\n}']) assert.deepEqual(kindAt(code), ['declared', 'names'], code);
  assert.deepEqual(kindAt('record Pair(List<String|> names) implements Comparable<Pair> {\n}'), ['typeWord', 'String']);
  // A word that begins a guard is no type, and neither is the name of an annotation.
  assert.deepEqual(kindAt(wrapped('switch (label) { case String s when ready| -> rest(); default -> rest(); }')), ['name', 'ready']); assert.deepEqual(kindAt(wrapped('@Checked String| text = "";')), ['typeWord', 'String']); assert.deepEqual(kindAt('class A {\n    @Wired Store| store;\n}'), ['typeWord', 'Store']);
});

test('the name of a type stays one, whatever else the file declares', () => {
  const inClass = (body, more = '') => `class A {\n${body}\n}\n${more}`, noted = '\n    void a(@Checked String s) {\n    }';
  for (const marked of [inClass(`    List<String|> all;${noted}`), inClass(`    String|[] all;${noted}`), inClass(`    Map<String|, Integer> all;${noted}`), inClass('    void a(@Checked String s) {\n        run(String|::valueOf);\n    }'), inClass('    @Wired Store store;\n    void a(Object o) {\n        Object s = (Store|) o;\n    }'),
    inClass('    List<Order|> all;', 'record Order(int size) {}\n'), inClass('    List<Order|> all;\n    @Made Order order() {\n        return null;\n    }'), inClass('    List<Order|> all;', 'sealed interface Paid permits Order, Other {}\n'), inClass('    List<Order|> all;\n    void a(Object o) {\n        Object s = (@org.checks.Checked Order) o;\n    }')]) {
    assert.equal(kindAt(marked)[0], 'typeWord', marked); assert.deepEqual(idsAt(marked).filter(id => !id.startsWith('generateOne:') && id !== 'safeDelete'), ['commentBlock', 'reformat', 'declaration', 'documentation', 'hierarchy', 'members'], marked);
  }
  // A variable with a capital letter is known by its declaration.
  for (const code of ['int Rows[] = {1};\n        rest(Rows|);', 'String Text = "";\n        rest(Text|);', 'for (String Item : all) rest(Item|);', 'if (label instanceof String Text && rest(Text|)) rest();', 'switch (label) { case String Text -> rest(Text|); default -> rest(); }']) assert.equal(kindAt(wrapped(code))[0], 'name', code);
});

test('a name that is declared has the commands of what it names', () => {
  const every = ['commentBlock', 'reformat', 'rename', 'usages', 'members'], and = (...more) => C.COMMANDS.map(item => item.id).filter(id => every.includes(id) || more.includes(id));
  // A variable of a statement can go safely. One in the head of a for, of a try or of a catch has what every name has, and so has a parameter of a lambda that is given its type.
  for (const code of ['int third| = more / 3;', 'String note|;', 'final int[] sizes| = {1};', 'int big = more, small| = 2;', 'List<String>[] all| = null;']) assert.deepEqual(idsAt(wrapped(code)), and('safeDelete'), code);
  for (const code of ['for (int turn| = 0; turn < more; turn++) rest();', 'for (String word| : label.split(" ")) rest();', 'try (java.io.Reader source| = open()) {\n        }', 'try {\n            rest();\n        } catch (IllegalStateException failed|) {\n        }', 'run((String word|) -> word.length());', 'switch (label) { case String text| -> rest(); default -> rest(); }']) assert.deepEqual(idsAt(wrapped(code)), every, code);
  // A parameter of a lambda without a type shows the one it gets.
  for (const code of ['run(word| -> word.length());', 'run((first, second|) -> first);']) assert.deepEqual(idsAt(wrapped(code)), and('typeInfo'), code);
  // The variable that a test with instanceof declares ends the test and stands for it: the type shown is the one of the test, and the test becomes a method.
  for (const code of ['if (label instanceof CharSequence text|) rest();', 'if (label instanceof CharSequence text| && text.isEmpty()) rest();', 'boolean known = !(label instanceof CharSequence text|);']) {
    const { text, place } = placed(wrapped(code)); assert.deepEqual([place.as, text.slice(place.value.start, place.value.end)], ['test', 'label instanceof CharSequence text'], code); assert.deepEqual(idsAt(wrapped(code)), and('typeInfo', 'extract'), code);
  }
  // A component of a record and a constant of an enum are members: they have documentation and can go, and a component moves with its record.
  for (const code of ['record Load(int weight|, String owner) {\n}', 'record Load(int weight, String owner|) {\n}', 'class A {\n    record Load(@Min(1) java.util.Map<String, Integer> weights|, String owner) {\n    }\n}']) assert.deepEqual(idsAt(code), and('copy', 'delete', 'move', 'documentation'), code);
  for (const code of ['enum Size {\n    SMALL|, LARGE\n}', 'enum Size {\n    SMALL|(1), LARGE(2);\n    Size(int a) {\n    }\n}', 'enum Size {\n    SMALL, LARGE|\n}']) assert.deepEqual(idsAt(code), and('delete', 'documentation'), code);
  // The name of a field has what every name has: its Safe delete stands at its type. A parameter keeps the commands of its method.
  assert.deepEqual(idsAt('class A {\n    int weight|;\n}'), every); assert.deepEqual(idsAt(wrapped('rest();').replace('int more', 'int more|')), ['commentBlock', 'reformat', 'rename', 'signature', 'move', 'usages', 'typeInfo', 'members']);
});

test('the type in front of a name belongs to what is declared there', () => {
  const plain = ['commentBlock', 'reformat', 'declaration', 'documentation', 'hierarchy', 'members'], owned = ['commentBlock', 'reformat', 'declaration', 'documentation', 'safeDelete', 'hierarchy', 'members'], ONE = ['getter', 'accessors', 'setter'].map(kind => `generateOne:${kind}`);
  const named = marked => { const { text, place } = placed(marked); return place.of && text.slice(...place.of); }, inClass = (...members) => `class A {\n${members.map(member => `    ${member}\n`).join('')}}\n`;
  // In front of a variable Safe delete is the one of the variable, also at a word between the brackets of the type. No Copy reference there.
  for (const [code, name] of [['String| note = label;', 'note'], ['final List<String|> notes = null;', 'notes'], ['@Checked String| text = "";', 'text'], ['java.util.Map<String, Crate|> crates = null, more = null;', 'crates']]) { assert.equal(named(wrapped(code)), name, code); assert.deepEqual(idsAt(wrapped(code)), owned, code); }
  // A type in a value declares nothing: not behind the name, and not in what an annotation in front of it is given.
  for (const code of ['rest(new Crate|());', 'Object same = (Crate|) label;', 'List<String> notes = new ArrayList<String|>();', 'run(String|::valueOf);', '@Most(N|) String note = "";']) { assert.equal(named(wrapped(code)), undefined, code); assert.deepEqual(idsAt(wrapped(code)), plain, code); }
  // The name of an annotation has no hierarchy to show.
  assert.deepEqual(idsAt(wrapped('@Checked| String text = "";')), owned.filter(id => id !== 'hierarchy')); assert.deepEqual(idsAt(inClass('@Override|', 'public String toString() {', '    return "";', '}')), plain.filter(id => id !== 'hierarchy'));
  // In front of a field stand the accessors it can get, between the comment and Reformat code: all three while it has none.
  const withOne = [owned[0], ...ONE, ...owned.slice(1)];
  for (const member of ['List| names;', 'List<String|> names;', '@Deprecated List| names;', 'private static java.util.Map<String, Crate|> names;']) { assert.equal(named(inClass(member)), 'names', member); assert.deepEqual(idsAt(inClass(member)), withOne, member); }
  assert.deepEqual(idsAt(inClass('@Deprecated|', 'int more;')), withOne.filter(id => id !== 'hierarchy'), 'an annotation above it'); assert.deepEqual(idsAt(inClass('@Most(N|) List names;')), plain, 'what the annotation is given is no part of the type'); assert.deepEqual(idsAt(inClass('@Most(N) List| names;')), withOne);
  // Only what still writes something is offered: the pair writes the one that is missing. A field that never changes gets no setter.
  const got = (...members) => idsAt(inClass(...members)).filter(id => id.startsWith('generateOne:')).map(id => id.slice(12));
  assert.deepEqual(got('List| names;', 'public List getNames() {', '    return names;', '}'), ['accessors', 'setter']); assert.deepEqual(got('final List| names = null;'), ['getter']); assert.deepEqual(got('List| names;', 'int size;'), ['getter', 'accessors', 'setter'], 'the other field is not asked');
  assert.deepEqual(got('List| names;', 'public List getNames() {', '    return names;', '}', 'public void setNames(List names) {', '    this.names = names;', '}'), []);
  assert.deepEqual(C.COMMANDS.filter(item => item.id.startsWith('generateOne:')).map(item => [item.label, item.key]), [["Generate 'Getter'", undefined], ["Generate 'Getter' and 'Setter'", undefined], ["Generate 'Setter'", undefined]]);
});

test('behind a type that ends in a bracket little is left', () => {
  // The whole type is what a comment takes. It has no declaration to go to, and no Safe delete.
  for (const [marked, type] of [[wrapped('List<String>| all = make();'), 'List<String>'], [wrapped('String[]| all = {};'), 'String[]'], [wrapped('java.util.Map<String, int[]>| all = null;'), 'java.util.Map<String, int[]>'], [wrapped('for (List<String>| row : rows) rest();'), 'List<String>'], ['class A {\n    List<String>| names;\n}', 'List<String>'], ['class A {\n    final String[][]| names = {};\n}', 'String[][]'], ['record Load(List<String>| names) {\n}', 'List<String>']]) {
    assert.deepEqual(kindAt(marked), ['typeEnd', type], marked); assert.deepEqual(idsAt(marked), ['commentBlock', 'reformat', 'members'], marked);
  }
  const { text, at, place } = placed(wrapped('List<String>| all = make();')), made = C.commentOf(text, place, false); assert.equal(shown(text, made.edits, [at + made.move, at + made.move]), wrapped('/*List<String>|*/ all = make();'));
  // Of a parameter it has what works on the method, without the row for a third dot.
  for (const head of ['int fill(int more, List<String>| labels)', 'int fill(List<String>| labels, int more)', 'int fill(@Checked java.util.Map<String, int[]>| sizes)']) { const { place: type } = placed(wrapped('rest();', head)); assert.deepEqual([type.kind, type.canVary], ['parameterType', undefined], head); assert.deepEqual(idsAt(wrapped('rest();', head)), ['commentBlock', 'reformat', 'signature', 'move', 'members'], head); }
  // A comparison ends in the same sign, and so does the type that a method gives back or a value is cast to: these are no such place.
  for (const code of ['boolean big = weight < more & more >| weight;', 'rest((List<String>|) label);', 'rest(all[0]| + more);']) assert.notEqual(placed(wrapped(code)).place?.kind, 'typeEnd', code); assert.equal(placed(wrapped('rest();', 'List<String>| fill(int more)')).place, undefined);
});

test('a value that ends a calculation is not the only one that ends there', () => {
  const has = (code, id) => idsAt(wrapped(code)).includes(id);
  // No variable is offered for the name that ends a sum, a comparison or a shift: the sum ends there too. It is offered where the next sign holds the name tighter, and where the sign before it has one value only.
  for (const code of ['return more + weight|;', 'return more * weight| - 2;', 'boolean big = weight > more|;', 'int big = weight >> more|;', 'int big = weight << more|;', 'boolean big = weight < 1 ? weight > more| : false;', 'rest(more == weight| ? 1 : 2);', 'return "a" + more++ + weight|;']) assert.equal(has(code, 'variable'), false, code);
  for (const code of ['return more - weight| * 2;', 'return -weight|;', 'rest(more, -weight|);', 'return more + -weight|;', 'int half = more| / 2;', 'return (int) weight|;', 'rest(more == 1 ? weight| : 2);', 'return more >>> weight| + 1;']) assert.equal(has(code, 'variable'), true, code);
  // The rest of its commands stays, and at the end of a statement a name has the rows that put the statement into another one, as a call has.
  assert.deepEqual(idsAt(wrapped('return more + weight|;')), ['commentBlock', 'reformat', 'rename', ...SURROUND, 'declaration', 'documentation', 'safeDelete', 'typeInfo', 'extract', 'members']); assert.deepEqual(idsAt(wrapped('return more|;')), ['commentBlock', 'reformat', 'rename', ...SURROUND, 'declaration', 'safeDelete', 'typeInfo', 'extract', 'members', 'variable']);
  // An increment behind its variable is a value that no variable can keep.
  assert.deepEqual(kindAt(wrapped('weight++|;')), ['call', 'weight++']); assert.deepEqual(idsAt(wrapped('weight++|;')), ['commentBlock', 'reformat', ...SURROUND, 'typeInfo', 'extract', 'members']); assert.deepEqual(idsAt(wrapped('rest(weight--|);')), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members']);
});

test('a name that is no variable of the method has documentation', () => {
  const documented = code => idsAt(wrapped(code)).includes('documentation');
  // A field, with or without the object in front of it, and whatever stands behind a dot.
  for (const code of ['rest(weight|);', 'rest(this.weight|);', 'rest(label.length|);', 'rest(Crate.this.name|);', 'return more + weight|;', 'Runnable later = () -> rest(weight|);']) assert.equal(documented(code), true, code);
  // A parameter, a variable of the body, of a loop, of a lambda or of a test is one of the method.
  for (const code of ['rest(more|);', 'int half = 1;\n        rest(half|);', 'for (int turn = 0; turn < 3; turn++) rest(turn|);', 'for (String word : label.split(" ")) rest(word|);', 'run(word -> word|);', 'run((String word, int count) -> rest(count|));', 'if (label instanceof String text) rest(text|);', 'int big = 1, small = 2;\n        rest(small|);', 'try (java.io.Reader source = open()) {\n            rest(source|);\n        }']) assert.equal(documented(code), false, code);
  // A variable of the same name that is declared only behind the place is not the one that is read there.
  assert.equal(documented('rest(weight|);\n        int weight = 1;'), true);
});

test('this and the class of a type are values', () => {
  for (const [code, text] of [['Class<?> type = String.class|;', 'String.class'], ['Class<?> type = int[].class|;', 'int[].class'], ['rest(java.util.List.class|, 1);', 'java.util.List.class'], ['rest(this|);', 'this'], ['rest(Crate.this|);', 'Crate.this'], ['return this|;', 'this']]) assert.deepEqual(kindAt(wrapped(code)), ['literal', text], code);
  // They name no variable and call nothing, as a number does not: what a number can become they can become. Only a constant can't hold the object itself.
  assert.deepEqual(idsAt(wrapped('rest(this|);')), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'field', 'parameter', 'variable']); assert.deepEqual(idsAt(wrapped('rest(String.class|, 1);')), idsAt(wrapped('rest("a"|, 1);')));
  assert.deepEqual(idsAt(wrapped('Class<?> type = String.class|;')), ['commentBlock', 'reformat', ...SURROUND, 'typeInfo', 'extract', 'members', 'constant', 'field', 'parameter', 'variable'], 'at the end of its statement'); assert.deepEqual(idsAt(wrapped('Object me = this|;')), ['commentBlock', 'reformat', ...SURROUND, 'typeInfo', 'extract', 'members', 'field', 'parameter', 'variable']);
  const { text, place } = placed(wrapped('rest(String.class|);')), made = C.commentOf(text, place, false); assert.equal(changed(text, made.edits.map(([start, end, words]) => ({ start, end, text: words }))), wrapped('rest(/*String.class*/);'), 'the comment takes all of it');
  // The words that begin something else stay what they are.
  for (const [code, word] of [['this|(1);', 'this'], ['rest(this|::rest);', 'this'], ['return| this;', 'return']]) assert.deepEqual(kindAt(wrapped(code)), ['keyword', word], code); assert.deepEqual(kindAt('class| A {\n}'), ['keyword', 'class']);
});

test('behind its type this is the receiver of a method', async () => {
  // What the original lists there: the commands of a parameter that work on its method, and those of a value. No logpoint.
  const listed = ['commentBlock', 'reformat', 'signature', 'move', 'typeInfo', 'extract', 'members'], heads = ['void lift(Crate this|, int more)', 'void lift(Crate this|)', 'void lift(@Checked Crate this|, int more)', 'void lift(shop.Crate this|) throws Exception', '<T> void lift(Crate<T> this|, T more)', 'void lift(Crate\n            this|, int more)'];
  for (const marked of [...heads.map(head => wrapped('rest();', head)), wrapped('rest();').replace('void rest() {\n    }', 'abstract void lift(Crate this|);')]) { assert.deepEqual(kindAt(marked), ['receiver', 'this'], marked); for (const dots of ['..', '.']) assert.deepEqual(idsAt(marked, dots), listed, marked); }
  const inner = 'class Crate {\n    class Lid {\n        Lid(Crate Crate.this|, int more) {\n        }\n    }\n}\n'; assert.deepEqual(kindAt(inner), ['receiver', 'Crate.this']); assert.deepEqual(idsAt(inner), listed.filter(id => id !== 'move'), 'a constructor is not moved');
  const lift = wrapped('rest();', 'void lift(Crate this..|, int more)'); assert.deepEqual(await commandEditor(lift).labels(), ['Comment with block comment', 'Reformat code', 'Change signature', 'Move', 'Type info', 'Extract method', 'Go to members']);
  // The commands of the method go to its name, those of the value take the word.
  const taken = async row => { const page = commandEditor(lift), after = await page.take(row); return [after.split('\n')[8].trim(), ...page.ran.map(([id, selected]) => [id.split('.').at(-1), selected].join(' ').trim())]; };
  assert.deepEqual(await taken('Change signature'), ['void lift|(Crate this, int more) {', 'changeSignature']); assert.deepEqual(await taken('Move'), ['void lift|(Crate this, int more) {', 'moveSelected']); assert.deepEqual(await taken('Type info'), ['void lift(Crate [this], int more) {', 'typeHint this']);
  assert.deepEqual(await taken('Comment with block comment'), ['void lift(Crate /*this|*/, int more) {']); assert.deepEqual(await taken('Reformat code'), ['void lift(Crate this|, int more) {'], 'nothing for a single word');
  // Its type and the parameters behind it are what they are without it.
  assert.equal(kindAt(wrapped('rest();', 'void lift(Crate| this, int more)'))[0], 'parameterType'); assert.deepEqual(kindAt(wrapped('rest();', 'void lift(Crate this, int more|)')), ['parameter', 'more']);
  // In a body it is the value it always was, behind a line that still lacks its end too.
  for (const code of ['Crate same = this|;', 'rest((Crate) this|);', 'Object one = more > 1 ? this| : null;', 'int half = more\n        this|;']) { assert.deepEqual(kindAt(wrapped(code)), ['literal', 'this'], code); assert.ok(idsAt(wrapped(code)).includes('variable'), code); }
});

test('what stands in a switch', () => {
  const inSwitch = body => wrapped(`switch (more) {\n            ${body}\n        }`), thrown = 'throw new IllegalStateException();';
  // Behind an arrow only an expression, a block or a throw may stand: nothing can be put around one, and none can go alone. Its whole rule goes.
  for (const [body, code] of [[`case 1 -> ${thrown}|\n            default -> rest();`, thrown], [`case 1 -> rest();\n            default -> ${thrown}|`, thrown], [`case 1 -> weight++;|\n            default -> ${thrown}`, 'weight++;']]) { assert.deepEqual(kindAt(inSwitch(body)), ['rule', code], body); assert.deepEqual(idsAt(inSwitch(body)), ['commentBlock', 'reformat', 'delete', 'members'], body); }
  const { text: both, place: first } = placed(inSwitch(`case 1 -> weight++;|\n            default -> ${thrown}`)), [from, to] = C.deletionOf(both, first); assert.equal(both.slice(0, from) + both.slice(to), inSwitch(`default -> ${thrown}`), 'with its case');
  assert.deepEqual(kindAt(wrapped(`int big = switch (more) {\n            case 1 -> ${thrown}|\n            default -> 5;\n        };`)), ['rule', thrown]); assert.deepEqual(kindAt(wrapped('int big = switch (more) {\n            case 1 -> 4;|\n            default -> 5;\n        };')), ['rule', '4;']);
  for (const body of [`case 1 -> {\n                ${thrown}|\n            }\n            default -> rest();`, `case 1:\n                ${thrown}|\n            default:`]) assert.deepEqual(kindAt(inSwitch(body)), ['statement', thrown], body);
  // The value such a throw ends with is no end of a statement either: nothing is offered to put around it. Behind a colon it is one.
  const ended = body => { const { place } = placed(inSwitch(body)); return [place.kind, place.isLast === true, idsAt(inSwitch(body)).some(id => id.startsWith('surround:'))]; }, value = thrown.slice(0, -1);
  assert.deepEqual(ended(`case 1 -> ${value}|;\n            default -> rest();`), ['call', false, false]); assert.deepEqual(ended(`case 1 -> ${value}|\n            default -> rest();`), ['call', false, false], 'while its semicolon is missing');
  assert.deepEqual(ended(`case 1:\n                ${value}|;\n            default:`), ['call', true, true]);
  // The rest of what a value has stays behind the arrow: for a call, for an object that is made, and for an increment, which no variable can keep.
  const valued = rule => idsAt(inSwitch(`${rule}\n            default -> rest();`)); assert.deepEqual(valued(`case 1 -> ${value}|;`), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'variable']);
  assert.deepEqual(valued('case 1 -> label.trim()|;'), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'inline', 'variable']); assert.deepEqual(valued('case 1 -> weight++|;'), ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members']);
  // A statement behind a colon is one like any other.
  assert.deepEqual(kindAt(inSwitch('case 1:\n                weight++;|\n            default:')), ['statement', 'weight++;']); assert.deepEqual(idsAt(inSwitch('case 1:\n                weight++;|\n            default:')), ['commentBlock', 'reformat', ...SURROUND, 'delete', 'members']);
  // The last statement behind a colon is meant alone, though the case ends with it.
  const block = '{\n                rest();\n            }', choice = `if (more > 2) ${block}`;
  for (const [body, code] of [[`case 1: ${block}|\n            default:`, block], [`default: ${block}|`, block], [`case 1:\n                rest();\n                ${choice}|\n            default:`, choice], [`case 1:\n                switch (more) {\n                    default:\n                }|\n            default:`, 'switch (more) {\n                    default:\n                }']]) {
    assert.deepEqual(kindAt(inSwitch(body)), ['block', code], body); assert.deepEqual(idsAt(inSwitch(body)), ['commentBlock', 'commentLine', 'reformat', 'delete', 'extract', 'members'], body);
  }
  assert.deepEqual(kindAt(inSwitch(`case 1:\n                ${choice}| else {\n                }\n            default:`)), ['part', block], 'an if that goes on'); assert.deepEqual(kindAt(inSwitch(`case 1 -> ${block}|\n            default -> rest();`)), ['part', block], 'behind an arrow');
  assert.equal(kindAt(inSwitch('case 1:\n                class Local {\n                }|\n            default:'))[0], 'type');
});

test('code that is still being typed is read as it is meant', () => {
  for (const [marked, isLast] of [[wrapped('label.trim()|\n        rest();'), true], ['class A {\n    void a() {\n        foo()|', true], [wrapped('int half = more|\n        rest();'), true]]) { const { place } = placed(marked); assert.equal(place?.isLast, isLast, marked); if (isLast) assert.equal(place.isOpen, true); }
  const { text, place } = placed(wrapped('int half = make(more)|\n        rest();')); assert.deepEqual([text.slice(place.start, place.end), text.slice(place.statement.start, place.statement.end)], ['make(more)', 'int half = make(more)']);
  const made = C.surroundOf(text, place, 'while'); assert.match(shown(text, made.edits, made.select), /\n {8}while \(\[true\]\) \{\n {12}int half = make\(more\);\n {8}\}\n {8}rest\(\);\n/u, 'the semicolon is added');
  // A comment behind such code ends its line as well: one to the end of the line, one in stars, and one that goes on over the next line.
  for (const note of [' // note', '// note', ' /* note */', ' /* one */ /* two */ // three', ' /* note\n        goes on */', ' /* open']) { const { text: source, place: noted } = placed(wrapped(`int half = make(more)|${note}`)); assert.deepEqual([noted?.isOpen, noted?.isLast, noted && source.slice(noted.statement.start, noted.statement.end)], [true, true, 'int half = make(more)'], note); }
  assert.equal(placed(wrapped('label.trim()| /* note */ .length();')).place.isOpen, undefined, 'the code goes on behind the comment'); assert.equal(placed(wrapped('| // note')).place, undefined, 'a line with a comment alone is no empty one');
  // The same with the line ends of Windows.
  const windows = placed(wrapped('if (more > 1) {\n            rest();\n        }|').replaceAll('\n', '\r\n')); assert.equal(windows.place.kind, 'block'); assert.equal(placed(wrapped('rest();\n        |').replaceAll('\n', '\r\n')).place.kind, 'codeBlank');
  // The last value of an array lacks nothing: the brace of the array ends it.
  for (const code of ['String[] all = {\n            make(1),\n            make(2)|\n        };', 'rest(new String[] {\n            make(2)|\n        });', 'int[][] all = {\n            {1, make(2)|\n            }\n        };']) { const { text: source, place: value } = placed(wrapped(code)); assert.deepEqual([value?.kind, source.slice(value?.start, value?.end), value?.isOpen], ['call', 'make(2)', undefined], code); }
  assert.deepEqual(idsAt(wrapped('String[] all = {\n            make(2)|\n        };')), idsAt(wrapped('String[] all = {make(2)|};'))); assert.equal(placed(wrapped('switch (more) {\n            case 1:\n                make(2)|\n            default:\n        }')).place.isOpen, true, 'a statement before the next case');
  assert.equal(placed(wrapped('String[] all = {\n            run(() -> {\n                make(2)|\n            })\n        };')).place.isOpen, true, 'a statement inside of a value');
});

/** What is known of a place, without what the end of its statement decides. */
const known = marked => { const { text, place } = placed(marked); return place && { kind: place.kind, code: text.slice(place.start, place.end), name: place.name && text.slice(...place.name), statement: place.statement && text.slice(place.statement.start, place.statement.end).replace(/;$/u, ''), value: place.value && text.slice(place.value.start, place.value.end), isOpen: place.isOpen, ids: idsAt(marked) }; };

test('a place inside of a statement that is being typed is read as in the finished one', () => {
  // The editor has closed the bracket, so something stands behind the place. The finished statement has a semicolon, or a block where one belongs.
  for (const [code, end = ';'] of [['make(label.trim()|)'], ['String own = label.concat(label.trim()|)'], ['return Math.max(more, label.length()|)'], ['make(more++|)'], ['make(label.trim()|, 1)'], ['return label.length()| + 1'], ['make(new Crate()|)'], ['make(all[0]|)'], ['int[] all = { label.length()| }'], ['make(label.trim()|\n        )'], ['if (label.isEmpty()|)'], ['while (any instanceof String text|)'], ['for (String each : names.subList(0, 1)|)'], ['switch (label.trim()|)', ' { }'], ['synchronized (names.get(0)|)', ' { }'], ['try (var in = open(label.trim()|))', ' { }'], ['names.forEach(each -> make(each.trim()|))'], ['make(label.trim()|) // note', ' // note']]) for (const next of ['', '\n        rest();', '\n        return 0;']) {
    const wanted = known(wrapped(code.endsWith('// note') ? code.replace(' // note', '; // note') + next : code + end + next)), found = known(wrapped(code + next)); assert.ok(wanted?.ids.length > 4, code); assert.deepEqual(found, wanted, code + next);
  }
  // On one line with the braces around it, in a branch and in a switch.
  for (const [open, shut] of [['if (more > 0) { make(label.trim()|)', ' }'], ['if (more > 0) make(label.trim()|)', '\n        else rest();'], ['do make(label.trim()|)', '\n        while (more > 0);'], ['switch (more) {\n            case 1 -> make(label.trim()|)', '\n            default -> rest();\n        }'], ['switch (more) {\n            case 1:\n                make(label.trim()|)', '\n            default:\n        }']]) assert.deepEqual(known(wrapped(open + shut)), known(wrapped(`${open};${shut}`)), open);
  // What is typed in the body of a lambda or of an object stands in a statement that is not finished either, so that nothing around it could be read.
  for (const [body, isOpen] of [['label.trim()|;'], ['label.trim();|'], ['label.trim()|', true], ['make(label.trim()|)'], ['if (label.isEmpty()|) return;\n            rest();']]) for (const [head, foot] of [['names.forEach(each -> {', '})'], ['Runnable later = () -> {', '}'], ['new Thread(new Runnable() {\n            public void run() {', '}\n        })'], ['make(new java.util.ArrayList<String>() {\n            public int size() {', '}\n        })']]) for (const next of ['', '\n        rest();']) {
    const code = shut => wrapped(`${head}\n            ${body}\n        ${foot}${shut}${next}`), found = known(code('')); assert.ok(found?.ids.length > 4, code('')); assert.deepEqual(found, known(code(';')), code('')); assert.equal(found.isOpen, isOpen, code(''));
  }
  assert.deepEqual(kindAt(wrapped('Object own = new Object() {\n            public String toString|() { return ""; }\n        }')), ['methodName', 'public String toString() { return ""; }'], 'a member of such an object');
  // Finished code that goes on over a line stays one statement, and what can't be told stays unread.
  assert.deepEqual(known(wrapped('make(label.trim()|,\n            1);')).ids, known(wrapped('make(label.trim()|, 1);')).ids); assert.equal(placed(wrapped('make("a"|')).place.isLast, undefined, 'the call goes on'); assert.equal(placed(wrapped('make(label.trim()|')).place?.isOpen, undefined);
});

test('a block inside of a statement that is being typed ends without a semicolon', () => {
  const each = (...lines) => ['names.forEach(each -> {', ...lines.map(line => `    ${line}`), '})'].join('\n        '), kind = (...lines) => ['int kind = switch (more) {', ...lines.map(line => `    ${line}`), '}'].join('\n        ');
  for (const code of [
    // Behind the block of an arrow case no semicolon may stand, wherever the switch is.
    kind('case 1 -> {', '    rest();|', '    yield 2;', '}', 'default -> 3;'), kind('case 1 -> {', '    make(label.trim()|);', '    yield 2;', '}', 'case 2, 3 -> {', '    yield 4;', '}', 'default -> 3;'), kind('case 1 -> {', '    yield 2;', '}|', 'default -> 3;'), kind('case 1 -> {', '    yield 2;', '}', 'case MOST| -> {', '    yield 3;', '}', 'default -> 3;'),
    kind('case 1 -> {', '    names.forEach(each -> {', '        each.trim()|;', '    });', '    yield 2;', '}', 'default -> 3;'), kind('case 1: {', '    label.trim();|', '    yield 2;', '}', 'default:', '    yield 3;'), kind('case 1 -> {', '    rest();|', '    yield 2;', '}', 'default -> 3;').replace('int kind =', 'return'), each('switch (more) {', '    case 1 -> {', '        each.trim();|', '    }', '    default -> rest();', '}'),
    // What goes on behind a block on a line of its own.
    each('if (more > 1) {', '    each.trim()|;', '}', 'else {', '    rest();', '}'), each('if (more > 1) {', '    rest();', '}|', 'else {', '    rest();', '}'), each('try {', '    each.trim()|;', '}', 'catch (RuntimeException e) {', '    rest();', '}', 'finally {', '    rest();', '}'), each('do {', '    each.trim()|;', '}', 'while (more > 1);'), each('{', '    each.trim()|;', '    rest();', '}'),
    // The last brace belongs to a value: of a lambda, of an object, whose members end by themselves, of an array.
    each('rest();').replace('})', '}|)'), 'Runnable later = () -> {\n            rest();\n        }|', 'Object own = new Object() {\n            void open() {\n                rest();\n            }|\n        }', 'List<String> own = new java.util.ArrayList<>() {{\n            add(label.trim()|);\n        }}', 'int[] all = new int[] {1, 2}|'
  ]) for (const next of ['', '\n        rest();', '\n        return 0;']) { const wanted = known(wrapped(`${code};${next}`)), found = known(wrapped(code + next)); assert.ok(wanted?.ids.length > 2, code); assert.deepEqual({ ...found, isOpen: undefined }, wanted, code + next); }
  // Finished code stays what it is: a lambda in an array ends with its brace, and what an annotation stands in front of can begin on the next line.
  assert.deepEqual(kindAt(wrapped('Runnable[] all = {() -> {\n            rest();\n        }|, null};')), ['call', '() -> {\n            rest();\n        }']); const above = member => idsAt(wrapped(`Object own = new Object() {\n            @Override|${member}\n        };`)), line = ' public String toString() { return ""; }'; assert.ok(above(line).includes('declaration')); assert.deepEqual(above(line.replace(' ', '\n            ')), above(line));
});

test('what is not closed yet is not taken along', () => {
  assert.equal(placed(wrapped('foo("a"|')).place.isLast, undefined, 'the call goes on'); assert.deepEqual(kindAt('class A {\n    void a() {\n    }|'), ['method', 'void a() {\n    }'], 'not the class'); assert.deepEqual(kindAt('class A {\n    void a() {\n        if (b) {\n        }|\n'), ['block', 'if (b) {\n        }']);
  // Behind the last semicolon of such a file the statement is meant, not the method that is still open.
  for (const marked of ['class A {\n    void a() {\n        int b = 1;\n        foo(b);|', 'class A {\n    void a() {\n        foo(b);|\n', 'class A {\n    void a() {\n        if (b) {\n            foo(b);|', 'class A {\n    void a() {\n        run(() -> {\n            foo(b);|']) { assert.deepEqual(kindAt(marked), ['statement', 'foo(b);'], marked); assert.deepEqual(idsAt(marked), ['commentBlock', 'reformat', ...SURROUND, 'delete', 'members'], marked); }
  const { text, place } = placed('class A {\n    void a() {\n        foo(b);|'), [start, end] = C.deletionOf(text, place); assert.equal(text.slice(0, start) + text.slice(end), 'class A {\n    void a() {\n', 'the method stays');
  assert.deepEqual(kindAt('class A {\n    int a;|'), ['field', 'int a;']); assert.deepEqual(kindAt('interface A {\n    int size();|'), ['method', 'int size();']);
});

test('letters find a command at its words, by its other name too', () => {
  const rows = [...new Set(['int a = more|;', 'rest();|', '"a"|;'].flatMap(code => idsAt(wrapped(code))))], find = typed => C.COMMANDS.filter(item => rows.includes(item.id)).flatMap(item => { const match = C.matchOf(item, typed); return match ? [match.isTag ? `${item.label} (${item.tag})` : item.label] : []; });
  assert.deepEqual(find('ren'), ['Rename']); assert.deepEqual(find('REN'), ['Rename']); assert.deepEqual(find('ename'), [], 'not within a word'); assert.deepEqual(find('go to d'), ['Go to declaration']); assert.deepEqual(find('surround with \'try'), ["Surround with 'try / catch'", "Surround with 'try / catch / finally'", "Surround with 'try / finally'"]); assert.deepEqual(find('{'), ["Surround with '{ }'"]);
  assert.deepEqual(find('if'), ["Surround with 'if'", "Surround with 'if / else'", 'Go to members (File Structure)', 'Introduce field (Extract field)'], 'two letters that were exchanged'); assert.deepEqual(find('extract'), ['Extract method', 'Introduce constant (Extract constant)', 'Introduce field (Extract field)', 'Introduce parameter (Extract parameter)', 'Introduce variable (Extract local variable)']);
  assert.deepEqual(find('introduce'), ['Extract method (Introduce method)', 'Introduce constant', 'Introduce field', 'Introduce parameter', 'Introduce variable']); assert.equal(find('').length, rows.length); assert.deepEqual(C.matchOf({ label: 'Rename' }, 'ren'), { isTag: false, rest: 'ame' }); assert.deepEqual(find('block'), ['Comment with block comment']);
  // Letters that are the whole other name are told from those that begin a word of the name: the row shows the other name then, and comes first.
  const gone = C.COMMANDS.find(item => item.id === 'delete'); assert.deepEqual(C.matchOf(gone, 'delete'), { isTag: true, isWhole: true, rest: ' element' }); assert.deepEqual(C.matchOf(gone, 'DELETE'), { isTag: true, isWhole: true, rest: ' element' }); assert.deepEqual(C.matchOf({ label: 'Extract method', tag: 'Introduce method' }, 'introduce method'), { isTag: true, isWhole: true, rest: '' }); assert.deepEqual(C.matchOf(gone, 'del'), { isTag: false, rest: 'ete element' }); assert.deepEqual(C.matchOf(gone, 'delete e'), { isTag: false, rest: 'lement' });
  assert.deepEqual(find('delete'), ['Delete element (delete)', 'Safe delete']); assert.deepEqual(find('surround with'), SURROUND.map(id => `${C.COMMANDS.find(item => item.id === id).label} (surround with)`)); assert.deepEqual(find('surround'), SURROUND.map(id => C.COMMANDS.find(item => item.id === id).label)); assert.deepEqual(find('surround with \'f'), ["Surround with 'for'"]);
});

test('comments and the deletion of an element', () => {
  const comment = (marked, isLine) => { const { text, at, place } = placed(marked), made = C.commentOf(text, place, isLine); return shown(text, made.edits, [at + made.move, at + made.move]); };
  assert.equal(comment(wrapped('int half = more| / 2;'), false), wrapped('int half = /*more|*/ / 2;')); assert.equal(comment(wrapped('rest();|'), false), wrapped('/*rest();|*/')); assert.equal(comment(wrapped('if (more > 1) {\n        }|'), false), wrapped('/*if (more > 1) {\n        }*/|')); assert.equal(comment(wrapped('if (more > 1) {\n        }|'), true), wrapped('if (more > 1) {\n        }|').replace('        if', '//        if').replace('        }|', '//        }|'));
  assert.equal(comment(wrapped('rest();').replace('class Crate', 'class Crate|'), false), wrapped('rest();').replace('class Crate', 'class /*Crate|*/')); assert.equal(comment('class A {\n    void a() {\n    }|', true), 'class A {\n//    void a() {\n//    }|', 'without an end of the last line');
  const deleted = marked => { const { text, place } = placed(marked), [start, end] = C.deletionOf(text, place); return text.slice(0, start) + text.slice(end); };
  assert.equal(deleted(wrapped('rest();|\n        rest();')), wrapped('rest();')); assert.equal(deleted(wrapped('rest(); foo();|')), wrapped('rest(); '), 'the rest of the line stays'); assert.equal(deleted(wrapped('rest();').replace('int fill', 'int fill').replace('void rest() {\n    }', 'void rest() {\n    }|')), wrapped('rest();').replace('    void rest() {\n    }\n', ''));
  assert.equal(deleted('class A {\r\n    int a;\r\n\r\n    void b() {\r\n    }|\r\n\r\n    int c;\r\n}\r\n'), 'class A {\r\n    int a;\r\n\r\n    int c;\r\n}\r\n', 'one empty line goes too');
  // A member takes the comments right above it along, or the next member would have them: its documentation, and a line comment alike.
  const inClass = (...members) => `class A {\n${members.join('')}}\n`, name = '    /** What it is called. */\n    String name;\n', shut = '    void shut() {\n    }\n';
  assert.equal(deleted(inClass('    /** How much fits. */\n    int size;|\n', name)), inClass(name)); assert.equal(deleted(inClass('    int size;\n\n', '    /**\n     * Opens it.\n     */\n    @Override\n    public void open() {\n    }|\n\n', shut)), inClass('    int size;\n\n', shut));
  assert.equal(deleted(inClass('    /** How much fits. */\n    int size();|\n', name).replace('class', 'interface')), inClass(name).replace('class', 'interface'), 'a method without a body');
  assert.equal(deleted(inClass('    // How much fits.\n    int size;|\n', name)), inClass(name)); assert.equal(deleted(inClass(shut, '\n    // Weighs the load,\n    // crate by crate.\n    int weigh() {\n        return 0;\n    }|\n')), inClass(shut, '\n'), 'each line of it');
  assert.equal(deleted(inClass('    int first; /** The one before. */\n    int size;|\n')), inClass('    int first; /** The one before. */\n'), 'what stands behind the member before is its own'); assert.equal(deleted(inClass('    // Sizes.\n\n    int size;|\n', name)), inClass('    // Sizes.\n\n', name), 'and what an empty line parts from it is no comment of it');
  assert.equal(deleted(inClass('    String sign = "/**";\n    /* How much fits. */\n    int size;|\n')), inClass('    String sign = "/**";\n'), 'a string is no comment');
  assert.equal(deleted(wrapped('/** No documentation of a member. */\n        rest();|')), wrapped('/** No documentation of a member. */'), 'a statement goes alone');
  // A component of a record goes with one comma: the one behind it, or the one before the last.
  assert.equal(deleted('record Load(int weight|, String owner) {\n}'), 'record Load(String owner) {\n}'); assert.equal(deleted('record Load(int weight, String owner|) {\n}'), 'record Load(int weight) {\n}'); assert.equal(deleted('record Load(int weight|) {\n}'), 'record Load() {\n}');
  assert.equal(deleted('class A {\n    record Load(@Min(1) java.util.Map<String, Integer> weights|, String owner) {\n    }\n}'), 'class A {\n    record Load(String owner) {\n    }\n}', 'with its annotation and all of its type'); assert.equal(deleted('record Load(int weight|,\n            String owner) {\n}'), 'record Load(\n            String owner) {\n}');
  // So does a constant of an enum, with what it is made of, with its body, and with the comment above it as any member.
  assert.equal(deleted('enum Size { SMALL|, LARGE }'), 'enum Size { LARGE }'); assert.equal(deleted('enum Size { SMALL, LARGE| }'), 'enum Size { SMALL }'); assert.equal(deleted('enum Size {\n    /** The least. */\n    SMALL|(1),\n    LARGE(2);\n\n    Size(int a) {\n    }\n}'), 'enum Size {\n    LARGE(2);\n\n    Size(int a) {\n    }\n}');
  assert.equal(deleted('enum Size {\n    SMALL,\n    LARGE| {\n        int half() {\n            return 1;\n        }\n    }\n}'), 'enum Size {\n    SMALL\n}'); assert.equal(deleted('enum Size {\n    SMALL,\n    @Deprecated LARGE|;\n}'), 'enum Size {\n    SMALL;\n}');
  // The statement behind the arrow of a case takes the case along. A comment above the rule is none of a member, and stays.
  const inSwitch = (...rules) => wrapped(`switch (more) {\n${rules.map(rule => `            ${rule}\n`).join('')}        }`); assert.equal(deleted(inSwitch('case 1 -> weight++;|', 'default -> rest();')), inSwitch('default -> rest();')); assert.equal(deleted(inSwitch('case 1, 2 -> rest();', '// Never.', 'default -> throw new IllegalStateException();|')), inSwitch('case 1, 2 -> rest();', '// Never.'));
  assert.equal(deleted(wrapped('switch (more) { case 1 -> weight++;| default -> rest(); }')), wrapped('switch (more) {  default -> rest(); }'), 'on one line');
});

test('a new statement inside of an unfinished one is the one of the finished code', () => {
  const made = (marked, kind) => { const { text, place } = placed(marked), { edits, select } = C.surroundOf(text, place, kind); return shown(text, edits, select); };
  // The code behind needs the variable, the else belongs to the if around the statement, and an object takes a variable that nobody changes.
  for (const code of ['int size = each.length();|\n            make(size);', 'int size = each.length()|\n            make(size);', 'if (more > 1)\n                each.trim();|\n            else\n                rest();', 'if (more > 1)\n                each.trim()|\n            else\n                rest();', 'while (more > 1) each.trim();|', 'String own = each;\n            make(own);|']) for (const kind of ['if', 'while', 'tryCatch', 'runnable']) {
    const around = end => wrapped(`names.forEach(each -> {\n            ${code}\n        })${end}\n        rest();`); assert.equal(made(around(''), kind), made(around(';'), kind).replace('\n        });\n        rest();', '\n        })\n        rest();'), `${kind} ${code}`);
  }
  assert.match(made(wrapped('names.forEach(each -> {\n            int size = each.length();|\n            make(size);\n        })'), 'if'), /int size = 0;\n {12}if \(\|\) \{\n {16}size = each\.length\(\);\n {12}\}\n/u);
});

test('a statement is taken into a new one', () => {
  const around = (marked, kind, more) => { const { text, place } = placed(marked), made = C.surroundOf(text, place, kind, more); return [shown(text, made.edits, made.select), made.isNamed]; }, block = (code, more) => kind => around(wrapped(code), kind, more)[0], rest = block('rest();|');
  const body = '{\n            rest();\n        }';
  assert.equal(rest('if'), wrapped(`if (|) ${body}`)); assert.equal(rest('ifElse'), wrapped(`if (|) ${body} else {\n        }`)); assert.equal(rest('while'), wrapped(`while ([true]) ${body}`)); assert.equal(rest('for'), wrapped(`for (|) ${body}`)); assert.equal(rest('doWhile'), wrapped(`do ${body} while ([true]);`)); assert.equal(rest('synchronized'), wrapped(`synchronized (|) ${body}`)); assert.equal(rest('braces'), wrapped(`${body}|`));
  assert.equal(rest('tryCatch'), wrapped(`try ${body} catch (Exception e) {\n            [throw new RuntimeException(e);]\n        }`)); assert.equal(rest('tryFinally'), wrapped(`try ${body} finally {\n            |\n        }`)); assert.equal(rest('tryCatchFinally'), wrapped(`try ${body} catch (Exception e) {\n            [throw new RuntimeException(e);]\n        } finally {\n        }`));
  // A call at the end of its statement takes the whole statement along, and names that are taken are not used again.
  assert.equal(block('label.trim()|;')('if'), wrapped('if (|) {\n            label.trim();\n        }')); assert.match(block('int e = 1;\n        rest();|')('tryCatch'), /catch \(Exception ex\) \{\n {12}\[throw new RuntimeException\(ex\);\]/u);
  // A name is taken where a variable has it. A method that is called has none, neither has what stands behind a dot, nor a variable of another method.
  const named = (kind, code, own = '') => /Runnable \[(\w+)\]|\(Exception (\w+)\)/u.exec(around(wrapped(`${code}rest();|`).replace('class Crate {', `class Crate {\n    ${own}`), kind)[0]).slice(1).find(Boolean);
  for (const [name, next, kind] of [['runnable', 'runnable1', 'runnable'], ['e', 'ex', 'tryCatch'], ['e', 'ex', 'tryCatchFinally']]) {
    for (const [code, own] of [[`${name}();\n        `], [`label.${name}();\n        `], [`this.${name} = more;\n        `], [`run(Crate::${name});\n        `], ['', `void other() { int ${name} = 1; }`], ['', `void ${name}(int ${name}) { }`]]) assert.equal(named(kind, code, own), name, `${kind} ${code}${own ?? ''}`);
    for (const [code, own] of [[`int ${name} = 1;\n        `], ['', `int ${name};`], ['', `int first, ${name} = 2;`]]) assert.equal(named(kind, code, own), next, `${kind} ${code}${own ?? ''}`);
  }
  // What the code behind it needs is declared before it, when that can be written.
  assert.equal(block('int half = more / 2;|\n        rest(half);')('if'), wrapped('int half = 0;\n        if (|) {\n            half = more / 2;\n        }\n        rest(half);')); assert.equal(block('List<String> all = make();|\n        all.clear();')('if'), wrapped('List<String> all = null;\n        if (|) {\n            all = make();\n        }\n        all.clear();')); assert.match(block('int half = more / 2;|\n        rest();')('if'), /\{\n {12}int half = more \/ 2;\n {8}\}/u); assert.match(block('var half = more / 2;|\n        rest(half);')('if'), /\{\n {12}var half = more \/ 2;\n {8}\}/u);
  const [text, isNamed] = around(wrapped('label.trim(more);|'), 'runnable'); assert.equal(isNamed, true); assert.equal(text, wrapped('Runnable [runnable] = new Runnable() {\n            public void run() {\n                label.trim(more);\n            }\n        };', 'int fill(final int more, final String label)'));
  assert.match(around(wrapped('more++;\n        label.trim(more);|'), 'runnable')[0], /fill\(int more, final String label\)/u, 'a variable that changes can\'t be final'); assert.match(around(wrapped('rest();|').replaceAll('\n', '\r\n'), 'if')[0], /if \(\|\) \{\r\n {12}rest\(\);\r\n {8}\}\r\n/u); assert.match(around(wrapped('rest();|').replaceAll('    ', '\t'), 'if', { step: '\t' })[0], /\n\t\tif \(\|\) \{\n\t\t\trest\(\);\n\t\t\}/u);
});

test('only a variable that the statement reads becomes final, where it is declared', () => {
  /** What stands behind each place that gets the word, up to the end of its line. */
  const finals = (code, head) => { const { text, place } = placed(wrapped(code, head)); return C.surroundOf(text, place, 'runnable').edits.filter(([, , words]) => words === 'final ').map(([at]) => text.slice(at, text.indexOf('\n', at))); };
  // Not the declaration whose value only reads the same field, not a word of a type, and no variable of a block that has ended.
  for (const code of ['int half = weight / 2;\n        half++;\n        rest(weight);|', 'String text = "a";\n        text = text + "b";\n        rest(String.valueOf(1));|', 'List<String> all = null;\n        all = make();\n        rest(List.of());|', 'if (weight > 1) {\n            int half = 1;\n        }\n        rest(half);|']) assert.deepEqual(finals(code, 'int fill()'), [], code);
  // One word stands for all names of a declaration, so none of them may change.
  assert.deepEqual(finals('int big = 1, small = 2;\n        rest(small);|'), ['int big = 1, small = 2;']); assert.deepEqual(finals('int big = 1, small = 2;\n        big++;\n        rest(small);|'), []); assert.deepEqual(finals('List<String> all = make(), none;\n        rest(none, more);|'), ['int more, String label) {', 'List<String> all = make(), none;']);
  assert.deepEqual(finals('rest(label);|', 'int fill(@Named("a") String label, int more)'), ['@Named("a") String label, int more) {'], 'before the annotation, not within it'); assert.deepEqual(finals('rest(all);|', 'int fill(int more, Map<String, List<String>> all)'), ['Map<String, List<String>> all) {']);
});

test('a declaration that goes before the block keeps its type', () => {
  const made = code => { const { text, place } = placed(wrapped(code)), { edits } = C.surroundOf(text, place, 'if'); return changed(text, edits.map(([start, end, words]) => ({ start, end, text: words }))); };
  // The empty value is the one of the type, whatever stands before it.
  assert.equal(made('@Checked int half = more / 2;|\n        rest(half);'), wrapped('@Checked int half = 0;\n        if () {\n            half = more / 2;\n        }\n        rest(half);')); assert.match(made('@Checked("a") boolean half = more > 2;|\n        rest(half);'), /\n {8}@Checked\("a"\) boolean half = false;\n/u);
  assert.match(made('int[] half = make();|\n        rest(half);'), /\n {8}int\[\] half = null;\n/u); assert.match(made('@Checked String half = label;|\n        rest(half);'), /\n {8}@Checked String half = null;\n/u);
  // A type in the value declares nothing.
  assert.match(made('Pair<String, int[]> both = new Pair<String, int[]>();|\n        rest(both);'), /\n {8}Pair<String, int\[\]> both = null;\n {8}if \(\) \{\n {12}both = new Pair<String, int\[\]>\(\);\n {8}\}\n/u);
});

test('behind the type of a parameter a third dot can follow, where the type is a word', async () => {
  const vary = head => { const { place } = placed(wrapped('rest();', head)); return [place?.kind, place?.canVary === true]; };
  // The original has the row at the first parameter as at the last, though only the last may take any number of values.
  assert.deepEqual(vary('int fill(int more, String| label)'), ['parameterType', true]); assert.deepEqual(vary('int fill(String| label, int more)'), ['parameterType', true]); assert.deepEqual(vary('int fill(@Checked String| label)'), ['parameterType', true]); assert.deepEqual(vary('int| fill(int more)'), ['keyword', false], 'the type of the method');
  // Behind a type that is no class the dots are only on their way to the third one: nothing is listed.
  for (const head of ['int fill(String label, int| more)', 'int fill(final long| more)', 'int fill(int| more, String label)', 'int fill(int more, String[]| labels)', 'int fill(String[]| labels, int more)']) { assert.equal(placed(wrapped('rest();', head)).place, undefined, head); assert.deepEqual(await commandEditor(wrapped('rest();', head.replace('|', '..|'))).labels(), [], head); }
  // In a body such a type is no parameter, and has what a keyword has.
  assert.equal(placed(wrapped('int| half = 1;')).place.canVary, undefined); assert.deepEqual(idsAt(wrapped('int| half = 1;')), ['commentBlock', 'reformat', 'members']); assert.deepEqual(idsAt('class A {\n    long| more;\n}'), ['commentBlock', 'reformat', 'members']);
  // The provider puts the dot in front of the commands.
  const page = commandEditor(wrapped('rest();', 'int fill(String..| label, int more)')), [first] = await page.list(); assert.deepEqual(first.label, { label: '.', description: '(varargs)' }); assert.equal(await page.take('.'), wrapped('rest();', 'int fill(String...| label, int more)'));
});

test('a row that is chosen leaves the brace of the code where it is', async () => {
  const taken = async code => (await commandEditor(wrapped(code)).take("Surround with '{ }'")).split('\n').slice(9, -6).join('\n');
  assert.equal(await taken('if (more > 1) {weight++;..{|}'), '        if (more > 1) {{\n            weight++;\n        }|}'); assert.equal(await taken('weight++;..{|}'), '        {\n            weight++;\n        }|}', 'nobody closes a brace behind dots, so this one was written too');
});

test('only the edits of the formatter that belong to the element are taken', () => {
  const format = (marked, found) => { const { text, at, place } = placed(marked), made = C.formatEdits(text, at, place, found(text)); return shown(text, made.edits, [made.caret, made.caret]); }, spaces = text => [...text.matchAll(/(?<=\S) {2,}/gu)].map(({ index, 0: { length } }) => [index, index + length, ' ']);
  assert.equal(C.formatted(placed(wrapped('int half =   more|;')).place), undefined, 'nothing for a name'); assert.equal(format(wrapped('int   half =   more;|\n        int   two;'), spaces), wrapped('int half = more;|\n        int   two;'));
  // The line of the caret stays empty, and keeps its blanks.
  assert.equal(format(wrapped('int   half;\n        |\n        int   two;'), text => [...spaces(text), [text.indexOf('\n        \n'), text.indexOf('\n        \n') + 10, '\n\n']]), wrapped('int half;\n        |\n        int two;'));
});

test('the window beside the list tells what a command works on', () => {
  const about = (marked, id) => { const { text, at, place } = placed(marked); return C.aboutOf(text, place, id, C.generatedAt(text, at), at); };
  assert.deepEqual(about(wrapped('if (more > 1) {\n            rest();\n        }|'), 'delete'), { code: 'if (more > 1) {\n    rest();\n}', line: 10 }); assert.deepEqual(about(wrapped('rest();').replace('int fill', 'int fill|'), 'commentBlock'), { code: 'int fill(int more, String label) {\n    rest();\n}', line: 9 }); assert.deepEqual(about(wrapped('int half = make(more)|;'), 'surround:if').code, 'int half = make(more);');
  assert.deepEqual(about('class A {\n    int size;\n    |\n}', 'generate:all'), { code: 'public A(int size) {\n    this.size = size;\n}', line: 3, isMade: true }); assert.equal(about(`class A {\n    void a() {\n${'        a();\n'.repeat(90)}    }|\n}`, 'delete').code.split('\n').length, 61, 'not all of a long method');
  // Each command says something, and the ones with a window of their own say it in words.
  for (const { id } of C.COMMANDS) { const { code, words } = about(wrapped('rest();').replace('int weight;', 'int weight;\n    |').replace('String name = "crate"', 'String name'), id); assert.ok(id === 'reformat' || !/^(?:comment|delete|generate|surround)/u.test(id) ? /^[A-Z].*\.$/u.test(words) : code, id); }
  const offered = (marked, edits, more) => { const { text, place } = placed(marked); return C.aboutOffer(text, place, { edits: edits(text).map(([from, to, words]) => [text.indexOf(from), text.indexOf(from) + (to ?? from).length, words]), ...more }); }, half = wrapped('int half = more|;\n        rest();');
  assert.deepEqual(offered(half, () => [['int half =', undefined, 'int half;\n        half =']]), { code: 'int half;\nhalf = more;', line: 10, isMade: true }); assert.deepEqual(offered(half, () => [], { copied: 'x' }), { code: 'more', line: 10 }); assert.deepEqual(offered(half, () => [], { ways: [] }), { code: 'more', line: 10 });
  assert.deepEqual(offered(half, () => [['        int half = more;\n', undefined, '']]), { code: 'int half = more;', line: 10 }, 'what goes away'); assert.deepEqual(offered(wrapped('foo((more)|);'), () => [['(more)', '(', ''], ['));', ')', '']]), { code: 'foo(more);', line: 10, isMade: true });
});

test('the window beside the list shows all that Delete element takes', () => {
  const inClass = (...members) => `class A {\n${members.join('')}}\n`, name = '    String name;\n', about = marked => { const { text, at, place } = placed(marked); return C.aboutOf(text, place, 'delete', {}, at); };
  /** What the deletion takes out, without its empty lines and from the first column on. */
  const gone = marked => { const { text, place } = placed(marked), [start, end] = C.deletionOf(text, place); return text.slice(start, end).trim().replace(/\n {4}/gu, '\n'); };
  assert.deepEqual(about(inClass('    /** How much fits. */\n    int size;|\n', name)), { code: '/** How much fits. */\nint size;', line: 2 }, 'the documentation of a field');
  assert.deepEqual(about(inClass(name, '\n    /**\n     * Opens it.\n     */\n    @Override\n    public void open() {\n    }|\n')), { code: '/**\n * Opens it.\n */\n@Override\npublic void open() {\n}', line: 4 }, 'and the one of a method, from its first line');
  // Whatever the deletion leaves in the file is not shown either.
  for (const marked of [inClass('    /** How much fits. */\n    int size;|\n', name), inClass('    /** How much fits. */\n    int size();|\n').replace('class', 'interface'), inClass(name, '\n    /**\n     * Opens it.\n     */\n    public void open() {\n    }|\n\n', name), inClass('    // How much fits.\n    int size;|\n', name),
    inClass('    int first; /** The one before. */\n    int size;|\n'), inClass('    /* How much fits. */\n    int size;|\n'), inClass('    void open() {\n        /** No documentation of a member. */\n        name = "";|\n    }\n', name)]) assert.equal(about(marked).code, gone(marked), marked);
  // The last of some things between commas takes the comma in front of it. A comment behind that comma tells of the one before: it stays, and is not shown.
  const without = marked => { const { text, place } = placed(marked), [start, end, comma = [0, 0]] = C.deletionOf(text, place); return text.slice(0, comma[0]) + text.slice(comma[1], start) + text.slice(end); };
  for (const [marked, left, code, line] of [
    ['enum Kind {\n    ONE, // the first\n    TWO|\n}\n', 'enum Kind {\n    ONE // the first\n}\n', ',\nTWO', 2], ['enum Kind {\n    ONE, // the first\n    TWO| // the second\n}\n', 'enum Kind {\n    ONE // the first\n     // the second\n}\n', ',\nTWO', 2],
    ['enum Kind {\n    ONE, // the first\n    // the second\n    TWO|(2);\n}\n', 'enum Kind {\n    ONE // the first\n    ;\n}\n', ',\n// the second\nTWO(2)', 2], ['enum Kind {\n    ONE, /* the first */ TWO|\n}\n', 'enum Kind {\n    ONE /* the first */ \n}\n', ', TWO', 2],
    ['record Pair(\n    int left, // the left one\n    int right|\n) {\n}\n', 'record Pair(\n    int left // the left one\n) {\n}\n', ',\nint right', 2], ['record Pair(\n    // the left one\n    int left|,\n    int right\n) {\n}\n', 'record Pair(\n    int right\n) {\n}\n', '// the left one\nint left,', 2],
    ['enum Kind {\n    ONE,\n    // the second\n    TWO|\n}\n', 'enum Kind {\n    ONE\n}\n', ',\n// the second\nTWO', 2], ['enum Kind { ONE, TWO| }\n', 'enum Kind { ONE }\n', ', TWO', 1]]) { assert.equal(without(marked), left, marked); assert.deepEqual(about(marked), { code, line }, marked); }
  assert.deepEqual(about(inClass(name, '\n    // Opens it.\n    void open() {\n    }|\n')), { code: '// Opens it.\nvoid open() {\n}', line: 4 }, 'a line comment alike'); assert.deepEqual(about(inClass('    // Sizes.\n\n    int size;|\n', name)), { code: 'int size;', line: 4 }, 'not one that an empty line parts from it');
});

test('what Alt+Enter has is looked for at the element', () => {
  const at = marked => { const { text, at: caret, place } = placed(marked), found = C.offersAt(text, caret, place); return found && [text.slice(0, found.at).split('\n').at(-1).trim(), text.slice(found.from, found.to), found.isCall === true]; };
  assert.deepEqual(at(wrapped('int half = more| / 2;')), ['int half = more', 'int half = more / 2;', false]); assert.deepEqual(at(wrapped('label.trim()|;')), ['label.trim()', 'label.trim();', true]); assert.deepEqual(at(wrapped('if (more > 1) {\n        }|')), ['', 'if (more > 1) {', false], 'a block at its first word'); assert.deepEqual(at(wrapped('rest();').replace('void rest() {\n    }', 'void rest() {\n    }|')), ['void rest', 'void rest() ', false]); assert.equal(at(wrapped('rest();\n        |')), undefined);
});
