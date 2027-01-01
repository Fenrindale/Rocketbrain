'use strict';

// rocketbrain.mysqlConnected says that the data source in front is connected. The rows of Database Explorer stay without a connection, so a menu line or a
// key of a row goes by its row (docs/desktop-04980-kept-tree.md). What still asks for the source in front stands here with its reason.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const manifest = require('../package.json');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const { profileRules } = require('../src/keyboard-profile.js');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const inFront = /rocketbrain\.mysql(?:Connected|Writable)\b/u, short = id => id.replace(/^rocketbrain\./u, '');
const { commands, keybindings, menus, submenus, views, viewsWelcome } = manifest.contributes;
const words = text => text.trim().split(/\s+/u);

/** Each place with the lines that may ask for the source in front, as [reason, lines]. A line that stands there twice is named twice. */
const KEPT = {
  commands: [
    ['they are run from the palette, a console or a page, and work with the source in front', `openTableSnapshot createDatasetWorkflow replayDatasetWorkflow stageDatasetWorkflow replayDatasetBatch db.nativeDump db.nativeRestore
      db.openObjectSource db.inspectViewImpact db.findCatalogUsages db.reviewProcedureCall db.reviewPackageCall db.cacheMetadata db.openCachedMetadata db.inspectSequence localSqlAssistant.draft localSqlAssistant.explain localSqlAssistant.grounded
      acp.reviewDatabase localSqlAssistant.continueGrounded localSqlAssistant.groundedTranscript localSqlAssistant.compareProposals sql.measurePlan sql.measurePlanSeries data.verifyTransferDestination data.verifyAllTransferKeys
      data.previewTransferRecoverySql jpa.reviewExistingRelationship db.browseObjectNames db.refreshObjectMetadata db.refreshIncrementalMetadata db.forceRefreshMetadata sql.refreshCollationChecks sql.manageVirtualSchemas
      sql.goToColumnOrigin sql.explainColumnOrigin jpa.generateEntity db.systemCatalog db.inspectAccess db.inspectRoleInheritance db.reviewRoleMembership db.reviewTableGrant db.reviewCreatePrincipal db.reviewPasswordRotation
      db.reviewAccountAccess data.captureTransferSource data.transfer data.finishTransfer schema.logicalAcrossSchemas schema.exportDdl schema.copyDdl schema.ddlToConsole db.sqlGenerator results.stageEditReview
      schema.compareOriginProfile schema.compareSnapshotWithOptions schema.saveSnapshotWithStoredObjects schema.reviewSelectedRebuildWithTriggerReferences`],
    ['a console with a source of its own, or any saved source, is enough for them too', 'setTransactionIsolation openSharedConsole sql.explainVisual db.searchRows'],
    ['the Schema Catalog shows the source in front', 'schemaCatalog.select schemaCatalog.introspectSchema schemaCatalog.refresh schemaCatalog.hide schemaCatalog.restore'],
    ['in the palette they take the chosen row, and its menu has them where the row itself is enough', 'db.explorer.generateIntrospectorDiagnostics db.explorer.forceRefresh db.explorer.newSchema'],
    ['their menu lines are on rows only the plain extension has, where the source in front is the only one with rows', `sql.documentationFromExplorer db.explorer.copyDdl db.explorer.ddlToConsole db.explorer.runFunction db.explorer.runProcedure
      db.explorer.newDatabase db.explorer.newView db.explorer.generatePojos`]
  ],
  menus: [
    ['rows of the plain extension', `view/item/context/db.explorer.editData view/item/context/openTableSnapshot view/item/context/db.explorer.goToDdl view/item/context/db.explorer.goToDdl view/item/context/db.explorer.goToDdl
      view/item/context/db.inspectViewImpact view/item/context/db.findCatalogUsages view/item/context/jpa.generateEntity view/item/context/data.captureTransferSource view/item/context/data.transfer
      view/item/context/db.sqlScriptsMenu view/item/context/db.explorer.rename view/item/context/db.explorer.rename view/item/context/db.explorer.modifyTable view/item/context/db.explorer.toolsMenu
      view/item/context/db.explorer.importData view/item/context/db.explorer.copyReference view/item/context/db.explorer.copyReference view/item/context/sql.documentationFromExplorer view/item/context/db.explorer.refresh
      view/item/context/db.explorer.runFunction view/item/context/db.explorer.runProcedure view/item/context/db.copyObjectReference db.explorer.newObjectMenu/db.explorer.newView db.explorer.newObjectMenu/db.explorer.newTable
      db.explorer.newObjectMenu/db.explorer.newColumn db.explorer.newObjectMenu/db.explorer.newIndex db.explorer.newObjectMenu/db.explorer.newPrimaryKey db.explorer.newObjectMenu/db.explorer.newForeignKey
      db.sqlScriptsMenu/db.explorer.sqlGenerator db.sqlScriptsMenu/db.explorer.exportDdl`],
    ['they are on source rows by the row alone, and ask only on rows of the plain extension or on the row of the source in front', `view/item/context/db.explorer.refresh view/item/context/db.explorer.diagramsMenu
      view/item/context/db.explorer.newObjectMenu db.explorer.newObjectMenu/db.explorer.newSchema`],
    ['the row of the connection in front, which is no saved source', 'db.explorer.newObjectMenu/db.explorer.newDatabase'],
    ['menus of tools for the source in front', `db.sourceToolsMenu/db.browseObjectNames db.sourceToolsMenu/db.systemCatalog db.sourceToolsMenu/db.cacheMetadata db.sourceToolsMenu/db.openCachedMetadata db.schemaToolsMenu/schema.saveSnapshot
      db.schemaToolsMenu/schema.saveSnapshotWithStoredObjects db.schemaToolsMenu/schema.compareSnapshotWithOptions db.schemaToolsMenu/schema.programs db.schemaToolsMenu/schema.programsWithInputs
      sql.queryMenu/sql.manageVirtualSchemas view/title/analysis.compareCatalog`],
    ['the title of Database Explorer in the plain extension; the desktop has a toolbar of its own', `view/title/db.explorer.refresh view/title/db.searchRows view/title/db.searchRows view/title/schema.exportDdl view/title/schema.diagram
      view/title/refresh view/title/schema.createTable`],
    ['a SQL file without a source of its own, and a definition that was opened from the source in front', 'editor/context/sql.sessionMenu editor/title/sql.sessionMenu editor/title/db.refreshObjectSource editor/title/db.inspectSequence']
  ],
  keybindings: [['the plain extension; the desktop has keys of its own', 'sql.documentationFromExplorer sql.explainVisual schemaCatalog.refresh db.browseObjectNames sql.goToColumnOrigin']],
  views: [['the Schema Catalog shows the source in front, and the desktop hides it', 'schemaCatalog']],
  viewsWelcome: [['a view with nothing in it', 'schemaCatalog dbServices']],
  'desktop/keyboard-defaults.cjs': [
    ['the view of the Schema Catalog', 'database.generate schemaCatalog.copyReference schemaCatalog.refresh schemaCatalog.openFocused'],
    ['any saved source is enough too', 'db.searchRows db.searchRows']
  ],
  'src/keyboard-profile.js': [['chords of the plain extension', 'sql.explainVisual schemaCatalog.refresh db.browseObjectNames sql.goToColumnOrigin']]
};
/** The lines of the workbench, by a part of each. */
const WORKBENCH = {
  'rocketbrainTitlebar.ts': [
    ['the toolbar is drawn again when the source in front changes', "'rocketbrain.sqlToolbarDataSource', 'rocketbrain.mysqlConnected',"],
    ['Browse and Refresh Database Objects and the plans work with the source in front', 'const connected = () => trusted() &&'],
    ['any saved source is enough too', "command: 'rocketbrain.db.searchRows'"]
  ]
};

test('every line that asks for the source in front has a reason, and every reason still has its line', () => {
  const found = {
    commands: commands.filter(item => inFront.test(item.enablement)).map(item => short(item.command)),
    menus: Object.entries(menus).flatMap(([menu, items]) => items.filter(item => inFront.test(item.when)).map(item => `${short(menu)}/${short(item.command ?? item.submenu)}`)),
    keybindings: keybindings.filter(item => inFront.test(item.when)).map(item => short(item.command)),
    views: Object.values(views).flat().filter(item => inFront.test(item.when)).map(item => short(item.id)),
    viewsWelcome: viewsWelcome.filter(item => inFront.test(item.when)).map(item => short(item.view)),
    'desktop/keyboard-defaults.cjs': newBindings.filter(([, , when]) => inFront.test(when)).map(([, id]) => short(id)),
    'src/keyboard-profile.js': profileRules('win32').filter(rule => inFront.test(rule.when)).map(rule => short(rule.command))
  };
  for (const [place, lines] of Object.entries(found)) assert.deepEqual(lines.sort(), KEPT[place].flatMap(([, ids]) => words(ids)).sort(), place);
  const folder = path.join(__dirname, '..', 'desktop', 'workbench');
  for (const name of fs.readdirSync(folder).filter(file => file.endsWith('.ts'))) {
    const lines = fs.readFileSync(path.join(folder, name), 'utf8').split('\n').filter(line => inFront.test(line)), parts = (WORKBENCH[name] ?? []).map(([, part]) => part);
    assert.equal(lines.length, parts.length, name); for (const part of parts) assert.equal(lines.filter(line => line.includes(part)).length, 1, `${name}: ${part}`);
  }
});

/** The context menu of a row as the desktop builds it from package.json and the recorded menus: rows(keys) gives [titles, command, is it on]. */
function desktopMenus() {
  const { contributes } = applyDesktopExtensionProfile(structuredClone(manifest)), workbench = createWorkbench('datagrip', false, 1), { menuRegistry, contextKeyExpr } = workbench;
  const own = new Map(contributes.commands.map(item => [item.command, item])), nested = new Map(submenus.map(item => [item.id, item.label])), when = text => text && contextKeyExpr.deserialize(text);
  const commandOf = id => ({ id, title: own.get(id)?.title ?? id, precondition: when(own.get(id)?.enablement) });
  for (const id of own.keys()) menuRegistry.addCommand(commandOf(id));
  for (const [menu, items] of Object.entries(contributes.menus)) {
    const target = menu === 'view/item/context' ? 'view-item-context' : nested.has(menu) && menu; if (!target) continue;
    for (const item of items) {
      const [group, order] = (item.group ?? '').split('@'), line = { group: group || undefined, order: order && Number(order), when: when(item.when) };
      menuRegistry.appendMenuItem(target, item.submenu ? { ...line, submenu: item.submenu, title: nested.get(item.submenu) } : { ...line, command: commandOf(item.command) });
    }
  }
  const titleOf = item => { const title = item.command?.title ?? item.title; return title?.value ?? title; };
  const context = keys => ({ getValue: key => key in keys ? keys[key] : workbench.contextValue(key) });
  const rows = (keys, menu = 'view-item-context', above = []) => menuRegistry.getMenuItems(menu).filter(item => item.group !== 'inline' && (!item.when || item.when.evaluate(context(keys)))).flatMap(item => item.submenu
    ? rows(keys, item.submenu, [...above, titleOf(item)]) : [[[...above, titleOf(item)].join(' > '), item.command.id, !/unavailable/u.test(item.command.id) && item.command.precondition?.evaluate(context(keys)) !== false]]);
  /** The buttons at the end of a row. */
  // The tree draws them from a menu of their own, without the rows of the whole context menu (desktop/tree-key-selection.cjs).
  const inline = keys => { const own = contributes.menus['view/item/context'].filter(item => /^inline/u.test(item.group ?? '')), made = menuRegistry.getMenuItems('RocketbrainTreeInline'); assert.deepEqual(made.map(item => item.command.id), own.map(item => item.command)); return made.filter(item => !item.when || item.when.evaluate(context(keys))).map(item => short(item.command.id)); };
  /** How many alternatives the longest condition of a row has. */
  const longest = () => menuRegistry.getMenuItems('view-item-context').reduce((most, item) => (item.when?.terms ?? 1) > most[0] ? [item.when.terms, titleOf(item)] : most, [0]);
  return { rows, inline, longest };
}
const base = { view: 'rocketbrain.databases', 'rocketbrain.workspaceMode': 'datagrip', isWorkspaceTrusted: true, workspaceFolderCount: 1, 'rocketbrain.hasDatabaseProfiles': true, 'rocketbrain.databaseSourceWritable': true };
const known = { 'rocketbrain.databaseSourceKnown': true }, front = { 'rocketbrain.mysqlConnected': true, 'rocketbrain.mysqlWritable': true };
const NEVER = { ...base, viewItem: 'rocketbrain.connectionProfile' }, KEPT_ROW = { ...base, ...known, viewItem: 'rocketbrain.connectionProfileActive' }, CONNECTED = { ...KEPT_ROW, ...front, 'rocketbrain.databaseSourceConnected': true };

test('the menu of a MySQL or MariaDB source goes by that source: never read, read once, connected', () => {
  const { rows, inline } = desktopMenus(), titles = ['Refresh', 'Deactivate', 'New > Schema', 'Tools > Manage Shown Schemas…', 'Diagnostics > Force Refresh', 'Diagnostics > Generate Introspector Diagnostic Files'];
  const on = keys => { const found = rows(keys); return titles.filter(title => { const lines = found.filter(([text]) => text === title); assert.equal(lines.length, 1, title); return lines[0][2]; }); };
  assert.deepEqual(on(NEVER), ['Refresh', 'Tools > Manage Shown Schemas…', 'Diagnostics > Force Refresh']);
  assert.deepEqual(on(KEPT_ROW), titles.filter(title => title !== 'Deactivate'));
  assert.deepEqual(on(CONNECTED), titles);
  // The button with the number of the shown schemas opens their list. A source nobody read has no number.
  assert.deepEqual([NEVER, KEPT_ROW, CONNECTED].map(keys => inline(keys)), [[], ['db.explorer.selectSchema'], ['db.explorer.selectSchema']]);
  assert.deepEqual(inline({ ...KEPT_ROW, isWorkspaceTrusted: false }), []);
  // A schema of All Namespaces that nobody read has its own Refresh, which connects.
  assert.deepEqual(inline({ ...base, ...known, viewItem: 'rocketbrain.uninspectedSchema' }), ['db.explorer.refresh']);
});

test('the schemas to read are chosen at every source whose driver tells them, and at the rows below it', () => {
  const { rows, inline } = desktopMenus(), title = 'Tools > Manage Shown Schemas…', on = viewItem => rows({ ...base, viewItem }).filter(([text]) => text === title).map(row => [row[1], row[2]]), command = 'rocketbrain.db.explorer.selectSchema';
  for (const engine of ['jdbc', 'oracle', 'h2', 'hsqldb', 'derby', 'cockroach', 'clickhouse', 'sqlServer']) {
    assert.deepEqual(on(`rocketbrain.${engine}Profile`), [[command, true]], engine); assert.deepEqual(on(`rocketbrain.${engine}ProfileActive`), [[command, true]], engine);
    // The count of the read schemas is the button. A source that is not connected has none.
    assert.deepEqual([inline({ ...base, viewItem: `rocketbrain.${engine}Profile` }), inline({ ...base, viewItem: `rocketbrain.${engine}ProfileActive` })].map(list => list.filter(id => id === 'db.explorer.selectSchema').length), [0, 1], engine);
  }
  for (const engine of ['firebird', 'sqlite', 'duckdb']) assert.ok(on(`rocketbrain.${engine}ProfileActive`).every(([, isOn]) => !isOn), engine);
  for (const row of ['schema.h2', 'table.h2.importData', 'table.postgresql', 'views.oracle', 'schema.sqlserver', 'schema', 'table']) assert.deepEqual(on(`rocketbrain.tree.jdbc.${row}`), [[command, true]], row);
  for (const row of ['jdbc.table.noSchemas', 'jdbc.schema.noSchemas', 'sqlite.table']) assert.ok(on(`rocketbrain.tree.${row}`).every(([, isOn]) => !isOn), row);
});

test('SQLite Force Refresh uses the registered command condition and the clicked rows with no MySQL connection', () => {
  const { rows } = desktopMenus();
  const enabled = keys => rows({ ...base, ...keys }).filter(([title]) => title === 'Diagnostics > Force Refresh').map(row => row[2]);
  for (const viewItem of ['rocketbrain.sqliteProfile', 'rocketbrain.sqliteProfileActive']) {
    assert.deepEqual(enabled({ viewItem }), [true]);
    assert.deepEqual(enabled({ viewItem, 'rocketbrain.db.sqliteSelection': 'sources' }), [true]);
    assert.deepEqual(enabled({ viewItem, 'rocketbrain.db.sqliteSelection': 'schema', ...front }), [false]);
    assert.deepEqual(enabled({ viewItem, isWorkspaceTrusted: false }), [false]);
  }
});

test('no menu of a row in the desktop changes when another source is connected', () => {
  const { rows, inline } = desktopMenus();
  for (const place of ['', 'schema', 'tables', 'table', 'view', 'routine', 'columns', 'column', 'key', 'foreignKey', 'index', 'trigger']) for (const more of place ? ['', '.other', '.fixed'] : ['']) for (const source of place ? [KEPT_ROW] : [NEVER, KEPT_ROW]) {
    const keys = place ? { ...source, viewItem: `rocketbrain.tree.mysql.${place}${more}`, 'rocketbrain.databaseTreePlace': `mysql.${place}${more}` } : source, name = keys.viewItem;
    const alone = rows(keys); assert.ok(alone.length > 20, name);
    assert.deepEqual(rows({ ...keys, ...front }), alone, name); assert.deepEqual(inline({ ...keys, ...front }), inline(keys), name);
  }
});

// Code OSS writes every condition out as a list of alternatives. The rows outside the recorded menus ask for none of them, which doubled the list with each new
// menu until the window stopped (docs/desktop-05790-files-menus.md).
test('the menus of a tree make no condition with hundreds of alternatives', () => {
  const [most, title] = desktopMenus().longest(); assert.ok(most <= 256, `${title}: ${most}`);
});
