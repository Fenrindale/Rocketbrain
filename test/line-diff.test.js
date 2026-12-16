'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { lineChanges, linesBefore, unifiedPatch } = require('../src/line-diff');

const apply = (before, after, blocks) => { const out = []; let at = 0; for (const { from, to, left, right } of blocks) { out.push(...before.slice(at, from), ...after.slice(left, right)); at = to; } return [...out, ...before.slice(at)]; };

test('the changed blocks turn one text into the other with few changes', () => {
  assert.deepEqual(lineChanges(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'd', 'e']), [{ from: 1, to: 2, left: 1, right: 2 }, { from: 4, to: 4, left: 4, right: 5 }]);
  assert.deepEqual(lineChanges(['a'], ['a']), []); assert.deepEqual(lineChanges([], ['a', 'b']), [{ from: 0, to: 0, left: 0, right: 2 }]);
  let seed = 7; const random = most => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % most;
  for (let round = 0; round < 400; round++) {
    const before = Array.from({ length: random(30) }, () => 'abcd'[random(4)]), after = before.flatMap(line => [[line], [], [line, 'e'], ['f']][Math.min(3, random(8) > 4 ? random(4) : 0)]);
    assert.deepEqual(apply(before, after, lineChanges(before, after)), after);
  }
  const long = Array.from({ length: 30_000 }, (_, at) => `line ${at}`), other = long.map((line, at) => at % 5000 === 7 ? 'changed' : line);
  assert.equal(lineChanges(long, other).length, 6);
  assert.deepEqual(lineChanges(long, long.map(line => `${line}!`)), [{ from: 0, to: 30_000, left: 0, right: 30_000 }], 'nothing in common');
});

test('chosen lines are found again in an older text', () => {
  const old = 'head\none\ntwo\nthree\ntail\n';
  assert.deepEqual(linesBefore(old, old, 1, 4), [1, 4]);
  assert.deepEqual(linesBefore(old, 'new\nhead\none\ntwo\nthree\ntail\n', 2, 5), [1, 4], 'a line above was added');
  assert.deepEqual(linesBefore(old, 'head\none\nTWO\nand more\nthree\ntail\n', 1, 5), [1, 4], 'the inside changed');
  assert.deepEqual(linesBefore(old, 'head\none\nTWO\nand more\nthree\ntail\n', 3, 4), [2, 3], 'a part of a changed block is the whole block');
  assert.deepEqual(linesBefore('head\ntail\n', 'head\none\ntwo\ntail\n', 1, 3), [1, 1], 'the lines were not there yet');
  assert.deepEqual(linesBefore(old, 'one\ntwo\nthree\n', 0, 3), [1, 4]);
});

test('git applies the patches', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-patch-')), git = (...args) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' });
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  git('init', '-q'); git('config', 'core.autocrlf', 'false');
  const numbers = Array.from({ length: 40 }, (_, at) => `${at + 1}`), old = `${numbers.join('\n')}\n`, next = numbers.map(line => line === '3' ? 'three' : line === '30' ? 'thirty\nmore' : line).join('\n');
  const read = name => fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), 'utf8') : undefined;
  for (const [was, file, before, after] of [['a.txt', 'a.txt', old, next], ['a.txt', 'a.txt', next, old], ['new file.txt', 'new file.txt', undefined, 'x\ny\n'], ['gone.txt', 'gone.txt', 'z\n', undefined], ['from.txt', 'to.txt', old, old.replace('7', 'seven')], ['same.txt', 'moved.txt', 'q\n', 'q\n'], ['one.txt', 'one.txt', 'a', 'b\n']]) {
    if (before !== undefined) fs.writeFileSync(path.join(folder, was), before);
    fs.writeFileSync(path.join(folder, 'p.patch'), unifiedPatch({ file, was, before, after }));
    git('apply', '--whitespace=nowarn', 'p.patch');
    assert.equal(read(file), after, file); if (was !== file) assert.equal(read(was), undefined);
  }
  assert.match(unifiedPatch({ file: 'a.txt', before: old, after: next }), /^diff --git a\/a\.txt b\/a\.txt\n--- a\/a\.txt\n\+\+\+ b\/a\.txt\n@@ -1,6 \+1,6 @@\n 1\n 2\n-3\n\+three\n/u);
});
