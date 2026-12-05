'use strict';

const { createHash } = require('node:crypto');
const { splitRequests, requestAt } = require('./client');

const maxNameBytes = 120;

function nameFromHeader(source) {
  for (const line of source.split(/\r?\n/)) {
    const content = line.trim();
    const named = /^#\s*@name(?:\s*=\s*|\s+)(.*)$/i.exec(content);
    if (named) return named[1].trim();
    if (content && !/^(?:#|\/\/|@)/.test(content)) break;
  }
  return undefined;
}

function validName(value) {
  return typeof value === 'string' && value.length > 0 &&
    Buffer.byteLength(value, 'utf8') <= maxNameBytes && !/[\x00-\x1f\x7f]/.test(value);
}

function namedRequests(text) {
  const ranges = splitRequests(text), records = [];
  let priorEnd = 0;
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index];
    const boundary = text.slice(priorEnd, range.start);
    const boundaryName = /^[ \t]*###[ \t]+([^\r\n]+)(?:\r?\n|$)/.exec(boundary)?.[1]?.trim();
    priorEnd = range.end;
    const name = nameFromHeader(range.source) || boundaryName;
    if (!validName(name)) continue;
    let request;
    try { request = requestAt(text, range.start); }
    catch { continue; }
    records.push({ name, offset: request.start, index: index + 1,
      method: request.method });
  }
  const counts = new Map();
  for (const record of records) counts.set(record.name, (counts.get(record.name) || 0) + 1);
  return records.map(record => ({ ...record,
    label: counts.get(record.name) > 1 ? `${record.name} (#${record.index})` : record.name }));
}

function documentDigest(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

module.exports = { namedRequests, documentDigest };
