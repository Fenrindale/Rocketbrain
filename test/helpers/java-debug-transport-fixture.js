'use strict';

const { EventEmitter } = require('node:events');
const net = require('node:net');
const { JavaDebugAdapter } = require('../../src/java/debug-adapter');

function javaDebugTransport(t, { textDocuments = [], sourceLines, verifiedFieldPort, sourceLinePort } = {}) {
  const packets = [];
  const socket = new EventEmitter();
  socket.write = data => {
    const packet = data.toString('utf8');
    packets.push(JSON.parse(packet.slice(packet.indexOf('\r\n\r\n') + 4)));
  };
  socket.destroy = () => socket.removeAllListeners();
  t.mock.method(net, 'connect', () => socket);

  const vscode = { workspace: { textDocuments }, EventEmitter: class { dispose() {} } };
  const adapter = new JavaDebugAdapter(vscode, 40000, undefined, undefined, undefined,
    sourceLines, verifiedFieldPort, sourceLinePort);
  t.after(() => adapter.dispose());
  return { adapter, packets };
}

module.exports = { javaDebugTransport };
