'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { defaultFolds, DEFAULT_FOLD_KINDS } = require('../src/java/default-folds');

// A sample of our own; every line is numbered by its place in this list.
const SAMPLE = [
  '/*',                                                              // 0
  ' * Stock of a small warehouse.',                                  // 1
  ' */',                                                             // 2
  'package depot;',                                                  // 3
  '',                                                                // 4
  'import java.util.ArrayList;',                                     // 5
  'import java.util.List;',                                          // 6
  'import java.util.Map;',                                           // 7
  '',                                                                // 8
  '/**',                                                             // 9
  ' * Counts crates.',                                               // 10
  ' */',                                                             // 11
  '@SuppressWarnings({"unchecked", "serial"})',                      // 12
  'public class Depot {',                                            // 13
  '    private final Map<String, List<Long>> crates = new java.util.TreeMap<String, List<Long>>();',   // 14
  '    private final List<String> labels = new ArrayList<>();',      // 15
  '    private int limit;',                                          // 16
  '',                                                                // 17
  '    public Depot(int limit) {',                                   // 18
  '        this.limit = limit;',                                     // 19
  '    }',                                                           // 20
  '',                                                                // 21
  '    public int limit() {',                                        // 22
  '        return limit; // never negative',                         // 23
  '    }',                                                           // 24
  '',                                                                // 25
  '    void refuse() throws IllegalStateException {',                // 26
  '        throw new IllegalStateException("full");',                // 27
  '    }',                                                           // 28
  '',                                                                // 29
  '    void nothing() {',                                            // 30
  '    }',                                                           // 31
  '',                                                                // 32
  '    void remark() {',                                             // 33
  '        // later',                                                // 34
  '    }',                                                           // 35
  '',                                                                // 36
  '    void guard() {',                                              // 37
  '        if (limit < 0) limit = 0;',                               // 38
  '    }',                                                           // 39
  '',                                                                // 40
  '    void twice() {',                                              // 41
  '        limit++;',                                                // 42
  '        limit++;',                                                // 43
  '    }',                                                           // 44
  '',                                                                // 45
  '    int flat() { return 1; }',                                    // 46
  '',                                                                // 47
  '    // region Helpers',                                           // 48
  '    Runnable later() {',                                          // 49
  '        return new Runnable() {',                                 // 50
  '            public void run() {',                                 // 51
  '                labels.clear();',                                 // 52
  '            }',                                                   // 53
  '        };',                                                      // 54
  '    }',                                                           // 55
  '    // endregion',                                                // 56
  '',                                                                // 57
  '    void each() {',                                               // 58
  '        labels.forEach(label -> {',                               // 59
  '            crates.remove(label);',                               // 60
  '        });',                                                     // 61
  '    }',                                                           // 62
  '',                                                                // 63
  '    // first remark',                                             // 64
  '    // second remark',                                            // 65
  '    static class Shelf {',                                        // 66
  '        int rows;',                                               // 67
  '',                                                                // 68
  '        int rows() {',                                            // 69
  '            return rows;',                                        // 70
  '        }',                                                       // 71
  '    }',                                                           // 72
  '',                                                                // 73
  '    /* a block',                                                  // 74
  '       of words */',                                              // 75
  '    enum Size { SMALL, LARGE }',                                  // 76
  '}',                                                               // 77
].join('\n');

const rows = (text, options) => defaultFolds(text, options).map(fold => fold.startLine === fold.endLine
  ? `${fold.kind} ${fold.startLine}:${fold.startCharacter}-${fold.endCharacter} ${fold.placeholder}` : `${fold.kind} ${fold.startLine}-${fold.endLine}`);

test('a Java file folds its imports, one-line methods, @SuppressWarnings and repeated type arguments on opening', () => {
  assert.deepEqual(rows(SAMPLE), [
    'fileHeader 0-2',
    'imports 5-7',
    'suppressWarnings 12:0-42 /unchecked, serial/',
    `genericParameters 14:${SAMPLE.split('\n')[14].indexOf('<String, List<Long>>(')}-${SAMPLE.split('\n')[14].indexOf('();')} <~>`,
    'oneLineMethod 18-20',
    'oneLineMethod 22-24',
    'oneLineMethod 26-28',
    'oneLineMethod 51-53',
    'oneLineMethod 69-71',
  ]);
});

test('each kind of the page Code Folding can be switched off, and the other kinds can be switched on', () => {
  const none = Object.fromEntries(DEFAULT_FOLD_KINDS.map(kind => [kind, false]));
  assert.deepEqual(rows(SAMPLE, none), []);
  for (const kind of ['fileHeader', 'imports', 'oneLineMethods', 'genericParameters', 'suppressWarnings']) {
    const left = rows(SAMPLE, { [kind]: false }).map(row => row.split(' ')[0]);
    assert.equal(left.includes(kind.replace(/s$/, '')) || left.includes(kind), false, kind);
  }
  assert.deepEqual(rows(SAMPLE, { ...none, documentationComments: true }), ['docComment 9-11']);
  // The comment before the first line of code is the header of the file, which has a row of its own.
  assert.deepEqual(rows(SAMPLE, { ...none, multilineComments: true }), ['blockComment 74-75']);
  assert.deepEqual(rows(SAMPLE, { ...none, lineComments: true }), ['lineComments 64-65']);
  assert.deepEqual(rows(SAMPLE, { ...none, customRegions: true }), ['customRegion 48-56']);
  assert.deepEqual(rows(SAMPLE, { ...none, innerClasses: true }), ['innerClass 66-72']);
  assert.deepEqual(rows(SAMPLE, { ...none, anonymousClasses: true }), ['anonymousClass 50-54']);
  // Without the one-line look a short body is a body like any other; an empty body has nothing to hide.
  assert.deepEqual(rows(SAMPLE, { ...none, methodBodies: true }),
    [18, 22, 26, 33, 37, 41, 49, 51, 58, 69].map(line => `methodBody ${line}-${SAMPLE.split('\n').findIndex((row, at) => at > line && row === SAMPLE.split('\n')[line].replace(/\S.*$/, '}'))}`));
  assert.deepEqual(rows(SAMPLE, { ...none, methodBodies: true, oneLineMethods: true }).filter(row => row.startsWith('methodBody')),
    ['methodBody 33-35', 'methodBody 37-39', 'methodBody 41-44', 'methodBody 49-55', 'methodBody 58-62']);
});

test('simple properties use brace boxes unless a one-line method fits', () => {
  const kinds = (header, body, options = {}) => defaultFolds(`class Book {\n    int count;\n    boolean ready;\n    ${header} {\n        ${body}\n    }\n}`,
    { oneLineMethods: false, propertyAccessors: true, ...options }).map(item => item.kind);
  for (const [header, body] of [['int getOther()', 'return count;'], ['boolean isReady()', 'return this.ready;'],
    ['void setCount(int count)', 'this.count = count;'], ['public void setOther(int n)', 'count = n;'],
    ['public static void setCount(final int n)', 'Book.count = n;']]) {
    assert.deepEqual(kinds(header, body), ['propertyAccessor']);
    assert.deepEqual(kinds(header, body, { oneLineMethods: true }), ['oneLineMethod']);
    assert.deepEqual(kinds(header, body, { oneLineMethods: true, rightMargin: 10 }), ['propertyAccessor']);
    assert.deepEqual(kinds(header, body, { propertyAccessors: false }), []);
  }
  for (const [header, body] of [['int count()', 'return count;'], ['int getNum()', 'return getCount();'],
    ['int isNumber()', 'return count;'], ['boolean isEmpty()', 'return count == 0;'], ['int getLimit()', 'return 55;'],
    ['boolean isActive()', 'return true;'], ['Object getObject()', 'return null;'], ['int getCount(int n)', 'return n;'],
    ['void setCount(int n)', 'count = 9;'], ['void setCount(int n)', 'this.count = n + 1;'], ['void store(int n)', 'count = n;'],
    ['void setCount(int n)', 'n = n;'], ['void setCount(int n)', 'obj.count = n;'], ['int getName()', '/* note */ return count;']])
    assert.deepEqual(kinds(header, body), [], header);
});

test('Java 7 closures preserve statements, parameters, assignments and call arguments', () => {
  const source = `class Book {
    Runnable a = new Runnable() {
        @Override
        public void run() {
            start();
            stop();
        }
    };
    Comparator<String> byName = new Comparator<String>() {
        public int compare(String a, String b) {
            return a.compareTo(b);
        }
    };
    void execute() {
        new Thread(new Runnable() {
            public void run() { a.run(); }
        }).start();
    }
}`;
  const options = { beforeJava8: true };
  const labels = [];
  const folds = defaultFolds(source, options, labels);
  assert.deepEqual(folds, labels);
  assert.deepEqual(folds.map(({ startLine, endLine, partner, placeholder }) => [startLine, endLine, partner, placeholder]), [
    [1, 3, 6, '() → {'], [6, 7, 1, '}'], [8, 12, undefined, '(a, b) → {'], [14, 16, undefined, '(Runnable) () → {']
  ]);
  assert.deepEqual(folds.filter(f => f.statement).map(({ statement: { line, from, to } }) => source.split('\n')[line].slice(from, to)),
    ['return a.compareTo(b);', 'a.run();']);
  assert.deepEqual(defaultFolds(source, { ...options, oneLineMethods: false }), folds);
  assert.deepEqual(defaultFolds(source, { ...options, closures: false }), defaultFolds(source));
  assert.deepEqual(defaultFolds(source).map(f => f.kind), ['genericParameters', 'oneLineMethod']);
  assert.equal(defaultFolds(source, { ...options, rightMargin: 37 }).filter(f => f.partner !== undefined).length, 4);
  assert.deepEqual(defaultFolds(source.replaceAll('\n', '\r\n'), options), folds);
});

test('anonymous wrappers keep additional members, comments, unknown contracts and empty methods visible', () => {
  const options = { beforeJava8: true, oneLineMethods: false };
  const make = (type, member, local = '') => `class A {\n${local}\n    ${type} a = new ${type}() {\n        ${member}\n    };\n}`;
  for (const member of ['int x;\n        public void run() { go(); }', 'public void run() { x(); }\n        public void stop() {}',
    'public void run() {}', 'public void run() {\n        }', '/* old */ public void run() { x(); }', 'public void stop() { x(); }',
    'public void run() { x(); } // note', '@Other public void run() { x(); }', 'public void run() { x(); }\n        int y;'])
    assert.deepEqual(defaultFolds(make('Runnable', member), options), [], member);
  const listener = 'public void accept(int id) { save(id); }';
  assert.deepEqual(defaultFolds(make('Listener', listener), options), []);
  assert.deepEqual(defaultFolds(make('Listener', listener, 'interface Listener { void accept(int id); void reset(); }'), options), []);
  assert.equal(defaultFolds(make('Listener', listener, 'interface Listener { void accept(int id); }'), options)[0].placeholder, '(id) → {');
  assert.equal(defaultFolds(make('Object', 'public String toString() { return "book"; }'), options)[0].placeholder, 'toString() → {');
  assert.equal(defaultFolds(make('Runnable', 'public void run() { use(this); }'), options)[0].placeholder, '() → {');
});

test('only a complete initial block or consecutive line comments form a file header', () => {
  for (const text of ['\n\n /* first\r\n second */\r\npackage p;', '\n\n // first\n // second\n\n// third\nclass C {}']) {
    assert.deepEqual(defaultFolds(text), [{ kind: 'fileHeader', startLine: 2, endLine: 3, startCharacter: 1, placeholder: '/.../' }]);
    assert.deepEqual(rows(text, { fileHeader: false, lineComments: true, multilineComments: true }), []);
  }
  for (const text of ['// first\nclass C {}', '/* first\n second */ class C {}', '/* open\n more', '/** docs\n */\nclass C {}',
    '// region example\n// detail\n// endregion\nclass C {}', 'package p;\n// body\n// more\nclass C {}']) assert.deepEqual(rows(text), []);
});

test('Java annotations fold multiline arguments, preserving marker annotations and the declaration', () => {
  const text = '@Deprecated\n@p.Order(\n    names = {@Part(")")},\n    index = 3\n)\nclass C {\n    @Override @Example("one")\n    void go() {}\n}';
  const labels = [];
  assert.deepEqual(defaultFolds(text, {}, labels), []);
  assert.deepEqual(labels, [{ kind: 'annotation', startLine: 1, endLine: 4, startCharacter: 8, placeholder: '(...)' }]);
  assert.deepEqual(defaultFolds(text, { annotations: true }), labels);
  for (const input of ['@A(\n  1) int x;', '@A(\n "x") // keep', '@A(\n  {1,2)\nclass C {}', '@A(\n  2', '@A(\n  "\\u0022")',
    '@interface A { int n(); }', '@A("one")\n@B("two")\nint x;', 'class C {\n void x(@A(\n   "x")\nString t) {}\n}']) {
    assert.deepEqual(rows(input, { annotations: true }), [], input);
  }
});

test('multiline SuppressWarnings has its own summary and honours its own switch', () => {
  const input = '  @SuppressWarnings(\n    value = {"a", "b",}\n  )\n  int x;';
  const label = [{ kind: 'suppressWarnings', startLine: 0, endLine: 2, startCharacter: 2, placeholder: '/a, b/' }];
  assert.deepEqual(defaultFolds(input), label);
  assert.deepEqual(defaultFolds(input, { annotations: true }), label);
  assert.deepEqual(defaultFolds(input, { suppressWarnings: false }), []);
  assert.deepEqual(defaultFolds(input, { annotations: true, suppressWarnings: false }),
    [{ kind: 'annotation', startLine: 0, endLine: 2, startCharacter: 19, placeholder: '(...)' }]);
  for (const value of ['"a" + "b"', '"a", "b"', '{"a", SOME}', 'value = {}', '{"a" "b"}', `"${'x'.repeat(260)}"`]) {
    assert.deepEqual(rows(`@SuppressWarnings(\n  ${value}\n)`), []);
  }
  assert.deepEqual(rows('@custom.SuppressWarnings("x")'), []);
});

test('a one-line method keeps its lines when the joined line would pass the right margin', () => {
  const method = (name, value) => `class A {\n    int ${name}() {\n        return ${value};\n    }\n}`;
  // "    int f() { return <value>; }" is 4 + 9 + 1 + 8 + 2 cells and the value wide.
  const fits = method('f', '1'.repeat(120 - 24)), over = method('f', '1'.repeat(120 - 23));
  assert.deepEqual(rows(fits), ['oneLineMethod 1-3']);
  assert.deepEqual(rows(over), []);
  assert.deepEqual(rows(over, { rightMargin: 121 }), ['oneLineMethod 1-3']);
  // A tab of the indentation counts as the cells it takes.
  assert.deepEqual(rows(fits.replace('    int', '\tint'), { tabSize: 4 }), ['oneLineMethod 1-3']);
  assert.deepEqual(rows(fits.replace('    int', '\tint'), { tabSize: 8 }), []);
});

test('a method whose brace stands alone below its header starts its fold on the header', () => {
  const method = (head, body = '        return 1;') => ['class A', '{', ...head.split('\n'), '    {', body, '    }', '}'].join('\n');
  assert.deepEqual(rows(method('    int f()')), ['oneLineMethod 2-5']);
  assert.deepEqual(rows(method('    <T> T f(T a,\n            T b)')), ['oneLineMethod 3-6'], 'the last line of a header of several lines');
  // Something between the header and the brace would be hidden with the brace: the fold stays on the line of the brace.
  assert.deepEqual(rows(method('    int f() // why')), ['oneLineMethod 3-5']);
  assert.deepEqual(rows(method('    int f()\n')), ['oneLineMethod 4-6']);
  // The joined line is "    int f() { return 1; }", 25 cells wide.
  assert.deepEqual([24, 25].map(rightMargin => rows(method('    int f()'), { rightMargin }).length), [0, 1]);
  // A body of several statements is a fold of its lines from the brace on, as before.
  assert.deepEqual(rows(method('    int f()', '        go();\n        return 1;'), { methodBodies: true }), ['methodBody 3-6']);
});

test('what only looks like a fold is left alone', () => {
  const kinds = text => defaultFolds(text).map(fold => fold.kind);
  assert.deepEqual(kinds('import a.B;\nclass C {}'), [], 'one import');
  assert.deepEqual(kinds('import a.B; import a.D;\nclass C {}'), [], 'two imports on one line');
  assert.deepEqual(kinds('class C {\n    String s = "import x; { }";\n    char c = \'{\';\n    String t = """\n        void f() {\n            g();\n        }\n        """;\n}'), [], 'text in a string');
  assert.deepEqual(kinds('class C {\n    Runnable r = () -> {\n        run();\n    };\n}'), [], 'a lambda');
  assert.deepEqual(kinds('class C {\n    static {\n        load();\n    }\n    {\n        init();\n    }\n}'), [], 'initializers');
  assert.deepEqual(kinds('class C {\n    void f() {\n        while (x) {\n            y();\n        }\n    }\n}'), [], 'a loop');
  assert.deepEqual(kinds('class C {\n    void f() {\n        g(() -> { h(); });\n    }\n}'), [], 'a statement with a block in it');
  assert.deepEqual(kinds('class C {\n    void f() {\n        g(); /* why */\n    }\n}'), [], 'a block comment beside the statement');
  assert.deepEqual(kinds('class C {\n    void f() { // why\n        g();\n    }\n}'), [], 'a comment behind the opening brace');
  assert.deepEqual(kinds('@SuppressWarnings(Names.ALL)\nclass C {}'), [], 'a constant in the annotation');
  assert.deepEqual(kinds('class C {\n    List<String> a = new ArrayList<>();\n    List<String> b = new ArrayList<Object>();\n    List<T> c = new ArrayList<T>();\n    List<String> d;\n    { d = new ArrayList<String>(); sort(new ArrayList<String>()); }\n}'), [],
    'type arguments that repeat nothing, are short, or belong to no declaration');
  assert.deepEqual(kinds('enum E {\n    A {\n        int f() {\n            return 1;\n        }\n    },\n    B;\n    int f() {\n        return 0;\n    }\n}'), ['oneLineMethod', 'oneLineMethod'], 'the body of an enum constant is no method');
});

test('a declaration that goes on behind an anonymous class folds its type arguments once', () => {
  const text = 'class C {\n    Comparator<String> order = new Comparator<String>() {\n        public int compare(String a, String b) {\n            return a.compareTo(b);\n        }\n    };\n}';
  assert.deepEqual(rows(text), ['genericParameters 1:45-53 <~>', 'oneLineMethod 2-4']);
  assert.deepEqual(rows('@SuppressWarnings("unchecked") class C {}'), ['suppressWarnings 0:0-30 /unchecked/']);
});

test('a file of many thousand lines is read in a moment', () => {
  const part = ['    /** Number %. */', '    public int value%() {', '        return %;', '    }', '', '    void work%(int n) {', '        for (int i = 0; i < n; i++) {', '            total += i;', '        }', '    }', ''];
  const lines = ['package big;', '', 'import java.util.List;', 'import java.util.Map;', '', 'class Big {', '    long total;'];
  for (let at = 0; at < 4000; at++) for (const row of part) lines.push(row.replaceAll('%', String(at)));
  lines.push('}');
  const text = lines.join('\n');
  defaultFolds(text);   // warm
  const started = process.hrtime.bigint(), folds = defaultFolds(text), ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(lines.length > 40000, true);
  assert.equal(folds.filter(fold => fold.kind === 'oneLineMethod').length, 4000);
  assert.equal(folds[0].kind, 'imports');
  assert.equal(ms < 1000, true, `${ms} ms`);
});

test('one statement with many thousand blocks is read in a moment too', () => {
  const many = (count, row) => Array.from({ length: count }, (_, at) => row.replaceAll('%', String(at))).join('\n');
  const texts = {
    'a table': `class A {\n    int[][] cells = {\n${many(40000, '        { %, 1 },')}\n    };\n}`,
    'a list of arrays': `class A {\n    List<int[]> cells = List.of(\n${many(20000, '        new int[] { %, 1 },')}\n        null);\n}`,
    'the values of an annotation': `@Rows({\n${many(20000, '    @Row(names = { "a%" }),')}\n})\nclass A {\n}`,
    'anonymous classes': `class A {\n    List<Runnable> all = List.of(\n${many(8000, '        new Runnable() {\n            public void run() {\n                go(%);\n            }\n        },')}\n        null);\n}`,
  };
  for (const [name, text] of Object.entries(texts)) {
    const started = process.hrtime.bigint(), folds = defaultFolds(text), ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.equal(folds.length, name === 'anonymous classes' ? 8000 : 0, name);
    assert.equal(ms < 1500, true, `${name}: ${ms} ms`);
  }
  // Type arguments behind a block of the same statement are still found.
  assert.deepEqual(rows('class A {\n    Map<String, Long> a = new TreeMap<String, Long>(new Order() {\n        int go() {\n            return 1;\n        }\n    }), b = null;\n}'),
    ['genericParameters 1:37-51 <~>', 'oneLineMethod 2-4']);
});
