'use strict';

// What a row of Database Explorer stands for, in the words of its context menu (desktop/workbench/rocketbrainDatabaseTreeMenu.ts):
// rocketbrain.tree.<mysql|sqlite|jdbc>.<place>, then the engine where its menus are known (docs/desktop-05670-engine-row-menus.md) with .materialized for
// a materialized view and its folder and .one for a folder of one object, .other for an object outside the schema the connection works in and .fixed for one that cannot be changed.

const { canRename, isDefined } = require('./engine-definitions');

const OBJECTS = { table: 'table', 'virtual table': 'table', dictionary: 'table', view: 'view', 'materialized view': 'view', routine: 'routine', procedure: 'routine', function: 'routine' };
const ELEMENTS = { column: 'column', key: 'key', 'foreign key': 'foreignKey', index: 'index', check: 'check', trigger: 'trigger', projection: 'index' };
const folderOf = place => ({ index: 'indexes' })[place] ?? `${place}s`;
const canImport = row => /^(?:h2|hsqldb|derby|firebird)-profile$/u.test(row.kind) || row.kind === 'jdbc-profile' && Boolean(row.sourceId) && row.dialect === 'duckdb' ||
  row.kind === 'jdbc-profile' && row.contextValue === 'rocketbrain.jdbcProfileActive' && !row.sourceId && row.importAllowed === true;

/** The engines whose own menus were recorded. The rows of the others have those of SQLite. */
const RECORDED = new Set(['postgresql', 'oracle', 'sqlserver', 'h2']);
/** DataGrip offers for a folder that holds one object what it offers for that object. The row of a folder tells the number (src/db/source-tree.js). */
const isOfOne = node => node.kind === 'source-folder' && node.description === '1';
/** The engine of a row below a JDBC data source. The row of a source with a driver of its own has a `dialect`, the kinds of the others name it. */
function dialectOf(node) {
  for (const at of upwards(node)) {
    const engine = at.kind === 'jdbc-profile' ? at.dialect : /^(\w+)-profile$/u.exec(at.kind ?? '')?.[1];
    if (engine) return engine;
  }
  return undefined;
}
/** The same where its menus were recorded. */
const engineOf = node => { const engine = dialectOf(node); return RECORDED.has(engine) ? engine : undefined; };

/** The rows above this one, the row itself first. */
function* upwards(node) { for (let at = node; at; at = at.parent) yield at; }

function familyOf(node) {
  for (const at of upwards(node)) {
    if (at.kind === 'sqlite-profile') return 'sqlite';
    if (at.kind === 'profile' || at.kind === 'database') return 'mysql';
    if (/-profile$/u.test(at.kind ?? '')) return 'jdbc';
  }
  return undefined;
}

/**
 * { family, place, other, fixed } of a row below a data source, or nothing for rows without a menu of their own. `mixed`: a folder of names that begin alike that holds
 * tables and views alike, as the objects of the schema stand in no folders of their kinds. It counts as a folder of tables.
 */
function treePlace(node) {
  const family = familyOf(node);
  let place, mixed = false, kind;
  switch (node?.kind) {
    case 'schema': case 'catalogSchema': case 'source-schema': place = 'schema'; break;
    case 'activeKind': case 'catalogKind': place = folderOf(OBJECTS[node.objectKind]); break;
    case 'table': place = node.table?.kind === 'view' ? 'view' : 'table'; break;
    case 'catalogObject': place = OBJECTS[node.object?.kind]; break;
    case 'column': place = 'column'; break;
    case 'source-element': place = ELEMENTS[node.elementKind]; break;
    case 'source-folder': {
      // A folder of names that begin alike belongs to the folder it stands in.
      const folder = node.prefixFolder ? [...upwards(node.parent)].find(at => !at.prefixFolder) : node;
      const own = OBJECTS[folder?.objectKind] ?? ELEMENTS[folder?.elementKind];
      kind = folder?.objectKind;
      place = own ? folderOf(own) : folder !== node ? treePlace(folder)?.place : undefined;
      // Such a folder right below its schema is never the schema: what is done to it is done to what is in it.
      if (place === 'schema') { place = 'tables'; mixed = true; }
      break;
    }
    default: if (/-object$/u.test(node?.kind ?? '') && node.objectTarget) {
      kind = node.objectTarget.object?.kind;
      place = OBJECTS[String(kind ?? '').toLowerCase()] ?? (/VIEW/iu.test(kind ?? '') ? 'view' : 'table');
    }
  }
  if (!family || !place || place.startsWith('undefined')) return undefined;
  if (family === 'jdbc' && [...upwards(node)].some(row => row.lastKnown)) return undefined;
  // The parts of a table name no schema. The nearest row above them that does is theirs.
  const at = family === 'mysql' ? [...upwards(node)].find(row => row.schemaName !== undefined) : undefined;
  const engine = family === 'jdbc' ? engineOf(node) : undefined;
  return { family, place, ...mixed && { mixed }, ...(engine && { engine, ...(/^views?$/u.test(place) && /^materialized/iu.test(kind ?? '') && { materialized: true }), ...(isOfOne(node) && { one: true }) }),
    ...(family === 'jdbc' && (node.elementKind === 'projection' || [...upwards(node)].some(row =>
      row.kind === 'duckdb-profile' || /^dictionary$/iu.test(row.objectTarget?.object?.kind))) && { noDocumentation: true }),
    ...(family === 'jdbc' && /^(?:schema|tables?|views|routines|columns|keys|foreignKeys|indexes|checks|triggers)$/u.test(place) &&
      [...upwards(node)].some(canImport) && { importData: true }),
    ...(family === 'jdbc' && [...upwards(node)].some(row => row.kind === 'firebird-profile' || row.kind === 'duckdb-profile') && { noSchemas: true }),
    ...(family === 'jdbc' && /^views?$/u.test(place) && ![...upwards(node)].some(row => row.viewDdl) && { noViewDdl: true }),
    // The menu of a recorded engine knows by itself that the texts of its triggers can be read.
    ...(family === 'jdbc' && !engine && /^triggers?$/u.test(place) && isDefined(dialectOf(node), 'triggers') && { defined: true }),
    other: at !== undefined && at.schemaName !== at.catalogDatabase,
    fixed: [...upwards(node)].some(row => /ReadOnly$/u.test(row.contextValue ?? '')) };
}

const placeValue = found => found && `rocketbrain.tree.${found.family}.${found.place}${found.engine ? `.${found.engine}` : ''}${found.materialized ? '.materialized' : ''}${found.one ? '.one' : ''}${found.other ? '.other' : ''}${found.fixed ? '.fixed' : ''}${found.noViewDdl ? '.noViewDdl' : ''}${found.importData ? '.importData' : ''}${found.noDocumentation ? '.noDocumentation' : ''}${found.noSchemas ? '.noSchemas' : ''}${found.defined ? '.defined' : ''}`;

/** The end of the value of a row below a source that is read-only by its options: its changes are off then, and nothing is brought in. `isReadOnly(id)` tells of a source. */
function guardMark(row, isReadOnly = () => false) {
  const source = [...upwards(row)].find(at => /profile$/u.test(at.kind ?? '') && at.profileId);
  return source && source !== row && isReadOnly(source.sourceId ?? source.profileId) ? '.guarded' : '';
}

/**
 * The same for the rows of Server Objects (db/kept-rows.js): 'server-user', and 'server-user.fixed' for a read-only source. They stand in no schema, so treePlace has nothing for
 * them, and what works on the objects of a schema does not take them. Their menus are those of rocketbrain.server.<place>.
 */
const serverPlace = node => /^server(?:Folder|Object)$/u.test(node?.kind ?? '') ? node.contextValue.replace('rocketbrain.server.', 'server-') : undefined;

/**
 * The routines, sequences, types and the like that a driver only names, the rules of a table, and their folders: 'routine', 'sequences' and so on, where src/db/engine-definitions.js knows
 * the engine. They have no place in treePlace, as nothing but their names is known. src/db/name-rows-vscode.js has their commands. The DuckDB program answers no such questions.
 */
const NAMES = { procedures: 'routines', functions: 'routines', routines: 'routines', sequences: 'sequences', types: 'types', 'object types': 'types', synonyms: 'synonyms', constants: 'constants', packages: 'packages' };
function namePlace(node) {
  const engine = familyOf(node) === 'jdbc' ? dialectOf(node) : undefined; if (!engine || [...upwards(node)].some(row => row.lastKnown || row.kind === 'duckdb-profile')) return undefined;
  const isRule = node.elementKind === 'rule', isFolder = node.kind === 'source-folder' && !node.prefixFolder;
  const place = node.kind === 'source-name' ? node.elementKind : isRule && node.kind === 'source-element' ? 'rule' : isRule && isFolder ? 'rules' : isFolder && !node.objectKind && !node.elementKind && node.parent?.kind === 'source-schema' ? NAMES[node.label?.label ?? node.label] : undefined;
  const kind = place && (place.endsWith('s') ? place : `${place}s`); if (!kind || !isDefined(engine, kind)) return undefined;
  return { place, engine, ...(node.kind === 'source-name' && place === 'routine' && { type: String(node.element?.type ?? '').toLowerCase() }), ...(isOfOne(node) && { one: true }), ...(!canRename(engine, kind) && { noRename: true }), ...([...upwards(node)].some(row => /ReadOnly$/u.test(row.contextValue ?? '')) && { fixed: true }) };
}

/** rocketbrain.names.<place>.<engine>, then .function for a routine that is one, .one for a folder of one, .noRename where the engine has no statement for another name and .fixed as above. */
const nameValue = found => found && `rocketbrain.names.${found.place}.${found.engine}${found.type === 'function' ? '.function' : ''}${found.one ? '.one' : ''}${found.noRename ? '.noRename' : ''}${found.fixed ? '.fixed' : ''}`;

/**
 * The rows of what the user added to a table or a schema without the server (src/db/virtual-objects-vscode.js): rocketbrain.virtual.<key|column|view>, with an s for their folder and
 * .one for a folder of one. They have no place in treePlace, so nothing that works on the objects of a server takes them.
 */
const virtualValue = node => node?.virtualKind ? `rocketbrain.virtual.${node.virtualKind}${node.kind === 'virtual-object' ? '' : `s${isOfOne(node) ? '.one' : ''}`}` : undefined;

module.exports = { virtualValue, treePlace, placeValue, guardMark, serverPlace, namePlace, nameValue, dialectOf, upwards };
