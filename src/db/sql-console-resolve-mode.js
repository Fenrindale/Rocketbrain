'use strict';

const { statementRanges, sourceTokens } = require('./sql-analysis');

const maximumBytes = 128 * 1024;
const maximumStatements = 100;
const resolvable = new Set(['SELECT', 'WITH', 'INSERT', 'UPDATE', 'CALL']);
const priorRead = new Set(['SELECT', 'WITH']);
const unknown = reason => ({ state: 'unknown', reason });

function resolveManagedConsoleStatement(text, offset, { mode, startSchema, dialect, sqlMode } = {}) {
  if (typeof text !== 'string' || !Number.isInteger(offset) || offset < 0 || offset > text.length ||
      !['Playground', 'Script'].includes(mode) || typeof startSchema !== 'string' ||
      !startSchema || startSchema.length > 64 || startSchema.includes('\0') ||
      !['mysql', 'mariadb'].includes(dialect) || !Array.isArray(sqlMode)) {
    return unknown('The console resolution context is unavailable.');
  }
  if (text.includes('\0') || Buffer.byteLength(text) > maximumBytes) {
    return unknown('The SQL document exceeds the resolution limit.');
  }
  const options = { dialect, sqlMode };
  const split = statementRanges(text, options);
  if (split.unknown.length || split.statements.length > maximumStatements) {
    return unknown('The SQL statement boundaries are uncertain or exceed the resolution limit.');
  }
  const index = split.statements.findIndex((part, position) =>
    part.start <= offset && (offset < part.end || position === split.statements.length - 1 && offset === part.end));
  if (index < 0) return unknown('Select a SQL statement to resolve.');
  const tokens = part => {
    try { return sourceTokens(text.slice(part.start, part.end), options); }
    catch { return null; }
  };
  let schema = startSchema, usedUse = false;
  for (const part of split.statements.slice(0, index)) {
    const source = tokens(part);
    if (!source?.length || source.at(-1).kind !== 'symbol' || source.at(-1).value !== ';') {
      return unknown('An earlier SQL statement is incomplete.');
    }
    if (mode === 'Playground') continue;
    if (source[0].upper === 'USE') {
      const selected = source[1];
      if (source.length !== 3 || !['word', 'identifier'].includes(selected?.kind) ||
          !selected.value || selected.value.length > 64 || selected.value.includes('\0') ||
          selected.kind === 'word' && !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(selected.value)) {
        return unknown('A preceding USE statement has no single literal schema.');
      }
      schema = selected.value; usedUse = true;
    } else if (!priorRead.has(source[0].upper)) {
      return unknown('An earlier statement may change the SQL object context.');
    }
  }
  const selected = tokens(split.statements[index]);
  if (!selected?.length || !resolvable.has(selected[0].upper)) {
    return unknown('The selected SQL statement is outside the supported resolution subset.');
  }
  return { state: 'resolved', statement: { ...split.statements[index] }, schema, usedUse };
}

module.exports = { resolveManagedConsoleStatement };
