'use strict';

// Hide Schemas of Database Explorer (docs/desktop-06010-tool-windows.md): the chosen schemas are not shown any more. As in DataGrip 2026.3 it does not ask, and the way back is
// Manage Shown Schemas. What is open of the tables of a hidden schema is closed, except where something would be lost.

const { definitionObject } = require('./object-tab-names');
const { ROW_COMMANDS } = require('./live-row');
const { rowSource } = require('./row-source');
const { hideIn } = require('./schema-scope');
const { targetOf } = require('./tree-objects');
const { treePlace } = require('./tree-place');

const ID = 'rocketbrain.db.tree.hideSchemas';

function createSchemaHider(vscode, { database, dbConnections, schemaCatalog }) {
  const live = () => dbConnections.liveConsoles, scopes = () => dbConnections.schemaScopes;
  /** { id, name, item, schemas } of each data source among the rows. */
  function chosen(item, items) {
    const row = item ?? database.selectedDatabaseExplorerItem?.(), all = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? [], found = new Map();
    for (const one of all.length > 1 && all.includes(row) ? all : [row]) {
      if (!one || treePlace(one)?.place !== 'schema' || one.schemaName === '') continue;
      const other = treePlace(one).family === 'mysql' ? undefined : live()?.ofNode(one), source = other ?? rowSource(one), schema = one.schemaName ?? targetOf(one)?.name; if (source?.id === undefined || !schema) continue;
      if (!found.has(source.id)) found.set(source.id, { id: source.id, name: source.name, item: other, schemas: [] }); found.get(source.id).schemas.push(schema);
    }
    return [...found.values()];
  }
  async function closeTabs({ id, name, schemas }) {
    database.tableTabs?.closeOf?.(id, schemas);
    // A definition names its data source as its tab does. Two sources with one name can't be told apart by it, so nothing is closed then.
    const named = [...(dbConnections.list?.() ?? []).map(({ profile }) => profile.name), ...(live()?.rows?.() ?? []).map(row => row.name)].filter(own => own === name); if (named.length !== 1) return;
    const tabs = (vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs).filter(tab => { const made = !tab.isDirty && definitionObject(tab.input?.uri); return made && made.source === name && schemas.includes(made.schema); });
    if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
  }
  return async function hideSchemas(item, items) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    const sources = chosen(item, items); if (!sources.length) throw Error('Select a schema in Database Explorer.');
    const hidden = [], ruled = [];
    for (const source of sources) {
      if (!source.item) {
        const shown = schemaCatalog.selection(source.id)?.schemas ?? [], left = shown.filter(name => !source.schemas.includes(name)); if (left.length === shown.length) continue;
        await schemaCatalog.select(left, source.id);
      } else {
        if (!scopes().takes(source.item.engine)) continue;
        // A schema that is there by a rule, as the default one is, stays: only a name can be taken out.
        const next = hideIn(scopes().get(source.id), source.schemas); if (!next) { ruled.push(...source.schemas); continue; }
        await scopes().put(source.id, next);
      }
      hidden.push(...source.schemas); await closeTabs(source);
    }
    if (!hidden.length && ruled.length) vscode.window.setStatusBarMessage?.(`${ruled.join(', ')}: shown by a rule of Manage Shown Schemas, not by name`, 8000);
    return { hidden };
  };
}

function registerHideSchemas(vscode, dependencies) {
  const hide = createSchemaHider(vscode, dependencies), run = dependencies.database.liveRows?.adapt(ROW_COMMANDS[ID], hide) ?? hide;
  return vscode.commands.registerCommand(ID, async (...values) => { try { return await run(...values); } catch (error) { void vscode.window.showErrorMessage(`Hide Schemas: ${error.message}`); return undefined; } });
}

module.exports = { createSchemaHider, registerHideSchemas };
