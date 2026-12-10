'use strict';

// A data tab that closes while editing is enabled may still have a draft message in flight, so the close
// handler marks the record as holding a draft. If no draft arrives within the grace period, that mark was
// only a precaution: clear it so the table can be edited again, and release the closed tab's session when
// nothing else holds it.
const TABLE_CLOSE_SETTLE_MS = 2000;

function markClosedTableDraft(record) {
  record.closeMarkedDraft = { revision: record.draftRevision || 0 };
  record.draftRecoveryPending = true;
  record.hasDraft = true;
}

function settleClosedTableDraft(record, { results, sessionState, release }) {
  const mark = record.closeMarkedDraft;
  if (!mark) return 'no-mark';
  record.closeMarkedDraft = undefined;
  if (results.tableRecord(record.tableKey) !== record) return 'dropped';
  if ((record.draftRevision || 0) !== mark.revision || record.localDraft || record.localDraftUnavailable ||
      record.review || record.bulkDraft || record.editBusy || record.state === 'running') return 'draft-arrived';
  results.editState(record.id, { hasDraft: false, draftCount: 0, draftRecoveryPending: undefined });
  if (results.hasTablePanel(record.id)) return 'cleared';
  let session;
  try { session = sessionState(); } catch { /* The connection already closed. */ }
  if (session?.inTransaction || session?.outcomeUnknown) return 'cleared';
  release();
  return 'released';
}

function scheduleClosedTableSettle(record, options, delay = TABLE_CLOSE_SETTLE_MS) {
  const timer = setTimeout(() => {
    Promise.resolve(settleClosedTableDraft(record, options)).catch(error => options.onError?.(error));
  }, delay);
  timer.unref?.();
  return timer;
}

module.exports = { TABLE_CLOSE_SETTLE_MS, markClosedTableDraft, settleClosedTableDraft, scheduleClosedTableSettle };
