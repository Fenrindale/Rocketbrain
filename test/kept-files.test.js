'use strict';

// What is kept of the files a check has read (src/java/kept-files.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { createKeptFiles } = require('../src/java/kept-files');

const folder = t => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-kept-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; };
const look = (kept, file) => { const asked = Date.now(); return kept.at(file, fs.lstatSync(file, { throwIfNoEntry: false }), asked); };

test('a value counts until its file is written, put in place of another or gone', async t => {
  const root = folder(t), file = path.join(root, 'a.txt'), other = path.join(root, 'b.txt'), kept = createKeptFiles();
  fs.writeFileSync(file, 'one'); fs.writeFileSync(other, 'two'); await delay(60);
  assert.equal(look(kept, file).value, undefined); assert.equal(look(kept, file).keep('ONE'), 'ONE'); assert.equal(look(kept, file).value, 'ONE');
  fs.writeFileSync(file, 'six'); await delay(60); assert.equal(look(kept, file).value, undefined, 'the same length'); look(kept, file).keep('SIX');
  const { atime, mtime } = fs.lstatSync(file); fs.renameSync(other, file); fs.utimesSync(file, atime, mtime); assert.equal(look(kept, file).value, undefined, 'the same time and length'); await delay(60); look(kept, file).keep('TWO'); assert.equal(look(kept, file).value, 'TWO');
  fs.rmSync(file); assert.equal(look(kept, file).value, undefined);
});

test('a file that was written just now is read once more, one of a clock that is wrong is kept', t => {
  const file = path.join(folder(t), 'a.txt'), kept = createKeptFiles(), asked = Date.now(), stat = time => ({ dev: 1, ino: 2, size: 3, mtimeMs: time, ctimeMs: time });
  for (const age of [0, 5, -5]) { kept.at(file, stat(asked - age), asked).keep('new'); assert.equal(kept.at(file, stat(asked - age), asked + 1000).value, undefined, `${age} ms`); }
  for (const age of [20, 3600000, -3600000]) { kept.at(file, stat(asked - age), asked).keep('old'); assert.equal(kept.at(file, stat(asked - age), asked).value, 'old', `${age} ms`); }
});

test('a value of several files counts as long as all of them stay, and those that are missing do', async t => {
  const root = folder(t), files = ['a', 'b', 'c'].map(name => path.join(root, name)), kept = createKeptFiles(); fs.writeFileSync(files[0], 'a'); fs.writeFileSync(files[1], 'b'); await delay(60);
  const all = () => { const asked = Date.now(); return kept.at(root, files.map(file => fs.lstatSync(file, { throwIfNoEntry: false })), asked); }; all().keep('all'); assert.equal(all().value, 'all');
  fs.writeFileSync(files[2], 'c'); assert.equal(all().value, undefined); fs.rmSync(files[2]); assert.equal(all().value, 'all'); fs.rmSync(files[1]); assert.equal(all().value, undefined);
});
