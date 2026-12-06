'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { compareDirectories, textPreview, alignTextLines } = require('../src/project-compare');
const { directoryCompareHtml } = require('../src/project-compare-vscode');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-compare-'));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  const left = path.join(root, 'left'), right = path.join(root, 'right');
  await Promise.all([fs.mkdir(left), fs.mkdir(right)]);
  return { root, left, right };
}

test('directory comparison produces navigable statuses and paired text previews', async t => {
  const { left, right } = await fixture(t);
  await Promise.all([
    fs.writeFile(path.join(left, 'same.txt'), 'same'), fs.writeFile(path.join(right, 'same.txt'), 'same'),
    fs.writeFile(path.join(left, 'edit.txt'), 'old'), fs.writeFile(path.join(right, 'edit.txt'), 'new'),
    fs.writeFile(path.join(left, 'left.txt'), 'only left'), fs.writeFile(path.join(right, 'right.txt'), 'only right')
  ]);
  const pair = await compareDirectories(left, right);
  assert.deepEqual(pair.rows.map(row => [row.path, row.status]), [
    ['edit.txt', 'different'], ['left.txt', 'left-only'], ['right.txt', 'right-only'], ['same.txt', 'identical']
  ]);
  const edit = pair.rows[0];
  assert.deepEqual(await Promise.all([textPreview(edit.left), textPreview(edit.right)]),
    [{ kind: 'text', text: 'old' }, { kind: 'text', text: 'new' }]);
  assert.deepEqual(await textPreview(pair.rows[1].right), { kind: 'missing', text: '' });
  await fs.writeFile(edit.left.path, 'changed after comparison');
  assert.equal((await textPreview(edit.left)).kind, 'changed');
});

test('compare-by changes results and unsupported entries remain explicitly unreviewed', async t => {
  const { left, right } = await fixture(t);
  await Promise.all([fs.writeFile(path.join(left, 'equal-size.txt'), 'abc'),
    fs.writeFile(path.join(right, 'equal-size.txt'), 'xyz')]);
  assert.equal((await compareDirectories(left, right)).rows[0].status, 'different');
  assert.equal((await compareDirectories(left, right, { compareBy: 'size' })).rows[0].status, 'identical');
  assert.equal((await compareDirectories(left, right, { compareBy: 'timestamp' })).compareBy, 'timestamp');
  await assert.rejects(compareDirectories(left, right, { compareBy: 'unknown' }), /content, size or timestamp/);
  await assert.rejects(compareDirectories(left, left), /different directories/);
  const tooLarge = path.join(left, 'large.bin');
  const largeRight = path.join(right, 'large.bin');
  await Promise.all([fs.writeFile(tooLarge, Buffer.alloc(32 * 1024 * 1024 + 1)),
    fs.writeFile(largeRight, Buffer.alloc(32 * 1024 * 1024 + 1))]);
  const pair = await compareDirectories(left, right);
  assert.equal(pair.rows.find(row => row.path === 'large.bin').status, 'unreviewed');
});

test('folder viewer has top list, lower paired result, filters, and parseable client script', () => {
  const html = directoryCompareHtml('vscode-webview:', 'nonce');
  assert.match(html, /id="file-list"/);
  assert.match(html, /id="detail"/);
  assert.match(html, /id="compare-by"/);
  assert.match(html, /data-status="different"/);
  assert.match(html, /id="open-diff"/);
  assert.match(html, /message\.alignment\.changedLines/);
  assert.match(html, /className = value === null/);
  assert.doesNotMatch(html, /innerHTML/);
  const source = html.match(/<script nonce="nonce">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(source);
  assert.doesNotThrow(() => new vm.Script(source));
});

test('lower folder comparison aligns inserted and changed lines without shifting later matches', () => {
  assert.deepEqual(alignTextLines('one\nold\ntail', 'one\nnew\nextra\ntail'), {
    rows: [
      { left: 'one', right: 'one', changed: false },
      { left: 'old', right: 'new', changed: true },
      { left: null, right: 'extra', changed: true },
      { left: 'tail', right: 'tail', changed: false }
    ], changedLines: 2
  });
  assert.equal(alignTextLines('x\n'.repeat(401), 'x'), null);
});
