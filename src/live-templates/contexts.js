'use strict';

// The kinds of places a live template can be used at, as the tree of "Applicable in" shows them, and which of them an open file
// has at its caret. A place answers the language and everything that fits there: "java", "java.statement".

const { scopeAt } = require('./java-scope');

const leaf = (id, label) => ({ id, label }), off = label => ({ label, off: true });
/** A language with the places Rocketbrain can't tell apart from one another: they only go with the whole of it. */
const whole = (id, label, ...parts) => ({ id, label, children: [...parts.map(off), off('Other')] });
const JAVA = { id: 'java', label: 'Java', children: [leaf('java.else', '\'else\' position'), leaf('java.comment', 'Comment'), leaf('java.consumer', 'Consumer function'), leaf('java.declaration', 'Declaration'),
  leaf('java.main.compact', 'Declaration inside a compact source file'), leaf('java.main.instance', 'Declaration inside a normal class with instance \'main\' method'), leaf('java.main', 'Declaration inside a normal class without instance \'main\' method'),
  leaf('java.expression', 'Expression'), leaf('java.statement', 'Statement'), leaf('java.io', 'Statement with available java.lang.IO'), off('Statement with available StructuredTaskScope with static factory methods'), leaf('java.string', 'String'),
  off('Type-matching completion'), leaf('java.other', 'Other')] };
const script = (id, label) => whole(id, label, 'Class/Interface', 'Dot property access', 'Expression', 'JSX HTML', 'Statement', 'Top level statement');
const XML = whole('xml', 'XML', 'XML tag', 'XML text', 'XSL Text'), HTML = whole('html', 'HTML', 'HTML Text'), JSON = whole('json', 'JSON', 'JSON property keys', 'JSON string values');

// The engines DataGrip lists. Those Rocketbrain can work with have the name it knows them by.
const DIALECTS = ['Actian Zen', 'Amazon Athena', 'Amazon Aurora MySQL', 'Amazon DynamoDB', 'Amazon Redshift', 'Amazon Timestream', 'Apache Cassandra', 'Apache Derby', 'Apache Drill Server', 'Apache Hive', 'Apache Ignite', 'Apache Impala', 'Apache Phoenix', 'Apache Spark',
  'Azure SQL Database', 'Azure Synapse Analytics', 'ClickHouse', 'CockroachDB', 'Couchbase Analytics', 'Couchbase Server', 'CrateDB', 'Databricks', 'Denodo', 'DuckDB', 'Elasticsearch', 'Exasol', 'FileMaker', 'Firebird', 'FrontBase', 'GBase', 'gitbase',
  'Google BigQuery', 'Google Cloud Spanner', 'Greenplum', 'H2', 'HSQLDB', 'IBM Db2', 'IBM Db2 iSeries', 'IBM Db2 LUW', 'IBM Db2 z/OS', 'IBM Informix', 'IBM Netezza', 'InfluxDB', 'Ingres Database', 'InterSystems IRIS', 'IoTDB', 'kdb', 'MariaDB', 'Microsoft Access',
  'Microsoft SQL Server', 'Microsoft SQL Server LocalDB', 'MonetDB', 'MongoDB', 'MySQL', 'OceanBase', 'OpenEdge', 'Oracle', 'Oracle NetSuite', 'PostgreSQL', 'Presto', 'Redis', 'Salesforce', 'SAP HANA', 'SAP SQL Anywhere', 'SingleStore', 'Snowflake', 'Sql92', 'SQLite',
  'Sybase ASE', 'Teradata Vantage', 'TiDB', 'TmaxTibero', 'Trino', 'Vertica', 'Vitess', 'YugabyteDB'];
const NAMES = { __proto__: null, mysql: 'MySQL', mariadb: 'MariaDB', sqlite: 'SQLite', postgres: 'PostgreSQL', postgresql: 'PostgreSQL', duckdb: 'DuckDB', h2: 'H2', hsqldb: 'HSQLDB', derby: 'Apache Derby', oracle: 'Oracle', sqlserver: 'Microsoft SQL Server', mssql: 'Microsoft SQL Server',
  db2: 'IBM Db2', redshift: 'Amazon Redshift', dynamodb: 'Amazon DynamoDB', clickhouse: 'ClickHouse', snowflake: 'Snowflake', cockroachdb: 'CockroachDB', bigquery: 'Google BigQuery', generic: 'Sql92' };
const engines = id => DIALECTS.map(name => leaf(`${id}:${name}`, name));
const inOrder = (list, ...more) => [...list, ...more].sort((a, b) => a.label.toLowerCase() < b.label.toLowerCase() ? -1 : 1);
const SQL = { id: 'sql.any', label: 'SQL', children: [{ id: 'sql.all', label: 'All dialects', children: [
  { id: 'sql', label: 'Any SQL Code', children: [...inOrder(engines('sql'), { id: 'sql.statement', label: 'Any SQL Statement', children: [...inOrder(engines('sql.statement'), { id: 'sql.query', label: 'Any SQL Query', children: [...engines('sql.query'), off('Other')] }), off('Other')] }), off('Other')] }, off('Other')] }, off('Other')] };

const contextTrees = {
  java: [whole('css', 'CSS', 'Declaration block', 'Property value', 'Ruleset list'), off('General .json file'), leaf('yaml', 'General .yaml file'), whole('groovy', 'Groovy', 'Declaration', 'Expression', 'Statement'), HTML,
    { label: 'HTTP Client environment file', off: true, children: ['Auth configurations object', 'Environment', 'Object for environments', 'Private environment', 'Public environment', 'Other'].map(off) },
    whole('http', 'HTTP Request', 'HTTP Request Authorization header', 'HTTP Request headers', 'HTTP Request response handler path'), JAVA, script('javascript', 'JavaScript'), JSON,
    whole('kotlin', 'Kotlin', 'Class', 'Comment', 'Expression', 'Object declaration', 'Statement', 'Top-level'), leaf('markdown', 'Markdown'), leaf('maven', 'Maven'), off('OpenAPI/Swagger [.json]'), off('OpenAPI/Swagger [.yaml]'), leaf('properties', 'Properties files'), leaf('shell', 'Shell script'),
    script('typescript', 'TypeScript'), XML, leaf('other', 'Other')],
  database: [HTML, JSON, leaf('markdown', 'Markdown'), SQL, XML, leaf('other', 'Other')],
};

const LANGUAGES = { __proto__: null, java: 'java', sql: 'sql', 'rocketbrain-sqlite': 'sql', 'duckdb-sql': 'sql', 'rocketbrain-jdbc': 'sql', json: 'json', jsonc: 'json', markdown: 'markdown', xml: 'xml', xsl: 'xml', html: 'html', css: 'css', scss: 'css', less: 'css', properties: 'properties', ini: 'properties',
  yaml: 'yaml', dockercompose: 'yaml', shellscript: 'shell', javascript: 'javascript', javascriptreact: 'javascript', typescript: 'typescript', typescriptreact: 'typescript', groovy: 'groovy', kotlin: 'kotlin', http: 'http' };
const familyOf = languageId => LANGUAGES[languageId] ?? 'other';

// ----- SQL

/** The code before a place, without texts and comments: its words and signs since the last statement ended. */
function sqlBefore(text, offset) {
  const token = /\s+|--[^\n]*|#[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|\\.|[^'\\])*(?:'|$)|"(?:""|[^"])*(?:"|$)|`(?:``|[^`])*(?:`|$)|\$([\p{L}_]*)\$[\s\S]*?(?:\$\1\$|$)|[\p{L}_][\p{L}\p{N}_$]*|\d[\p{N}.eE]*|./gsuy;
  let words = [], hidden = false;
  while (token.lastIndex < offset) {
    const match = token.exec(text); if (!match) break; const [value] = match, end = token.lastIndex;
    if (end > offset || end === offset && /^(?:--|#)/u.test(value)) { hidden = /^(?:--|#|\/\*|'|"|`|\$.)/u.test(value); break; }
    if (end === offset && (/^\/\*/u.test(value) && !value.endsWith('*/') || /^['"`]/u.test(value) && (value.length < 2 || !value.endsWith(value[0])))) { hidden = true; break; }
    if (/^(?:\s|--|#|\/\*)/u.test(value)) continue;
    if (value === ';') words = []; else words.push(value.toLowerCase());
  }
  return { words, hidden };
}
const STARTS = new Set(['begin', 'then', 'else', 'do', 'loop', 'go']), QUERIES = new Set(['as', 'union', 'except', 'intersect', 'minus', 'explain', 'analyze', 'for']);
function sqlContexts(text, offset, dialect) {
  const { words, hidden } = sqlBefore(text, offset), contexts = new Set(), last = words.at(-1), before = words.at(-2), names = ['', ...NAMES[dialect] ? [`:${NAMES[dialect]}`] : []];
  if (hidden) return contexts;
  const add = id => names.forEach(name => contexts.add(id + name)); add('sql');
  const isStart = !words.length || STARTS.has(last);
  if (isStart) add('sql.statement');
  if (isStart || QUERIES.has(last) || ['all', 'distinct'].includes(last) && ['union', 'except', 'intersect'].includes(before) || last === '(' && [undefined, 'from', 'join', 'in', 'exists', 'any', 'all', 'some', 'as', '=', '<', '>', ',', '(', 'lateral', 'using'].includes(before)
    || last === ')' && (words[0] === 'insert' && !words.includes('values') || words[0] === 'with')) add('sql.query');
  return contexts;
}

/** Everything that fits at a place of a file. file: { languageId, name, text, offset, release, dialect }. */
function placeAt({ languageId, name = '', text, offset, release, dialect }) {
  const family = familyOf(languageId);
  if (family === 'java') { const scope = scopeAt(text, offset, { release }); return { family, scope, contexts: new Set(['java', ...scope.contexts.size ? scope.contexts : ['java.other']]) }; }
  if (family === 'sql') return { family, contexts: sqlContexts(text, offset, dialect) };
  return { family, contexts: new Set([family, ...name === 'pom.xml' ? ['maven'] : []]) };
}
const fitsPlace = (template, contexts) => template.contexts.some(id => contexts.has(id)) || contexts.has('sql') && template.contexts.some(id => id === 'sql.any' || id === 'sql.all');

module.exports = { contextTrees, familyOf, fitsPlace, placeAt, sqlContexts };
