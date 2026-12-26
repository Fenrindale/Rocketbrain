'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { renameOver, renameOverSync, replaceFile } = require('../src/replace-file');

const busy = (code = 'EPERM') => Object.assign(Error('operation not permitted, rename'), { code });
const folderOf = t => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-replace-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; };

test('a file that another program holds for a moment is replaced a little later', async () => {
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    let left = 3; const asked = [];
    await renameOver('a', 'b', { rename: async (...names) => { asked.push(names); if (left--) throw busy(code); }, before: () => { asked.push('before'); } });
    assert.deepEqual(asked, [['a', 'b'], 'before', ['a', 'b'], 'before', ['a', 'b'], 'before', ['a', 'b']]);
    left = 2; assert.equal(renameOverSync('a', 'b', () => { if (left--) throw busy(code); return 'done'; }), 'done');
  }
});

test('it ends with the reason when the file stays held, and at once with any other fault', async () => {
  let tries = 0; const rename = async () => { tries++; throw busy(); };
  await assert.rejects(renameOver('a', 'b', { rename }), { code: 'EPERM' }); assert.equal(tries, 10);
  tries = 0; assert.throws(() => renameOverSync('a', 'b', () => { tries++; throw busy(); }), { code: 'EPERM' }); assert.equal(tries, 6);
  tries = 0; await assert.rejects(renameOver('a', 'b', { rename: async () => { tries++; throw busy('ENOENT'); } }), { code: 'ENOENT' }); assert.equal(tries, 1);
  tries = 0; await assert.rejects(renameOver('a', 'b', { rename, before: async () => { throw Error('changed meanwhile'); } }), /changed meanwhile/); assert.equal(tries, 1);
});

test('the new text stands under the name, and no part is left behind', async t => {
  const folder = folderOf(t), file = path.join(folder, 'lists.json'); fs.writeFileSync(file, 'old');
  await replaceFile(file, 'new'); assert.equal(fs.readFileSync(file, 'utf8'), 'new'); assert.deepEqual(fs.readdirSync(folder), ['lists.json']);
  await assert.rejects(replaceFile(folder, 'text')); assert.deepEqual(fs.readdirSync(folder), ['lists.json'], 'a folder is not replaced');
  assert.deepEqual(fs.readdirSync(path.dirname(folder)).filter(name => name.startsWith(path.basename(folder) + '.')), []);
});
