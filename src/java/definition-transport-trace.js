'use strict';

// Enabled only for an isolated diagnostic launch. JSON-RPC's Messages trace
// supplies request IDs without document text, paths, symbols or result bodies.
const maxAttempts = 16;
const maxWireEvents = 80;
const noop = { mark() {}, finish() {} };

function createDefinitionTransportTrace(output, traceLogLevel, now = Date.now) {
  let attempts = 0, wireEvents = 0;
  function append(message) { output.appendLine('definition diagnostic ' + message); }
  function trace(message) {
    if (wireEvents >= maxWireEvents || typeof message !== 'string') return;
    const request = /^Sending request 'textDocument\/definition - \((\d+)\)'\./.exec(message);
    const response = /^Received response 'textDocument\/definition - \((\d+)\)' in (\d+)ms\./.exec(message);
    if (!request && !response) return;
    wireEvents++;
    append(`protocol-${request ? 'send' : 'response'} id ${Number((request || response)[1])}` +
      (response ? ` duration ${Number(response[2])}ms` : ''));
  }
  return {
    traceOutputChannel: {
      logLevel: traceLogLevel,
      onDidChangeLogLevel: () => ({ dispose() {} }),
      trace,
    },
    begin(token) {
      const id = ++attempts;
      if (id > maxAttempts) return noop;
      const started = now();
      let stage = 'entered', finished = false;
      const mark = phase => {
        if (finished) return;
        stage = phase;
        append(`attempt ${id} ${phase} after ${Math.max(0, now() - started)}ms`);
      };
      mark('entered');
      const cancellation = token?.onCancellationRequested?.(() => {
        append(`attempt ${id} token-cancelled during ${stage} after ${Math.max(0, now() - started)}ms`);
      });
      if (token?.isCancellationRequested) mark('already-cancelled');
      return {
        mark,
        finish() {
          if (finished) return;
          mark('finished');
          finished = true;
          cancellation?.dispose();
        },
      };
    },
  };
}

module.exports = { createDefinitionTransportTrace };
