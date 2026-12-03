'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { listenerPid, localActuatorPid, springServiceSummary } = require('../src/java/spring-services');

test('loopback listener ownership rejects ambiguous process IDs and unrelated ports', () => {
  const lines = [
    '  TCP    0.0.0.0:8080         0.0.0.0:0       LISTENING       4312',
    '  TCP    [::]:8080            [::]:0          LISTENING       4312',
    '  TCP    127.0.0.1:9999      0.0.0.0:0       LISTENING       9000',
  ];
  assert.equal(listenerPid(lines.join('\r\n'), 'localhost', 8080), 4312);
  assert.equal(listenerPid([...lines, 'TCP 127.0.0.1:8080 0.0.0.0:0 LISTENING 7000'].join('\n'), 'localhost', 8080), undefined);
  assert.equal(listenerPid(lines.join('\n'), '127.0.0.2', 8080), 4312);
  assert.equal(listenerPid('TCP 10.0.0.2:8080 0.0.0.0:0 LISTENING 4312', 'localhost', 8080), undefined);
});

test('Actuator listener lookup uses only the validated local port and never passes URL text to the process',
  { skip: process.platform !== 'win32' }, async () => {
    let invocation;
    const invoke = async (...args) => {
      invocation = args;
      return { stdout: 'TCP 127.0.0.1:9090 0.0.0.0:0 LISTENING 4545\r\n' };
    };
    assert.equal(await localActuatorPid('http://127.0.0.1:9090/actuator', invoke), 4545);
    assert.deepEqual(invocation[1], ['-ano', '-p', 'tcp']);
    assert.equal(await localActuatorPid('http://example.com:9090/actuator', invoke), undefined);
  });

test('Spring Services projection bounds output and excludes runtime property values', () => {
  const snapshot = {
    state: 'partial', baseUrl: 'http://127.0.0.1:8080/actuator', fetchedAt: '2026-12-03T00:00:00Z',
    counts: { beans: 1, mappings: 1, propertyKeys: 1 },
    endpoints: { beans: { state: 'available' }, mappings: { state: 'available' }, env: { state: 'available' } },
    contexts: [{ id: 'app', beans: [{ name: 'accountService', type: 'demo.AccountService' }] }],
    mappings: [{ methods: ['GET'], paths: ['/accounts'], handlerMethod: 'list' }],
    environment: { activeProfiles: ['dev'], sources: [{ name: 'systemEnvironment',
      keys: ['DATABASE_PASSWORD'], values: { DATABASE_PASSWORD: 'PRIVATE123' } }] }
  };
  const summary = springServiceSummary(snapshot, 4545);
  assert.deepEqual(summary.beans, ['accountService · demo.AccountService']);
  assert.deepEqual(summary.mappings, ['GET /accounts · list']);
  assert.deepEqual(summary.environment, ['systemEnvironment · DATABASE_PASSWORD']);
  assert.deepEqual(summary.profiles, ['dev']);
  assert.doesNotMatch(JSON.stringify(summary), /PRIVATE123/);
});
