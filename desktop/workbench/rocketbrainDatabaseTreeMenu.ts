import type { ContextMenuSpec, MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';

// BEGIN ROCKETBRAIN DATABASE TREE MENU
// The context menus of the rows below a data source in Database Explorer: schemas, the folders of their objects, tables, views and
// routines, and the columns, keys, foreign keys, indexes and triggers inside a table. DataGrip 2026.3 builds them from the same
// parts, so this does too; the parts were recorded from a SQLite file and from MariaDB on 2026-12-16. SQLite's menus also serve
// the other engines, whose own rows were not recorded. A row without a command is off.
//
// The extension names the place of a row in its viewItem: rocketbrain.tree.<family>.<place>, then .other for an object outside the
// schema Rocketbrain works in and .fixed for one that cannot be changed (src/db/tree-place.js).

export type TreeFamily = 'mysql' | 'sqlite';
export const treePlaces = ['schema', 'tables', 'table', 'views', 'view', 'routines', 'routine', 'columns', 'column', 'keys', 'key', 'foreignKeys', 'foreignKey', 'indexes', 'index', 'checks', 'check', 'triggers', 'trigger'] as const;
export type TreePlace = typeof treePlaces[number];

const folders = new Set<TreePlace>(['tables', 'views', 'routines', 'columns', 'keys', 'foreignKeys', 'indexes', 'checks', 'triggers']);
const parts = new Set<TreePlace>(['column', 'key', 'foreignKey', 'index', 'check', 'trigger']), partFolders = new Set<TreePlace>(['columns', 'keys', 'foreignKeys', 'indexes', 'checks', 'triggers']);
const row = (t: string, k?: string, c?: string, e?: string): MainMenuSpecRow => ({ t, ...(k ? { k } : {}), ...(c ? { c: c.includes('.') ? c : `rocketbrain.db.tree.${c}` } : {}), ...(e ? { e } : {}) });
const sub = (t: string, s: MainMenuSpecRow[]): MainMenuSpecRow => ({ t, s });
// A row that is called otherwise while several rows are chosen.
const counted = (one: string, several: string, k: string | undefined, c: string): MainMenuSpecRow[] => [[one, ' == false'], [several, '']].map(([t, e]) => ({ t, ...(k ? { k } : {}), c: `rocketbrain.db.tree.${c}`, w: `rocketbrain.databaseTreeSeveral${e}` as const }));
const free = '!(viewItem =~ /\\.fixed/)', own = '!(viewItem =~ /\\.other/)', told = '!(viewItem =~ /\\.tree\\.jdbc/)';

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

function rowsOf(family: TreeFamily, place: TreePlace, sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] {
	const mysql = family === 'mysql', folder = folders.has(place), part = parts.has(place), inTable = part || partFolders.has(place) || place === 'table';
	const data = place === 'table' || place === 'view', object = data || place === 'routine', only = (command: string) => mysql ? command : undefined;

	// New begins with what the row itself holds.
	const made: Record<string, string | undefined> = { Column: 'newColumn', 'Unique Key': 'newKey', 'Foreign Key': 'newForeignKey', Index: 'newIndex', Check: 'newCheck', Trigger: 'newTrigger', Table: 'newTable', View: 'newView', Schema: only('newSchema') };
	const inside = mysql ? ['Column', 'Unique Key', 'Foreign Key', 'Index', 'Check', 'Trigger'] : ['Column', 'Index'], around = ['Table', 'View', ...mysql ? ['Sequence', 'Schema', 'User', 'Role'] : []];
	const first = mysql && /^key/u.test(place) ? 'Unique Key' : mysql && /^foreign/u.test(place) ? 'Foreign Key' : /^index/u.test(place) ? 'Index' : mysql && /^check/u.test(place) ? 'Check' : mysql && /^trigger/u.test(place) ? 'Trigger' : /^view/u.test(place) ? 'View' : undefined;
	const kinds = [...inTable ? inside : [], ...around], ordered = first ? [first, ...kinds.filter(kind => kind !== first)] : kinds;
	const create = sub('New', [row('Query Console', 'Ctrl+Shift+Q', 'newConsole'), row('Query File…', 'Ctrl+Alt+Shift+Q', 'rocketbrain.desktop.newQueryFile'), '-',
		...ordered.map(kind => row(kind, undefined, made[kind], made[kind] && `${free} && ${told}`)), '-',
		...inTable || place === 'view' ? [row('Virtual Column'), row('Virtual Foreign Key')] : [], row('Virtual View'), '-', ...sources, '-', row('Driver', undefined, 'rocketbrain.desktop.newDriver')]);

	const name = { schema: 'Schema', table: 'Table', view: 'View', views: 'View', column: 'Column', key: 'Key', keys: 'Key', foreignKey: 'Foreign Key', index: 'Index', check: 'Check', checks: 'Check', trigger: 'Trigger', triggers: 'Trigger' }[place as string];
	const modifies = mysql ? name : data || place === 'column' || place === 'index' ? name : undefined;
	// Set Color of a row colors it and the rows below it; Auto gives it the color of the row above it again (docs/desktop-04230-row-colors.md).
	const colors = sub('Set Color', [{ t: 'Auto (Current)', c: 'rocketbrain.connections.setColor', a: 'auto' }, '-', ...rowColors]);

	// What a driver of another engine cannot tell or do stays off there.
	const renamed = object || place === 'column' || (mysql ? part : place === 'index' || place === 'trigger') ? 'rename' : undefined;
	const renames = data && place !== 'view' || place === 'column' || mysql ? free : `${free} && ${told}`;
	const definition = /^views?$/u.test(place) ? '!(viewItem =~ /\\.noViewDdl/)' : /^triggers?$/u.test(place) ? told : undefined;
	const about: MainMenuSpecRow[] = folder
		? [row('Open the List', 'F4'), row('Quick Documentation', 'Ctrl+Q'), row('Compare Schema Structure', 'Ctrl+D')]
		: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation', mysql ? undefined : '!(viewItem =~ /\\.noDocumentation/)'),
			row('Compare Schema Structure With…', 'Ctrl+D', place === 'schema' ? only('rocketbrain.schema.compareOriginProfile') : undefined, own),
			sub('Navigation', [row('Go to DDL', 'Ctrl+B', place === 'schema' ? undefined : 'goToDdl', definition), row('Related Symbol…', 'Ctrl+Alt+B'), row('Jump to Query Console…', 'Ctrl+Shift+F10', 'rocketbrain.connections.selectSourceConsole')]),
			row('Find Usages', 'Alt+F7', object || ['schema', 'column', 'foreignKey', 'index', 'trigger'].includes(place) ? 'findUsages' : undefined)];
	const levels: MainMenuSpecRow[] = mysql ? [sub('Introspection Level', levelRows(place === 'schema')), '-'] : [];

	const templates = [row('Select all rows from a table', undefined, 'selectAll'), row('Select first N rows from a table', undefined, 'selectFirst'), row('Insert rows into a table', undefined, 'insertRows'),
		row('Update values in a table', undefined, 'updateRows'), row('Delete rows from a table', undefined, 'deleteRows'), row('New view definition', undefined, 'viewDefinition')];
	const original = object || ['tables', 'views', 'routines'].includes(place) || /^trigger/u.test(place) || (mysql ? place === 'schema' : /^index/u.test(place));
	// DataGrip 2026.3 had SQL Generator on for a SQLite schema, its folders of tables, views and virtual tables, a table and a view (2026-12-22).
	// SQL Generator works on a schema, a folder of tables or views, a table or a view of every engine (docs/desktop-04650-sql-generator-engines.md).
	const generates = data || ['schema', 'tables', 'views'].includes(place);
	const scripts = sub('SQL Scripts', [row('SQL Generator…', 'Ctrl+Alt+G', generates ? 'sqlGenerator' : undefined), '-', row('Request and Copy Original DDL', undefined, original ? 'copyOriginalDdl' : undefined, mysql ? undefined : told), row('Generate DDL to Clipboard', 'Ctrl+Alt+Shift+G', /^column/u.test(place) ? undefined : 'copyDdl', definition),
		.../^column/u.test(place) || !mysql && /^trigger/u.test(place) ? [] : [row('Generate DDL to Query Console', 'Ctrl+Alt+Shift+B', 'ddlToConsole', definition)],
		...partFolders.has(place) ? [] : ['-' as const, ...place === 'schema' || folder ? [row('Run SQL Script…', undefined, 'runScript')] : place === 'routine' ? templates.map(item => row((item as { t: string }).t)) : templates]]);

	const truncate = row('Truncate…', undefined, 'truncate', free), grants = row('Modify Grants…'), comment = row('Modify Comment…'), key = row('Drop Primary Key', undefined, 'dropPrimaryKey', free);
	const done: MainMenuSpecRow[] = mysql ? { schema: [grants, '-', truncate], tables: [truncate], table: [comment, grants, '-', truncate, key], views: [grants], view: [grants], routines: [grants], routine: [comment, grants],
		column: [comment, grants, '-', key], key: [key], foreignKey: [key], index: [comment, '-', key], check: [key], trigger: [key] }[place as string] as MainMenuSpecRow[] ?? [] : ['schema', 'tables', 'table'].includes(place) ? [truncate] : [];
	const tools = sub('Tools', [row('Manage Shown Schemas…', undefined, only('selectSchema')), ...['schema', 'tables', 'views', 'table', 'view'].includes(place) ? [row('Full-Text Search…', 'Ctrl+Alt+Shift+F', 'rocketbrain.db.searchRows')] : [],
		...folder ? [] : [row('Add Bookmark', 'F11', 'rocketbrain.db.tree.key.bookmark')], '-', ...place === 'schema' ? [row('Hide Schemas'), '-' as const] : [],
		sub('Scripted Extensions', [row('Generate POJOs.groovy', undefined, data ? only('generatePojos') : undefined, own), '-', row('Go To Scripts Directory')])]);

	const load = row('Import Data from File(s)…', undefined, 'importFiles', `${free} && (${told} || viewItem =~ /\\.importData/)`), copy = data ? counted('Copy Table to…', 'Copy Tables to…', 'F5', 'copyTable') : [row('Copy Table to…', 'F5', 'copyTable')], dump = row('Dump to DDL Data Source', undefined, 'dumpDdl');
	const save = row("Export with 'mariadb-dump'…"), one = counted('Export Data to File', 'Export Data to Files', undefined, 'exportData'), many = row('Export Data to Files', undefined, 'exportData');
	const moved: MainMenuSpecRow[] = place === 'schema' ? [load, dump, ...mysql ? ['-' as const, save, row("Restore with 'mysql'…")] : []] : place === 'tables' || place === 'views' && !mysql ? [many, load] : place === 'views' ? [row('Export Data to File', undefined, 'exportData'), load] : place === 'routines' ? [load]
		: data ? [...one, ...place === 'table' ? [load] : [], ...copy, dump, ...mysql ? ['-' as const, save] : []] : partFolders.has(place) ? [load, ...copy] : [dump];
	// A diagram is drawn for the data sources of every engine (docs/desktop-03450-show-diagram-every-source.md).
	const diagram = place === 'schema' || inTable && !part && !folder || place === 'view' ? (id: string) => id : () => undefined;
	const drops = mysql || /^(?:table|view|trigger)s?$|^index/u.test(place);

	return [create, ...modifies ? [row(`Modify ${modifies}…`, 'Ctrl+F6', data || part ? 'modify' : undefined, `${free} && ${told}`)] : [],
		...folder ? [{ t: 'Copy/Paste', s: [], u: 1 } as MainMenuSpecRow] : [sub('Copy/Paste', [row('Copy Reference', 'Ctrl+Alt+Shift+C', 'copyReference')])],
		...data || part && place !== 'trigger' ? [row('Edit Data', 'F4', 'editData')] : [], row('Refresh', 'Ctrl+F5', 'refresh'), ...data ? [row('Join Across Data Sources…')] : [], '-',
		row('Rename…', 'Shift+F6', renamed, renames), ...folder ? [] : [colors], '-', ...about, '-', ...levels, ...place === 'routine' ? [row('Run Procedure…', undefined, 'runRoutine', own), '-' as const] : [],
		scripts, ...done.length ? [sub('Object Actions', done)] : [], tools, sub('Import/Export', moved), sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U', diagram('diagram')), row('Show Diagram Popup…', 'Ctrl+Alt+U', diagram('diagramPopup'))]), '-',
		sub('Diagnostics', [row('Dump Metadata Model'), row('Generate Introspector Diagnostic Files', undefined, only('diagnosticFiles'), own), '-', row('Clear Stored Sources')]), '-', row('Drop…', 'Delete', drops ? 'drop' : undefined, free)];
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
// The rows of a DDL data source and of what its files make (docs/desktop-04830-ddl-names-in-editor.md). DataGrip's menus there were not seen:
// these are the rows of a data source and of a table that have something to do here, under the names and keys they have there.
const ddlSourceRows = (sources: readonly MainMenuSpecRow[]): MainMenuSpecRow[] => [
	{ t: 'Properties', k: 'Ctrl+Alt+Shift+S', c: 'rocketbrain.db.ddl.properties' }, '-',
	sub('New', [...sources, '-', { t: 'Folder', c: 'rocketbrain.connections.newFolder' }, { t: 'Driver', c: 'rocketbrain.desktop.newDriver' }]),
	sub('Copy/Paste', [{ t: 'Duplicate', k: 'Ctrl+D', c: 'rocketbrain.db.ddl.duplicate' }]), { t: 'Refresh', k: 'Ctrl+F5', c: 'rocketbrain.db.explorer.refresh' }, '-',
	{ t: 'Remove Data Source…', k: 'Delete', c: 'rocketbrain.db.ddl.remove' }];
const ddlObjectRows: MainMenuSpecRow[] = [{ t: 'Refresh', k: 'Ctrl+F5', c: 'rocketbrain.db.explorer.refresh' }, '-', sub('Navigation', [{ t: 'Go to DDL', k: 'Ctrl+B', c: 'rocketbrain.db.ddl.open' }])];
// One condition for all rows below a data source: with each further one the list of alternatives that Code OSS writes out is twice as long.
const belowSource = 'view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.(?:tree|server)\\./';
export function databaseTreeMenus(sources: readonly MainMenuSpecRow[]): ContextMenuSpec[] {
	return [...(['mysql', 'sqlite'] as const).flatMap(family => treePlaces.filter(place => family === 'mysql' || !/^routine/u.test(place)).map((place): ContextMenuSpec => ({
		place: `database-${family}-${place}`, menu: 'tree', samples: [], whole: belowSource,
		scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.tree\\.${family === 'mysql' ? 'mysql' : '(?:sqlite|jdbc)'}\\.${place}\\b/`,
		items: rowsOf(family, place, sources)
	}))), ...serverPlaces.map((place): ContextMenuSpec => ({ place: `database-server-${place}`, menu: 'tree', samples: [], whole: belowSource, scope: `view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.server\\.${place}\\b/`, items: serverRowsOf(place, sources) })),
		{ place: 'database-folder', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.dataSourceFolder$/', items: folderRows(sources) },
		{ place: 'database-ddl-source', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.ddlSource', items: ddlSourceRows(sources) },
		{ place: 'database-jdbcDocumentation', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.jdbcDocumentation',
			items: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation')] },
		{ place: 'database-jdbcOutline', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem == rocketbrain.jdbcOutline',
			items: [row('Quick Documentation', 'Ctrl+Q', 'rocketbrain.desktop.sourceDocumentation'),
				sub('Tools', [row('Full-Text Search…', 'Ctrl+Alt+Shift+F', 'rocketbrain.db.searchRows')]),
				sub('Diagrams', [row('Show Diagram…', 'Ctrl+Alt+Shift+U', 'rocketbrain.db.explorer.diagram'), row('Show Diagram Popup…', 'Ctrl+Alt+U', 'rocketbrain.db.explorer.diagramPopup')])] },
		{ place: 'database-ddl-object', menu: 'tree', samples: [], scope: 'view == rocketbrain.databases && viewItem =~ /^rocketbrain\\.ddl(?:Object|Column)$/', items: ddlObjectRows }];
}

// The New popups of Database Explorer (DataGrip 2026.3, docs/desktop-04730-explorer-new-popup.md). Alt+Insert lists what File > New
// shows after the tree, with Folder called Create a New Folder; the toolbar's New lists Query Console and Query File… of the chosen
// row, the data source rows, Folder and Driver. A row without a command stays in the list, off.
export interface DatabaseNewRow { id: string; label: string; icon?: string; shortcut?: string; disabled?: boolean; separator?: boolean; rows?: DatabaseNewRow[] }
const newIcons: Record<string, string> = {
	'Project…': 'project', 'SQL File': 'database/blue', 'New Scratch File': 'note', 'Query Console': 'terminal', 'Query File…': 'file-code',
	Column: 'symbol-field', 'Unique Key': 'key', 'Foreign Key': 'references', Index: 'list-ordered', Check: 'check', Trigger: 'zap', Table: 'table', View: 'eye',
	Sequence: 'symbol-number', Schema: 'symbol-namespace', User: 'person', Role: 'organization', 'Virtual Column': 'symbol-field', 'Virtual Foreign Key': 'references',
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
			// The toolbar has one Folder, on at a folder of data sources.
			const shown = !row.w || /^rocketbrain\./u.test(row.w) && holds(row.w);
			if (top && toolbar && row.t === 'Folder') { if (folder) return; folder = true; } else if (!shown) return;
			const id = `${path}${index}`, inner = top && row.s?.length ? list(row.s, `${id}.`, false) : undefined;
			const on = shown && Boolean(row.c) && (!row.e || holds(row.e));
			if (on) commands.set(id, { c: row.c!, ...row.a === undefined ? {} : { a: row.a } });
			made.push({ id, label: !toolbar && row.t === 'Folder' ? 'Create a New Folder' : row.t, icon: newIcons[row.t] ?? 'database', ...row.k ? { shortcut: row.k } : {},
				...inner?.length ? { rows: inner } : on ? {} : { disabled: true }, ...gap ? { separator: true } : {} });
			gap = false;
		});
		return made;
	};
	return { rows: list(rows, '', true), commands };
}
// END ROCKETBRAIN DATABASE TREE MENU
