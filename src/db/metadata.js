'use strict';

const { filterDefinition } = require('./catalog-definition');

/**
 * A database-scoped catalog assembled from actual INFORMATION_SCHEMA rows.
 * An empty result means "visible to this account", never "globally absent".
 * Version-specific routine/trigger/index visibility is reported independently.
 */
// The plain comparison lets the server read the one schema. The exact one then tells names apart that differ in case only.
const exactly = column => `${column} = ? AND CAST(${column} AS BINARY) = CAST(? AS BINARY)`;
const twice = values => values.flatMap(value => [value, value]);

async function schemaDefaults(query, database) {
  try {
    const { rows } = await query('SELECT SCHEMA_NAME, DEFAULT_COLLATION_NAME, @@session.default_storage_engine FROM information_schema.SCHEMATA WHERE ' +
      exactly('SCHEMA_NAME'), twice([database]));
    const [[schema, collation, engine] = []] = rows;
    if (rows.length === 1 && schema === database && [collation, engine].every(value => typeof value === 'string' && /^\w{1,64}$/u.test(value))) {
      return { collation, engine };
    }
  } catch (error) {
    if (error.fatal || error.code?.startsWith('ROCKETBRAIN_')) throw error;
  }
  return {};
}

// `level` 1 is Names only of Introspection Level: the objects and the names of their columns. Such an object is `unread` (named-columns.js) until it is read by itself.
async function readMetadata(query, database, revision, onlyTable, { exactScope = false, definitions = false, level = 3 } = {}) {
  const namesOnly = level === 1 && !onlyTable;
  const warnings = [], coverage = {};
  const equality = column => exactScope ? exactly(column) : column + ' = ?';
  const target = column => onlyTable ? ' AND ' + equality(column) : '';
  const names = onlyTable ? [database, onlyTable] : [database], scope = exactScope ? twice(names) : names;
  const fetch = async (area, sql, optional = false, values = scope) => {
    try { const result = await query(sql, values); coverage[area] = 'loaded'; return result.rows; }
    catch (error) {
      coverage[area] = 'unavailable';
      if (!optional) throw error;
      warnings.push({ area, code: error.code || 'METADATA_ERROR', message: error.message }); return [];
    }
  };
  const skip = area => { coverage[area] = 'partial'; return []; };
  const tableRows = await fetch('tables', 'SELECT TABLE_NAME, TABLE_TYPE' + (namesOnly ? ', ENGINE' : ', ENGINE, TABLE_COLLATION, TABLE_COMMENT' + (definitions ? ', CREATE_OPTIONS' : '')) +
    ' FROM information_schema.TABLES WHERE ' + equality('TABLE_SCHEMA') + target('TABLE_NAME') + ' ORDER BY TABLE_NAME');
  const columns = includeExpression => fetch('columns', 'SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, EXTRA, ORDINAL_POSITION, COLUMN_COMMENT, CHARACTER_SET_NAME, COLLATION_NAME' +
    (includeExpression ? ', GENERATION_EXPRESSION' : '') + ' FROM information_schema.COLUMNS WHERE ' + equality('TABLE_SCHEMA') + target('TABLE_NAME') + ' ORDER BY TABLE_NAME, ORDINAL_POSITION');
  let columnRows;
  if (namesOnly) {
    columnRows = await fetch('columns', 'SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION FROM information_schema.COLUMNS WHERE ' + equality('TABLE_SCHEMA') + ' ORDER BY TABLE_NAME, ORDINAL_POSITION');
    if (tableRows.length) coverage.columns = 'partial';
  }
  else try { columnRows = await columns(definitions); }
  catch (error) {
    // On older servers the extra column itself is unknown.
    if (!definitions || error.code !== 'ER_BAD_FIELD_ERROR') throw error;
    columnRows = await columns(false);
  }
  const objects = new Map(tableRows.map(([name, kind, engine, collation, comment, options]) => [name, namesOnly ? { name, kind: kind === 'VIEW' ? 'view' : 'table', engine, unread: true, columns: [], indexes: [], foreignKeys: [] } : {
    name, kind: kind === 'VIEW' ? 'view' : 'table', engine, collation, comment, columns: [], indexes: [], foreignKeys: [],
    ...(definitions && kind !== 'VIEW' && { type: kind, ...(options != null && { options }) })
  }]));
  if (namesOnly) for (const [tableName, name, ordinal] of columnRows) {
    if (!objects.has(tableName)) objects.set(tableName, { name: tableName, kind: 'unknown', unread: true, columns: [], indexes: [], foreignKeys: [] });
    objects.get(tableName).columns.push({ name, ordinal: Number(ordinal) });
  }
  else for (const [tableName, name, type, nullable, defaultValue, key, extra, ordinal, comment, charset, collation, generationExpression] of columnRows) {
    if (!objects.has(tableName)) objects.set(tableName, { name: tableName, kind: 'unknown', columns: [], indexes: [], foreignKeys: [] });
    objects.get(tableName).columns.push({ name, type, primaryKey: key === 'PRI', nullable: nullable === 'YES', defaultValue, extra, ordinal: Number(ordinal), comment, charset, collation,
      ...(definitions && generationExpression && { generationExpression }) });
  }
  const indexRows = namesOnly ? skip('indexes') : await fetch('indexes', 'SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, SUB_PART, INDEX_TYPE, COLLATION FROM information_schema.STATISTICS WHERE ' + equality('TABLE_SCHEMA') + target('TABLE_NAME') + ' ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX', true);
  for (const [tableName, name, nonUnique, ordinal, column, prefixLength, type, collation] of indexRows) {
    const table = objects.get(tableName); if (!table) continue;
    let index = table.indexes.find(item => item.name === name);
    if (!index) table.indexes.push(index = { name, unique: Number(nonUnique) === 0, primaryKey: name === 'PRIMARY', type, columns: [] });
    index.columns.push({ name: column, ordinal: Number(ordinal), prefixLength, collation });
  }
  // Two reads, not a join: MariaDB opens every table again for each row of a joined one.
  const fkRows = namesOnly ? skip('foreignKeys') : await fetch('foreignKeys', 'SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, ORDINAL_POSITION, REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE ' +
    equality('TABLE_SCHEMA') + target('TABLE_NAME') + ' AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION', true);
  const ruleRows = fkRows.length ? await fetch('foreignKeys', 'SELECT TABLE_NAME, CONSTRAINT_NAME, UPDATE_RULE, DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE ' + equality('CONSTRAINT_SCHEMA') + target('TABLE_NAME'), true) : [];
  const rules = new Map(ruleRows.map(([table, name, onUpdate, onDelete]) => [JSON.stringify([table, name]), { onUpdate, onDelete }]));
  for (const [tableName, name, column, ordinal, referencedSchema, referencedTable, referencedColumn] of fkRows) {
    const table = objects.get(tableName); if (!table) continue;
    let fk = table.foreignKeys.find(item => item.name === name);
    if (!fk) table.foreignKeys.push(fk = { name, referencedSchema, referencedTable, onUpdate: null, onDelete: null, ...rules.get(JSON.stringify([tableName, name])), columns: [] });
    fk.columns.push({ name: column, referencedColumn, ordinal: Number(ordinal) });
  }
  const routineRows = onlyTable ? [] : await fetch('routines', 'SELECT ROUTINE_NAME, ROUTINE_TYPE, DATA_TYPE, IS_DETERMINISTIC, SQL_DATA_ACCESS, SECURITY_TYPE, ROUTINE_COMMENT FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ? ORDER BY ROUTINE_NAME', true, [database]);
  // The names of what the routines take, for the hints at a call. Nothing else depends on them, so an account that may not read them misses no more than that.
  const parameters = new Map(), ofRoutine = (name, type) => JSON.stringify([name, String(type).toUpperCase()]);
  if (routineRows.length && !namesOnly) try {
    const { rows } = await query('SELECT SPECIFIC_NAME, ROUTINE_TYPE, PARAMETER_NAME FROM information_schema.PARAMETERS WHERE SPECIFIC_SCHEMA = ? AND ORDINAL_POSITION > 0 ORDER BY SPECIFIC_NAME, ROUTINE_TYPE, ORDINAL_POSITION', [database]);
    for (const [name, type, parameter] of rows) { const key = ofRoutine(name, type); if (!parameters.has(key)) parameters.set(key, []); parameters.get(key).push(parameter ?? ''); }
  } catch (error) { if (error.fatal || error.code?.startsWith('ROCKETBRAIN_')) throw error; parameters.clear(); }
  const triggerRows = onlyTable ? [] : await fetch('triggers', 'SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, ACTION_TIMING, EVENT_MANIPULATION FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ? ORDER BY TRIGGER_NAME', true, [database]);
  const all = [...objects.values()];
  if (definitions) all.forEach(filterDefinition);
  return { database, revision, loadedAt: new Date().toISOString(), scope: onlyTable ? 'table' : 'database', ...(!onlyTable && level !== 3 && { level }),
    ...(definitions && !onlyTable && await schemaDefaults(query, database)),
    ...(onlyTable ? { selectedTable: onlyTable } : {}), visibility: 'current-account',
    tables: all.filter(item => item.kind !== 'view'), views: all.filter(item => item.kind === 'view'),
    routines: routineRows.map(([name, type, returnType, deterministic, dataAccess, security, comment]) => ({ name, type, returnType, deterministic: deterministic === 'YES', dataAccess, security, comment, ...(parameters.has(ofRoutine(name, type)) && { parameters: parameters.get(ofRoutine(name, type)) }) })),
    triggers: triggerRows.map(([name, table, timing, event]) => ({ name, table, timing, event })),
    coverage, warnings, complete: Object.values(coverage).every(value => value === 'loaded'),
    limitations: ['Catalog visibility is limited by the current database account.', 'The separate catalog queries are not an atomic snapshot during concurrent DDL.', 'Expression indexes, routine bodies and cross-database objects are not loaded.',
      definitions ? 'Only supported arithmetic generated expressions and selected storage options are retained.' : 'Generated expressions are not loaded.',
      'This catalog is not a semantic SQL binder or a schema migration engine.'] };
}

async function attachCheckMetadata(query, catalog, onlyTable) {
  const maria = catalog.dialect === 'mariadb';
  const table = maria ? 'TABLE_NAME' : 'tc.TABLE_NAME';
  const checkSql = maria ?
    'SELECT TABLE_NAME, CONSTRAINT_NAME, CHECK_CLAUSE, NULL FROM information_schema.CHECK_CONSTRAINTS WHERE ' + exactly('CONSTRAINT_SCHEMA') :
    'SELECT tc.TABLE_NAME, tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE, tc.ENFORCED FROM information_schema.TABLE_CONSTRAINTS tc ' +
    'JOIN information_schema.CHECK_CONSTRAINTS cc ON CAST(cc.CONSTRAINT_SCHEMA AS BINARY) = CAST(tc.CONSTRAINT_SCHEMA AS BINARY) ' +
    'AND CAST(cc.CONSTRAINT_NAME AS BINARY) = CAST(tc.CONSTRAINT_NAME AS BINARY) ' +
    'WHERE ' + exactly('tc.TABLE_SCHEMA') + " AND tc.CONSTRAINT_TYPE = 'CHECK'";
  for (const object of [...catalog.tables, ...catalog.views]) object.checks = [];
  const objects = new Map(catalog.tables.map(object => [object.name, object]));
  try {
    const values = twice(onlyTable === undefined ? [catalog.database] : [catalog.database, onlyTable]);
    const { rows } = await query(checkSql + (onlyTable === undefined ? '' : ' AND ' + exactly(table)) +
      ' ORDER BY ' + table + ',' + (maria ? 'CONSTRAINT_NAME' : 'tc.CONSTRAINT_NAME'), values);
    for (const [owner, name, expression, enforced] of rows) {
      if (objects.has(owner)) objects.get(owner).checks.push({ name, expression, enforced: enforced == null ? null : enforced === 'YES' });
    }
    catalog.coverage.checks = 'loaded';
  } catch {
    catalog.coverage.checks = 'unavailable';
    catalog.complete = false;
    catalog.warnings.push({ area: 'checks', code: 'METADATA_ERROR', message: 'Check constraint metadata is unavailable.' });
  }
  return catalog;
}

const scopedName = name => typeof name === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(name);

async function readRelationshipJoinCatalog(query, activeDatabase, request = {}, revision) {
  const { joinSchema, joinTable } = request;
  if (![activeDatabase, joinSchema, joinTable].every(scopedName)) {
    throw Error('Choose a lower-case schema and table name for the relationship join table.');
  }
  async function table(schema, name, needsForeignKeys) {
    const catalog = await readMetadata(query, schema, revision, name);
    const [observed, duplicate] = catalog.tables;
    const required = ['tables', 'columns', 'indexes', ...(needsForeignKeys ? ['foreignKeys'] : [])];
    if (!observed || duplicate || observed.name !== name || observed.kind !== 'table' ||
        !required.every(area => catalog.coverage[area] === 'loaded')) {
      throw Error('The current connection cannot verify the relationship table ' + schema + '.' + name + '.');
    }
    return catalog;
  }
  const join = await table(joinSchema, joinTable, true);
  const joins = join.tables[0].foreignKeys;
  const endpoints = joins.map(({ referencedSchema, referencedTable }) => [referencedSchema, referencedTable]);
  const endpointNames = endpoints.map(([schema, name]) => schema + '.' + name);
  if (endpoints.length !== 2 || endpoints.some(pair => !pair.every(scopedName)) || new Set(endpointNames).size !== 2 ||
      endpointNames.includes(joinSchema + '.' + joinTable) ||
      ![joinSchema, ...endpoints.map(([schema]) => schema)].includes(activeDatabase)) {
    throw Error('Choose a join table with exactly two distinct foreign-key endpoints and an active schema in the relationship.');
  }
  const targets = [];
  for (const [schema, name] of endpoints) targets.push(await table(schema, name, false));
  const check = await table(joinSchema, joinTable, true);
  if (JSON.stringify(join.tables[0]) !== JSON.stringify(check.tables[0])) {
    throw Error('The join table or its foreign keys changed during inspection. Inspect again.');
  }
  return { activeDatabase, join, targets };
}

async function readForeignKeyTargetCatalog(query, sourceDatabase, request = {}, revision) {
  const { table, foreignKey, targetSchema, targetTable } = request;
  if (![sourceDatabase, table, targetSchema, targetTable].every(scopedName) || targetSchema === sourceDatabase ||
      typeof foreignKey !== 'string' || !foreignKey || foreignKey.length > 64 || foreignKey.includes('\0')) {
    throw Error('Choose an explicit foreign key and lower-case source and target identifiers in different schemas.');
  }
  const readKey = async () => {
    const { rows } = await query('SELECT TABLE_SCHEMA, TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, ORDINAL_POSITION, ' +
      'REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE ' +
      'WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL ' +
      'ORDER BY ORDINAL_POSITION LIMIT 65', [sourceDatabase, table, foreignKey]);
    if (!rows.length || rows.length > 64 || rows.some(([schema, source, key, , , referenceSchema, referenceTable]) =>
      schema !== sourceDatabase || source !== table || key !== foreignKey || referenceSchema !== targetSchema || referenceTable !== targetTable)) {
      throw Error('The selected foreign key no longer proves that exact target table. Refresh the catalog.');
    }
    return rows.map(([, , , name, ordinal, , , referencedColumn]) => ({ name, ordinal: Number(ordinal), referencedColumn }));
  };
  const sourceColumns = await readKey();
  const catalog = await readMetadata(query, targetSchema, revision, targetTable);
  if (catalog.tables.length !== 1 || catalog.tables[0].name !== targetTable || catalog.tables[0].kind !== 'table' ||
      !['tables', 'columns', 'indexes'].every(area => catalog.coverage[area] === 'loaded')) {
    throw Error('The current database connection cannot verify the referenced table and primary key.');
  }
  if (JSON.stringify(sourceColumns) !== JSON.stringify(await readKey())) {
    throw Error('The selected foreign key changed during target metadata inspection. Refresh the catalog.');
  }
  return { sourceDatabase, table, foreignKey, targetSchema, targetTable, sourceColumns, catalog };
}

module.exports = { readMetadata, attachCheckMetadata, readForeignKeyTargetCatalog, readRelationshipJoinCatalog, scopedName, schemaDefaults };
