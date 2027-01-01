'use strict';

// Go to DDL and Generate DDL for what a PostgreSQL schema has beside its tables and views: the rows that the driver only names (namePlace in src/db/tree-place.js) and the triggers of
// a table or a view. The server is asked when one of these commands runs, over a connection of its own that only reads.

const { namePlace, treePlace, upwards } = require('./tree-place');
const { definitionOf, readObjects, scriptObjects } = require('./postgresql-definitions');
const { readPostgresql } = require('./definition-editing');

const KINDS = { routine: 'routines', routines: 'routines', sequence: 'sequences', sequences: 'sequences', type: 'types', types: 'types', trigger: 'triggers', triggers: 'triggers' };
const WORDS = { sequences: 'sequence', types: 'type', triggers: 'trigger' }, SINGLE = { routines: 'routine', ...WORDS };

/** Whether the definition of a row is written here: a routine, a sequence, a type or a trigger of PostgreSQL, or a folder of them. */
function isStored(row) {
  const place = treePlace(row) ?? namePlace(row);
  return place?.engine === 'postgresql' && Object.hasOwn(KINDS, place.place);
}

/**
 * `sourceOf(item)`: a live data source as src/db/tree-objects-vscode.js has it, with `ask(work)`, which gives a question to the server. `targetOf(row)`: the trigger of a row. `changesOf`: what a tab needs
 * whose text can be changed, see postgresqlChanges there.
 */
function createStoredRows({ live, sourceOf, targetOf, children, objectSources, changesOf = () => ({ options: { editing: false } }) }) {
  function itemOf(row) {
    const item = live()?.ofNode(row); if (!item) throw Error('This data source was removed or changed. Refresh Database Explorer.');
    return item;
  }
  /** { kind, schema, what }: `what` is undefined for a folder, which stands for all of its kind in the schema. */
  function placeOf(row) {
    const { place } = treePlace(row) ?? namePlace(row), kind = KINDS[place], isFolder = place === kind, node = [...upwards(row)].find(at => at.kind === 'source-schema'), schema = node?.schemaName ?? node?.label?.label ?? node?.label;
    if (kind !== 'triggers') return { kind, schema, what: isFolder ? undefined : { name: row.element.name, specific: row.element.specific } };
    const target = isFolder ? undefined : targetOf(row); return { kind, schema: target?.schema ?? schema, what: target && { name: target.name, table: target.table } };
  }
  const gone = what => Error(`${what.name} is no longer there. Refresh Database Explorer.`);
  async function found(query, { kind, schema, what }) {
    const objects = await readObjects(query, kind, schema, what); if (what && !objects.length) throw gone(what);
    return objects;
  }
  /** The names of a folder that holds a part of its kind: one of names that begin alike, or the triggers of a table. */
  async function partOf(row) {
    const { place } = treePlace(row) ?? namePlace(row); if (place !== 'triggers') return undefined;
    return (await children(row)).filter(isStored).map(one => placeOf(one));
  }
  /**
   * The statements that make what these rows stand for, with the schema before the names. All of them are read over one connection. A folder leaves out what something else makes, and
   * `extensions` gets the names of the extensions among them.
   */
  async function textOf(rows, extensions = new Set()) {
    const source = sourceOf(itemOf(rows[0])), places = [];
    for (const row of rows) places.push(...await partOf(row) ?? [placeOf(row)]);
    const texts = await source.ask(async query => {
      const all = []; for (const place of places) { const objects = await found(query, place); for (const item of place.what ? objects : scriptObjects(place.kind, objects, extensions)) all.push(definitionOf(place.kind, item, { naming: source.names.naming, qualified: true }).text); }
      return all;
    });
    // A routine of two rows, as of its folder and its own, is written once.
    return [...new Set(texts)].join('');
  }
  const ownKind = (row, kind) => kind === 'routines' ? /^procedure$/iu.test(row.element.type) ? 'procedure' : 'function' : WORDS[kind];
  /** What tells the tab of one row from others: { key, object, source }. Undefined for a folder. */
  function identityOfRow(row) { const { kind, schema, what } = placeOf(row); return what && identityOf(itemOf(row), { schema, what, own: ownKind(row, kind) }); }
  /** The tab with the definition of one row, and the caret on the name there. */
  async function goTo(row) {
    const { kind, schema, what } = placeOf(row); if (!what) throw Error('Select one object to go to.');
    // Two routines can have one name: the number of each keeps their tabs apart.
    return openAt(sourceOf(itemOf(row)), { kind, schema, what, own: ownKind(row, kind) });
  }
  function openAt(source, { kind, schema, what, own }) {
    return objectSources.openSourceDefinition(kind === 'routines' ? routineTab(source, schema, what, own) : tabOf(source, { kind, schema, what, own, read: () => source.ask(async query => {
      const [item] = await found(query, { kind, schema, what }), { text, at } = definitionOf(kind, item, { naming: source.names.naming, heading: true });
      return { text, at, dialect: 'postgresql' };
    }) }));
  }
  const identityOf = ({ id, name, engine }, { schema, what, own }) => ({ key: `${engine}:${id}${what.specific ? `:${what.specific}` : what.table ? `:${what.table}` : ''}`, object: { schema, name: what.name, kind: own }, source: name });
  const tabOf = (source, { kind, schema, what, own, read, migration }) => ({ ...identityOf({ id: source.id, name: source.name, engine: source.item.engine }, { schema, what, own }), read, migration,
    alive: () => live().find(source.id)?.revision === source.item.revision, openData() { throw Error(`The ${SINGLE[kind]} ${what.name} has no rows.`); } });
  /** The tab of a routine. One that was made again there has another number from then on. */
  function routineTab(source, schema, what, own) {
    let now = what;
    const { options, migration } = changesOf(source, 'routines', schema, { moved: ({ name, oid }) => { now = { name, specific: `${name}_${oid}` }; }, open: ({ name, oid }) => objectSources.openSourceDefinition(routineTab(source, schema, { name, specific: `${name}_${oid}` }, own)) });
    return tabOf(source, { kind: 'routines', schema, what, own, migration, read: async () => {
      const one = await source.ask(query => readPostgresql(query, 'routines', schema, now, { naming: source.names.naming, ...options })); if (!one) throw gone(now);
      return { text: one.text, at: one.at, base: one.base, dialect: 'postgresql' };
    } });
  }
  /** The same for what Search Everywhere found, which has no row: { id, kind, schema, name, specific, own }. */
  function namedOf({ id, kind, schema, name, specific, own }) {
    const item = live()?.find(id); if (!item || !Object.values(KINDS).includes(kind)) throw Error('This data source was removed or changed. Search again.');
    return { source: sourceOf(item), place: { kind, schema, what: { name, specific }, own: kind === 'routines' ? own : WORDS[kind] } };
  }
  async function openNamed(target) { const { source, place } = namedOf(target); return openAt(source, place); }
  async function textNamed(target) {
    const { source, place } = namedOf(target);
    return source.ask(async query => { const [item] = await found(query, place); return definitionOf(place.kind, item, { naming: source.names.naming, heading: true }).text; });
  }
  return { goTo, textOf, openNamed, textNamed, identityOfRow, routineTab };
}

module.exports = { createStoredRows, isStored };
