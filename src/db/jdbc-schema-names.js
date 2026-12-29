'use strict';

// Only the current schema was asked for these names. Keep them separate from the numbered
// table list: these objects are not Open Data or Describe targets.
function schemaNames(catalog) {
  const found = {};
  for (const key of ['routines', 'sequences', 'types']) {
    if (!Array.isArray(catalog?.[key])) continue;
    found[key] = catalog[key].map(item => ({ ...item }));
    found[`${key}Truncated`] = catalog[`${key}Truncated`] === true;
  }
  return found;
}

function nameGroups(schema, options) {
  const groups = [];
  const add = (kind, label, items, partial) => {
    if (!items || options.hiddenKinds.includes(kind) || !items.length && !partial && !options.showEmptyGroups) return;
    const entries = items.map(item => ({ name: item.name, kind, entry: item }));
    groups.push({ label, entries, partial });
  };
  if (options.separateRoutines) {
    for (const type of ['PROCEDURE', 'FUNCTION']) {
      add('routine', `${type.toLowerCase()}s`, schema.routines?.filter(item => item.type === type), schema.routinesTruncated);
    }
  } else add('routine', 'routines', schema.routines, schema.routinesTruncated);
  add('sequence', 'sequences', schema.sequences, schema.sequencesTruncated);
  add('type', 'types', schema.types, schema.typesTruncated);
  return groups;
}

module.exports = { schemaNames, nameGroups };
