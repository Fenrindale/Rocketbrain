'use strict';

const { identifier } = require('./schema-rename');
const { qualifiedSqlName } = require('./object-reference');
const { contextOf, isUsable } = require('./object-source');
const { createExplorerViewOptions } = require('./explorer-view-options');
const { sourcesOf } = require('./front-source');
const { createShownSchemas } = require('./shown-schemas');
const { endedByUser } = require('./source-failure');

const prefix = 'rocketbrain.schemaCatalog.';
const maxSchemas = 16;
const maxExcluded = 500;
const maxVisiblePages = 5;
const identityOf = object => JSON.stringify([object.schema, object.kind, object.name]);
// MariaDB keeps a sequence as a table with these columns, and the read of a schema does not say which tables are sequences.
const sequenceColumns = 'next_not_cached_value,minimum_value,maximum_value,start_value,increment,cache_size,cycle_option,cycle_count';
const isSequence = table => table.columns.map(column => column.name).join() === sequenceColumns;

/** The flat list of the original: `id` is an option of explorer-view-options.js; a row without one has nothing behind it here and keeps its recorded mark. */
const OPTION_ROWS = [['View in Groups', [['Databases and Schemas', 'databasesAndSchemas'], ['Server and Database Objects', 'serverObjects'], ['Schema Objects', 'groupSchemaObjects'], ['Object Elements', 'objectElements'],
  ['Schema Objects by Prefix', 'objectsByPrefix'], '-', ['Separate Procedures and Functions', 'separateRoutines'], ['Place Table Elements Under Schema', 'elementsUnderSchema'], ['Use Natural Order When Sorting', 'naturalOrder'],
  ['Sort Folders and Data Sources', 'sortSources']]],
['Show Elements', [['All Namespaces', 'allNamespaces'], ['Empty Groups', 'showEmptyGroups'], ['Single-Object Levels', null, true], ['Generated Objects', 'generatedObjects'], ['Virtual Objects', 'virtualObjects'], ['Query Files', 'queryFiles']]],
['Node Details', [['Comments Instead of Details', 'commentsInsteadOfDetails'], ['Schema Refresh Time', 'schemaRefreshTime'], ['Introspection Level Icons', 'levelIcons'], ['Bold Folders and Data Sources', 'boldSources']]]];

/**
 * The schemas each data source shows and the objects in them. An `at` says which source is meant: its id, or the offer of a row; the source in
 * front only where nothing is given. What was read of a source is there without its connection.
 */
function registerSchemaCatalog(context, vscode, { database, objectSources, desktop = false }) {
  const events = new vscode.EventEmitter(), told = new vscode.EventEmitter();
  const sources = sourcesOf(database);
  const shown = createShownSchemas({ memento: context.workspaceState, recordOf: id => sources.record(id) });
  // For each source: a number that changes with its connection and its choice, the pages its groups stand at, how many pages of names were asked
  // for, and the line its questions wait in.
  const places = new Map();
  let disposed = false;
  const viewOptions = database.explorerViewOptions ?? createExplorerViewOptions({ state: context.workspaceState });
  const allNamespacesEnabled = () => viewOptions.read().allNamespaces;

  function placeOf(id) {
    let place = places.get(id);
    if (!place) places.set(id, place = { generation: 0, cursors: new Map(), pages: 1, pending: Promise.resolve() });
    return place;
  }

  /** What an offer for a source stands on. Without an id the source in front, and nothing while that has no catalog. An offer without an epoch is for a source without a connection. */
  function frame(id) {
    if (!vscode.workspace.isTrusted || disposed) return undefined;
    const record = id === undefined ? sources.front() : sources.record(id);
    const live = record && sources.identity(record.id);
    if (!live && id === undefined) return undefined;
    return { ...live ?? { sourceId: record.id, connection: record.key, epoch: undefined, database: record.profile?.database }, generation: placeOf(record.id).generation };
  }
  const offerOf = at => at === undefined || typeof at === 'string' ? frame(at) : at;

  const CONNECTION = ['sourceId', 'epoch', 'connection', 'database'];
  function isCurrent(offer, fields = ['generation', ...CONNECTION]) {
    let live;
    try { live = offer && frame(offer.sourceId); } catch { /* The source was removed. */ }
    return Boolean(live) && fields.every(field => offer[field] === live[field]);
  }

  function guard(offer, fields) {
    if (!isCurrent(offer, fields)) throw Error('The schema catalog changed. Choose an object from the current connection.');
  }
  /** For work that is about a schema and no row: other schemas may be chosen meanwhile. */
  const guardConnection = offer => guard(offer, CONNECTION);

  /** The questions of one source go one after the other. Those of another source do not wait for them. */
  function queued(offer, action, check = guard) {
    const place = placeOf(offer?.sourceId);
    const result = place.pending.then(async () => {
      check(offer);
      const value = await action();
      check(offer);
      return value;
    });
    place.pending = result.catch(() => {});
    return result;
  }

  const settings = offer => shown.read(offer.sourceId);

  function redraw(sourceId, schema) {
    events.fire();
    told.fire({ sourceId, schema });
  }

  /** Offers of this source fit no more, those of all sources when none is named. */
  function invalidate(sourceId) {
    for (const place of sourceId === undefined ? places.values() : [placeOf(sourceId)]) {
      place.generation++;
      place.cursors.clear();
    }
    redraw(sourceId);
  }

  /** The names of the schemas and the kinds of objects: from the server or, without a connection, as they were read last. */
  async function availableSchemas(offer, check = guard) {
    if (offer.epoch === undefined) {
      const head = await sources.head(offer.sourceId);
      check(offer);
      if (!head?.names) throw Error('The schemas of this data source were not read yet. Refresh it first.');
      // A server of this version has these kinds. Their labels are not kept.
      const { kinds } = await contextOf(async () => ({ rows: [[head.serverVersion, 'information_schema']] }));
      return { names: head.names.filter(name => isUsable(name)), kinds: kinds.filter(item => item.kind !== 'schema'), truncated: Boolean(head.truncated) };
    }
    const names = [];
    let after = '';
    let kinds = [];
    const pages = maxVisiblePages * (allNamespacesEnabled() ? placeOf(offer.sourceId).pages : 1);
    for (let page = 0; page < pages; page++) {
      const observed = await objectSources.listSchemas({ sourceId: offer.sourceId, after });
      check(offer);
      names.push(...observed.items.map(item => item.name));
      kinds = observed.kinds.filter(item => item.kind !== 'schema');
      after = observed.next;
      if (!after) break;
    }
    return { names, kinds, truncated: Boolean(after) };
  }
  const available = async at => { const offer = offerOf(at); return queued(offer, () => availableSchemas(offer)); };

  /** Reads schemas of a source as Refresh does, and connects it first. What could not be read keeps its old contents, and is told here. */
  async function readSchemas(sourceId, schemas, { force = false, front = false } = {}) {
    const { failed } = await sources.refresh(sourceId, { schemas, force, front });
    if (failed.length) throw Error(failed.map(({ schema, text }) => `${schema}: ${text}`).join(' '));
  }
  /** Shows a failure, unless the balloon of its data source did so after `before`, a mark of the told failures (source-states.js). */
  const say = (error, before) => {
    if (!disposed && !endedByUser(error) && !database.toldFailures?.()?.isTold(error, before)) return vscode.window.showErrorMessage('Rocketbrain schema catalog: ' + error.message);
  };

  async function keep(offer, schemas) {
    await shown.write(offer.sourceId, { ...settings(offer), schemas });
    await sources.setShown(offer.sourceId, schemas);
  }

  /** Shows these schemas. What came to it is read while the source is connected; without a connection that waits for the next Refresh. */
  async function select(schemas, at) {
    if (!Array.isArray(schemas) || schemas.length > maxSchemas) throw Error('Choose up to 16 visible schemas.');
    const ordered = [...new Set(schemas.map(schema => identifier(schema, { table: true })))];
    const offer = offerOf(at);
    let before;
    await queued(offer, async () => {
      before = settings(offer).schemas;
      // Nobody can ask now whether a schema that is shown already is still there.
      const visible = new Set([...(await availableSchemas(offer)).names, ...offer.epoch === undefined ? before : []]);
      if (!ordered.every(schema => visible.has(schema))) throw Error('Choose schemas visible to the current account.');
      await keep(offer, ordered);
    });
    invalidate(offer.sourceId);
    const added = ordered.filter(schema => !before.includes(schema));
    const mark = database.toldFailures?.()?.mark();
    if (added.length && offer.epoch !== undefined && sources.refresh) void readSchemas(offer.sourceId, added).catch(error => say(error, mark));
    return ordered;
  }

  async function setAllNamespaces(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Choose whether to show all namespaces.');
    if (allNamespacesEnabled() === enabled) return enabled;
    await viewOptions.set('allNamespaces', enabled);
    for (const place of places.values()) place.pages = 1;
    invalidate();
    return enabled;
  }

  /** The View Options with their marks. */
  function viewOptionsSnapshot() {
    const now = viewOptions.read();
    return { groups: OPTION_ROWS.map(([title, rows]) => ({ title, rows: rows.map(row => row === '-' ? null : { label: row[0], id: row[1], value: row[1] ? now[row[1]] : row[2] }) })),
      kinds: viewOptions.kinds.map(([kind, label]) => ({ kind, label, shown: !now.hiddenKinds.includes(kind) })) };
  }
  const setViewOption = ({ id, value } = {}) => id === 'allNamespaces' ? setAllNamespaces(value) : viewOptions.set(id, value);

  async function loadMoreNamespaces(at) {
    if (!allNamespacesEnabled()) throw Error('Enable All Namespaces first.');
    const offer = offerOf(at);
    const inventory = await queued(offer, () => availableSchemas(offer));
    if (!inventory.truncated) return false;
    placeOf(offer.sourceId).pages++;
    invalidate(offer.sourceId);
    return true;
  }

  /**
   * Reads a schema whole and shows it from then on: for the gray row of All Namespaces, or for { profileId, schema }, as the banner of a console
   * asks for it. That source is connected first. A schema that cannot be read is not shown as an empty one. Answers all that are shown.
   */
  async function introspectSchema(item) {
    const isBanner = item?.kind === undefined && typeof item?.profileId === 'string' && typeof item?.schema === 'string';
    if (!isBanner && item?.kind !== 'uninspectedSchema') throw Error('Choose an uninspected schema in Database Explorer.');
    let offer = isBanner ? frame(item.profileId) : item.schemaCatalogOffer;
    guard(offer);
    if (!isBanner && !allNamespacesEnabled()) throw Error('Enable All Namespaces first.');
    const name = identifier(isBanner ? item.schema : item.schemaName, { table: true });
    if (offer && offer.epoch === undefined) {
      await sources.connect(offer.sourceId, { front: false });
      offer = frame(offer.sourceId);
    }
    const assertRoom = schemas => { if (!schemas.includes(name) && schemas.length >= maxSchemas) throw Error('Choose up to 16 visible schemas.'); };
    // Another console may ask for another schema, and the user may choose some in the list, while this one is read. Each of them is shown.
    await queued(offer, async () => {
      const inventory = await availableSchemas(offer, guardConnection);
      if (!inventory.names.includes(name)) throw Error('Choose a schema visible to the current account.');
      assertRoom(settings(offer).schemas);
    }, guardConnection);
    if (sources.refresh) await readSchemas(offer.sourceId, [name]);
    const changed = await queued(offer, async () => {
      const { schemas } = settings(offer);
      if (schemas.includes(name)) return false;
      assertRoom(schemas);
      await keep(offer, [...schemas, name]);
      return true;
    }, guardConnection);
    if (changed) invalidate(offer.sourceId);
    return settings(offer).schemas;
  }

  /** The schemas of a source that are shown and were read. There are none for the id of a source of another engine. */
  function introspected(id) {
    if (!vscode.workspace.isTrusted || disposed || !sources.has(id)) return [];
    return shown.read(id).schemas.filter(schema => {
      if (!sources.refresh || sources.peek(id, schema)) return true;
      // It may lie on the disk. An event tells when it was found there.
      void Promise.resolve(sources.load(id, schema)).catch(() => {});
      return false;
    });
  }
  /** Whether a schema is one of these, as the server compares its names. */
  function isIntrospected(id, schema) {
    const names = introspected(id);
    return names.includes(schema) || names.length > 0 && sources.peek(id, names[0])?.tableNameCaseSensitive === false && names.some(name => name.toLowerCase() === String(schema).toLowerCase());
  }

  /** The objects of one kind in a schema that was read, or undefined where that read says nothing of them. */
  function objectsIn(catalog, kind) {
    // The views the server makes of itself are among the tables there. They are no tables that can be opened.
    if (catalog.database.toLowerCase() === 'information_schema') return undefined;
    const { tables, views, routines, triggers, coverage = {} } = catalog;
    if (kind === 'table' || kind === 'sequence') return coverage.tables === 'loaded' ? tables.filter(item => isSequence(item) === (kind === 'sequence')) : undefined;
    if (kind === 'view') return coverage.tables === 'loaded' ? views : undefined;
    if (kind === 'procedure' || kind === 'function') return coverage.routines === 'loaded' ? routines.filter(item => item.type === kind.toUpperCase()) : undefined;
    return kind === 'trigger' && coverage.triggers === 'loaded' ? triggers : undefined;
  }

  /** The objects of one kind: all of them out of what was read, with `lastKnown` when they could not be read again, or else a page from the server. */
  async function objectsOf(offer, schema, kind, after) {
    const catalog = await sources.load(offer.sourceId, schema), found = catalog && objectsIn(catalog, kind);
    if (found) {
      const lastKnown = sources.staleReason(offer.sourceId, schema);
      return { items: found.map(item => item.name).filter(name => name > after).sort((one, other) => one < other ? -1 : one > other ? 1 : 0).map(name => ({ schema, name, kind })), next: null, ...lastKnown && { lastKnown } };
    }
    if (offer.epoch === undefined) throw Error('This schema was not read yet. Refresh its data source first.');
    return objectSources.listObjects({ sourceId: offer.sourceId, schema, kind, after });
  }

  async function list(schema, kind, after = '', at) {
    const offer = offerOf(at);
    return queued(offer, async () => {
      const { schemas, excluded } = settings(offer);
      if (!schemas.includes(schema)) throw Error('Choose a schema included in the current catalog.');
      if (typeof kind !== 'string' || kind === 'schema') throw Error('Choose a database object kind.');
      const page = await objectsOf(offer, schema, kind, after || '');
      const hidden = new Set(excluded.map(identityOf));
      return { ...page, items: page.items.filter(item => !hidden.has(identityOf(item))) };
    });
  }

  async function setExcluded(object, exclude, at) {
    if (typeof exclude !== 'boolean') throw Error('Choose whether to hide or show the object.');
    const offer = offerOf(at);
    const value = {
      schema: identifier(object?.schema, { table: true }),
      kind: object?.kind,
      name: identifier(object?.name)
    };
    await queued(offer, async () => {
      const { schemas, excluded } = settings(offer);
      if (exclude) {
        if (!schemas.includes(value.schema) || typeof value.kind !== 'string' || value.kind === 'schema') {
          throw Error('Choose an object in a selected catalog schema.');
        }
        // Verify the kind against this database, without changing the selected schema.
        const { kinds } = offer.epoch === undefined ? await availableSchemas(offer) : await objectSources.listSchemas({ sourceId: offer.sourceId });
        guard(offer);
        if (!kinds.some(kind => kind.kind === value.kind)) throw Error('Choose a supported database object kind.');
      }
      const updated = excluded.filter(item => identityOf(item) !== identityOf(value));
      if (exclude) updated.push(value);
      if (updated.length > maxExcluded) throw Error('Restore another hidden object before hiding more than 500 objects.');
      await shown.write(offer.sourceId, { schemas, excluded: updated });
    });
    invalidate(offer.sourceId);
    return { ...value, excluded: exclude };
  }

  async function open(object, at) {
    const offer = offerOf(at);
    await queued(offer, () => {
      const { schemas, excluded } = settings(offer);
      if (!schemas.includes(object?.schema) || excluded.some(item => identityOf(item) === identityOf(object))) {
        throw Error('Open an included database object from the current catalog.');
      }
    });
    // It connects the source where that is not connected, which makes the offer an old one.
    return objectSources.open(object, { sourceId: offer.sourceId });
  }

  function newItem(label, collapsible, values = {}) {
    return Object.assign(new vscode.TreeItem(label, collapsible), values);
  }

  const { None, Collapsed } = vscode.TreeItemCollapsibleState;
  function objectItem(object, parent) {
    const { offer } = parent;
    const item = newItem(object.name, None, { id: JSON.stringify([offer.connection, identityOf(object)]), parent, object, offer,
      contextValue: 'rocketbrain.schemaCatalogObject' });
    item.command = { command: prefix + 'open', title: 'Open Object Source', arguments: [{ object, offer }] };
    return item;
  }
  const provider = {
    onDidChangeTreeData: events.event,
    getTreeItem: item => item,
    getParent: item => item.parent,
    async getChildren(parent) {
      const offer = parent?.offer ?? frame();
      if (!offer) return [];
      try {
        guard(offer);
        const state = settings(offer);
        if (!parent) {
          const visible = await queued(offer, () => availableSchemas(offer));
          return state.schemas.map(schema => {
            const active = visible.names.includes(schema);
            return newItem(schema, active ? Collapsed : None, { id: JSON.stringify([offer.connection, schema]), schema, offer,
              kinds: visible.kinds, description: active ? (schema === offer.database ? 'SQL default' : undefined) : 'Unavailable',
              contextValue: active ? 'rocketbrain.schemaCatalogSchema' : undefined,
              iconPath: new vscode.ThemeIcon('database') });
          });
        }
        if (parent.kinds) {
          return parent.kinds.map(({ label, kind }) => newItem(label, Collapsed,
            { id: JSON.stringify([offer.connection, parent.schema, kind]), parent, offer, schema: parent.schema, objectKind: kind }));
        }
        if (!parent.objectKind) return [];
        const key = parent.id;
        const trail = placeOf(offer.sourceId).cursors.get(key) || [''];
        const after = trail.at(-1);
        const page = await list(parent.schema, parent.objectKind, after, offer);
        const items = page.items.map(object => objectItem(object, parent));
        const move = (label, cursor) => newItem(label, None, { command: {
          command: prefix + 'page', title: label, arguments: [{ key, trail, cursor, offer }]
        } });
        if (trail.length > 1) items.unshift(move('Previous page', null));
        if (page.next) items.push(move('Next page', page.next));
        return items;
      } catch {
        return isCurrent(offer)
          ? [newItem('Catalog unavailable · refresh to retry', None)] : [];
      }
    }
  };

  function command(name, action) {
    return vscode.commands.registerCommand(prefix + name, async argument => {
      const before = database.toldFailures?.()?.mark();
      try { return await action(argument); }
      catch (error) {
        if (name === 'viewOptions' && argument?.operation) throw error;
        await say(error, before);
      }
    });
  }

  const view = desktop ? vscode.window.createTreeView('rocketbrain.schemaCatalog', { treeDataProvider: provider }) : undefined;
  async function reveal(object, assertSource) {
    const offer = frame();
    const assertCurrent = () => { assertSource(); guard(offer); };
    assertCurrent();
    const schema = (await provider.getChildren()).find(item => item.schema === object.schema);
    assertCurrent();
    if (!view || !schema) throw Error('Include this schema in the Database Explorer catalog first.');
    const kinds = (await provider.getChildren(schema)).filter(item => object.kind ? item.objectKind === object.kind :
      ['table', 'view'].includes(item.objectKind));
    for (const parent of kinds) {
      const trail = [''];
      for (let index = 0; index < maxVisiblePages; index++) {
        const page = await list(schema.schema, parent.objectKind, trail.at(-1), offer);
        assertCurrent();
        const item = page.items.find(candidate => candidate.name === object.name);
        if (item) {
          const { cursors } = placeOf(offer.sourceId);
          if ((cursors.get(parent.id) || ['']).at(-1) !== trail.at(-1)) {
            cursors.set(parent.id, trail);
            events.fire();
          }
          await view.reveal(objectItem(item, parent), { select: true, focus: true });
          return item;
        }
        if (!page.next) break;
        trail.push(page.next);
      }
    }
    throw Error('This object is absent from the first five pages of its visible catalog group.');
  }
  /** The source of a row or a request. One that names none is of a connection without a saved source: that is the one in front, or it is gone. */
  function sourceOf(item) {
    if (item === undefined || item === null) return undefined;
    const id = item.offer?.sourceId ?? item.schemaCatalogOffer?.sourceId ?? item.profileId ?? item.catalogProfileId;
    if (id !== undefined) return id;
    const front = frame();
    if (!front || (item.offer ?? item.schemaCatalogOffer)?.connection !== front.connection && item.catalogConnection !== front.connection) {
      throw Error('Choose a data source in Database Explorer.');
    }
    return front.sourceId;
  }
  /** Refresh on a row reads its schema, and elsewhere all that the source shows. */
  async function refresh(item) {
    const id = sourceOf(item) ?? sources.front()?.id, schema = item?.schemaName ?? item?.schema;
    if (sources.refresh && id !== undefined) await readSchemas(id, schema === undefined ? undefined : [schema], { force: true, front: true });
    else invalidate(id);
  }
  const subscriptions = [events, told, sources.onDidChange(({ sourceId, kind, schema, from }) => {
    if (kind === 'connected' || kind === 'disconnected') invalidate(sourceId);
    // One schema was read or found, or the list of them. The offers stay good: the connection and the choice are the same.
    else if (kind === 'contents' || from === 'front') redraw(sourceId, schema);
  }),
    view ?? vscode.window.registerTreeDataProvider('rocketbrain.schemaCatalog', provider),
    command('select', async item => {
      const offer = frame(sourceOf(item));
      const visible = await queued(offer, () => availableSchemas(offer));
      const selected = new Set(settings(offer).schemas);
      const choices = visible.names.map(label => ({ label, picked: selected.has(label) }));
      const desired = await vscode.window.showQuickPick(choices, { canPickMany: true,
        title: 'Choose Up To 16 Catalog Schemas',
        placeHolder: visible.truncated ? `Showing the first ${visible.names.length} visible schemas` : 'Select schemas to explore together' });
      if (desired) return select(desired.map(item => item.label), offer);
    }),
    command('viewOptions', async request => {
      if (request?.operation === 'snapshot') return viewOptionsSnapshot();
      if (request?.operation === 'set') return setViewOption(request);
      const snapshot = viewOptionsSnapshot(), check = (label, value, more) => ({ label: (value ? '$(check) ' : '') + label, value, ...more });
      const chosen = await vscode.window.showQuickPick([{ label: 'Filter' }, ...snapshot.groups.flatMap(group => group.rows.filter(row => row?.id).map(row => check(row.label, row.value, { id: row.id, description: group.title })))], { title: 'View Options' });
      if (chosen?.id) return setViewOption({ id: chosen.id, value: !chosen.value });
      if (!chosen) return;
      const kinds = await vscode.window.showQuickPick(snapshot.kinds.map(item => ({ label: item.label, kind: item.kind, picked: item.shown })), { title: 'Filter', canPickMany: true });
      if (kinds) return setViewOption({ id: 'hiddenKinds', value: snapshot.kinds.map(item => item.kind).filter(kind => !kinds.some(item => item.kind === kind)) });
    }),
    command('toggleAllNamespaces', value => setAllNamespaces(value === undefined ? !allNamespacesEnabled() : value)),
    command('loadMoreNamespaces', item => loadMoreNamespaces(item?.schemaCatalogOffer)),
    command('introspectSchema', introspectSchema),
    command('introspectedSchemas', item => introspected(item?.profileId)),
    command('open', item => open(item?.object, item?.offer)),
    command('copyReference', item => {
      item ??= view?.visible ? view.activeItem : undefined;
      if (!item?.offer) return;
      guard(item?.offer);
      const { schemas, excluded } = settings(item.offer);
      const schema = item.object?.schema ?? item.schema;
      if (!schemas.includes(schema) || (item.object && excluded.some(object => identityOf(object) === identityOf(item.object)))) {
        throw Error('Choose an included database object from the current catalog.');
      }
      return vscode.env.clipboard.writeText(qualifiedSqlName('mysql', schema, ...(item.object ? [item.object.name] : [])));
    }),
    command('hide', item => setExcluded(item?.object, true, item?.offer)),
    command('restore', async () => {
      const offer = frame();
      guard(offer);
      const choices = settings(offer).excluded.map(object => ({ label: object.name,
        description: object.schema + ' · ' + object.kind, object }));
      const chosen = await vscode.window.showQuickPick(choices, { title: 'Restore Hidden Database Object' });
      if (chosen) return setExcluded(chosen.object, false, offer);
    }),
    command('refresh', refresh),
    command('page', ({ key, trail, cursor, offer } = {}) => {
      guard(offer);
      const { cursors } = placeOf(offer.sourceId);
      if ((cursors.get(key) || ['']).at(-1) !== trail?.at(-1)) return;
      cursors.set(key, cursor === null ? trail.slice(0, -1) : [...trail, cursor]);
      events.fire();
    })
  ];
  if (view) subscriptions.push(command('openFocused', () => {
    const item = view.activeItem;
    if (view.visible && item?.object) return open(item.object, item.offer);
  }));

  return { select, list, open, setExcluded, reveal, frame, available, refresh, isIntrospected,
    /** listener({ sourceId, schema }): without a schema the list or the choice of the source is new, without a source all of them. */
    onDidChange: told.event,
    allNamespacesEnabled, setAllNamespaces, loadMoreNamespaces, introspectSchema,
    viewOptionsSnapshot, setViewOption,
    currentOffer: frame,
    captureFocusedSchema() {
      const item = view?.visible && view.activeItem;
      if (!item?.offer || !item.object && !item.objectKind && item.contextValue !== 'rocketbrain.schemaCatalogSchema') return;
      const schema = item.object?.schema ?? item.schema;
      const assertCurrent = () => {
        guard(item.offer);
        const { schemas, excluded } = settings(item.offer);
        if (!view.visible || view.activeItem?.id !== item.id || !schemas.includes(schema) ||
            item.object && excluded.some(object => identityOf(object) === identityOf(item.object))) {
          throw Error('The focused schema changed. Open Generate again.');
        }
      };
      assertCurrent();
      return { schema, ...(item.object?.kind === 'table' && { table: item.object.name }), assertCurrent };
    },
    visibleSchemas: available,
    /** { schemas, excluded } of a source, connected or not; null while no source is in front and none was named. */
    selection(id) { const offer = frame(id); return offer ? settings(offer) : null; },
    dispose() {
      if (disposed) return;
      disposed = true;
      places.clear();
      for (const subscription of subscriptions) subscription.dispose();
    } };
}

module.exports = { registerSchemaCatalog };
