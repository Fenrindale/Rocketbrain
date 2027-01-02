'use strict';

const { randomUUID } = require('node:crypto');
const { isRetainedTable } = require('./catalog-origin');

// The popup draws words: a number of the driver is none.
const wordOf = value => value === null || value === undefined ? null : typeof value === 'object' ? JSON.stringify(value) : String(value);

// The popup may request the first rows or a count. It cannot supply a
// connection, object name, definition or SQL to the extension host.
const { previewRows } = require('./grid-reads');
function createMysqlPreviews(trusted) {
  // Keep a disconnected driver's credentials collectible. The live metadata
  // connection owns the reader; a link alone cannot keep the reader alive.
  const tickets = new Map(), pages = new WeakMap(), pending = new Set();
  function forget(ticket) {
    const reader = tickets.get(ticket)?.deref();
    if (reader) pages.get(reader)?.delete(ticket);
    tickets.delete(ticket);
  }
  function offer(reader, target, catalog, code, current) {
    if (!previewRows() || !reader?.preview || !reader.current() || !trusted() || !current() || !code ||
        !['table', 'view'].includes(target.kind) || target.schema !== catalog.database || !catalog.semanticContextObserved ||
        isRetainedTable(catalog, target.name) || catalog.refresh?.staleObjects?.length) return;
    const { kind, schema, name } = target, ticket = 'mysql:' + randomUUID();
    if (tickets.size >= 32) forget(tickets.keys().next().value);
    if (!pages.has(reader)) pages.set(reader, new Map());
    pages.get(reader).set(ticket, { target: { kind, schema, name }, catalog, code, current });
    tickets.set(ticket, new WeakRef(reader));
    return { ticket };
  }
  async function preview({ ticket, count }) {
    const reader = tickets.get(ticket)?.deref(), entry = pages.get(reader)?.get(ticket);
    if (!entry || pending.size >= 8 || pending.has(ticket)) return;
    const { catalog, target, code, current } = entry;
    const signal = AbortSignal.timeout(15000);
    const guard = () => !signal.aborted && trusted() && tickets.has(ticket) && reader.current() && current();
    pending.add(ticket);
    try {
      if (!guard()) return;
      const found = await reader.preview({ catalog, target, code, count: count === true }, guard, signal);
      const result = found?.rows ? { ...found, rows: found.rows.map(row => row.map(wordOf)) } : found;
      if (guard() && result && Buffer.byteLength(JSON.stringify(result)) <= 256 * 1024) return result;
    } catch { /* A changed login, permission or definition invalidates this request. */ }
    finally { pending.delete(ticket); }
  }
  return { offer, preview, dispose() { for (const ticket of tickets.keys()) forget(ticket); } };
}

module.exports = { createMysqlPreviews };
