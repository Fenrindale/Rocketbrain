'use strict';

// Full-text Search of DataGrip (Ctrl+Alt+Shift+F): the window asks what to look for in which tables, the statements of
// full-text-search.js run with a connection of the source's own, and the tables with matches go to the Find tool window.
// Observed in DataGrip 2026.3 with SQLite and MariaDB (_local/qa-0338/observed.md).

const { fullTextStatements, fullTextProblem, MODES, COLUMNS } = require('./full-text-search');
const { keptTableDdl } = require('./kept-table-ddl');
const { sourceIdOfRow } = require('./row-action');
const { treePlace, upwards } = require('./tree-place');
const { notConnected, rowSource } = require('./row-source');
const { endedByUser } = require('./source-failure');
const { HEADER, createTable } = require('./table-ddl');

const SCHEME = 'rocketbrain-fulltext';
const LAST = 'rocketbrain.db.fullText.last';
const SCHEMA_KINDS = new Set(['schema', 'catalogSchema', 'source-schema']);
const labelOf = row => typeof row?.label === 'string' ? row.label : row?.label?.label;
const SQLITE_MASTER = [['type', 'text'], ['name', 'text'], ['tbl_name', 'text'], ['rootpage', 'int'], ['sql', 'text']].map(([name, type]) => ({ name, type }));

/** A definition from the columns alone, for engines whose own definition is not read here. */
function plainDefinition(table) {
	const keys = table.columns.filter(column => column.primaryKey);
	const rows = table.columns.map(column => ({ label: column.name, type: column.type || '', more: column.nullable === false && !(keys.length === 1 && column.primaryKey) ? 'not null' : '',
		below: keys.length === 1 && column.primaryKey ? ['        primary key'] : [] }));
	const list = keys.length > 1 ? [[`    primary key (${keys.map(column => column.name).join(', ')})`]] : [];
	return HEADER + createTable(table.name, { rows, list, what: table.kind === 'view' ? 'view' : 'table' }).trimEnd() + '\n';
}

/**
 * `database`: the API of database-workbench.js. `live()`: the live data sources. `definition({ family, id, item, schema, name, kind })`: the
 * definition text of a table where one can be read, else undefined. `nameOf(id)`: the name of a saved data source.
 */
function registerFullTextSearch(vscode, { context, database, live, definition, nameOf = () => undefined }) {
	const starts = new Map(), searches = new Map(), texts = new Map();
	let next = 0, busy = false, lastPlaces;
	const disposables = [];
	const command = (id, run) => disposables.push(vscode.commands.registerCommand(id, run));

	// The source, schema and table a row of Database Explorer stands for.
	function placeOfRow(row) {
		const rows = [...upwards(row)], source = rowSource(row);
		if (!source) return undefined;
		const family = source.row?.kind === 'profile' || source.row?.kind === 'database' ? 'mysql' : 'live';
		const schemaRow = rows.find(at => SCHEMA_KINDS.has(at.kind)), found = treePlace(row);
		const object = rows.find(at => at.table || at.objectTarget || at.kind === 'catalogObject'), own = object?.objectTarget?.object ?? object?.object ?? object?.table;
		// The name of a schema row is empty where the engine has no schemas (engine-tree.js). Its label is for the eye only.
		const schema = own?.schema || own?.catalog || (schemaRow?.schemaName ?? labelOf(schemaRow));
		return { family, row: source.row, name: source.name, id: family === 'mysql' ? source.id && sourceIdOfRow(database.sources, row) : live()?.ofNode(row)?.id, schema: found ? schema : undefined, shown: labelOf(schemaRow),
			table: own && ['table', 'view', 'column', 'key', 'foreignKey', 'index', 'check', 'trigger'].includes(found?.place) ? own.name : undefined };
	}
	/**
	 * The places a search is opened for. `target`: the row whose menu was used, or 'editor' for a console or a result grid. These have a source of
	 * their own, so the row that is chosen in Database Explorer meanwhile counts only where that source is not known.
	 */
	function context_(target) {
		const isEditor = target === 'editor', row = isEditor ? undefined : target, chosen = isEditor ? [] : database.selectedDatabaseExplorerItems?.() ?? [];
		const rows = row && !chosen.includes(row) ? [row] : chosen;
		const found = rows.map(placeOfRow).filter(Boolean), places = found.filter(place => place.id);
		if (places.length) return places;
		// Neither the source of a row whose menu was used nor the one of the file in front is exchanged for the connected one.
		const uri = row && found.length ? undefined : vscode.window.activeTextEditor?.document?.uri, file = uri && database.describeEditorFile?.(uri);
		if (file?.profileId) {
			const item = live()?.find(file.profileId);
			if (!item && database.isSavedSource?.(file.profileId) === false) throw Error(`The data source of this ${file.kind === 'console' ? 'console' : 'SQL file'} was removed.`);
			return [item ? { family: 'live', id: item.id } : { family: 'mysql', id: file.profileId, name: nameOf(file.profileId) ?? file.label?.split(' · ')[0] }];
		}
		if (found.length) throw Error(`Full-text Search is not available for ${found[0].name || 'this data source'}.`);
		// From a result grid or another place without a source of its own: the source that is connected, where there is one only.
		const servers = database.sources?.records().filter(({ db, profile }) => db && profile) ?? [];
		const connected = [...servers.map(({ id, profile }) => ({ family: 'mysql', id, name: profile.name })),
			...(live()?.rows() ?? []).filter(item => item.engine !== 'sqlite' && item.active()).map(item => ({ family: 'live', id: item.id }))];
		if (connected.length === 1) return connected;
		return isEditor ? context_() : [];
	}

	/** The schemas of a saved MySQL or MariaDB source as they were read last: [{ name, catalog }], those that Database Explorer shows, or the one that was chosen. The source is connected only where one of them was never read. */
	async function schemasRead(id, schema) {
		const { sources } = database, wanted = () => schema === undefined ? sources.shown(id) : [schema];
		const known = async () => (await Promise.all(wanted().map(async name => ({ name, catalog: await sources.load(id, name) })))).filter(({ catalog }) => catalog);
		const found = await known(); if (found.length && found.length === wanted().length) return found;
		await sources.connect(id, { front: false });
		const missing = wanted().filter(name => !sources.peek(id, name)), { failed } = missing.length ? await sources.refresh(id, { schemas: missing, front: false }) : { failed: [] };
		if (failed.length) throw Error(`${sources.record(id).profile.name}: ${failed[0].text}`);
		return known();
	}
	/** The source of a window or of its results is connected without taking the place of the one in front. Its settings are those the window was opened with. */
	function assertSame(source) {
		const record = database.sources.record(source.id);
		if (record.key !== source.key) throw Error(`The settings of ${source.name} were changed. Open Full-text Search again.`);
		database.sources.assertPlace(source.id);
	}
	const isConnected = id => database.sources.has(id) && Boolean(database.sources.record(id).db);

	// What a source holds: { id, name, dialect, family, schemas: [{ name, shown, tables: [{ name, kind, columns, fullText, fullTextIndexes }] }] }. `shown` is
	// what the windows call a schema whose engine has none. `key` tells which server a saved MySQL or MariaDB source leads to.
	async function readSource(place, wanted) {
		if (place.family === 'mysql') {
			const { profile: { name } = {}, key } = database.sources.record(place.id), found = await schemasRead(place.id, place.schema);
			// The original listed tables only, not views (a SQLite file was tried); views stay out here too.
			const tablesOf = catalog => (catalog.tables ?? []).map(table => ({ name: table.name, kind: 'table',
				columns: (table.columns ?? []).map(({ name: column, type, primaryKey, nullable }) => ({ name: column, type, primaryKey, nullable })),
				fullTextIndexes: (table.indexes ?? []).filter(index => String(index.type).toUpperCase() === 'FULLTEXT').map(index => (index.columns ?? []).map(column => column.name)) }));
			return { id: place.id, family: 'mysql', name, key, dialect: 'mysql', schemas: found.map(({ name: schema, catalog }) => ({ name: schema, tables: tablesOf(catalog) })) };
		}
		const item = live()?.find(place.id);
		if (!item?.active()) throw notConnected(item?.name ?? place.name);
		return live().lend(item, async service => {
			const schemas = [];
			for (const { name, shown } of wanted) {
				const metadata = await service.metadata(item.engine === 'sqlite' ? undefined : name || undefined, { all: true }), own = item.engine === 'sqlite' ? 'main' : name || metadata.database || '';
				let virtual = new Set();
				if (item.engine === 'sqlite') {
					await service.openSession('full-text', { readOnly: true });
					const answer = await service.query("SELECT name FROM sqlite_master WHERE type = 'table' AND lower(sql) LIKE 'create virtual table%using fts%'", { sessionId: 'full-text', maxRows: 1000 });
					virtual = new Set(answer.rows.map(row => row[0]));
				}
				// Database Explorer does not show the tables an engine keeps for itself.
				const tables = metadata.tables.filter(table => !table.system).map(table => ({ name: table.name, kind: 'table',
					columns: table.columns.map(({ name: column, type, primaryKey, nullable }) => ({ name: column, type, primaryKey, nullable })), fullText: virtual.has(table.name) }));
				// The original searched the table SQLite keeps its schema in as well, and showed it first.
				if (item.engine === 'sqlite' && !tables.some(table => /^sqlite_(?:master|schema)$/iu.test(table.name))) tables.unshift({ name: 'sqlite_master', kind: 'table', columns: SQLITE_MASTER });
				schemas.push({ name: own, tables, ...(!own && { shown: shown || 'default' }) });
			}
			return { id: item.id, family: 'live', name: item.name, dialect: item.dialect, engine: item.engine, schemas };
		});
	}
	async function schemasOf(place) {
		if (place.family === 'mysql') return [];
		const item = live()?.find(place.id);
		if (item?.engine === 'sqlite') return [{ name: 'main' }];
		if (place.schema !== undefined) return [{ name: place.schema, shown: place.shown }];
		const rows = place.row ? (await database.databaseExplorerChildren?.(place.row) ?? []).filter(row => row.kind === 'source-schema') : [];
		// Without a row the place its connection works in is searched.
		return rows.length ? rows.map(row => ({ name: row.schemaName ?? labelOf(row), shown: labelOf(row) })) : [{ name: item?.database }];
	}

	// The window: what it shows at the start.
	// again: Find Options… and Settings… open the window for what was searched last.
	async function start(target, again = false) {
		if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before searching data.');
		const places = again && lastPlaces ? lastPlaces : context_(target);
		if (!places.length) throw Error('Select a data source, schema or table in Database Explorer.');
		lastPlaces = places;
		const sources = [], chosen = [];
		for (const place of places) {
			let source = sources.find(item => item.id === place.id);
			if (!source) { source = await readSource(place, await schemasOf(place)); source.only = []; sources.push(source); }
			// A second row of the source may stand in another one of its schemas, or for all of them.
			else if (source.family === 'mysql' && (place.schema === undefined || !source.schemas.some(({ name }) => name === place.schema))) {
				const known = source.schemas.map(({ name }) => name); source.schemas.push(...(await readSource(place)).schemas.filter(({ name }) => !known.includes(name)));
			}
			// A table or schema that was chosen is all the window shows of its source.
			if (place.schema || place.table) source.only.push({ schema: place.schema ?? source.schemas[0]?.name, table: place.table }); else source.whole = true;
			if (!chosen.includes(source.id)) chosen.push(source.id);
		}
		for (const source of sources) {
			if (source.whole || !source.only.length) continue;
			source.schemas = source.schemas.map(schema => {
				const own = source.only.filter(item => item.schema === schema.name);
				if (!own.length) return undefined;
				return own.some(item => !item.table) ? schema : { ...schema, tables: schema.tables.filter(table => own.some(item => item.table === table.name)) };
			}).filter(Boolean);
		}
		const token = String(++next);
		starts.clear(); starts.set(token, sources);
		const last = { text: '', mode: 'contains', columns: 'all', limit: 10, ...context.globalState.get(LAST) };
		return { token, ...last, sources: sources.map(({ id, name, dialect, engine, family, schemas }) => ({ id, name, dialect, engine: engine ?? 'mysql', family,
			// The original's tree leaves out a SQLite full-text table, though a search of its whole source reads it.
			schemas: schemas.map(schema => ({ name: schema.shown ?? schema.name, tables: schema.tables.filter(table => !table.fullText).map(({ name: table, kind }) => ({ name: table, kind })) })) })), chosen: chosen.map(id => ({ source: id })) };
	}

	// The tables of the rows that are chosen in the window: [{ source, schema?, table? }].
	function tablesOf(sources, picked) {
		const out = [];
		for (const source of sources) {
			const mine = picked.filter(item => item.source === source.id);
			for (const schema of source.schemas) for (const table of schema.tables) {
				if (mine.some(item => (!item.schema || item.schema === (schema.shown ?? schema.name)) && (!item.table || item.table === table.name)) && !out.some(at => at.table === table)) out.push({ source, schema: schema.name, shown: schema.shown ?? schema.name, table });
			}
		}
		return out;
	}
	function statementsOf(sources, request) {
		const found = tablesOf(sources, request.picked ?? []), out = [];
		for (const source of sources) {
			const own = found.filter(item => item.source === source);
			const made = fullTextStatements({ dialect: source.dialect, text: request.text, mode: request.mode, columns: request.columns, limit: request.limit,
				tables: own.map(item => ({ ...item.table, schema: item.schema })) });
			for (const statement of made) {
				const { schema, shown, table } = own.find(item => item.table.name === statement.table.name && item.schema === statement.table.schema);
				out.push({ source, schema, shown, table, sql: statement.sql, where: statement.where });
			}
		}
		return out;
	}
	function checked(request) {
		if (!MODES.includes(request?.mode) || !COLUMNS.includes(request?.columns)) throw Error('Choose how to search.');
		const sources = starts.get(String(request.token)) ?? searches.get(request.id)?.sources;
		if (!sources) throw Error('Open Full-text Search again.');
		return sources;
	}

	async function preview(request) {
		const sources = checked(request), statements = statementsOf(sources, request), first = statements[0]?.source ?? sources.find(item => (request.picked ?? []).some(at => at.source === item.id));
		return { title: first ? `Preview (${first.name})` : 'Preview', text: statements.filter(item => item.source === first).map(item => item.sql).join('\n\n') };
	}

	// Runs the statements and shows the tables with matches in the Find tool window.
	async function search(request, id = `full-text:${++next}`) {
		const sources = checked(request), problem = fullTextProblem(request);
		if (problem) throw Error(problem);
		if (busy) throw Error('A full-text search is already running.');
		const statements = statementsOf(sources, request);
		for (const source of sources) if (source.family === 'mysql' && statements.some(item => item.source === source)) assertSame(source);
		await context.globalState.update(LAST, { text: request.text, mode: request.mode, columns: request.columns, limit: request.limit });
		const found = [], notes = [];
		busy = true;
		try {
			await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Searching for '${request.text}'`, cancellable: true }, async (_progress, cancellation) => {
				for (const source of sources) {
					const own = statements.filter(item => item.source === source);
					if (!own.length) continue;
					const counted = (statement, rows, truncated) => { if (rows > 0) found.push({ ...statement, count: rows >= request.limit || truncated ? `${request.limit}+` : String(rows) }); };
					if (source.family === 'mysql') {
						await database.sources.connect(source.id, { front: false });
						await database.lendCatalogService(db => db.searchRows(own.map(item => item.sql.replace(/;\s*$/u, '')), { maxRows: request.limit, cancellation,
							each(index, result, error) {
								if (result) counted(own[index], result.rows.length, result.truncated);
								// A table that was read once may be gone from the server.
								else if (error?.errno === 1146 || error?.code === 'ER_NO_SUCH_TABLE') notes.push(`${source.name}: the table "${own[index].table.name}" in "${own[index].schema}" is not on the server any more. Refresh the data source.`);
							} }), { sourceId: source.id, assertSource: () => assertSame(source) });
						continue;
					}
					const item = live()?.find(source.id);
					if (!item?.active()) throw notConnected(source.name);
					await live().lend(item, async service => {
						await service.openSession('full-text', { readOnly: true });
						for (const statement of own) {
							if (cancellation.isCancellationRequested) return;
							// A table the engine cannot read this way is left out, as one without matches.
							const answer = await service.query(statement.sql.replace(/;\s*$/u, ''), { sessionId: 'full-text', maxRows: request.limit }).catch(() => undefined);
							if (answer) counted(statement, answer.rowCount, answer.truncated);
						}
					});
				}
			});
		} finally { busy = false; }
		if (!found.length) {
			await vscode.commands.executeCommand('rocketbrain.desktop.findNothing', { heading: `Occurrences of '${request.text}'`, where: 'Project', ...notes.length && { notes }, options: { command: 'rocketbrain.db.searchRows', args: [{ again: true }] } });
			return { found: 0 };
		}
		const places = [];
		for (const item of found) {
			const uri = `${SCHEME}:/${encodeURIComponent(item.source.id)}/${encodeURIComponent(item.shown)}/${encodeURIComponent(item.table.name)}.sql`;
			// Another source may have been connected since, and this one is not connected for its text.
			const isHere = item.source.family !== 'mysql' || isConnected(item.source.id);
			const text = (isHere ? await definition?.({ family: item.source.family, id: item.source.id, item: live()?.find(item.source.id), schema: item.schema, name: item.table.name, kind: item.table.kind }).catch(() => undefined) : undefined)
				?? (item.source.family === 'mysql' ? keptTableDdl(database.sources.peek(item.source.id, item.schema), item.table.name)?.text : undefined) ?? plainDefinition(item.table);
			texts.set(vscode.Uri.parse(uri).toString(), text);
			const lines = text.split('\n'), at = lines.findIndex(line => /^create (?:table|view)/u.test(line)), column = at < 0 ? -1 : lines[at].indexOf(item.table.name);
			places.push({ uri, line: at + 1 || 1, column: column + 1 || 1, endLine: at + 1 || 1, endColumn: column < 0 ? 1 : column + 1 + item.table.name.length, type: 'Usage in Database Schema',
				table: { source: item.source.name, engine: item.source.engine ?? 'mysql', schema: item.shown, name: item.table.name, kind: item.table.kind, count: item.count,
					command: 'rocketbrain.db.fullText.open', args: [{ id, index: places.length }] } });
		}
		searches.set(id, { request, sources, found, uris: places.map(place => vscode.Uri.parse(place.uri).toString()) });
		const title = `Occurrences of '${request.text}'`;
		await vscode.commands.executeCommand('rocketbrain.desktop.findUsagesWindow', { id, title, caption: 'Targets', name: `${title} in database`, icon: 'search', where: 'Database Schema',
			heading: 'Usage in Database Schema', places, ...notes.length && { notes }, again: 'rocketbrain.db.fullText.again', settings: 'rocketbrain.db.searchRows', closed: 'rocketbrain.db.fullText.closed' }, false);
		return { found: found.length };
	}

	/** Where the user gave no password, or a balloon told the failure already, nothing more is said. */
	const told = run => async (...values) => {
		const before = database.toldFailures?.()?.mark();
		try { return await run(...values); }
		catch (error) { if (endedByUser(error) || database.toldFailures?.()?.isTold(error, before)) return undefined; throw error; }
	};
	// Rocketbrain's command keeps its name: menus, keys and the grid's menu run it.
	// A row of Database Explorer may come with the command, from its menu, or 'editor' from a console or a grid. The Find window gives back what it
	// was opened with, { again } or { id }: a row has an id too.
	command('rocketbrain.db.searchRows', told(async target => {
		const isRow = Boolean(target?.kind);
		const shown = await start(isRow || target === 'editor' ? target : undefined, !isRow && Boolean(target?.again || target?.id));
		const request = await vscode.commands.executeCommand('rocketbrain.desktop.fullTextSearchWindow', shown);
		if (!request) return undefined;
		return search(request);
	}));
	command('rocketbrain.db.fullText.preview', preview);
	command('rocketbrain.db.fullText.again', told(async ({ id } = {}) => {
		const kept = searches.get(id);
		if (!kept) throw Error('Search again from Full-text Search.');
		starts.set(String(kept.request.token), kept.sources);
		return search(kept.request, id);
	}));
	command('rocketbrain.db.fullText.closed', ({ id } = {}) => {
		const kept = searches.get(id);
		searches.delete(id);
		for (const uri of kept?.uris ?? []) if (![...searches.values()].some(other => other.uris.includes(uri))) texts.delete(uri);
		return Boolean(kept);
	});
	// A table with matches opens with the search as its filter.
	command('rocketbrain.db.fullText.open', async ({ id, index } = {}) => {
		const kept = searches.get(id), item = kept?.found[index];
		if (!item) throw Error('Search again from Full-text Search.');
		const object = { name: item.table.name, schema: item.schema, kind: item.table.kind };
		if (item.source.family === 'mysql') {
			assertSame(item.source); return database.openMysqlObjectData(object, item.where, { sourceId: item.source.id });
		}
		const source = live()?.find(item.source.id);
		if (!source) throw Error(`${item.source.name} was removed or changed. Search again.`);
		return live().openTable(source, object, item.where);
	});
	disposables.push(vscode.workspace.registerTextDocumentContentProvider(SCHEME, { provideTextDocumentContent: uri => texts.get(uri.toString()) ?? '' }));
	return { dispose: () => { for (const item of disposables) item.dispose(); }, start, preview, search, statementsOf };
}

module.exports = { registerFullTextSearch, plainDefinition, SCHEME };
