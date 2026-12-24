'use strict';

// Live templates without an editor: where the caret stands in a file, what the functions of the variables give, what a template
// writes, and what the setting makes of the built-in ones. The expected texts were seen in IntelliJ IDEA and DataGrip 2026.3.

const assert = require('node:assert/strict');
const test = require('node:test');
const { scopeAt } = require('../src/live-templates/java-scope');
const { BUILTINS, keyOf } = require('../src/live-templates/builtins');
const { catalogOf, fromSnippet } = require('../src/live-templates/catalog');
const { contextTrees, fitsPlace, placeAt, sqlContexts } = require('../src/live-templates/contexts');
const { Expansion, piecesOf, shortened, variablesOf } = require('../src/live-templates/expansion');
const { evaluate, functionLabels, isKnownFunction, missingFunctions, parseExpression } = require('../src/live-templates/functions');
const { importsOf, source } = require('../src/java/class-members');

/** The text without its "|", and the place of it. */
const at = text => { const offset = text.indexOf('|'); return [text.slice(0, offset) + text.slice(offset + 1), offset]; };
const scope = (text, release = 20) => { const [code, offset] = at(text); return scopeAt(code, offset, { release }); };
const inMethod = (body, head = 'void go(int n, String... all)') => `package a.b;\nclass T<X> { static int made; Map<String, List<int[]>> map = new HashMap<>();\n ${head} {\n${body}\n}\n int later; }`;
const LIVE = `package demo;

import java.util.List;
import java.util.Map;

public class Live {

    private String shown;

    int work(String word, int[] sizes, List<String> names, Map<String, Integer> counts) {
        double[] parts = new double[3];
        Object other = word;
        long total = 4;
        |
        return sizes.length;
    }
}
`;
/** A built-in template at the "|" of a Java file. */
function written(abbreviation, text = LIVE, { release = 20, writes = [], selection = '', indent = '        ' } = {}) {
  const [code, offset] = at(text), place = placeAt({ languageId: 'java', text: code, offset, release }), template = BUILTINS.find(item => item.abbreviation === abbreviation && fitsPlace(item, place.contexts)); if (!template) return undefined;
  const file = source(code), known = { imports: importsOf(file), types: ['Live'], packageName: file.package }, expansion = new Expansion(template, { scope: place.scope, language: 'java', selection }, { indent }, value => shortened(value, known, template));
  for (const [name, value] of writes) expansion.write({ [name]: value });
  const { text: out, places } = expansion.render(), end = places.find(item => item.name === 'END').start;
  return { text: `${out.slice(0, end)}|${out.slice(end)}`.replace(/[ \t]+$/gmu, ''), stops: expansion.stops, rows: Object.fromEntries(Object.entries(expansion.rows).filter(([, rows]) => rows).map(([name, rows]) => [name, rows.map(row => row.text)])), imports: [...expansion.imports.keys()], expansion };
}

test('the kind of code that can be written at a place of a Java file', () => {
  const kinds = (text, release) => [...scope(text, release).contexts].map(id => id.replace('java.', '')).join(' ');
  assert.equal(kinds(inMethod('|')), 'statement expression');
  assert.equal(kinds(inMethod('if (n > 0) |')), 'statement expression');
  assert.equal(kinds(inMethod('if (n > 0) { n = 1; } |')), 'statement expression else');
  assert.equal(kinds(inMethod('names.forEach(|);')), 'expression consumer');
  assert.equal(kinds(inMethod('return |', 'static List<String> go()')), 'expression');
  assert.equal(kinds(inMethod('foo.|')), ''); assert.equal(kinds(inMethod('foo |')), '');
  assert.equal(kinds(inMethod('// hi |\n int a;')), 'comment'); assert.equal(kinds(inMethod('String s = "x | y";')), 'string');
  assert.equal(kinds(inMethod('switch (n) { case 1: |}')), 'statement expression'); assert.equal(kinds(inMethod('switch (n) { |}')), '');
  assert.equal(kinds('class A { | }'), 'declaration main'); assert.equal(kinds('class A { @Override public | }'), 'declaration');
  assert.equal(kinds('class A { | }', 25), 'declaration main.instance'); assert.equal(kinds('|', 25), 'main.compact'); assert.equal(kinds('|'), 'main');
  assert.equal(kinds(inMethod('|'), 25), 'statement expression io'); assert.equal(kinds('record P(int x) { P { | } }'), 'statement expression');
});

test('the variables that are seen from a place, the nearest first', () => {
  const names = (text, release) => scope(text, release).variables.map(item => `${item.name}: ${item.type}`);
  assert.deepEqual(names(LIVE), ['total: long', 'other: Object', 'parts: double[]', 'word: String', 'sizes: int[]', 'names: List<String>', 'counts: Map<String, Integer>', 'shown: String']);
  assert.deepEqual(names(inMethod('if (n > 0) { int x = 1; } |')).slice(0, 2), ['n: int', 'all: String[]']);
  assert.deepEqual(names(inMethod('for (int i = 0, j = n; i < j; i++) { | }')).slice(0, 3), ['j: int', 'i: int', 'n: int']);
  assert.deepEqual(names(inMethod('for (var s : all) { var t = new ArrayList<String>(); | }')).slice(0, 2), ['t: ArrayList<String>', 's: String']);
  assert.deepEqual(names(inMethod('try (Reader r = open()) { | }')).slice(0, 1), ['r: Reader']);
  assert.deepEqual(names(inMethod('try { } catch (IOException e) { | }')).slice(0, 1), ['e: IOException']);
  assert.deepEqual(names(inMethod('if (o instanceof String s) { | }')).slice(0, 1), ['s: String']);
  assert.deepEqual(names(inMethod('long[] parts = {1, 2}; int[] a[] = null, b; |')).slice(0, 3), ['b: int[]', 'a: int[][]', 'parts: long[]']);
  assert.deepEqual(names(inMethod('var d = 2.5; var t = "a"; var c = (Foo) d; var e = t; |')).slice(0, 4), ['e: String', 'c: Foo', 't: String', 'd: double']);
  assert.deepEqual(names(inMethod('names.map((a, b) -> a + |);')).slice(0, 2), ['b: ', 'a: ']);
  // A static method doesn't see the fields of an object.
  assert.deepEqual(names(inMethod('|', 'static void go()')), ['made: int']);
  const here = scope(inMethod('|', 'static <A, B> Map<A, B> go(final int n)')); assert.deepEqual([here.className, here.qualifiedName, here.method.name, here.method.returns, here.isStatic], ['T', 'a.b.T', 'go', 'Map<A, B>', true]);
  assert.equal(scope(inMethod('String[] a = |')).wanted, 'String[]'); assert.equal(scope(inMethod('int z; z = |')).wanted, 'int'); assert.equal(scope(inMethod('return |', 'List<String> go()')).wanted, 'List<String>');
});

test('a long table does not hold up what stands behind it, and code between its rows is code', () => {
  const table = `class Grid {\n    static final int[][] ROWS = {\n${'        {1, 2, 3},\n'.repeat(10500)}    };\n\n    void work(int more) {\n        String word = "a";\n        |\n    }\n}\n`, start = performance.now(), found = scope(table), took = performance.now() - start;
  // It takes some hundredths of a second. The words of the table were read again at each of its braces, which took more than ten.
  assert.ok(took < 3000, `${Math.round(took)} ms`); assert.ok(found.contexts.has('java.statement')); assert.deepEqual(found.variables.map(item => item.name), ['word', 'more', 'ROWS']);
  // Inside the braces of a table and of a call: a lambda, a class without a name, another table.
  const seen = code => { const { contexts, variables } = scope(inMethod(code)); return [contexts.has('java.statement') ? 'statement' : contexts.has('java.declaration') ? 'declaration' : contexts.has('java.expression') ? 'expression' : '', variables.map(item => item.name).slice(0, 3).join(' ')]; };
  assert.deepEqual(seen('Runnable[] all = { () -> { int own = 1; | } };'), ['statement', 'own n all']); assert.deepEqual(seen('run(1, () -> { int own = 1; | });'), ['statement', 'own n all']); assert.deepEqual(seen('int[][] rows = { {1}, {2, |} };'), ['expression', 'n all made']);
  assert.deepEqual(seen('run(new Object() { int own; | });'), ['declaration', 'n all own']); assert.deepEqual(seen('Object[] rows = { new Object() { void go() { int own = 1; | } } };'), ['statement', 'own n all']);
});

test('Java templates write what IntelliJ IDEA writes', () => {
  const text = (...args) => written(...args).text;
  assert.equal(text('sout'), 'System.out.println(|);'); assert.equal(text('souf'), 'System.out.printf("|");'); assert.equal(text('thr'), 'throw new |'); assert.equal(text('soutm'), 'System.out.println("Live.work");|');
  const soutp = written('soutp'); assert.equal(soutp.text, 'System.out.println("word = " + word + ", sizes = " + Arrays.toString(sizes) + ", names = " + names + ", counts = " + counts);|'); assert.deepEqual([soutp.imports, soutp.stops], [['java.util.Arrays'], []]);
  const soutv = written('soutv'); assert.equal(soutv.text, 'System.out.println("total = " + total);|'); assert.deepEqual(soutv.stops, ['VALUE']); assert.deepEqual(soutv.rows.VALUE.slice(-4), ['shown', 'true', 'false', 'this']);
  assert.equal(text('soutv', LIVE, { writes: [['VALUE', 'names.get("a")']] }), 'System.out.println("names.get(\\"a\\") = " + names.get("a"));|');
  assert.equal(text('fori', LIVE, { writes: [['LIMIT', '9']] }), 'for (int i = 0; i < 9; i++) {\n            |\n        }');
  const iter = written('iter'); assert.equal(iter.text, 'for (double part : parts) {\n            |\n        }'); assert.deepEqual(iter.stops, ['ITEMS', 'ITEM']);
  assert.deepEqual(iter.rows, { ITEMS: ['parts', 'sizes', 'names', 'counts.keySet()', 'counts.values()', 'counts.entrySet()'], ITEM: ['part', 'v'] });
  assert.equal(text('iter', LIVE, { writes: [['ITEMS', 'names']] }), 'for (String name : names) {\n            |\n        }');
  assert.equal(text('iter', LIVE, { writes: [['ITEMS', 'counts.entrySet()']] }), 'for (Map.Entry<String, Integer> stringIntegerEntry : counts.entrySet()) {\n            |\n        }');
  // A list nobody knows: its type is asked for.
  const unknown = written('iter', LIVE, { writes: [['ITEMS', 'things']] }); assert.equal(unknown.text, 'for (Object thing : things) {\n            |\n        }'); assert.deepEqual(unknown.stops, ['ITEMS', 'TYPE', 'ITEM']);
  assert.equal(text('itar'), 'for (int i = 0; i < parts.length; i++) {\n            double part = parts[i];\n            |\n        }');
  const itco = written('itco'); assert.equal(itco.text, 'for (Iterator<String> iterator = names.iterator(); iterator.hasNext(); ) {\n            String next = iterator.next();\n            |\n        }'); assert.deepEqual([itco.imports, itco.stops], [['java.util.Iterator'], ['ITERATOR', 'ITEMS', 'TYPE', 'ITEM']]);
  assert.equal(text('itli'), 'for (int i = 0; i < names.size(); i++) {\n            String s = names.get(i);\n            |\n        }');
  const itm = written('itm'); assert.equal(itm.text, 'for (Map.Entry<String, Integer> stringIntegerEntry : counts.entrySet()) {\n            String key = stringIntegerEntry.getKey();\n            Integer value = stringIntegerEntry.getValue();\n            |\n        }'); assert.deepEqual([itm.imports, itm.rows.ENTRY], [[], ['stringIntegerEntry', 'integerEntry', 'entry']]);
  assert.equal(text('ittok'), 'for (StringTokenizer stringTokenizer = new StringTokenizer(word); stringTokenizer.hasMoreTokens(); ) {\n            String s = stringTokenizer.nextToken();\n            |\n        }');
  assert.equal(text('inst'), 'if (total instanceof long) {\n            long l = (long) total;\n            |\n        }'); assert.equal(text('lst'), 'parts[parts.length - 1]|'); assert.equal(text('mx'), 'total = Math.max(total, );|');
  const toar = written('toar'); assert.equal(toar.text, 'names.toArray(new Object[0])|'); assert.deepEqual(toar.stops, ['TYPE', 'ITEMS']);
  assert.equal(text('C', LIVE, { selection: 'int a = 1;\n        work(a);' }), 'Callable<Object> callable = new Callable<Object>() {\n            public Object call() throws Exception {\n                int a = 1;\n                work(a);\n                |\n            }\n        };');
  assert.equal(text('I', LIVE, { selection: 'names' }), 'for (String name : names) {\n            |\n        }');
  assert.equal(written('psvm'), undefined); assert.equal(written('geti'), undefined); assert.equal(written('soutc'), undefined); assert.equal(written('else-if'), undefined);
});

test('templates of a class, of a consumer and of newer Java', () => {
  const inClass = 'class Live {\n    |\n}\n', opts = { indent: '    ' };
  assert.equal(written('psvm', inClass, opts).text, 'public static void main(String[] args) {\n        |\n    }'); assert.equal(written('psfi', inClass, opts).text, 'public static final int |');
  const geti = written('geti', inClass, opts); assert.equal(geti.text, 'public static Live getInstance() {\n        return ;\n    }|'); assert.deepEqual(geti.stops, ['VALUE']);
  assert.equal(written('sout', inClass), undefined);
  assert.equal(written('psvm', inClass, { ...opts, release: 25 }).text, 'static void main() {\n        |\n    }'); assert.equal(written('psvma', inClass, { ...opts, release: 25 }).text, 'static void main(String[] args) {\n        |\n    }');
  assert.equal(written('main', '|', { indent: '', release: 25 }).text, 'void main() {\n    |\n}'); assert.equal(written('main', '|', { indent: '' }).text, 'public static void main(String[] args) {\n    |\n}');
  assert.equal(written('soutc', LIVE.replace('|', 'names.forEach(|);')).text, 'System.out::println|'); assert.equal(written('iop', LIVE, { release: 25 }).text, 'IO.println(|);'); assert.equal(written('iop'), undefined);
  assert.equal(written('else-if', LIVE.replace('|', 'if (total > 1) {\n        } |')).text, 'else if () {\n            |\n        }');
});

test('a name that is taken already gets another one', () => {
  assert.equal(written('fori', LIVE.replace('|', 'for (int i = 0; i < 3; i++) { |')).text.split('\n')[0], 'for (int j = 0; j < ; j++) {');
  assert.equal(written('iter', LIVE.replace('|', 'String name = null; |'), { writes: [['ITEMS', 'names']] }).text.split('\n')[0], 'for (String name1 : names) {');
});

test('names keep their package when the file knows another one, and $END$, $$ and unknown variables', () => {
  const known = { imports: [{ name: 'java.awt.List', simple: 'List', isStatic: false }], types: ['Map'], packageName: 'demo' };
  assert.deepEqual(shortened('java.util.List a; java.util.Map b; java.util.Set c; java.lang.String d; demo.Live e; "java.util.Set"', known), { text: 'java.util.List a; java.util.Map b; Set c; String d; Live e; "java.util.Set"', imports: [{ name: 'java.util.Set', isStatic: false }] });
  assert.deepEqual(shortened('java.util.Arrays.asList(1)', known, { staticImport: true }), { text: 'asList(1)', imports: [{ name: 'java.util.Arrays.asList', isStatic: true }] });
  assert.equal(shortened('java.util.Set c;', known, { shorten: false }).text, 'java.util.Set c;');
  assert.deepEqual(piecesOf('a $$ $X$ $END$ $ b'), [{ text: 'a $ ' }, { name: 'X' }, { text: ' ' }, { name: 'END' }, { text: ' $ b' }]);
  assert.deepEqual(variablesOf({ text: '$B$ $A$ $END$', variables: [{ name: 'A' }, { name: 'GONE' }] }).map(item => item.name), ['A', 'B']);
  const expansion = new Expansion({ text: 'x = $A$, $B$, $A$;', variables: [] }, {}); assert.equal(expansion.write({ A: '1$2' }).snippet(), 'x = ${1:1\\$2}, ${2:}, ${1};$0');
});

test('expressions of variables', () => {
  const give = (text, env = {}) => evaluate(parseExpression(text), env)?.text;
  assert.equal(give('concat(capitalize(NAME), "Test", "\\"")', { values: { NAME: 'unit' } }), 'UnitTest"'); assert.equal(give('snakeCase("myFooBar")'), 'my_foo_bar'); assert.equal(give('capitalizeAndUnderscore("myFooBar")'), 'MY_FOO_BAR');
  assert.equal(give('lowercaseAndDash("myFooBar")'), 'my-foo-bar'); assert.equal(give('camelCase("my foo-bar")'), 'myFooBar'); assert.equal(give('underscoresToCamelCase("my_foo_bar")'), 'myFooBar'); assert.equal(give('substringBefore("a.b", ".")'), 'a');
  assert.equal(give('regularExpression("a1b2", "[0-9]", "")'), 'ab'); assert.equal(give('date("yyyy-MM-dd")', { now: new Date(2026, 11, 7) }), '2026-12-07'); assert.equal(give('time("HH:mm")', { now: new Date(2026, 11, 7, 9, 5) }), '09:05');
  assert.equal(give('fileNameWithoutExtension()', { file: { name: 'Live.java' } }), 'Live'); assert.equal(give('commentStart()', { language: 'sql' }), '--'); assert.equal(give('enum("a", "b")'), 'a'); assert.equal(give('groovyScript("1")'), undefined);
  assert.deepEqual(evaluate(parseExpression('enum("a", "b")'), {}).rows.map(row => row.text), ['a', 'b']);
  for (const bad of ['capitalize(', '"open', 'a b', 'concat(a,)']) assert.throws(() => parseExpression(bad), /can't be read/);
  assert.equal(parseExpression('  '), undefined);
  assert.equal(functionLabels.length, 60); for (const label of functionLabels) assert.equal(isKnownFunction(label.slice(0, label.indexOf('('))), !missingFunctions.has(label), label);
});

test('SQL templates at their places', () => {
  const kinds = (text, dialect = 'mysql') => { const [code, offset] = at(text); return [...sqlContexts(code, offset, dialect)].filter(id => !id.includes(':')).map(id => id.replace(/^sql\.?/u, '') || 'code').join(' '); };
  assert.equal(kinds('|'), 'code statement query'); assert.equal(kinds('select 1; -- a;\n|'), 'code statement query'); assert.equal(kinds('select * from (|'), 'code query'); assert.equal(kinds('create view v as |'), 'code query');
  assert.equal(kinds('select |'), 'code'); assert.equal(kinds('select \'a|'), ''); assert.equal(kinds('-- a |'), ''); assert.equal(kinds('/* a */ |'), 'code statement query'); assert.equal(kinds('insert into t (a) |'), 'code query');
  assert.ok(sqlContexts('', 0, 'oracle').has('sql.query:Oracle'));
  const fits = (abbreviation, dialect) => fitsPlace(BUILTINS.find(item => item.abbreviation === abbreviation), sqlContexts('', 0, dialect)); assert.deepEqual(['toprow', 'top', 'first', 'lim', 'col'].map(name => [fits(name, 'oracle'), fits(name, 'sqlserver')]), [[true, false], [false, true], [false, false], [true, true], [true, true]]);
  const selc = new Expansion(BUILTINS.find(item => item.abbreviation === 'selc'), {}, {}); assert.equal(selc.render().text, 'select count(*)\nfrom  alias\nwhere alias.;'); assert.deepEqual([selc.stops, selc.completes.table], [['table', 'alias'], true]);
  assert.deepEqual(selc.write({ table: 'order_items' }).rows.alias.map(row => row.text), ['oi', 'o']);
});

test('the setting changes, adds, removes and turns off templates', () => {
  assert.equal(new Set(BUILTINS.map(keyOf)).size, BUILTINS.length); for (const template of BUILTINS) assert.ok(template.description && template.contexts.length, template.abbreviation);
  const ids = new Set(); const walk = node => { if (node.id) ids.add(node.id); node.children?.forEach(walk); }; [...contextTrees.java, ...contextTrees.database].forEach(walk); for (const template of BUILTINS) for (const id of template.contexts) assert.ok(ids.has(id), id);
  const plain = catalogOf(); assert.equal(plain.templates.length, BUILTINS.length); assert.ok(plain.templates.every(item => item.isOn && !item.isChanged)); assert.equal(plain.expandWith, 'tab');
  const { templates, groups } = catalogOf({ templates: [{ of: 'Java/sout', group: 'Java', abbreviation: 'sysout', text: 'print($END$);', contexts: ['java.statement'] }, { abbreviation: 'mine', text: 'x' }, { abbreviation: 'no good', text: 'x' }, { abbreviation: 'empty', text: '' }], removed: ['Java/serr'], off: ['Java/thr'], groups: ['Kept'] }, { liveTemplatesDisabled: ['iter'] });
  const find = name => templates.find(item => item.abbreviation === name); assert.deepEqual([find('sout'), find('serr'), find('no good'), find('empty')], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([find('sysout').isBuiltin, find('sysout').isChanged, find('sysout').text, find('sysout').of], [true, true, 'print($END$);', 'Java/sout']); assert.deepEqual([find('thr').isOn, find('iter').isOn, find('mine').isOn, find('mine').group, find('mine').isBuiltin], [false, false, true, 'user', undefined]); assert.ok(groups.includes('Kept'));
  // Templates of the older setting keep working.
  const old = fromSnippet({ prefix: 'dbg', body: 'log(${1:value}, $2, ${1});\n\t$0', description: 'Debug' }); assert.equal(old.text, 'log($V1$, $V2$, $V1$);\n    $END$'); assert.deepEqual(old.variables.map(item => [item.name, item.default]), [['V1', '"value"'], ['V2', '']]); assert.ok(catalogOf({}, { liveTemplates: [{ prefix: 'dbg', body: 'x' }] }).templates.some(item => item.abbreviation === 'dbg'));
});
