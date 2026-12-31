'use strict';

// Introspection Level: how much of a schema of MySQL or MariaDB is read. Level 1 has the names of its objects and of their columns, level 2 everything but sources, level 3
// everything. Rocketbrain asks the server for a source when it is opened, so what is kept of a schema is the same at level 2 and at level 3.
//
// A schema has the level of its data source until it gets one of its own. A source without one leaves it to the number of objects a schema has.

const LEVELS = Object.freeze([1, 2, 3]);
const TITLES = Object.freeze({ 1: 'Level 1: Names only', 2: 'Level 2: Skip sources', 3: 'Level 3: Everything' });
const AUTO = 'Auto select', PREFIX = 'rocketbrain.introspectionLevel.source.';
const SYSTEM = new Set(['information_schema', 'performance_schema', 'mysql', 'sys']);
const isLevel = value => LEVELS.includes(value), isName = value => typeof value === 'string' && value !== '';

/** What a schema is to its source when the number of its objects decides: 'current' is the one the connection works in. */
const roleOf = (schema, isCurrent) => SYSTEM.has(String(schema).toLowerCase()) ? 'system' : isCurrent ? 'current' : 'other';
/** The level of a schema with so many objects (help of DataGrip 2026.3, Introspection level defaults). */
function autoLevel(role, count) {
  if (role === 'system') return count <= 100 ? 2 : 1;
  if (role === 'current' && count <= 1000) return 3;
  return count <= 3000 ? 2 : 1;
}

/**
 * The levels that were set, by data source. They stay in the workspace, as they do beside the kept contents in the original, and are not part of the data source that is shared.
 * keyOf(id): the id of a saved source; without one its levels last as long as the window.
 */
function createIntrospectionLevels({ memento, keyOf = id => String(id).toLowerCase() }) {
  const passing = new Map(), keyFor = id => { const key = keyOf(id); return key === undefined ? undefined : PREFIX + key; };
  /** { source, schemas: { name: level } }: only what was set. */
  function read(id) {
    const key = keyFor(id), kept = key === undefined ? passing.get(String(id)) : memento.get(key), schemas = {};
    for (const [name, level] of Object.entries(kept?.schemas ?? {})) if (isName(name) && isLevel(level)) schemas[name] = level;
    return { source: isLevel(kept?.source) ? kept.source : undefined, schemas };
  }
  /** Sets the level of a source, or of a schema of it. Without a level it is left to the source, or to the number of objects. False when that is what was set. */
  async function set(id, schema, level) {
    if (level !== undefined && !isLevel(level)) throw Error('Choose level 1, 2 or 3.');
    const now = read(id); if ((schema === undefined ? now.source : now.schemas[schema]) === level) return false;
    if (schema === undefined) now.source = level; else if (level === undefined) delete now.schemas[schema]; else now.schemas[schema] = level;
    const next = now.source === undefined && !Object.keys(now.schemas).length ? undefined : now, key = keyFor(id);
    if (key === undefined) { if (next) passing.set(String(id), next); else passing.delete(String(id)); } else await memento.update(key, next);
    return true;
  }
  return { read, set };
}

/**
 * Sets the level of the data sources and schemas that these rows are, and answers what is to be read again: { sourceId, schema } each. `level` 0 is Auto select of a source, and
 * Default of a schema.
 */
async function setLevels(sources, rows, level) {
  const at = rows.map(row => row?.kind === 'profile' ? { id: row.profileId } : row?.kind === 'schema' ? { id: row.catalogProfileId, schema: row.schemaName } : undefined);
  if (!at.length || !at.every(place => place && sources.has(place.id))) throw Error('Choose a data source or a schema of MySQL or MariaDB.');
  const again = new Map();
  for (const { id, schema } of at.sort((one, other) => Number(one.schema !== undefined) - Number(other.schema !== undefined))) {
    for (const name of await sources.setLevel(id, schema, level || undefined)) again.set(JSON.stringify([id, name]), { sourceId: id, schema: name });
  }
  return [...again.values()];
}

module.exports = { setLevels, LEVELS, TITLES, AUTO, SYSTEM, isLevel, roleOf, autoLevel, createIntrospectionLevels };
