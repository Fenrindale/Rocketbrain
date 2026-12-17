'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const { inCommandLines, offlineFiles } = require('../scripts/test-offline.js');

test('the offline tests run in parts that fit into a Windows command line, and none is left out', () => {
  const files = offlineFiles(), lines = inCommandLines(files);
  assert.deepEqual(lines.flat(), files);
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(line.map(file => `"${file}"`).join(' ').length < 30_000);
  assert.deepEqual(inCommandLines(['a', 'b'], 1), [['a'], ['b']], 'a name longer than the room still runs');
  assert.ok(files.includes('test/verify-source-contributions.test.cjs')); assert.ok(!files.some(file => file.endsWith('.integration.test.js')));
});
