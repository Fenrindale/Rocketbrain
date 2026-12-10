'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { markClosedTableDraft, settleClosedTableDraft } = require('../src/db/table-close-settle');

function fixture({ panelOpen = false, session = { inTransaction: false } } = {}) {
  const record = { id: 7, tableKey: 'catalog:people', readOnly: false, draftRevision: 3 };
  const calls = [];
  const results = {
    tableRecord: key => key === record.tableKey && !record.dropped ? record : undefined,
    hasTablePanel: () => panelOpen,
    editState: (id, patch) => { calls.push(['editState', id, patch]); Object.assign(record, patch); }
  };
  const options = { results, sessionState: () => session, release: () => { calls.push(['release']); record.dropped = true; } };
  return { record, calls, options };
}

test('a closed data tab with no draft becomes editable again and releases its session', () => {
  const { record, calls, options } = fixture();
  markClosedTableDraft(record);
  assert.equal(record.hasDraft, true);
  assert.equal(record.draftRecoveryPending, true);
  assert.equal(settleClosedTableDraft(record, options), 'released');
  assert.equal(record.hasDraft, false);
  assert.equal(record.draftRecoveryPending, undefined);
  assert.deepEqual(calls.map(call => call[0]), ['editState', 'release']);
});

test('a draft that arrives after the tab closed keeps the recovery state', () => {
  const { record, calls, options } = fixture();
  markClosedTableDraft(record);
  record.draftRevision = 4;
  record.localDraft = { modelId: 'model-1', updates: [['row-1', {}]], deletes: [], inserts: [], revision: 4 };
  assert.equal(settleClosedTableDraft(record, options), 'draft-arrived');
  assert.equal(record.draftRecoveryPending, true);
  assert.equal(record.hasDraft, true);
  assert.deepEqual(calls, []);
});

test('a reopened tab is cleared without closing its session', () => {
  const { record, calls, options } = fixture({ panelOpen: true });
  markClosedTableDraft(record);
  assert.equal(settleClosedTableDraft(record, options), 'cleared');
  assert.equal(record.draftRecoveryPending, undefined);
  assert.deepEqual(calls.map(call => call[0]), ['editState']);
});

test('a live transaction keeps the session after the precaution clears', () => {
  const { record, calls, options } = fixture({ session: { inTransaction: true } });
  markClosedTableDraft(record);
  assert.equal(settleClosedTableDraft(record, options), 'cleared');
  assert.deepEqual(calls.map(call => call[0]), ['editState']);
});

test('a dropped record and a second settle do nothing', () => {
  const { record, calls, options } = fixture();
  markClosedTableDraft(record);
  record.dropped = true;
  assert.equal(settleClosedTableDraft(record, options), 'dropped');
  assert.equal(settleClosedTableDraft(record, options), 'no-mark');
  assert.deepEqual(calls, []);
});
