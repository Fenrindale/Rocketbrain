'use strict';

const { randomUUID } = require('node:crypto');
const { schemasOf } = require('./engine-tree');
const { kindOf } = require('./source-tree');
const { sourceDocumentation } = require('./source-documentation');
const { upwards } = require('./tree-place');
const { identity, same, canOpen } = require('./jdbc-outlines');
const { jdbcTarget } = require('./kept-outline');
const { jdbcTable, jdbcView } = require('./jdbc-ddl');
const { catalogObjectAt } = require('./sql-catalog-object');
const { objectScript, objectNames } = require('./sql-object-scope');
const { queryColumnAt } = require('./sql-query-names');
const { childrenOf } = require('./syntax');
const { routineDefinition, canPreview, tablePreview } = require('./postgresql-documentation');

const partLabels = new Map([['column', 'Column'], ['key', 'Key'], ['foreign key', 'Foreign Key'], ['index', 'Index'],
  ['check', 'Check'], ['trigger', 'Trigger'], ['routine', 'Routine'], ['sequence', 'Sequence'], ['type', 'Type'], ['synonym', 'Synonym'], ['constant', 'Constant'], ['package', 'Package'], ['rule', 'Rule']]);
const nameLists = new Map([['routine', 'routines'], ['sequence', 'sequences'], ['type', 'types'], ['synonym', 'synonyms'], ['constant', 'constants'], ['package', 'packages']]);
const unique = rows => rows?.length === 1 ? rows[0] : undefined;
const schemaOf = (object, connection) => object.schema || object.catalog || connection.schema || connection.catalog || 'default';
/** What was read of one schema besides its tables and views, or nothing for one that was not read. */
const namesIn = (catalog, schema) => schema === (catalog.connection.schema || catalog.connection.catalog || 'default') ? catalog : catalog.others?.find(one => one.name === schema);
const schemas = catalog => schemasOf(catalog.objects, catalog.connection, () => ({}), catalog);
const lastKnown = { lines: ['Last known structure. Connect to read the current definition.'] };

function sourcePage({ item, catalog, offline }) {
  const { connection = {} } = catalog, { product, version, driver, driverVersion } = connection;
  const fold = connection.names?.fold;
  const caseSensitivity = ['upper', 'lower'].includes(fold) ? `plain=${fold}, delimited=exact` : undefined;
  const all = key => { const lists = [catalog, ...catalog.others ?? []].map(one => one[key]).filter(Boolean); return lists.length ? lists.flat() : undefined; };
  const server = { routines: all('routines'), sequences: all('sequences'), 'object types': all('types'), synonyms: all('synonyms'), constants: all('constants'), packages: all('packages') };
  const page = sourceDocumentation({ title: item.name, dialect: item.label, product, version, caseSensitivity,
    driver: driverVersion && driver ? `${driver} (ver. ${driverVersion})` : driver, outline: { schemas: schemas(catalog), server } });
  const lines = offline ? ['Last known structure.'] : [];
  if (catalog.truncated || [...nameLists.values()].some(key => [catalog, ...catalog.others ?? []].some(one => one[`${key}Truncated`]))) lines.push('Only the objects read by Database Explorer are counted.');
  if (lines.length) page.lines = lines;
  return page;
}

function location(scope, schema, catalog) {
  const rows = [['Data Source', scope.item.name]];
  if (catalog) rows.push(['Database', catalog]);
  if (schema) rows.push(['Schema', schema]);
  return rows;
}

// A console without a session can have no analysis model, or one from before
// Disconnect. Only resolve names actually present in the saved outline.
function savedModel({ item, catalog }, model) {
  const { connection, objects } = catalog;
  const database = model?.database || connection.schema || connection.catalog;
  if (!database) return;
  const named = namesIn(catalog, database);
  const saved = { database, dialect: item.dialect, naming: model?.naming, tables: [], views: [],
    routines: named && !named.routinesTruncated ? named.routines : [] };
  for (const object of objects) {
    if (schemaOf(object, connection) !== database || !canOpen(object) || model?.catalog && object.catalog !== model.catalog) continue;
    const list = kindOf(object.kind).endsWith('view') ? saved.views : saved.tables;
    list.push({ name: object.name, columns: object.detail?.columns });
  }
  return { ...saved, catalog: model?.catalog };
}

// Resolve a SQL name only against the catalog of this document. The spellings
// returned by the driver are already folded. A name that the statement makes has
// no data source page (./sql-query-names.js), and strings and a call with
// ambiguous overloads have none either.
function editorTarget(text, offset, model) {
  const parsed = objectScript(text, model);
  if (!parsed || !Number.isInteger(offset) || offset < 0 || offset > text.length) return;
  const object = catalogObjectAt(text, offset, model, parsed) ?? queryColumnAt(parsed, offset, model);
  if (object) return object;
  const at = node => node && node.start <= offset && offset <= node.end;
  let node = parsed.statements.find(at)?.tree;
  if (!['query', 'update', 'insert', 'delete'].includes(node?.kind)) return;
  for (let child; (child = childrenOf(node).find(at));) node = child;
  if (!['call', 'table'].includes(node.kind) || node.isRemote || node.of || node.parts.length > 2) return;
  const names = objectNames(parsed.dialect, model), schema = node.parts.at(-2), last = node.parts.at(-1);
  if (schema && names.key(schema) !== names.stored(model.database)) return;
  if (at(schema)) return { kind: 'schema' };
  if (node.kind === 'call' && at(last)) {
    const routine = unique(model.routines?.filter(entry => entry.type === 'FUNCTION' && names.stored(entry.name) === names.key(last)));
    if (routine && model.coverage?.routineNames !== 'partial') return { kind: 'routine', routine };
  }
}

const { previewRows } = require('./grid-reads');
function createJdbcDocumentation({ live, search, sources, trusted }) {
  const previews = new Map(), reading = new Map(), pending = new Set();

  // No connector or login prompt on a keystroke. A saved outline never
  // supplies a statement, a comment, or permission to preview rows.
  async function scopeOf(item, current) {
    if (!trusted() || !item || item.engine === 'sqlite') return;
    const offline = !item.active(), source = jdbcTarget(item).target;
    const catalog = offline ? await live.jdbcOutline?.(item) : search.catalog(item);
    if (!catalog?.objects || !(offline ? catalog.ticket : catalog.connectionId)) return;
    const check = () => {
      const now = trusted() && live.find(item.id);
      if (!now || !current() || jdbcTarget(now).target !== source ||
          now.active() === offline || !offline && search.connectionId(now) !== catalog.connectionId) throw Error('The data source changed.');
    };
    check();
    return { item, catalog, offline, check, source };
  }

  // Coalesce overlapping requests from the popup and the following tab.
  // Nothing from a completed read is reused by another login.
  async function once(scope, key, work) {
    const id = JSON.stringify([scope.item.id, scope.source, scope.catalog.connectionId, ...key]);
    if (!reading.has(id)) {
      if (reading.size + pending.size >= 8) return;
      reading.set(id, Promise.resolve().then(() => { scope.check(); return work(); }).catch(() => undefined).finally(() => reading.delete(id)));
    }
    const answer = await reading.get(id);
    scope.check();
    return answer;
  }

  async function namedPage(scope, schema, kind, entry) {
    const { catalog, offline, item } = scope, { connection } = catalog;
    const own = namesIn(catalog, schema);
    if (!own) return;
    const found = unique(own[nameLists.get(kind)]?.filter(row => row.name === entry.name && row.type === entry.type &&
      (entry.specific === undefined || row.specific === entry.specific)));
    if (!found) return;
    const rows = location(scope, own === catalog ? connection.schema : schema, connection.catalog);
    rows.push([partLabels.get(kind), found.name]);
    const page = { title: found.name, rows, contents: [] };
    if (offline) return { ...page, ...lastKnown };
    if (kind === 'routine' && item.engine === 'postgresql' && found.specific) {
      const code = await once(scope, ['routine', schema, found.name, found.specific], () => routineDefinition(sources, scope, found, own === catalog ? connection.schema : schema));
      if (code) page.code = code;
    }
    return page;
  }

  async function objectPage(scope, objectIndex, part) {
    const { catalog, item, offline } = scope, object = catalog.objects[objectIndex];
    if (!object || !canOpen(object) || part && !partLabels.has(part.kind)) return;
    const { name, schema, kind } = object, type = kindOf(kind), view = type.endsWith('view');
    const rows = location(scope, schema, object.catalog || catalog.connection?.catalog);
    rows.push([view ? 'View' : 'Table', name]);
    if (part) rows.push([partLabels.get(part.kind), part.name]);
    const page = { title: part?.name ?? name, rows, contents: [] };
    if (offline) return { ...page, ...lastKnown };
    if (part && (part.kind !== 'column' || view)) return page;
    const target = { jdbc: true, profileId: item.id, connectionId: catalog.connectionId, objectIndex, object: identity(object) };
    const read = await once(scope, ['table', objectIndex, target.object], () => search.describe(target));
    // Refresh can replace the object at this index while keeping the login.
    if (!same(search.catalog(item)?.objects?.[objectIndex], target.object)) return;
    if (!read) return page;
    const { detail, naming } = read;
    const column = part && unique(detail.columns.filter(row => row.name === part.name));
    if (part && !column) return;
    const comment = part ? column.comment : detail.comment ?? object.comment;
    if (comment) page.lines = [comment];
    try {
      const code = (view ? jdbcView : jdbcTable)({ name, schema, type, detail, naming, dialect: item.dialect, heading: !view, only: part });
      if (Buffer.byteLength(code) <= 256 * 1024) page.code = code.trimEnd();
    } catch { /* A driver can omit the definition or a generated expression. */ }
    if (!part && previewRows() && item.engine === 'postgresql' && canPreview(object, catalog.connection)) {
      // The page carries an opaque handle. A command argument cannot specify
      // a SQL expression or substitute another table for the one displayed.
      const ticket = randomUUID();
      if (previews.size >= 32) previews.delete(previews.keys().next().value);
      previews.set(ticket, { ...target, source: jdbcTarget(item).target });
      page.preview = { ticket };
    }
    return page;
  }

  async function preview({ ticket, count }) {
    const target = previews.get(ticket);
    if (!target || !trusted() || pending.has(ticket) || reading.size + pending.size >= 8) return;
    const item = live.find(target.profileId);
    if (!item?.active() || item.engine !== 'postgresql' || jdbcTarget(item).target !== target.source) return;
    pending.add(ticket);
    try {
      const scope = await scopeOf(item, () => previews.get(ticket) === target);
      if (!scope || scope.catalog.connectionId !== target.connectionId || !same(scope.catalog.objects[target.objectIndex], target.object)) return;
      const result = await tablePreview(sources, scope, target.object, count === true);
      scope.check();
      if (same(search.catalog(item)?.objects?.[target.objectIndex], target.object)) return result;
    } finally { pending.delete(ticket); }
  }

  async function row(node, current) {
    if (!trusted()) return;
    const path = [...upwards(node)], root = path.find(entry => live.kinds.has(entry.kind));
    if (!root || root.kind === 'sqlite-profile' || ['source-folder', 'source-problem'].includes(node.kind)) return;
    const item = live.find(root.sourceId ?? root.profileId);
    if (!item || root.kind !== item.kind || item.revision !== (root.sourceRevision ?? root.profileRevision)) return;
    const scope = await scopeOf(item, () => current() && path.every(entry => entry.isCurrent?.() !== false));
    if (!scope) return;
    if (node === root) return sourcePage(scope);
    const { catalog, offline } = scope, schemaRow = path.find(entry => entry.kind === 'source-schema');
    if (!schemaRow || Boolean(schemaRow.lastKnown) !== offline || offline && schemaRow.outlineTicket !== catalog.ticket) return;
    const schema = schemaRow.label;
    if (schemaRow === node) {
      if (!schemas(catalog).some(entry => entry.name === schema)) return;
      const page = { title: schema, heading: ['Schema', schema], rows: [], contents: [] };
      const when = schemaRow.introspectedAt;
      const lines = [...offline ? ['Last known structure.'] : [], ...when ? [`Introspected at ${new Date(when).toLocaleString()}`] : []];
      return lines.length ? { ...page, lines } : page;
    }
    if (node.kind === 'source-name' && nameLists.has(node.elementKind)) return namedPage(scope, schema, node.elementKind, node.element);
    const owner = path.find(entry => entry.objectTarget || entry.diagramTarget);
    const target = offline ? owner?.diagramTarget : owner?.objectTarget;
    let index;
    if (target) {
      if ((target.sourceId ?? target.profileId) !== item.id || (offline ? target.ticket !== catalog.ticket : target.connectionId !== catalog.connectionId) ||
          !Number.isSafeInteger(target.objectIndex) || !same(catalog.objects[target.objectIndex], target.object) ||
          schemaOf(target.object, catalog.connection) !== schema) return;
      index = target.objectIndex;
    } else if (!owner && node.kind === 'source-element' && node.owner) {
      index = unique(catalog.objects.flatMap((object, at) => object.name === node.owner && schemaOf(object, catalog.connection) === schema ? [at] : []));
    }
    if (index === undefined) return;
    if (node === owner) return objectPage(scope, index);
    if (node.kind === 'source-element') return objectPage(scope, index, { kind: node.elementKind, name: node.element.name ?? String(node.label) });
  }

  async function editor(item, model, text, offset, current) {
    if (!item || !trusted() || model && (model.dialect !== item.dialect || !model.database)) return;
    const active = item.active();
    let target = model && active ? editorTarget(text, offset, model) : undefined;
    if (active && !target) return;
    const scope = await scopeOf(item, current);
    if (!scope) return;
    if (scope.offline) {
      model = savedModel(scope, model);
      target = model && editorTarget(text, offset, model);
    }
    if (!target) return;
    const { catalog } = scope;
    if (target.kind === 'routine') return namedPage(scope, model.database, target.kind, target.routine);
    if (target.kind === 'schema') {
      if (!schemas(catalog).some(entry => entry.name === model.database)) return;
      return { title: model.database, rows: location(scope, model.database, catalog.connection.catalog), contents: [], ...scope.offline && lastKnown };
    }
    const index = unique(catalog.objects.flatMap((object, at) => object.name === target.table &&
      schemaOf(object, catalog.connection) === model.database && (!model.catalog || model.catalog === object.catalog) ? [at] : []));
    if (index === undefined) return;
    const view = kindOf(catalog.objects[index].kind).endsWith('view');
    if (!(view ? model.views : model.tables)?.some(entry => entry.name === target.table)) return;
    return objectPage(scope, index, target.kind === 'column' ? { kind: 'column', name: target.column } : undefined);
  }

  return { row, editor, preview };
}

module.exports = { createJdbcDocumentation };
