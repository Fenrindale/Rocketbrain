'use strict';

// Go to DDL, Generate DDL, Drop and Rename for what a schema has beside its tables and views: the rows that the driver only names (namePlace in src/db/tree-place.js) and the triggers of
// a table or a view. The server is asked when one of these commands runs, over a connection of its own that only reads. src/db/engine-definitions.js knows the engines.

const { dialectOf, namePlace, treePlace, upwards } = require('./tree-place');
const { definitionOf, dropTarget, isDefined, placeInScript, readObjects, readViews, renameStatements, scriptObjects } = require('./engine-definitions');
const { readPostgresql } = require('./definition-editing');

const WORDS = { sequences: 'sequence', types: 'type', triggers: 'trigger', synonyms: 'synonym', constants: 'constant', packages: 'package', rules: 'rule' }, SINGLE = { routines: 'routine', ...WORDS };
const KINDS = Object.fromEntries(Object.entries(SINGLE).flatMap(([kind, one]) => [[one, kind], [kind, kind]]));
/** These belong to a table, so a folder of them can be that of one table. */
const IN_TABLE = new Set(['triggers', 'rules']);

/** Whether the definition of a row is written here: a routine, a sequence, a type, a trigger and the like of an engine whose catalog is known, or a folder of them. */
function isStored(row) {
  const place = treePlace(row) ?? namePlace(row);
  return Boolean(place) && (place.family ?? 'jdbc') === 'jdbc' && Object.hasOwn(KINDS, place.place) && isDefined(dialectOf(row), KINDS[place.place]);
}
/** The rule of a row with the schema and the table it is in. */
function ruleOf(row) {
  const rows = [...upwards(row)], table = rows.find(at => at.objectTarget)?.objectTarget.object;
  return { name: row.element.name, table: row.owner ?? table?.name, schema: table?.schema || undefined };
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
    if (!IN_TABLE.has(kind)) return { kind, schema, what: isFolder ? undefined : { name: row.element.name, specific: row.element.specific } };
    const target = isFolder ? undefined : kind === 'rules' ? ruleOf(row) : targetOf(row); return { kind, schema: target?.schema ?? schema, what: target && { name: target.name, table: target.table } };
  }
  const gone = what => Error(`${what.name} is no longer there. Refresh Database Explorer.`);
  async function found(query, dialect, { kind, schema, what }) {
    const objects = await readObjects(dialect, query, kind, schema, what); if (what && !objects.length) throw gone(what);
    return objects;
  }
  /** The names of a folder that holds a part of its kind: the triggers or the rules of a table. */
  async function partOf(row) {
    const { place } = treePlace(row) ?? namePlace(row); if (!IN_TABLE.has(place)) return undefined;
    return (await children(row)).filter(isStored).map(one => placeOf(one));
  }
  /**
   * The statements that make what these rows stand for, with the schema before the names. All of them are read over one connection. A folder leaves out what something else makes, and
   * `extensions` gets the names of the extensions among them, `left` those of the objects that the server does not tell enough of.
   */
  async function textOf(rows, { extensions = new Set(), left = new Set() } = {}) {
    const source = sourceOf(itemOf(rows[0])), { dialect } = source.item, places = await placesOf(rows);
    const texts = await source.ask(async query => {
      const all = []; for (const place of places) { const objects = await found(query, dialect, place); for (const item of place.what ? objects : scriptObjects(dialect, place.kind, objects, { extensions, left })) all.push(definitionOf(dialect, place.kind, item, { naming: source.names.naming, qualified: true }).text); }
      return all;
    });
    // A routine of two rows, as of its folder and its own, is written once.
    return [...new Set(texts)].join('');
  }
  async function placesOf(rows) { const places = []; for (const row of rows) places.push(...await partOf(row) ?? [placeOf(row)]); return places; }
  /**
   * What Confirm Drop takes for these rows (dropSql of src/db/tree-objects.js), each with its `place` in a script and, behind the tables there, with its text. What was made last goes first.
   * `views`: the schemas of the views that are dropped with them, whose texts tell what they need: { targets, views: [{ schema, name, text }] }.
   */
  async function dropsOf(rows, { views = [] } = {}) {
    const source = sourceOf(itemOf(rows[0])), { dialect } = source.item, places = await placesOf(rows);
    const textOfItem = (kind, item) => { try { return definitionOf(dialect, kind, item).text; } catch { return ''; } };
    const { all, texts } = await source.ask(async query => {
      const all = [], texts = [];
      for (const place of places) {
        const objects = await found(query, dialect, place), at = placeInScript(dialect, place.kind), told = place.what ? objects : scriptObjects(dialect, place.kind, objects);
        for (const item of place.what ? objects : [...objects.filter(item => item.untold && !told.includes(item)), ...[...told].reverse()]) all.push({ ...dropTarget(dialect, place.kind, item), place: at, ...(at > 0 && { text: textOfItem(place.kind, item) }) });
      }
      if (all.some(target => target.place > 0)) for (const schema of views) texts.push(...await readViews(dialect, query, schema));
      return { all, texts };
    });
    return { targets: [...new Map(all.map(target => [JSON.stringify([target.schema, target.name, target.table, target.words]), target])).values()].sort((one, other) => other.place - one.place), views: texts };
  }
  /** What the Rename window needs of one row: { target, writer }, where `writer(name)` gives the statements for a new name. */
  async function renameOf(row) {
    const { kind, schema, what } = placeOf(row), source = sourceOf(itemOf(row)), { dialect } = source.item; if (!what) throw Error('Select one object to rename.');
    const [item] = await source.ask(query => found(query, dialect, { kind, schema, what })), { naming, prefix } = source.names;
    // The schema that the connection works in needs no name.
    const writer = name => renameStatements(dialect, kind, item, name, { naming, current: prefix({ schema: item.schema }) ? undefined : item.schema });
    if (!writer(what.name)) throw Error(`This engine has no statement that renames the ${SINGLE[kind]} ${what.name}.`);
    return { target: { family: 'jdbc', kind: ownKind(row, kind), schema, name: what.name, ...(what.table && { table: what.table }) }, writer };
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
  /** The text of one object as its tab shows it. */
  async function shownText(source, query, { kind, schema, what }) {
    const { dialect } = source.item, [item] = await found(query, dialect, { kind, schema, what }); return definitionOf(dialect, kind, item, { naming: source.names.naming, heading: true });
  }
  function openAt(source, { kind, schema, what, own }) {
    const { dialect } = source.item;
    return objectSources.openSourceDefinition(kind === 'routines' && dialect === 'postgresql' ? routineTab(source, schema, what, own) : tabOf(source, { kind, schema, what, own, read: () => source.ask(async query => {
      const { text, at } = await shownText(source, query, { kind, schema, what }); return { text, at, dialect };
    }) }));
  }
  const identityOf = ({ id, name, engine }, { schema, what, own }) => ({ key: `${engine}:${id}${what.specific ? `:${what.specific}` : what.table ? `:${what.table}` : ''}`, object: { schema, name: what.name, kind: own }, source: name });
  const tabOf = (source, { kind, schema, what, own, read, migration }) => ({ ...identityOf({ id: source.id, name: source.name, engine: source.item.engine }, { schema, what, own }), read, migration,
    alive: () => live().find(source.id)?.revision === source.item.revision, openData() { throw Error(`The ${SINGLE[kind]} ${what.name} has no rows.`); } });
  /** The tab of a routine of PostgreSQL. One that was made again there has another number from then on. */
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
    return source.ask(async query => (await shownText(source, query, place)).text);
  }
  return { goTo, textOf, dropsOf, renameOf, openNamed, textNamed, identityOfRow, routineTab };
}

module.exports = { createStoredRows, isStored };
