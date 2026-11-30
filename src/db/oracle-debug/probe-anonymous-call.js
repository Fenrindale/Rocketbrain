'use strict';

const { createHash } = require('node:crypto');
const { identifier, ownedRoutine, scalarBind, OracleProbeError } = require('./probe-transport');

const tokenPattern = /\s+|--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\r\n]|'')*'|[A-Za-z][A-Za-z0-9_$#]*|[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[().,;/]/y;
const limit = 256 * 1024;
const sha = text => createHash('sha256').update(text).digest('hex');

function anonymousProcedureCall(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > limit || /[\r\0]/u.test(text)) return;
  const tokens = [];
  const lexer = new RegExp(tokenPattern);
  for (let index = 0; index < text.length;) {
    const token = lexer.exec(text);
    if (!token || tokens.length > 176) return;
    index = lexer.lastIndex;
    if (/^(?:\s|--|\/\*)/u.test(token[0])) continue;
    tokens.push({ text: token[0], index: token.index });
  }
  let at = 0;
  function consume(word) {
    if (tokens[at]?.text.toUpperCase() !== word) return false;
    at++;
    return true;
  }
  function name() {
    const value = tokens[at]?.text.toUpperCase();
    if (!value || !identifier.test(value)) return;
    at++;
    return value;
  }
  const args = [];
  function invocation() {
    const first = name();
    if (!first) return;
    const owner = consume('.') ? first : undefined;
    const second = owner ? name() : first;
    const packageName = owner && second && consume('.') ? second : undefined;
    const entry = packageName ? name() : second;
    if (!entry || !consume('(')) return;
    const firstArgument = args.length;
    try {
      while (!consume(')')) {
        const value = tokens[at++]?.text;
        if (!value || args.length >= 64) return;
        args.push(scalarBind(value.startsWith("'")
          ? { type: 'VARCHAR2', value: value.slice(1, -1).replaceAll("''", "'") }
          : { type: 'NUMBER', value }));
        if (consume(')')) break;
        if (!consume(',') || tokens[at]?.text === ')') return;
      }
    } catch { return; }
    if (consume(';')) return { owner, packageName, entry, count: args.length - firstArgument };
  }

  if (!consume('BEGIN')) return;
  const first = invocation();
  if (!first) return;
  const { owner, packageName, entry } = first;
  const calls = [first];
  while (!consume('END')) {
    if (!packageName || calls.length >= 4) return;
    const call = invocation();
    if (!call || call.owner !== owner || call.packageName !== packageName) return;
    calls.push(call);
  }
  if (!consume(';')) return;
  const slash = tokens[at];
  if (slash && consume('/')) {
    const start = text.lastIndexOf('\n', slash.index - 1) + 1;
    const next = text.indexOf('\n', slash.index);
    const end = next < 0 ? text.length : next;
    if (text.slice(start, end).trim() !== '/') return;
  }
  if (at !== tokens.length) return;
  const sequence = calls.length > 1 && Object.freeze(calls.map(call => Object.freeze({ entry: call.entry, count: call.count })));
  return Object.freeze({ owner, name: entry, ...(packageName && { packageName }), ...(sequence && { sequence }), args: Object.freeze(args) });
}

function targetForAnonymousCall(call, owner) {
  if (!call || typeof owner !== 'string' || !identifier.test(owner) || call.owner && call.owner !== owner ||
      typeof call.name !== 'string' || !identifier.test(call.name) ||
      call.packageName !== undefined && (call.owner !== owner || typeof call.packageName !== 'string' || !identifier.test(call.packageName))) {
    throw new OracleProbeError('invalid-routine', 'Choose a direct procedure call owned by the approved Oracle login.');
  }
  if (call.packageName) return Object.freeze({ owner, name: call.packageName, type: 'PACKAGE BODY', entry: call.name,
    ...(call.sequence && { sequence: call.sequence }) });
  return Object.freeze({ owner, name: call.name, type: 'PROCEDURE' });
}

async function captureAnonymousProcedure(transport, origin, call) {
  const target = targetForAnonymousCall(call, origin.owner);
  const deadline = timeoutMs => ({ timeoutMs, signal: AbortSignal.timeout(timeoutMs) });
  const observer = await transport.openController(origin, deadline(15000));
  let deployed;
  try {
    deployed = await observer.inspectCallee(target, deadline(15000));
  } finally {
    try { await observer.rollback(deadline(5000)); }
    catch { await observer.abort(deadline(5000)); }
    finally { await observer.close(deadline(5000)); }
  }
  const text = deployed?.source;
  if (!text || typeof text !== 'string' || Buffer.byteLength(text) > limit ||
      deployed.debuggable !== true || sha(text) !== deployed.sourceHash) {
    throw new OracleProbeError('stale-source', 'The called Oracle procedure needs an available, exact deployed source compiled with debugging information.');
  }
  const routine = ownedRoutine({ ...target, sourceHash: deployed.sourceHash,
    ...(target.entry && { specHash: deployed.specHash }) }, origin.owner);
  return Object.freeze({ routine, text });
}

module.exports = { anonymousProcedureCall, targetForAnonymousCall, captureAnonymousProcedure };
