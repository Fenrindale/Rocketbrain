'use strict';

const { randomBytes, randomUUID } = require('node:crypto');
const { tableInventory, buildDiagram, linkedCatalog, defaultLayout, normalizeLayout, parseLayout, maxLayoutBytes, sameMapping: sameRelation,
  digest, scopeKey, maxLogical, logicalRelation, logicalEdges, logicalKey } = require('./schema-erd');
const { diagramHtml } = require('./schema-erd-view');
const { offered } = require('./schema-erd-menu');
const { crossLogicalKey, maxCrossLogical, maxPairs, compatibleColumns, sameMapping, readSaved } = require('./cross-schema-logical');
const { diagramSubject } = require('./live/console-completion');
const { outlineDiagram } = require('./outline-diagram');
const { switchOf } = require('./live/jdbc-source');
const { guardMark, placeValue, treePlace, upwards } = require('./tree-place');
const { kindOf } = require('./source-tree');
const { sourceDocumentationText } = require('./sql-documentation-vscode');
const { rowAction } = require('./row-action');
const { mysqlDiagrams } = require('./mysql-diagram');
const { endedByUser } = require('./source-failure');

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

/** The commands of Database Explorer that change something on the server: the diagram is read again after them. */
const CHANGES = new Set(['modify', 'rename', 'newTable', 'newView', 'newMaterializedView', 'newColumn', 'newKey', 'newForeignKey', 'newIndex', 'newCheck']);

/** explorerRows: those of explorer-rows.js, for the menus of a diagram. virtualObjects: those of virtual-objects-vscode.js. Without them their rows are off and only real keys are drawn. */
function registerSchemaDiagrams(context, vscode, { database, live = () => undefined, explorerRows, virtualObjects }) {
  const mysql = mysqlDiagrams(database);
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
  function checkSource(source, refreshing = false) {
    trusted();
    mysql.check(source);
    if (source?.item && live()?.find) {
      const row = live().find(source.id);
      if (!row || row.revision !== source.item.revision || row.server !== source.item.server || row.engine !== source.item.engine)
        throw Error('The data source changed. Reopen the diagram.');
      if (!refreshing && Object.hasOwn(source, 'catalogKey') && live().catalogKey?.(source.id) !== source.catalogKey)
        throw Error('The catalog changed. Refresh the diagram.');
    }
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

  // The keys the project adds to those of the server are drawn like them. Where there is no room for all, those by the rules are left out first: nobody has made them one by one.
  function draw(catalog, focus, logical, keys) {
    const added = keys.filter(edge => !logical.some(other => sameRelation(other, edge)));
    try { return buildDiagram(catalog, { focus, logical: [...logical, ...added] }); }
    catch (error) { if (error.code !== 'ROCKETBRAIN_DIAGRAM_SIZE' || !added.some(edge => edge.kind === 'rule')) throw error; return buildDiagram(catalog, { focus, logical: [...logical, ...added.filter(edge => edge.kind !== 'rule')] }); }
  }

  // A source belongs to the diagram, independently of the front connection.
  // The plain extension can also draw its active catalog without a saved source.
  function capture(focus, source) {
    checkSource(source);
    const catalog = source ? source.catalog : database.catalogSnapshot();
    tableInventory(catalog);
    const profileScope = source ? source.profileScope ?? null : scopeKey(catalog, database.activeConnectionProfile?.());
    const savedRelations = profileScope ? getRecord(logicalKey, profileScope) : undefined;
    const records = savedRelations?.value || [];
    const diagram = draw(catalog, focus, logicalEdges(catalog, records), source && virtualObjects ? virtualObjects.edgesOf(source.id, catalog) : []);
    if (source?.lastKnown) Object.assign(diagram, { lastKnown: true, partial: Boolean(source.partial) });
    const layoutScope = source && !source.mysql ? digest(['live-v1', source.key, diagram.identity]) : digest([profileScope ?? source?.key, diagram.identity]);
    const savedLayout = getRecord(layoutsKey, layoutScope), placement = defaultLayout(diagram);
    let layout = placement;
    if (savedLayout) {
      try { layout = normalizeLayout(diagram, savedLayout.value); } catch { /* Older layout entries can be replaced. */ }
    }
    return { token: randomUUID(), epoch, generation, source, name: (source ? source.name : database.activeConnectionProfile?.()?.name) || catalog.database, catalog, diagram, layout, placement, layoutScope, profileScope, records,
      layoutRevision: savedLayout?.revision, logicalRevision: savedRelations?.revision };
  }

  function tabOf(token) {
    for (const tab of tabs.values()) if (tab.frame && tab.frame.token === token) return tab;
  }

  function active(token, refreshing = false) {
    trusted();
    const frame = tabOf(token)?.frame;
    if (!frame || !frame.source && frame.generation !== generation) throw new Error('The catalog changed. Reopen the diagram.');
    checkSource(frame.source, refreshing);
    return frame;
  }

  function post(tab, message) { void tab?.panel.webview.postMessage(message); }

  // A diagram of the connected catalog drawn again, as after a refresh or a change of its logical relationships.
  function recapture(tab) {
    try {
      const address = tab.frame?.source?.mysql;
      const next = capture(tab.focus, address && mysql.snapshot(address));
      if (address && tab.focus && next.diagram.nodes.find(node => node.name === tab.focus)?.kind !== tab.kind) throw Error('The diagram subject changed. Reopen the diagram.');
      tab.frame = next; publish(next, true);
    }
    catch (error) { tab.frame = undefined; post(tab, { type: 'stale', text: error.message }); }
  }

  function publish(current, keepPositions = false) {
    post(tabOf(current.token), { type: 'diagram', token: current.token, diagram: current.diagram, layout: current.layout, defaultLayout: current.placement,
      keepPositions, logicalAvailable: Boolean(current.profileScope) });
    void offer(current).catch(() => {});
  }

  // ----- The menus: what they can do depends on the rows of Database Explorer the boxes and the schema stand for
  /** The row of a box, or that of the schema without a name; undefined where the tree does not show it. */
  async function rowOf({ source, catalog, diagram }, name) {
    if (!source || !explorerRows) return undefined;
    const { database: schema } = catalog; if (name === undefined) return explorerRows.schema(source.id, schema);
    const { kind } = diagram.nodes.find(node => node.name === name) ?? {}, row = kind && await explorerRows.object(source.id, { schema, name, kind });
    // It gives the row of the data source for an object that is not shown.
    return treePlace(row)?.place === kind ? row : undefined;
  }
  const actsOn = row => row ? offered(placeValue(treePlace(row)) + guardMark(row, id => database.isReadOnlySource?.(id) === true)) : [];
  /** Tells the page what can be done. The tables of one schema can all do the same, so one of them is looked up, and one of the views. */
  async function offer(current) {
    if (!explorerRows && !virtualObjects) return;
    const { diagram, source } = current, first = kind => diagram.nodes.find(node => node.kind === kind)?.name, [table, view] = ['table', 'view'].map(first);
    const [whole, ofTable, ofView] = await Promise.all([rowOf(current), table && rowOf(current, table), view && rowOf(current, view)]);
    const can = { canvas: actsOn(whole), table: actsOn(ofTable), view: actsOn(ofView), draw: Boolean(source && virtualObjects?.sourceOf(source.id)) };
    if (!can.draw) can.canvas = can.canvas.filter(act => act !== 'newVirtualView');
    if (tabOf(current.token)?.frame === current) post(tabOf(current.token), { type: 'menu', token: current.token, can });
  }
  async function documentation(row) {
    const run = (command, ...values) => vscode.commands.executeCommand(command, ...values);
    const found = treePlace(row).family === 'mysql' ? await run('rocketbrain.sql.rowDocumentation', row) : await run('rocketbrain.db.sourceDocumentation', row);
    if (!found) throw Error('There is no documentation of this object. Connect its data source first.');
    return run('rocketbrain.sql.documentationPage', { key: found.title, label: found.title, text: sourceDocumentationText(found), found });
  }
  /** A row of the menus that works on a row of Database Explorer. Its window can stay open for long, so it holds up no other action of a diagram. */
  async function onRow(tab, { token, act, name }) {
    const current = active(token), kind = name === undefined ? 'schema' : current.diagram.nodes.find(node => node.name === name)?.kind; if (!kind) return;
    const row = await rowOf(current, name); if (!row) throw Error(`Database Explorer does not show ${name ?? current.catalog.database}. Refresh it, or look at its filters.`);
    if (typeof act !== 'string' || !actsOn(row).includes(act)) throw Error('This cannot be done with this data source.');
    if (act === 'reveal') return explorerRows.reveal(row);
    if (act === 'documentation') return documentation(row);
    // The list stands for what may be chosen in the tree besides, which this has nothing to do with.
    await vscode.commands.executeCommand(`rocketbrain.db.tree.${act}`, row, [row]);
    // The diagrams of MySQL and MariaDB hear of a change by themselves. The others are read again when their source was.
    const { source } = current; if (!CHANGES.has(act) || source.mysql || tab.frame !== current || !source.item.active() || live()?.catalogKey?.(source.id) === source.catalogKey) return;
    await pending?.catch(() => {});
    if (tab.frame === current) await exclusive(() => refresh(current));
  }

  // ----- Drawing and removing a virtual foreign key
  async function drawKey(current, { child, column, parent, target }) {
    const has = (name, own) => current.diagram.nodes.find(node => node.name === name)?.columns.some(item => item.name === own);
    if (!current.source || !virtualObjects || !has(child, column) || !has(parent, target) || child === parent && column === target) return;
    if (current.diagram.edges.some(edge => edge.kind !== 'rule' && sameRelation(edge, { child, parent, pairs: [{ child: column, parent: target }] }))) throw Error(`${child}.${column} refers to ${parent}.${target} already.`);
    const schema = current.catalog.database; await virtualObjects.storeRelation(current.source.id, { schema, table: child, from: [column], targetSchema: schema, target: parent, to: [target] });
  }
  async function removeKey(current, id) {
    const edge = current.diagram.edges.find(item => item.id === id);
    if (edge?.kind === 'logical') return await vscode.window.showWarningMessage('Remove this workspace relationship?', { modal: true }, 'Remove Relationship') === 'Remove Relationship' ? removeRelation(current.token, id) : undefined;
    const gone = edge?.kind === 'virtual' && await virtualObjects?.removeEdge(current.source.id, current.catalog, id);
    if (!gone) throw Error('Only a virtual foreign key can be removed here, and this one is not in the file any more.');
    void Promise.resolve(vscode.window.showInformationMessage(`The virtual foreign key${gone.name ? ` ${gone.name}` : ''} was removed. The server was not changed.`, 'Undo')).then(answer => answer === 'Undo' ? gone.restore() : undefined)
      .catch(error => { void vscode.window.showErrorMessage(error.message); });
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
      if (source) await virtualObjects?.ready(source.id).catch(() => {});
      const current = await selectFocus(focus, allowPrompt, source);
      if (!current) return;
      trusted();
      if (!source && current.generation !== generation) throw new Error('The catalog changed while opening the diagram.');
      checkSource(source);
      const key = JSON.stringify([source?.key ?? source?.id ?? null, current.diagram.focus ?? null]);
      let tab = tabs.get(key);
      const frame = tab?.frame;
      if (frame && (source?.mysql ? frame.catalog === current.catalog : source ? frame.source?.catalogKey === source.catalogKey : frame.generation === current.generation) &&
          frame.diagram.identity === current.diagram.identity && frame.diagram.lastKnown === current.diagram.lastKnown && frame.diagram.partial === current.diagram.partial &&
          (!source?.targets || source.ticket === frame.source?.ticket) &&
          digest(frame.diagram.nodes) === digest(current.diagram.nodes) &&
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
        tab = { key, panel, frame: current, focus: current.diagram.focus || undefined, bound: Boolean(source) };
        tabs.set(key, tab);
        const shown = tab, messages = panel.webview.onDidReceiveMessage(message => receive(message, shown));
        panel.onDidDispose(() => {
          messages.dispose();
          if (tabs.get(key) === shown) tabs.delete(key);
        });
        panel.webview.html = diagramHtml(randomBytes(24).toString('hex'));
      } else { tab.frame = current; tab.panel.reveal?.(); publish(current); }
      tab.kind = current.diagram.nodes.find(node => node.name === tab.focus)?.kind;
      tab.panel.title = current.diagram.focus || title || current.name;
      return { token: current.token, diagram: structuredClone(current.diagram), layout: structuredClone(current.layout) };
    });
  }

  async function openPopup({ focus, allowPrompt = false, source, title } = {}) {
    return exclusive(async () => {
      if (source) await virtualObjects?.ready(source.id).catch(() => {});
      const current = await selectFocus(focus, allowPrompt, source);
      if (!current) return;
      trusted();
      if (!source && current.generation !== generation) throw new Error('The catalog changed while opening the diagram.');
      checkSource(source);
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
    if (current.source?.mysql) {
      // The contents event also updates the other tabs of this schema.
      await mysql.reload(current.source.mysql);
      if (tab && tabs.get(tab.key) === tab && tab.frame === current) recapture(tab);
      return;
    }
    if (current.source) {
      const source = await readLive(current.source.item, current.source.schema, true, current.catalog.catalog);
      if (!source) return;
      trusted();
      if (!tab || tabs.get(tab.key) !== tab || tab.frame !== current) throw new Error('The diagram changed. Reopen it.');
      if (source.key !== current.source.key || tab.focus && !tableInventory(source.catalog).some(table => table.name === tab.focus && table.kind === tab.kind)) {
        tab.frame = undefined;
        throw Error('The diagram subject changed. Reopen the diagram.');
      }
      tab.frame = capture(tab.focus, source);
      publish(tab.frame, true);
      return tab.frame;
    }
    refreshing = true;
    try {
      await database.refreshSchema();
      trusted();
      if (epoch !== current.epoch || !tab || tabs.get(tab.key) !== tab) throw new Error('The database connection changed. Reopen the diagram.');
      // The catalog was read again for every diagram of it.
      for (const other of tabs.values()) if (!other.bound) recapture(other);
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
    tab.frame = capture(tab.focus, current.source);
    publish(tab.frame, true);
    // The other diagrams of the same connection show the same relationships.
    for (const other of tabs.values()) if (other !== tab && other.frame?.profileScope === current.profileScope) recapture(other);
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
      ...(!current.source || current.profileScope === scopeKey(current.catalog, database.activeConnectionProfile?.()) ?
        [{ label: 'Manage Cross-Schema Logical Relationships', cross: true }] : []), ...current.records.map(record => ({
      label: 'Remove ' + record.name, description: record.child + ' → ' + record.parent, id: record.id
    }))];
    const action = await pick(actions, 'Logical Relationships');
    if (!action) return;
    if (action.cross) {
      if (active(current.token).profileScope !== crossScope().profileScope) throw Error('The active source changed. Reopen the diagram.');
      return manageCrossRelations();
    }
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
      if (message.type === 'row') { await onRow(tab, message); return; }
      await exclusive(async () => {
        const current = active(message.token, message.type === 'refresh');
        if (tab.frame !== current) return;
        switch (message.type) {
          case 'refresh': return refresh(current);
          case 'saveLayout': return saveLayout(current.token, message.layout);
          case 'exportLayout': return exportLayoutFile(current.token, message.layout);
          case 'importLayout': return importLayoutFile(current.token);
          case 'exportPng': return exportPng(current.token, message.image);
          case 'logical': return chooseRelation(current);
          case 'drawKey': return drawKey(current, message);
          case 'removeKey': return removeKey(current, message.id);
          case 'openTable':
            if (current.diagram.nodes.some(node => node.kind === 'table' && node.name === message.name)) {
              if (current.source?.mysql) return database.openMysqlObjectData({ name: message.name, kind: 'table', schema: current.catalog.database }, undefined, { sourceId: current.source.id });
              if (current.source?.targets) return live()?.openDiagramObject(current.source.targets.get(message.name));
              if (current.source) {
                if (current.source.lastKnown && current.source.item.engine === 'sqlite') {
                  const restored = await refresh(current);
                  if (!restored || !restored.diagram.nodes.some(node => node.name === message.name && node.kind === 'table'))
                    throw Error('The diagram subject changed. Reopen the diagram.');
                  active(restored.token);
                }
                return live()?.openTable(current.source.item, { name: message.name, kind: 'table', schema: current.catalog.database });
              }
              return vscode.commands.executeCommand('rocketbrain.openTable', message.name);
            }
        }
      });
    } catch (error) {
      if (endedByUser(error)) return;
      if (!tab.frame && ['refresh', 'openTable'].includes(message.type)) post(tab, { type: 'stale', text: error.message });
      else if (tab.frame?.token === message.token) post(tab, { type: 'error', token: message.token, text: error.message });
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
  if (database.sources?.onDidChange) subscriptions.push(database.sources.onDidChange(({ sourceId, kind, schema }) => {
    if (disposed || !vscode.workspace.isTrusted || !['contents', 'connected', 'disconnected'].includes(kind)) return;
    const differs = frame => {
      const address = frame?.source?.mysql;
      if (!address || address.id !== sourceId || schema !== undefined && address.schema !== schema) return false;
      try { mysql.check(frame.source); return false; } catch { return true; }
    };
    if (differs(popupFrame)) popupPanel?.dispose();
    for (const tab of tabs.values()) if (differs(tab.frame)) recapture(tab);
  }));
  // The file of the virtual foreign keys or the rules were changed. A diagram whose catalog is no longer the one it was drawn from stays as it is until its Refresh.
  if (virtualObjects) subscriptions.push(virtualObjects.onDidChange(({ sourceId }) => {
    if (disposed || !vscode.workspace.isTrusted) return;
    for (const tab of tabs.values()) {
      const { frame } = tab; if (!frame?.source || sourceId !== undefined && frame.source.id !== sourceId) continue;
      try { const next = capture(tab.focus, frame.source.mysql ? mysql.snapshot(frame.source.mysql) : frame.source); if (digest(next.diagram.edges) === digest(frame.diagram.edges) && next.diagram.identity === frame.diagram.identity) continue; tab.frame = next; publish(next, true); }
      catch { /* Its Refresh tells what is wrong. */ }
    }
  }));
  // ----- Data sources with a connection of their own (SQLite, PostgreSQL, JDBC)
  // A disconnected source can show its last known structure. Only an explicit
  // refresh of that diagram or opening a table can reconnect the source.
  async function readLive(item, schema, refresh = false, catalog) {
    const consoles = live();
    const source = { item, id: item.id, name: item.name, schema };
    checkSource(source);
    const sqlite = item.engine === 'sqlite', diagram = item.dialect === 'sqlserver' ? { catalog } : undefined;
    const saved = async () => {
      const outline = await consoles.diagramOutline?.(item);
      checkSource(source);
      if (sqlite && !outline?.lastKnown) return;
      const kept = outlineDiagram(item, outline, schema, catalog);
      if (kept) return { ...kept, ticket: outline.ticket };
    };
    let result;
    if (refresh && !item.active() && consoles) {
      await consoles.refresh(item);
      checkSource(source);
      if (!item.active()) return; // Connection dialog dismissed.
    }
    source.catalogKey = consoles?.catalogKey?.(item.id);
    if (!item.active() && consoles) {
      result = await saved();
    }
    else if (consoles) {
      try {
        result = await consoles.lend(item, async service => {
          checkSource(source);
          const metadata = await service.metadata(schema || undefined, { all: true, diagram });
          checkSource(source);
          const links = await service.foreignKeys(metadata.tables.slice(0, maxLinkedTables).map(table => table.name), metadata.database, diagram);
          return { catalog: linkedCatalog(metadata, links) };
        });
      } catch (error) {
        if (!refresh && sqlite) result = await saved();
        if (!result) throw error;
      }
    }
    checkSource(source);
    if (!result) throw new Error(`Connect ${item.name} in Database Explorer first.`);
    return { ...source, ...result, key: digest(['diagram', item.id, item.engine, item.revision, item.server, result.catalog.catalog, result.catalog.database]) };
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
    trusted();
    const other = item && vscode.workspace.isTrusted ? live()?.ofNode(item) : undefined;
    const at = !other && item && database.liveRows?.address(item);
    if (at && database.sources) return mysql.row(item, at);
    if (!other) return { focus: focusFromExplorer(item), title: schemaTitle(item) };
    const ancestors = [...upwards(item)], row = ancestors.find(node => node.objectTarget || node.diagramTarget);
    const address = row?.objectTarget ?? row?.diagramTarget, object = address?.object;
    const parent = ancestors.find(node => node.kind === 'source-schema');
    const revision = ancestors.find(node => node.sourceRevision !== undefined || node.profileRevision !== undefined);
    if (row?.isCurrent?.() === false || revision && (revision.sourceRevision ?? revision.profileRevision) !== other.revision)
      throw Error('The selected database object changed. Select it again.');
    const byCatalog = switchOf(other.dialect) === 'catalog' && other.dialect !== 'sqlserver';
    const schema = other.engine === 'sqlite' || switchOf(other.dialect) === null ? undefined :
      (byCatalog ? object?.catalog : object?.schema) || (parent?.schemaName === '' ? undefined : schemaTitle(parent));
    const source = await readLive(other, schema, false, object?.catalog);
    const focus = object && kindOf(object.kind) !== 'dictionary' ? other.dialect === 'sqlite' ? tableNamed(source.catalog, object.name) : object.name : undefined;
    if (object && (!focus || row.isCurrent?.() === false || row.diagramTarget && source.ticket !== row.diagramTarget.ticket ||
        !source.catalog[kindOf(object.kind).endsWith('view') ? 'views' : 'tables'].some(table => table.name === focus)))
      throw Error('The selected table or view changed. Refresh and select it again.');
    return { source, title: schemaTitle(item), focus };
  }
  // The SQL editor: the table or the alias at the caret, else the whole data source of the console or file.
  async function fromEditor() {
    trusted();
    const editor = vscode.window.activeTextEditor;
    if (!editor) throw new Error('Open a query console or a SQL file.');
    const document = editor.document, other = live()?.ofFile(document.uri);
    const { name, schema, catalog } = diagramSubject(document.getText(), document.offsetAt(editor.selection.active), other?.dialect) ?? {};
    if (other) { const source = await readLive(other, other.engine === 'sqlite' || !switchOf(other.dialect) ? undefined : schema, false, catalog); return { source, focus: tableNamed(source.catalog, name) }; }
    const route = database.describeEditorFile?.(document.uri), attached = route?.profileId, profile = database.activeConnectionProfile?.();
    if (attached && database.sources?.has(attached)) {
      const source = await mysql.read(attached, schema || route.database);
      return { source, focus: tableNamed(source.catalog, name) };
    }
    if (!attached || attached !== profile?.id) throw new Error('Choose a data source for this file, and connect it.');
    return { focus: tableNamed(database.catalogSnapshot(), name) };
  }
  const shown = (open, from) => async item => {
    // Undefined where the user connected no source, or was told already why it could not be.
    try { const found = await from(item); if (!found) return; const { focus, source, title } = found; return await open({ focus, source, title, allowPrompt: true }); }
    catch (error) { if (!disposed && !endedByUser(error)) await vscode.window.showErrorMessage('Rocketbrain Diagram: ' + error.message); }
  };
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
