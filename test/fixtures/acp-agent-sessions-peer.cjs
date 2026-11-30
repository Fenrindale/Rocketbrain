'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { randomUUID } = require('node:crypto');

const journal = '.rb-agent-sessions-fixture.jsonl';
const owner = '.rb-agent-sessions-owner';
assert.equal(fs.readFileSync(owner, 'utf8'), 'Rocketbrain local ACP fixture');
const supportsLoad = process.argv[2] !== 'new-only';
const sessionPattern = /^fixture-[a-f0-9-]{36}$/;
let session;

function write(value) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n');
}

function record(method, sessionId, text) {
  fs.appendFileSync(journal, JSON.stringify({ method, sessionId, text }) + '\n');
}

function update(role, text) {
  write({ method: 'session/update', params: { sessionId: session,
    update: { sessionUpdate: role + '_message_chunk', content: { type: 'text', text } } } });
}

function expectScope(params) {
  const normalized = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  assert.equal(normalized(params.cwd), normalized(process.cwd()));
  assert.deepEqual(params.mcpServers, []);
}

createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params, result } = JSON.parse(line);
  if (id === 'fixture-permission') {
    assert.equal(result.outcome.outcome, 'cancelled');
    record('permission-denied', session);
    return;
  }
  if (method === 'initialize') {
    assert.deepEqual(params.clientCapabilities, { fs: { readTextFile: false, writeTextFile: false }, terminal: false });
    write({ id, result: { protocolVersion: 1, agentCapabilities: { loadSession: supportsLoad } } });
    return;
  }
  if (method === 'session/new') {
    expectScope(params);
    session = 'fixture-' + randomUUID();
    record(method, session);
    write({ id, result: { sessionId: session } });
    return;
  }
  if (method === 'session/load') {
    expectScope(params);
    const stored = fs.readFileSync(journal, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.ok(supportsLoad && sessionPattern.test(params.sessionId) &&
      stored.some(event => event.method === 'session/new' && event.sessionId === params.sessionId));
    session = params.sessionId;
    record(method, session);
    update('agent', 'Fixture replay marker');
    write({ id, result: {} });
    return;
  }
  assert.equal(params?.sessionId, session);
  if (method === 'session/cancel') {
    record(method, session);
    return;
  }
  assert.equal(method, 'session/prompt');
  const text = params.prompt[0].text;
  assert.equal(params.prompt[0].type, 'text');
  record(method, session, text);
  if (text === 'Hold the fixture prompt') return;
  update('agent', 'Owned fixture answer: ' + text);
  write({ method: 'session/request_permission', id: 'fixture-permission',
    params: { sessionId: session, toolCall: { toolCallId: 'fixture', title: 'Fixture only' }, options: [] } });
  write({ id, result: { stopReason: 'end_turn' } });
});
