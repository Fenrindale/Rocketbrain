'use strict';

// Which schemas a MySQL or MariaDB data source shows, and which objects of them are hidden, kept in the workspace under the id of the source.
// Up to 0.497.0 the choice stood under a key made of address, account and default schema, and was lost when one of them changed. What stands
// there is taken over once.

const PREFIX = 'rocketbrain.schemaCatalog.';
const isName = value => typeof value === 'string' && value !== '';
const namesOf = value => Array.isArray(value) ? [...new Set(value.filter(isName))] : [];

/**
 * memento: workspaceState. recordOf(id): the record of db/mysql-sources.js; it throws for an id nobody knows. Nothing is held in memory, so
 * several of these over the same workspace say the same. get and set are the `shownStore` of the sources.
 */
function createShownSchemas({ memento, recordOf }) {
  function placeOf(id) {
    const { id: own, profile, key, db, database, tableLayoutConnection } = recordOf(id), standard = (db ? database : undefined) ?? profile?.database;
    // A connection without a saved source gets a new id each time, so its choice stays under its address.
    return profile ? { key: `${PREFIX}source.${own.toLowerCase()}`, old: PREFIX + key, database: standard } : { key: tableLayoutConnection && PREFIX + tableLayoutConnection, database: standard };
  }
  function chosen({ key, old, database }) {
    const own = key && memento.get(key); if (own) return own;
    const before = old && memento.get(old); if (!before) return undefined;
    const taken = { schemas: namesOf(before.schemas), excluded: before.excluded ?? [], database };
    Promise.resolve(memento.update(key, taken)).catch(() => { /* It is taken over the next time. */ });
    return taken;
  }
  /** { schemas, excluded }. While nothing was chosen that is the default schema alone. */
  function read(id) {
    const place = placeOf(id), own = chosen(place), { database } = place;
    if (!own) return { schemas: isName(database) ? [database] : [], excluded: [] };
    const schemas = namesOf(own.schemas), excluded = Array.isArray(own.excluded) ? own.excluded.map(object => ({ ...object })) : [];
    // The default schema became another one since. A source that showed its default schema shows the new one too.
    const isMoved = isName(database) && isName(own.database) && own.database !== database && schemas.includes(own.database);
    return { schemas: isMoved ? namesOf([database, ...schemas]) : schemas, excluded };
  }
  async function write(id, { schemas, excluded }) {
    const { key, database } = placeOf(id);
    if (key) await memento.update(key, { schemas: namesOf(schemas), excluded, database });
  }
  return { read, write,
    get: id => chosen(placeOf(id)) ? read(id).schemas : undefined,
    set: (id, schemas) => write(id, { ...read(id), schemas }) };
}

module.exports = { createShownSchemas };
