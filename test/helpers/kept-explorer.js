'use strict';

// Database Explorer as a window of the desktop has it, over the servers of mysql-sources-fake.js, for the tests of the rows and of all actions that take one.
// The tree, the live rows, the sources, the schema catalog and the store of what was read are the real ones. A test stops a server, holds it up, lets somebody
// else change its schemas, and looks at what each of them was asked.

const { SchemaTree } = require('../../src/db/database-explorer-tree');
const { defaults } = require('../../src/db/explorer-view-options');
const { createLiveRows } = require('../../src/db/live-row');
const { createProfileTree } = require('../../src/db/profile-session-view');
const { registerSchemaCatalog } = require('../../src/db/schema-catalog-vscode');
const { createShownSchemas } = require('../../src/db/shown-schemas');
const { createSourceContents } = require('../../src/db/source-contents');
const { fakeSources, refused, settle } = require('./mysql-sources-fake');

const nothing = () => ({ dispose() {} });
class EventEmitter {
  listeners = new Set();
  event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
  fire(value) { for (const listener of [...this.listeners]) listener(value); }
  dispose() { this.listeners.clear(); }
}
/** What the editor remembers for a workspace: it stays over `restart`. */
function newMemento(values = {}) {
  const kept = new Map(Object.entries(values));
  return { kept, get: (key, fallback) => kept.has(key) ? structuredClone(kept.get(key)) : fallback, async update(key, value) { if (value === undefined) kept.delete(key); else kept.set(key, structuredClone(value)); } };
}
const newVscode = () => ({ EventEmitter, TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class { constructor(id, color) { Object.assign(this, { id, color }); } }, ThemeColor: class { constructor(id) { this.id = id; } }, CancellationError: class extends Error {},
  Uri: { parse: text => ({ path: new URL(text).pathname, fsPath: new URL(text).pathname, toString: () => text }) }, workspace: { isTrusted: true, onDidCloseTextDocument: nothing },
  window: { registerTreeDataProvider: nothing, showErrorMessage: async () => {}, showQuickPick: async () => undefined }, commands: { registerCommand: nothing, executeCommand: async () => undefined }, languages: {}, env: {} });
/** A tree view that remembers what it was told: expand(row), collapse(row), select(...rows) stand for the user. `revealed`: the rows that were chosen by the program. */
function newView() {
  const on = { expand: new EventEmitter(), collapse: new EventEmitter(), selection: new EventEmitter(), visibility: new EventEmitter() };
  return { visible: true, selection: [], activeItem: undefined, revealed: [], onDidExpandElement: on.expand.event, onDidCollapseElement: on.collapse.event, onDidChangeSelection: on.selection.event, onDidChangeVisibility: on.visibility.event,
    expand(element) { on.expand.fire({ element }); }, collapse(element) { on.collapse.fire({ element }); },
    select(...rows) { this.selection = rows; this.activeItem = rows.at(-1); on.selection.fire({ selection: rows }); },
    show(visible = true) { this.visible = visible; on.visibility.fire({ visible }); },
    async reveal(row) { this.revealed.push(row); this.select(row); } };
}

/**
 * Data sources by a letter, { a: { schemas: { shop: ['orders'], crm: [...] }, shown: ['shop', 'crm'], ... } }, as in fakeSources; their rows are called A, B, ... `shown` are
 * the schemas the source shows, without it the default one. options: View Options, to be changed by the test. queryFiles(id) => URIs of the attached files.
 * root: a folder for the store, so it has to read from the disk after `restart`. The rest goes to fakeSources. What comes back has all of that and
 *   tree, live          the SchemaTree and the live rows (db/live-row.js)
 *   view                the tree view, see newView
 *   row('A', 'shop', 'tables', 'orders')   the row at the end of a way, with each row on it opened
 *   shapeOf(row)        what is below a row, all of it, as [label, description, id, collapsibleState, contextValue as the menu sees it, [below]]
 *   keep('a', ...)      reads these sources whole and closes their connections: then their rows are kept ones
 *   stop('a')           the server refuses each login from now on; start('a') lets them in again. For a slow one: servers.a.shut('login' or a schema) => open
 *   questions('a')      what the server was asked since the last look: 'login', 'read shop', 'schemas', 'list crm event'
 *   trust()             the user trusts the folder (vscode.workspace.isTrusted = false makes it an untrusted one)
 *   drawn               the rows the view was told to draw again, '*' for the whole tree
 *   restart()           the next window over the same workspace, servers and passwords. Nothing is connected in it
 */
function keptExplorer({ servers: given = { a: {}, b: {} }, options = {}, memento = newMemento(), contents, root, queryFiles = () => [], workbench, ...more } = {}) {
  const vscode = newVscode(); let shownStore; const store = contents ?? createSourceContents({ root }), views = { ...defaults, ...options };
  const fake = fakeSources({ servers: given, ...more, workbench: { isTrusted: () => vscode.workspace.isTrusted, ...workbench }, contents: store, shownStore: { get: id => shownStore.get(id), set: (id, names) => shownStore.set(id, names) } }), { sources, state, servers, ids, rows } = fake;
  shownStore = createShownSchemas({ memento, recordOf: id => sources.record(id) });
  for (const [letter, { shown }] of Object.entries(given)) if (shown && !memento.kept.has(`rocketbrain.schemaCatalog.source.${ids[letter]}`)) memento.kept.set(`rocketbrain.schemaCatalog.source.${ids[letter]}`, { schemas: shown, excluded: [], database: 'shop' });
  const changes = new EventEmitter(), granted = new EventEmitter(), view = newView(), drawn = [], asked = Object.fromEntries(Object.keys(given).map(letter => [letter, []]));
  vscode.workspace.onDidGrantWorkspaceTrust = granted.event;
  const objectsOf = (server, schema, kind) => (server.schemas[schema] ?? []).filter(item => (item.kind ?? 'table') === kind).map(item => item.name ?? item);
  const question = async ({ sourceId, schema, kind }) => {
    const letter = fake.letterOf(sourceId), server = servers[letter]; await sources.connect(sourceId, { quiet: true }); if (server.failure) throw server.failure;
    asked[letter].push(schema === undefined ? 'schemas' : `list ${schema} ${kind}`); await server.pass('question');
    return schema === undefined ? { items: Object.keys(server.schemas).sort().map(name => ({ name })), next: null, kinds: ['table', 'view', 'procedure', 'function', 'trigger', 'event'].map(one => ({ kind: one, label: one })) } : { items: objectsOf(server, schema, kind).map(name => ({ schema, kind, name })), next: null };
  };
  const catalog = registerSchemaCatalog({ workspaceState: memento }, vscode, { database: { sources, explorerViewOptions: { read: () => views, set: async (id, value) => { views[id] = value; } }, liveCatalogIdentity: () => sources.front() ? sources.identity(sources.front().id) : null },
    objectSources: { listSchemas: question, listObjects: question } });
  const tree = Object.assign(new SchemaTree(state, vscode, () => views), { queryFilesOf: queryFiles });
  tree.onDidChangeTreeData(row => { drawn.push(row === undefined ? '*' : row.label); });
  tree.attachConnectionTree(createProfileTree(vscode, { changes: changes.event, listProfiles: () => rows, activeProfile: () => state.profile, listSessions: () => [] }));
  tree.attachSchemaCatalog(catalog); tree.attachSources(sources, { memento }); tree.attachView(view); drawn.length = 0;
  const live = createLiveRows({ sources, tree }), seen = Object.fromEntries(Object.keys(given).map(letter => [letter, { logins: 0, reads: 0, asked: 0 }]));
  async function row(...way) {
    let found, among = await tree.getChildren();
    for (const [at, label] of way.entries()) { if (at) among = await tree.getChildren(found); found = among.find(one => one.label === label); if (!found) throw Error(`No row ${way.slice(0, at + 1).join(' > ')} among ${among.map(one => one.label).join(', ')}`); }
    return found;
  }
  async function shapeOf(at) {
    const shape = [];
    for (const one of await tree.getChildren(at)) { const item = tree.getTreeItem(one); shape.push([item.label, item.description, item.id, item.collapsibleState, item.contextValue, item.collapsibleState ? await shapeOf(one) : []]); }
    return shape;
  }
  const window = { ...fake, vscode, memento, contents: store, options: views, changes, catalog, tree, live, view, drawn, row, shapeOf, settle,
    labels: async (...way) => (await tree.getChildren(way.length ? await row(...way) : undefined)).map(one => [one.label, one.description].filter(Boolean).join(' ')),
    async keep(...letters) { for (const letter of letters) { await sources.refresh(ids[letter]); await sources.detach(ids[letter]); } await settle(); },
    trust() { vscode.workspace.isTrusted = true; granted.fire(); },
    stop(letter) { servers[letter].failure = refused(); }, start(letter) { servers[letter].failure = undefined; },
    questions(letter) {
      const server = servers[letter], before = seen[letter], found = [...Array(server.logins - before.logins).fill('login'), ...server.reads.slice(before.reads).map(schema => `read ${schema}`), ...asked[letter].slice(before.asked)];
      seen[letter] = { logins: server.logins, reads: server.reads.length, asked: asked[letter].length }; return found;
    },
    async close() { live.dispose(); tree.dispose(); catalog.dispose(); await sources.dispose(); if (root) await store.dispose(); },
    async restart() {
      await window.close(); const next = keptExplorer({ servers: given, options: views, memento, contents: root ? undefined : store, root, queryFiles, workbench, ...more });
      for (const letter of Object.keys(given)) Object.assign(next.servers[letter], { schemas: servers[letter].schemas, failure: servers[letter].failure }); return next;
    } };
  return window;
}

module.exports = { keptExplorer, newMemento, newView };
