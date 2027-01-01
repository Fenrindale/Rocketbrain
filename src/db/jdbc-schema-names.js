'use strict';

/** The names besides the numbered list of tables: the list of a catalog, the kind of its rows and the label of their folder, in the order in which the original has these folders. */
const LISTS = [['routines', 'routine', 'routines'], ['packages', 'package', 'packages'], ['sequences', 'sequence', 'sequences'], ['types', 'type', 'object types'], ['synonyms', 'synonym', 'synonyms'], ['constants', 'constant', 'constants']];
const NAME_KEYS = LISTS.map(([key]) => key);

// These objects are not Open Data or Describe targets. `catalog` is what was read of a
// source, which has those of its current schema, or one of its `others`.
function schemaNames(catalog) {
  const found = {};
  for (const key of NAME_KEYS) {
    if (!Array.isArray(catalog?.[key])) continue;
    found[key] = catalog[key].map(item => ({ ...item }));
    found[`${key}Truncated`] = catalog[`${key}Truncated`] === true;
  }
  return found;
}

/** All that a catalog holds besides its connection and its tables: the names of the current schema, the list of all schemas and what was read of the others. */
function catalogNames(catalog) {
  return { ...schemaNames(catalog), ...schemaList(catalog), ...(catalog?.others?.length && { others: catalog.others.map(one => ({ name: one.name, ...schemaNames(one) })) }) };
}
/** The same for an engine of which only the tables and views are shown. */
function schemaList(catalog) {
  return { ...(Array.isArray(catalog?.schemas) && { schemas: [...catalog.schemas], schemasTruncated: catalog.schemasTruncated === true }), ...(catalog?.withoutCurrent && { withoutCurrent: true }),
    ...(catalog?.others?.length && { others: catalog.others.map(({ name }) => ({ name })) }) };
}
/** Whether a schema was read because its data source is told to, and not since the connection is in it. */
const isAsked = (catalog, schema) => Boolean(catalog?.others?.some(one => one.name === schema));
/** What the server keeps for itself has a kind of its own, and is listed in a schema that was asked for. */
const plainKind = kind => String(kind ?? '').replace(/^SYSTEM (?=TABLE$|VIEW$)/u, '');

function nameGroups(schema, options) {
  const groups = [];
  const add = (kind, label, items, partial, id = label) => {
    if (!items || options.hiddenKinds.includes(kind) || !items.length && !partial && !options.showEmptyGroups) return;
    const entries = items.map(item => ({ name: item.name, kind, entry: item }));
    groups.push({ id, label, entries, partial });
  };
  if (options.separateRoutines) {
    for (const type of ['PROCEDURE', 'FUNCTION']) {
      add('routine', `${type.toLowerCase()}s`, schema.routines?.filter(item => item.type === type), schema.routinesTruncated);
    }
  } else add('routine', 'routines', schema.routines, schema.routinesTruncated);
  for (const [key, kind, label] of LISTS.slice(1)) add(kind, label, schema[key], schema[`${key}Truncated`], key);
  return groups;
}

module.exports = { LISTS, NAME_KEYS, schemaNames, catalogNames, schemaList, isAsked, plainKind, nameGroups };
