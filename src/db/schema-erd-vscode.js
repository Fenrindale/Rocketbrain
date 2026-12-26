'use strict';

const { randomBytes, randomUUID } = require('node:crypto');
const { tableInventory, buildDiagram, linkedCatalog, defaultLayout, normalizeLayout, parseLayout, maxLayoutBytes,
  digest, scopeKey, maxLogical, logicalRelation, logicalEdges, logicalKey } = require('./schema-erd');
const { diagramHtml } = require('./schema-erd-view');
const { crossLogicalKey, maxCrossLogical, maxPairs, compatibleColumns, sameMapping, readSaved } = require('./cross-schema-logical');
const { subjectAt } = require('./live/console-completion');
const { rowAction } = require('./row-action');

const layoutsKey = 'rocketbrain.schemaDiagram.layouts.v1';
const maxSavedScopes = 24;
// The foreign keys of at most so many tables of a data source with a connection of its own are read for its diagram.
const maxLinkedTables = 200;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngEnd = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);

function parseDiagramPng(value) {
  const maximum = 6 * 1024 * 1024;
  if (typeof value !== 'string' || value.length > maximum * 4 / 3 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('The diagram PNG could not be exported within 6 MiB.');
  }
  const data = Buffer.from(value, 'base64');
  if (data.length < 45 || !data.subarray(0, 8).equals(pngSignature) || !data.subarray(-12).equals(pngEnd) ||
      data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') throw new Error('The diagram PNG is incomplete.');
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096 || data.toString('base64') !== value) {
    throw new Error('The diagram PNG has an unexpected size or encoding.');
  }
  return { data, width, height };
}

function registerSchemaDiagrams(context, vscode, { database, live = () => undefined }) {
  let epoch, generation = 0, disposed = false, pending, refreshing = false;
  // One editor tab for each subject, a table or a whole data source, as in DataGrip 2026.3 (_local/qa-0344/observed.md).
  // A tab keeps its subject: its frame goes when the connected catalog changes, and comes back when the catalog is refreshed.
  const tabs = new Map();
  let popupFrame, popupPanel;
  const subscriptions = [];
  const crossReviews = new Map();

  function trusted() {
    if (disposed || !vscode.workspace.isTrusted) throw new Error('Open a trusted workspace to use the schema diagram.');
  }

  function getCollection(key) {
    const collection = context.workspaceState.get(key, []);
    if (!Array.isArray(collection) || collection.length > maxSavedScopes) throw new Error('The saved diagram collection has an unsupported format.');
    return collection;
  }

  function getRecord(key, identity) {
    return getCollection(key).find(record => record?.identity === identity);
  }

  async function store(key, identity, value, expectedRevision) {
    const collection = getCollection(key), previous = collection.find(record => record?.identity === identity);
    if (previous?.revision !== expectedRevision) throw new Error('The saved diagram state changed. Reopen the diagram.');
    const next = collection.filter(record => record?.identity !== identity);
    if (value === undefined) {
      if (previous) await context.workspaceState.update(key, next);
      return undefined;
    }
    if (next.length >= maxSavedScopes) throw new Error('The workspace has 24 saved diagram scopes. Clear unused positions or relationships first.');
    const revision = randomUUID(), current = { identity, value, revision };
    await context.workspaceState.update(key, [...next, current]);
    return revision;
  }

  // source: a data source with a connection of its own, as readLive gives it; without one, the connected MySQL or MariaDB catalog.
  function capture(focus, source) {
    trusted();
    if (source) {
      const diagram = buildDiagram(source.catalog, { focus }), layoutScope = digest(['live-v1', source.id, diagram.identity]);
      const savedLayout = getRecord(layoutsKey, layoutScope), placement = defaultLayout(diagram);
      let layout = placement;
      if (savedLayout) { try { layout = normalizeLayout(diagram, savedLayout.value); } catch { /* Older layout entries can be replaced. */ } }
      return { token: randomUUID(), epoch, generation, source, name: source.name, catalog: source.catalog, diagram, layout, placement, layoutScope, profileScope: null, records: [],
        layoutRevision: savedLayout?.revision };
    }
    const catalog = database.catalogSnapshot();
    tableInventory(catalog);
    const profileScope = scopeKey(catalog, database.activeConnectionProfile?.());
    const savedRelations = profileScope ? getRecord(logicalKey, profileScope) : undefined;
    const records = savedRelations?.value || [];
    const diagram = buildDiagram(catalog, { focus, logical: logicalEdges(catalog, records) });
    const layoutScope = digest([profileScope, diagram.identity]);
    const savedLayout = getRecord(layoutsKey, layoutScope), placement = defaultLayout(diagram);
    let layout = placement;
    if (savedLayout) {
      try { layout = normalizeLayout(diagram, savedLayout.value); } catch { /* Older layout entries can be replaced. */ }
    }
    return { token: randomUUID(), epoch, generation, name: database.activeConnectionProfile?.()?.name || catalog.database, catalog, diagram, layout, placement, layoutScope, profileScope, records,
      layoutRevision: savedLayout?.revision, logicalRevision: savedRelations?.revision };
  }

  function tabOf(token) {
    for (const tab of tabs.values()) if (tab.frame && tab.frame.token === token) return tab;
  }

  function active(token) {
    trusted();
    const frame = tabOf(token)?.frame;
    if (!frame || !frame.source && frame.generation !== generation) throw new Error('The catalog changed. Reopen the diagram.');
    return frame;
  }

  function post(tab, message) { void tab?.panel.webview.postMessage(message); }

  // A diagram of the connected catalog drawn again, as after a refresh or a change of its logical relationships.
  function recapture(tab) {
    try { tab.frame = capture(tab.focus); publish(tab.frame, true); }
    catch (error) { tab.frame = undefined; post(tab, { type: 'stale', text: error.message }); }
  }

  function publish(current, keepPositions = false) {
    post(tabOf(current.token), { type: 'diagram', token: current.token, diagram: current.diagram, layout: current.layout, defaultLayout: current.placement,
      keepPositions, logicalAvailable: Boolean(current.profileScope) });
  }

  function focusFromExplorer(item) {
    if (!item) return undefined;
    if (item.kind && !['profile', 'database', 'schema', 'table', 'column'].includes(item.kind)) {
      throw new Error('Select an object from the active schema for this diagram.');
    }
    const catalog = database.catalogSnapshot();
    tableInventory(catalog);
    const profile = database.activeConnectionProfile?.();
    if (item.kind === 'profile' && (item.profileId !== profile?.id ||
        item.profileDatabase !== undefined && item.profileDatabase !== catalog.database)) {
      throw new Error('Connect to the selected data source before opening its diagram.');
    }
    if (item.catalogConnection !== undefined) {
      const live = database.liveCatalogIdentity?.();
      if (!live || !database.liveCatalogSnapshot?.() ||
          item.catalogConnection !== live.connection || item.catalogEpoch !== live.epoch ||
          item.catalogDatabase !== live.database || item.schemaName && item.schemaName !== live.database ||
          item.catalogProfileId !== (profile?.id ?? undefined)) {
        throw new Error('The selected database object changed. Select it again.');
      }
    }
    if (!item.table) return undefined;
    const observed = tableInventory(catalog).find(value => value.name === item.table.name &&
      (!item.table.kind || value.kind === item.table.kind));
    if (!observed || item.catalogTableFingerprint &&
        (JSON.stringify(observed) !== item.catalogTableFingerprint ||
          JSON.stringify(item.table) !== item.catalogTableFingerprint)) {
      throw new Error('The selected table or view changed. Refresh and select it again.');
    }
    return observed.name;
  }

  function status(token, text) {
    post(tabOf(token), { type: 'status', token, text });
  }

  function exclusive(action) {
    trusted();
    if (pending) throw new Error('Finish the current diagram action first.');
    const work = Promise.resolve().then(action);
    pending = work;
    return work.finally(() => { if (pending === work) pending = undefined; });
  }

  async function selectFocus(initial, allowPrompt, source) {
    try { return capture(initial, source); }
    catch (error) {
      if (!allowPrompt || initial !== undefined || error.code !== 'ROCKETBRAIN_DIAGRAM_SIZE') throw error;
      const ticket = generation;
      const catalog = source?.catalog ?? database.catalogSnapshot();
      const selected = await vscode.window.showQuickPick(tableInventory(catalog).map(table => table.name),
        { title: 'Select an entity and its immediate relationships' });
      if (selected === undefined) return;
      if (!source && ticket !== generation) throw new Error('The catalog changed while selecting a diagram.');
      return capture(selected, source);
    }
  }

  async function openDiagram({ focus, allowPrompt = false, source, title } = {}) {
    return exclusive(async () => {
      const current = await selectFocus(focus, allowPrompt, source);
      if (!current) return;
      trusted();
      if (!source && current.generation !== generation) throw new Error('The catalog changed while opening the diagram.');
      const key = JSON.stringify([current.source?.id ?? null, current.diagram.focus ?? null]);
      let tab = tabs.get(key);
      const frame = tab?.frame;
      if (frame && frame.generation === current.generation && frame.diagram.identity === current.diagram.identity &&
          frame.layoutRevision === current.layoutRevision && frame.logicalRevision === current.logicalRevision &&
          digest(frame.diagram.edges) === digest(current.diagram.edges)) {
        tab.panel.title = current.diagram.focus || title || current.name;
        tab.panel.reveal?.();
        return { token: frame.token, diagram: structuredClone(frame.diagram), layout: structuredClone(frame.layout) };
      }
      if (!tab) {
        // DataGrip 2026.3 names the tab after the table, or after the data source.
        const panel = vscode.window.createWebviewPanel('rocketbrain.schemaDiagram', current.diagram.focus || title || current.name, vscode.ViewColumn.One, {
          enableScripts: true, retainContextWhenHidden: true, localResourceRoots: []
        });
        tab = { key, panel, frame: current, focus: current.diagram.focus || undefined };
        tabs.set(key, tab);
        const shown = tab, messages = panel.webview.onDidReceiveMessage(message => receive(message, shown));
        panel.onDidDispose(() => {
          messages.dispose();
          if (tabs.get(key) === shown) tabs.delete(key);
        });
        panel.webview.html = diagramHtml(randomBytes(24).toString('hex'));
      } else { tab.frame = current; tab.panel.reveal?.(); publish(current); }
      tab.panel.title = current.diagram.focus || title || current.name;
      return { token: current.token, diagram: structuredClone(current.diagram), layout: structuredClone(current.layout) };
    });
  }

  async function openPopup({ focus, allowPrompt = false, source, title } = {}) {
    return exclusive(async () => {
      const current = await selectFocus(focus, allowPrompt, source);
      if (!current) return;
      trusted();
      if (!source && current.generation !== generation) throw new Error('The catalog changed while opening the diagram.');
      popupPanel?.dispose();
      popupFrame = current;
      const shown = vscode.window.createWebviewPanel('rocketbrain.schemaDiagramPopup',
        `Visualization for ${current.diagram.focus || title || current.name}`,
        { viewColumn: vscode.ViewColumn?.Beside ?? vscode.ViewColumn?.One, preserveFocus: false },
        { enableScripts: true, retainContextWhenHidden: false, localResourceRoots: [] });
      popupPanel = shown;
      const messages = shown.webview.onDidReceiveMessage(message => {
        if (shown !== popupPanel) return;
        if (message?.type === 'ready') {
          void shown.webview.postMessage({ type: 'diagram', token: current.token, diagram: current.diagram,
            layout: current.layout, defaultLayout: current.placement, popup: true, logicalAvailable: false });
        } else if (message?.type === 'closePopup' && message.token === popupFrame?.token) shown.dispose();
      });
      shown.onDidDispose(() => {
        messages.dispose();
        if (popupPanel === shown) { popupPanel = undefined; popupFrame = undefined; }
      });
      shown.webview.html = diagramHtml(randomBytes(24).toString('hex'));
      return { token: current.token, diagram: structuredClone(current.diagram), layout: structuredClone(current.layout) };
    });
  }

  async function saveLayout(token, next) {
    const current = active(token);
    if (!vscode.workspace.workspaceFile && !vscode.workspace.workspaceFolders?.length) throw new Error('Open a workspace or folder before saving diagram positions.');
    const layout = normalizeLayout(current.diagram, next);
    const customized = JSON.stringify(layout) !== JSON.stringify(current.placement);
    current.layoutRevision = await store(layoutsKey, current.layoutScope, customized ? layout : undefined, current.layoutRevision);
    current.layout = layout;
    status(token, 'Layout saved in this workspace');
    return structuredClone(layout);
  }

  function layoutDocument(token, layout) {
    const current = active(token);
    return Buffer.from(JSON.stringify(normalizeLayout(current.diagram, layout), null, 2) + '\n');
  }

  function importLayout(token, bytes) {
    const layout = parseLayout(active(token).diagram, bytes);
    post(tabOf(token), { type: 'layout', token, layout });
    return structuredClone(layout);
  }

  async function exportLayoutFile(token, layout) {
    const body = layoutDocument(token, layout);
    const target = await vscode.window.showSaveDialog({ filters: { 'Diagram layout': ['json'] } });
    if (!target) return;
    active(token);
    await vscode.workspace.fs.writeFile(target, body);
    status(token, 'Layout exported');
  }

  async function importLayoutFile(token) {
    const sources = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { 'Diagram layout': ['json'] } });
    if (!sources?.length) return;
    active(token);
    const source = sources[0];
    if ((await vscode.workspace.fs.stat(source)).size > maxLayoutBytes) throw new Error('Choose a diagram layout of at most 64 KiB.');
    const body = await vscode.workspace.fs.readFile(source);
    return importLayout(token, body);
  }

  async function exportPng(token, image) {
    const { data, width, height } = parseDiagramPng(image);
    const target = await vscode.window.showSaveDialog({ filters: { 'PNG image': ['png'] } });
    if (!target) return;
    active(token);
    await vscode.workspace.fs.writeFile(target, data);
    status(token, 'PNG exported · ' + width + ' × ' + height);
  }

  async function refresh(current) {
    const tab = tabOf(current.token);
    if (current.source) {
      const source = await readLive(current.source.item);
      trusted();
      if (!tab || tabs.get(tab.key) !== tab || tab.frame !== current) throw new Error('The diagram changed. Reopen it.');
      tab.frame = capture(tab.focus, source);
      publish(tab.frame, true);
      return;
    }
    refreshing = true;
    try {
      await database.refreshSchema();
      trusted();
      if (epoch !== current.epoch || !tab || tabs.get(tab.key) !== tab) throw new Error('The database connection changed. Reopen the diagram.');
      // The catalog was read again for every diagram of it.
      for (const other of tabs.values()) if (other === tab || !other.frame?.source) recapture(other);
    } finally { refreshing = false; }
  }

  async function saveRelations(token, records) {
    const current = active(token);
    if (!current.profileScope) throw new Error('Choose a saved connection profile to store logical relationships.');
    if (!vscode.workspace.workspaceFile && !vscode.workspace.workspaceFolders?.length) throw new Error('Open a workspace or folder to store logical relationships.');
    buildDiagram(current.catalog, { focus: current.diagram.focus || undefined, logical: logicalEdges(current.catalog, records) });
    current.logicalRevision = await store(logicalKey, current.profileScope, records.length ? records : undefined, current.logicalRevision);
    active(token);
    const tab = tabOf(token);
    tab.frame = capture(tab.focus);
    publish(tab.frame, true);
    // The other diagrams of the same connection show the same relationships.
    for (const other of tabs.values()) if (other !== tab && other.frame && !other.frame.source && other.frame.profileScope === current.profileScope) recapture(other);
    return { token: tab.frame.token, diagram: structuredClone(tab.frame.diagram) };
  }

  function addRelation(token, input) {
    const current = active(token);
    if (!current.profileScope) throw new Error('Choose a saved connection profile to store logical relationships.');
    if (current.records.length >= maxLogical) throw new Error('Remove a logical relationship before adding another.');
    const value = logicalRelation(current.catalog, { ...input, id: randomUUID(), name: input.name?.trim() });
    const records = [...current.records, value];
    if (!logicalEdges(current.catalog, records).some(edge => edge.id === value.id)) throw new Error('The same relationship is already present.');
    return saveRelations(token, records);
  }

  function removeRelation(token, id) {
    const current = active(token);
    if (!current.records.some(record => record?.id === id)) throw new Error('The logical relationship changed. Open the list again.');
    return saveRelations(token, current.records.filter(record => record?.id !== id));
  }

  function crossScope() {
    trusted();
    if (!vscode.workspace.workspaceFile && !vscode.workspace.workspaceFolders?.length) throw Error('Open a workspace before saving relationships.');
    const catalog = database.liveCatalogSnapshot();
    const profileScope = catalog && scopeKey(catalog, database.activeConnectionProfile());
    if (!profileScope) throw Error('Connect with a saved MySQL or MariaDB profile to manage cross-schema relationships.');
    const record = getRecord(crossLogicalKey, profileScope);
    if (record && (!Array.isArray(record.value) || record.value.length > maxCrossLogical || !record.value.every(readSaved))) {
      throw Error('The saved cross-schema relationship collection has an unsupported format.');
    }
    return { profileScope, generation, revision: record?.revision, records: record?.value || [] };
  }

  function activeCross(scope) {
    const latest = crossScope();
    if (scope.generation !== latest.generation || scope.profileScope !== latest.profileScope || scope.revision !== latest.revision) {
      throw Error('The connection or saved relationships changed. Review the cross-schema mapping again.');
    }
    return latest;
  }

  function listCrossRelations() {
    const scope = crossScope();
    return { revision: scope.revision, relations: scope.records.map(({ id, name, child, parent, pairs }) =>
      structuredClone({ id, name, child, parent, pairs })) };
  }

  async function prepareCrossRelation(input) {
    const scope = crossScope();
    if (scope.records.length >= maxCrossLogical) throw Error('Remove an unused cross-schema relationship before reaching 16.');
    const draft = await database.inspectCrossLogical(structuredClone(input));
    activeCross(scope);
    if (scope.records.some(item => item.server === draft.server && sameMapping(item, draft))) throw Error('The same logical mapping is already saved.');
    const token = randomUUID(), expiresAt = Date.now() + 120000;
    while (crossReviews.size >= 8) crossReviews.delete(crossReviews.keys().next().value);
    crossReviews.set(token, { scope, draft, expiresAt });
    const { name, child, parent, pairs } = draft;
    return { token, expiresAt, relation: structuredClone({ name, child, parent, pairs }), changesDatabase: false };
  }

  async function saveCrossRelation(token) {
    const review = crossReviews.get(token);
    if (!review || review.expiresAt <= Date.now()) throw Error('The cross-schema relationship review expired. Prepare it again.');
    crossReviews.delete(token);
    const scope = activeCross(review.scope);
    const { name, child, parent, pairs } = review.draft;
    const latest = await database.inspectCrossLogical({ name, child, parent, pairs });
    activeCross(scope);
    if (JSON.stringify(latest) !== JSON.stringify(review.draft)) throw Error('A physical table definition or database account changed after review.');
    const record = { id: randomUUID(), ...latest };
    const revision = await store(crossLogicalKey, scope.profileScope, [...scope.records, record], scope.revision);
    return { revision, relation: structuredClone({ id: record.id, name, child, parent, pairs }), changesDatabase: false };
  }

  async function removeCrossRelation(id, revision) {
    const scope = crossScope();
    if (scope.revision !== revision || !scope.records.some(record => record.id === id)) throw Error('The saved mapping changed. Open the list again.');
    const next = scope.records.filter(record => record.id !== id);
    await store(crossLogicalKey, scope.profileScope, next.length ? next : undefined, revision);
    return { removed: true, changesDatabase: false };
  }

  async function manageCrossRelations() {
    const scope = crossScope();
    const pick = (options, title) => vscode.window.showQuickPick(options, { title, ignoreFocusOut: true });
    const qualify = ({ schema, table }) => schema + '.' + table;
    const selected = await pick([{ label: 'Add Cross-Schema Relationship' }, ...scope.records.map(record => ({
      label: 'Remove ' + record.name, description: qualify(record.child) + ' → ' + qualify(record.parent), id: record.id
    }))], 'Cross-Schema Logical Relationships');
    if (!selected) return;
    activeCross(scope);
    if (selected.id) {
      const confirmed = await vscode.window.showWarningMessage('Remove this saved workspace mapping?', { modal: true }, 'Remove Relationship');
      if (confirmed === 'Remove Relationship') { activeCross(scope); return removeCrossRelation(selected.id, scope.revision); }
      return;
    }
    const { schemas } = await database.crossLogicalEndpoint({});
    if (schemas.length < 2) throw Error('Two visible application schemas are needed for this relationship.');
    async function chooseEndpoint(role, excluded) {
      const schema = await pick(schemas.filter(item => item !== excluded), 'Choose ' + role + ' schema');
      if (!schema) return;
      activeCross(scope);
      const { tables } = await database.crossLogicalEndpoint({ schema });
      const table = await pick(tables, 'Choose ' + role + ' table');
      if (!table) return;
      activeCross(scope);
      return database.crossLogicalEndpoint({ schema, table });
    }
    const child = await chooseEndpoint('child');
    if (!child) return;
    const parent = await chooseEndpoint('parent', child.schema);
    if (!parent) return;
    if (parent.primary.length > maxPairs) throw Error('Choose a parent with at most eight primary-key columns.');
    const pairs = [];
    for (const target of parent.primary) {
      const typed = parent.columns.find(column => column.name === target);
      const options = child.columns.filter(column => compatibleColumns(column, typed) && !pairs.some(pair => pair.child === column.name))
        .map(column => ({ label: column.name, description: column.type }));
      if (!options.length) throw Error('No compatible child column is visible for ' + target + '.');
      const from = await pick(options, 'Map to ' + qualify(parent) + '.' + target);
      if (!from) return;
      activeCross(scope);
      pairs.push({ child: from.label, parent: target });
    }
    const name = await vscode.window.showInputBox({ title: 'Name Cross-Schema Relationship', ignoreFocusOut: true });
    if (name === undefined) return;
    activeCross(scope);
    const review = await prepareCrossRelation({ name: name.trim(), child: { schema: child.schema, table: child.table },
      parent: { schema: parent.schema, table: parent.table }, pairs });
    const confirmed = await vscode.window.showWarningMessage('Save ' + review.relation.name + ' in this workspace?', {
      modal: true, detail: pairs.map(pair => qualify(child) + '.' + pair.child + ' → ' + qualify(parent) + '.' + pair.parent).join('\n')
    }, 'Save Logical Relationship');
    if (confirmed === 'Save Logical Relationship') return saveCrossRelation(review.token);
    crossReviews.delete(review.token);
  }

  async function chooseRelation(current) {
    const pick = (choices, title) => vscode.window.showQuickPick(choices, { title, ignoreFocusOut: true });
    const actions = [{ label: 'Add Logical Relationship', add: true },
      { label: 'Manage Cross-Schema Logical Relationships', cross: true }, ...current.records.map(record => ({
      label: 'Remove ' + record.name, description: record.child + ' → ' + record.parent, id: record.id
    }))];
    const action = await pick(actions, 'Logical Relationships');
    if (!action) return;
    if (action.cross) return manageCrossRelations();
    if (action.id) {
      const accepted = await vscode.window.showWarningMessage('Remove this workspace relationship?', { modal: true }, 'Remove Relationship');
      if (accepted === 'Remove Relationship') await removeRelation(current.token, action.id);
      return;
    }
    const tables = current.diagram.nodes.filter(node => node.kind === 'table');
    const child = await pick(tables.map(node => node.name), 'Choose child table');
    if (!child) return;
    const parent = await pick(tables.map(node => node.name), 'Choose referenced table');
    if (!parent) return;
    const childColumns = tables.find(node => node.name === child).columns.map(col => col.name);
    const parentColumns = tables.find(node => node.name === parent).columns.map(col => col.name);
    const pairs = [];
    while (pairs.length < 8 && childColumns.length && parentColumns.length) {
      const from = await pick(childColumns, 'Choose child column');
      if (!from) return;
      const to = await pick(parentColumns, 'Choose referenced column');
      if (!to) return;
      pairs.push({ child: from, parent: to });
      childColumns.splice(childColumns.indexOf(from), 1); parentColumns.splice(parentColumns.indexOf(to), 1);
      if (pairs.length < 8 && childColumns.length && parentColumns.length) {
        const next = await pick(['Name and Save', 'Add Another Column Pair'], 'Logical Relationship Columns');
        if (!next) return;
        if (next === 'Name and Save') break;
      }
    }
    const name = await vscode.window.showInputBox({ title: 'Name Logical Relationship',
      prompt: 'Stores a workspace annotation for this connection. The database schema stays unchanged.', ignoreFocusOut: true });
    if (name !== undefined) await addRelation(current.token, { name, child, parent, pairs });
  }

  async function receive(message, tab) {
    if (disposed || !message || typeof message.type !== 'string' || tabs.get(tab.key) !== tab) return;
    if (message.type === 'ready') { if (tab.frame) publish(tab.frame); return; }
    try {
      await exclusive(async () => {
        const current = active(message.token);
        switch (message.type) {
          case 'refresh': return refresh(current);
          case 'saveLayout': return saveLayout(current.token, message.layout);
          case 'exportLayout': return exportLayoutFile(current.token, message.layout);
          case 'importLayout': return importLayoutFile(current.token);
          case 'exportPng': return exportPng(current.token, message.image);
          case 'logical': return chooseRelation(current);
          case 'openTable':
            if (current.diagram.nodes.some(node => node.kind === 'table' && node.name === message.name)) {
              if (current.source) return live()?.openTable(current.source.item, { name: message.name, kind: 'table', schema: current.catalog.database });
              return vscode.commands.executeCommand('rocketbrain.openTable', message.name);
            }
        }
      });
    } catch (error) {
      if (message.type === 'refresh' && !tab.frame) post(tab, { type: 'stale', text: error.message });
      else status(message.token, error.message);
    }
  }

  subscriptions.push(database.onDidChangeDatabase(event => {
    epoch = event.epoch;
    generation++;
    crossReviews.clear();
    if (!popupFrame?.source) popupPanel?.dispose();
    for (const tab of tabs.values()) {
      if (!tab.frame || tab.frame.source) continue;
      tab.frame = undefined;
      if (!refreshing) post(tab, { type: 'stale', text: 'The connection or catalog changed. Reopen Schema Diagram.' });
    }
  }));
  // ----- Data sources with a connection of their own (SQLite, PostgreSQL, JDBC)
  // DataGrip 2026.3 shows the diagram of a table, or of a whole data source, of any engine (_local/qa-0344/observed.md). Database
  // Explorer must have connected the source; its catalog and the foreign keys of its tables are read through a connection of its own.
  async function readLive(item) {
    const consoles = live();
    if (!consoles || !item.active()) throw new Error(`Connect ${item.name} in Database Explorer first.`);
    const { metadata, links } = await consoles.lend(item, async service => {
      const metadata = await service.metadata(undefined, { all: true });
      return { metadata, links: await service.foreignKeys(metadata.tables.slice(0, maxLinkedTables).map(table => table.name), metadata.database) };
    });
    trusted();
    return { item, id: item.id, name: item.name, catalog: linkedCatalog(metadata, links) };
  }
  // The table or view a name stands for in a catalog, as its catalog writes it.
  function tableNamed(catalog, name) {
    if (typeof name !== 'string') return undefined;
    const tables = tableInventory(catalog);
    return (tables.find(table => table.name === name) ?? tables.find(table => table.name.toLowerCase() === name.toLowerCase()))?.name;
  }
  // DataGrip 2026.3 names the diagram of a schema row after the schema (observed 2026-12-20); other rows keep their names.
  // An engine without schemas has one row all the same, whose schemaName is empty.
  const schemaTitle = item => ['source-schema', 'schema'].includes(item?.kind) ?
    item.schemaName || (typeof item.label === 'string' ? item.label : item.label?.label) : undefined;
  // A row of Database Explorer: a data source, a schema, or a table or view in it.
  async function target(item) {
    const other = item && vscode.workspace.isTrusted ? live()?.ofNode(item) : undefined;
    if (!other) return { focus: focusFromExplorer(item), title: schemaTitle(item) };
    let object; for (let at = item; at && !object; at = at.parent) object = at.objectTarget?.object;
    const source = await readLive(other);
    return { source, title: schemaTitle(item), focus: ['table', 'view'].includes(String(object?.kind).toLowerCase()) ? tableNamed(source.catalog, object.name) : undefined };
  }
  // The SQL editor: the table or the alias at the caret, else the whole data source of the console or file.
  async function fromEditor() {
    trusted();
    const editor = vscode.window.activeTextEditor;
    if (!editor) throw new Error('Open a query console or a SQL file.');
    const document = editor.document, other = live()?.ofFile(document.uri);
    const name = subjectAt(document.getText(), document.offsetAt(editor.selection.active), other?.dialect);
    if (other) { const source = await readLive(other); return { source, focus: tableNamed(source.catalog, name) }; }
    const attached = database.describeEditorFile?.(document.uri)?.profileId, profile = database.activeConnectionProfile?.();
    if (!attached || attached !== profile?.id) throw new Error('Choose a data source for this file, and connect it.');
    return { focus: tableNamed(database.catalogSnapshot(), name) };
  }
  const shown = (open, from) => async item => {
    // Undefined where the user connected no source, or was told already why it could not be.
    try { const found = await from(item); if (!found) return; const { focus, source, title } = found; return await open({ focus, source, title, allowPrompt: true }); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Diagram: ' + error.message); }
  };
  // A diagram is one of the source in front, so that of a row comes there first.
  const fromRow = id => rowAction(database, id, target), diagram = 'rocketbrain.schema.diagram', popup = 'rocketbrain.schema.diagramPopup';
  subscriptions.push(vscode.commands.registerCommand(diagram, shown(openDiagram, fromRow(diagram))));
  subscriptions.push(vscode.commands.registerCommand(popup, shown(openPopup, fromRow(popup))));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.schema.editorDiagram', shown(openDiagram, fromEditor)));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.schema.editorDiagramPopup', shown(openPopup, fromEditor)));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.schema.logicalAcrossSchemas', async () => {
    try { return await exclusive(manageCrossRelations); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Relationships: ' + error.message); }
  }));

  return { openDiagram, openPopup, saveLayout: (token, layout) => exclusive(() => saveLayout(token, layout)), layoutDocument, importLayout,
    addRelation: (token, input) => exclusive(() => addRelation(token, input)),
    removeRelation: (token, id) => exclusive(() => removeRelation(token, id)),
    listCrossRelations,
    prepareCrossRelation: input => exclusive(() => prepareCrossRelation(input)),
    saveCrossRelation: token => exclusive(() => saveCrossRelation(token)),
    removeCrossRelation: (id, revision) => exclusive(() => removeCrossRelation(id, revision)),
    async dispose() {
      if (disposed) return;
      disposed = true;
      for (const subscription of subscriptions) subscription.dispose();
      for (const tab of [...tabs.values()]) tab.panel.dispose();
      popupPanel?.dispose();
      crossReviews.clear();
      await pending?.catch(() => {});
    } };
}

module.exports = { registerSchemaDiagrams, parseDiagramPng };
