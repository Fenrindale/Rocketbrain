'use strict';

// Choosing which schemas of a data source are read (docs/desktop-05740-schemas-to-read.md): what the list of the window shows, and reading the source again
// once other schemas were chosen. The rules themselves are in schema-scope.js. MySQL and MariaDB have a list of their own (schema-catalog-vscode.js).

const { scopeOf, whyNoPattern } = require('./schema-scope');

// Firebird has no schemas, and SQLite, DuckDB and DynamoDB Local are not read through a driver.
const ENGINES = new Set(['postgresql', 'sqlserver', 'oracle', 'h2', 'hsqldb', 'derby', 'cockroach', 'clickhouse', 'custom-jdbc']);
// The schemas that a server keeps for itself have a mark in the list.
const SYSTEM = {
  postgresql: /^(?:information_schema|pg_.*)$/u, cockroach: /^(?:information_schema|pg_catalog|pg_extension|crdb_internal)$/u, h2: /^INFORMATION_SCHEMA$/u, hsqldb: /^(?:INFORMATION_SCHEMA|SYSTEM_LOBS)$/u,
  derby: /^(?:SYS|SYSCAT|SYSCS_DIAG|SYSCS_UTIL|SYSFUN|SYSIBM|SYSPROC|SYSSTAT|NULLID|SQLJ)$/u, sqlserver: /^(?:sys|INFORMATION_SCHEMA|guest|db_(?:accessadmin|backupoperator|datareader|datawriter|ddladmin|denydatareader|denydatawriter|owner|securityadmin))$/u,
  oracle: /^(?:SYS|SYSTEM|XDB|CTXSYS|MDSYS|ORDSYS|ORDDATA|OLAPSYS|WMSYS|OUTLN|DBSNMP|LBACSYS|DVSYS|GSMADMIN_INTERNAL|AUDSYS|APPQOSSYS|PUBLIC)$/u, clickhouse: /^(?:system|information_schema|INFORMATION_SCHEMA)$/u
};
const LIST = 'rocketbrain.desktop.schemaScope';

/** `live` is createLiveConsoles, `catalogOf` what a connected source was read with, `outlineOf` what is kept of one that is not connected. */
function createSchemaScopeChooser(vscode, { scopes, live, catalogOf, outlineOf = async () => undefined, isTrusted = () => vscode.workspace.isTrusted, isDesktop = true }) {
  const states = new Map(), takes = engine => ENGINES.has(engine);
  function sourceOf(id) {
    if (!isTrusted()) throw Error('Trust this workspace before using the database connection.');
    const item = live.find(id);
    if (!item) throw Error('This data source was removed or changed. Refresh Database Explorer.');
    if (!takes(item.engine)) throw Error(`${item.name} has no schemas to choose from.`);
    return item;
  }
  /** What the list shows. A source that was never connected has the names only that its scope has. */
  async function stateOf(id) {
    const item = sourceOf(id), isConnected = item.active(), catalog = isConnected ? catalogOf(item) : await outlineOf(item), { schema, catalog: database } = catalog?.connection ?? {};
    const state = { id: item.id, name: item.name, scope: scopes.get(item.id), current: schema || database || (item.engine === 'postgresql' || item.engine === 'cockroach' ? item.database : undefined) || undefined, isConnected,
      ...(catalog?.schemas && { schemas: [...catalog.schemas], truncated: catalog.schemasTruncated === true, system: catalog.schemas.filter(name => SYSTEM[item.dialect]?.test(name)) }),
      ...(isConnected && !catalog?.schemas && { problem: 'The driver of this data source does not list its schemas.' }) };
    states.set(item.id, state); return state;
  }
  async function refresh(id) {
    const item = sourceOf(id);
    if (!item.active()) throw Error(`Connect ${item.name} to read its schemas.`);
    await live.refresh(item); return stateOf(id);
  }
  /** Without the window of the desktop: the same rules as a list of Visual Studio Code, where an expression cannot be typed. */
  async function pick({ name, scope, schemas = [], current }) {
    const names = [...new Set([...schemas, ...scope.names])], row = (label, picked, more) => ({ label, picked, ...more });
    const chosen = await vscode.window.showQuickPick([row('All schemas', scope.all, { all: true }), row(current ? `Default schema (${current})` : 'Default schema', scope.standard, { standard: true }), ...names.map(own => row(own, scope.names.includes(own), { own }))],
      { canPickMany: true, title: `Schemas to Read: ${name}`, placeHolder: 'Choose the schemas that Database Explorer reads' });
    return chosen && { all: chosen.some(item => item.all), standard: chosen.some(item => item.standard), names: chosen.flatMap(item => item.own ?? []), patterns: scope.patterns };
  }
  /** Keeps a scope. A connected source is read again with it, any other one when it connects. */
  async function put(id, scope) {
    if (!await scopes.set(id, scope)) return false;
    const item = live.find(id); if (item?.active()) await live.refresh(item);
    return true;
  }
  async function choose(id) {
    const state = await stateOf(id), scope = await (isDesktop ? vscode.commands.executeCommand(LIST, state) : pick(state));
    return scope ? put(sourceOf(id).id, scope) : false;
  }
  /** Why a scope cannot be kept. */
  const whyNot = scope => scope?.patterns?.map(whyNoPattern).find(Boolean);
  /** Says that a source was not read with what was just chosen. The choice stays. */
  const failed = (id, error) => void vscode.window.showWarningMessage(`The schemas of ${live.find(id)?.name ?? 'the data source'} were chosen, but could not be read: ${error?.message ?? 'unknown error'}`);
  const isConnected = id => live.find(id)?.active() === true;
  return { takes, stateOf, refresh, choose, put, whyNot, isConnected, failed, get: scopes.get, set: scopes.set, forget: id => { states.delete(id); return scopes.forget(id); }, /** What the list showed last. */ known: id => states.get(id), normal: scopeOf };
}

module.exports = { createSchemaScopeChooser };