'use strict';

const { identifier } = require('./schema-rename');
const { qualifiedSqlName } = require('./object-reference');
const { createSavedProviderViewOptions } = require('./saved-provider-view-options');

const prefix = 'rocketbrain.schemaCatalog.';
const allNamespacesKey = prefix + 'allNamespaces.v1';
const viewOptionsKey = prefix + 'viewOptions.v1.';
const viewDefaults = Object.freeze({ groupSchemaObjects: true, showEmptyGroups: true,
  commentsInsteadOfDetails: false, schemaRefreshTime: false });
const maxSchemas = 16;
const maxExcluded = 500;
const maxVisiblePages = 5;
const identityOf = object => JSON.stringify([object.schema, object.kind, object.name]);

function registerSchemaCatalog(context, vscode, { database, objectSources, sqlite, duckdb,
  dbConnections, desktop = false }) {
  const events = new vscode.EventEmitter();
  const cursors = new Map();
  let generation = 0;
  let disposed = false;
  let pending = Promise.resolve();
  let namespacePageCount = 1;
  const savedViewOptions = createSavedProviderViewOptions({ context, vscode, database, sqlite, duckdb,
    sqliteAdapter: dbConnections?.sqliteDialogAdapter,
    duckDbAdapter: dbConnections?.duckDbDialogAdapter, changed: invalidate });
  const allNamespacesEnabled = () => context.workspaceState.get(allNamespacesKey) === true;

  function treeViewOptions(offer = frame()) {
    const stored = offer && context.workspaceState.get(viewOptionsKey + offer.connection);
    const hiddenKinds = Array.isArray(stored?.hiddenKinds) ? stored.hiddenKinds.filter(kind =>
      typeof kind === 'string' && /^[a-z][a-z-]{0,30}$/.test(kind)) : [];
    return { ...viewDefaults, ...Object.fromEntries(Object.keys(viewDefaults).map(key =>
      [key, typeof stored?.[key] === 'boolean' ? stored[key] : viewDefaults[key]])),
      hiddenKinds: [...new Set(hiddenKinds)], allNamespaces: allNamespacesEnabled() };
  }

  function frame() {
    const live = database.liveCatalogIdentity();
    return vscode.workspace.isTrusted && !disposed && live && { ...live, generation };
  }

  function guard(offer) {
    const live = frame();
    if (!live || !offer || offer.generation !== live.generation || offer.epoch !== live.epoch ||
        offer.connection !== live.connection || offer.database !== live.database) {
      throw Error('The schema catalog changed. Choose an object from the current connection.');
    }
  }

  function queued(offer, action) {
    const result = pending.then(async () => {
      guard(offer);
      const value = await action();
      guard(offer);
      return value;
    });
    pending = result.catch(() => {});
    return result;
  }

  function settings(offer) {
    return context.workspaceState.get(prefix + offer.connection) || { schemas: [offer.database], excluded: [] };
  }

  function invalidate() {
    generation++;
    cursors.clear();
    events.fire();
  }

  async function availableSchemas(offer) {
    const names = [];
    let after = '';
    let kinds = [];
    const pages = maxVisiblePages * (allNamespacesEnabled() ? namespacePageCount : 1);
    for (let page = 0; page < pages; page++) {
      const observed = await objectSources.listSchemas({ after });
      guard(offer);
      names.push(...observed.items.map(item => item.name));
      kinds = observed.kinds.filter(item => item.kind !== 'schema');
      after = observed.next;
      if (!after) break;
    }
    return { names, kinds, truncated: Boolean(after) };
  }

  async function select(schemas, offer = frame()) {
    if (!Array.isArray(schemas) || schemas.length > maxSchemas) throw Error('Choose up to 16 visible schemas.');
    const ordered = [...new Set(schemas.map(schema => identifier(schema, { table: true })))];
    await queued(offer, async () => {
      const visible = new Set((await availableSchemas(offer)).names);
      if (!ordered.every(schema => visible.has(schema))) throw Error('Choose schemas visible to the current account.');
      const { excluded } = settings(offer);
      await context.workspaceState.update(prefix + offer.connection, { schemas: ordered, excluded });
    });
    invalidate();
    return ordered;
  }

  async function setAllNamespaces(enabled) {
    if (typeof enabled !== 'boolean') throw Error('Choose whether to show all namespaces.');
    if (allNamespacesEnabled() === enabled) return enabled;
    await context.workspaceState.update(allNamespacesKey, enabled);
    namespacePageCount = 1;
    invalidate();
    return enabled;
  }

  async function viewOptionsSnapshot() {
    if (savedViewOptions.selectionIsSavedProvider()) {
      return await savedViewOptions.snapshot() || { offer: null, kinds: [],
        options: treeViewOptions(null), active: false,
        inactiveReason: 'Open the selected saved data source to configure View Options.' };
    }
    const offer = frame();
    if (!offer) return { offer: null, kinds: [], options: treeViewOptions(null), active: false };
    const kinds = await queued(offer, async () => {
      const result = await objectSources.listSchemas({ after: '' });
      return result.kinds.filter(item => item.kind !== 'schema').map(item => ({ kind: item.kind, label: item.label }));
    });
    return { offer, kinds, options: treeViewOptions(offer), active: true };
  }

  async function setViewOption(request) {
    if (request?.offer?.engine === 'sqlite' || request?.offer?.engine === 'duckdb') {
      return savedViewOptions.set(request);
    }
    const { offer, id, value, kind } = request || {};
    if (id !== 'filterKinds' && typeof value !== 'boolean') {
      throw Error('Choose whether to show this Database Explorer option.');
    }
    guard(offer);
    if (id === 'allNamespaces') return setAllNamespaces(value);
    const current = treeViewOptions(offer);
    const next = { ...current };
    delete next.allNamespaces;
    if (id === 'filterKind' || id === 'filterKinds') {
      if (id === 'filterKind' && typeof kind !== 'string') throw Error('Choose a database object type to filter.');
      const { kinds } = await queued(offer, async () => objectSources.listSchemas({ after: '' }));
      const allowed = new Set(kinds.filter(item => item.kind !== 'schema').map(item => item.kind));
      if (id === 'filterKind' && !allowed.has(kind)) {
        throw Error('Choose an object type supported by this database.');
      }
      if (id === 'filterKinds' && (!Array.isArray(request.hiddenKinds) ||
          request.hiddenKinds.some(item => typeof item !== 'string' || !allowed.has(item)))) {
        throw Error('Choose object types supported by this database.');
      }
      const hidden = id === 'filterKinds' ? new Set(request.hiddenKinds) : new Set(current.hiddenKinds);
      if (id === 'filterKind') { if (value) hidden.delete(kind); else hidden.add(kind); }
      next.hiddenKinds = [...hidden].sort();
    } else if (Object.hasOwn(viewDefaults, id)) {
      next[id] = value;
    } else throw Error('Choose a supported Database Explorer view option.');
    await queued(offer, () => context.workspaceState.update(viewOptionsKey + offer.connection, next));
    invalidate();
    return value;
  }

  async function loadMoreNamespaces(offer = frame()) {
    if (!allNamespacesEnabled()) throw Error('Enable All Namespaces first.');
    const inventory = await queued(offer, () => availableSchemas(offer));
    if (!inventory.truncated) return false;
    namespacePageCount++;
    invalidate();
    return true;
  }

  async function introspectSchema(item) {
    if (item?.kind !== 'uninspectedSchema') throw Error('Choose an uninspected schema in Database Explorer.');
    const offer = item?.schemaCatalogOffer;
    guard(offer);
    if (!allNamespacesEnabled()) throw Error('Enable All Namespaces first.');
    const name = identifier(item?.schemaName, { table: true });
    const { selected, changed } = await queued(offer, async () => {
      const inventory = await availableSchemas(offer);
      if (!inventory.names.includes(name)) throw Error('Choose a schema visible to the current account.');
      const { schemas, excluded } = settings(offer);
      if (schemas.includes(name)) return { selected: schemas, changed: false };
      if (schemas.length >= maxSchemas) throw Error('Choose up to 16 visible schemas.');
      const selected = [...schemas, name];
      await context.workspaceState.update(prefix + offer.connection, { schemas: selected, excluded });
      return { selected, changed: true };
    });
    if (changed) invalidate();
    return selected;
  }

  async function list(schema, kind, after = '', offer = frame()) {
    return queued(offer, async () => {
      const { schemas, excluded } = settings(offer);
      if (!schemas.includes(schema)) throw Error('Choose a schema included in the current catalog.');
      if (typeof kind !== 'string' || kind === 'schema') throw Error('Choose a database object kind.');
      const { items, next } = await objectSources.listObjects({ schema, kind, after });
      const hidden = new Set(excluded.map(identityOf));
      return { items: items.filter(item => !hidden.has(identityOf(item))), next };
    });
  }

  async function setExcluded(object, exclude, offer = frame()) {
    if (typeof exclude !== 'boolean') throw Error('Choose whether to hide or show the object.');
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
        const { kinds } = await objectSources.listSchemas();
        guard(offer);
        if (!kinds.some(kind => kind.kind === value.kind)) throw Error('Choose a supported database object kind.');
      }
      const updated = excluded.filter(item => identityOf(item) !== identityOf(value));
      if (exclude) updated.push(value);
      if (updated.length > maxExcluded) throw Error('Restore another hidden object before hiding more than 500 objects.');
      await context.workspaceState.update(prefix + offer.connection, { schemas, excluded: updated });
    });
    invalidate();
    return { ...value, excluded: exclude };
  }

  async function open(object, offer = frame()) {
    return queued(offer, () => {
      const { schemas, excluded } = settings(offer);
      if (!schemas.includes(object?.schema) || excluded.some(item => identityOf(item) === identityOf(object))) {
        throw Error('Open an included database object from the current catalog.');
      }
      return objectSources.open(object);
    });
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
        const trail = cursors.get(key) || [''];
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
        return frame()?.generation === offer.generation
          ? [newItem('Catalog unavailable · refresh to retry', None)] : [];
      }
    }
  };

  function command(name, action) {
    return vscode.commands.registerCommand(prefix + name, async argument => {
      try { return await action(argument); }
      catch (error) {
        if (name === 'viewOptions' && argument?.operation) throw error;
        if (!disposed) await vscode.window.showErrorMessage('Rocketbrain schema catalog: ' + error.message);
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
  const subscriptions = [events, database.onDidChangeDatabase(invalidate),
    view ?? vscode.window.registerTreeDataProvider('rocketbrain.schemaCatalog', provider),
    command('select', async () => {
      const offer = frame();
      const visible = await queued(offer, () => availableSchemas(offer));
      const selected = new Set(settings(offer).schemas);
      const choices = visible.names.map(label => ({ label, picked: selected.has(label) }));
      const desired = await vscode.window.showQuickPick(choices, { canPickMany: true,
        title: 'Choose Up To 16 Catalog Schemas',
        placeHolder: visible.truncated ? 'Showing the first 500 visible schemas' : 'Select schemas to explore together' });
      if (desired) return select(desired.map(item => item.label), offer);
    }),
    command('viewOptions', async request => {
      if (request?.operation === 'snapshot') return viewOptionsSnapshot();
      if (request?.operation === 'set') return setViewOption(request);
      const snapshot = await viewOptionsSnapshot();
      if (!snapshot.active) {
        return vscode.window.showInformationMessage(snapshot.inactiveReason ||
          'Connect a MySQL/MariaDB data source to configure Database Explorer View Options.');
      }
      const categories = [
        { label: 'Filter', id: 'filter' },
        { label: 'View in Groups', id: 'groups' },
        { label: 'Show Elements', id: 'elements' },
        { label: 'Node Details', id: 'details' }
      ];
      const category = await vscode.window.showQuickPick(snapshot.capabilities ?
        categories.filter(item => item.id === 'filter' && snapshot.capabilities.includes('filterKinds')) :
        categories, { title: 'View Options' });
      if (!category) return;
      const check = (label, id, value, kind) => ({ label: `${value ? '$(check) ' : ''}${label}`,
        id, kind, value, description: value ? 'On' : 'Off' });
      let choices = [];
      if (category.id === 'filter') choices = snapshot.kinds.map(item =>
        check(item.label, 'filterKind', !snapshot.options.hiddenKinds.includes(item.kind), item.kind));
      if (category.id === 'groups') choices = [
        check('Schema Objects', 'groupSchemaObjects', snapshot.options.groupSchemaObjects)];
      if (category.id === 'elements') choices = [
        check('All Namespaces', 'allNamespaces', snapshot.options.allNamespaces),
        check('Empty Groups', 'showEmptyGroups', snapshot.options.showEmptyGroups)];
      if (category.id === 'details') choices = [
        check('Comments Instead of Details', 'commentsInsteadOfDetails', snapshot.options.commentsInsteadOfDetails),
        check('Schema Refresh Time', 'schemaRefreshTime', snapshot.options.schemaRefreshTime)];
      if (!choices.length) return;
      const chosen = await vscode.window.showQuickPick(choices, { title: `View Options › ${category.label}` });
      if (chosen) return setViewOption({ offer: snapshot.offer, id: chosen.id, kind: chosen.kind,
        value: !chosen.value });
    }),
    command('toggleAllNamespaces', value => setAllNamespaces(value === undefined ? !allNamespacesEnabled() : value)),
    command('loadMoreNamespaces', item => loadMoreNamespaces(item?.schemaCatalogOffer ?? frame())),
    command('introspectSchema', introspectSchema),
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
    command('refresh', invalidate),
    command('page', ({ key, trail, cursor, offer } = {}) => {
      guard(offer);
      if ((cursors.get(key) || ['']).at(-1) !== trail?.at(-1)) return;
      cursors.set(key, cursor === null ? trail.slice(0, -1) : [...trail, cursor]);
      events.fire();
    })
  ];
  if (view) subscriptions.push(command('openFocused', () => {
    const item = view.activeItem;
    if (view.visible && item?.object) return open(item.object, item.offer);
  }));

  return { select, list, open, setExcluded, reveal, onDidChange: events.event,
    allNamespacesEnabled, setAllNamespaces, loadMoreNamespaces, introspectSchema,
    treeViewOptions, viewOptionsSnapshot, setViewOption,
    savedProviderHiddenKindsFor: savedViewOptions.hiddenKindsFor,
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
    visibleSchemas() { const offer = frame(); return queued(offer, () => availableSchemas(offer)); },
    selection() { const offer = frame(); return offer ? structuredClone(settings(offer)) : null; },
    dispose() {
      if (disposed) return;
      disposed = true;
      savedViewOptions.dispose();
      cursors.clear();
      for (const subscription of subscriptions) subscription.dispose();
    } };
}

module.exports = { registerSchemaCatalog };
