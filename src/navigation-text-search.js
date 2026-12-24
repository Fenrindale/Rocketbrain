'use strict';

const { Worker } = require('node:worker_threads');

const MAX_PATTERN_LENGTH = 128;
const SEARCH_TIMEOUT_MS = 8000;
const WORKER_SOURCE = String.raw`
  const { parentPort, workerData } = require('node:worker_threads');
  const expression = new RegExp(workerData.pattern, workerData.flags);
  const beforeWord = /[\p{L}\p{N}_]$/u;
  const afterWord = /^[\p{L}\p{N}_]/u;
  parentPort.on('message', ({ id, text, limit }) => {
    expression.lastIndex = 0;
    const matches = [];
    while (matches.length < limit) {
      const found = expression.exec(text);
      if (!found) break;
      if (!found[0].length) {
        expression.lastIndex = Math.min(text.length, expression.lastIndex + 1);
        if (expression.lastIndex >= text.length) break;
        continue;
      }
      const before = text.slice(Math.max(0, found.index - 2), found.index);
      const afterIndex = found.index + found[0].length;
      const after = text.slice(afterIndex, afterIndex + 2);
      if (!workerData.wholeWords || !beforeWord.test(before) && !afterWord.test(after)) {
        matches.push({ index: found.index, length: found[0].length });
      }
    }
    parentPort.postMessage({ id, matches });
  });
`;

function textSearchOptions(value) {
  if (value !== undefined && (value === null || typeof value !== 'object' || Array.isArray(value))) {
    throw Error('Invalid text search option.');
  }
  const options = value || {};
  for (const key of ['matchCase', 'wholeWords', 'regex']) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') {
      throw Error('Invalid text search option.');
    }
  }
  return { matchCase: options.matchCase === true, wholeWords: options.wholeWords === true,
    regex: options.regex === true };
}

function patternFor(term, options) {
  if (typeof term !== 'string' || !term.length || term.length > MAX_PATTERN_LENGTH) {
    throw Error('Text search pattern must be between 1 and 128 characters.');
  }
  const pattern = options.regex ? term : term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = options.matchCase ? 'gu' : 'giu';
  try { new RegExp(pattern, flags); }
  catch { throw Error('The text search regular expression is invalid.'); }
  return { pattern, flags };
}

function createTextMatcher(term, rawOptions, token, timeoutMs = SEARCH_TIMEOUT_MS) {
  const options = textSearchOptions(rawOptions);
  const { pattern, flags } = patternFor(term, options);
  const worker = new Worker(WORKER_SOURCE, { eval: true,
    workerData: { pattern, flags, wholeWords: options.wholeWords } });
  const pending = new Map();
  let sequence = 0, closed = false, timer, cancellation, started, spent = 0;
  function close(error) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    cancellation?.dispose?.();
    for (const item of pending.values()) item.reject(error);
    pending.clear();
    void worker.terminate();
  }
  // Only the time the pattern itself takes counts: reading a large project for the first time may take longer, and that is no fault of the pattern.
  const start = () => {
    started = Date.now();
    timer = setTimeout(() => close(Error('Text search took too long. Use Find in Files for this pattern.')), Math.max(0, timeoutMs - spent));
  };
  cancellation = token?.onCancellationRequested?.(() => close(Error('Text search cancelled.')));
  worker.on('message', message => {
    const item = pending.get(message?.id);
    if (!item) return;
    pending.delete(message.id);
    if (!pending.size) { clearTimeout(timer); spent += Date.now() - started; }
    item.resolve(message.matches);
  });
  worker.on('error', error => close(error));
  worker.on('exit', code => {
    if (!closed) close(Error(`Text search worker exited (${code}).`));
  });
  if (token?.isCancellationRequested) close(Error('Text search cancelled.'));
  return {
    match(text, limit = 3) {
      if (closed) return Promise.reject(Error('Text search is no longer active.'));
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        if (!pending.size) start();
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, text, limit });
      });
    },
    dispose() { close(Error('Text search closed.')); }
  };
}

module.exports = { textSearchOptions, patternFor, createTextMatcher };
