'use strict';

// The static methods and fields an unknown name could be imported from (docs/desktop-05580-auto-import.md): runtime/java-inspections/StaticMembers.java.
// The tests use the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };
const OTHERS = {
  'other/Ledger.java': 'package other;\n\npublic class Ledger {\n    public static final int LEDGER_LIMIT = 5;\n    static int HIDDEN_LIMIT = 6;\n\n    public static String ledgerName(int number) { return "ledger " + number; }\n    private static String secretName() { return ""; }\n    public String ownName() { return ""; }\n    public interface Rules { int RULE_COUNT = 3; static int ruled(String... names) { return names.length; } }\n}\n',
  'more/Shelf.java': 'package more;\n\npublic class Shelf {\n    public static String shelfName(String name) { return name; }\n    public static String ledgerName(String name) { return name; }\n    public enum Size { SMALL_SHELF, LARGE_SHELF }\n}\n',
  'Loose.java': 'public class Loose { public static void looseName() { } }\n',
  'demo/Near.java': 'package demo;\n\nclass Near {\n    static int nearName() { return 1; }\n}\n',
};
/** What an unknown name could be: the name stands at | in the class demo.Three. */
function asker(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-statics-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } });
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  for (const [name, text] of Object.entries(OTHERS)) { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); }
  const modules = [{ level: 21, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }];
  return async code => { const marked = `package demo;\n\npublic class Three {\n    static int ownName() { return 0; }\n    void run() {\n        ${code}\n    }\n}\n`; return (await live.statics({ path: path.join(root, 'demo', 'Three.java'), text: marked.replace('|', ''), modules }, marked.indexOf('|'))).map(part => part.join(' ')); };
}

test('the sources of the project have a static method or field with the name', withEngine, async t => {
  const ask = asker(t);
  assert.deepEqual(await ask('String a = |shelfName("a");'), ['method more.Shelf']);
  assert.deepEqual(await ask('int c = |LEDGER_LIMIT;'), ['constant other.Ledger']);
  // Of two methods with the name the one that takes the value, and both when none does.
  assert.deepEqual(await ask('String b = |ledgerName(2);'), ['method other.Ledger']); assert.deepEqual(await ask('String b = |ledgerName("2");'), ['method more.Shelf']);
  assert.deepEqual(await ask('String b = |ledgerName();'), ['method more.Shelf', 'method other.Ledger']); assert.deepEqual(await ask('String b = |ledgerName(unknown);'), ['method more.Shelf', 'method other.Ledger'], 'a value that nobody knows fits all');
  assert.deepEqual(await ask('Object d = |SMALL_SHELF;'), ['constant more.Shelf.Size']); assert.deepEqual(await ask('int d = |RULE_COUNT;'), ['constant other.Ledger.Rules']);
  for (const call of ['|ruled();', '|ruled("a", "b");', '|ruled(new String[0]);']) assert.deepEqual(await ask(call), ['method other.Ledger.Rules'], call);
  assert.deepEqual(await ask('|nearName();'), ['method demo.Near'], 'a class of the same package needs not be public');
});

test('nothing is offered that code cannot import, and nothing for a name of something', withEngine, async t => {
  const ask = asker(t);
  for (const call of ['|secretName();', '|looseName();', 'int h = |HIDDEN_LIMIT;', '|nobodyHasThis();', 'String a = more.Shelf.|shelfName("a");', '|Shelf.shelfName("a");', '"a".|repeat(2);', '|ownName();']) assert.deepEqual(await ask(call), [], call);
});

test('the JDK is looked through, and its inner packages are left out', withEngine, async t => {
  const ask = asker(t);
  assert.deepEqual(await ask('Object d = |emptyList();'), ['method java.util.Collections']); assert.deepEqual(await ask('Object s = |toUnmodifiableSet();'), ['method java.util.stream.Collectors']);
  assert.ok((await ask('Object s = |UTF_8;')).includes('constant java.nio.charset.StandardCharsets')); assert.deepEqual(await ask('int n = |parseInt("1");'), ['method java.lang.Integer']);
  const names = await ask('int m = |max(1, 2);'); assert.ok(names.includes('method java.lang.Math') && names.includes('method java.lang.Integer') && !names.some(name => /\s(?:sun|com\.sun|jdk)\./u.test(name)), names.join());
  const started = performance.now(); await ask('Object d = |emptyMap();'); assert.ok(performance.now() - started < 3000, 'what was read is kept');
});
