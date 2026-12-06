'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerRoutineCalls } = require('../src/db/routine-call-vscode');

function fixture() {
  const registered = new Map(), calls = [], results = new Map(), errors = [];
  let dialogResponse;
  const disposable = { dispose() {} };
  const vscode = {
    workspace: { isTrusted: true, registerTextDocumentContentProvider: () => disposable,
      onDidCloseTextDocument: () => disposable },
    Uri: { parse: value => ({ path: '/' + value.split('/')[1] + '/procedure.sql' }) },
    commands: {
      registerCommand(id, handler) { registered.set(id, handler); return { dispose() { registered.delete(id); } }; },
      async executeCommand(id, request) {
        calls.push(['dialog', id, request]);
        return dialogResponse;
      }
    },
    ProgressLocation: { Notification: 1 },
    window: { async showErrorMessage(message) { errors.push(message); },
      async withProgress(options, callback) {
        calls.push(['progress', options.title]);
        return callback({}, { isCancellationRequested: false,
          onCancellationRequested: () => disposable });
      } }
  };
  const inspected = {
    object: { schema: 'fixture', name: 'increase', kind: 'function' },
    fingerprint: 'abc123', parameters: [{ ordinal: 1, name: 'amount', mode: 'IN', type: 'bigint', kind: 'integer' }],
    returns: { type: 'bigint', kind: 'integer' }, sqlDataAccess: 'NO SQL',
    sql: 'SELECT `fixture`.`increase`(?) AS return_value',
    account: 'fixture@localhost', role: null, dialect: 'mysql'
  };
  const db = {
    async inspectProcedureCall(target) { calls.push(['inspect', target]); return inspected; },
    getSessionState: () => ({ writeProtection: false }),
    async runProcedureCall(review, inputs) {
      calls.push(['run', review, inputs]);
      return { resultSets: [{ columns: ['return_value'], rows: [['42']], rowCount: 1 }],
        outputParameters: [], affectedRows: 0, durationMs: 1, warningCount: 0 };
    }
  };
  let nextResult = 0;
  const database = {
    withDatabaseAdmin: callback => callback({ db, guard: () => true, epoch: 1 }),
    source: () => 'Fixture',
    scriptResultBegin(sql, label) { const id = 'result-' + ++nextResult; calls.push(['result-begin', id, sql, label]); return id; },
    scriptResultFinish(id, summary) { results.set(id, summary); },
    scriptResultRetained: () => true,
    scriptStatementResult: () => undefined,
    async showResults() { calls.push(['show-results']); },
    async activateResult(id) { calls.push(['activate-result', id]); }
  };
  const routine = registerRoutineCalls(vscode, { database });
  return { routine, inspected, calls, results, errors, registered,
    respond(value) { dialogResponse = value; } };
}

test('Execute Routine Explorer path cancels without invoking and opens scalar result after exact review', async () => {
  const f = fixture();
  try {
    f.respond({ action: 'cancel', inputs: [], sql: f.inspected.sql });
    assert.deepEqual(await f.routine.executeRoutine(f.inspected.object), { state: 'cancelled' });
    assert.equal(f.calls.some(call => call[0] === 'run'), false);
    f.calls.length = 0;
    f.respond({ action: 'ok', inputs: [{ kind: 'integer', value: '41' }], sql: f.inspected.sql });
    const completed = await f.routine.executeRoutine(f.inspected.object);
    assert.equal(completed.state, 'completed');
    assert.equal(completed.resultSets, 1);
    assert.deepEqual(f.calls.find(call => call[0] === 'run')[2], [{ kind: 'integer', value: '41' }]);
    assert.ok(f.calls.some(call => call[0] === 'activate-result' && call[1] === completed.resultId));
    assert.deepEqual(f.results.get(completed.resultId).rows, [['42']]);
    f.calls.length = 0;
    f.respond({ action: 'ok', inputs: [{ kind: 'integer', value: '41' }], sql: 'SELECT 1' });
    await assert.rejects(f.routine.executeRoutine(f.inspected.object), /reviewed routine SQL/);
    assert.equal(f.calls.some(call => call[0] === 'run'), false);
  } finally {
    f.routine.dispose();
  }
});
