import type { ContextMenuSpec, MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';

// BEGIN ROCKETBRAIN DATABASE TREE MENU
// The context menus of the rows below a data source in Database Explorer: schemas, the folders of their objects, tables, views and
// routines, and the columns, keys, foreign keys, indexes and triggers inside a table. DataGrip 2026.3 builds them from the same
// parts, so this does too; the parts were recorded from a SQLite file and from MariaDB on 2026-12-16, and from PostgreSQL, Oracle, SQL Server
// and H2 on 2026-12-31 (treeEngines). SQLite's menus also serve the other engines, whose own rows were not recorded. A row without a command is off.
//
// The extension names the place of a row in its viewItem: rocketbrain.tree.<family>.<place>, then the engine of a JDBC data source where it is
// one of treeEngines, .other for an object outside the schema Rocketbrain works in and .fixed for one that cannot be changed (src/db/tree-place.js).
// .guarded: the source is read-only by its options (docs/desktop-05720-data-source-options.md). Its changes are off as well, except Rename…, and what brings something in is not there.

export type TreeFamily = 'mysql' | 'sqlite';
export const treePlaces = ['schema', 'tables', 'table', 'views', 'view', 'routines', 'routine', 'columns', 'column', 'keys', 'key', 'foreignKeys', 'foreignKey', 'indexes', 'index', 'checks', 'check', 'triggers', 'trigger'] as const;
export type TreePlace = typeof treePlaces[number];
/**
 * The engines that have menus of their own below a JDBC data source (docs/desktop-05670-engine-row-menus.md). PostgreSQL and H2 were recorded over a connection, Oracle and SQL
 * Server from a DDL data source: what such a source leaves out, as Import/Export, is what SQLite has there. `around`: what New makes in any schema. `schema`: a schema can be modified.
 * `indexed`: the kind of view New makes an index of. `runs`: a routine can be run.
 * `within`: the parts whose names count in their table only have no Generate DDL to Query Console.
 */
export const treeEngines = ['postgresql', 'oracle', 'sqlserver', 'h2'] as const;
export type TreeEngine = typeof treeEngines[number];
const engineRows: Record<TreeEngine, { around: string[]; schema?: true; indexed?: 'view' | 'materialized'; materialized?: true; runs?: true; within?: string }> = {
	postgresql: { around: ['Table', 'Materialized View', 'View', 'Operator', 'Sequence', 'Collation', 'Schema', 'Language', 'Database', 'Role', 'User'], schema: true, indexed: 'materialized', materialized: true, runs: true, within: 'trigger' },
	oracle: { around: ['Table', 'Materialized View', 'View', 'Sequence', 'User'], materialized: true, runs: true },
	sqlserver: { around: ['Table', 'View', 'Sequence', 'Schema', 'Database Principal', 'Database', 'Server Principal'], schema: true, indexed: 'view', runs: true, within: 'index' },
	h2: { around: ['Table', 'View', 'Sequence', 'Constant', 'Schema', 'Role', 'User'], schema: true, within: 'trigger' }
};
/** The rows of what a driver only names: routines, sequences, types and the like, and the rules of a table (namePlace in src/db/tree-place.js). */
export const namePlaces = ['routines', 'routine', 'sequences', 'sequence', 'types', 'type', 'synonyms', 'synonym', 'constants', 'constant', 'packages', 'package', 'rules', 'rule'] as const;
type NamePlace = typeof namePlaces[number];

const named = new Set<string>(namePlaces), nameFolders = new Set<string>(namePlaces.filter(place => place.endsWith('s') && place !== 'rules'));
const partFolders = new Set<TreePlace | NamePlace>(['columns', 'keys', 'foreignKeys', 'indexes', 'checks', 'triggers', 'rules']), parts = new Set<TreePlace | NamePlace>(['column', 'key', 'foreignKey', 'index', 'check', 'trigger', 'rule']);
const folders = new Set<string>(['tables', 'views', ...partFolders, ...nameFolders]);
const row = (t: string, k?: string, c?: string, e?: string): MainMenuSpecRow => ({ t, ...(k ? { k } : {}), ...(c ? { c: c.includes('.') ? c : `rocketbrain.db.tree.${c}` } : {}), ...(e ? { e } : {}) });
const sub = (t: string, s: MainMenuSpecRow[]): MainMenuSpecRow => ({ t, s });
// A row that is called otherwise while several rows are chosen.
const counted = (one: string, several: string, k: string | undefined, c: string): MainMenuSpecRow[] => [[one, ' == false'], [several, '']].map(([t, e]) => ({ t, ...(k ? { k } : {}), c: `rocketbrain.db.tree.${c}`, w: `rocketbrain.databaseTreeSeveral${e}` as const }));
const ofOne = 'viewItem =~ /\\.one\\b/' as const, free = '!(viewItem =~ /\\.(?:fixed|guarded)/)', kept = '!(viewItem =~ /\\.fixed/)', open = '!(viewItem =~ /\\.guarded/)' as const, own = '!(viewItem =~ /\\.other/)', told = '!(viewItem =~ /\\.tree\\.jdbc/)';
// The texts of the triggers of an engine without menus of its own can be read where its file says so (src/db/engine-definitions.js).
const defined = '!(viewItem =~ /\\.tree\\.jdbc\\.triggers?\\b(?!.*\\.defined)/)';

// The colors of Set Color on a data source, a folder of them and the rows below a data source.
const colorRows: MainMenuSpecRow[] = [...['none', 'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'purple', 'gray'].map((color): MainMenuSpecRow =>
	({ t: color === 'none' ? 'No Color' : color[0].toUpperCase() + color.slice(1), c: 'rocketbrain.connections.setColor', a: color })),
	{ t: 'Custom', c: 'rocketbrain.connections.customColor' }];
const settingsRow: MainMenuSpecRow = { t: 'Settings…', c: 'rocketbrain.desktop.settingsDialog', a: { page: 'database-explorer' } };
// A row below a data source: the colors, then Share through VCS (off) and Apply to Children, which takes the colors below it away.
const rowColors: MainMenuSpecRow[] = [...colorRows, '-', { t: 'Share through VCS' }, { t: 'Apply to Children', c: 'rocketbrain.connections.applyColorToChildren' }, '-', settingsRow];

// Introspection Level (docs/desktop-05640-introspection-level.md). The first row says what a schema gets without a level of its own. A row below a schema only shows its level.
// The context key comes with the row (desktop/introspection-level-rows.cjs): what was set there, what it gets without that, and what the row shows.
function levelRows(isOn: boolean): MainMenuSpecRow[] {
	const titles = ['Auto select', 'Level 1: Names only', 'Level 2: Skip sources', 'Level 3: Everything'], c = isOn ? { c: 'rocketbrain.connections.introspectionLevel' } : {}, key = 'rocketbrain.introspectionLevel' as const;
	return [...titles.map((title, level): MainMenuSpecRow => ({ t: `Default (${title})`, ...c, a: 0, w: `${key} =~ /^\\d\\.${level}/`, on: `${key} =~ /^0/` })), '-',
		...titles.slice(1).map((t, at): MainMenuSpecRow => ({ t, ...c, a: at + 1, on: `${key} =~ /^${at + 1}/` }))];
}

// Virtual columns, foreign keys and views are kept in a file of the project, so they can be made where nothing of the server may change (docs/desktop-05920-virtual-objects.md).
const virtualView = row('Virtual View', undefined, 'newVirtualView'), virtualNew = (isOn: boolean): MainMenuSpecRow[] => [row('Virtual Column', undefined, isOn ? 'newVirtualColumn' : undefined), row('Virtual Foreign Key', undefined, isOn ? 'newVirtualForeignKey' : undefined)];
const externalRow: MainMenuSpecRow[] = [{ t: 'Edit External Objects File', c: 'rocketbrain.db.tree.externalFile', w: 'viewItem =~ /\\.external/' }];

/** Object Actions of the recorded engines. */
function engineDone(engine: TreeEngine, place: TreePlace | NamePlace, materialized: boolean, [truncate, key]: MainMenuSpecRow[], comment: MainMenuSpecRow, grants: MainMenuSpecRow): MainMenuSpecRow[] {
	const granted = /^(?:schema|table|column|views?|routine|sequence|type|synonym)$/u.test(place), emptied = ['schema', 'tables', 'table'].includes(place), keyed = place === 'table' || parts.has(place);
	const groups: MainMenuSpecRow[][] = [];
	if (engine === 'postgresql') groups.push([
		...place === 'schema' || materialized ? [row('Refresh Materialized View', undefined, 'refreshView', free)] : [],
		...emptied || /^(?:key|foreignKey|trigger|check|rule)s?$/u.test(place) ? [row('Disable triggers/constraints')] : [],
		...!folders.has(place) ? [comment] : [], ...granted ? [grants] : []], [...emptied ? [truncate] : [], ...keyed ? [key] : []]);
	// The comments of Oracle and SQL Server were not seen: a DDL data source leaves them out, those of PostgreSQL and H2 too.
	else groups.push([...engine === 'h2' && !folders.has(place) && place !== 'synonym' ? [comment] : [], ...granted && engine === 'sqlserver' ? [grants] : []], [...emptied ? [truncate] : [], ...keyed ? [key] : []]);
	return groups.filter(group => group.length).flatMap((group, index) => index ? ['-' as const, ...group] : group);
}

/** The same menu for a row the driver only names. The commands of an object do not take it; src/db/name-rows-vscode.js has those that need no more than the name. */
const namedCommands: Record<string, string> = { newConsole: 'rocketbrain.db.names.newConsole', runScript: 'rocketbrain.db.names.runScript', copyReference: 'rocketbrain.db.names.copyReference', refresh: 'rocketbrain.db.explorer.refresh' };
// The definitions of these are read from the catalog of their engine (docs/desktop-05830-engine-definitions.md). Not every engine has a statement for another name.
const writtenCommands: Record<string, string> = { goToDdl: 'rocketbrain.db.names.goToDdl', copyDdl: 'rocketbrain.db.names.copyDdl', ddlToConsole: 'rocketbrain.db.names.ddlToConsole', findUsages: 'rocketbrain.db.names.findUsages', rename: 'rocketbrain.db.names.rename', drop: 'rocketbrain.db.names.drop' };
const nameConditions: Record<string, string> = { rename: '!(viewItem =~ /\\.(?:fixed|noRename)/)', drop: free };
const nameRowsOf = (engine: TreeEngine | undefined, place: NamePlace, sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => {
	const known = (item: MainMenuSpecRow): MainMenuSpecRow => {
		if (item === '-') return item; if (item.s) return { ...item, s: item.s.map(known) };
		const own = /^rocketbrain\.db\.tree\.(.+)$/u.exec(item.c ?? '')?.[1]; if (!own) return item;
		const { c: _command, e: _condition, ...rest } = item, c = namedCommands[own] ?? (own !== 'findUsages' || place === 'routine' ? writtenCommands[own] : undefined), e = nameConditions[own]; return c ? { ...rest, c, ...e ? { e } : {} } : rest;
	};
	return rowsOf('sqlite', place, sources, engine).map(known);
};

function rowsOf(family: TreeFamily, place: TreePlace | NamePlace, sources: readonly MainMenuSpecRow[], engine?: TreeEngine, materialized = false): MainMenuSpecRow[] {
	const at = engine && engineRows[engine], many = family === 'mysql' || at !== undefined;
	const mysql = family === 'mysql', folder = folders.has(place), part = parts.has(place), inTable = part || partFolders.has(place) || place === 'table';
	const data = place === 'table' || place === 'view', object = data || place === 'routine', only = (command: string) => mysql ? command : undefined;

	// The windows of tables and views know PostgreSQL behind its driver (docs/desktop-05680-postgresql-tables.md), but no index of a materialized view.
	const written = engine === 'postgresql', writes = written ? free : `${free} && ${told}`;
	// New begins with what the row itself holds.
	const made: Record<string, string | undefined> = { Column: 'newColumn', 'Unique Key': 'newKey', 'Foreign Key': 'newForeignKey', Index: 'newIndex', Check: 'newCheck', Trigger: 'newTrigger', Table: 'newTable', View: 'newView', 'Materialized View': written ? 'newMaterializedView' : undefined, Schema: only('newSchema') };
	const inside = many ? ['Column', 'Unique Key', 'Foreign Key', 'Index', 'Check', ...mysql ? ['Trigger'] : []] : ['Column', 'Index'], around = at?.around ?? ['Table', 'View', ...mysql ? ['Sequence', 'Schema', 'User', 'Role'] : []];
	const first = many && /^key/u.test(place) ? 'Unique Key' : many && /^foreign/u.test(place) ? 'Foreign Key' : /^index/u.test(place) ? 'Index' : many && /^check/u.test(place) ? 'Check' : mysql && /^trigger/u.test(place) ? 'Trigger' : /^view/u.test(place) ? materialized ? 'Materialized View' : 'View' : at && /^sequence/u.test(place) ? 'Sequence' : at?.around.includes('Constant') && /^constant/u.test(place) ? 'Constant' : at && place === 'type' ? 'Check' : undefined;
	const kinds = [...inTable ? inside : [], ...around], indexed = place === 'view' && at?.indexed === (materialized ? 'materialized' : 'view'), ordered = [...indexed ? ['Index'] : [], ...first ? [first, ...kinds.filter(kind => kind !== first)] : kinds];
	const create = sub('New', [row('Query Console', 'Ctrl+Shift+Q', 'newConsole'), row('Query File…', 'Ctrl+Alt+Shift+Q', 'rocketbrain.desktop.newQueryFile'), '-',
		...ordered.map(kind => row(kind, undefined, written && place === 'view' && kind === 'Index' ? undefined : made[kind], made[kind] && writes)), '-',
		...inTable || place === 'view' ? virtualNew(!named.has(place)) : [], named.has(place) ? row('Virtual View') : virtualView, '-', ...sources, '-', row('Driver', undefined, 'rocketbrain.desktop.newDriver')]);

	const kind = materialized ? 'Materialized View' : 'View', name = ({ schema: 'Schema', table: 'Table', view: kind, views: kind, column: 'Column', key: 'Key', keys: 'Key', foreignKey: 'Foreign Key', index: 'Index', check: 'Check', checks: 'Check', ...at ? { foreignKeys: 'Foreign Key', tables: 'Table', columns: 'Column', indexes: 'Index', sequence: 'Sequence', sequences: 'Sequence', constant: 'Constant', constants: 'Constant' } : { trigger: 'Trigger', triggers: 'Trigger' } } as Record<string, string | undefined>)[place];
	const modifies = at ? place === 'schema' && !at.schema ? undefined : name : mysql ? name : data || place === 'column' || place === 'index' ? name : undefined;
	// Set Color of a row colors it and the rows below it; Auto gives it the color of the row above it again (docs/desktop-04230-row-colors.md).
	const colors = sub('Set Color', [{ t: 'Auto (Current)', c: 'rocketbrain.connections.setColor', a: 'auto' }, '-', ...rowColors]);

	// What a driver of another engine cannot tell or do stays off there.
	const stays = engine === 'oracle' && place === 'view' || engine === 'h2' && ['trigger', 'sequence', 'constant'].includes(place);
	const renamed = stays ? undefined : object || place === 'column' || named.has(place) && !folder || (many ? part : place === 'index' || place === 'trigger') ? 'rename' : undefined;
	const renames = data && place !== 'view' || place === 'column' || many ? kept : `${kept} && ${told}`;
	const definition = /^views?$/u.test(place) ? '!(viewItem =~ /\\.noViewDdl/)' : /^triggers?$/u.test(place) && !at ? defined : undefined;
	const about: MainMenuSpecRow[] = folder
		? [row('Open the List', 'F4'), row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure', 'Ctrl+D')]
		: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation', mysql ? undefined : '!(viewItem =~ /\\.noDocumentation/)'),
			row('Compare Schema Structure With…', 'Ctrl+D', place === 'schema' ? only('rocketbrain.schema.compareOriginProfile') : undefined, own),
			sub('Navigation', [row('Go to DDL', 'Ctrl+B', place === 'schema' ? undefined : 'goToDdl', definition), row('Related Symbol…', 'Ctrl+Alt+B'), row('Jump to Query Console…', 'Ctrl+Shift+F10', 'rocketbrain.connections.selectSourceConsole')]),
			row('Find Usages', 'Alt+F7', object || ['schema', 'column', 'foreignKey', 'index', 'trigger'].includes(place) ? 'findUsages' : undefined)];
	const levels: MainMenuSpecRow[] = mysql ? [sub('Introspection Level', levelRows(place === 'schema')), '-'] : engine === 'postgresql' ? [sub('Introspection Level', [row('Default (Auto select)'), '-', row('Level 1: Names only'), row('Level 2: Skip sources'), row('Level 3: Everything')]), '-'] : [];

	const templates = [row('Select all rows from a table', undefined, 'selectAll'), row('Select first N rows from a table', undefined, 'selectFirst'), row('Insert rows into a table', undefined, 'insertRows'),
		row('Update values in a table', undefined, 'updateRows'), row('Delete rows from a table', undefined, 'deleteRows'), row('New view definition', undefined, 'viewDefinition')];
	const original = !at && (object || ['tables', 'views', 'routines'].includes(place) || /^trigger/u.test(place) || (mysql ? place === 'schema' : /^index/u.test(place)));
	// DataGrip 2026.3 had SQL Generator on for a SQLite schema, its folders of tables, views and virtual tables, a table and a view (2026-12-22).
	// SQL Generator works on a schema, a folder of tables or views, a table or a view of every engine (docs/desktop-04650-sql-generator-engines.md).
	const generates = data || ['schema', 'tables', 'views'].includes(place);
	const scripts = sub('SQL Scripts', [row('SQL Generator…', 'Ctrl+Alt+G', generates ? 'sqlGenerator' : undefined), '-', row('Request and Copy Original DDL', undefined, original ? 'copyOriginalDdl' : undefined, mysql ? undefined : told), row('Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', /^column/u.test(place) ? undefined : 'copyDdl', definition),
		.../^column/u.test(place) || !mysql && (place.startsWith(at ? at.within ?? '-' : 'trigger') || /^rules?$/u.test(place)) ? [] : [row('Generate DDL to Query Console', 'Ctrl+Alt+Shift+B', 'ddlToConsole', definition)],
		...partFolders.has(place) ? [] : ['-' as const, ...place === 'schema' || folder ? [{ t: 'Run SQL Script…', c: 'rocketbrain.db.tree.runScript', w: open }] : place === 'routine' ? templates.map(item => row((item as { t: string }).t)) : templates]]);

	const truncate = row('Truncate…', undefined, 'truncate', free), grants = row('Modify Grants…'), comment = row('Modify Comment…'), key = row('Drop Primary Key', undefined, 'dropPrimaryKey', free);
	const done: MainMenuSpecRow[] = mysql ? { schema: [grants, '-', truncate], tables: [truncate], table: [comment, grants, '-', truncate, key], views: [grants], view: [grants], routines: [grants], routine: [comment, grants],
		column: [comment, grants, '-', key], key: [key], foreignKey: [key], index: [comment, '-', key], check: [key], trigger: [key] }[place as string] as MainMenuSpecRow[] ?? [] : at ? engineDone(engine!, place, materialized, [truncate, key], comment, grants) : ['schema', 'tables', 'table'].includes(place) ? [truncate] : [];
	const tools = sub('Tools', [row('Manage Shown Schemas…', undefined, mysql ? 'selectSchema' : 'rocketbrain.db.explorer.selectSchema', mysql || at ? undefined : named.has(place) ? '!(viewItem =~ /\\.names\\.\\w+\\.(?:duckdb|firebird)/)' : 'viewItem =~ /\\.tree\\.jdbc/ && !(viewItem =~ /\\.noSchemas/)'), ...['schema', 'tables', 'views', 'table', 'view'].includes(place) ? [row('Full-Text Search…', 'Ctrl+Alt+Shift+F', 'rocketbrain.db.searchRows')] : [],
		...folder ? [] : [row('Add Bookmark', 'F11', 'rocketbrain.db.tree.key.bookmark')], ...externalRow, '-', ...place === 'schema' ? [row('Hide Schemas', undefined, 'hideSchemas', mysql || at ? undefined : 'viewItem =~ /\\.tree\\.jdbc/ && !(viewItem =~ /\\.noSchemas/)'), '-' as const] : [],
		sub('Scripted Extensions', [row('Generate POJOs.groovy', undefined, data ? only('generatePojos') : undefined, own), '-', row('Go To Scripts Directory')])]);

	const load: MainMenuSpecRow = { t: 'Import Data from File(s)…', c: 'rocketbrain.db.tree.importFiles', e: `${kept} && (${told} || viewItem =~ /\\.importData/)`, w: open }, copy = data ? counted('Copy Table to…', 'Copy Tables to…', 'F5', 'copyTable') : [row('Copy Table to…', 'F5', 'copyTable')], dump = row('Dump to DDL Data Source', undefined, 'dumpDdl');
	const save = row("Export with 'mariadb-dump'…"), pg: MainMenuSpecRow[] = engine === 'postgresql' ? ['-', row("Export with 'pg_dump'…"), { t: "Restore with 'pg_restore'…", w: open }] : [], one = counted('Export Data to File', 'Export Data to Files', undefined, 'exportData'), several: MainMenuSpecRow[] = at ? [{ t: 'Export Data to File', c: 'rocketbrain.db.tree.exportData', w: ofOne }, { t: 'Export Data to Files', c: 'rocketbrain.db.tree.exportData', w: `!(${ofOne})` as const }] : [row('Export Data to Files', undefined, 'exportData')];
	const moved: MainMenuSpecRow[] = place === 'schema' ? [load, dump, ...mysql ? ['-' as const, save, { t: "Restore with 'mysql'…", w: open } as MainMenuSpecRow] : pg] : place === 'tables' || place === 'views' && !mysql ? [...several, load] : place === 'views' ? [row('Export Data to File', undefined, 'exportData'), load] : nameFolders.has(place) ? [load]
		: data ? [...one, ...place === 'table' ? [load] : [], ...copy, dump, ...mysql ? ['-' as const, save] : pg] : partFolders.has(place) ? [load, ...copy] : [dump];
	// A diagram is drawn for the data sources of every engine (docs/desktop-03450-show-diagram-every-source.md).
	const diagram = place === 'schema' || inTable && !part && !folder || place === 'view' ? (id: string) => id : () => undefined;
	const drops = mysql || at && place !== 'schema' || named.has(place) || /^(?:table|view|trigger)s?$|^index/u.test(place);

	return [create, ...modifies ? at && folder ? [{ t: `Modify ${modifies}…`, k: 'Ctrl+F6', w: ofOne }] : [row(`Modify ${modifies}…`, 'Ctrl+F6', data || part ? 'modify' : undefined, writes)] : [],
		...folder ? [{ t: 'Copy/Paste', s: [], u: 1 } as MainMenuSpecRow] : [sub('Copy/Paste', [row('Copy Reference', 'Ctrl+Alt+Shift+C', 'copyReference')])],
		...data || part && place !== 'trigger' && place !== 'rule' || engine === 'h2' && place === 'synonym' ? [row('Edit Data', 'F4', 'editData')] : [], row('Refresh', 'Ctrl+F5', 'refresh'), ...data ? [row('Join Across Data Sources…')] : [], '-',
		row('Rename…', 'Shift+F6', renamed, renames), ...folder ? [] : [colors], '-', ...about, '-', ...levels, ...place !== 'routine' ? [] : at ? !at.runs ? [] : [{ t: 'Run Procedure…', w: '!(viewItem =~ /\\.function/)' as const }, { t: 'Run Function…', w: 'viewItem =~ /\\.function/' as const }, '-' as const] : [row('Run Procedure…', undefined, 'runRoutine', own), '-' as const],
		scripts, ...done.length ? [{ t: 'Object Actions', s: done, w: open } as MainMenuSpecRow] : [], tools, sub('Import/Export', moved), sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U', diagram('diagram')), row('Show Diagram Popup…', 'Ctrl+Alt+U', diagram('diagramPopup'))]), '-',
		sub('Diagnostics', [row('Dump Metadata Model'), row('Generate Introspector Diagnostic Files', undefined, only('diagnosticFiles'), own), '-', row('Clear Stored Sources')]), '-', row('Drop…', 'Delete', drops ? 'drop' : undefined, free)];
}

// The rows of a virtual column, foreign key or view and of their folders (DataGrip 2026.3, 2027-01-01). A row is off where the original has it and there is nothing for it here.
export const virtualPlaces = ['columns', 'column', 'keys', 'key', 'views', 'view'] as const;
function virtualRowsOf(place: typeof virtualPlaces[number], sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] {
	const folder = place.endsWith('s'), view = place.startsWith('view'), own = (command: string) => `rocketbrain.db.virtual.${command}`, off = (...titles: string[]) => titles.map(title => row(title));
	const [column, key] = virtualNew(true), first = view ? [virtualView] : place.startsWith('key') ? [key, column, virtualView] : [column, key, virtualView];
	const create = sub('New', [row('Query Console', 'Ctrl+Shift+Q', own('newConsole')), row('Query File…', 'Ctrl+Alt+Shift+Q', 'rocketbrain.desktop.newQueryFile'), '-', ...first, '-',
		...view ? off('Table', 'View') : off('Column', 'Unique Key', 'Foreign Key', 'Index', 'Check', 'Table', 'View'), '-', ...sources, '-', row('Driver', undefined, 'rocketbrain.desktop.newDriver')]);
	const name = view ? 'Virtual View' : place.startsWith('key') ? 'Virtual Foreign Key' : 'Virtual Column';
	const about: MainMenuSpecRow[] = folder ? [row('Open the List', 'F4'), row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure', 'Ctrl+D')]
		: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation'), row('Compare Schema Structure', 'Ctrl+D'),
			sub('Navigation', [row('Go to DDL', 'Ctrl+B', view ? undefined : own('goToDdl')), row('Related Symbol…', 'Ctrl+Alt+B'), row('Jump to Query Console…', 'Ctrl+Shift+F10', 'rocketbrain.connections.selectSourceConsole')]), row('Find Usages', 'Alt+F7')];
	return [create, folder ? { t: `Modify ${name}…`, k: 'Ctrl+F6', c: own('modify'), w: ofOne } : row(`Modify ${name}…`, 'Ctrl+F6', own('modify')),
		...folder ? [{ t: 'Copy/Paste', s: [], u: 1 } as MainMenuSpecRow] : [sub('Copy/Paste', [row('Copy Reference', 'Ctrl+Alt+Shift+C', own('copyReference'))]), row('Edit Data', 'F4', own('editData'))],
		row('Refresh', 'Ctrl+F5', own('refresh')), '-', row('Rename…', 'Shift+F6'), ...folder ? [] : [sub('Set Color', [{ t: 'Auto (Current)', c: 'rocketbrain.connections.setColor', a: 'auto' }, '-', ...rowColors])], '-', ...about, '-',
		sub('SQL Scripts', [row('SQL Generator…', 'Ctrl+Alt+G'), '-', row('Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G'), row('Generate DDL to Query Console', 'Ctrl+Alt+Shift+B')]),
		...folder || view ? [] : [sub('Object Actions', off('Drop Primary Key'))], sub('Tools', externalRow), sub('Import/Export', off('Import Data from File(s)…')), sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U'), row('Show Diagram Popup…', 'Ctrl+Alt+U')]), '-',
		sub('Diagnostics', [row('Dump Metadata Model'), row('Generate Introspector Diagnostic Files'), '-', row('Clear Stored Sources')]), '-', row('Drop…', 'Delete', own('drop'))];
}

// The rows of Server Objects of a MySQL or MariaDB source (DataGrip 2026.3, 2026-12-30; docs/desktop-05490-server-objects.md). They stand in no schema, so their commands are
// those of src/db/server-objects-vscode.js. What New, Object Actions and Import/Export hold there was not seen: New has the rows of a schema, and the others only what is known.
export const serverPlaces = ['objects', 'collations', 'collation', 'users', 'user'] as const;
function serverRowsOf(place: typeof serverPlaces[number], sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] {
	const user = place === 'user', users = user || place === 'users', item = user || place === 'collation', own = (command: string) => `rocketbrain.db.server.${command}`, off = (...titles: string[]) => titles.map(title => row(title));
	const create = sub('New', [row('Query Console', 'Ctrl+Shift+Q', own('newConsole')), row('Query File…', 'Ctrl+Alt+Shift+Q', 'rocketbrain.desktop.newQueryFile'), '-',
		...off('Table', 'View', 'Sequence'), row('Schema', undefined, own('newSchema'), free), ...off('User', 'Role'), '-', row('Virtual View'), '-', ...sources, '-', row('Driver', undefined, 'rocketbrain.desktop.newDriver')]);
	const about: MainMenuSpecRow[] = item
		? [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation'), row('Compare Schema Structure With…', 'Ctrl+D'),
			sub('Navigation', [row('Go to DDL', 'Ctrl+B', user ? own('goToDdl') : undefined), row('Related Symbol…', 'Ctrl+Alt+B'), row('Jump to Query Console…', 'Ctrl+Shift+F10', 'rocketbrain.connections.selectSourceConsole')]), row('Find Usages', 'Alt+F7')]
		: [row('Open the List', 'F4'), row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure', 'Ctrl+D')];
	const scripts = sub('SQL Scripts', [row('SQL Generator…', 'Ctrl+Alt+G'), '-', row('Request and Copy Original DDL'), row('Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', user ? own('copyDdl') : undefined),
		row('Generate DDL to Query Console', 'Ctrl+Alt+Shift+B', user ? own('ddlToConsole') : undefined), ...item ? [] : ['-' as const, row('Run SQL Script…', undefined, own('runScript'))]]);
	return [create, ...users ? [row('Modify User…', 'Ctrl+F6')] : [], ...item ? [sub('Copy/Paste', [row('Copy Reference', 'Ctrl+Alt+Shift+C', own('copyReference'))])] : [{ t: 'Copy/Paste', s: [], u: 1 } as MainMenuSpecRow],
		row('Refresh', 'Ctrl+F5', 'rocketbrain.db.explorer.refresh'), '-', row('Rename…', 'Shift+F6'), ...item ? [sub('Set Color', [{ t: 'Auto (Current)', c: 'rocketbrain.connections.setColor', a: 'auto' }, '-', ...rowColors])] : [], '-',
		...about, '-', sub('Introspection Level', levelRows(false)), '-', scripts, ...users ? [sub('Object Actions', off('Modify Grants…'))] : [],
		sub('Tools', [row('Manage Shown Schemas…', undefined, own('selectSchema')), ...item ? [row('Add Bookmark', 'F11')] : [], '-', sub('Scripted Extensions', off('Go To Scripts Directory'))]),
		sub('Import/Export', off('Dump to DDL Data Source')), sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U'), row('Show Diagram Popup…', 'Ctrl+Alt+U')]), '-',
		sub('Diagnostics', [row('Dump Metadata Model'), row('Generate Introspector Diagnostic Files'), '-', row('Clear Stored Sources')]), '-', row('Drop…', 'Delete')];
}

/** The recorded menus of both families. `sources` are the rows of New about data sources, which the menu of a data source has too. */
// The row of a folder of data sources (DataGrip 2026.3, _local/qa-0351/observed.md, "Folder row rbq"). New holds the data source rows of
// a data source row, Folder and Driver; Set Color has the rows of a data source, with Apply to Children on in the original (off here).
const folderColorRows: MainMenuSpecRow[] = [...colorRows, '-', { t: 'Share through VCS' }, { t: 'Apply to Children' }, '-', settingsRow];
const folderRows = (sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => [
	sub('New', [...sources, '-', { t: 'Folder', c: 'rocketbrain.connections.newFolder' }, { t: 'Driver', c: 'rocketbrain.desktop.newDriver' }]), { t: 'Copy/Paste' }, '-',
	{ t: 'Rename…', k: 'Shift+F6', c: 'rocketbrain.connections.renameFolder' }, sub('Set Color', folderColorRows), '-',
	{ t: 'Quick Documentation', k: 'Ctrl+Q' }, { t: 'Compare Schema Structure', k: 'Ctrl+D' }, '-', { t: 'Drop…', k: 'Delete' }];
// The rows of a DDL data source and of what its files make (docs/desktop-04830-ddl-names-in-editor.md), in the order DataGrip 2026.3 had them.
// What would write into the files of the source is off, and a list without a row that does something is one row that is off.
const ddlSourceRows = (sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => [
	{ t: 'Properties', k: 'Ctrl+Alt+Shift+S', c: 'rocketbrain.db.ddl.properties' }, '-',
	sub('New', [...sources, '-', { t: 'Folder', c: 'rocketbrain.connections.newFolder' }, { t: 'Driver', c: 'rocketbrain.desktop.newDriver' }]),
	sub('Copy/Paste', [row('Copy Reference', 'Ctrl+Alt+Shift+C'), { t: 'Duplicate', k: 'Ctrl+D', c: 'rocketbrain.db.ddl.duplicate' }]), { t: 'Refresh', k: 'Ctrl+F5', c: 'rocketbrain.db.explorer.refresh' }, row('Deactivate', 'Ctrl+F2'), '-',
	row('Rename…', 'Shift+F6'), row('Move'), row('Set Color'), '-', row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure', 'Ctrl+D'), row('Navigation'), '-',
	row('SQL Scripts'), row('Tools'), row('Diagrams'), row('DDL Mapping'), '-', row('Diagnostics'), '-', { t: 'Remove Data Source…', k: 'Delete', c: 'rocketbrain.db.ddl.remove' }];
const ddlPlaces = ['table', 'view', 'routine', 'name', 'column'] as const;
const ddlObjectRows = (place: typeof ddlPlaces[number], sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => {
	const inTable = place === 'table' || place === 'column', part = place === 'column', name = ({ table: 'Table', view: 'View', column: 'Column' } as Record<string, string | undefined>)[place];
	return [sub('New', [...[...inTable ? ['Column', 'Unique Key', 'Foreign Key', 'Index', 'Check'] : [], ...place === 'view' ? ['View', 'Table'] : ['Table', 'View'], 'Sequence', 'Schema', 'Database'].map(title => row(title)), '-',
		...name ? [row('Virtual Foreign Key'), '-' as const] : [], ...sources, '-', { t: 'Driver', c: 'rocketbrain.desktop.newDriver' }]), ...name ? [row(`Modify ${name}…`, 'Ctrl+F6')] : [], row('Copy/Paste'),
		{ t: 'Refresh', k: 'Ctrl+F5', c: 'rocketbrain.db.explorer.refresh' }, '-', row('Rename…', 'Shift+F6'), row('Set Color'), '-', row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure With…', 'Ctrl+D'),
		sub('Navigation', [{ t: 'Go to DDL', k: 'Ctrl+B', c: 'rocketbrain.db.ddl.open' }, row('Related Symbol…', 'Ctrl+Alt+B')]), row('Find Usages', 'Alt+F7'), '-',
		sub('SQL Scripts', [row('SQL Generator…', 'Ctrl+Alt+G'), '-', row('Request and Copy Original DDL'), { t: 'Generate DDL to Clipboard', k: 'Ctrl+Alt+Shift+G', ...part ? {} : { c: 'rocketbrain.db.ddl.copyDdl' } }, ...part ? [] : [row('Generate DDL to Query Console', 'Ctrl+Alt+Shift+B')]]),
		row('Tools'), row('Diagrams'), '-', row('Diagnostics'), '-', row('Drop…', 'Delete')];
};
// One condition for all rows below a data source: with each further one the list of alternatives that Code OSS writes out is twice as long.
const belowSource = 'view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.(?:tree|server|names|virtual)\\./';
export function databaseTreeMenus(sources: readonly MainMenuSpecRow[]): ContextMenuSpec[] {
	const engines = treeEngines.join('|');
	return [...(['mysql', 'sqlite'] as const).flatMap(family => treePlaces.filter(place => family === 'mysql' || !/^routine/u.test(place)).map((place): ContextMenuSpec => ({
		place: `database-${family}-${place}`, menu: 'tree', samples: [], whole: belowSource,
		scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.tree\\.${family === 'mysql' ? `mysql\\.${place}\\b` : `(?:sqlite|jdbc)\\.${place}\\b(?!\\.(?:${engines})\\b)`}/`,
		items: rowsOf(family, place, sources)
	}))), ...treeEngines.flatMap(engine => [
		...treePlaces.filter(place => !/^routine/u.test(place)).flatMap((place): ContextMenuSpec[] => (/^view/u.test(place) && engineRows[engine].materialized ? [false, true] : [false]).map((materialized): ContextMenuSpec => ({
			place: `database-${engine}-${materialized ? place.replace('view', 'materializedView') : place}`, menu: 'tree', samples: [], whole: belowSource,
			scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.tree\\.jdbc\\.${place}\\.${engine}\\b${materialized ? '\\.materialized' : engineRows[engine].materialized && /^view/u.test(place) ? '(?!\\.materialized)' : ''}/`,
			items: rowsOf('sqlite', place, sources, engine, materialized)
		}))),
		...namePlaces.map((place): ContextMenuSpec => ({ place: `database-${engine}-${place}`, menu: 'tree', samples: [], whole: belowSource,
			scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.names\\.${place}\\.${engine}\\b/`, items: nameRowsOf(engine, place, sources) }))]), ...namePlaces.map((place): ContextMenuSpec => ({ place: `database-sqlite-name-${place}`, menu: 'tree', samples: [], whole: belowSource,
			scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.names\\.${place}\\.(?!(?:${engines})\\b)/`, items: nameRowsOf(undefined, place, sources) })), ...serverPlaces.map((place): ContextMenuSpec => ({ place: `database-server-${place}`, menu: 'tree', samples: [], whole: belowSource, scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.server\\.${place}\\b/`, items: serverRowsOf(place, sources) })),
		...virtualPlaces.map((place): ContextMenuSpec => ({ place: `database-virtual-${place}`, menu: 'tree', samples: [], whole: belowSource, scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.virtual\\.${place}\\b/`, items: virtualRowsOf(place, sources) })),
		{ place: 'database-folder', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.dataSourceFolder$/', items: folderRows(sources) },
		{ place: 'database-ddl-source', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.ddlSource', items: ddlSourceRows(sources) },
		{ place: 'database-jdbcDocumentation', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.jdbcDocumentation',
			items: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation')] },
		{ place: 'database-jdbcOutline', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.jdbcOutline',
			items: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation'),
				sub('Tools', [row('Full-Text Search…', 'Ctrl+Alt+Shift+F', 'rocketbrain.db.searchRows')]),
				sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U', 'rocketbrain.db.explorer.diagram'), row('Show Diagram Popup…', 'Ctrl+Alt+U', 'rocketbrain.db.explorer.diagramPopup')])] },
		...ddlPlaces.map((place): ContextMenuSpec => ({ place: `database-ddl-${place}`, menu: 'tree', samples: [], scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.ddl${place === 'column' ? 'Column' : `Object\\.${place}`}$/`, items: ddlObjectRows(place, sources) }))];
}

// The New popups of Database Explorer (DataGrip 2026.3, docs/desktop-04730-explorer-new-popup.md). Alt+Insert lists what File > New
// shows after the tree, with Folder called Create a New Folder; the toolbar's New lists Query Console and Query File… of the chosen
// row, the data source rows, Folder and Driver. DataGrip leaves out of both what cannot be used. What Rocketbrain cannot do stays in the
// toolbar's list, off.
export interface DatabaseNewRow { id: string; label: string; icon?: string; shortcut?: string; disabled?: boolean; separator?: boolean; rows?: DatabaseNewRow[] }
const newIcons: Record<string, string> = {
	'Project…': 'project', 'SQL File': 'database/blue', 'New Scratch File': 'note', 'Query Console': 'terminal', 'Query File…': 'file-code',
	Column: 'symbol-field', 'Unique Key': 'key', 'Foreign Key': 'references', Index: 'list-ordered', Check: 'check', Trigger: 'zap', Table: 'table', View: 'eye',
	Sequence: 'symbol-number', Schema: 'symbol-namespace', User: 'person', Role: 'organization', 'Virtual Column': 'symbol-field', 'Virtual Foreign Key': 'references',
	'Materialized View': 'eye', Operator: 'symbol-operator', Collation: 'case-sensitive', Language: 'code', Database: 'database', 'Database Principal': 'person', 'Server Principal': 'person', Constant: 'symbol-constant',
	'Virtual View': 'eye', 'Data Source from Cloud Provider': 'cloud', 'Data Source Templates': 'library', 'Data Source from File/Folder': 'folder',
	'Data Source from URL': 'link', 'DDL Data Source': 'file-code', Folder: 'folder', Driver: 'plug'
};
const toolbarNewRows = new Set(['Query Console', 'Query File…', 'Data Source', 'Data Source from Cloud Provider', 'Data Source Templates', 'Workspace Data Source',
	'Data Source from File/Folder', 'Data Source from URL', 'DDL Data Source', 'Folder', 'Driver']);
/** The rows of a New popup from the rows of File > New; `holds` tells whether a condition of the menu holds now. */
export function databaseNewList(rows: readonly MainMenuSpecRow[], holds: (condition: string) => boolean, toolbar = false): { rows: DatabaseNewRow[]; commands: Map<string, { c: string; a?: unknown }> } {
	const commands = new Map<string, { c: string; a?: unknown }>();
	let folder = false;
	const list = (from: readonly MainMenuSpecRow[], path: string, top: boolean): DatabaseNewRow[] => {
		const made: DatabaseNewRow[] = [];
		let gap = false;
		from.forEach((row, index) => {
			if (row === '-') { gap = made.length > 0; return; }
			if (top && toolbar && !toolbarNewRows.has(row.t)) return;
			// One Folder: in the list of the toolbar for every row, and with Alt+Insert where a folder can stand, beside a data source or in a folder.
			const shown = !row.w || /^rocketbrain\./u.test(row.w) && holds(row.w);
			const isFolder = top && row.t === 'Folder';
			if (isFolder) { if (folder || !shown && !toolbar && !holds('rocketbrain.lastPlace == databases && rocketbrain.databaseTreeRow == ddl')) return; folder = true; } else if (!shown) return;
			const id = `${path}${index}`, inner = top && row.s?.length ? list(row.s, `${id}.`, false) : undefined;
			const on = isFolder || shown && Boolean(row.c) && (!row.e || holds(row.e));
			if (!on && top && !row.s?.length && !toolbar) return;
			if (on) commands.set(id, { c: isFolder ? 'rocketbrain.connections.newFolder' : row.c!, ...row.a === undefined ? {} : { a: row.a } });
			made.push({ id, label: !toolbar && row.t === 'Folder' ? 'Create a New Folder' : row.t, icon: newIcons[row.t] ?? 'database', ...row.k ? { shortcut: row.k } : {},
				...inner?.length ? { rows: inner } : on ? {} : { disabled: true }, ...gap ? { separator: true } : {} });
			gap = false;
		});
		return made;
	};
	return { rows: list(rows, '', true), commands };
}
// END ROCKETBRAIN DATABASE TREE MENU
