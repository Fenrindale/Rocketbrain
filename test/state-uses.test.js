'use strict';

// `state` of the database workbench shows the data source in front, so what asks it works for no other one. A part that learns to take the id of
// a data source asks its record instead (src/db/mysql-sources.js), and the number of such places only falls.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');

const FIELDS = 'db|schema|metadata|profile|tableLayoutConnection|label|mysql|epoch|offlineMetadata', MOST = 249;
const text = fs.readFileSync(path.join(__dirname, '../src/database-workbench.js'), 'utf8');

test('the workbench asks for the data source in front at no more places than before', () => {
  const uses = text.match(new RegExp(`\\bstate\\.(?:${FIELDS})\\b`, 'gu')).length;
  assert.ok(uses <= MOST, `There are ${uses} uses of the fields of \`state\`, and there were ${MOST}. Ask \`sources.record(id)\` in a new place.`);
});

test('only the sources change the connection behind `state`', () => {
  const written = [...text.matchAll(new RegExp(`\\bstate\\.(${FIELDS})\\s*(?:=(?![=>])|\\+\\+|--|[-+]=)`, 'gu'))].map(([, field]) => field);
  // A new epoch, at the end, makes everything that was read before outdated.
  assert.deepEqual([...new Set(written)].filter(field => !['schema', 'metadata', 'offlineMetadata', 'epoch'].includes(field)), []);
  assert.equal(written.filter(field => field === 'epoch').length, 1);
});
