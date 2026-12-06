'use strict';

const path = require('node:path');

const keyPrefix = 'rocketbrain.savedProviderViewOptions.v1.';
const supported = new Set(['table', 'view']);
const sameFile = (left, right) => process.platform === 'win32'
  ? path.normalize(left || '').toLowerCase() === path.normalize(right || '').toLowerCase()
  : path.normalize(left || '') === path.normalize(right || '');

function createSavedProviderViewOptions({ context, vscode, database, sqlite, duckdb,
  sqliteAdapter, duckDbAdapter, changed = () => {} }) {
  let generation = 0;
  let disposed = false;
  let pending = Promise.resolve();
  const source = () => {
    if (disposed) return null;
    let node = database.selectedDatabaseExplorerItem?.();
    while (node && node.kind !== 'sqlite-profile' && node.kind !== 'duckdb-profile') node = node.parent;
    if (!node || !vscode.workspace.isTrusted) return null;
    const engine = node.kind === 'sqlite-profile' ? 'sqlite' : 'duckdb';
    const profileId = node.profileId;
    const revision = node.profileRevision;
    const adapter = engine === 'sqlite' ? sqliteAdapter : duckDbAdapter;
    const row = adapter?.list().find(item => item.id === profileId && item.revision === revision);
    if (!row) return null;
    if (engine === 'sqlite') {
      const snapshot = sqlite?.source?.();
      const sessionGeneration = sqlite?.sessionGeneration?.();
      if (!snapshot || !Number.isSafeInteger(sessionGeneration) || sessionGeneration < 1 ||
          !sameFile(sqlite.file?.(), row.profile.file)) return null;
      return { engine, profileId, revision, token: snapshot.snapshotSha256, sessionGeneration, generation };
    }
    const session = duckdb?.savedSession?.();
    if (!session || session.profileId !== profileId || session.revision !== revision ||
        session.profileClient !== row.profile.client || session.profileFile !== row.profile.file) return null;
    return { engine, profileId, revision, token: session.sessionToken, generation };
  };
  const key = offer => keyPrefix + offer.engine + ':' + offer.profileId;
  const hidden = offer => {
    const stored = context.workspaceState.get(key(offer));
    return Array.isArray(stored) ? [...new Set(stored.filter(item => supported.has(item)))] : [];
  };
  const guard = offer => {
    const current = source();
    if (!offer || !current || offer.engine !== current.engine ||
        offer.profileId !== current.profileId || offer.revision !== current.revision ||
        offer.token !== current.token || offer.sessionGeneration !== current.sessionGeneration ||
        offer.generation !== current.generation) {
      throw Error('The selected data source changed. Reopen Database Explorer View Options.');
    }
    return current;
  };
  const catalog = async offer => {
    guard(offer);
    const data = await (offer.engine === 'sqlite' ? sqlite.catalog() : duckdb.catalog());
    guard(offer);
    return [...new Set((data.objects || []).map(object => object.kind).filter(kind => supported.has(kind)))];
  };
  const snapshot = async () => {
    const offer = source();
    if (!offer) return null;
    const kinds = (await catalog(offer)).map(kind => ({ kind,
      label: kind === 'table' ? 'Tables' : 'Views' }));
    if (!kinds.length) return { active: false, offer: null, kinds: [],
      inactiveReason: 'This data source has no visible tables or views to filter.',
      options: { hiddenKinds: [] } };
    const observed = new Set(kinds.map(item => item.kind));
    return { active: true, offer, kinds, capabilities: ['filterKinds'],
      options: { hiddenKinds: hidden(offer).filter(kind => observed.has(kind)), groupSchemaObjects: false,
        allNamespaces: false, showEmptyGroups: false, commentsInsteadOfDetails: false,
        schemaRefreshTime: false } };
  };
  const set = request => {
    const work = pending.then(async () => {
      const { offer, id, kind, value, hiddenKinds } = request || {};
      guard(offer);
      if (!['filterKind', 'filterKinds'].includes(id)) throw Error('This data source supports object-kind Filter only.');
      const allowed = new Set(await catalog(offer));
      if (!allowed.size) throw Error('This data source has no visible tables or views to filter.');
      let next;
      if (id === 'filterKind') {
        if (!allowed.has(kind) || typeof value !== 'boolean') throw Error('Choose an observed object kind.');
        next = new Set(hidden(offer).filter(item => allowed.has(item)));
        if (value) next.delete(kind); else next.add(kind);
      } else {
        if (!Array.isArray(hiddenKinds) || hiddenKinds.some(item => !allowed.has(item))) {
          throw Error('Choose observed object kinds.');
        }
        next = new Set(hiddenKinds);
      }
      guard(offer);
      const storageKey = key(offer);
      const previous = context.workspaceState.get(storageKey);
      await context.workspaceState.update(storageKey, [...next].sort());
      try { guard(offer); }
      catch (error) {
        await context.workspaceState.update(storageKey, previous);
        throw error;
      }
      generation++;
      changed();
      return value;
    });
    pending = work.catch(() => {});
    return work;
  };
  const hiddenKindsFor = node => {
    if (disposed) return [];
    if (!node || !['sqlite-profile', 'duckdb-schema'].includes(node.kind)) return [];
    let root = node;
    while (root.parent) root = root.parent;
    if (!['sqlite-profile', 'duckdb-profile'].includes(root.kind)) return [];
    return hidden({ engine: root.kind === 'sqlite-profile' ? 'sqlite' : 'duckdb', profileId: root.profileId });
  };
  return { snapshot, set, hiddenKindsFor, dispose() { disposed = true; generation++; },
    selectionIsSavedProvider: () => {
    let node = database.selectedDatabaseExplorerItem?.();
    while (node) {
      if (typeof node.kind === 'string' && /^(?:sqlite|duckdb)-/u.test(node.kind)) return true;
      node = node.parent;
    }
    return false;
  } };
}

module.exports = { createSavedProviderViewOptions, keyPrefix };
