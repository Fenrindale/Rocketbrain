'use strict';

// The check for usages that the engine's index has forgotten (src/java/forgotten-usages.js), and what the extension does about them.

const assert = require('node:assert/strict');
const test = require('node:test');
const { innerUsages, isForgotten, isInner, readAgain } = require('../src/java/forgotten-usages');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const id = 'file:///shop/Crate.java';
const text = 'class Crate {\n    int add(int one) { return one; }\n    int add(String other) { return 0; }\n    int twice() { return add(2); } // add\n    String add = "add";\n}\n';
const at = word => pointAt(text, text.indexOf(word));
const place = (word, uri = id) => ({ uri, range: { start: at(word), end: at(word) } });

/** The declaration each place leads to: the call leads to the first method, the other names to themselves. */
function engine(asked = []) {
  return async point => {
    const offset = offsetAt(text, point); asked.push(offset);
    return [offset === text.indexOf('add(2)') ? place('add(int') : { uri: id, range: { start: point, end: point } }];
  };
}

test('a call in the file itself that no answer names', async () => {
  const asked = [];
  assert.equal(await isForgotten({ id, text, point: at('add(int'), found: [], define: engine(asked) }), true);
  // The second method is asked first, the comment and the text never.
  assert.deepEqual(asked, [text.indexOf('add(String'), text.indexOf('add(2)')]);
  assert.equal(await isForgotten({ id, text, point: at('add(int'), found: [place('add', 'file:///shop/Other.java')], define: engine() }), true);
});

test('an answer that names a place in the file is believed', async () => {
  const asked = []; assert.equal(await isForgotten({ id, text, point: at('add(int'), found: [place('add(2)')], define: engine(asked) }), false); assert.deepEqual(asked, []);
  assert.equal(await isForgotten({ id, text, point: at('add(int'), found: [place('add(2)', 'FILE:///shop/Crate.java')], define: engine(asked), idOf: value => value.toLowerCase().replace('crate', 'Crate') }), false);
});

test('names that are something else are no usages', async () => {
  assert.equal(await isForgotten({ id, text, point: at('add(String'), found: [], define: engine() }), false);
  assert.equal(await isForgotten({ id, text, point: at('twice'), found: [], define: engine() }), false);
  assert.equal(await isForgotten({ id, text, point: at('{'), found: [], define: engine() }), false);
  assert.equal(await isForgotten({ id, text, point: at('add(int'), found: undefined, define: engine() }), false);
  assert.equal(await isForgotten({ id, text, point: at('add(int'), found: [], define: async () => undefined }), false);
});

test('only a few places are asked about', async () => {
  const many = `class Many {\n  int x;\n${'  void a() { int x = 0; }\n'.repeat(40)}}\n`, asked = [];
  assert.equal(await isForgotten({ id, text: many, point: pointAt(many, many.indexOf('x;')), found: [], define: async point => { asked.push(point); return []; } }), false);
  assert.equal(asked.length, 8);
});

test('a file is read again with a new date and keeps its own', async t => {
  const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-forgotten-')), file = path.join(folder, 'Crate.java'), old = new Date('2024-02-03T04:05:06Z');
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const prepare = async () => { await fs.writeFile(file, text); await fs.utimes(file, old, old); }, date = async () => (await fs.stat(file)).mtimeMs, pauses = [1, 1, 1];
  // The engine answers the second time it is asked, and is told about both dates.
  await prepare(); const told = []; let asked = 0;
  const found = await readAgain({ file, pauses, tell: async () => { told.push(await date()); }, ask: async () => ++asked < 2 ? [] : ['place'], isFound: answer => answer.length > 0 });
  assert.deepEqual(found, ['place']); assert.equal(told.length, 2); assert.ok(told[0] > Date.now() - 60000); assert.equal(told[1], old.getTime()); assert.equal(await date(), old.getTime());
  // Nothing after the last pause, and a failing engine: the date is the old one all the same.
  assert.equal(await readAgain({ file, pauses, tell: async () => {}, ask: async () => [], isFound: answer => answer.length > 0 }), undefined); assert.equal(await date(), old.getTime());
  await assert.rejects(readAgain({ file, pauses, tell: async () => {}, ask: async () => { throw Error('gone'); }, isFound: () => true }), /gone/u); assert.equal(await date(), old.getTime());
  // Saved by someone while the engine was reading.
  const saved = new Date('2025-05-06T07:08:09Z'); await readAgain({ file, pauses, tell: async () => {}, ask: async () => { await fs.utimes(file, saved, saved); return []; }, isFound: () => false }); assert.equal(await date(), saved.getTime());
  // Stopped before it began: nothing is touched.
  await prepare(); await readAgain({ file, pauses, isStopped: () => true, tell: async () => assert.fail('told'), ask: async () => [], isFound: () => true }); assert.equal(await date(), old.getTime());
});

const inner = `package shop;

class Ref {
    int total;
    String run(String given) {
        String kept = given;
        Object one = new Object() {
            private String mine = kept + given;
            { mine = kept; }
            public String toString() { return mine; }
        };
        class Local { String own = kept; }
        return kept;
    }
    Runnable field = new Runnable() { int count; public void run() { count++; } };
    enum Kind { A { int weight; }; int size; }
    java.util.function.Function<String, String> map = word -> word.trim();
}
`;

test('names that only the code around them can use', () => {
  const isInnerAt = (words, from = 0) => isInner(inner, inner.indexOf(words) + from);
  for (const [words, from] of [['kept = given', 0], ['given) {', 0], ['mine = kept + given', 0], ['Local {', 0], ['own = kept', 0], ['count;', 0], ['weight;', 0], ['word ->', 0], ['run() { count', 0]]) assert.equal(isInnerAt(words, from), true, words);
  for (const words of ['Ref {', 'total;', 'run(String', 'field =', 'Kind {', 'A {', 'size;', 'map =']) assert.equal(isInnerAt(words), false, words);
});

test('the places of such a name are those that the engine marks', async () => {
  const id = 'file:///shop/Ref.java', point = offset => pointAt(inner, offset), all = word => [...inner.matchAll(new RegExp(`\\b${word}\\b`, 'gu'))].map(item => ({ range: { start: point(item.index), end: point(item.index + word.length) } })), asked = [];
  const ask = (word, target, marks = all(word)) => innerUsages({ id, text: inner, point: point(inner.lastIndexOf(word)), define: async at => { asked.push(at); return target && [{ uri: target.uri ?? id, range: { start: point(target.offset), end: point(target.offset) } }]; }, mark: async () => marks });
  const kept = await ask('kept', { offset: inner.indexOf('kept =') }); assert.equal(kept.name, 'kept'); assert.equal(kept.offset, inner.indexOf('kept =')); assert.equal(kept.ranges.length, 5);
  // Marks of other words (the places where a method ends, say) are left out, and an answer without the declaration isn't believed.
  assert.equal((await ask('mine', { offset: inner.indexOf('mine =') }, [...all('mine'), ...all('given')])).ranges.length, 3);
  assert.equal(await ask('mine', { offset: inner.indexOf('mine =') }, all('given')), undefined); assert.equal(await ask('mine', { offset: inner.indexOf('mine =') }, null), undefined);
  // A member of a class has the search, a name of another file too.
  assert.equal(await ask('total', { offset: inner.indexOf('total;') }), undefined); assert.equal(await ask('kept', { offset: 3, uri: 'file:///shop/Other.java' }), undefined); assert.equal(await ask('kept', undefined), undefined);
});
