'use strict';

// Type Info of a Java file (runtime/java-inspections/Types.java) at the places that were pressed in IntelliJ IDEA 2026.3
// (docs/desktop-04850-editor-keys.md). The tests that read Java use the engine of an installed app: ROCKETBRAIN_ENGINE_EXTENSION.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readBundledEngine } = require('../src/java/bundled-engine');
const { LiveInspector } = require('../src/inspections/java-inspector');

const installed = process.env.ROCKETBRAIN_ENGINE_EXTENSION, engine = installed && readBundledEngine(path.resolve(installed)), withEngine = { skip: engine ? false : 'no engine in ROCKETBRAIN_ENGINE_EXTENSION', timeout: 300_000 };

/** The expressions and types at the place of ‹. */
function asker(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-types-'))), live = new LiveInspector({ engine, storage: path.join(os.tmpdir(), 'rb-inspector-of-tests'), onError: error => { throw error; } });
  t.after(async () => { live.dispose(); await new Promise(resolve => { setTimeout(resolve, 200); }); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const modules = [{ level: 21, system: engine.javaHome, sources: [root], classpath: [], roots: [root] }];
  return async marked => {
    const at = marked.indexOf('‹'), text = marked.replace('‹', ''), found = await live.types({ path: path.join(root, 'shop', 'Box.java'), text, modules }, at);
    return found.map(item => [text.slice(item.start, item.end).replace(/\s+/gu, ' '), item.type]);
  };
}
const inBox = code => `package shop;\n\nimport java.util.*;\nimport java.util.stream.*;\n\nclass Box {\n    private String label = "x";\n    private int width;\n    Box(int size) {}\n    void stop() {}\n    String pack(String first, int second, boolean third) { return first; }\n` +
  `    void run(List<String> words, List<?> things, String name, String kind) {\n        ${code}\n    }\n}\n`;

test('Type Info lists the expressions around the caret with their types', withEngine, async t => {
  const ask = asker(t), filter = 'words.stream().filter(w -> w.length() > 4)', count = `${filter}.count()`;
  const places = [
    [`long many = ‹${count};`, [['words', 'List<String>'], ['words.stream()', 'Stream<String>'], [filter, 'Stream<String>'], [count, 'long']]],
    ['long many = words.‹stream().filter(w -> w.length() > 4).count();', [['words.stream()', 'Stream<String>'], [filter, 'Stream<String>'], [count, 'long']]],
    ['long many = words.stream().filter(‹w -> w.length() > 4).count();', [['w', 'String'], ['w -> w.length() > 4', 'Predicate<String>'], [filter, 'Stream<String>'], [count, 'long']]],
    ['long many = words.stream().filter(w -> ‹w.length() > 4).count();', [['w', 'String'], ['w.length()', 'int'], ['w.length() > 4', 'boolean'], ['w -> w.length() > 4', 'Predicate<String>'], [filter, 'Stream<String>'], [count, 'long']]],
    ['Object made = words.stream().map(String::‹trim);', [['String::trim', 'Function<String, String>'], ['words.stream().map(String::trim)', 'Stream<String>']]],
    ['int all = words.stream().mapToInt(‹String::length).sum();', [['String', '<unknown>'], ['String::length', 'ToIntFunction<String>'], ['words.stream().mapToInt(String::length)', 'IntStream'], ['words.stream().mapToInt(String::length).sum()', 'int']]],
    ['String made = pack(name, 3, ‹true);', [['true', 'boolean'], ['pack(name, 3, true)', 'String']]],
    ['String made = ‹pack(name, 3, true);', [['pack(name, 3, true)', 'String']]],
    ['‹String made = pack(name, 3, true);', []],
    ['‹System.out.println(name);', [['System', '<unknown>'], ['System.out', 'PrintStream'], ['System.out.println(name)', 'void']]],
    ['System.‹out.println(name);', [['System.out', 'PrintStream'], ['System.out.println(name)', 'void']]],
    ['for (Object thing : ‹things) stop();', [['things', 'List<capture of ?>']]],
    ['for (Object ‹thing : things) stop();', []],
    ['String other = name != ‹null ? name : kind;', [['null', 'null'], ['name != null', 'boolean'], ['name != null ? name : kind', 'String']]],
    ['String other = name != null ‹? name : kind;', [['name != null ? name : kind', 'String']]],
    ['label ‹= "y";', [['label = "y"', 'String']]],
    ['Optional<String> found = words.stream().‹findFirst();', [['words.stream().findFirst()', 'Optional<String>']]],
    ['String made = name ‹+ kind + width;', [['name + kind + width', 'String']]],
    ['String made = name‹ + kind;', [['name', 'String'], ['name + kind', 'String']]],
    ['stop()‹;', [['stop()', 'void']]],
    // What stands inside a class without a name belongs to the call around it as well.
    ['new Box(3) { void stop() { ‹width++; } }.stop();', [['width', 'int'], ['width++', 'int'], ['new Box(3) { void stop() { width++; } }', 'Box'], ['new Box(3) { void stop() { width++; } }.stop()', 'void']]],
    ['int[][] table = ‹new int[2][3];', [['new int[2][3]', 'int[][]']]]
  ];
  for (const [code, expected] of places) assert.deepEqual(await ask(inBox(code)), expected, code);
});

test('Type Info answers in a text that cannot be compiled', withEngine, async t => {
  const ask = asker(t);
  assert.deepEqual(await ask(inBox('int size = ‹name.length()')), [['name', 'String'], ['name.length()', 'int']]);
  assert.deepEqual(await ask(inBox('Object it = ‹nowhere;')), [['nowhere', '<unknown>']]);
  assert.deepEqual(await ask('package ‹shop;\n\nclass Box {}\n'), []);
});
