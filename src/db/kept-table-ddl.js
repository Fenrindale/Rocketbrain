'use strict';

// The definition of a table out of what was read of its schema, for the time without a connection. The catalog of db/metadata.js has the columns,
// keys, indexes and checks. This writes them as the server would in SHOW CREATE TABLE, and db/mysql-ddl.js lays that out as it does with the server's
// own text. Where the catalog is known to miss a part of the table, such as the expression of a generated column, there is no text here and the
// server has to be asked.

const { tableDdl } = require('./mysql-ddl');

/** What the DDL editor says of a definition that did not come from the server. */
const LAST_READ = '-- from the last read; Refresh asks the server, also for partitions and storage options\n';
const UNESCAPED = { 0: '\0', n: '\n', r: '\r', Z: '\x1a' };
/** The table has something that the catalog does not tell. */
const untold = () => { throw Error('The definition is not known without the server.'); };

const name = value => typeof value === 'string' && value !== '' ? `\`${value.replaceAll('`', '``')}\`` : untold();
const isSequence = table => ['next_not_cached_value', 'minimum_value', 'maximum_value', 'start_value'].every((column, at) => table.columns[at]?.name === column);
const isBefore = (version, ...wanted) => { const parts = /(\d+)\.(\d+)\.(\d+)/u.exec(String(version ?? '').replace(/^5\.5\.5-/u, ''))?.slice(1).map(Number) ?? []; for (const [at, number] of wanted.entries()) if (parts[at] !== number) return !(parts[at] > number); return false; };

/** How the server of a catalog writes its values. */
function rulesOf({ dialect, serverVersion, sqlMode = [] }) {
  if (!/\d+\.\d+\.\d+/u.test(serverVersion)) untold();
  const isMaria = dialect === 'mariadb', modes = sqlMode.map(mode => String(mode).toUpperCase()), isPlain = modes.includes('NO_BACKSLASH_ESCAPES');
  // The text of the server is not read under these modes either (managed-table-definition.js).
  if (modes.some(mode => ['ORACLE', 'ANSI', 'ANSI_QUOTES'].includes(mode))) untold();
  return { isMaria, mode: modes.join(','),
    // MariaDB gives a default as the text of an expression since 10.2.7. All others give the bare value.
    hasTextDefaults: isMaria && !isBefore(serverVersion, 10, 2, 7), hasChecks: !isBefore(serverVersion, ...isMaria ? [10, 2, 1] : [8, 0, 16]),
    literal(value) {
      const text = String(value);
      if (isPlain) return text.includes('\\') ? untold() : `'${text.replaceAll("'", "''")}'`;
      return `'${text.replace(/[\\\0\n\r']/gu, one => ({ '\\': '\\\\', '\0': '\\0', '\n': '\\n', '\r': '\\r', "'": "''" })[one])}'`;
    },
    /** An expression as information_schema has it. MySQL 8 escapes its text once more, as that of a string. */
    expression(value) {
      if (typeof value !== 'string' || !value.trim()) untold();
      if (isMaria || !value.includes('\\')) return value;
      return isBefore(serverVersion, 8) ? untold() : value.replace(/\\(.)/gsu, (_, one) => UNESCAPED[one] ?? one);
    } };
}

function columnLine(column, rules, checks) {
  const { type, defaultValue } = column, words = [name(column.name), typeof type === 'string' && type ? type : untold()];
  if (column.charset) words.push(`CHARACTER SET ${column.charset}`);
  if (column.collation) words.push(`COLLATE ${column.collation}`);
  // MySQL keeps the reference system of a spatial column where the catalog does not look.
  if (!rules.isMaria && /^(?:geometry|point|linestring|polygon|multi\w+|geom\w*collection)\b/iu.test(type)) untold();
  let rest = ` ${column.extra ?? ''} `; const take = pattern => { const found = pattern.exec(rest); if (found) rest = rest.replace(found[0], ' '); return found; };
  const isExpression = take(/ DEFAULT_GENERATED /iu), generated = take(/ (VIRTUAL|STORED|PERSISTENT)(?: GENERATED)? /iu), onUpdate = take(/ on update (\w+(?:\(\d*\))?) /iu), counted = take(/ auto_increment /iu), hidden = take(/ INVISIBLE /iu);
  if (rest.trim()) untold();
  if (generated) words.push(`GENERATED ALWAYS AS (${rules.expression(column.generationExpression)}) ${generated[1].toUpperCase() === 'VIRTUAL' ? 'VIRTUAL' : 'STORED'}`);
  words.push(column.nullable ? 'NULL' : 'NOT NULL');
  if (!generated && defaultValue !== null && defaultValue !== undefined) {
    const isNow = /^(?:timestamp|datetime)/iu.test(type) && /^current_timestamp(?:\(\d*\))?$/iu.test(defaultValue);
    if (rules.hasTextDefaults || isNow) words.push(`DEFAULT ${defaultValue}`);
    else if (isExpression) words.push(`DEFAULT (${rules.expression(defaultValue)})`);
    // The bytes of a binary column may have no text, and MariaDB and MySQL write them in different ways.
    else if (/binary|blob/iu.test(type)) untold();
    else words.push(`DEFAULT ${/^bit/iu.test(type) ? String(defaultValue) : rules.literal(defaultValue)}`);
  }
  if (onUpdate) words.push(`ON UPDATE ${onUpdate[1]}`);
  if (counted) words.push('AUTO_INCREMENT');
  if (hidden) words.push('INVISIBLE');
  if (column.comment) words.push(`COMMENT ${rules.literal(column.comment)}`);
  for (const { expression } of checks) words.push(`CHECK (${rules.expression(expression)})`);
  return words.join(' ');
}
function indexLine(index) {
  const isSpatial = index.type === 'SPATIAL';
  // An index over an expression has no column there.
  const columns = index.columns.map(({ name: column, prefixLength, collation }) => name(column) + (prefixLength && !isSpatial ? `(${prefixLength})` : '') + (collation === 'D' ? ' DESC' : ''));
  if (!columns.length) untold();
  if (index.primaryKey) return `PRIMARY KEY (${columns.join(',')})`;
  return `${['FULLTEXT', 'SPATIAL'].includes(index.type) ? `${index.type} ` : index.unique ? 'UNIQUE ' : ''}KEY ${name(index.name)} (${columns.join(',')})`;
}
function linkLine(link, schema) {
  if (!link.onUpdate || !link.onDelete) untold();
  const target = (link.referencedSchema && link.referencedSchema !== schema ? `${name(link.referencedSchema)}.` : '') + name(link.referencedTable);
  return `CONSTRAINT ${name(link.name)} FOREIGN KEY (${link.columns.map(column => name(column.name)).join(',')}) REFERENCES ${target} (${link.columns.map(column => name(column.referencedColumn)).join(',')}) ON DELETE ${link.onDelete} ON UPDATE ${link.onUpdate}`;
}

/** SHOW CREATE TABLE of a table of a catalog. Throws where a part is missing. */
function createStatement(catalog, table, rules) {
  const { coverage = {} } = catalog, { columns = [], indexes = [], foreignKeys = [], checks = [], options } = table;
  if (['columns', 'indexes', 'foreignKeys'].some(area => coverage[area] !== 'loaded') || rules.hasChecks && coverage.checks !== 'loaded') untold();
  if (!columns.length || table.unread || table.virtual || table.incompleteDefinition || !table.engine || table.type === 'SEQUENCE' || isSequence(table)) untold();
  // The parts of a divided table are not read. Everything else stands in the options as name=value.
  const more = String(options ?? '').split(/\s+/u).filter(Boolean); if (more.some(option => !/^[`\w]+=[\w'"-]+$/u.test(option))) untold();
  // MariaDB names the check of a column after the column.
  const isOwn = check => rules.isMaria && columns.some(column => column.name === check.name);
  const lines = [...columns.map(column => columnLine(column, rules, checks.filter(check => isOwn(check) && check.name === column.name))), ...indexes.map(indexLine), ...foreignKeys.map(link => linkLine(link, catalog.database)),
    ...checks.filter(check => !isOwn(check)).map(check => `CONSTRAINT ${name(check.name)} CHECK (${rules.expression(check.expression)})${check.enforced === false ? ' NOT ENFORCED' : ''}`)];
  const { collation } = table, end = [`ENGINE=${table.engine}`, collation && `DEFAULT CHARSET=${collation.split('_')[0]} COLLATE=${collation}`, ...more.map(option => option.replace(/^`(\w+)`/u, '$1')), table.comment && `COMMENT=${rules.literal(table.comment)}`, table.type === 'SYSTEM VERSIONED' && 'WITH SYSTEM VERSIONING'];
  return `CREATE TABLE ${name(table.name)} (\n${lines.map(line => `  ${line}`).join(',\n')}\n) ${end.filter(Boolean).join(' ')}`;
}

/**
 * The definition of a table as the DDL editor shows it: { text, statement }, with SHOW CREATE TABLE in `statement`. Undefined where the catalog has no table of this name or is known to
 * miss a part of it. What it does not even know to miss, as partitions and the options of an index, is left out: whoever shows the text in an editor says so with LAST_READ. `given` are
 * options of tableDdl(): prefix, only, heading. A catalog without the `collation` of its schema has the one of the table written.
 */
function keptTableDdl(catalog, table, given = {}) {
  const found = catalog?.tables?.find(({ name: own }) => own === table); if (!found) return undefined;
  try {
    const rules = rulesOf(catalog), statement = createStatement(catalog, found, rules);
    // A character set without its default here is written as the collation, which says the same.
    const collations = Object.fromEntries([found, ...found.columns].map(({ collation }) => [collation?.split('_')[0], '']));
    const facts = { engine: catalog.engine ?? 'InnoDB', collation: catalog.collation ?? 'unknown', collations, mode: rules.mode, options: found.options ?? '' };
    return { text: tableDdl(statement, { ...given, dialect: catalog.dialect, facts }), statement };
  } catch { return undefined; }
}

module.exports = { keptTableDdl, LAST_READ };
