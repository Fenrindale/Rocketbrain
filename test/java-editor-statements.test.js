'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const { analyzeJavaSources } = require('../src/java/signature-compiler');
const { safePatch } = require('../src/java/editor-statements-vscode');

const config = process.env.ROCKETBRAIN_JAVA_TEST_CONFIG;
const options = { skip: !config, timeout: 100000 };

function analyze(text, action, marker, length = 0) {
  const { javaHome } = JSON.parse(fs.readFileSync(config, 'utf8'));
  const uri = pathToFileURL(path.join(__dirname, 'StatementShortcutFixture.java')).href;
  const active = text.indexOf(marker);
  assert.ok(active >= 0, marker);
  return analyzeJavaSources({ javaHome, sources: [{ uri, text }],
    inspection: { kind: 'editorStatements', uri, action, anchor: active + length, active, indent: '    ' }
  }).then(result => {
    assert.deepEqual(result.errors, []);
    return safePatch(text, result.editorStatement);
  });
}

test('an editor statement edit must contain exact source ranges and valid result caret positions', () => {
  assert.equal(safePatch('call()', {}), undefined);
  assert.throws(() => safePatch('call()', { start: 0, end: 20, text: ';', anchor: 1, active: 1 }), /invalid statement edit/);
  assert.throws(() => safePatch('call()', { start: 6, end: 6, text: ';', anchor: 1, active: 20 }), /invalid statement or caret/);
});

test('Javac moves multiline block siblings with their comments and keeps a reversed selection', options, async () => {
  const text = [
    'class StatementShortcutFixture {',
    '    void run() {',
    '        first(); // trailing stays with first',
    '',
    '        // description of second',
    '        /* multiline',
    '         * comment */',
    '        second(',
    '            12);',
    '    }',
    '}'
  ].join('\r\n');
  const changed = await analyze(text, 'up', 'second(', 'second'.length);
  assert.ok(changed);
  assert.match(changed.next, /description of second\r\n[\s\S]*second\(\r\n {12}12\);\r\n\r\n {8}first\(\); \/\/ trailing/u);
  assert.equal(changed.next.slice(changed.active, changed.anchor), 'second');
  const restored = await analyze(changed.next, 'down', 'second(');
  assert.equal(restored?.next, text);

  const dependency = 'class Demo {\n    void run() {\n        int needed = 1;\n        print(needed);\n    }\n}';
  const boundary = 'class Demo {\n    void run() {\n        begin();\n        if (good) {\n            innerOnly();\n        }\n    }\n}';
  const ignored = await Promise.all([
    analyze(dependency, 'up', 'print('),
    analyze(boundary, 'up', 'innerOnly(')
  ]);
  assert.deepEqual(ignored, [undefined, undefined]);
});

test('Javac completes a pending Java statement and opens an indented body where the grammar permits it', options, async () => {
  const semicolon = 'class Demo {\n    void run() {\n        first() // keep this comment\n    }\n}';
  const method = 'class Demo {\r\n    void run()\r\n}';
  const block = 'class Demo {\n    void run() {\n        if (permit)\n    }\n}';
  const bad = 'class Demo {\n    void run() {\n        int value =\n    }\n}';
  const [completed, body, condition, declined] = await Promise.all([
    analyze(semicolon, 'complete', 'first('),
    analyze(method, 'complete', 'run('),
    analyze(block, 'complete', 'permit'),
    analyze(bad, 'complete', 'value')
  ]);
  assert.match(completed?.next || '', /first\(\); \/\/ keep this comment\n {8}\n/u);
  assert.equal(completed.next.slice(completed.active - 9, completed.active + 1), '\n        \n');
  assert.equal(body?.next, 'class Demo {\r\n    void run() {\r\n        \r\n    }\r\n}');
  assert.match(condition?.next || '', /if \(permit\) \{\n {12}\n {8}\}/u);
  assert.equal(declined, undefined);
});

test('Javac moves adjacent argument, declaration parameter, enum and array elements without rewriting separators', options, async () => {
  const source = [
    'enum Demo { FIRST(1), SECOND(2);',
    '    Demo(int number) {}',
    '    void sample(int lower, int upper) {',
    '        test(first(), second());',
    '        var data = new int[]{ top, bottom };',
    '    }',
    '}'
  ].join('\n');
  const [argument, parameter, constant, value, comment] = await Promise.all([
    analyze(source, 'right', 'first()'),
    analyze(source, 'left', 'upper'),
    analyze(source, 'left', 'SECOND'),
    analyze(source, 'right', 'top'),
    analyze(source.replace('first(), ', 'first(), /* owned by second */ '), 'left', 'second()')
  ]);
  assert.match(argument?.next || '', /test\(second\(\), first\(\)\);/u);
  assert.equal(argument.next.slice(argument.active, argument.active + 5), 'first');
  assert.match(parameter?.next || '', /void sample\(int upper, int lower\)/u);
  assert.match(constant?.next || '', /enum Demo \{ SECOND\(2\), FIRST\(1\);/u);
  assert.match(value?.next || '', /new int\[\]\{ bottom, top \}/u);
  assert.equal(comment, undefined);
});
