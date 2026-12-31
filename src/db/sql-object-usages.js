'use strict';

// The names of a statement that stand for a routine, a trigger, an index or a schema, for Find Usages (docs/desktop-05480-object-usages.md). They are read
// from the words around them, so it does not matter whether the tree of the statement is known. Nothing is run and nothing is guessed: a name
// that the data source does not hold gives nothing.

const { sameName } = require('./sql-names');

const words = text => new Set(text.split(' '));
const KINDS = ['schema', 'procedure', 'function', 'trigger', 'index'];
const TABLE_WORDS = words('FROM JOIN INTO UPDATE TABLE VIEW REFERENCES ON ONLY DESCRIBE DESC');
const NO_CALL_BEHIND = words('INTO TABLE VIEW INSERT REPLACE REFERENCES AS INDEX KEY CONSTRAINT UNIQUE PRIMARY WITH RECURSIVE FULLTEXT SPATIAL TRIGGER PROCEDURE');
const isName = token => token?.kind === 'word' || token?.kind === 'name';
const isSymbol = (token, value) => token?.kind === 'symbol' && token.value === value;
const isWord = (token, ...values) => token?.kind === 'word' && values.includes(token.upper);
const lower = value => String(value).toLowerCase();

/**
 * The routines, triggers, indexes and schemas of what was read of a data source. `home` is the schema that a name without one belongs to.
 * { schema(name), routine(parts, kind), trigger(parts), index(name, table, schema) }: each gives { key, kind, schema?, table?, name } or undefined.
 */
function objectLookup(catalogs, home) {
  const schemas = new Map(), own = catalog => catalog.database || (catalog.dialect === 'sqlite' ? 'main' : '');
  const at = name => { const key = lower(name); if (!schemas.has(key)) schemas.set(key, { name, routines: [], triggers: [], indexes: [] }); return schemas.get(key); };
  for (const catalog of catalogs) {
    if (own(catalog)) at(own(catalog));
    for (const table of catalog.tables ?? []) {
      const schema = table.schema || own(catalog); if (!schema) continue;
      const found = at(schema);
      for (const { name } of table.indexes ?? []) if (name && !(name === 'PRIMARY' && ['mysql', 'mariadb'].includes(catalog.dialect))) found.indexes.push({ key: lower(`index:${found.name}\0${table.name}\0${name}`), kind: 'index', schema: found.name, table: table.name, name });
    }
    for (const { schema, name, type } of catalog.routines ?? []) { const found = at(schema || own(catalog)), kind = lower(type) === 'procedure' ? 'procedure' : 'function'; found.routines.push({ key: lower(`${kind}:${found.name}\0${name}`), kind, schema: found.name, name }); }
    for (const { schema, name, table } of catalog.triggers ?? []) { const found = at(schema || own(catalog)); found.triggers.push({ key: lower(`trigger:${found.name}\0${name}`), kind: 'trigger', schema: found.name, name, ...table && { table } }); }
  }
  const placeOf = parts => schemas.get(lower(parts.length > 1 ? parts.at(-2).value : home ?? '')), named = (list, parts) => list?.find(item => sameName(item.name, parts.at(-1).value));
  return {
    schema: name => { const found = schemas.get(lower(name)); return found?.name ? { key: lower(`schema:${found.name}`), kind: 'schema', name: found.name } : undefined; },
    routine: (parts, kind) => named(placeOf(parts)?.routines.filter(item => !kind || item.kind === kind), parts),
    trigger: parts => named(placeOf(parts)?.triggers, parts),
    // SQLite and PostgreSQL drop an index without naming its table.
    index: (parts, table) => named(table ? schemas.get(lower(table.schema))?.indexes.filter(item => sameName(item.table, table.name)) : placeOf(parts)?.indexes, parts)
  };
}

/** Calls found(token, what, declares) for each such name of a statement. `lookup` finds its tables. The tokens it gives stand for nothing else. */
function objectNames(tokens, { objects, lookup }, found) {
  const dot = at => isSymbol(tokens[at], '.'), head = tokens[0], isMade = isWord(head, 'CREATE');
  const chainAt = at => { let end = at; while (dot(end + 1) && isName(tokens[end + 2])) end += 2; const parts = []; for (let one = at; one <= end; one += 2) parts.push(tokens[one]); return { parts, end }; };
  const give = (token, what, declares = false) => { if (what) found(token, what, declares); return Boolean(what); };
  /** The schema before the name of an object. */
  const place = parts => { if (parts.length > 1) give(parts.at(-2), objects.schema(parts.at(-2).value)); };
  // An index belongs to the table behind ON, or to the last one before it.
  let table; const tableBehind = from => { const on = tokens.findIndex((token, at) => at >= from && isWord(token, 'ON')); return on < 0 || !isName(tokens[on + 1]) ? undefined : lookup(chainAt(on + 1).parts); };

  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at];
    if (!isName(token) || dot(at - 1)) continue;
    let from = at - 1; if (isWord(tokens[from], 'EXISTS')) from -= isWord(tokens[from - 1], 'NOT') ? 3 : 2;
    const before = tokens[from], { parts, end } = chainAt(at), last = parts.at(-1);
    // USE, FORCE and IGNORE INDEX (a, b) behind a table.
    if (isWord(token, 'INDEX', 'KEY') && isWord(tokens[at - 1], 'USE', 'FORCE', 'IGNORE')) {
      let open = at + 1; while (tokens[open] && !isSymbol(tokens[open], '(')) open++;
      for (let one = open + 1; tokens[one] && !isSymbol(tokens[one], ')'); one++) if (isName(tokens[one])) give(tokens[one], objects.index([tokens[one]], table));
      while (tokens[at + 1] && !isSymbol(tokens[at], ')')) at++;
      continue;
    }
    if (isWord(before, 'PROCEDURE', 'FUNCTION') && !isWord(token, 'IF')) { if (give(last, objects.routine(parts, lower(before.upper)) ?? (isWord(tokens[from - 1], 'EXECUTE') ? objects.routine(parts) : undefined), isMade && !isWord(tokens[from - 1], 'EXECUTE'))) place(parts); at = end; continue; }
    if (isWord(before, 'CALL')) { if (give(last, objects.routine(parts, 'procedure'))) place(parts); at = end; continue; }
    if (isWord(before, 'TRIGGER', 'FOLLOWS', 'PRECEDES') && !isWord(token, 'IF')) { if (give(last, objects.trigger(parts), isMade && before.upper === 'TRIGGER')) place(parts); at = end; continue; }
    if (isWord(before, 'SCHEMA', 'DATABASE') && !isWord(token, 'IF') || isWord(before, 'USE') && from === 0) { give(token, objects.schema(token.value), isMade); at = end; continue; }
    if (isWord(before, 'INDEX', 'KEY') && !isWord(token, 'IF', 'ON') && isWord(tokens[from - 1], 'DROP', 'RENAME', 'ALTER', 'CREATE', 'ADD', 'UNIQUE', 'FULLTEXT', 'SPATIAL')) {
      const isAdded = isWord(tokens[from - 1], 'ADD', 'CREATE', 'UNIQUE', 'FULLTEXT', 'SPATIAL');
      if (give(last, objects.index(parts, isWord(head, 'ALTER') && isWord(tokens[1], 'TABLE') ? table : tableBehind(end + 1)), isAdded)) place(parts);
      at = end; continue;
    }
    if (isSymbol(tokens[end + 1], '(') && !(before?.kind === 'word' && NO_CALL_BEHIND.has(before.upper)) && !(isMade && isWord(before, 'ON'))) { if (give(last, objects.routine(parts, 'function'))) place(parts); at = end; continue; }
    // A table that its schema stands before, also in the full name of a column.
    const isTable = before?.kind === 'word' && TABLE_WORDS.has(before.upper) || isSymbol(before, ','), own = lookup(parts) ?? undefined;
    if (isTable && own) table = own;
    if (parts.length > 1 && own || parts.length > 2 && lookup(parts.slice(0, -1))) give(own ? parts.at(-2) : parts.at(-3), objects.schema((own ? parts.at(-2) : parts.at(-3)).value));
    else if (parts.length > 1 && isTable && !isSymbol(before, ',')) place(parts);
    at = end;
  }
}

module.exports = { KINDS, objectLookup, objectNames };
