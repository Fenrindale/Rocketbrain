'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { followDisk } = require('../src/follow-disk');

const uri = file => ({ scheme: 'file', fsPath: path.resolve(file) });
function rig(options) {
  const heard = {}; let watched, refreshed = 0, closed = false;
  const vscode = { workspace: { createFileSystemWatcher: (...args) => { watched = args; return { onDidCreate: listener => { heard.create = listener; }, onDidDelete: listener => { heard.remove = listener; }, dispose() { closed = true; } }; } } };
  const disk = followDisk(vscode, () => { refreshed++; }, options);
  return { disk, heard, watched, count: () => refreshed, closed: () => closed, quiet: ms => new Promise(resolve => setTimeout(resolve, ms)) };
}

test('a file that comes or goes in a listed folder refreshes the tree once it is quiet', async () => {
  const { disk, heard, watched, count, quiet } = rig({ quiet: 30, longest: 500 });
  assert.deepEqual(watched, ['**/*', false, true, false], 'a changed content is no business of the tree');
  heard.create(uri('shop/a.txt')); await quiet(80); assert.equal(count(), 0, 'nothing was read yet');
  disk.add(uri('shop')); heard.create(uri('shop/target/x.class')); await quiet(80); assert.equal(count(), 0, 'a folder that is not open does not matter');
  heard.create(uri('shop/a.txt')); heard.create(uri('shop/b.txt')); heard.remove(uri('shop/a.txt')); await quiet(100); assert.equal(count(), 1);
  heard.remove(uri('shop/b.txt')); await quiet(80); assert.equal(count(), 1, 'the rows have to be read again first');
  disk.add(uri('shop')); heard.remove(uri('shop/b.txt')); await quiet(80); assert.equal(count(), 2);
});

test('a build that goes on writing does not hold the refresh back for ever', async () => {
  const { disk, heard, count, quiet, closed } = rig({ quiet: 60, longest: 150 });
  disk.add(uri('shop'));
  const until = Date.now() + 330; while (Date.now() < until && !count()) { heard.create(uri(`shop/${Date.now()}.txt`)); await quiet(10); }
  assert.equal(count(), 1); disk.add(uri('shop')); heard.create(uri('shop/z.txt')); disk.dispose(); await quiet(100); assert.equal(count(), 1); assert.equal(closed(), true);
});
