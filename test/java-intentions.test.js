'use strict';

// What can be done at the caret of a Java file besides repairing a problem (runtime/java-inspections/*Intentions.java). The tests that read
// Java use the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION=<…/resources/app/extensions/rocketbrain>.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');
const samples = require('./fixtures/java-intention-samples.json');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
const intentions = async () => { const module = { exports: {} }; Function('module', 'exports', (await esbuild.build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainIntentionsPage.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' })).outputFiles[0].text)(module, module.exports); return module.exports; };

/** Asks at the place between ‹ and ›; the answer knows each offer by its title. */
function inspector(t, level = 21) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-offers-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } }), file = path.join(root, 'shop', 'Box.java');
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const modules = [{ level, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }];
  return async (marked, by = 0) => {
    const at = marked.indexOf('‹') + by, text = marked.replace(/[‹›]/gu, ''), offers = await live.offers({ path: file, text, modules }, at);
    return { text, offers, titles: offers.map(offer => offer.title), after: title => { const offer = offers.find(item => item.title === title); assert.ok(offer, `${title} in ${offers.map(item => item.title).join('; ')}`); return apply(text, offer.edits); } };
  };
}
const apply = (text, edits) => edits.map((edit, at) => [...edit, at]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[3] - a[3]).reduce((all, [start, end, code]) => all.slice(0, start) + code + all.slice(end), text);
const squeezed = text => text.replace(/\s+/gu, ' ').trim();
const inMethod = (code, given = '') => `package shop;\n\nimport java.io.*;\nimport java.util.*;\n\nclass Box {\n    private int total;\n\n    void run(${given}) {\n${code.split('\n').map(line => `        ${line}`).join('\n')}\n    }\n    void open() {} void stop() {} void close() {}\n}\n`;

test('what the settings page shows for an action is what the action writes', withEngine, async t => {
  const { intentionRules, intentionOf } = await intentions(), ask = inspector(t), wrong = [];
  const places = { u: ['', ''], m: ['import java.io.*;\nimport java.util.*;\n\nclass Box {\n', '\n}\n'], s: ['import java.io.*;\nimport java.util.*;\n\nclass Box {\n    void run(GIVEN) {\n', '\n    }\n    void open() {} void stop() {} void close() {} enum Size { SMALL, LARGE }\n}\n'] };
  assert.deepEqual(Object.keys(samples).filter(id => !intentionRules[id]), []);
  for (const [id, [mode, given]] of Object.entries(samples)) {
    const rule = intentionRules[id], [head, tail] = places[mode], from = rule.before.indexOf('›') - rule.before.indexOf('‹') - 1; let found;
    for (const by of [0, 1, from]) { const { text, offers } = await ask(`package shop;\n\n${head.replace('GIVEN', given)}${rule.before}${tail}`, by), offer = offers.find(item => rule.title.test(item.title)); if (offer) { found = { text, ...offer }; break; } }
    if (!found) { wrong.push(id); continue; } if (intentionOf('java', found.title) !== id) wrong.push([id, found.title, intentionOf('java', found.title)]);
    const after = found.copied === undefined ? apply(found.text, found.edits) : `// ${found.copied}`; if (!squeezed(after).replace(/^package shop; /u, '').includes(squeezed(rule.after))) wrong.push([id, after, rule.after]);
  }
  assert.deepEqual(wrong, []);
});

test('an action is not offered where it would break the code', withEngine, async t => {
  const ask = inspector(t), no = [
    // A name that instanceof gives to a value is known only behind it.
    ["Flip '&&' (changes semantics)", 'if (item instanceof String s ‹&&› s.isEmpty()) stop();'], ["Replace 'while' with 'do while'", '‹while› (item instanceof String s) item = s.trim();'], ["Split into 2 'if' statements", 'if (item instanceof String s ‹&&› s.isEmpty()) stop();\nelse if (item instanceof String s) open();'],
    ["Replace with 'if' statement", 'String name = item instanceof String s ? s.isEmpty() ‹?› "none" : s : "";'], ["Split into 2 'if' statements", 'if (total > 1 ‹||› !(item instanceof String s)) return;\nSystem.out.println(s);'],
    ["Move up into 'if' statement branches", 'if (total > 1) { int size = 3; open(); } else stop();\n‹for› (int size = 0; size < 3; size++) close();'], ["Move up into 'if' statement branches", 'if (total > 1) open();\n‹if› (!(item instanceof String s)) return;\nSystem.out.println(s);'],
    // null is no value to turn round.
    ["Negate '?:'", 'Boolean known = total > 1 ‹?› item == null : null;'], ["Replace '?:' with boolean expression", 'Boolean known = total > 1 ‹?› item == null : null;'],
    ["Flip ',' (may change semantics)", 'total = "abc".indexOf("b"‹,› 2);'],
    ["Expand method call chain into call sequence", 'total = item.toString().‹trim›().length();'], ['Reverse direction of for loop', '‹for› (int k = 0; k < 9; k++) { if (total > k) break; k++; }'],
    ["Invert 'if' condition", 'if (item ‹instanceof› String) stop();'],
  ];
  const wrong = []; for (const [title, code] of no) { const { titles } = await ask(inMethod(code, 'Object item, List<Object> all')); if (titles.includes(title)) wrong.push([title, code]); } assert.deepEqual(wrong, []);
  // A field that other files can use keeps its type, and a method of an interface stays public while a class uses it.
  const members = async code => (await ask(`package shop;\n\n${code}\n`)).titles;
  assert.ok(!(await members('class Box {\n    int ‹turns› = 1;\n}')).includes('Convert to atomic')); assert.ok((await members('class Box {\n    private int ‹turns› = 1;\n}')).includes('Convert to atomic'));
  const helper = use => `interface Box {\n    default int ‹twice›() {\n        return 2;\n    }\n    default int more() {\n        return twice();\n    }\n}\nclass Crate implements Box {\n    int all() {\n        return ${use};\n    }\n}`; assert.ok((await members(helper('1'))).includes("Make 'twice()' private")); assert.ok(!(await members(helper('twice()'))).includes("Make 'twice()' private"));
  assert.deepEqual(await members('class Box {\n    void open( {\n        ‹return›;\n    }\n}'), [], 'nothing while the code cannot be read');
});

test('new names avoid the ones that are there', withEngine, async t => {
  const ask = inspector(t), write = async (code, title, given = 'List<String> rows, Object item') => squeezed((await ask(inMethod(code, given))).after(title));
  assert.match(await write('int i = 4;\n‹for› (String row : rows) System.out.println(row + i);', "Replace for-each loop with indexed 'for' loop"), /for \(int j = 0; j < rows\.size\(\); j\+\+\) \{ String row = rows\.get\(j\); System\.out\.println\(row \+ i\); \}/u);
  assert.match(await write('String s = "";\nif (item ‹instanceof› String) {\n    open();\n}', "Insert '(String)item' declaration"), /String s1 = \(String\) item; open\(\);/u);
  assert.match(await write('rows.forEach(‹row› -> System.out.println("- " + row));', 'Extract to method reference'), /private int total; private static void accept\(String row\) \{ System\.out\.println\("- " \+ row\); \} void run\(.*rows\.forEach\(Box::accept\);/u);
  // null alone could mean either method.
  const { after } = await ask('package shop;\n\nclass Box {\n    void ‹show›(String text) {\n    }\n    void show(Integer number) {\n    }\n}\n'); assert.match(squeezed(after('Generate overloaded method with default parameter values')), /void show\(\) \{ show\(\(String\) null\); \}/u);
});

test('comparisons, empty values and what only one method has', withEngine, async t => {
  const ask = inspector(t), write = async (code, title, given = 'String name, int limit') => squeezed((await ask(inMethod(code, given))).after(title)), titles = async (code, given = 'String name, int limit') => (await ask(inMethod(code, given))).titles;
  assert.match(await write('boolean one = limit > 1 || name.equals("a") ‹||› name.equals("b") || name.equals("c");', 'Fold expression into Stream chain'), /boolean one = limit > 1 \|\| List\.of\("a", "b", "c"\)\.contains\(name\);/u);
  const twice = await titles('boolean one = name.equals("a") ‹||› name.equals("a");'); assert.ok(!twice.includes('Extract Set from comparison chain'), 'a Set takes no text twice');
  assert.match(await write('String sure = name ‹!=› null ? name : "none";', "Replace conditional expression with 'Objects.requireNonNullElse()' call"), /String sure = Objects\.requireNonNullElse\(name, "none"\);/u);
  const other = await titles('String sure = name ‹!=› null ? name : System.getProperty("x");'); assert.ok(!other.some(title => /requireNonNullElse|Optional/u.test(title)), 'it would be asked every time, and may be null');
  assert.match(await write('String sure = name ‹==› null ? "none" : name.trim() + limit;', 'Replace with Optional.ofNullable() chain'), /String sure = Optional\.ofNullable\(name\)\.map\(s -> s\.trim\(\) \+ limit\)\.orElse\("none"\);/u);
  assert.match(await write('‹while› (true) {\n    if (limit > 3 && name.isEmpty()) break;\n    limit++;\n}', 'Move condition to loop'), /while \(limit <= 3 \|\| !name\.isEmpty\(\)\) \{ limit\+\+; \}/u);
  assert.match(await write('int[] parts = {4, 5};\n‹for› (int i = 0; i < parts.length; i++) System.out.println(parts[i]);', 'Unroll loop'), /System\.out\.println\(parts\[0\]\); System\.out\.println\(parts\[1\]\);/u);
  assert.match(await write('int a = 1, ‹b› = limit, c;\nb++;\nc = b;\nSystem.out.println(a + c);', 'Convert to atomic'), /int a = 1; AtomicInteger b = new AtomicInteger\(limit\); int c; b\.getAndIncrement\(\); c = b\.get\(\);/u);
  const field = async (code, title) => { const { titles, after } = await ask(`package shop;\n\n${code}\n`); return titles.includes(title) ? squeezed(after(title)) : titles; }, local = "Convert field to local variable in method 'show'";
  assert.equal(await field('class Box {\n    private String ‹label› = "a";\n\n    void show() {\n        this.label = "b";\n        System.out.println(this.label);\n    }\n}', local), 'package shop; class Box { void show() { String label = "b"; System.out.println(label); } }');
  assert.ok(Array.isArray(await field('class Box {\n    private String ‹label› = "a";\n\n    void show() {\n        System.out.println(label);\n        label = "b";\n    }\n}', local)), 'it is read before'); assert.ok(Array.isArray(await field('class Box {\n    private String ‹label›;\n\n    Runnable show() {\n        label = "b";\n        return () -> System.out.println(label);\n    }\n}', local)), 'somebody else reads it later');
  assert.equal(await field('class Box {\n    private int width;\n\n    void show() {\n        ‹width› = 4;\n        System.out.println(width);\n    }\n}', 'Move assignment to field declaration'), 'package shop; class Box { private int width = 4; void show() { System.out.println(width); } }');
});

test('what stands in front of a name, its comment and a variable for a value', withEngine, async t => {
  const ask = inspector(t), file = code => ask(`package shop;\n\n${code}\n`), ways = async code => { const { text, offers } = await file(code), offer = offers.find(item => /^(?:Change access modifier|Make '.*' (?:public|package-private|private))$/u.test(item.title)); return offer && (offer.ways ? offer.ways.map(way => `${way.name}${way.isNow ? '*' : ''}: ${squeezed(apply(text, way.edits)).slice(14)}`) : [offer.title, squeezed(apply(text, offer.edits)).slice(14)]); };
  assert.deepEqual(await ways('class Box {\n    /** Wide. */\n    @Deprecated private static int ‹width›;\n}'), ['public: class Box { /** Wide. */ @Deprecated public static int width; }', 'protected: class Box { /** Wide. */ @Deprecated protected static int width; }', 'package-private: class Box { /** Wide. */ @Deprecated static int width; }', 'private*: class Box { /** Wide. */ @Deprecated private static int width; }']);
  assert.deepEqual((await ways('abstract class Box {\n    ‹abstract› int width();\n}')).map(way => way.split(':')[0]), ['public', 'protected', 'package-private*'], 'others have to write it'); assert.deepEqual((await ways('record Box(int a) {\n    ‹Box› {}\n}')).map(way => way.split(':')[0]), ['public', 'protected', 'package-private*'], 'not less than the record');
  assert.deepEqual(await ways('public class ‹Box› {}'), ["Make 'Box' package-private", 'class Box {}']); assert.deepEqual(await ways('enum Box {\n    A;\n\n    ‹Box›() {}\n}'), ["Make 'Box()' private", 'enum Box { A; private Box() {} }']);
  for (const code of ['class Box {\n    public String ‹toString›() { return ""; }\n}', 'interface Box {\n    int ‹width›();\n}', 'enum Box { ‹A›, B }', 'class Box {\n    int width(int ‹by›) { return by; }\n}', 'class Box {\n    void run() {\n        class ‹Part› {}\n    }\n}', 'class ‹Other› {}\n\npublic class Box {}']) assert.equal(await ways(code), undefined, code);
  // A comment for everything that has none.
  const comment = async code => { const { text, offers } = await file(code), offer = offers.find(item => item.title === 'Add Javadoc'); return offer && apply(text, offer.edits).slice(15); };
  assert.equal(await comment('class Box {\n    @Deprecated\n    <T> T ‹pick›(T one, int at) throws java.io.IOException { return one; }\n}'), 'class Box {\n    /**\n     * \n     * @param <T>\n     * @param one\n     * @param at\n     * @return\n     * @throws java.io.IOException\n     */\n    @Deprecated\n    <T> T pick(T one, int at) throws java.io.IOException { return one; }\n}\n');
  assert.equal(await comment('class Box {\n    int one, ‹two›;\n}'), 'class Box {\n    /**\n     * \n     */\n    int one, two;\n}\n'); assert.equal(await comment('class Box {\n    /** It. */\n    int ‹one›;\n}'), undefined); assert.equal(await comment('class Box {\n    void run(int ‹a›) {}\n}'), undefined);
  const lines = inspector(t, 25); assert.match(squeezed((await lines('package shop;\n\nrecord ‹Box›(int a) {}\n')).after('Add Javadoc')), /^package shop; \/\/\/ \/\/\/ @param a record Box/u); assert.ok(!(await lines('package shop;\n\n/// It.\nrecord ‹Box›(int a) {}\n')).titles.includes('Add Javadoc'));
  // The value of a whole statement, wherever the caret stands in it.
  const taken = async (code, given = 'List<String> all, int size') => { const { text, offers } = await ask(inMethod(code, given)), offer = offers.find(item => item.title === 'Introduce local variable'); return offer && [text.slice(...offer.value), squeezed(apply(text, offer.edits)).replace(/^.*void run\([^)]*\) \{ | \} void open.*$/gu, '')]; };
  assert.deepEqual(await taken('all.add("a".‹trim›());'), ['all.add("a".trim())', 'boolean add = all.add("a".trim());']); assert.deepEqual(await taken('if (size > 1) ‹all›.size();'), ['all.size()', 'if (size > 1) { int size1 = all.size(); }']);
  assert.deepEqual(await taken('if (size > 1 && item instanceof String add) {\n    return;\n}\nall.‹add›("a");', 'List<String> all, int size, Object item'), ['all.add("a")', 'if (size > 1 && item instanceof String add) { return; } boolean add1 = all.add("a");']); assert.match((await taken('all.‹getClass›();'))[1], /^Class<\? extends List> class1 = all\.getClass\(\);$/u);
  for (const code of ['all.‹clear›();', 'size ‹=› 2;', 'int more = all.‹size›();', '‹return›;']) assert.equal(await taken(code), undefined, code);
  assert.match(squeezed((await file('class Box {\n    int width;\n\n    int width() {\n        ‹return› width;\n    }\n}')).after('Introduce local variable')), /int width1 = width; return width1;/u);
});

test('lambdas, fields for parameters and anonymous classes are offered where the original has them', withEngine, async t => {
  const ask = inspector(t), titles = async (code, given) => (await ask(inMethod(code, given))).titles, has = async (code, title, given = 'List<String> all') => (await titles(code, given)).includes(title);
  const each = "Replace 'forEach()' call with loop"; for (const code of ['all.‹forEach›(one -> System.out.println(one));', 'all.forEach(one -> System.out.‹println›(one));', 'all.forEach(one -> {\n    System.out.‹print›(one);\n});', 'all.forEach(System.out::‹println›);']) assert.ok(await has(code, each), code); assert.ok(!await has('‹all›.forEach(one -> System.out.println(one));', each));
  const taken = 'Extract to method reference'; assert.ok(!await has('all.forEach(one ‹->› { System.out.print(one); });', taken), 'it can name the method as it is'); assert.ok(await has('all.forEach(one ‹->› { System.out.print(one + 1); });', taken));
  const split = 'Split into declaration and assignment'; assert.ok(await has('Runnable ‹run› = new Runnable() { public void run() {} };', split)); for (const code of ['Runnable run = new ‹Runnable›() { public void run() {} };', 'Runnable run = new Runnable() { public void ‹run›() {} };']) assert.ok(!await has(code, split), code); assert.ok(await has('Object run = new ‹Object›();', split));
  // A field with the name of the parameter takes it.
  const store = async code => { const { text, offers } = await ask(`package shop;\n\n${code}\n`), offer = offers.find(item => item.title === "Assign parameter to field 'width'"); return offer && squeezed(apply(text, offer.edits)).slice(14); };
  assert.equal(await store('class Box {\n    final int width;\n\n    Box(int ‹width›) {\n    }\n}'), 'class Box { final int width; Box(int width) { this.width = width; } }'); assert.equal(await store('class Box {\n    static long width;\n\n    static void set(int ‹width›) {\n        width++;\n    }\n}'), 'class Box { static long width; static void set(int width) { Box.width = width; width++; } }');
  for (const code of ['class Box {\n    int width;\n\n    void set(int ‹width›) {\n        this.width = width;\n    }\n}', 'class Box {\n    final int width = 1;\n\n    void set(int ‹width›) {\n    }\n}', 'class Box {\n    int width;\n\n    static void set(int ‹width›) {\n    }\n}', 'class Box {\n    String width;\n\n    void set(int ‹width›) {\n    }\n}', 'class Box {\n    int height;\n\n    void set(int ‹width›) {\n    }\n}']) assert.equal(await store(code), undefined, code);
  // A number that only becomes long.
  assert.match(squeezed((await ask('package shop;\n\nclass Box {\n    private static long ‹seen› = 4;\n\n    static void see(int by) {\n        seen = by + 1;\n        seen = 5;\n    }\n}\n')).after("Convert to 'ThreadLocal'")), /withInitial\(\(\) -> 4L\).* seen\.set\(\(long\) \(by \+ 1\)\); seen\.set\(5L\);/u);
  assert.ok(!await has('long at = all ‹==› null ? 0 : (long) all.size();', 'Replace with Optional.ofNullable() chain'));
});

test('what try opens and catches is written over', withEngine, async t => {
  const ask = inspector(t), box = body => `package shop;\n\nimport java.io.*;\n\nclass Box {\n    int size;\n\n${body}\n}\n`, read = async body => { const text = box(body), found = await ask(text); return { titles: found.titles, after: title => squeezed(found.after(title)).replace(/^.*?int size; | \}$/gu, '') }; };
  const resource = await read('    void load() throws IOException {\n        ‹try› (Reader a = new StringReader("a"); Writer b = new StringWriter()) {\n            a.transferTo(b);\n        } finally {\n            size++;\n        }\n    }');
  assert.equal(resource.after("Split 'try' statement with multiple resources"), 'void load() throws IOException { try (Reader a = new StringReader("a")) { try (Writer b = new StringWriter()) { a.transferTo(b); } } finally { size++; } }');
  assert.equal(resource.after("Replace 'try-with-resources' with 'try finally'"), 'void load() throws IOException { try { Reader a = new StringReader("a"); try { Writer b = new StringWriter(); try { a.transferTo(b); } finally { b.close(); } } finally { a.close(); } } finally { size++; } }');
  const nested = (caught, body = 'size++;') => `    void load() {\n        ‹try› {\n            try (Reader a = new FileReader("a")) {\n                a.read();\n            } catch (${caught} e) {\n                ${body}\n            }\n        } catch (IOException e) {\n            size--;\n        }\n    }`, merge = "Merge nested 'try' statements";
  assert.equal((await read(nested('FileNotFoundException'))).after(merge), 'void load() { try (Reader a = new FileReader("a")) { a.read(); } catch (FileNotFoundException e) { size++; } catch (IOException e) { size--; } }');
  assert.ok(!(await read(nested('Exception'))).titles.includes(merge), 'nothing would be left for the second section'); assert.ok(!(await read(nested('FileNotFoundException', 'throw e;'))).titles.includes(merge), 'the outer section catches what the inner one throws');
  const wide = await read('    void load() {\n        try {\n            new FileReader("a").read();\n            Class.forName("a");\n        } catch (FileNotFoundException e) {\n            size++;\n        } ‹catch› (Exception e) {\n            size--;\n        }\n    }');
  assert.match(wide.after('Detail exceptions'), /catch \(FileNotFoundException e\) \{ size\+\+; \} catch \(IOException e\) \{ size--; \} catch \(ClassNotFoundException e\) \{ size--; \} \}$/u);
  const thrown = "Replace 'catch' section with 'throws' declaration", several = await read('    void load() throws IOException {\n        try {\n            open();\n        } ‹catch› (final IllegalStateException | IllegalArgumentException e) {\n            size++;\n        }\n    }\n\n    void open() throws IOException {}');
  assert.match(several.after(thrown), /^void load\(\) throws IOException, IllegalStateException, IllegalArgumentException \{ open\(\); \} void open/u); assert.match(several.after("Split multi-catch into separate 'catch' blocks"), /\} catch \(final IllegalStateException e\) \{ size\+\+; \} catch \(final IllegalArgumentException e\) \{ size\+\+; \} \}/u);
  const caught = (head, type = 'IOException', body = 'System.in.read();', behind = '') => `    ${head} {\n        try {\n            ${body}\n        } ‹catch› (${type} e) {\n            size++;\n        }${behind}\n    }`;
  assert.match((await read(caught('void load()', 'IllegalStateException', 'int size = 2;', '\n        int size = 3;'))).after(thrown), /^void load\(\) throws IllegalStateException \{ \{ int size = 2; \} int size = 3; \}/u, 'a name that stands behind it again');
  assert.ok(!(await read(caught('public String toString()', 'IOException', 'System.in.read();', '\n        return "a";'))).titles.includes(thrown), 'the method above throws nothing'); assert.ok(!(await read(caught('int load()', 'IllegalStateException', 'return 1;', '\n        return 2;'))).titles.includes(thrown), 'what stands behind would never run');
  // try (name) takes no call.
  const held = await read('    private final Reader ‹kept› = new StringReader("a");\n\n    void load() throws IOException {\n        try (kept) {\n            kept.read();\n        }\n    }'); assert.ok(!held.titles.some(title => /atomic|ThreadLocal/u.test(title)));
});

test('a variable that is only another name can go', withEngine, async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-offers-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } }), file = path.join(root, 'shop', 'Box.java');
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const fixed = async (code, given, isMeant = item => item.id === 'UnnecessaryLocalVariable') => { const text = inMethod(code, given); let all = []; await live.inspect({ path: file, text, checks: ['UnnecessaryLocalVariable', 'unused'], names: [], options: {}, modules: [{ level: 21, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }], texts: [] }, part => { all = (part.files.get(0) ?? []).filter(isMeant); }); return all.length ? all.map(item => [item.fix, squeezed(apply(text, item.edits)).replace(/^.*void run\([^)]*\) \{ | \} void open.*$/gu, '')]) : undefined; };
  assert.deepEqual(await fixed('String same = name;\nopen();\nSystem.out.println(same + same);', 'String name'), [['Inline variable', 'open(); System.out.println(name + name);']]);
  for (const code of ['String same = name;\nname = "b";\nSystem.out.println(same);', 'String same = name;\nsame += "b";\nSystem.out.println(same);', 'Object same = name;\nSystem.out.println(same);', 'int same = total;\nopen();\nSystem.out.println(same);']) assert.equal(await fixed(code, 'String name'), undefined, code);
  // A variable that is only counted up is never read.
  const spare = item => item.id === 'unused' && item.fix === 'Remove unused variable' && /'(?:spare|total)'/u.test(item.message);
  assert.deepEqual(await fixed('int spare = 1;\nspare++;\n--spare;\nspare += 2;\nopen();\nSystem.out.println(total);', '', spare), [['Remove unused variable', 'open(); System.out.println(total);']]); assert.equal(await fixed('int spare = 1;\nSystem.out.println(spare++ + total);', '', spare), undefined);
  assert.deepEqual(await fixed('total++;\nthis.total--;\nopen();', '', spare), [['Remove unused variable', 'open();']]);
});

test('loops, streams and fields are written over whole', withEngine, async t => {
  const ask = inspector(t), write = async (code, title, given) => squeezed((await ask(inMethod(code, given))).after(title));
  assert.match(await write('List<Integer> sizes = rows.stream().filter(r -> !r.isEmpty()).‹map›(String::length).toList();', 'Replace Stream API chain with loop', 'List<String> rows'), /List<Integer> sizes = new ArrayList<>\(\); for \(String r : rows\) \{ if \(!r\.isEmpty\(\)\) \{ Integer length = r\.length\(\); sizes\.add\(length\); \} \}/u);
  // A name that a later statement declares is not taken from the lambda.
  assert.match(await write('long many = rows.stream().‹filter›(r -> r.isEmpty()).count();\nrows.forEach(r -> System.out.println(r));', 'Replace Stream API chain with loop', 'List<String> rows'), /long many = 0L; for \(String row : rows\) \{ if \(row\.isEmpty\(\)\) \{ many\+\+; \} \}/u);
  assert.match(await write('‹System›.out.println(Thread.MIN_PRIORITY);\nSystem.out.println(Thread.MAX_PRIORITY);', 'Collapse into loop'), /for \(int i : new int\[\]\{Thread\.MIN_PRIORITY, Thread\.MAX_PRIORITY\}\) \{ System\.out\.println\(i\); \}/u);
  assert.match(await write('parts.forEach((key, ‹part›) -> open());', 'Expand parameter types to (String key, Node part)', 'Map<String, org.w3c.dom.Node> parts'), /import org\.w3c\.dom\.Node; .*parts\.forEach\(\(String key, Node part\) -> open\(\)\);/u);
  assert.match(await write('‹for› (Object one : all) if (one instanceof String s) System.out.println(s);', "Collapse loop with stream 'forEach()'", 'List<Object> all'), /all\.(?:stream\(\)\.)?forEach\(one -> \{ if \(one instanceof String s\) System\.out\.println\(s\); \}\);/u, 'the question stays with the name that it gives');
  assert.match(await write('‹for› (Map.Entry<String, Integer> e : sizes.entrySet()) System.out.println(e.getKey() + e.getValue());', "Replace with 'Map.forEach()'", 'Map<String, Integer> sizes'), /sizes\.forEach\(\(key, value\) -> System\.out\.println\(key \+ value\)\);/u);
  const { after } = await ask('package shop;\n\nclass Box {\n    private int ‹turns› = 2;\n\n    int next() {\n        turns += 3;\n        --turns;\n        if (turns > 9) turns = 0;\n        return turns++;\n    }\n}\n');
  assert.match(squeezed(after('Convert to atomic')), /import java\.util\.concurrent\.atomic\.AtomicInteger; class Box \{ private final AtomicInteger turns = new AtomicInteger\(2\); int next\(\) \{ turns\.addAndGet\(3\); turns\.decrementAndGet\(\); if \(turns\.get\(\) > 9\) turns\.set\(0\); return turns\.getAndIncrement\(\); \} \}/u);
});
