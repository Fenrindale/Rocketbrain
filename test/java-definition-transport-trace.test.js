'use strict';

const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const { createRequire } = require('node:module');
const test = require('node:test');
const { createDefinitionTransportTrace } = require('../src/java/definition-transport-trace');
const protocolRequire = createRequire(require.resolve('vscode-languageclient/node'));
const { createMessageConnection, StreamMessageReader, StreamMessageWriter,
  Trace, TraceFormat } = protocolRequire('vscode-jsonrpc/node');

function fixture() {
  const lines = [];
  let time = 1000, listener, subscriptions = 0;
  const token = {
    isCancellationRequested: false,
    onCancellationRequested(callback) {
      listener = callback;
      subscriptions++;
      return { dispose() { listener = undefined; subscriptions--; } };
    },
    cancel() { this.isCancellationRequested = true; listener?.(); },
  };
  const trace = createDefinitionTransportTrace({ appendLine: line => lines.push(line) }, 1, () => time);
  return { lines, token, trace, advance: duration => { time += duration; },
    get subscriptions() { return subscriptions; } };
}

test('definition diagnostic correlates protocol dispatch and response without source content', () => {
  const f = fixture();
  const channel = f.trace.traceOutputChannel;
  assert.equal(channel.logLevel, 1);
  assert.equal(typeof channel.onDidChangeLogLevel(() => {}).dispose, 'function');
  channel.trace("Sending request 'textDocument/definition - (43)'.\nParams: {\"text\":\"private source\"}");
  channel.trace("Sending notification 'textDocument/didOpen'.\nParams: private source");
  channel.trace("Received response 'textDocument/definition - (43)' in 18ms.\nResult: private source");
  channel.trace("Received response 'textDocument/definition - (44)' in 1ms. Request failed: private source");
  assert.deepEqual(f.lines, [
    'definition diagnostic protocol-send id 43',
    'definition diagnostic protocol-response id 43 duration 18ms',
    'definition diagnostic protocol-response id 44 duration 1ms',
  ]);
  assert.equal(f.lines.join('\n').includes('private source'), false);
});

test('pinned JSON-RPC Messages trace exposes definition request IDs to the diagnostic', async t => {
  const f = fixture();
  const toServer = new PassThrough(), toClient = new PassThrough();
  const logger = { error() {}, warn() {}, info() {}, log() {} };
  const client = createMessageConnection(new StreamMessageReader(toClient),
    new StreamMessageWriter(toServer), logger);
  const server = createMessageConnection(new StreamMessageReader(toServer),
    new StreamMessageWriter(toClient), logger);
  t.after(() => { client.dispose(); server.dispose(); toServer.destroy(); toClient.destroy(); });
  server.onRequest('textDocument/definition', () => [{ uri: 'file:///private/Greeter.java' }]);
  server.listen(); client.listen();
  await client.trace(Trace.Messages, { log: message => f.trace.traceOutputChannel.trace(message) },
    { sendNotification: false, traceFormat: TraceFormat.Text });
  const result = await client.sendRequest('textDocument/definition',
    { textDocument: { uri: 'file:///private/App.java' }, position: { line: 1, character: 2 } });
  assert.equal(result.length, 1);
  assert.match(f.lines[0], /^definition diagnostic protocol-send id \d+$/);
  assert.match(f.lines[1], /^definition diagnostic protocol-response id \d+ duration \d+ms$/);
  assert.equal(/private|App\.java|Greeter\.java/.test(f.lines.join('\n')), false);
});

test('definition diagnostic records cancellation during provider await and disposes its listener', () => {
  const f = fixture();
  const attempt = f.trace.begin(f.token);
  attempt.mark('readiness-await');
  f.advance(2);
  attempt.mark('readiness-ready');
  attempt.mark('provider-await');
  f.advance(12);
  f.token.cancel();
  attempt.finish();
  assert.equal(f.subscriptions, 0);
  assert.deepEqual(f.lines, [
    'definition diagnostic attempt 1 entered after 0ms',
    'definition diagnostic attempt 1 readiness-await after 0ms',
    'definition diagnostic attempt 1 readiness-ready after 2ms',
    'definition diagnostic attempt 1 provider-await after 2ms',
    'definition diagnostic attempt 1 token-cancelled during provider-await after 14ms',
    'definition diagnostic attempt 1 finished after 14ms',
  ]);
  f.token.cancel();
  assert.equal(f.lines.length, 6, 'a completed request does not retain a cancellation listener');
});

test('definition diagnostic bounds requests and protocol records', () => {
  const f = fixture();
  for (let i = 0; i < 20; i++) f.trace.begin(f.token).finish();
  assert.equal(f.lines.filter(line => line.includes(' entered ')).length, 16);
  for (let i = 0; i < 100; i++) {
    f.trace.traceOutputChannel.trace(`Sending request 'textDocument/definition - (${i})'.`);
  }
  assert.equal(f.lines.filter(line => line.includes('protocol-send')).length, 80);
});
