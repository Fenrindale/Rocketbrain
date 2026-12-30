'use strict';

// The SQL dialect of a file, kept as DataGrip 2026.3 keeps it in .idea/sqldialects.xml (docs/desktop-04070-change-dialect.md):
// <component name="SqlDialectMappings"> with one <file url="file://$PROJECT_DIR$/<path>" dialect="<id>" /> line per file.

// "Change SQL Dialect" in DataGrip 2026.3 lists these names in this order. The ids are the language ids the dialect modules of
// DataGrip 2026.3 declare; the original wrote "SQLite" for intent.sql and observe.sql.
const SQL_DIALECTS = Object.freeze([
  ['Amazon DynamoDB', 'Dynamo'], ['Amazon Redshift', 'Redshift'], ['Apache Cassandra', 'CassandraQL'], ['Apache Derby', 'Derby'],
  ['Apache Hive', 'HiveQL'], ['Apache Spark', 'SparkSQL'], ['Azure SQL Database', 'AZURE'], ['ClickHouse', 'ClickHouse'],
  ['CockroachDB', 'Cockroach'], ['Couchbase Server', 'CouchbaseQuery'], ['Databricks', 'Databricks'], ['DuckDB', 'DuckDB'],
  ['Exasol', 'Exasol'], ['Generic SQL', 'GenericSQL'], ['Google BigQuery', 'BigQuery'], ['Greenplum', 'Greenplum'], ['H2', 'H2'],
  ['HSQLDB', 'HSQLDB'], ['IBM Db2 iSeries', 'DB2_IS'], ['IBM Db2 LUW', 'DB2'], ['IBM Db2 z/OS', 'DB2_ZOS'], ['MariaDB', 'MariaDB'],
  ['Microsoft SQL Server', 'TSQL'], ['MongoDB', 'MongoDB'], ['MySQL', 'MySQL'], ['Oracle', 'Oracle'], ['Oracle NetSuite', 'NetSuite'],
  ['Oracle SQL*Plus', 'OracleSqlPlus'], ['PostgreSQL', 'PostgreSQL'], ['Redis', 'Redis'], ['Snowflake', 'Snowflake'], ['SQL2016', 'SQL92'],
  ['SQLite', 'SQLite'], ['Sybase ASE', 'Sybase'], ['Vertica', 'Vertica']
].map(([name, id]) => Object.freeze({ name, id })));
// A file without a line has no dialect of its own; DataGrip named it Generic SQL in the row "Change Dialect (Generic SQL) to…".
const DEFAULT_DIALECT = 'Generic SQL';
const PROJECT_DIR = 'file://$PROJECT_DIR$/';
const COMPONENT = 'SqlDialectMappings';

const byId = new Map(SQL_DIALECTS.map(item => [item.id, item]));
const dialectName = id => byId.get(id)?.name;

const unescape = value => value.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]);
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fileLine = /^([ \t]*)<file\s+url="([^"]*)"\s+dialect="([^"]*)"\s*\/>[ \t]*$/;

/** The relative path of a file under the project folder as the mapping writes it, or undefined outside it. */
function mappingPath(projectRoot, file, path = require('node:path')) {
  const relative = path.relative(projectRoot, file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  return relative.split(path.sep).join('/');
}

/** The dialect ids of the files the text names, by path under $PROJECT_DIR$. Other lines are left alone. */
function readDialectMappings(text) {
  const mappings = new Map();
  if (typeof text !== 'string' || text.length > 1024 * 1024) return mappings;
  const start = text.indexOf(`<component name="${COMPONENT}">`), end = start < 0 ? -1 : text.indexOf('</component>', start);
  if (end < 0) return mappings;
  for (const line of text.slice(start, end).split(/\r?\n/)) {
    const found = fileLine.exec(line);
    if (!found) continue;
    if (found[2] === 'PROJECT') { mappings.projectWide = unescape(found[3]); continue; }
    if (!found[2].startsWith(PROJECT_DIR)) continue;
    const relative = unescape(found[2].slice(PROJECT_DIR.length)), id = unescape(found[3]);
    if (relative && !relative.split('/').includes('..') && id) mappings.set(relative, id);
  }
  return mappings;
}

/**
 * The text with the file's line set to the dialect. The line keeps its place when it is there; a new line goes in path order among
 * the file lines, as the original kept intent.sql before observe.sql. Without a file, the text is the one the original wrote.
 */
function writeDialectMapping(text, relative, id) {
  if (typeof relative !== 'string' || !relative || relative.split('/').includes('..') || !byId.has(id)) throw Error('Choose a file of the project and a dialect.');
  const url = PROJECT_DIR + relative, line = indent => `${indent}<file url="${escape(url)}" dialect="${escape(id)}" />`;
  if (typeof text !== 'string' || !text.trim()) {
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<project version="4">', `  <component name="${COMPONENT}">`, line('    '), '  </component>', '</project>', ''].join('\n');
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n', lines = text.split(/\r?\n/);
  const empty = lines.findIndex(item => /^<component name="SqlDialectMappings"\s*\/>$/.test(item.trim()));
  if (empty >= 0) {
    const indent = /^([ \t]*)/.exec(lines[empty])[1];
    lines.splice(empty, 1, `${indent}<component name="${COMPONENT}">`, line(indent + '  '), `${indent}</component>`);
    return lines.join(eol);
  }
  const open = lines.findIndex(item => item.trim() === `<component name="${COMPONENT}">`);
  if (open < 0) {
    const close = lines.findIndex(item => item.trim() === '</project>');
    if (close < 0) throw Error('The SQL dialect file of the project is not one Rocketbrain can change.');
    lines.splice(close, 0, `  <component name="${COMPONENT}">`, line('    '), '  </component>');
    return lines.join(eol);
  }
  const close = lines.findIndex((item, index) => index > open && item.trim() === '</component>');
  if (close < 0) throw Error('The SQL dialect file of the project is not one Rocketbrain can change.');
  let after = open;
  for (let index = open + 1; index < close; index++) {
    const found = fileLine.exec(lines[index]);
    if (!found) continue;
    if (unescape(found[2]) === url) { lines[index] = line(found[1]); return lines.join(eol); }
    if (found[2].startsWith(PROJECT_DIR) && unescape(found[2]) < url) after = index;
  }
  const indent = /^([ \t]*)/.exec(lines[open])[1] + '  ';
  lines.splice(after + 1, 0, line(indent));
  return lines.join(eol);
}

// Settings replaces the full set. Only rewrite a layout whose entire mapping component we understand.
// Keep the other components byte-for-byte, even when the final dialect is cleared.
function editableMappings(text) {
  const invalid = () => { throw Error('Check the format and dialects in .idea/sqldialects.xml.'); };
  const eol = text?.includes('\r\n') ? '\r\n' : '\n';
  const body = text ?? '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n</project>\n';
  if (Buffer.byteLength(body) > 1048576 || /<!(?:DOCTYPE|ENTITY|\[CDATA|--)|\uFFFD/i.test(body) || body.split(eol).some(line => /[\r\n]/.test(line))) invalid();
  const lines = body.split(eol), end = lines.findIndex(line => line.trim() === '</project>');
  const header = lines[0].replace(/^\uFEFF/, '').trim(), top = header === '<?xml version="1.0" encoding="UTF-8"?>' ? 1 : 0;
  if (end <= top || lines[top].replace(/^\uFEFF/, '').trim() !== '<project version="4">' || lines.slice(end + 1).some(s => s.trim())) invalid();
  const files = new Map();
  let start = end, count = 0, project;
  const mentions = body.match(/<component\b[^>]*?\bname\s*=\s*["']SqlDialectMappings["']/g)?.length ?? 0;
  for (let i = top + 1; i < end; i++) {
    const line = lines[i].trim();
    if (!/^<component name="SqlDialectMappings"(?:\s*\/)?>$/.test(line)) continue;
    if (start !== end) invalid();
    start = i;
    if (!line.endsWith('/>')) {
      while (++i < end && lines[i].trim() !== '</component>') {
        if (!lines[i].trim()) continue;
        const row = fileLine.exec(lines[i]);
        if (!row || !byId.has(row[3]) || /&(?!amp;|lt;|gt;|quot;|apos;)|[<>]/.test(row[2])) invalid();
        if (row[2] === 'PROJECT') {
          if (project) invalid();
          project = row[3];
        } else {
          if (!row[2].startsWith(PROJECT_DIR)) invalid();
          const relative = unescape(row[2].slice(PROJECT_DIR.length));
          if (files.has(relative) || files.size >= 2000) invalid();
          files.set(relative, row[3]);
        }
      }
      if (i >= end) invalid();
    }
    count = i + 1 - start;
  }
  if (mentions !== Number(count !== 0)) invalid();
  function write(next, whole) {
    const entries = [...next].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    const rows = entries.map(([name, id]) => `    <file url="${escape(PROJECT_DIR + name)}" dialect="${id}" />`);
    if (whole) rows.push(`    <file url="PROJECT" dialect="${whole}" />`);
    if (!rows.length && !lines.slice(top + 1, start).concat(lines.slice(start + count, end)).some(line => line.trim())) return undefined;
    const section = rows.length ? [`  <component name="${COMPONENT}">`, ...rows, '  </component>'] : [];
    const result = [...lines.slice(0, start), ...section, ...lines.slice(start + count)].join(eol);
    if (Buffer.byteLength(result) > 1048576) invalid();
    return result;
  }
  return { files, project, write };
}

module.exports = { SQL_DIALECTS, DEFAULT_DIALECT, dialectName, mappingPath, readDialectMappings, writeDialectMapping, editableMappings };
