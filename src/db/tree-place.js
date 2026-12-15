'use strict';

// What a row of Database Explorer stands for, in the words of its context menu (desktop/workbench/rocketbrainDatabaseTreeMenu.ts):
// rocketbrain.tree.<mysql|sqlite|jdbc>.<place>, then .other for an object outside the schema the connection works in and .fixed for
// one that cannot be changed.

const OBJECTS = { table: 'table', 'virtual table': 'table', dictionary: 'table', view: 'view', 'materialized view': 'view', routine: 'routine', procedure: 'routine', function: 'routine' };
const ELEMENTS = { column: 'column', key: 'key', 'foreign key': 'foreignKey', index: 'index', check: 'check', trigger: 'trigger', projection: 'index' };
const MYSQL = new Set(['schema', 'catalogSchema', 'activeKind', 'catalogKind', 'table', 'column', 'catalogObject']);
const folderOf = place => ({ index: 'indexes' })[place] ?? `${place}s`;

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

/** { family, place, other, fixed } of a row below a data source, or nothing for rows without a menu of their own. */
function treePlace(node) {
  const family = familyOf(node);
  let place;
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
      break;
    }
    default: if (/-object$/u.test(node?.kind ?? '') && node.objectTarget) place = OBJECTS[String(node.objectTarget.object?.kind ?? '').toLowerCase()] ?? (/VIEW/iu.test(node.objectTarget.object?.kind ?? '') ? 'view' : 'table');
  }
  if (!family || !place || place.startsWith('undefined')) return undefined;
  const at = family === 'mysql' ? [...upwards(node)].find(row => MYSQL.has(row.kind)) : undefined;
  return { family, place,
    other: at !== undefined && (['catalogSchema', 'catalogKind'].includes(at.kind) || at.kind === 'catalogObject' && at.schemaName !== at.catalogDatabase),
    fixed: [...upwards(node)].some(row => /ReadOnly$/u.test(row.contextValue ?? '')) };
}

const placeValue = found => found && `rocketbrain.tree.${found.family}.${found.place}${found.other ? '.other' : ''}${found.fixed ? '.fixed' : ''}`;

module.exports = { treePlace, placeValue, upwards };
