'use strict';

// Recognize only a projection identifier attached to one observed ALTER/CREATE TABLE.
// This lexer ignores comments and string literals instead of guessing from nearby text.
const maxSqlBytes = 256 * 1024;
const word = /[A-Za-z_][A-Za-z0-9_$]*/y;

function tokens(sql) {
  const result = [];
  for (let at = 0; at < sql.length;) {
    const char = sql[at], next = sql[at + 1];
    if (/\s/u.test(char)) { at++; continue; }
    if (char === '-' && next === '-' || char === '#') {
      at = sql.indexOf('\n', at + (char === '#' ? 1 : 2));
      if (at < 0) break;
      continue;
    }
    if (char === '/' && next === '*') {
      at = sql.indexOf('*/', at + 2);
      if (at < 0) break;
      at += 2;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      const start = at++, value = [];
      let closed = false;
      while (at < sql.length) {
        if (sql[at] === char) {
          if (sql[at + 1] === char) { value.push(char); at += 2; continue; }
          at++; closed = true; break;
        }
        if (sql[at] === '\\' && at + 1 < sql.length) {
          value.push(sql[at + 1]); at += 2; continue;
        }
        value.push(sql[at++]);
      }
      if (!closed) break;
      if (char !== "'") result.push({ kind: 'identifier', value: value.join(''), start, end: at });
      continue;
    }
    word.lastIndex = at;
    const match = word.exec(sql);
    if (match) {
      result.push({ kind: 'identifier', value: match[0], start: at, end: word.lastIndex });
      at = word.lastIndex; continue;
    }
    if (char === '.' || char === ';') result.push({ kind: char, start: at, end: at + 1 });
    at++;
  }
  return result;
}

function projectionAt(sql, offset) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > maxSqlBytes ||
      !Number.isInteger(offset) || offset < 0 || offset > sql.length) return null;
  const all = tokens(sql);
  const index = all.findIndex(token => token.kind === 'identifier' &&
    offset >= token.start && offset <= token.end &&
    // At a boundary, prefer the next token over a previous identifier.
    (offset < token.end || sql[offset] !== '.'));
  if (index < 0 || index < 1 || all[index - 1].value?.toUpperCase() !== 'PROJECTION') return null;
  const previousSemi = all.findLastIndex((token, at) => at < index && token.kind === ';');
  const statement = all.slice(previousSemi + 1, index + 1);
  const tableHeaders = [];
  for (let at = 0; at < statement.length - 2; at++) {
    if (!['ALTER', 'CREATE'].includes(statement[at].value?.toUpperCase()) ||
        statement[at + 1].value?.toUpperCase() !== 'TABLE') continue;
    let nameAt = at + 2;
    if (statement[nameAt]?.value?.toUpperCase() === 'IF') {
      nameAt++;
      if (statement[nameAt]?.value?.toUpperCase() === 'NOT') nameAt++;
      if (statement[nameAt]?.value?.toUpperCase() !== 'EXISTS') continue;
      nameAt++;
    }
    const first = statement[nameAt];
    if (first?.kind !== 'identifier') continue;
    let database = null, table = first.value;
    if (statement[nameAt + 1]?.kind === '.' && statement[nameAt + 2]?.kind === 'identifier') {
      database = first.value; table = statement[nameAt + 2].value;
    }
    tableHeaders.push({ database, table });
  }
  if (tableHeaders.length !== 1) return null;
  return { projectionName: all[index].value, ...tableHeaders[0] };
}

function projectionTarget(reference, opened) {
  if (!reference || !opened?.profileId || !opened.revision || !opened.connectionId ||
      !Array.isArray(opened.objects)) return null;
  const matches = opened.objects.flatMap((object, objectIndex) =>
    object?.kind?.endsWith('TABLE') && object.name === reference.table &&
    (reference.database === null || reference.database === (object.catalog || object.schema))
      ? [{ profileId: opened.profileId, revision: opened.revision,
        connectionId: opened.connectionId, objectIndex, object: { ...object },
        projectionName: reference.projectionName }] : []);
  return matches.length === 1 ? matches[0] : null;
}

module.exports = { projectionAt, projectionTarget };
