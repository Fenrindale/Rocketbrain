'use strict';

const { insert, replace } = require('./report');

// Inspections of texts in quotes: whether they fit into a variable, and how they are written.

const TEXTS = /^(?:(?:NATIONAL )?(?:CHAR|CHARACTER)(?: VARYING)?|N?VARCHAR2?|NCHAR(?: VARYING)?|NATIONAL VARCHAR|STRING)$/u;
const SqlStringLengthExceededInspection = {
  dialects: ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'],
  check({ model, report }) {
    const tell = (value, type) => {
      const most = lengthOf(type), length = value?.kind === 'string' && most !== undefined ? signsIn(model, value.token) : undefined; if (length === undefined || length <= most) return;
      report(value, `This text has ${length} characters, but only ${most} fit into ${type.name.toLowerCase()}(${most}).`, { shown: 'warning', fixes: [{ name: 'Increase type length', edits: [replace(type.arguments[0], String(length))] }] });
    };
    // DECLARE of MySQL gives all its names one type and one value.
    for (const node of model.all('variable-definition', 'parameter-definition', 'declare')) tell(node.value, node.type);
    for (const { target, value } of model.all('assign')) {
      if (value?.kind !== 'string' || !['name', 'variable'].includes(target?.kind) || target.parent?.parent?.kind === 'update') continue; const found = model.resolve(target); if (found.is !== 'variable' || !found.definition || !['variable-definition', 'parameter-definition'].includes(found.definition.kind)) continue;
      const { definition } = found; tell(value, definition.type ?? (definition.parent?.kind === 'declare' ? definition.parent.type : undefined));
    }
  }
};
/** How many characters a type holds, where it says so itself. As in the original a name in quotes tells nothing. */
function lengthOf(type) { if (!type || type.reference || type.array || type.parts.some(part => part.quoted) || !TEXTS.test(type.name)) return undefined; const [given] = type.arguments, most = given?.kind === 'number' ? Number(given.value) : NaN; return Number.isInteger(most) ? most : undefined; }
/** How many characters a text has, undefined where its prefix makes something else of it. "abc" of MySQL can be a name, too: the original leaves it alone. */
function signsIn(model, { value, prefix, quote }) {
  if (/^(?:X|B)$/u.test(prefix) || quote === '"') return undefined; let text = value; if (quote === "'" && model.isPostgres && prefix === 'U') text = text.replace(/\\(?:\\|\+[\da-f]{6}|[\da-f]{4})/giu, 'x');
  else if (quote !== '$' && (model.isMysql || model.isPostgres && prefix === 'E')) text = text.replace(model.isMysql ? /\\[%_]|\\./gsu : /\\(?:x[\da-f]{1,2}|u[\da-f]{4}|U[\da-f]{8}|[0-7]{1,3}|.)/gsu, model.isMysql ? escape => /[%_]/u.test(escape[1]) ? escape : 'x' : 'x');
  // SQL Server counts one of the rarer signs as two.
  return model.dialect === 'sqlserver' ? text.length : [...text].length;
}

const SqlUnicodeStringLiteralInspection = {
  dialects: ['sqlserver'],
  check({ model, report }) {
    let names; for (const token of model.tokens) {
      if (token.kind !== 'string' || token.prefix || token.quote !== "'" || !/[\u0080-\u{10ffff}]/u.test(token.value)) continue;
      // A name of the select list may stand in quotes, too.
      names ??= new Set(model.all('item').map(item => item.alias?.start)); if (names.has(token.start) || !isRead(model, token)) continue;
      report(token, 'Without N before it this text loses the letters that the code page of the database does not have.', { shown: 'warning', fixes: [{ name: 'Add N prefix', edits: [insert(token.start, 'N')] }] });
    }
  }
};
/** Whether the original reads the statement. Of some it knows only the first words, or takes no text there. */
const isRead = (model, token) => { const statement = model.statementOf(token); if (!statement?.tree) return false; const { from } = statement; return statement.tree.kind !== 'other' || !/^(?:GRANT|REVOKE|DENY|DBCC)\b|^ALTER DATABASE\b/u.test(`${model.tokens[from].upper} ${model.tokens[from + 1]?.upper}`) && !(model.tokens[from].upper === 'CREATE' && model.tokens[from + 2] === token); };

module.exports = { SqlStringLengthExceededInspection, SqlUnicodeStringLiteralInspection };
