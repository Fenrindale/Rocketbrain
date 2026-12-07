'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const { test } = require('node:test');
const { parseSshHost, probeSshHost } = require('../src/remote/ssh-host-probe');

test('SSH host probe accepts a bounded address and rejects command-like input', () => {
  assert.deepEqual(parseSshHost('dev@127.0.0.1:2222'), { host: '127.0.0.1', port: 2222 });
  assert.deepEqual(parseSshHost('[::1]:2222'), { host: '::1', port: 2222 });
  assert.deepEqual(parseSshHost('example.test'), { host: 'example.test', port: 22 });
  for (const address of ['bad host', 'a@b@host', 'host;echo', '--help', 'host:0',
    'host:65536', '127.999.0.1', 'http://host', 'host/path', 'host\nname']) {
    assert.equal(parseSshHost(address), null, address);
  }
});

test('SSH host probe reports a real loopback connection and a refused port', async () => {
  const server = net.createServer(socket => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  try {
    assert.deepEqual(await probeSshHost(`127.0.0.1:${port}`), { kind: 'reachable', port });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(await probeSshHost(`127.0.0.1:${port}`), { kind: 'refused', port });
  assert.deepEqual(await probeSshHost('bad host'), { kind: 'invalid' });
});
