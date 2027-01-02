import { createGitTree, gitButton, gitChoice, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN TABLE EDITOR
// The Create and Modify window of tables and views, laid out as DataGrip 2026.3 shows it: the parts of the table at the left, the
// fields of the chosen one at the right and the statements below. The window holds the table as it should be; the extension writes
// the statements that lead there (src/db/mysql-table-model.js, src/db/postgresql-table-model.js, src/db/sqlite-table-model.js) and runs them.

type RealPartKind = 'columns' | 'keys' | 'foreignKeys' | 'indexes' | 'checks' | 'triggers';
// What the server does not know of (docs/desktop-05920-virtual-objects.md). These parts are sent apart from the table, so no statement is written for them.
type VirtualPartKind = 'virtualColumns' | 'virtualKeys';
export type TablePartKind = RealPartKind | VirtualPartKind;
interface KeyColumn { column?: string; text?: string; order?: string; target?: string; collate?: string; length?: string; opclass?: string }
interface TablePart { id: string; name: string; columns?: KeyColumn[]; [field: string]: unknown }
type TableFields = { name: string } & Record<string, unknown>;
type TableFamily = 'mysql' | 'sqlite' | 'postgresql';
// What a PostgreSQL server has besides tables: the names of its types, roles, tablespaces and access methods.
type ServerLists = Partial<Record<'type' | 'role' | 'space' | 'method' | 'access', readonly string[]>>;
export type TableModel = { family: TableFamily; dialect: string; table: TableFields } & Record<RealPartKind, TablePart[]> & Record<string, unknown>;
type VirtualParts = Record<VirtualPartKind, TablePart[]>;
/** `isOnly`: the table itself can only be looked at. `targets`: the tables a key can lead to. */
interface VirtualRequest extends VirtualParts { isOnly?: boolean; targets: readonly { name: string; columns: readonly string[] }[]; add?: { kind: VirtualPartKind; columns?: readonly string[] }; chosen?: { kind: VirtualPartKind; id: string } }
export interface TableEditorRequest {
	title: string; family: TableFamily; dialect: string; place: string; model?: TableModel; chosen?: { kind: TablePartKind; id: string }; add?: TablePartKind; /** What the part or a new table is called. */ newName?: string; virtual?: VirtualRequest;
	tables: readonly { name: string; key: readonly string[]; columns?: readonly string[] }[]; collations?: readonly string[]; collation?: string; lists?: ServerLists;
	// Editor > Code Style > SQL > Code Generation: the names that aren't the usual ones.
	templates?: Partial<Record<TablePartKind, string>>;
}
/** The family 'virtual': a view that is kept in a file of the project (docs/desktop-05920-virtual-objects.md). It has a query, and no statement is written for it. */
export interface ViewEditorRequest { title: string; place?: string; family: TableFamily | 'virtual'; name: string; definer: string; source: string; materialized?: boolean; lists?: ServerLists; comment?: string; owner?: string; checkOption?: string; options?: string; tablespace?: string }
export interface StatementSettings { qualify: string; recreate: boolean }
export interface TableEditorActions {
	preview(model: unknown, settings: StatementSettings): Promise<{ text?: string; error?: string }>;
	apply(model: unknown, settings: StatementSettings, virtual?: VirtualParts): Promise<{ state?: string; error?: string; stays?: boolean }>;
}
export interface TableEditorAnswer { state?: string; console?: boolean; text?: string }

const partKinds: Record<TablePartKind, { folder: string; one: string; icon: string }> = {
	columns: { folder: 'columns', one: 'Column', icon: 'symbol-field' }, keys: { folder: 'keys', one: 'Unique Key', icon: 'key' }, foreignKeys: { folder: 'foreign keys', one: 'Foreign Key', icon: 'references' },
	indexes: { folder: 'indexes', one: 'Index', icon: 'list-ordered' }, checks: { folder: 'checks', one: 'Check', icon: 'checklist' }, triggers: { folder: 'triggers', one: 'Trigger', icon: 'zap' },
	virtualColumns: { folder: 'virtual columns', one: 'Virtual Column', icon: 'symbol-field' }, virtualKeys: { folder: 'virtual foreign keys', one: 'Virtual Foreign Key', icon: 'references' }
};
const isVirtual = (kind?: TablePartKind): kind is VirtualPartKind => kind === 'virtualColumns' || kind === 'virtualKeys';
const columnTypes: Record<string, readonly string[]> = {
	sqlite: ['integer', 'real', 'text', 'blob', 'numeric', 'varchar(255)', 'decimal(10, 2)', 'boolean', 'date', 'datetime'],
	postgresql: ['bigint', 'bit', 'boolean', 'box', 'bytea', 'char(1)', 'cidr', 'circle', 'date', 'double precision', 'inet', 'integer', 'interval', 'json', 'jsonb', 'line', 'lseg', 'macaddr', 'money', 'numeric', 'numeric(10,2)', 'path', 'point', 'polygon', 'real', 'smallint', 'text', 'time', 'time with time zone', 'timestamp', 'timestamp with time zone', 'tsquery', 'tsvector', 'uuid', 'varchar(255)', 'xml'],
	mysql: ['bigint', 'binary(16)', 'bit', 'blob', 'char(1)', 'date', 'datetime', 'decimal(10, 2)', 'double', "enum ('a')", 'float', 'int', 'int unsigned', 'json', 'longblob', 'longtext', 'mediumint', 'mediumtext', 'smallint', 'text', 'time', 'timestamp', 'tinyint', 'tinyint(1)', 'varbinary(255)', 'varchar(255)', 'year']
};
const referenceActions: readonly [string, string][] = ['no action', 'restrict', 'set null', 'set default', 'cascade'].map(action => [action, action.replace(' ', '_')]);
const conflictActions: readonly [string, string][] = [['', ''], ...['rollback', 'abort', 'fail', 'ignore', 'replace'].map((action): [string, string] => [action, action.toUpperCase()])];
// The words of the original stand at the right, those of PostgreSQL at the left.
const generatedKinds: readonly [string, string][] = [['', ''], ['always', 'IDENTITY_ALWAYS'], ['by default', 'IDENTITY_BY_DEFAULT'], ['stored', 'STORED'], ['virtual', 'VIRTUAL']], storageKinds: readonly [string, string][] = [['', ''], ...['plain', 'external', 'extended', 'main'].map((kind): [string, string] => [kind, kind.toUpperCase()])];
const persistences: readonly [string, string][] = [['permanent', 'PERSISTENT'], ['unlogged', 'UNLOGGED'], ['temporary', 'TEMPORARY']], matchTypes: readonly [string, string][] = [['simple', 'SIMPLE'], ['full', 'FULL']], checkOptions: readonly [string, string][] = [['', 'NONE'], ['local', 'LOCAL'], ['cascaded', 'CASCADED']];
const unsupported = 'Not supported';
const indexOrders: readonly [string, string][] = [['', 'NONE'], ['asc', 'ASC'], ['desc', 'DESC']];
const sameText = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();
const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

function emptyTable(family: TableFamily, dialect: string): TableModel {
	if (family === 'postgresql') return { family, dialect, columns: [], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [], table: { name: 'table_name', comment: '', persistence: 'permanent', partitionExpression: '', partitionKey: '', options: '', access: '', tablespace: '', owner: '' } };
	return { family, dialect, columns: [], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [], table: family === 'sqlite' ? { name: 'table_name', temporary: false, strict: false, withoutRowId: false }
		: { name: 'table_name', comment: '', engine: '', collation: '', options: '', versioned: false, partition: [], partitionMethod: '', partitionExpression: '', subpartitionMethod: '', subpartitionExpression: '' } };
}
// A constraint of PostgreSQL says when it is looked at, and whether at all.
const emptyConstraint = { comment: '', deferrable: false, deferred: false, notEnforced: false, notValidated: false };
function emptyPostgresqlPart(kind: TablePartKind): { name: string } & Record<string, unknown> {
	switch (kind) {
		case 'columns': return { name: 'column_name', comment: '', type: 'integer', notNull: false, expression: '', generated: '', storage: '', collation: '', counted: false, start: '', min: '', max: '', step: '', cache: '', cycled: false };
		case 'keys': return { name: '', ...emptyConstraint, primary: false, columns: [], include: [], period: false, nullsNotDistinct: false, options: '', tablespace: '' };
		case 'foreignKeys': return { name: '', ...emptyConstraint, schema: '', table: '', columns: [], onDelete: 'no action', onUpdate: 'no action', match: 'simple', period: false, setColumns: [] };
		case 'indexes': return { name: '', comment: '', unique: false, nullsNotDistinct: false, columns: [], include: [], where: '', method: 'btree', tablespace: '', options: '' };
		default: return { name: 'check_name', ...emptyConstraint, predicate: '', noInherit: false };
	}
}
const emptyVirtualPart = (kind: VirtualPartKind): { name: string } & Record<string, unknown> => kind === 'virtualColumns' ? { name: 'virtual_column_name', expression: '' } : { name: 'virtual_foreign_key_name', table: '', columns: [] };
function emptyPart(kind: RealPartKind, sqlite: boolean): { name: string } & Record<string, unknown> {
	switch (kind) {
		case 'columns': return { name: 'column_name', type: sqlite ? 'integer' : 'int', notNull: false, counted: false, kind: 'NORMAL', expression: '', collation: '', ...sqlite ? { conflict: '' } : { comment: '', hidden: false, onUpdate: '', before: [], after: [] } };
		case 'keys': return { name: '', primary: false, columns: [], ...sqlite ? { conflict: '' } : { using: '', more: [] } };
		case 'foreignKeys': return { name: '', table: '', columns: [], onDelete: 'no action', onUpdate: 'no action', ...sqlite ? { deferrable: false, deferred: false } : { schema: '' } };
		case 'indexes': return { name: '', unique: false, columns: [], ...sqlite ? { where: '' } : { comment: '', type: '', more: [] } };
		case 'checks': return { name: 'check_name', predicate: '' };
		case 'triggers': return { name: 'trigger_name', definer: '', events: 'INSERT', turn: 'AFTER', place: '', source: '' };
	}
}

// What both windows have below: the statements, how they are written, and the way to a console.
function statementsPart(host: GitDialogHost, dialog: HTMLElement, options: { recreate: boolean; write(settings: StatementSettings): Promise<{ text?: string; error?: string }>; done(error?: string): void; open(text: string): void }) {
	const document = host.root.ownerDocument, settings: StatementSettings = { qualify: 'auto', recreate: true }, node = gitPart(document, 'div', 'rb-te-statements');
	const head = gitPart(document, 'div', 'rb-dbd-preview-head'), fold = gitPart(document, 'button', 'rb-dbd-preview-fold'), arrow = gitPart(document, 'span', 'codicon codicon-chevron-down'), text = gitPart(document, 'textarea', 'rb-dbd-preview');
	text.readOnly = true; text.spellcheck = false; text.setAttribute('aria-label', 'Preview');
	fold.type = 'button'; fold.setAttribute('aria-expanded', 'true'); fold.append(arrow, gitPart(document, 'span', '', 'Preview'));
	fold.addEventListener('click', () => { const shown = text.hidden; text.hidden = !shown; node.classList.toggle('rb-te-folded', !shown); fold.setAttribute('aria-expanded', String(shown)); arrow.className = `codicon codicon-chevron-${shown ? 'down' : 'right'}`; });
	let asked = 0, timer: ReturnType<typeof setTimeout> | undefined, reformat = true;
	const write = async () => {
		const now = ++asked, answer = await options.write({ ...settings }).catch(error => ({ text: '', error: error instanceof Error ? error.message : String(error) }));
		// An answer for a table that was changed meanwhile is too late.
		if (now !== asked) return;
		const made = answer.text ?? ''; text.value = reformat ? made : made.replace(/([^\n])\n +/gu, '$1 ');
		options.done(answer.error);
	};
	const later = () => { clearTimeout(timer); asked++; timer = setTimeout(() => void write(), 120); };

	const gear = gitButton(document, 'settings-gear', 'Settings', () => { if (shut) shut(); else show(); }), open = gitButton(document, 'link-external', 'Open query in console', () => options.open(text.value));
	let shut: ((isBack?: boolean) => void) | undefined;
	const show = () => {
		const box = gitPart(document, 'div', 'rb-te-settings'), qualify = gitPart(document, 'select', 'rb-dialog-input'), place = gitPart(document, 'select', 'rb-dialog-input');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Settings');
		for (const [list, label, values] of [[qualify, 'Qualify objects with schema names', ['Auto', 'Never', 'Always']], [place, 'Place constraints', ['Inside column']]] as const) {
			list.setAttribute('aria-label', label); list.append(...values.map(value => { const option = gitPart(document, 'option', '', value); option.value = value.toLowerCase(); return option; }));
		}
		qualify.value = settings.qualify; place.disabled = true;
		qualify.addEventListener('change', () => { settings.qualify = qualify.value; later(); });
		const line = (label: string, list: HTMLElement) => { const row = gitPart(document, 'label', 'rb-te-settings-line'); row.append(gitPart(document, 'span', '', `${label}:`), list); return row; };
		// The rows without a listener are those Rocketbrain always writes as their mark says.
		const box1 = (label: string, checked: boolean, change?: (on: boolean) => void) => { const choice = gitChoice(document, 'checkbox', label, checked); if (change) choice.input.addEventListener('change', () => { change(choice.input.checked); later(); }); else choice.input.disabled = true; return choice.row; };
		box.append(line('Qualify objects with schema names', qualify), line('Place constraints', place),
			box1('Allow object recreation', settings.recreate, options.recreate ? on => { settings.recreate = on; } : undefined), box1('Use surrogate (auto-generated) names', false), box1('Skip DEFINER clause', false), box1('Ignore modification of the identifier case', false),
			box1('Specify the next value for sequences', true), box1('Skip grants', false), box1('Show grants in user definition', true), box1('Ignore order', false), box1('Regenerate database-provided code', false), box1('Reformat generated code', reformat, on => { reformat = on; }));
		const outside = (event: Event) => { if (!box.contains(event.target as Node) && !gear.contains(event.target as Node)) shut?.(); };
		shut = (isBack = true) => { shut = undefined; document.removeEventListener('pointerdown', outside, true); box.remove(); if (isBack) gear.focus(); };
		box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); shut?.(); } });
		document.addEventListener('pointerdown', outside, true); node.append(box); endWithFocus(box, () => shut?.(false), () => gear.focus()); qualify.focus();
	};
	head.append(fold, gitPart(document, 'span', 'rb-dbd-preview-line'), gear, open); node.append(head, text);
	return { node, settings, later, write };
}
/** Where the windows keep that the question before losing changes is not asked again. */
export interface TableEditorStore { read(key: string): string | null; write(key: string, value: string): void }
export const loseChangesStorageKey = 'rocketbrain.workbench.tableEditor.loseChanges.v1';
// What OK, Cancel and Escape do in both windows. It stays open with the message while nothing could be applied.
// DataGrip 2026.3 asks before a window with changes closes, a window that makes a new object or part included, and its box
// stops the question (docs/desktop-04710-lose-changes.md).
function finishing(host: GitDialogHost, frame: { readonly accept: HTMLButtonElement; finish(value?: TableEditorAnswer): void; say(text?: string): void }, options: { changed(): boolean; apply(): Promise<{ state?: string; error?: string; stays?: boolean }>; store?: TableEditorStore }) {
	let working = false;
	const apply = async () => {
		if (working) return;
		const pressed = frame.accept.ownerDocument.activeElement === frame.accept;
		working = true; frame.accept.disabled = true; frame.say();
		const answer: { state?: string; error?: string; stays?: boolean } = await options.apply().catch(error => ({ error: error instanceof Error ? error.message : String(error) }));
		working = false; frame.accept.disabled = false;
		// A question behind the window was cancelled, so nothing was changed yet.
		if (!answer.error && answer.stays) { if (pressed) frame.accept.focus(); return; }
		if (!answer.error) { frame.finish({ state: answer.state }); return; }
		// A button that is switched off loses the focus, and Escape would no longer reach the window.
		frame.say(answer.error); if (pressed) frame.accept.focus();
	};
	return { read: () => { void apply(); return undefined; },
		leave: async () => {
			if (working) return false;
			if (!options.changed() || options.store?.read(loseChangesStorageKey) === 'never') return true;
			const answer = await showGitConfirm(host, { title: 'Warning', text: 'The changes in this window were not applied. Close the window and lose them?', ok: 'OK', cancel: 'Cancel', mark: 'warning', again: true });
			if (answer && !answer.again) options.store?.write(loseChangesStorageKey, 'never');
			return !!answer;
		} };
}

export function showTableEditor(host: GitDialogHost, request: TableEditorRequest, actions: TableEditorActions, store?: TableEditorStore): Promise<TableEditorAnswer | undefined> {
	const document = host.root.ownerDocument, sqlite = request.family === 'sqlite', postgres = request.family === 'postgresql', serverLists = request.lists ?? {};
	return gitDialog<TableEditorAnswer>(host, { title: request.title, width: 800, height: 800, help: true, free: true }, (body, frame) => {
		const { virtual } = request, isOnly = virtual?.isOnly === true, model: TableModel & VirtualParts = Object.assign(structuredClone(request.model ?? emptyTable(request.family, request.dialect)), { virtualColumns: structuredClone(virtual?.virtualColumns ?? []), virtualKeys: structuredClone(virtual?.virtualKeys ?? []) }), first = structuredClone(model);
		const kinds: TablePartKind[] = [...isOnly ? ['columns' as const] : ['columns', 'keys', 'foreignKeys', 'indexes', 'checks', ...sqlite || postgres ? [] : ['triggers' as const]] as const, ...virtual ? ['virtualColumns', 'virtualKeys'] as const : []];
		// The table without what its server does not know of.
		const real = () => { const { virtualColumns: _columns, virtualKeys: _keys, ...rest } = model; return rest; }, canChange = (kind?: TablePartKind) => !isOnly || isVirtual(kind);
		const before = (kind: TablePartKind, id: string) => first[kind].find(part => part.id === id), part = (kind: TablePartKind, id: string) => model[kind].find(item => item.id === id), columnName = (id?: string) => id === undefined ? undefined : part('columns', id)?.name;
		// The names that follow the table and the columns, until one is typed.
		const automatic = new Set<string>(), lists = new Map<string, string>();
		let number = 0, chosen = '', follow = true, shown = '', marks: (() => void)[] = [], history: string[] = [], at = -1;

		const unused = (kind: TablePartKind, name: string, id?: string) => { let free = name; for (let next = 2; model[kind].some(item => item.id !== id && sameText(item.name, free)); next++) free = `${name}_${next}`; return free; };
		const made = (kind: TablePartKind, { table, columns = [], unique }: TablePart) => {
			const own = model.table.name, names = columns.map(column => (kind === 'foreignKeys' ? column.target : columnName(column.column)) ?? '').filter(Boolean).join('_');
			const words: Record<string, string> = { table: own, columns: names, ref_table: String(table ?? ''), ref_columns: names };
			const template = request.templates?.[kind] || (kind === 'keys' ? '{table}_pk' : kind === 'foreignKeys' ? '{table}_{ref_table}_{ref_columns}_fk' : '{table}_{columns}_{unique?u:}index');
			return template.replace(/\{unique\?([^:{}]*):([^{}]*)\}/g, (_all, yes: string, no: string) => unique ? yes : no).replace(/\{(\w+)\}/g, (all, word: string) => words[word] ?? all);
		};
		const rename = () => { for (const kind of ['keys', 'foreignKeys', 'indexes'] as const) for (const item of model[kind]) if (automatic.has(item.id)) item.name = unused(kind, made(kind, item), item.id); };

		// The tree.
		const keyWords = (item: TablePart) => `(${(item.columns ?? []).map(column => [columnName(column.column) ?? column.text ?? '', column.order].filter(Boolean).join(' ')).join(', ')})`;
		const detail = (kind: TablePartKind, item: TablePart) => {
			if (kind === 'columns') return `${item.type}${item.counted ? ' (auto increment)' : ''}${item.expression ? ` = ${item.expression}` : ''}`;
			if (kind === 'keys') return item.columns?.length ? keyWords(item) : '';
			if (kind === 'virtualColumns') return 'unknown';
			if (kind === 'indexes') return `${item.columns?.length ? keyWords(item) : '(???)'}${item.unique ? ' UNIQUE' : ''}${item.where ? ` where ${item.where}` : ''}`;
			return kind === 'triggers' ? `${item.turn} ${item.events}`.toLowerCase() : '';
		};
		const look = (now: unknown, old: unknown) => !request.model ? '' : !old ? 'rb-te-new' : same(now, old) ? '' : 'rb-te-changed';
		const iconOf = (kind: TablePartKind, item: TablePart) => {
			const holds = (other: TablePartKind, primary?: boolean) => model[other].some(key => (primary === undefined || key.primary === primary) && key.columns?.some(column => column.column === item.id));
			return kind === 'columns' ? holds('keys', true) ? 'key' : holds('foreignKeys') ? 'references' : partKinds.columns.icon : partKinds[kind].icon;
		};
		// The index a key brings with it stands among the indexes, as long as the key is as it was.
		const brought = () => model.keys.filter(key => key.index && same(key, before('keys', key.id)));
		const tree = createGitTree(document, { label: 'Structure', select: ([row], user) => { if (row && (follow || !user)) choose(row.key, user); else if (row) { chosen = row.key; tools(); } },
			key: (event, [row]) => { if (event.key !== 'Enter' || !row || event.ctrlKey) return false; open(); return true; }, menu: (_rows, point) => add(point) });
		const rows = (): GitTreeRow[] => {
			const empty = (text: string): GitTreeRow => ({ key: `virtual:${text}`, text, icon: 'folder' });
			return [{ key: 'table', text: model.table.name, icon: 'table', detail: request.place, pieces: [{ text: model.table.name, className: request.model ? look(model.table, first.table) : 'rb-te-new' }], rows: [...kinds.map((kind): GitTreeRow => {
				const extra = kind === 'indexes' ? brought() : [], count = model[kind].length + extra.length;
				return { key: `folder:${kind}`, text: partKinds[kind].folder, icon: 'folder', ...(count ? { detail: String(count), rows: [...extra.map((key): GitTreeRow => ({ key: `brought:${key.id}`, text: String(key.index), icon: partKinds.indexes.icon, detail: `${keyWords(key)}${key.exclusion === undefined ? ' UNIQUE' : ''}` })),
					...model[kind].map((item): GitTreeRow => ({ key: `${kind}:${item.id}`, text: item.name, icon: iconOf(kind, item), detail: detail(kind, item), pieces: [{ text: item.name, className: look(item, before(kind, item.id)) }] }))] } : {}) };
			}), ...virtual ? [] : [empty('virtual columns'), empty('virtual foreign keys')]] }];
		};
		const place = () => { const [head, id] = chosen.split(':'); return { head, id, kind: head === 'folder' ? id as TablePartKind : head in partKinds ? head as TablePartKind : undefined, part: head in partKinds ? part(head as TablePartKind, id) : undefined }; };
		// Something was changed: the tree, the marks beside the fields and the statements follow.
		const changed = () => { rename(); tree.show(rows()); tree.select(chosen); title(); for (const mark of marks) mark(); tools(); statements.later(); };

		const choose = (key: string, user = true, again = false) => {
			if (key === shown && !again) { chosen = key; tools(); return; }
			chosen = shown = key; if (history[at] !== key) history = [...history.slice(0, at + 1), key]; at = history.length - 1;
			if (!user) tree.select(key);
			title(); page(); tools();
		};
		const open = () => { choose(chosen, true, true); nameField?.focus(); nameField?.select(); };
		const step = (by: number) => {
			let next = at + by; const there = (key: string) => tree.rows().some(row => row.key === key);
			while (history[next] !== undefined && !there(history[next])) next += by;
			if (history[next] === undefined) return;
			at = next; chosen = shown = history[at]; tree.select(chosen); title(); page(); tools();
		};

		// What the buttons above the tree do.
		const insert = (kind: TablePartKind, from?: TablePart, primary = false, columns: readonly string[] = [], called = '') => {
			if (!canChange(kind)) return;
			const id = `n${++number}`, item: TablePart = { ...(from ? structuredClone(from) : isVirtual(kind) ? emptyVirtualPart(kind) : postgres ? emptyPostgresqlPart(kind) : emptyPart(kind, sqlite)), id };
			if (columns.length) item.columns = columns.flatMap(name => { const found = model.columns.find(column => column.name === name) ?? model.columns.find(column => sameText(column.name, name)); return found ? [{ column: found.id, target: '' }] : []; });
			// The index of a key, the columns a check reads and the sequence of a counter belong to what is in the database.
			delete item.index; delete item.uses; if (from && postgres && kind === 'columns' && item.sequence !== undefined) { delete item.sequence; item.start = item.min = item.max = ''; if (!item.generated) item.expression = ''; }
			if (kind === 'keys') item.primary = primary;
			if (from || !['keys', 'foreignKeys', 'indexes'].includes(kind)) item.name = unused(kind, called || item.name || made(kind, item)); else automatic.add(id);
			model[kind].push(item); tree.closed.delete(`folder:${kind}`); changed(); choose(`${kind}:${id}`, false); nameField?.focus(); nameField?.select();
		};
		const add = (point: { x: number; y: number }) => {
			const { kind } = place(), one = (name: TablePartKind): RecordedMenuEntry => ({ title: partKinds[name].one, ...canChange(name) && (virtual || !isVirtual(name)) ? { run: () => insert(name) } : {} });
			// A table that has no primary key yet can get one.
			const keys: RecordedMenuEntry[] = [...model.keys.some(key => key.primary) ? [] : [{ title: 'Primary Key', run: () => insert('keys', undefined, true) }], one('keys')];
			if (kind === 'keys' && keys.length > 1) { host.menu(point, 'New', keys); return; }
			if (kind && canChange(kind)) { insert(kind); return; }
			host.menu(point, 'New', [...kinds.filter(name => !isVirtual(name)).flatMap(name => name === 'keys' ? keys : [one(name)]), '-', one('virtualColumns'), one('virtualKeys')]);
		};
		const remove = () => {
			const { kind, part: item } = place();
			if (!kind || !item || !canChange(kind)) return;
			const list = model[kind], index = list.indexOf(item), next = list[index + 1] ?? list[index - 1];
			list.splice(index, 1); automatic.delete(item.id);
			// A column leaves the keys and indexes it was in, and takes those with it that have no other.
			if (kind === 'columns') for (const other of ['keys', 'foreignKeys', 'indexes', 'virtualKeys'] as const) model[other] = model[other].filter(key => {
				if (!key.columns?.some(column => column.column === item.id)) return true;
				key.columns = key.columns.filter(column => column.column !== item.id); return key.columns.length > 0;
			});
			if (postgres && kind === 'columns') for (const other of ['keys', 'indexes'] as const) for (const key of model[other]) if (Array.isArray(key.include)) key.include = (key.include as KeyColumn[]).filter(column => column.column !== item.id);
			const to = next ? `${kind}:${next.id}` : `folder:${kind}`;
			chosen = shown = ''; changed(); choose(to, false);
		};
		// A part that is in the table already keeps its place.
		const neighbour = (by: number) => { const { kind, part: item } = place(); if (!kind || !item || before(kind, item.id)) return undefined; const index = model[kind].indexOf(item), other = model[kind][index + by]; return other && !before(kind, other.id) ? { list: model[kind], index } : undefined; };
		const move = (by: number) => { const found = neighbour(by); if (!found) return; const [item] = found.list.splice(found.index, 1); found.list.splice(found.index + by, 0, item); changed(); };

		const bar = gitPart(document, 'div', 'rb-te-bar'), left = gitPart(document, 'div', 'rb-te-left'), right = gitPart(document, 'div', 'rb-te-right'), tab = gitPart(document, 'div', 'rb-te-tab'), fields = gitPart(document, 'div', 'rb-te-page');
		const button = { add: gitButton(document, 'add', 'New', target => { const box = target.getBoundingClientRect(); add({ x: box.left, y: box.bottom + 2 }); }), remove: gitButton(document, 'remove', 'Delete', remove), copy: gitButton(document, 'copy', 'Duplicate', () => { const { kind, part: item } = place(); if (kind && item) insert(kind, item); }),
			up: gitButton(document, 'arrow-up', 'Up', () => move(-1)), down: gitButton(document, 'arrow-down', 'Down', () => move(1)), edit: gitButton(document, 'edit', 'Edit', () => open()), follow: gitButton(document, 'go-to-file', 'Edit On Selection', target => { follow = !follow; target.setAttribute('aria-pressed', String(follow)); if (follow) choose(chosen); tools(); }), back: gitButton(document, 'arrow-left', 'Back', () => step(-1)), forward: gitButton(document, 'arrow-right', 'Forward', () => step(1)) };
		button.follow.setAttribute('aria-pressed', 'true');
		const tools = () => {
			const { head, kind, part: item } = place();
			button.add.disabled = head === 'virtual' || head === 'brought'; button.remove.disabled = button.copy.disabled = !item || !canChange(kind); button.remove.hidden = head === 'folder' || head === 'virtual'; button.edit.hidden = follow; button.up.disabled = !neighbour(-1); button.down.disabled = !neighbour(1); button.back.disabled = at <= 0; button.forward.disabled = at >= history.length - 1;
		};
		bar.append(button.add, button.remove, button.copy, button.up, button.down, button.edit, button.follow, gitPart(document, 'span', 'rb-te-gap'), button.back, button.forward);
		left.append(bar, tree.node); right.append(tab, fields);

		// The page of what is chosen.
		let nameField: HTMLInputElement | undefined;
		const title = () => {
			const { kind, part: item, head, id } = place(), key = head === 'brought' ? part('keys', id) : undefined;
			const text = item?.name ?? (key ? String(key.index) : kind ? partKinds[kind].folder : head === 'virtual' ? id : model.table.name), icon = kind ? item ? iconOf(kind, item) : partKinds[kind].icon : key ? partKinds.indexes.icon : head === 'virtual' ? 'folder' : 'table';
			const word = gitPart(document, 'span', kind && item ? look(item, before(kind, item.id)) : head === 'table' ? request.model ? look(model.table, first.table) : 'rb-te-new' : '', text), chip = gitPart(document, 'span', 'rb-te-chip');
			chip.append(gitPart(document, 'span', `codicon codicon-${icon}`), word); if (kind && !item) chip.append(gitPart(document, 'span', 'rb-te-of', `(${model.table.name})`));
			tab.replaceChildren(chip);
		};
		const suggest = (input: HTMLInputElement, values: readonly string[]) => {
			const key = values.join('\n'); let id = lists.get(key);
			if (!id) { id = `rb-te-list-${++listCount}`; lists.set(key, id); const list = gitPart(document, 'datalist'); list.id = id; list.append(...values.map(value => { const option = gitPart(document, 'option'); option.value = value; return option; })); body.append(list); }
			input.setAttribute('list', id);
		};
		const page = () => {
			const { head, id, kind, part: item } = place(), owner: Record<string, unknown> | undefined = head === 'table' ? model.table : head === 'brought' ? { ...part('keys', id), name: part('keys', id)?.index, unique: part('keys', id)?.exclusion === undefined, comment: '', type: '', where: '', method: 'btree' } : item;
			const old: Record<string, unknown> | undefined = head === 'table' ? request.model && first.table : kind && item ? before(kind, item.id) : undefined, fixed = head === 'brought' || !canChange(kind);
			marks = []; nameField = undefined; fields.scrollTop = 0; fields.className = 'rb-te-page';
			if (head === 'folder' && kind) { fields.classList.add('rb-te-grid-page'); fields.replaceChildren(folderPage(kind)); return; }
			if (!owner) { fields.replaceChildren(); return; }
			const grid = gitPart(document, 'div', 'rb-te-fields'), set = (name: string, value: unknown) => { if (same(owner[name], value)) return; owner[name] = value; changed(); };
			const label = (text: string, ...names: string[]) => { const node = gitPart(document, 'span', 'rb-te-label', text), mark = () => node.classList.toggle('rb-te-changed', !!old && names.some(name => !same(old[name], owner[name]))); marks.push(mark); mark(); return node; };
			const line = (caption: string, name: string, control: HTMLElement) => { const row = gitPart(document, 'label', 'rb-te-line'); row.append(label(caption, name), control); grid.append(row); };
			// An exclusion is a key the server only gives as a text: its name and its comment can be changed.
			const locked = fixed || kind === 'keys' && item?.exclusion !== undefined;
			const off = (caption: string, value = '') => { const input = gitInput(document, value, caption); input.disabled = true; input.title = unsupported; const row = gitPart(document, 'label', 'rb-te-line'); row.append(gitPart(document, 'span', 'rb-te-label', caption), input); grid.append(row); };
			const offTick = (caption: string) => { const choice = gitChoice(document, 'checkbox', caption, false); choice.input.disabled = true; choice.row.title = unsupported; return choice.row; };
			/** Names of columns in one field: those of the table follow when a column gets another name. */
			const columnNames = (caption: string, name: string) => {
				const bare = (word: string) => word.startsWith('"') ? word.slice(1, -1).replaceAll('""', '"') : word, shown = ((owner[name] ?? []) as KeyColumn[]).map(column => columnName(column.column) ?? column.text ?? '').map(word => /^[\p{L}_][\p{L}\p{N}_$]*$/u.test(word) ? word : `"${word.replaceAll('"', '""')}"`);
				const input = gitInput(document, shown.join(', '), caption); input.disabled = locked;
				input.addEventListener('input', () => set(name, [...input.value.matchAll(/"(?:[^"]|"")*"|[^\s,]+/gu)].map(([word]) => { const found = model.columns.find(column => column.name === bare(word)); return found ? { column: found.id } : { text: word }; }))); line(caption, name, input);
			};
			const text = (caption: string, name: string, values?: readonly string[], off = fixed) => { const input = gitInput(document, String(owner[name] ?? ''), caption); input.disabled = off; if (values) suggest(input, values); input.addEventListener('input', () => set(name, input.value)); line(caption, name, input); return input; };
			const pick = (caption: string, name: string, values: readonly (readonly [string, string])[], then?: () => void) => { const list = choices(caption, values, String(owner[name] ?? '')); list.disabled = fixed; list.addEventListener('change', () => { set(name, list.value); then?.(); }); line(caption, name, list); };
			const tick = (caption: string, name: string, then?: (on: boolean) => void) => {
				const choice = gitChoice(document, 'checkbox', caption, owner[name] === true), mark = () => choice.row.classList.toggle('rb-te-changed', !!old && !same(old[name], owner[name]));
				choice.input.disabled = locked; choice.input.addEventListener('change', () => { owner[name] = choice.input.checked; then?.(choice.input.checked); changed(); }); marks.push(mark); mark(); return choice.row;
			};
			const ticks = (...choices: HTMLElement[]) => { const row = gitPart(document, 'div', 'rb-te-ticks'); row.append(...choices); grid.append(row); };
			const code = (caption: string, name: string) => { const area = gitPart(document, 'textarea', 'rb-te-code'); area.value = String(owner[name] ?? ''); area.spellcheck = false; area.setAttribute('aria-label', caption); area.addEventListener('input', () => set(name, area.value)); grid.append(wide(label(caption, name)), wide(area)); };
			const columns = (kindOf: 'keys' | 'foreignKeys' | 'indexes' | 'virtualKeys') => { if (fixed) owner.columns = structuredClone(owner.columns); grid.append(wide(label('Columns', 'columns')), wide(columnList(kindOf, owner as TablePart, locked))); };

			/** The boxes of a constraint of PostgreSQL in two rows. What is initially deferred can be deferred. */
			const whenLooked = () => [[tick('Deferrable', 'deferrable', on => { if (!on) { owner.deferred = false; page(); } }), tick('Defined With Period', 'period')], [tick('Initially Deferred', 'deferred', on => { if (on) { owner.deferrable = true; page(); } }), tick('Not Enforced', 'notEnforced'), tick('Not Validated', 'notValidated')]];
			// The name, with the button that lets it follow the columns again.
			nameField = gitInput(document, String(owner.name ?? ''), 'Name'); nameField.disabled = fixed;
			const name = nameField, holder = gitPart(document, 'div', 'rb-te-name'), follows = item && (kind === 'keys' || kind === 'foreignKeys' || kind === 'indexes') ? item : undefined; holder.append(name);
			if (follows && kind) {
				const auto = gitButton(document, 'sync', 'Auto Generate', () => { if (automatic.delete(follows.id)) show(); else { automatic.add(follows.id); changed(); } }), show = () => { auto.setAttribute('aria-pressed', String(automatic.has(follows.id))); if (automatic.has(follows.id) && name.value !== follows.name) name.value = follows.name; };
				marks.push(show); show(); holder.append(auto);
			}
			name.addEventListener('input', () => { if (follows) automatic.delete(follows.id); set('name', name.value); }); const more = gitButton(document, 'kebab-vertical', 'More', () => undefined); more.disabled = true; holder.append(more); line('Name', 'name', holder);

			if (kind === 'virtualColumns') text('Expression', 'expression');
			else if (kind === 'virtualKeys') {
				// A table of another schema is written with it. Other target columns belong to another table.
				const input = text('Target Table', 'table', virtual?.targets.map(table => table.name)); input.addEventListener('change', () => page()); columns('virtualKeys');
			} else if (isOnly) { if (kind === 'columns') text('Data Type', 'type'); }
			else if (head === 'table') {
				if (postgres) {
					text('Comment', 'comment'); pick('Persistence', 'persistence', persistences); ticks(offTick('With OIDs'));
					// The partition of another table is made by a statement of its own, and a table that is there keeps what it was divided by.
					off('Partition Expression', String(owner.partitionExpression ?? '')); if (request.model) off('Partition Key', String(owner.partitionKey ?? '')); else text('Partition Key', 'partitionKey', ['range ()', 'list ()', 'hash ()']);
					text('Options', 'options'); text('Access Method', 'access', serverLists.access ?? ['heap']); text('Tablespace', 'tablespace', serverLists.space ?? []); text('Owner', 'owner', serverLists.role ?? []);
				} else if (sqlite) ticks(tick('Temporary', 'temporary'), tick('Strict', 'strict'), tick('Without Row Id', 'withoutRowId'));
				else {
					text('Comment', 'comment'); text('Engine', 'engine', ['InnoDB', 'MyISAM', 'MEMORY', 'CSV', 'ARCHIVE', ...request.dialect === 'mariadb' ? ['Aria'] : []]); text('Collation', 'collation', request.collations ?? []); text('Options', 'options');
					// A table that is there keeps its partitions.
					for (const [caption, field] of [['Partition Method', 'partitionMethod'], ['Partition Expression', 'partitionExpression'], ['Subpartition Method', 'subpartitionMethod'], ['Subpartition Expression', 'subpartitionExpression']] as const) text(caption, field, /Method/u.test(field) ? ['hash', 'key', 'linear hash', 'linear key'] : undefined, !!request.model);
				}
			} else if (postgres && kind === 'columns') {
				text('Comment', 'comment'); text('Data Type', 'type', [...columnTypes.postgresql, ...serverLists.type ?? []]); ticks(tick('Not Null', 'notNull')); text('Default Expression', 'expression', ['null', 'current_timestamp', 'current_date', 'gen_random_uuid()']);
				pick('Generated Always As', 'generated', generatedKinds, () => { const counts = ['always', 'by default'].includes(String(owner.generated)); if (counts !== (owner.counted === true)) { owner.counted = counts; if (counts) { owner.notNull = true; owner.expression = ''; } changed(); page(); } }); pick('Storage', 'storage', storageKinds);
				ticks(tick('Identity', 'counted', on => { if (on) { owner.notNull = true; if (['stored', 'virtual'].includes(String(owner.generated))) owner.generated = ''; } else if (['always', 'by default'].includes(String(owner.generated))) owner.generated = ''; page(); }));
				// The fields of the counter are off without one.
				const counts = owner.counted === true, row = gitPart(document, 'div', 'rb-te-counter');
				for (const [caption, name] of [['Min', 'min'], ['Max', 'max'], ['Step', 'step'], ['Cache Size', 'cache']] as const) { const input = gitInput(document, String(owner[name] ?? ''), caption); input.disabled = !counts; if (!counts) input.title = unsupported; input.addEventListener('input', () => set(name, input.value.trim())); const cell = gitPart(document, 'label', 'rb-te-counter-cell'); cell.append(label(caption, name), input); row.append(cell); }
				const cycled = tick('Cycled', 'cycled'); if (!counts) { const box = cycled.querySelector('input'); if (box) box.disabled = true; cycled.title = unsupported; } row.append(cycled); grid.append(wide(row));
			} else if (postgres && kind === 'checks') {
				text('Comment', 'comment'); ticks(offTick('Deferrable'), offTick('Initially Deferred'), tick('No Inherit', 'noInherit')); ticks(tick('Not Enforced', 'notEnforced'), tick('Not Validated', 'notValidated')); text('Predicate', 'predicate');
			} else if (kind === 'columns') {
				if (!sqlite) text('Comment', 'comment');
				text('Data Type', 'type', columnTypes[request.family]);
				const counter = gitInput(document, '', 'Auto Increment start'); counter.disabled = true; counter.title = 'Not supported'; ticks(tick('Not Null', 'notNull'), tick('Auto Increment', 'counted'), counter);
				pick('Column Kind', 'kind', [['NORMAL', 'NORMAL'], ['VIRTUAL', 'GENERATED_VIRTUAL'], ['STORED', 'GENERATED_STORED']]);
				text('Default Expression', 'expression', sqlite ? ['null', 'current_timestamp', 'current_date', 'current_time'] : ['null', 'current_timestamp()', 'uuid()']);
				if (!sqlite) { if (request.dialect === 'mariadb') ticks(tick('Hidden', 'hidden')); text('On Update', 'onUpdate', ['current_timestamp()']); text('Collation', 'collation', request.collations ?? []); } else { pick('On Null Conflict', 'conflict', conflictActions); text('Collation', 'collation', ['binary', 'nocase', 'rtrim']); }
			} else if (kind === 'keys') {
				// A table has one primary key.
				const primary = tick('Primary', 'primary', on => { if (on) for (const other of model.keys) if (other !== item) other.primary = false; });
				if (postgres) { text('Comment', 'comment'); ticks(primary, ...whenLooked()[0]); ticks(...whenLooked()[1]); if (item?.exclusion !== undefined) off('Exclude', String(item.exclusion)); } else ticks(primary);
				columns('keys'); if (sqlite) pick('On Conflict', 'conflict', conflictActions);
			} else if (kind === 'foreignKeys') {
				const names = request.tables.map(table => table.name); if (!names.some(table => sameText(table, model.table.name))) names.push(model.table.name);
				if (postgres) text('Comment', 'comment');
				pick('Target Table', 'table', [['', ''], ...names.map(table => [table, table] as const)], () => { if (postgres) { owner.schema = ''; changed(); } page(); }); columns('foreignKeys');
				if (postgres) ticks(...whenLooked()[0], ...whenLooked()[1]);
				if (sqlite) ticks(tick('Deferrable', 'deferrable', on => { if (!on) { owner.deferred = false; page(); } }), tick('Initially Deferred', 'deferred', on => { if (on) { owner.deferrable = true; page(); } }));
				pick('On Delete', 'onDelete', referenceActions); pick('On Update', 'onUpdate', referenceActions); if (postgres) pick('Match Type', 'match', matchTypes);
			} else if (kind === 'indexes' || fixed) {
				if (!sqlite) text('Comment', 'comment');
				if (postgres) {
					ticks(tick('Unique', 'unique'), tick('Nulls Not Distinct', 'nullsNotDistinct')); columns('indexes'); text('Condition', 'where'); columnNames('Include Columns', 'include'); text('Access Method', 'method', serverLists.method ?? ['btree', 'hash', 'gist', 'gin', 'spgist', 'brin']); text('Tablespace', 'tablespace', serverLists.space ?? []); text('Options', 'options');
				} else { ticks(tick('Unique', 'unique')); if (!sqlite) text('Type', 'type', ['btree', 'hash', 'fulltext', 'spatial']); columns('indexes'); if (sqlite) text('Condition', 'where'); }
			} else if (kind === 'checks') text('Predicate', 'predicate');
			else if (kind === 'triggers') {
				text('Definer', 'definer'); text('Events', 'events', ['INSERT', 'UPDATE', 'DELETE']); pick('Turn', 'turn', [['BEFORE', 'BEFORE_ROW'], ['AFTER', 'AFTER_ROW']]); code('Source Text', 'source');
			}
			fields.replaceChildren(grid);
		};
		const wide = (node: HTMLElement) => { node.classList.add('rb-te-wide'); return node; };
		const choices = (caption: string, values: readonly (readonly [string, string])[], value: string) => {
			const list = gitPart(document, 'select', 'rb-dialog-input'), all = values.some(([name]) => name === value) ? values : [...values, [value, value] as const];
			list.setAttribute('aria-label', caption); list.append(...all.map(([name, text]) => { const option = gitPart(document, 'option', '', text); option.value = name; return option; })); list.value = value; return list;
		};
		// The columns of a key, a foreign key or an index: the list at the left, the fields of the chosen one at the right.
		const columnList = (kind: 'keys' | 'foreignKeys' | 'indexes' | 'virtualKeys', owner: TablePart, off: boolean) => {
			const list = owner.columns ??= [], box = gitPart(document, 'div', 'rb-te-columns'), side = gitPart(document, 'div', 'rb-te-columns-list'), head = gitPart(document, 'div', 'rb-te-bar'), names = gitPart(document, 'div', 'rb-te-columns-rows'), own = gitPart(document, 'div', 'rb-te-fields');
			let here = list.length ? 0 : -1;
			const leads = kind === 'foreignKeys' || kind === 'virtualKeys', wordsOf = (column: KeyColumn) => { const word = columnName(column.column) ?? column.text ?? ''; return leads ? `${word} → ${column.target || (kind === 'virtualKeys' ? '<none>' : '')}` : [word, column.order].filter(Boolean).join(' '); };
			const draw = () => {
				names.replaceChildren(...list.map((column, index) => {
					const row = gitPart(document, 'button', 'rb-te-columns-row', wordsOf(column));
					row.type = 'button'; row.setAttribute('aria-pressed', String(index === here)); row.addEventListener('click', () => { here = index; draw(); }); return row;
				}), ...list.length ? [] : [gitPart(document, 'div', 'rb-te-none', 'No Columns')]);
				plus.disabled = off; minus.disabled = off || here < 0; up.disabled = off || here < 1; down.disabled = off || here < 0 || here >= list.length - 1;
				const column = list[here]; own.replaceChildren(); if (!column) return;
				const line = (caption: string, control: HTMLInputElement | HTMLSelectElement, write: (value: string) => void) => { control.disabled = off; control.addEventListener(control.matches('select') ? 'change' : 'input', () => { write(control.value); changed(); refresh(); }); const row = gitPart(document, 'label', 'rb-te-line'); row.append(gitPart(document, 'span', 'rb-te-label', caption), control); own.append(row); };
				// A part that is no column, as an expression is, can only be read.
				if (column.column === undefined && column.text !== undefined) { const input = gitInput(document, column.text, 'Column Name'); line('Column Name', input, () => undefined); input.disabled = true; }
				else line('Column Name', choices('Column Name', [['', ''], ...model.columns.map(item => [item.id, item.name] as const)], column.column ?? ''), value => { if (value) column.column = value; else delete column.column; delete column.length; });
				if (kind === 'foreignKeys') { const table = request.tables.find(item => sameText(item.name, String(owner.table))), target = sameText(String(owner.table), model.table.name) ? model.columns.map(item => item.name) : table?.columns ?? table?.key ?? []; line('Target Name', choices('Target Name', [['', ''], ...target.map(name => [name, name] as const)], column.target ?? ''), value => { column.target = value; }); }
				if (kind === 'virtualKeys') { const input = gitInput(document, column.target ?? '', 'Target Name'), table = String(owner.table ?? ''); suggest(input, virtual?.targets.find(item => sameText(item.name, table))?.columns ?? []); line('Target Name', input, value => { column.target = value.trim(); }); }
				if (kind === 'indexes') line('Order', choices('Order', indexOrders, column.order ?? ''), value => { column.order = value; });
				if (kind === 'indexes' && postgres) { const field = (caption: string, name: 'collate' | 'opclass') => line(caption, gitInput(document, column[name] ?? '', caption), value => { if (value.trim()) column[name] = value.trim(); else delete column[name]; }); field('Collation', 'collate'); field('Operator Class', 'opclass'); }
				if (kind === 'keys' && postgres) { const input = gitInput(document, '', 'Exclude operator'); line('Exclude operator', input, () => undefined); input.disabled = true; input.title = unsupported; }
				if (kind === 'indexes' && sqlite) line('Collate:', gitInput(document, column.collate ?? '', 'Collate'), value => { if (value.trim()) column.collate = value.trim(); else delete column.collate; });
			};
			// The words of the rows follow while the fields at the right keep the focus.
			const refresh = () => { [...names.querySelectorAll('button')].forEach((row, index) => { row.textContent = wordsOf(list[index]); }); };
			const shift = (by: number) => { const [item] = list.splice(here, 1); here += by; list.splice(here, 0, item); changed(); draw(); };
			const plus = gitButton(document, 'add', 'Add', () => { list.push(leads ? { target: '' } : { order: '' }); here = list.length - 1; changed(); draw(); own.querySelector<HTMLElement>('select')?.focus(); });
			const minus = gitButton(document, 'remove', 'Remove', () => { list.splice(here, 1); here = Math.min(here, list.length - 1); changed(); draw(); }), up = gitButton(document, 'arrow-up', 'Up', () => shift(-1)), down = gitButton(document, 'arrow-down', 'Down', () => shift(1));
			head.append(plus, minus, up, down); side.append(head, names); box.append(side, own); draw(); return box;
		};
		// A folder shows its parts in a table. A press on a heading sorts by it, a second one turns the order round, a third one ends it.
		let sorted: { name: string; down: boolean } | undefined;
		const folderPage = (kind: TablePartKind): HTMLElement => {
			const yes = (name: string) => (item: TablePart) => String(item[name] === true), word = (name: string) => (item: TablePart) => String(item[name] ?? '');
			const comment: [string, (item: TablePart) => string][] = sqlite ? [] : [['Comment', word('comment')]], own: Record<TablePartKind, [string, (item: TablePart) => string][]> = {
				columns: postgres ? [...comment, ['Data Type', word('type')], ['Not Null', yes('notNull')], ['Default Expression', word('expression')], ['Identity', yes('counted')], ['Collation', word('collation')]] : [...comment, ['Data Type', word('type')], ['Not Null', yes('notNull')], ['Auto Increment', yes('counted')], ['Column Kind', word('kind')], ['Default Expression', word('expression')], ...sqlite ? [] : [['Hidden', yes('hidden')] as [string, (item: TablePart) => string], ['On Update', word('onUpdate')] as [string, (item: TablePart) => string]], ['Collation', word('collation')]],
				keys: [['Primary', yes('primary')]], foreignKeys: [['Target Table', word('table')], ['On Delete', word('onDelete')], ['On Update', word('onUpdate')]], indexes: [...comment, ['Unique', yes('unique')], ...sqlite ? [] : [[postgres ? 'Access Method' : 'Type', word(postgres ? 'method' : 'type')] as [string, (item: TablePart) => string]]],
				virtualColumns: [['Expression', word('expression')]], virtualKeys: [['Target Table', word('table')]], checks: [['Predicate', word('predicate')]], triggers: [['Definer', word('definer')], ['Events', word('events')], ['Turn', item => `${item.turn}_ROW`]] };
			const heads: [string, (item: TablePart) => string][] = [['Name', word('name')], ...own[kind]], table = gitPart(document, 'table', 'rb-te-grid'), top = gitPart(document, 'tr'), by = heads.find(([name]) => name === sorted?.name);
			const items = [...kind === 'indexes' ? brought().map(key => ({ ...key, name: String(key.index), unique: key.exclusion === undefined })) : [], ...model[kind]]; if (by) items.sort((one, other) => by[1](one).localeCompare(by[1](other), undefined, { numeric: true }) * (sorted!.down ? -1 : 1));
			top.append(gitPart(document, 'th'), ...heads.map(([name]) => { const cell = gitPart(document, 'th', '', name), mark = gitPart(document, 'span', `codicon codicon-${by?.[0] === name ? sorted!.down ? 'arrow-down' : 'arrow-up' : 'fold'}`); cell.append(mark);
				cell.setAttribute('aria-sort', by?.[0] === name ? sorted!.down ? 'descending' : 'ascending' : 'none'); cell.addEventListener('click', () => { sorted = sorted?.name !== name ? { name, down: false } : sorted.down ? undefined : { name, down: true }; page(); }); return cell; }));
			table.append(top, ...items.map((item, index) => { const row = gitPart(document, 'tr'); row.append(gitPart(document, 'th', '', String(index + 1)), ...heads.map(([, read]) => gitPart(document, 'td', '', read(item)))); return row; }));
			return table;
		};

		const statements = statementsPart(host, frame.dialog, { recreate: sqlite, write: settings => actions.preview(real(), settings), done: error => { frame.say(error); frame.accept.disabled = !!error; }, open: text => frame.finish({ console: true, text }) });
		const upper = gitPart(document, 'div', 'rb-te-upper'); upper.append(left, right); body.classList.add('rb-te'); body.append(upper, statements.node); frame.dialog.classList.add('rb-te-window');

		if (!request.model && request.newName) model.table.name = request.newName;
		// The folders stay closed around the part that was asked for.
		const asked = virtual?.chosen ?? request.chosen, start = asked && part(asked.kind, asked.id) ? asked : undefined;
		if (start) for (const kind of kinds) if (kind !== start.kind) tree.closed.add(`folder:${kind}`);
		tree.show(rows()); choose(start ? `${start.kind}:${start.id}` : 'table', false);
		if (request.add && kinds.includes(request.add)) insert(request.add, undefined, false, [], request.newName); else if (virtual?.add) insert(virtual.add.kind, undefined, false, virtual.add.columns);
		void statements.write();
		const ending = finishing(host, frame, { changed: () => !request.model || !same(model, first), apply: () => actions.apply(real(), statements.settings, virtual && { virtualColumns: model.virtualColumns, virtualKeys: model.virtualKeys }), store });
		return { focus: request.add || virtual?.add || !request.model ? nameField : tree.node, ...ending };
	});
}
let listCount = 0;

export function showViewEditor(host: GitDialogHost, request: ViewEditorRequest, actions: TableEditorActions, store?: TableEditorStore): Promise<TableEditorAnswer | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<TableEditorAnswer>(host, { title: request.place ? `${request.title} ${request.place}` : request.title, width: 800, height: 800, help: true, free: true }, (body, frame) => {
		const name = gitInput(document, request.name, 'Name'), definer = gitInput(document, request.definer, 'Definer'), source = gitPart(document, 'textarea', 'rb-te-code'), fields = gitPart(document, 'div', 'rb-te-fields'), upper = gitPart(document, 'div', 'rb-te-view');
		const line = (caption: string, control: HTMLElement) => { const row = gitPart(document, 'label', 'rb-te-line'); row.append(gitPart(document, 'span', 'rb-te-label', caption), control); fields.append(row); };
		const isVirtualView = request.family === 'virtual', caption = isVirtualView ? 'Query' : 'Source Text';
		source.value = request.source; source.spellcheck = false; source.setAttribute('aria-label', caption);
		line('Name', name); if (request.family === 'mysql') line('Definer', definer);
		// A view of PostgreSQL has a comment and an owner; a materialized one lies in a tablespace and has options, the other one looks at what is written through it.
		const own = new Map<string, HTMLInputElement | HTMLSelectElement>();
		if (request.family === 'postgresql') {
			const field = (caption: string, key: 'comment' | 'owner' | 'options' | 'tablespace', values?: readonly string[]) => { const input = gitInput(document, request[key] ?? '', caption); if (values?.length) { const list = gitPart(document, 'datalist'); list.id = `rb-te-list-${++listCount}`; list.append(...values.map(value => { const option = gitPart(document, 'option'); option.value = value; return option; })); fields.append(list); input.setAttribute('list', list.id); } own.set(key, input); line(caption, input); };
			field('Comment', 'comment');
			if (request.materialized) { field('Options', 'options'); field('Tablespace', 'tablespace', request.lists?.space); }
			else { const check = gitPart(document, 'select', 'rb-dialog-input'); check.setAttribute('aria-label', 'Check Option'); check.append(...checkOptions.map(([value, text]) => { const option = gitPart(document, 'option', '', text); option.value = value; return option; })); check.value = request.checkOption ?? ''; own.set('checkOption', check); line('Check Option', check); }
			field('Owner', 'owner', request.lists?.role);
		}
		const read = () => ({ name: name.value.trim(), ...(request.family === 'postgresql' ? Object.fromEntries([...own].map(([key, control]) => [key, control.value.trim()])) : { definer: definer.value.trim() }), source: source.value }), first = read();
		const statements = statementsPart(host, frame.dialog, { recreate: false, write: settings => actions.preview(read(), settings), done: error => { frame.say(error); frame.accept.disabled = !!error; }, open: text => frame.finish({ console: true, text }) });
		if (!isVirtualView) for (const control of [name, definer, source, ...own.values()]) control.addEventListener(control.matches('select') ? 'change' : 'input', statements.later);
		upper.append(fields, gitPart(document, 'div', 'rb-te-label', caption), source); body.classList.add('rb-te'); body.append(upper, ...isVirtualView ? [] : [statements.node]); frame.dialog.classList.add('rb-te-window');
		if (!isVirtualView) void statements.write();
		return { focus: name, ...finishing(host, frame, { changed: () => request.title === 'Create' || !same(read(), first), apply: () => actions.apply(read(), statements.settings), store }) };
	});
}

export interface TableEditorWorkbench {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	command(id: string, run: (request?: unknown) => unknown): void;
	readonly store?: TableEditorStore;
}
export function connectTableEditor({ dialogs, run, command, store }: TableEditorWorkbench): void {
	const host: GitDialogHost = { root: dialogs.root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: dialogs.focusBack, menu: dialogs.menu, pickFile: async () => undefined, pickFolder: async () => undefined };
	const actions = (id: unknown): TableEditorActions => {
		const ask = async (name: string, model: unknown, settings: StatementSettings, virtual?: VirtualParts) => { const answer = await run(`rocketbrain.db.tree.${name}`, { id, model, settings, ...virtual ? { virtual } : {} }); return (typeof answer === 'object' && answer !== null ? answer : { error: 'The database extension did not answer.' }) as { text?: string; state?: string; error?: string; stays?: boolean }; };
		return { preview: (model, settings) => ask('editorPreview', model, settings), apply: (model, settings, virtual) => ask('editorApply', model, settings, virtual) };
	};
	const opens = <T extends { id?: unknown }>(id: string, show: (request: T) => Promise<TableEditorAnswer | undefined>) => command(id, request => typeof request === 'object' && request !== null && !dialogs.closeDialog ? show(request as T) : undefined);
	opens<TableEditorRequest & { id?: unknown }>('rocketbrain.desktop.tableEditor', request => showTableEditor(host, request, actions(request.id), store));
	opens<ViewEditorRequest & { id?: unknown }>('rocketbrain.desktop.viewEditor', request => showViewEditor(host, request, actions(request.id), store));
}
// END ROCKETBRAIN TABLE EDITOR
