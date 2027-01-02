'use strict';

// What a whole schema says of its keys and of the arguments of its routines, in one question each. The drivers tell foreign keys for one table at a time, and a name of an
// argument not at all. Completion of JOIN and the hints of the editor ask for it. Engines that are not in the lists are not asked.

const MOST = 200000;
const text = value => `'${String(value).replaceAll("'", "''")}'`;
const MORE = 'NULL, NULL, NULL';
/** The keys of the information schema of the standard, which H2 since 2.0 and HSQLDB have. */
const standard = schema => `SELECT 'F', k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION, k.COLUMN_NAME, u.TABLE_SCHEMA, u.TABLE_NAME, u.COLUMN_NAME FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k ON k.CONSTRAINT_SCHEMA = r.CONSTRAINT_SCHEMA AND k.CONSTRAINT_NAME = r.CONSTRAINT_NAME
JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE u ON u.CONSTRAINT_SCHEMA = r.UNIQUE_CONSTRAINT_SCHEMA AND u.CONSTRAINT_NAME = r.UNIQUE_CONSTRAINT_NAME AND u.ORDINAL_POSITION = k.POSITION_IN_UNIQUE_CONSTRAINT
WHERE k.TABLE_SCHEMA = ${text(schema)}
UNION ALL SELECT 'U', k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION, k.COLUMN_NAME, ${MORE} FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS t
JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE k ON k.CONSTRAINT_SCHEMA = t.CONSTRAINT_SCHEMA AND k.CONSTRAINT_NAME = t.CONSTRAINT_NAME AND k.TABLE_NAME = t.TABLE_NAME
WHERE t.TABLE_SCHEMA = ${text(schema)} AND t.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE')`;
// Each row: F for a foreign key or U for columns that are unique together, table, name of the key, number, column, and where the foreign key leads: schema, table, column.
const KEYS = {
  // A table that is referenced by its partitions too has a key for each of them, which nobody wrote. An index over a part of the rows or over expressions makes nothing unique.
  postgresql: schema => `SELECT 'F', c.relname, o.conname, k.at, a.attname, n2.nspname, c2.relname, a2.attname FROM pg_catalog.pg_constraint o JOIN pg_catalog.pg_class c ON c.oid = o.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace JOIN pg_catalog.pg_class c2 ON c2.oid = o.confrelid JOIN pg_catalog.pg_namespace n2 ON n2.oid = c2.relnamespace
CROSS JOIN LATERAL unnest(o.conkey, o.confkey) WITH ORDINALITY k(own, other, at) JOIN pg_catalog.pg_attribute a ON a.attrelid = o.conrelid AND a.attnum = k.own
JOIN pg_catalog.pg_attribute a2 ON a2.attrelid = o.confrelid AND a2.attnum = k.other
WHERE o.contype = 'f' AND n.nspname = ${text(schema)} AND (coalesce(to_jsonb(o)->>'conparentid', '0') = '0' OR to_jsonb(c)->>'relispartition' = 'true')
UNION ALL SELECT 'U', c.relname, i2.relname, k.at, a.attname, ${MORE} FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indrelid JOIN pg_catalog.pg_class i2 ON i2.oid = i.indexrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY k(own, at) JOIN pg_catalog.pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.own
WHERE i.indisunique AND i.indisvalid AND i.indpred IS NULL AND i.indexprs IS NULL AND n.nspname = ${text(schema)} AND k.at <= coalesce((to_jsonb(i)->>'indnkeyatts')::int, i.indnatts) ORDER BY 1, 2, 3, 4`,
  h2: schema => `${standard(schema)}
UNION ALL SELECT 'U', c.TABLE_NAME, c.INDEX_NAME, c.ORDINAL_POSITION, c.COLUMN_NAME, ${MORE} FROM INFORMATION_SCHEMA.INDEX_COLUMNS c JOIN INFORMATION_SCHEMA.INDEXES i ON i.INDEX_SCHEMA = c.INDEX_SCHEMA AND i.INDEX_NAME = c.INDEX_NAME
WHERE c.TABLE_SCHEMA = ${text(schema)} AND c.IS_UNIQUE AND i.INDEX_TYPE_NAME = 'UNIQUE INDEX' ORDER BY 1, 2, 3, 4`,
  hsqldb: schema => `${standard(schema)} ORDER BY 1, 2, 3, 4`,
  duckdb: schema => `SELECT CASE constraint_type WHEN 'FOREIGN KEY' THEN 'F' ELSE 'U' END, table_name, constraint_index::VARCHAR, nr, constraint_column_names[nr], CASE constraint_type WHEN 'FOREIGN KEY' THEN schema_name END, referenced_table, referenced_column_names[nr]
FROM (SELECT *, unnest(range(1, len(constraint_column_names) + 1)) AS nr FROM duckdb_constraints()) WHERE schema_name = ${text(schema)} AND database_name = current_database() AND constraint_type IN ('FOREIGN KEY', 'PRIMARY KEY', 'UNIQUE') ORDER BY 1, 2, 3, 4`,
  // Its foreign keys come with the tables.
  sqlite: schema => `SELECT 'U', m.name, l.name, i.seqno + 1, i.name, ${MORE} FROM "${String(schema || 'main').replaceAll('"', '""')}".sqlite_master m, pragma_index_list(m.name, ${text(schema || 'main')}) l, pragma_index_info(l.name, ${text(schema || 'main')}) i WHERE m.type = 'table' AND l."unique" AND NOT l.partial ORDER BY 2, 3, 4`
};
// Each row: the name of the routine as its catalog tells it apart from others of the same name, number, argument. Those that only give something back are written in a CALL alone.
const ARGUMENTS = {
  postgresql: schema => `SELECT p.proname || '_' || p.oid, k.at, k.name FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace CROSS JOIN LATERAL unnest(p.proargnames, p.proargmodes::text[]) WITH ORDINALITY k(name, mode, at)
WHERE n.nspname = ${text(schema)} AND p.proargnames IS NOT NULL AND (coalesce(k.mode, 'i') IN ('i', 'b', 'v') OR k.mode = 'o' AND coalesce(to_jsonb(p)->>'prokind', 'f') = 'p') ORDER BY 1, 2`,
  hsqldb: schema => `SELECT SPECIFIC_NAME, ORDINAL_POSITION, PARAMETER_NAME FROM INFORMATION_SCHEMA.PARAMETERS WHERE SPECIFIC_SCHEMA = ${text(schema)} AND PARAMETER_NAME IS NOT NULL ORDER BY 1, 2`
};

/** The rows of a question to the catalog. Undefined where the engine has no such question, refuses it or has more rows than anybody wants to hold. */
async function ask(connection, sql) {
  if (!sql || !connection.run) return undefined;
  const answer = await connection.run(sql, { maxRows: MOST }).catch(error => { if (connection.closed()) throw error; });
  const result = answer?.results?.[0]; return result?.rows && !result.truncated ? result.rows : undefined;
}

/** Gives the tables of a schema their foreign keys and, as uniqueKeys, the names of the columns that are unique together. Answers whether they are known now. */
async function readKeys(connection, dialect, schema, objects) {
  const rows = await ask(connection, Object.hasOwn(KEYS, dialect) ? KEYS[dialect](schema) : undefined); if (!rows) return false;
  const made = new Map(); for (const object of objects.values()) if (object.kind === 'table') object.uniqueKeys = [];
  for (const [kind, table, name, ordinal, column, referencedSchema, referencedTable, referencedColumn] of rows) {
    const object = objects.get(table); if (!object || column == null) continue; const place = JSON.stringify([kind, table, name]); let key = made.get(place);
    if (!key) { made.set(place, key = kind === 'F' ? { name, referencedSchema, referencedTable, columns: [] } : []); if (kind === 'F') object.foreignKeys.push(key); else (object.uniqueKeys ??= []).push(key); }
    if (kind === 'F') key.columns.push({ name: column, referencedColumn, ordinal: Number(ordinal) }); else key.push(column);
  }
  return true;
}

/** Gives the routines of a schema the names of what they take. One without a name has an empty text. */
async function readArguments(connection, dialect, schema, routines) {
  if (!routines.length || !Object.hasOwn(ARGUMENTS, dialect)) return; const rows = await ask(connection, ARGUMENTS[dialect](schema)); if (!rows) return;
  const names = new Map(); for (const [specific, , name] of rows) { if (!names.has(specific)) names.set(specific, []); names.get(specific).push(name ?? ''); }
  for (const routine of routines) { const parameters = names.get(routine.specific); if (parameters) routine.parameters = parameters; }
}

module.exports = { readArguments, readKeys };
