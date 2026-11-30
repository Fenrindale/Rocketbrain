'use strict';

const { createInterface } = require('node:readline');
const { strict: assert } = require('node:assert');

const protocol = 'RBPROBE1';
const behavior = process.argv[2];
const decode = value => value === '-' ? null : Buffer.from(value, 'base64').toString('utf8');
const encode = value => value === null ? '-' : Buffer.from(String(value), 'utf8').toString('base64');
const reply = (id, values = [], status = 'ok') => process.stdout.write([protocol, id, status, ...values.map(encode)].join('\t') + '\n');
let role, invocation, released;
const reader = createInterface({ input: process.stdin });

function result(value, status = 'ok') {
  if (!invocation) { released = { value, status }; return; }
  reply(invocation, value, status);
  invocation = undefined;
}

reader.on('line', line => {
  const [name, id, operation, deadline, ...encoded] = line.split('\t');
  assert.equal(name, protocol);
  assert.ok(Number(deadline) > 0);
  const args = encoded.map(decode);
  process.send?.({ operation, role, ...(operation !== 'open' && { args }) });
  const event = (reason, stage = [null, null, null, null, null, null, null]) => ['success', reason, ...stage];
  switch (operation) {
    case 'open': {
      const [kind, port, service, container, database, user, password] = args;
      assert.ok(['target', 'controller'].includes(kind));
      assert.ok(Number(port) > 0);
      assert.equal(password, 'fixture-암호');
      role = kind;
      if (behavior === 'malformed') return process.stdout.write('NOT-PROBE\t1\tok\n');
      return reply(id, [service, behavior === 'wrong-pdb' ? 'CDB$ROOT' : container, database, '1', user, role === 'target' ? '121' : '122']);
    }
    case 'inspect': return reply(id, ['a'.repeat(64), true]);
    case 'prepare':
      if (behavior === 'stale-routine') return reply(id, ['stale-source'], 'error');
      assert.ok(args[0] === 'APP' && args[2] === 'FUNCTION' && /^[a-f0-9]{64}$/.test(args[3]));
      return reply(id);
    case 'initialize': return reply(id, ['mock-secret-target-pair']);
    case 'timeout':
    case 'attach':
    case 'arm':
    case 'detach':
    case 'rollback':
    case 'abort':
    case 'close': return reply(id);
    case 'invoke':
      invocation = id;
      if (released) { result(released.value, released.status); released = undefined; }
      return;
    case 'synchronize': return reply(id, event('reason_interpreter_starting', ['0', null, null, null, null, null, null, null]));
    case 'advance':
      if (['none', 'abort_execution'].includes(args[0])) return reply(id, event('reason_knl_exit', ['1', null, null, null, null, null, null, null]));
      return reply(id, event('reason_breakpoint', ['0', 8, 2, 1, 'APP', 'CALCULATE', 'FUNCTION', null]));
    case 'line-map': return reply(id, ['success', Buffer.from([1 << 3, 1]).toString('base64')]);
    case 'set-breakpoint': return reply(id, ['success', 1]);
    case 'delete-breakpoint': return reply(id, ['success']);
    case 'toggle-breakpoint':
      assert.ok(['0', '1'].includes(args[1]));
      return reply(id, [args[0] === '1' ? 'success' : 'error_no_such_breakpt']);
    case 'get-value': return reply(id, ['success', '42']);
    case 'cancel':
      result(['ORA-01013'], 'error');
      return reply(id);
    default: throw Error('Unexpected mock operation: ' + operation);
  }
});

process.on('message', value => { if (value === 'complete') result(['NUMBER', '42']); });
reader.on('close', () => process.disconnect?.());
