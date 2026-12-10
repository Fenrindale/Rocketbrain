'use strict';

const { randomUUID } = require('node:crypto');
const { connectionValidationError } = require('./connection-test-diagnostics');

const storageKey = 'rocketbrain.dynamodbLocal.profiles.v1';
const fail = message => connectionValidationError('ROCKETBRAIN_DYNAMODB_LOCAL', message);
const idPattern = /^[a-f0-9-]{36}$/iu;
const tablePattern = /^[A-Za-z0-9_.-]{3,255}$/u;
const isLoopback = host => ['127.0.0.1', 'localhost', '::1'].includes(host);

function normalizeDynamoDbLocalProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('Enter a DynamoDB Local data source.');
  const id = value.id, name = value.name?.trim(), host = value.host?.trim(),
    port = Number(value.port), region = value.region?.trim() || 'us-east-1';
  if (typeof id !== 'string' || !idPattern.test(id)) throw fail('Reopen the DynamoDB Local data source.');
  if (typeof name !== 'string' || !name || name.length > 120) throw fail('Enter a data source name (up to 120 characters).');
  if (!isLoopback(host)) throw fail('This DynamoDB Local route accepts only a loopback host. AWS profiles and remote endpoints are unavailable.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('Enter a valid DynamoDB Local port.');
  if (!/^[a-z]{2}(?:-[a-z]+)+-\d$/u.test(region)) throw fail('Enter an AWS style region, such as us-east-1.');
  if (value.connectionType && value.connectionType !== 'default') throw fail('This route supports the default local endpoint only.');
  if (value.authMode && value.authMode !== 'no-auth') throw fail('DynamoDB Local uses dummy credentials in this route. AWS Profile is unavailable.');
  return { id, name, host, port, region, connectionType: 'default', authMode: 'no-auth' };
}

function dynamoDbLocalUrl(profile) {
  const p = normalizeDynamoDbLocalProfile(profile);
  const numericLoopback = p.host === 'localhost' ? '127.0.0.1' : p.host === '::1' ? '[::1]' : p.host;
  return `http://${numericLoopback}:${p.port}`;
}

// DynamoDB Local accepts placeholder Signature V4 headers; the endpoint is
// restricted to loopback so these deliberately public dummy credentials are
// never sent to an AWS or third-party service.
async function localRequest(profile, action, body, { signal } = {}) {
  const p = normalizeDynamoDbLocalProfile(profile);
  const date = new Date().toISOString().replace(/[-:]|\.\d{3}/gu, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(dynamoDbLocalUrl(p), {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: {
        'content-type': 'application/x-amz-json-1.0',
        'x-amz-target': 'DynamoDB_20120810.' + action,
        'x-amz-date': date,
        authorization: `AWS4-HMAC-SHA256 Credential=DUMMYIDEXAMPLE/${date.slice(0, 8)}/${p.region}/dynamodb/aws4_request, SignedHeaders=host;x-amz-date, Signature=${'0'.repeat(64)}`
      }, body: JSON.stringify(body)
    });
    const content = await response.text();
    if (content.length > 4 * 1024 * 1024) throw fail('DynamoDB Local returned an oversized response.');
    let data;
    try { data = JSON.parse(content); } catch { throw fail('DynamoDB Local returned an invalid response.'); }
    if (!response.ok) throw fail(`DynamoDB Local request failed (HTTP ${response.status}).`);
    return data;
  } catch (error) {
    if (error.code === 'ROCKETBRAIN_DYNAMODB_LOCAL') throw error;
    throw fail(error.name === 'AbortError' ? 'DynamoDB Local request timed out or was cancelled.' :
      'DynamoDB Local is unavailable at the selected loopback endpoint.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

function selectTable(sql, tables) {
  if (typeof sql !== 'string' || sql.length > 8192) throw fail('Enter one PartiQL SELECT (up to 8192 characters).');
  const trimmed = sql.trim().replace(/;\s*$/u, '');
  if (/;|--|\/\*|\*\//u.test(trimmed)) throw fail('Enter one PartiQL SELECT without comments.');
  const match = /^SELECT\s+(?:\*|[A-Za-z_][\w]*(?:\s*,\s*[A-Za-z_][\w]*)*)\s+FROM\s+"([A-Za-z0-9_.-]{3,255})"(?:\s+WHERE\s+.+)?$/iu.exec(trimmed);
  if (!match || !tables.includes(match[1])) throw fail('Select an observed table with one PartiQL SELECT.');
  return trimmed;
}

function attribute(value) {
  if (!value || typeof value !== 'object') return null;
  if (Object.hasOwn(value, 'S')) return value.S;
  if (Object.hasOwn(value, 'N')) return value.N;
  if (Object.hasOwn(value, 'BOOL')) return String(value.BOOL);
  if (Object.hasOwn(value, 'NULL')) return null;
  return JSON.stringify(value);
}

function createDynamoDbLocalDialogAdapter({ state, isTrusted = () => true, changed = () => {}, request = localRequest }) {
  let disposed = false, active, generation = 0, pending = Promise.resolve();
  const trusted = () => { if (disposed || !isTrusted()) throw fail('Trust the workspace before using DynamoDB Local.'); };
  const mutate = action => { const job = pending.then(action, action); pending = job.then(() => {}, () => {}); return job; };
  const stored = () => {
    const raw = state.get(storageKey);
    if (raw?.version !== 1 || !Array.isArray(raw.profiles) || raw.profiles.length > 20) return [];
    return raw.profiles.flatMap(item => {
      try {
        const profile = normalizeDynamoDbLocalProfile(item);
        return idPattern.test(item.revision) ? [{ ...profile, revision: item.revision }] : [];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'dynamodb-local', hasSavedPassword: false
  }));
  const catalog = async profile => {
    const names = [], seen = new Set(); let start;
    for (let page = 0; page < 20; page++) {
      const result = await request(profile, 'ListTables', { Limit: 100, ...(start && { ExclusiveStartTableName: start }) });
      if (!Array.isArray(result.TableNames)) throw fail('DynamoDB Local returned an invalid table list.');
      for (const name of result.TableNames) if (tablePattern.test(name) && !seen.has(name)) {
        names.push(name); seen.add(name);
      }
      start = result.LastEvaluatedTableName;
      if (!start) return { names, truncated: false };
    }
    return { names, truncated: true };
  };
  async function test({ profile }) {
    trusted();
    const p = normalizeDynamoDbLocalProfile(profile), found = await catalog(p);
    trusted();
    return { database: p.region, serverVersion: 'DynamoDB Local', objects: found.names.length };
  }
  function current() {
    trusted();
    if (active && !stored().some(row => row.id === active.id && row.revision === active.revision)) active = undefined;
    return active;
  }
  async function openSaved({ id, revision }) {
    trusted();
    const saved = stored().find(row => row.id === id && row.revision === revision);
    if (!saved) throw fail('The DynamoDB Local source changed. Reopen Database Explorer.');
    const token = ++generation, found = await catalog(saved);
    trusted();
    if (token !== generation || !stored().some(row => row.id === id && row.revision === revision))
      throw fail('The DynamoDB Local source changed while connecting.');
    active = { id, revision, connectionId: randomUUID(), tables: found.names, truncated: found.truncated };
    changed();
    return session();
  }
  function session() {
    const opened = current();
    return opened && { profileId: opened.id, revision: opened.revision,
      connectionId: opened.connectionId, tables: [...opened.tables], truncated: opened.truncated };
  }
  function bound(target) {
    const opened = current();
    if (!opened || target?.profileId !== opened.id || target.revision !== opened.revision ||
        target.connectionId !== opened.connectionId || !opened.tables.includes(target.table))
      throw fail('The DynamoDB Local table or connection changed. Refresh Database Explorer.');
    return opened;
  }
  async function querySaved({ connectionId, sql }) {
    const opened = current();
    if (!opened || opened.connectionId !== connectionId) throw fail('The DynamoDB Local connection changed. Open a new console.');
    const statement = selectTable(sql, opened.tables), profile = stored().find(row => row.id === opened.id), rows = [];
    let nextToken, truncated = false;
    for (let page = 0; page < 20; page++) {
      const result = await request(profile, 'ExecuteStatement', { Statement: statement, Limit: 500,
        ...(nextToken && { NextToken: nextToken }) });
      if (!Array.isArray(result.Items)) throw fail('DynamoDB Local returned invalid query results.');
      for (const item of result.Items) {
        rows.push(Object.fromEntries(Object.entries(item).map(([key, value]) => [key, attribute(value)])));
        if (rows.length >= 500) { truncated = Boolean(result.NextToken || result.Items.length > 500); break; }
      }
      if (rows.length >= 500 || !result.NextToken) break;
      nextToken = result.NextToken;
      if (page === 19) truncated = true;
    }
    if (current()?.connectionId !== connectionId) throw fail('The DynamoDB Local connection changed while querying.');
    const keys = [...new Set(rows.flatMap(row => Object.keys(row)))];
    if (!keys.length) {
      const table = /^SELECT\s+.+?\s+FROM\s+"([A-Za-z0-9_.-]{3,255})"/iu.exec(statement)?.[1];
      if (table) {
        const detail = await request(profile, 'DescribeTable', { TableName: table });
        for (const column of detail.Table?.AttributeDefinitions || [])
          if (typeof column.AttributeName === 'string') keys.push(column.AttributeName);
      }
    }
    if (current()?.connectionId !== connectionId) throw fail('The DynamoDB Local connection changed while querying.');
    return { columns: keys.map(name => ({ name })), rows: rows.map(row => keys.map(key => row[key] ?? null)), truncated };
  }
  function objectRequest(target) {
    const opened = bound(target), sql = `SELECT * FROM "${target.table}"`;
    return { key: JSON.stringify(['dynamodb-local', opened.id, opened.revision, opened.connectionId, target.table]),
      table: target.table, sql, source: stored().find(row => row.id === opened.id).name,
      async load() { bound(target); return querySaved({ connectionId: opened.connectionId, sql }); } };
  }
  async function describeObject(target) {
    const opened = bound(target), profile = stored().find(row => row.id === opened.id);
    const result = await request(profile, 'DescribeTable', { TableName: target.table });
    bound(target);
    return { columns: (result.Table?.AttributeDefinitions || []).map(item => ({ name: item.AttributeName,
      typeName: item.AttributeType, nullable: false })) };
  }
  function closeSaved() { trusted(); generation++; if (active) { active = undefined; changed(); } }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('DynamoDB Local has no saved password in this route.');
    const p = normalizeDynamoDbLocalProfile(profile);
    return mutate(async () => {
      trusted();
      const rows = stored(), previous = rows.find(row => row.id === p.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The DynamoDB Local source changed. Reopen the dialog.');
      if (!previous && rows.length >= 20) throw fail('At most 20 DynamoDB Local sources are supported.');
      if (rows.some(row => row.id !== p.id && row.name.toLowerCase() === p.name.toLowerCase()))
        throw fail('Choose a unique data source name.');
      const entry = { ...p, revision: randomUUID() };
      await state.update(storageKey, { version: 1, profiles: [...rows.filter(row => row.id !== p.id), entry] });
      generation++; if (active?.id === p.id) active = undefined; changed();
      return list().find(row => row.id === p.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted(); const rows = stored(), previous = rows.find(row => row.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The DynamoDB Local source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: rows.filter(row => row.id !== id) });
      generation++; if (active?.id === id) active = undefined; changed();
      return { removed: true };
    });
  }
  return { list, normalize: normalizeDynamoDbLocalProfile, test, save, remove, openSaved,
    session, objectRequest, describeObject, querySaved, closeSaved,
    dispose() { disposed = true; generation++; active = undefined; } };
}

module.exports = { storageKey, normalizeDynamoDbLocalProfile, dynamoDbLocalUrl,
  localRequest, selectTable, createDynamoDbLocalDialogAdapter };
