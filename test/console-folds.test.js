'use strict';

// The rules of the folded lines of a console (desktop/workbench/rocketbrainConsoleFolds.ts).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const folds = (() => {
  const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainConsoleFolds.ts')], bundle: true, write: false, format: 'cjs', logLevel: 'silent' }).outputFiles[0].text;
  const made = { exports: {} }; new Function('module', 'exports', code)(made, made.exports); return made.exports;
})();
const usual = { fold: folds.consoleUsualFolds, except: folds.consoleUsualExceptions, trace: 8, buffer: folds.consoleBuffer };

// Each fold as `first line-last line: what stands for it`, with `end of <line>` when it stands behind the line before it.
const folded = (lines, rules = usual) => {
  const take = folds.createConsoleFolder(rules), all = new Set();
  lines.forEach((line, index) => { const { internal, frames } = take(index + 1, line); if (frames) all.add(frames); if (internal) all.add(internal); });
  return [...all].filter(fold => !folds.consoleFoldIsWhole(fold)).map(fold => `${fold.lines[0]}-${fold.lines.at(-1)}:${fold.before ? ` end of ${fold.before}` : ''}${folds.consoleFoldText(fold.kind, fold.lines.length).replace('\t', ' tab ')}`);
};
const own = (count, from = 1) => Array.from({ length: count }, (_, index) => `\tat shop.garden.Pump.step${from + index}(Pump.java:${from + index})`);
const isInternal = (line, rules) => folded(['water', line], rules).length === 1;

test('internal lines are folded behind the line before them', () => {
  const invoke = '\tat java.base/java.lang.reflect.Method.invoke(Method.java:580)', run = '\tat org.junit.platform.engine.support.Node.run(Node.java:7)';
  assert.deepEqual(folded(['java.lang.IllegalStateException: no water', ...own(2), invoke, run, ...own(1), run, 'Process finished']), ['4-5: end of 3 <2 internal lines>', '7-7: end of 6 <1 internal line>']);
  // At the start of the text nothing stands before them.
  assert.deepEqual(folded([invoke, run, '']), ['1-2: <2 internal lines>']);
  // An empty line and the name of an exception are lines like any other.
  assert.deepEqual(folded(['', invoke, 'Caused by: java.io.IOException', run]), ['2-2: end of 1 <1 internal line>', '4-4: end of 3 <1 internal line>']);
});

test('the frames above the limit are folded on a line of their own', () => {
  const head = 'java.lang.IllegalStateException: no water';
  assert.deepEqual(folded([head, ...own(8)]), []);
  assert.deepEqual(folded([head, ...own(9)]), ['10-10: tab <1 folded frame>']);
  assert.deepEqual(folded([head, ...own(11), '\t... 4 more', 'done']), ['10-13: tab <4 folded frames>']);
  // Each cause starts anew, and so does the text after any other line.
  assert.deepEqual(folded([head, ...own(8), 'Caused by: java.io.IOException', ...own(9)]), ['19-19: tab <1 folded frame>']);
  assert.deepEqual(folded([...own(8), '', ...own(8)]), []);
  // The frames of a suppressed exception stand further to the right and are not counted; neither is a list with spaces.
  assert.deepEqual(folded([head, ...own(20).map(line => `\t${line}`), ...own(20).map(line => line.replace('\t', '    '))]), []);
  assert.deepEqual(folded([head, ...own(3)], { ...usual, trace: 1 }), ['3-4: tab <2 folded frames>']); assert.deepEqual(folded([head, ...own(20)], { ...usual, trace: undefined }), []);
});

test('internal lines are counted as frames and end where the rest of the trace begins', () => {
  const run = '\tat org.junit.platform.engine.Node.run(Node.java:7)', head = 'java.lang.IllegalStateException: no water';
  assert.deepEqual(folded([head, ...own(6), run, run, run, ...own(1), run, run, 'next']), ['8-9: end of 7 <2 internal lines>', '10-13: tab <4 folded frames>', '10-10: <1 internal line>', '12-13: end of 11 <2 internal lines>']);
  // A rest of nothing but internal lines is one fold.
  assert.deepEqual(folded([head, ...own(8), run, run]), ['10-11: tab <2 folded frames>']);
});

test('the name of a module or a class loader does not hide an internal line', () => {
  const only = text => ({ ...usual, fold: [text], except: [] }), pattern = only('at shop.water.');
  for (const front of ['', 'app//', 'java.base/', 'shop.pumps@1.2/', 'loader/']) assert.equal(isInternal(`\tat ${front}shop.water.Pipe.flow(Pipe.java:3)`, pattern), true, front);
  for (const place of ['Native Method', 'Unknown Source']) assert.equal(isInternal(`\tat app//shop.water.Pipe.flow(${place})`, pattern), true, place);
  for (const other of ['\tat loader/shop.pumps@1/shop.water.Pipe.flow(Pipe.java:3)', '\tat app//shop.water.Pipe.flow(Pipe.java)', '\tat shop.Water.flow(Water.java:3)', 'at SHOP.WATER.x']) assert.equal(isInternal(other, pattern), false, other);
  // A text with the module in it is found where the module stands, and texts are found in every line, also outside of a trace.
  assert.equal(isInternal('\tat java.base/jdk.internal.reflect.Call.invoke(Call.java:3)'), true); assert.equal(isInternal('\tat jdk.internal.reflect.Call.invoke(Call.java:3)'), false);
  assert.equal(isInternal('DEBUG a+b (x) [y] is told', only('a+b (x) [y]')), true); assert.equal(isInternal('DEBUG aab x y', only('a+b (x) [y]')), false);
});

test('a text is found anywhere in a line, and large numbers are written with commas', () => {
  assert.equal(isInternal(`${'q'.repeat(300000)} at org.junit.platform.x`), true);
  assert.deepEqual([1, 999, 1016, 1234567].map(count => folds.consoleFoldText('frames', count)), ['\t<1 folded frame>', '\t<999 folded frames>', '\t<1,016 folded frames>', '\t<1,234,567 folded frames>']); assert.equal(folds.consoleFoldText('internal', 2000), ' <2,000 internal lines>');
});

test('exceptions keep a line, and what the usual lists take', () => {
  const groovy = '\tat org.codehaus.groovy.runtime.DefaultGroovyMethods.each(DefaultGroovyMethods.java:3)';
  assert.equal(isInternal(groovy), false); assert.equal(isInternal(groovy, { ...usual, except: [] }), true);
  for (const name of ['org.junit.jupiter.engine.Run.go', 'org.junit.Assert.assertEquals', 'org.testng.internal.Run.go', 'org.gradle.api.Run.go', 'java.lang.Thread.run', 'java.util.stream.ReferencePipeline$3$1.accept', 'java.awt.EventQueue.dispatchEvent', 'org.apache.catalina.core.Valve.go', 'rocketbrain.testing.Launcher.main'])
    assert.equal(isInternal(`\tat ${name}(X.java:3)`), true, name);
  for (const name of ['shop.garden.Pump.start', 'java.util.ArrayList.forEach', 'java.util.HashMap.get', 'org.springframework.web.Servlet.go', 'org.hamcrest.MatcherAssert.assertThat', 'org.testng.Assert.fail']) assert.equal(isInternal(`\tat ${name}(X.java:3)`), false, name);
  // Of the module of the JDK the frames of reflection and of a thread count in every line, also behind the words of a build or without a number.
  for (const line of ['[ERROR] \tat java.base/java.lang.Thread.run(Thread.java:3)', '10:00 at java.base/java.lang.reflect.Method.invoke(Method.java:3)', '\tat java.base/java.lang.reflect.Constructor.newInstance(Constructor.java)']) assert.equal(isInternal(line), true, line);
  assert.equal(isInternal('org.junit.ComparisonFailure: expected 3'), false);
  assert.equal(new Set(folds.consoleUsualFolds).size, folds.consoleUsualFolds.length);
});

test('the settings of each mode make the rules', () => {
  const { consoleSettings: keys, readConsoleRules: read } = folds, stored = values => key => values[key];
  assert.deepEqual(read('java', stored({})), usual);
  assert.deepEqual(read('database', stored({})), { fold: [], except: [], buffer: 1024 * 1024 });
  assert.deepEqual(read('java', stored({ [keys.fold.java]: ['a', '', 3, ' '], [keys.except.java]: [], [keys.traces]: false, [keys.overrideBuffer]: true, [keys.bufferSize]: 2 })), { fold: ['a'], except: [], buffer: 2048 });
  assert.deepEqual(read('java', stored({ [keys.traceLines]: 3.7, [keys.bufferSize]: 2 })), { ...usual, trace: 3 });
  for (const wrong of [-1, '8', null]) assert.ok(read('java', stored({ [keys.traceLines]: wrong, [keys.overrideBuffer]: true, [keys.bufferSize]: wrong })).buffer >= 1024);
  // The list of one mode says nothing to the other.
  assert.deepEqual(read('database', stored({ [keys.fold.java]: ['a'], [keys.fold.database]: ['b'] })).fold, ['b']);
  assert.equal(new Set(folds.consoleSettingKeys).size, 10);
});

test('a new text is added once', () => {
  assert.deepEqual(folds.withConsoleFold(['a'], 'b'), ['a', 'b']); const list = ['a']; assert.equal(folds.withConsoleFold(list, 'a'), list); assert.equal(folds.withConsoleFold(list, '  '), list);
});

test('the consoles hear of new rules', () => {
  const { consoleFolding } = folds, told = [], open = { refold: () => told.push(consoleFolding.rules().fold.join()) }; consoleFolding.hear(open);
  let list = ['a']; const stop = consoleFolding.connect({ rules: () => ({ fold: list, except: [], buffer: 9 }), ask: text => told.push(`ask ${text}`) });
  list = ['a', 'b']; consoleFolding.changed(); consoleFolding.ask('c'); assert.deepEqual(told, ['a', 'a,b', 'ask c']);
  stop(); assert.equal(consoleFolding.rules(), folds.consoleNoFolds); assert.equal(consoleFolding.ask, undefined);
});
