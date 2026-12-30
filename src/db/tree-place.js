'use strict';

// What a row of Database Explorer stands for, in the words of its context menu (desktop/workbench/rocketbrainDatabaseTreeMenu.ts):
// rocketbrain.tree.<mysql|sqlite|jdbc>.<place>, then .other for an object outside the schema the connection works in and .fixed for
// one that cannot be changed.

const OBJECTS = { table: 'table', 'virtual table': 'table', dictionary: 'table', view: 'view', 'materialized view': 'view', routine: 'routine', procedure: 'routine', function: 'routine' };
const ELEMENTS = { column: 'column', key: 'key', 'foreign key': 'foreignKey', index: 'index', check: 'check', trigger: 'trigger', projection: 'index' };
const folderOf = place => ({ index: 'indexes' })[place] ?? `${place}s`;
const canImport = row => /^(?:h2|hsqldb|derby)-profile$/u.test(row.kind) ||
  row.kind === 'jdbc-profile' && row.contextValue === 'rocketbrain.jdbcProfileActive' && !row.sourceId && row.importAllowed === true;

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
  let place, mixed = false;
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
      const kind = OBJECTS[folder?.objectKind] ?? ELEMENTS[folder?.elementKind];
      place = kind ? folderOf(kind) : folder !== node ? treePlace(folder)?.place : undefined;
      // Such a folder right below its schema is never the schema: what is done to it is done to what is in it.
      if (place === 'schema') { place = 'tables'; mixed = true; }
      break;
    }
    default: if (/-object$/u.test(node?.kind ?? '') && node.objectTarget) place = OBJECTS[String(node.objectTarget.object?.kind ?? '').toLowerCase()] ?? (/VIEW/iu.test(node.objectTarget.object?.kind ?? '') ? 'view' : 'table');
  }
  if (!family || !place || place.startsWith('undefined')) return undefined;
  if (family === 'jdbc' && [...upwards(node)].some(row => row.lastKnown)) return undefined;
  // The parts of a table name no schema. The nearest row above them that does is theirs.
  const at = family === 'mysql' ? [...upwards(node)].find(row => row.schemaName !== undefined) : undefined;
  return { family, place, ...mixed && { mixed },
    ...(family === 'jdbc' && (node.elementKind === 'projection' || [...upwards(node)].some(row =>
      row.kind === 'duckdb-profile' || /^dictionary$/iu.test(row.objectTarget?.object?.kind))) && { noDocumentation: true }),
    ...(family === 'jdbc' && /^(?:schema|tables?|views|routines|columns|keys|foreignKeys|indexes|checks|triggers)$/u.test(place) &&
      [...upwards(node)].some(canImport) && { importData: true }),
    ...(family === 'jdbc' && /^views?$/u.test(place) && ![...upwards(node)].some(row => row.viewDdl) && { noViewDdl: true }),
    other: at !== undefined && at.schemaName !== at.catalogDatabase,
    fixed: [...upwards(node)].some(row => /ReadOnly$/u.test(row.contextValue ?? '')) };
}

const placeValue = found => found && `rocketbrain.tree.${found.family}.${found.place}${found.other ? '.other' : ''}${found.fixed ? '.fixed' : ''}${found.noViewDdl ? '.noViewDdl' : ''}${found.importData ? '.importData' : ''}${found.noDocumentation ? '.noDocumentation' : ''}`;

/**
 * The same for the rows of Server Objects (db/kept-rows.js): 'server-user', and 'server-user.fixed' for a read-only source. They stand in no schema, so treePlace has nothing for
 * them, and what works on the objects of a schema does not take them. Their menus are those of rocketbrain.server.<place>.
 */
const serverPlace = node => /^server(?:Folder|Object)$/u.test(node?.kind ?? '') ? node.contextValue.replace('rocketbrain.server.', 'server-') : undefined;

module.exports = { treePlace, placeValue, serverPlace, upwards };
