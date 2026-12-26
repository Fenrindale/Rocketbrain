'use strict';

const { quoteName } = require('./grid-statements');

// The statements of Full-text Search: one SELECT per table, as DataGrip previews and runs them.
// Engines that compare loosely (MySQL, MariaDB, SQLite) get the forms DataGrip shows for them.
// Engines that check types get each column's text form, so a word never breaks the statement.

const MODES = ['contains', 'startsWith', 'endsWith', 'matches', 'likePattern'];
const MODE_LABELS = { contains: 'Contains', startsWith: 'Starts with', endsWith: 'Ends with', matches: 'Matches', likePattern: 'LIKE pattern' };
const COLUMNS = ['text', 'index', 'numeric', 'all'];
const COLUMN_LABELS = { text: 'Text columns', index: 'Only columns with full-text search indexes', numeric: 'Numeric columns', all: 'All columns' };
const LOOSE = new Set(['mysql', 'mariadb', 'sqlite']);

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu;
const numeric = /^(?:tinyint|smallint|mediumint|int|integer|bigint|int2|int4|int8|serial|smallserial|bigserial|decimal|dec|numeric|number|float|float4|float8|double|real|money|smallmoney|unsigned big int|uint\d*|int\d+|decfloat)\b/u;
const shapes = /^(?:geometry|point|linestring|polygon|multipoint|multilinestring|multipolygon|geometrycollection|geography)\b/u;
const texts = /^(?:char|character|varchar|varchar2|nvarchar|nvarchar2|nchar|text|tinytext|mediumtext|longtext|ntext|clob|nclob|string|fixedstring|citext|name|bpchar|enum|set|json|jsonb|xml|bit|varbit|year|long varchar|character varying|national)\b/u;
const binaries = /^(?:blob|tinyblob|mediumblob|longblob|binary|varbinary|bytea|image|raw|long raw|long varbinary)\b/u;

// What a column is compared with: a number, LIKE, a string literal, the text of a shape, or nothing.
function fullTextUse(dialect, type) {
	const plain = String(type ?? '').trim().toLowerCase().replace(/\s*\(.*$/su, '').replace(/\s+unsigned$/u, '').replace(/\s+/gu, ' ');
	if (numeric.test(plain)) return 'number';
	if (shapes.test(plain)) return dialect === 'mysql' || dialect === 'mariadb' || dialect === 'postgresql' ? 'shape' : 'skip';
	if (dialect === 'sqlite') {
		// As DataGrip reads SQLite's declared types: dates are text, booleans, timestamps and untyped columns are compared whole.
		if (!plain || /^(?:bool|boolean|timestamp)\b/u.test(plain)) return 'equal';
		return 'like';
	}
	if (texts.test(plain)) return 'like';
	if (binaries.test(plain)) return LOOSE.has(dialect) ? 'like' : 'skip';
	// Dates are searched as text; MariaDB compares its time columns whole.
	if (/^(?:date|datetime|datetime2|smalldatetime|datetimeoffset|timestamp|timestamptz)\b/u.test(plain)) return 'like';
	return 'equal';
}

const reserved = new Set(('add all alter and any as asc between by case check constraint create cross current default delete desc distinct drop else end exists ' +
	'false for foreign from full group having in inner insert into is join left like limit natural not null of on or order outer primary references ' +
	'right select set table then to true union unique update using values when where with').split(' '));
// MySQL reserves more words than the others.
const mysqlReserved = new Set('key keys index column interval range read rank row rows div mod regexp rlike xor offset condition groups'.split(' '));

// These change the letters of a name without quotes to small or to capital ones.
const FOLDS = new Set(['postgresql', 'cockroach', 'oracle', 'h2', 'hsqldb', 'derby', 'firebird']);

// A name is quoted only when it has to be.
function fullTextName(dialect, name) {
	const text = String(name);
	if (FOLDS.has(dialect)) return quoteName(text, dialect);
	const mysql = dialect === 'mysql' || dialect === 'mariadb';
	if (/^[A-Za-z_][A-Za-z0-9_$]*$/u.test(text) && !reserved.has(text.toLowerCase()) && !(mysql && mysqlReserved.has(text.toLowerCase()))) return text;
	if (dialect === 'mysql' || dialect === 'mariadb') return `\`${text.replaceAll('`', '``')}\``;
	// ClickHouse reads a backslash in a name as it does in a text.
	if (dialect === 'clickhouse') return `\`${text.replaceAll('\\', '\\\\').replaceAll('`', '``')}\``;
	if (dialect === 'sqlserver') return `[${text.replaceAll(']', ']]')}]`;
	return `"${text.replaceAll('"', '""')}"`;
}

function fullTextLiteral(dialect, text) {
	let value = String(text).replaceAll("'", "''");
	// MySQL reads backslashes in strings as escapes; the text is meant as typed.
	if (dialect === 'mysql' || dialect === 'mariadb' || dialect === 'clickhouse') value = value.replaceAll('\\', '\\\\');
	return `'${value}'`;
}

// The column as text, where the engine wants text on the left of LIKE.
function asText(dialect, column) {
	if (dialect === 'postgresql' || dialect === 'cockroach') return `${column}::text`;
	if (dialect === 'sqlserver') return `CAST(${column} AS NVARCHAR(MAX))`;
	if (dialect === 'oracle') return `TO_CHAR(${column})`;
	if (dialect === 'clickhouse') return `toString(${column})`;
	return `CAST(${column} AS VARCHAR(4000))`;
}

function pattern(mode, text) {
	return mode === 'contains' ? `%${text}%` : mode === 'startsWith' ? `${text}%` : mode === 'endsWith' ? `%${text}` : text;
}

function tableName(dialect, table) {
	const name = fullTextName(dialect, table.name);
	// DataGrip leaves SQLite's main schema out and names the schema elsewhere.
	if (!table.schema || (dialect === 'sqlite' && table.schema === 'main')) return name;
	return `${fullTextName(dialect, table.schema)}.${name}`;
}

function limited(dialect, select, from, where, limit) {
	if (dialect === 'sqlserver') return `SELECT TOP ${limit} ${select}\nFROM ${from}\nWHERE ${where};`;
	if (dialect === 'oracle' || dialect === 'derby' || dialect === 'firebird') return `SELECT ${select}\nFROM ${from}\nWHERE ${where}\nFETCH FIRST ${limit} ROWS ONLY;`;
	return `SELECT ${select}\nFROM ${from}\nWHERE ${where}\nLIMIT ${limit};`;
}

// The conditions of one table, in the order of its columns.
function fullTextConditions(dialect, table, { text, mode = 'contains', columns = 'all' }) {
	const loose = LOOSE.has(dialect), number = NUMBER.test(String(text).trim());
	if (columns === 'index') {
		if (dialect === 'sqlite') return table.fullText ? table.columns.map(column => `${fullTextName(dialect, column.name)} MATCH ${fullTextLiteral(dialect, text)}`) : [];
		if (dialect === 'mysql' || dialect === 'mariadb') {
			return (table.fullTextIndexes ?? []).filter(list => list.length).map(list => `MATCH (${list.map(name => fullTextName(dialect, name)).join(', ')}) AGAINST (${fullTextLiteral(dialect, text)} IN NATURAL LANGUAGE MODE)`);
		}
		return [];
	}
	const conditions = [];
	for (const column of table.columns) {
		const use = fullTextUse(dialect, column.type), name = fullTextName(dialect, column.name);
		if (use === 'number') { if (columns !== 'text' && number) conditions.push(`${name} = ${String(text).trim()}`); continue; }
		if (columns === 'numeric' || use === 'skip') continue;
		const like = fullTextLiteral(dialect, pattern(mode, text));
		if (use === 'shape') conditions.push(`ST_AsText(${name}) LIKE ${like}`);
		else if (use === 'like') conditions.push(`${loose || texts.test(String(column.type).toLowerCase()) ? name : asText(dialect, name)} LIKE ${like}`);
		else conditions.push(`${loose ? name : asText(dialect, name)} = ${fullTextLiteral(dialect, text)}`);
	}
	return conditions;
}

// One statement per table that has something to compare. where is the condition alone, for the table's filter.
function fullTextStatements({ dialect, tables, text, mode = 'contains', columns = 'all', limit = 10 }) {
	const statements = [];
	for (const table of tables) {
		const conditions = fullTextConditions(dialect, table, { text, mode, columns });
		if (!conditions.length) continue;
		const where = conditions.join('\nOR ');
		statements.push({ table, where: conditions.join(' OR '), sql: limited(dialect, 't.*', `${tableName(dialect, table)} t`, where, limit) });
	}
	return statements;
}

function fullTextProblem({ text, limit }) {
	if (!String(text ?? '').length) return 'Enter the text to search for.';
	if (!Number.isInteger(limit) || limit < 1 || limit > 100000) return 'The number of matches must be between 1 and 100000.';
	return undefined;
}

module.exports = { MODES, MODE_LABELS, COLUMNS, COLUMN_LABELS, fullTextUse, fullTextName, fullTextLiteral, fullTextConditions, fullTextStatements, fullTextProblem };
