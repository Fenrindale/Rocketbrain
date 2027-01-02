import { createGitTree, gitButton, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DATABASE SERVICES
// The Services tool window of the Database mode as DataGrip 2026.3 shows it (docs/desktop-05880-services.md): data sources, their sessions and the
// consoles and data tabs that use them. The extension sends the rows and does what is asked (src/db/services-window-vscode.js).

type DbsReasons = Partial<Record<'mode' | 'commit' | 'rollback' | 'cancel' | 'rename' | 'close' | 'switch' | 'delete', string>>;
export interface DbsClient { id: string; kind: 'console' | 'file' | 'table'; name: string; note?: string; uri?: string; resultId?: number; time?: string; since?: string }
export interface DbsSession { id: string; sourceId: string; name: string; kind: string; connected: boolean; busy: boolean; manual: boolean; inTransaction: boolean; time?: string; since?: string; off: DbsReasons; clients: DbsClient[] }
export interface DbsSource { id: string; name: string; engine?: string; info: { name: string; value: string }[]; sessions: DbsSession[] }
export interface DbsState { sources: DbsSource[]; front?: string; resultsIn: string; tabPerSession?: boolean; reveal?: { sessionId: string; clientId: string } }
export interface DbsLine { id: string; timestamp: string; finishedAt?: string; status: string; message: string; prompt?: string; sql?: string; connected: boolean }
export interface DbsLines { sessionId: string; clientId?: string; timestamps: boolean; softWrap: boolean; entries: DbsLine[] }
/** The width of the tree, 0 while it is not shown, and where it goes when the user gives it another one by the line beside the results. */
export interface DbsRoom { readonly width: number; keep(width: number): void }
export interface DatabaseServicesHost extends GitDialogHost {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	read(): string | null; write(value: string): void; workspace(): string;
	/** Shows the results view beside the tree, or takes it away. Answers whether it stands there. */
	results(shown: boolean, tree: DbsRoom): boolean;
	/** The window has no row any more. */
	hide(): void;
}
const dbsFlags = ['byService', 'single', 'opened', 'active', 'tree', 'twice'] as const;
type DbsFlag = typeof dbsFlags[number];
export interface DbsStore extends Record<DbsFlag, boolean> { left: number }
export const databaseServicesKey = 'rocketbrain.workbench.databaseServices.v1';
const dbsStored = (raw: string | null): Record<string, Partial<DbsStore>> => { try { const value = JSON.parse(raw ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; } };
export function readDatabaseServices(raw: string | null, workspace: string): DbsStore {
	const saved = dbsStored(raw)[workspace] ?? {}, flag = (name: DbsFlag) => typeof saved[name] === 'boolean' ? saved[name] as boolean : !['byService', 'single'].includes(name);
	return { ...Object.fromEntries(dbsFlags.map(name => [name, flag(name)])) as Record<DbsFlag, boolean>, left: typeof saved.left === 'number' && saved.left >= 120 && saved.left <= 1600 ? saved.left : 390 };
}
export function writeDatabaseServices(raw: string | null, workspace: string, store: DbsStore): string {
	const { [workspace]: before, ...rest } = dbsStored(raw); void before;
	return JSON.stringify({ ...Object.fromEntries(Object.entries(rest).slice(-40)), [workspace]: store });
}

/** What a row stands for. A session with one client is one row, that of the client, while the results stand in this window. */
export interface DbsNode { source?: DbsSource; session?: DbsSession; client?: DbsClient }
const dbsRoot = 'all', dbsSourceKey = (id: string) => `source:${id}`, dbsSessionKey = (id: string) => `session:${id}`, dbsClientKey = (session: string, id: string) => `client:${session}:${id}`;
const dbsIcons = { console: 'terminal', file: 'file-code', table: 'table' } as const, dbsBusyIcon = 'loading codicon-modifier-spin';
const dbsSeconds = (since: string, now: number) => { const all = Math.floor((now - Date.parse(since)) / 1000), minutes = Math.floor(all / 60); return all < 1 ? undefined : minutes ? `${minutes} m ${all % 60} s` : `${all} s`; };
export function databaseServiceRows(state: DbsState, now = Date.now()): GitTreeRow[] {
	const joined = state.resultsIn === 'services', grey = (row: { time?: string; since?: string }) => row.since ? dbsSeconds(row.since, now) : row.time, live = (on: boolean) => on ? ' rb-dbg-live' : '';
	const clientRow = (source: DbsSource, session: DbsSession, client: DbsClient): GitTreeRow => ({ key: dbsClientKey(session.id, client.id), text: client.note ? `${client.name} ${client.note}` : client.name,
		icon: client.since ? dbsBusyIcon : dbsIcons[client.kind] + live(session.connected), detail: grey(client), data: { source, session, client } satisfies DbsNode });
	const sessionRow = (source: DbsSource, session: DbsSession): GitTreeRow => joined && session.clients.length === 1 ? clientRow(source, session, session.clients[0])
		: { key: dbsSessionKey(session.id), text: session.name, icon: session.busy ? dbsBusyIcon : 'plug' + live(session.connected), detail: grey(session), data: { source, session } satisfies DbsNode, rows: session.clients.length ? session.clients.map(client => clientRow(source, session, client)) : undefined };
	const sources = state.sources.map((source): GitTreeRow => ({ key: dbsSourceKey(source.id), text: source.name, icon: 'database', data: { source } satisfies DbsNode, rows: source.sessions.map(session => sessionRow(source, session)) }));
	return sources.length ? [{ key: dbsRoot, text: 'Database', icon: 'folder', data: {} satisfies DbsNode, rows: sources }] : [];
}
const dbsWalk = (rows: readonly GitTreeRow[]): GitTreeRow[] => rows.flatMap(row => [row, ...dbsWalk(row.rows ?? [])]);
const dbsFind = (rows: readonly GitTreeRow[], key: string) => dbsWalk(rows).find(row => row.key === key);
const dbsAbove = (rows: readonly GitTreeRow[], key: string) => dbsWalk(rows).find(row => row.rows?.some(item => item.key === key));

const dbsStamp = (value: string) => { const date = new Date(value), pad = (number: number, size = 2) => String(number).padStart(size, '0'); return Number.isNaN(date.getTime()) ? '' : `[${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}:${pad(date.getMilliseconds(), 3)}] `; };

interface DbsTab { title: string; icon: string; keys: string[] }
export function createDatabaseServicesWindow(host: DatabaseServicesHost) {
	const document = host.root.ownerDocument, view = document.defaultView!, node = gitPart(document, 'div', 'rb-gitw rb-svc rb-dbs'), store = readDatabaseServices(host.read(), host.workspace());
	let place = host.workspace(), state: DbsState = { sources: [], resultsIn: 'databaseOutput' }, all: GitTreeRow[] = [], drawn: GitTreeRow[] = [], tabs: DbsTab[] = [], active: DbsTab | undefined;
	let strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, log: DbsLines | undefined, watched = '', drawing = false, front: string | undefined, known = new Set<string>(), running = new Set<string>(), hadRows = false, isFirst = true, clock: number | undefined, wrap: boolean | undefined, toEnd = true;
	const save = () => host.write(writeDatabaseServices(host.read(), place, store)), fail = (task: Promise<unknown>) => { void task.catch(host.say); };
	const ask = <T,>(action: string, more: object = {}) => host.run<T>('rocketbrain.dbServices.window', { do: action, ...more }), act = (action: string, more: object = {}) => fail(ask(action, more));
	const button = (icon: string, label: string, run: (button: HTMLButtonElement) => void, off?: string) => { const made = gitButton(document, icon, label, run, 'rb-dbg-button'); if (off) { made.disabled = true; made.title = off; } return made; };
	const line = () => gitPart(document, 'span', 'rb-dbg-line-between'), nodes = () => tree.picked().map(row => row.data as DbsNode);
	const toggle = (name: DbsFlag) => { store[name] = !store[name]; save(); draw(); if (name === 'tree' && node.isConnected) (left.hidden ? node : tree.node).focus(); };
	const below = (made: HTMLElement) => { const box = made.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2 }; };

	// What can be done with a row.
	const open = ({ session, client }: DbsNode) => { if (session) act('open', { sessionId: session.id, clientId: client?.id }); };
	const jump = (source: DbsSource | undefined) => { if (source) fail(host.run('rocketbrain.db.files.pickSourceConsole', { profileId: source.id })); };
	const properties = (source: DbsSource | undefined) => { if (source) fail(host.run('rocketbrain.desktop.dataSourcesDialog', { selectedId: source.id })); };
	const deactivate = (source: DbsSource | undefined) => { if (source) act('deactivate', { sourceId: source.id }); };
	const rename = (session: DbsSession) => fail((async () => {
		const name = await gitDialog<string>(host, { title: `Rename Session '${session.name}'`, width: 419 }, (body, frame) => {
			const input = gitInput(document, session.name, 'New name of the session'), check = () => { const value = input.value.trim(); frame.accept.disabled = !value || value === session.name; };
			input.addEventListener('input', check); check(); body.append(gitPart(document, 'div', 'rb-gitd-caption', 'New name of the session:'), input); input.select();
			return { focus: input, read: () => input.value.trim() || undefined };
		});
		if (name) await ask('rename', { sessionId: session.id, name });
	})());
	const remove = (row: DbsNode) => fail((async () => {
		const { source, session, client } = row, loses = (list: readonly DbsSession[]) => list.some(item => item.inTransaction) ? ' Work that is not committed will be rolled back.' : '';
		if (!source || session?.off.delete) return;
		if (!session) { if (await showGitConfirm(host, { title: 'Close Sessions', text: `Close all sessions of '${source.name}'?${loses(source.sessions)}`, ok: 'Close Sessions', cancel: 'Keep Open' })) await ask('closeAll', { sourceId: source.id, isAgreed: true }); return; }
		if (client && session.clients.length > 1) { if (await showGitConfirm(host, { title: 'Detach from Session', text: `Detach '${client.name}' from the session '${session.name}'?`, ok: 'Yes', cancel: 'No' })) await ask('move', { sessionId: session.id, clientId: client.id }); return; }
		if (await showGitConfirm(host, { title: 'Close Session', text: `Close the session '${session.name}'?${loses([session])}`, ok: 'Close Session', cancel: 'Keep Open' })) await ask('close', { sessionId: session.id, isAgreed: true });
	})());
	const when = (reason: string | undefined, run: () => void) => reason ? { why: reason } : { run };
	/** Auto or Manual, and the isolation the next transaction gets. The levels are asked for when the list opens. */
	const mode = (session: DbsSession, point: { x: number; y: number }) => fail((async () => {
		const known = await ask<{ observed?: unknown; current?: string; levels: { level: string; title: string }[] }>('isolation', { sessionId: session.id }), levels = known?.levels ?? [];
		host.menu(point, 'Transaction mode', [{ caption: 'Transaction Mode' }, { title: 'Auto', checked: !session.manual, run: () => act('mode', { sessionId: session.id, auto: true }) }, { title: 'Manual', checked: session.manual, run: () => act('mode', { sessionId: session.id, auto: false }) },
			...levels.length ? [{ caption: 'Transaction Isolation' }, ...levels.map(({ level, title }) => ({ title, checked: level === known?.current, run: () => act('setIsolation', { sessionId: session.id, level, observed: known?.observed }) }))] : []]);
	})());
	const others = ({ source, session }: DbsNode) => (source?.sessions ?? []).filter(item => item !== session && item.connected && item.kind !== 'table' && item.kind !== 'internal').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
	const switchTo = (row: DbsNode, point: { x: number; y: number }) => host.menu(point, 'Sessions', [{ title: 'New Session', run: () => act('move', { sessionId: row.session!.id, clientId: row.client!.id }) }, ...others(row).length ? ['-' as const] : [],
		...others(row).map(item => ({ title: item.name, run: () => act('move', { sessionId: row.session!.id, clientId: row.client!.id, target: item.id }) }))]);

	const tabRows = (rows: readonly GitTreeRow[]): RecordedMenuEntry[] => [{ title: 'Open in New Tab', run: () => openTab(rows) }, { title: 'Open Each in New Tab', run: () => { for (const row of rows.flatMap(each => each.key === dbsRoot ? each.rows ?? [] : [each])) openTab([row]); } },
		...active ? [] : [{ title: 'Open Each Type in New Tab', run: () => openTab(all) }], { title: 'Open in Separate Tool Window', why: 'Rocketbrain keeps all services in one tool window.' }];
	const menu = (rows: readonly GitTreeRow[], point: { x: number; y: number }): RecordedMenuEntry[] => {
		const row = rows[0].data as DbsNode, { source, session, client } = row, last: RecordedMenuEntry[] = tabRows(rows);
		if (!source || rows.length > 1) return last;
		if (!session) return [{ title: 'Jump to Query Console…', key: 'Ctrl+Shift+F10', run: () => jump(source) }, { title: 'Properties', key: 'Ctrl+Alt+Shift+S', run: () => properties(source) }, { title: 'Deactivate', key: 'Ctrl+F2', run: () => deactivate(source) }, '-',
			{ title: 'Close All Sessions', ...when(source.sessions.find(item => item.off.close && item.kind !== 'internal')?.off.close, () => act('closeAll', { sourceId: source.id })) }, '-', ...last, '-', { title: 'Delete…', key: 'Delete', run: () => remove(row) }];
		const { off } = session, id = { sessionId: session.id };
		return [{ title: `Tx Mode (${session.manual ? 'Manual' : 'Auto'})`, ...when(off.mode, () => mode(session, point)) },
			...session.manual || session.inTransaction ? [{ title: 'Commit', key: 'Ctrl+Alt+Shift+Enter', ...when(off.commit, () => act('end', { ...id, how: 'commit' })) }, { title: 'Roll back', ...when(off.rollback, () => act('end', { ...id, how: 'rollback' })) }] : [], '-',
			{ title: 'Cancel Running Statements', key: 'Ctrl+F2', ...when(off.cancel, () => act('cancel', id)) }, '-',
			...client ? [{ title: 'Switch Session', ...when(off.switch ?? (client.uri ? undefined : 'A data tab keeps the session it was opened with.'), () => switchTo(row, point)) }]
				: [{ title: 'Rename Session', key: 'Shift+F6', ...when(off.rename, () => rename(session)) }, { title: 'Close Session', ...when(off.close, () => act('close', id)) }], '-', ...last,
			...off.delete ? [] : ['-' as const, { title: 'Delete…', key: 'Delete', run: () => remove(row) }], ...client ? ['-' as const, { title: 'Jump to Source', key: 'F4', run: () => open(row) }] : []];
	};
	const keys = (event: KeyboardEvent): boolean => {
		const row: DbsNode = nodes()[0] ?? {}, { source, session, client } = row, pressed = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code.replace(/^Key/u, '')}`;
		const id = { sessionId: session?.id }, run: (() => void) | undefined = {
			F4: () => open(row), Delete: () => remove(row), 'Alt+Insert': () => plus.click(), 'Ctrl+Alt+T': () => toggle('byService'), 'Ctrl+Shift+T': () => toggle('tree'), 'Ctrl+Shift+F4': () => { if (active) close(active); },
			'Ctrl+Shift+F10': () => jump(source), 'Ctrl+Alt+Shift+S': () => properties(source), 'Shift+F6': () => { if (session && !client && !session.off.rename) rename(session); },
			'Ctrl+F2': () => { if (session) { if (!session.off.cancel) act('cancel', id); } else deactivate(source); }, 'Ctrl+Alt+Shift+Enter': () => { if (session && !session.off.commit) act('end', { ...id, how: 'commit' }); },
			// The original does nothing for Enter on a console; Escape goes to the editor.
			Enter: client ? () => undefined : undefined as unknown as () => void, Escape: () => fail(host.run('workbench.action.focusActiveEditorGroup')) }[pressed];
		run?.(); return !!run;
	};

	/** Configure Services Tool Window. Only the database sessions are here, and they have no window of their own. */
	const configure = () => fail(gitDialog<true>(host, { title: 'Configure Services Tool Window', width: 609 }, body => {
		body.classList.add('rb-svc-configure'); const both = gitPart(document, 'div', 'rb-svc-configure-both'), middle = gitPart(document, 'div', 'rb-svc-configure-middle');
		const part = (caption: string, row: GitTreeRow) => { const box = gitPart(document, 'div', 'rb-svc-configure-side'), list = createGitTree(document, { label: caption }); list.show([row]); box.append(gitPart(document, 'div', '', `${caption}:`), list.node); return { box, list }; };
		const here = part('Services tool window', { key: 'sessions', text: 'Database Sessions', icon: 'database' }), there = part('Separate tool windows', { key: 'run', text: 'Run/Debug', icon: 'play' });
		for (const title of ['Exclude >', '< Include']) { const made = gitPart(document, 'button', 'rb-dialog-button', title); made.type = 'button'; made.disabled = true; made.title = 'Rocketbrain keeps the database sessions in this window.'; middle.append(made); }
		both.append(here.box, middle, there.box); body.append(both, gitPart(document, 'div', 'rb-svc-configure-note', 'The database sessions always stand in Services. Run and Debug belong to the Java mode.'));
		return { focus: here.list.node, read: () => true as const };
	}));

	// The buttons of the window, those of the chosen row at their left, and the tree.
	const left = gitPart(document, 'div', 'rb-svc-left rb-dbs-left'), side = gitPart(document, 'div', 'rb-dbs-strip'), column = gitPart(document, 'div', 'rb-dbs-column'), bar = gitPart(document, 'div', 'rb-dbg-bar rb-svc-bar'), right = gitPart(document, 'div', 'rb-svc-right rb-dbs-right'), blank = gitPart(document, 'div', 'rb-svc-blank'), closed = new Set<string>();
	side.setAttribute('role', 'toolbar'); side.setAttribute('aria-label', 'Chosen service'); side.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Services'); right.tabIndex = -1;
	const plus = button('add', 'Add Service', made => host.menu(below(made), 'Add Service', [{ title: 'Query Console…', run: () => fail(host.run('rocketbrain.db.files.newConsole')) }, { title: 'Run Configuration…', why: 'Run configurations run in the Java mode.' }])); plus.title = 'Add Service Alt+Insert';
	const eye = button('eye', 'View Options', made => host.menu(below(made), 'View Options', [{ title: 'Group Services by Type', key: 'Ctrl+Alt+T', checked: store.byService, run: () => toggle('byService') }]));
	const fresh = button('empty-window', 'Open in New Tab', made => { const rows = tree.picked(); if (rows.length) openTab(rows); else host.menu(below(made), 'Open in New Tab', [{ caption: 'Choose a row, or drag one to the header' }]); });
	const tree = createGitTree(document, { label: 'Services', many: true, closed, select: (_, user) => { if (drawing) return; drawSide(); content(); if (user && store.single && nodes().length === 1 && nodes()[0].client) single = true; }, key: keys, menu: (rows, point) => host.menu(point, 'Services', menu(rows, point)), open: row => open(row.data as DbsNode) });
	let single = false;
	tree.node.addEventListener('click', event => { if (single && event.button === 0 && !event.ctrlKey && !event.shiftKey) open(nodes()[0] ?? {}); single = false; });
	tree.node.addEventListener('pointerdown', from => {
		if (from.button || !(from.target as HTMLElement).closest('.rb-gitw-row')) return;
		const end = (event: PointerEvent) => { view.removeEventListener('pointerup', end, true); const title = header?.parentElement, over = document.elementFromPoint(event.clientX, event.clientY); if (title && over && title.contains(over) && Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > 6) openTab(tree.picked()); };
		view.addEventListener('pointerup', end, true);
	});
	node.tabIndex = -1; node.addEventListener('keydown', event => { if (!event.defaultPrevented && (event.key === 'Escape' || ['KeyT', 'Insert'].includes(event.code) && (event.altKey || event.shiftKey)) && keys(event)) { event.preventDefault(); event.stopPropagation(); } });
	bar.append(plus, eye, fresh, line(), button('expand-all', 'Expand All', () => tree.setAll(true)), button('collapse-all', 'Collapse All', () => tree.setAll(false)));
	const link = gitPart(document, 'button', 'rb-cov-link', 'Add service'), offer = gitPart(document, 'div', 'rb-svc-blank-row'); link.type = 'button'; link.addEventListener('click', () => plus.click());
	offer.append(link, gitPart(document, 'span', 'rb-svc-key', 'Alt+Insert')); blank.append(gitPart(document, 'div', '', 'No open sessions.'), offer);
	const sash = gitSash(document, true, () => left.offsetWidth, size => { store.left = Math.max(120, Math.round(size)); left.style.width = `${store.left}px`; }, save);
	column.append(bar, blank, tree.node); left.append(side, column); left.style.width = `${store.left}px`; node.append(left, sash, right);
	const drawSide = () => {
		const list = nodes(), { source, session, client } = list.length === 1 ? list[0] : {} as DbsNode; side.hidden = !source;
		if (!source) { side.replaceChildren(); return; }
		if (!session) { side.replaceChildren(button('terminal', 'Jump to Query Console…', () => jump(source)), button('settings', 'Data Sources…', () => properties(source)), button('debug-stop', 'Deactivate', () => deactivate(source))); return; }
		const { off } = session, id = { sessionId: session.id }, label = `Tx: ${session.manual ? 'Manual' : 'Auto'}`, tx = button('arrow-swap', label, made => { const box = made.getBoundingClientRect(); mode(session, { x: box.right + 2, y: box.top }); }, off.mode);
		side.replaceChildren(tx, ...session.manual || session.inTransaction ? [button('check', 'Commit', () => act('end', { ...id, how: 'commit' }), off.commit), button('discard', 'Roll back', () => act('end', { ...id, how: 'rollback' }), off.rollback)] : [], line(), button('debug-stop', 'Cancel Running Statements', () => act('cancel', id), off.cancel),
			...client ? [] : [line(), button('edit', 'Rename Session', () => rename(session), off.rename), button('close', 'Close Session', () => act('close', id), off.close)]);
	};

	// What stands beside the tree.
	const sentence = (text: string) => right.replaceChildren(gitPart(document, 'div', 'rb-dbg-empty rb-dbg-nothing', text));
	const information = (source: DbsSource) => {
		const tab = gitPart(document, 'div', 'rb-dbs-tab', 'Information'), list = gitPart(document, 'dl', 'rb-dbs-info'); tab.setAttribute('role', 'heading');
		for (const { name, value } of source.info) list.append(gitPart(document, 'dt', '', `${name}:`), gitPart(document, 'dd', '', value)); right.replaceChildren(tab, list);
	};
	const output = gitPart(document, 'div', 'rb-dbs-output'), text = gitPart(document, 'ol', 'rb-dbs-log'), empty = gitPart(document, 'div', 'rb-dbg-empty', 'Session output'), tools = gitPart(document, 'div', 'rb-dbs-tools');
	text.tabIndex = 0; text.setAttribute('aria-label', 'Session output'); tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', 'Session output'); output.append(text, empty, tools);
	text.addEventListener('scroll', () => { const isEnd = text.scrollHeight - text.clientHeight - text.scrollTop < 24; if (isEnd !== toEnd) { toEnd = isEnd; drawTools(); } });
	text.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); fail(host.run('workbench.action.focusActiveEditorGroup')); } });
	const wraps = () => wrap ?? log?.softWrap === true;
	const drawTools = () => {
		const session = nodes()[0]?.session, isSession = !!session && !nodes()[0]?.client; tools.hidden = !isSession; if (!isSession) return;
		const pressed = (made: HTMLButtonElement, on: boolean) => { made.setAttribute('aria-pressed', String(on)); return made; }, focus = tools.contains(document.activeElement) ? [...tools.children].indexOf(document.activeElement!) : -1;
		tools.replaceChildren(pressed(button('word-wrap', 'Soft-Wrap', () => { wrap = !wraps(); drawLog(); }), wraps()), pressed(button('arrow-down', 'Scroll to End', () => { toEnd = !toEnd; if (toEnd) text.scrollTop = text.scrollHeight; drawTools(); }), toEnd),
			button('file-pdf', 'Print…', () => fail(host.run('rocketbrain.desktop.print', { name: 'Session output', text: [...text.querySelectorAll('li > div')].map(line => line.textContent ?? '').join('\n') })), log?.entries.length ? undefined : 'There is no output to print.'), button('trash', 'Clear All', () => act('clear', { sessionId: session.id }), log?.entries.length ? undefined : 'There is no output to clear.'));
		if (focus >= 0) (tools.children[focus] as HTMLElement | undefined)?.focus();
	};
	const drawLog = () => {
		const own = log && watched === `${log.sessionId}\n${log.clientId ?? ''}` ? log : undefined, items = document.createDocumentFragment(), stamped = (className: string, time: string | undefined, words: string) => {
			const item = gitPart(document, 'div', className); if (own!.timestamps && time) item.append(gitPart(document, 'span', 'rb-dbs-time', dbsStamp(time))); item.append(words); return item; };
		for (const entry of own?.entries ?? []) {
			const item = gitPart(document, 'li', entry.status === 'error' ? 'rb-dbs-failed' : ''), hanging = `\n${' '.repeat(own!.timestamps ? 28 : 2)}`;
			if (entry.connected) item.append(stamped('', entry.timestamp, 'Connected'));
			if (entry.status === 'note') item.append(stamped('rb-dbs-message', entry.timestamp, entry.message));
			else { item.append(stamped('rb-dbs-sql', entry.timestamp, `${entry.prompt ?? ''}> ${(entry.sql ?? '').replaceAll(/\r?\n/gu, hanging)}`)); if (entry.status !== 'running') item.append(stamped('rb-dbs-message', entry.finishedAt ?? entry.timestamp, entry.message)); }
			items.append(item);
		}
		text.replaceChildren(items); text.classList.toggle('rb-dbs-wrap', wraps()); empty.hidden = !!own?.entries.length; if (toEnd) text.scrollTop = text.scrollHeight; drawTools();
	};
	const watch = (session?: DbsSession, client?: DbsClient) => {
		const next = session ? `${session.id}\n${client?.id ?? ''}` : ''; if (next === watched) return; watched = next; wrap = undefined; toEnd = true;
		act('watch', session ? { sessionId: session.id, clientId: client?.id } : {});
	};
	// The tree is as wide beside the results as beside what this window shows itself.
	const room: DbsRoom = { get width() { return left.hidden ? 0 : store.left; }, keep(width) { if (width < 120 || width > 1600 || width === store.left) return; store.left = width; left.style.width = `${width}px`; save(); } };
	// The workbench draws its headers anew as soon as a view comes or goes, and so attach() is called before the host has answered.
	let placing = false; const stand = (shown: boolean) => { placing = true; try { return host.results(shown, room); } finally { placing = false; } };
	let shownClient = '';
	const content = () => {
		const list = nodes(), row: DbsNode = list.length === 1 ? list[0] : {}, { source, session, client } = row;
		// The results view is the one there is: it stands here for a client, and is only out of sight for the other rows.
		const beside = !!client && !!session && state.resultsIn === 'services' && stand(true); if (!beside) stand(false);
		node.classList.toggle('rb-dbs-beside', beside); right.hidden = beside; if (!beside) shownClient = '';
		if (beside) { watch(); const key = dbsClientKey(session!.id, client!.id); if (key !== shownClient) { shownClient = key; act('show', { sessionId: session!.id, clientId: client!.id }); } return; }
		if (!session) { watch(); if (source) information(source); else sentence('Choose a service to see its details'); return; }
		watch(session, client); if (output.parentElement !== right || right.childElementCount !== 1) right.replaceChildren(output); drawLog();
	};

	// Tabs of the window: rows that left the tree.
	const addTab = (rows: readonly GitTreeRow[]): DbsTab => {
		const { source, session } = rows[0].data as DbsNode, title = rows.length > 1 ? rows.map(row => row.text).join(', ') : session ? `${rows[0].text} [${source!.name}]` : rows[0].text;
		const tab: DbsTab = { title, icon: (rows[0].icon ?? 'database').split(' ')[0], keys: rows.map(row => row.key) }; tabs.push(tab); return tab;
	};
	const openTab = (rows: readonly GitTreeRow[]) => { if (rows.length) choose(addTab(rows)); };
	const choose = (tab: DbsTab | undefined) => { active = tab; tree.clear(); draw(); };
	const close = (tab: DbsTab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); if (active === tab) { active = undefined; draw(tab.keys[0]); } else draw(); };
	const without = (rows: readonly GitTreeRow[], keys: ReadonlySet<string>): GitTreeRow[] => rows.flatMap(row => { if (keys.has(row.key)) return []; const inside = row.rows && without(row.rows, keys); return inside && !inside.length ? [] : [inside ? { ...row, rows: inside } : row]; });
	const step = (by: number) => { const list = [undefined, ...tabs], index = list.indexOf(active); choose(list[(index + by + list.length) % list.length]); };
	const tabMenu = (tab: DbsTab | undefined): RecordedMenuEntry[] => [...tab ? [{ title: 'Close Tab', key: 'Ctrl+Shift+F4', run: () => close(tab) }] : [], { title: 'Close All Tabs', run: () => { tabs = []; choose(undefined); } }, { title: 'Close Other Tabs', ...tabs.some(item => item !== tab) ? { run: () => { tabs = tabs.filter(item => item === tab); choose(tab); } } : {} }, '-',
		{ title: 'Select Next Tab', key: 'Alt+Right', run: () => step(1) }, { title: 'Select Previous Tab', key: 'Alt+Left', run: () => step(-1) }];
	const drawTabs = () => {
		if (!strip) return; strip.hidden = !tabs.length; const isEmpty = !without(all, new Set(tabs.flatMap(tab => tab.keys))).length;
		const one = (title: string, icon: string | undefined, tab: DbsTab | undefined) => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`); item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', title);
			item.append(...icon ? [gitPart(document, 'span', `rb-dbg-tab-icon codicon codicon-${icon}`)] : [], gitPart(document, 'span', 'rb-terminal-tab-label', title)); item.addEventListener('click', () => { if (tab !== active) choose(tab); });
			item.addEventListener('contextmenu', event => { event.preventDefault(); event.stopImmediatePropagation(); host.menu({ x: event.clientX, y: event.clientY }, title, tabMenu(tab)); }, true);
			if (tab) { const shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${title}`); shut.addEventListener('click', event => { event.stopPropagation(); close(tab); }); item.append(shut); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } }); }
			return item;
		};
		strip.replaceChildren(...tabs.length ? [...isEmpty ? [] : [one('All Services', undefined, undefined)], ...tabs.map(tab => one(tab.title, tab.icon, tab))] : []);
	};
	/** The rows of the tab in front, or those no tab has. A tab of a source begins with its sessions. */
	const visible = () => { if (!active) return without(all, new Set(tabs.flatMap(tab => tab.keys))); const own = active.keys.flatMap(key => dbsFind(all, key) ?? []); return own.length === 1 && !(own[0].data as DbsNode).session && own[0].key !== dbsRoot ? own[0].rows ?? [] : own; };
	/** Where a row is now. A console that gets a connection, loses it or goes to another session has another key, and is the same for who chose it. */
	const heir = (key: string, old: readonly GitTreeRow[]): string => {
		if (dbsFind(all, key)) return key; const { session, client } = (dbsFind(old, key)?.data ?? {}) as DbsNode, id = (client ?? session?.clients[0])?.id, found = id === undefined ? undefined : clients().find(item => item.client.id === id); if (!found) return key;
		return !client && dbsFind(all, dbsSessionKey(found.session.id)) ? dbsSessionKey(found.session.id) : found.key;
	};
	const draw = (wanted?: string) => {
		if (host.workspace() !== place) { place = host.workspace(); Object.assign(store, readDatabaseServices(host.read(), place)); left.style.width = `${store.left}px`; tabs = []; active = undefined; closed.clear(); }
		const before = tree.picked().map(row => row.key), old = drawn; all = drawn = databaseServiceRows(state);
		for (const tab of tabs) tab.keys = tab.keys.map(key => heir(key, old)); for (const key of [...closed]) { const now = heir(key, old); if (now !== key) { closed.delete(key); closed.add(now); } }
		const moved = before.map(key => heir(key, old)).find((key, index) => key !== before[index]); if (wanted === undefined && moved !== undefined) wanted = moved;
		tabs = tabs.filter(tab => tab.keys.some(key => dbsFind(all, key))); if (active && !tabs.includes(active)) active = undefined; if (!active && tabs.length && !visible().length) active = tabs[0];
		const rows = visible(); let next = wanted !== undefined && dbsFind(rows, wanted) ? wanted : undefined;
		// A chosen row that went away gives its place to the one above it that is still there, so that the window is never without a choice it had.
		if (!next && before.length && !before.some(key => dbsFind(rows, key))) { for (let up = dbsAbove(old, before[0]); up && !next; up = dbsAbove(old, up.key)) if (dbsFind(rows, up.key)) next = up.key; next ??= rows[0]?.key; }
		if (next) for (let up = dbsAbove(rows, next); up; up = dbsAbove(rows, up.key)) closed.delete(up.key);
		drawing = true; tree.show(rows); if (next) tree.select(next); drawing = false;
		blank.hidden = all.length > 0; tree.node.hidden = !all.length; left.hidden = sash.hidden = !store.tree && all.length > 0; drawSide(); content(); drawTabs();
		const isRunning = state.sources.some(source => source.sessions.some(session => session.since)); if (isRunning && clock === undefined) clock = view.setInterval(() => { if (node.isConnected) drawTimes(); }, 1000); else if (!isRunning && clock !== undefined) { view.clearInterval(clock); clock = undefined; }
	};
	/** Each second only the grey text of what runs changes; the rows and the focus stay. */
	const drawTimes = () => {
		all = databaseServiceRows(state); for (const row of tree.node.querySelectorAll<HTMLElement>('.rb-gitw-row')) {
			const { detail } = dbsFind(all, row.dataset.key!) ?? {}; let part = row.querySelector<HTMLElement>('.rb-gitw-detail'); if (!detail || part?.textContent === detail) continue;
			if (!part) { part = gitPart(document, 'span', 'rb-gitw-detail'); row.querySelector('.rb-gitw-text')!.after(part); } part.textContent = detail; }
	};
	/** Chooses a client wherever it is, in its tab if it has one. */
	const reveal = (key: string) => { const tab = tabs.find(item => item.keys.some(each => { const row = dbsFind(all, each); return row && (row.key === key || !!row.rows && !!dbsFind(row.rows, key)); })); if (tab !== active) { active = tab; tree.clear(); } draw(key); };
	const clients = () => state.sources.flatMap(source => source.sessions.flatMap(session => session.clients.map(client => ({ key: dbsClientKey(session.id, client.id), session, client }))));
	draw();
	return {
		node, draw, toggle, configure, option: (name: string) => store[name as DbsFlag] === true, isEmpty: () => !all.length,
		update(next: DbsState) {
			state = next; const now = clients(), busy = new Set(now.filter(item => item.client.since).map(item => item.key)), added = now.filter(item => !known.has(item.client.id)), started = now.find(item => busy.has(item.key) && !running.has(item.key));
			// What is there when the window comes up was not opened just now.
			const opened = next.front !== undefined && next.front !== front ? now.find(item => item.client.uri === next.front) : undefined, isStart = isFirst, isNew = isStart ? undefined : added[0]; front = next.front; isFirst = false;
			const asked = next.reveal && now.find(item => item.session.id === next.reveal!.sessionId && item.client.id === next.reveal!.clientId);
			const wanted = asked ?? (store.active && started ? started : store.opened && (opened ?? isNew) || undefined);
			known = new Set(now.map(item => item.client.id)); running = busy; all = databaseServiceRows(state);
			if (next.tabPerSession && !isStart) for (const session of new Set(added.map(item => item.session))) if (session.kind !== 'internal' && session.clients.every(client => added.some(item => item.client === client))) { const row = dbsFind(all, dbsSessionKey(session.id)) ?? dbsFind(all, dbsClientKey(session.id, session.clients[0].id)); if (row) addTab([row]); }
			if (wanted) reveal(wanted.key); else draw();
			// The window goes with its last row, unless that comes back at once, as when a session gives way to another.
			if (hadRows && !all.length) view.setTimeout(() => { if (!all.length && node.isConnected) host.hide(); }, 300); hadRows = all.length > 0;
		},
		lines(next: DbsLines) { log = next; if (output.isConnected) drawLog(); },
		focus() { (left.hidden ? right.hidden ? node : output.isConnected ? text : right : all.length ? tree.node : link).focus(); if (!tree.picked().length && all.length) { tree.select(visible()[0].key); drawSide(); content(); } },
		attach(box: HTMLElement | undefined) {
			if (!box || placing) return; if (node.parentElement !== box) { box.classList.add('rb-gitw-body'); box.append(node); draw(); return; }
			// The results view may have come to this window, or left it, since the row was chosen.
			const isBeside = node.classList.contains('rb-dbs-beside'), isMeant = state.resultsIn === 'services' && nodes().length === 1 && !!nodes()[0].client; if (stand(isBeside) !== isBeside || isMeant !== isBeside) content();
		},
		/** The results are asked for without a client: that of the editor in front, or the first one. */
		client() { if (nodes()[0]?.client) return; const list = clients(), next = (state.front === undefined ? undefined : list.find(item => item.client.uri === state.front)) ?? list[0]; if (next) reveal(next.key); },
		header(made: HTMLButtonElement, shown: boolean) {
			const title = made.parentElement; if (!shown || !title) { if (header === made) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs rb-dbg-run-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Services'); }
			header = made; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { if (clock !== undefined) view.clearInterval(clock); strip?.remove(); node.remove(); },
	};
}

/** The views of the tool window as Code OSS has them: a split with one pane for each. */
export interface PanesBeside {
	isVisible?(): boolean;
	panes?: readonly { id: string; element?: HTMLElement; headerVisible?: boolean; isVisible?(): boolean; setVisible?(visible: boolean): void; focus?(): void }[];
	paneview?: { orientation?: number; splitview?: { isViewVisible(index: number): boolean; setViewVisible(index: number, visible: boolean): void; getViewSize(index: number): number; resizeView(index: number, size: number): void } };
}
const placed = new WeakSet<object>();
/** Gives a view its room beside the tree, or takes it away. Answers whether it is there now. */
export function placeBeside(container: PanesBeside | null | undefined, id: string, shown: boolean, tree: DbsRoom): boolean {
	const panes = container?.panes ?? [], index = panes.findIndex(pane => pane.id === id), split = container?.paneview?.splitview; if (index < 0 || !split) return false;
	const pane = panes[index], isPair = panes.length === 2, wasShown = split.isViewVisible(index), at = 1 - index, isRow = container!.paneview!.orientation === 1 /* Orientation.HORIZONTAL */;
	const total = () => panes.reduce((sum, _, each) => sum + split.getViewSize(each), 0), isAlone = isPair && shown && !tree.width;
	// Tree and results are one window: only that has a header.
	if (isPair) for (const one of panes) if (one.headerVisible) one.headerVisible = false;
	if (isPair && isRow && wasShown && placed.has(split) && split.isViewVisible(at)) tree.keep(Math.round(split.getViewSize(at)));
	if (isPair && !isAlone && !split.isViewVisible(at)) { split.setViewVisible(at, true); placed.delete(split); }
	if (wasShown !== shown) { split.setViewVisible(index, shown); if (isRow) placed.delete(split); }
	if (isAlone) {
		const own = panes[at].element, had = own?.contains(own.ownerDocument.activeElement); if (split.isViewVisible(at)) { split.setViewVisible(at, false); if (had) pane.focus?.(); }
	} else if (isPair && shown && !placed.has(split) && total() > 0) {
		// Code OSS gives a view that had no room before the least it can have, and the tree all the rest.
		split.resizeView(at, isRow ? tree.width : Math.round(total() * 0.4)); placed.add(split);
	}
	// A webview lies over the window, not in its pane: one without room would still cover the tree. Code OSS hides it with its pane and keeps what is in it.
	const isSeen = shown && container!.isVisible?.() !== false; if (pane.isVisible?.() !== isSeen) pane.setVisible?.(isSeen);
	return shown;
}
export interface DatabaseServicesWorkbench extends DatabaseServicesHost {
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	/** The body of the view that the window is drawn over. */
	pane(): HTMLElement | undefined;
}
export function connectDatabaseServices(workbench: DatabaseServicesWorkbench) {
	const window = createDatabaseServicesWindow(workbench);
	const drops = [workbench.command('rocketbrain.desktop.dbServices.update', state => window.update(state as DbsState)), workbench.command('rocketbrain.desktop.dbServices.lines', lines => window.lines(lines as DbsLines))];
	return {
		option: window.option, focus: () => window.focus(), client: () => window.client(),
		/** A row of the header menu, by the last word of its command. */
		choose(name: string) { if (name === 'configure') window.configure(); else if ((dbsFlags as readonly string[]).includes(name)) window.toggle(name as DbsFlag); },
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { window.header(button, shown); if (shown) window.attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const drop of drops) drop.dispose(); window.dispose(); },
	};
}
// END ROCKETBRAIN DATABASE SERVICES
