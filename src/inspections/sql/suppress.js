'use strict';

// The comments that keep an inspection quiet, as the originals read them (quietPlaces in index.js): "-- noinspection SqlResolve" above a statement, and
// "-- noinspection SqlResolveForFile" with an empty line behind it at the head of the file.

const { childrenOf, parseScript } = require('../../db/syntax');

const HOLDERS = new Set(['block', 'branch', 'handler', 'loop', 'if', 'case-statement', 'try']), PARTS = new Set(['branch', 'handler', 'declare', 'label']);
/** The statement a place stands in: a whole one, or the innermost one in the body of a routine. */
function statementAround(text, { dialect, ansiQuotes }, start, end) {
  const { statements } = parseScript(text, { dialect, ansiQuotes }), whole = statements.findLast(item => item.start <= start && end <= item.end); let found = whole, now = whole?.tree;
  while (now) {
    const next = childrenOf(now).find(child => child.start <= start && end <= child.end); if (!next) break;
    if (HOLDERS.has(now.kind) && !PARTS.has(next.kind) && Object.values(now).some(value => Array.isArray(value) && value.includes(next))) found = next; now = next;
  }
  return found;
}

// The dialect of a file stands above its statements, so its inspection knows only its whole name.
const shortName = id => id === 'SqlDialectInspection' ? id : id.replace(/Inspection$/u, '');
/** The edit that keeps an inspection quiet: where is 'file' or 'statement', read what parseScript is told of the text. Undefined where nothing is left to do. */
function suppressEdit(text, read, { id, start, end }, where) {
  const name = shortName(id), line = text.includes('\r\n') ? '\r\n' : '\n'; if (where === 'file') return [0, 0, `-- noinspection ${name}ForFile${line}${line}`];
  const statement = statementAround(text, read, start, end); if (!statement) return undefined; const from = text.lastIndexOf('\n', statement.start - 1) + 1, indent = /^[ \t]*/u.exec(text.slice(from))[0];
  if (/\S/u.test(text.slice(from, statement.start))) return [statement.start, statement.start, `${line}${indent}-- noinspection ${name}${line}${indent}`];
  // One that stands there already gets another name.
  const before = text.slice(text.lastIndexOf('\n', from - 2) + 1, Math.max(0, from - 1)).trimEnd(), [, names] = /^[ \t]*-- noinspection ([\w-]+(?:[ \t]*,[ \t]*[\w-]+)*)$/u.exec(before) ?? [];
  if (names && !names.includes('ForFile')) { const at = text.lastIndexOf('\n', from - 2) + 1 + before.length; return names.split(/[ \t]*,[ \t]*/u).includes(name) ? undefined : [at, at, `,${name}`]; }
  return [from, from, `${indent}-- noinspection ${name}${line}`];
}

module.exports = { statementAround, suppressEdit };
