'use strict';

// New Scratch File: the languages IntelliJ IDEA and DataGrip 2026.3 list (orig-idea and orig-dg/new-0292) and the names scratch.txt,
// scratch_1.txt, … A language without an extension here has no file type in Rocketbrain, so its row is disabled.
const { tellCreated } = require('./made-files');
const row = (label, extension, icon = 'file') => ({ label, extension, icon });
const ignored = (name, language) => row(`${name} (${language})`, undefined, 'circle-slash');
const database = (label, extension = 'sql') => row(label, extension, 'database/blue');
const JAVA_LANGUAGES = Object.freeze([
  row('Plain text', 'txt'), ignored('.dockerignore', 'DockerIgnore'), ignored('.gitignore', 'GitIgnore'), ignored('.ignore', 'IgnoreLang'),
  row('ActionScript', undefined, 'file-code/amber'), row('AnalysisIgnore', undefined, 'circle-slash'), row('AspectJ (*.aj)'), row('C# (*.cs)', 'cs'), row('Cookie', undefined, 'globe/blue'),
  row('CSS', 'css', 'symbol-color/blue'), row('DTD', 'dtd', 'code/amber'), row('ECMAScript 6', 'js', 'file-code/amber'), row('EditorConfig', 'editorconfig', 'gear'),
  ignored('exclude', 'GitExclude'), row('Flow JS', undefined, 'file-code/amber'), row('Gradle Declarative Configuration'), row('Groovy', 'groovy', 'file-code/green'),
  row('Haskell (*.hs)'), row('HTML', 'html', 'code/green'), row('HTTP Request', 'http', 'globe/blue'), row('IDL (*.idl)'), row('Java', 'java', 'coffee/amber'), row('JavaFX (*.fx)'),
  row('JavaScript', 'js', 'file-code/amber'), row('JQuery-CSS', undefined, 'symbol-color/blue'), row('JSON', 'json', 'json'), row('JSON Lines', 'jsonl', 'json'), row('JSON5', 'json5', 'json'),
  row('JSP (*.tagf)'), row('JSRegexp', undefined, 'regex'), row('JSUnicodeRegexp', undefined, 'regex'), row('Kotlin', 'kt', 'file-code/violet'), row('Kotlin/Native Def', undefined, 'file-code/violet'),
  row('Lombok.Config', undefined, 'gear'), row('Manifest', 'mf'), row('Markdown', 'md', 'markdown/blue'), row('Mermaid', 'mmd'), row('Perl (*.pl)', 'pl'), row('Properties', 'properties', 'gear'),
  row('RELAX-NG', 'rng', 'code/amber'), row('Shell Script', 'sh', 'terminal'), row('SQL (*.sql)', 'sql', 'database/blue'), row('SVG', 'svg', 'code/amber'), row('TOML', 'toml', 'gear'),
  row('TypeScript', 'ts', 'file-code/blue'), row('TypeScript JSX', 'tsx', 'symbol-misc/blue'), row('XHTML', 'xhtml', 'code/green'), row('XML', 'xml', 'code/amber'), row('XPath', undefined, 'code/amber'),
  row('XPath2', undefined, 'code/amber'), row('XsdRegExp', undefined, 'regex'), row('YAML', 'yaml', 'list-flat')
]);
const DATABASE_LANGUAGES = Object.freeze([
  row('Plain text', 'txt'), ignored('.gitignore', 'GitIgnore'), ignored('.ignore', 'IgnoreLang'), database('Amazon DynamoDB', undefined), database('Amazon Redshift'),
  row('AnalysisIgnore', undefined, 'circle-slash'), database('Apache Cassandra', undefined), database('Apache Derby'), database('Apache Hive'), database('Apache Spark'), database('Azure SQL Database'),
  database('ClickHouse'), database('CockroachDB'), database('Couchbase Server'), database('Databricks'), row('DTD', 'dtd', 'code/amber'), database('DuckDB'), database('Exasol'),
  ignored('exclude', 'GitExclude'), database('Generic SQL'), database('Google BigQuery'), database('Greenplum'), database('H2'), database('HSQLDB'), row('HTML', 'html', 'code/green'),
  database('IBM Db2 iSeries'), database('IBM Db2 LUW'), database('IBM Db2 z/OS'), row('JSON', 'json', 'json'), row('JSON Lines', 'jsonl', 'json'), row('JSON5', 'json5', 'json'),
  row('JSRegexp', undefined, 'regex'), row('JSUnicodeRegexp', undefined, 'regex'), database('MariaDB'), row('Markdown', 'md', 'markdown/blue'), row('Mermaid', 'mmd'), database('Microsoft SQL Server'),
  database('MySQL'), database('Oracle'), database('Oracle NetSuite'), database('Oracle SQL*Plus'), database('PostgreSQL'), database('Redis', undefined), row('RELAX-NG', 'rng', 'code/amber'),
  database('Snowflake'), database('SQL'), database('SQL2016'), database('SQLite'), row('SVG', 'svg', 'code/amber'), database('Sybase ASE'), database('Vertica'), row('XHTML', 'xhtml', 'code/green'),
  row('XML', 'xml', 'code/amber'), row('XPath', undefined, 'code/amber'), row('XPath2', undefined, 'code/amber'), row('XsdRegExp', undefined, 'regex'), row('YAML', 'yaml', 'list-flat')
]);

/** Asks for the language of a new scratch file; undefined when the popup is closed. */
async function pickScratchLanguage(vscode, mode) {
  const languages = mode === 'database' ? DATABASE_LANGUAGES : JAVA_LANGUAGES;
  const id = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'New Scratch File', center: true, scroll: true,
    width: mode === 'database' ? 196 : 286, rows: languages.map(({ label, extension, icon }, index) =>
      ({ id: String(index), label, icon, ...(extension === undefined && { disabled: true }), ...(index === 1 && { separator: true }) })) });
  const chosen = languages[Number(id)];
  return id !== undefined && chosen?.extension ? chosen : undefined;
}

/** Makes scratch.<extension>, or scratch_1.<extension> and so on when that name is taken, with this text in it. */
async function makeScratch(vscode, directory, extension, text = '') {
  await vscode.workspace.fs.createDirectory(directory);
  const taken = new Set((await vscode.workspace.fs.readDirectory(directory)).map(([name]) => name.toLowerCase()));
  let name = `scratch.${extension}`;
  for (let index = 1; taken.has(name.toLowerCase()); index++) name = `scratch_${index}.${extension}`;
  const uri = vscode.Uri.joinPath(directory, name);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(text));
  tellCreated(vscode, [uri]);
  return uri;
}

module.exports = { JAVA_LANGUAGES, DATABASE_LANGUAGES, pickScratchLanguage, makeScratch };
