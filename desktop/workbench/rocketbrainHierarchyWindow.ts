import { createGitTree, gitButton, gitDialog, gitField, gitInput, gitPart, gitStatusColor } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { intellijContextMenuSpec } from './rocketbrainTitlebarMenu.js';
import type { MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN HIERARCHY WINDOW
// The Hierarchy tool window as IntelliJ IDEA 2026.3 shows it (docs/desktop-03190-hierarchy.md): the types around a type, the callers
// and callees of a member, and the types that share a method. src/java/hierarchy-vscode.js knows the rows and gives them a level at a time.

type HierarchyKind = 'type' | 'call' | 'method';
type HierarchyView = 'class' | 'supertypes' | 'subtypes' | 'callers' | 'callees' | 'method';
export interface HierarchyRow {
	key: string; kind: string; name: string; container: string; usages?: number; mark?: '+' | '-' | '!' | ''; isBase?: boolean; isLocal?: boolean;
	// Who can see it, and the file of an element of the project.
	visibility?: string; isStatic?: boolean; isFinal?: boolean; isException?: boolean; uri?: string;
	// more: rows may stand below that were not asked for yet. note: a line of text instead of an element.
	rows?: HierarchyRow[]; more?: boolean; note?: string;
}
export interface HierarchyStart { id: number; kind: HierarchyKind; name: string; view: HierarchyView }
export interface HierarchyWorkbench {
	readonly root: HTMLElement; readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack'>;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	pane(): HTMLElement | undefined;
	say(error: unknown): void; show(): Promise<unknown>; hide(): void; editor(): void; folder(): string;
	read(key: string): string | null; write(key: string, value: string): void;
	/** What Git says of a file: ? for one it doesn't know, A, M or nothing. */
	gitState?(uri: string): string;
	/** The context keys as they are for the row of a file in Project. */
	rowKeys?(uri: string): (key: string) => unknown;
	/** The address of a file as the commands take it. */
	resource(uri: string): unknown;
}

const hierarchyStorageKey = 'rocketbrain.workbench.hierarchyWindow.v1', mostOpened = 300;
const hierarchyScopes = [['production', 'Production'], ['tests', 'Tests'], ['all', 'All'], ['class', 'This Class'], ['module', 'This Module']] as const;
const hierarchyViews: Record<Exclude<HierarchyView, 'method'>, [icon: string, label: string]> = {
	class: ['type-hierarchy', 'Class Hierarchy'], supertypes: ['type-hierarchy-super', 'Supertypes Hierarchy'], subtypes: ['type-hierarchy-sub', 'Subtypes Hierarchy'],
	callers: ['call-incoming', 'Caller Methods Hierarchy'], callees: ['call-outgoing', 'Callee Methods Hierarchy'],
};
const hierarchyIcons: Record<string, [icon: string, color: string]> = {
	class: ['symbol-class', 'class'], abstract: ['symbol-class', 'class'], record: ['symbol-class', 'class'], anonymous: ['symbol-class', 'class'], interface: ['symbol-interface', 'interface'], annotation: ['symbol-interface', 'interface'],
	enum: ['symbol-enum', 'enumerator'], method: ['symbol-method', 'method'], constructor: ['symbol-method', 'method'] as [string, string], field: ['symbol-field', 'field'], constant: ['symbol-enum-member', 'enumeratorMember'],
};
/**
 * The rows of a submenu as the menu of a Java file in Project has them. What doesn't fit the state of the file is off or left out; without a file
 * every row is off.
 */
export function projectMenuRows(title: string, uri: string | undefined, host: { run(command: string, ...args: unknown[]): Promise<unknown>; say(error: unknown): void; resource(uri: string): unknown; rowKeys?(uri: string): (key: string) => unknown }): RecordedMenuEntry[] {
	const spec = intellijContextMenuSpec.find(item => item.place === 'project-file')?.items.find(row => row !== '-' && row.t === title), item = uri === undefined ? undefined : { resourceUri: host.resource(uri) }, keys = uri === undefined ? undefined : host.rowKeys?.(uri);
	const isTrue = (term: string): boolean => {
		const view = /^(!?)\(?viewItem =~ \/(.+)\/\)?$/u.exec(term); if (view) return new RegExp(view[2], 'u').test('rocketbrain.project.file.java.source') !== !!view[1];
		const [, name, sign, value] = /^(\S+?)(?: (==|!=) (\S+))?$/u.exec(term) ?? [], now = keys!(name ?? ''); return name === 'resourceScheme' || (!sign ? !!now : (String(now ?? '') === value) === (sign === '=='));
	};
	const holds = (rule: string | undefined) => !rule || !keys || rule.split(' || ').some(part => part.split(' && ').every(isTrue));
	const entries = (rows: readonly MainMenuSpecRow[]): RecordedMenuEntry[] => rows.filter(row => row === '-' || holds(row.w)).filter((row, index, all) => row !== '-' || index > 0 && index < all.length - 1 && all[index - 1] !== '-').map(row => {
		if (row === '-') return '-'; const { c: command, a: first } = row;
		return { title: row.t, ...row.k ? { key: row.k } : {}, ...row.s ? { rows: entries(row.s) } : command && item && holds(row.e) ? { run: () => void host.run(command, ...first === undefined ? [item] : [first, command === 'rocketbrain.desktop.git' ? item.resourceUri : item]).catch(host.say) } : {} };
	});
	return spec && spec !== '-' ? entries(spec.s ?? []) : [];
}
export const hierarchyTitle = (view: HierarchyView, name: string) => ({ class: `Class ${name}`, supertypes: `Supertypes of ${name}`, subtypes: `Subtypes of ${name}`, callers: `Callers of ${name}`, callees: `Callees of ${name}`, method: `Method ${name}` })[view];
const hierarchyException: [icon: string, color: string] = ['symbol-event', 'class'];
const usagesOf = (row: HierarchyRow) => (row.usages ?? 1) > 1 ? ` (${row.usages} usages)` : '';
export const hierarchyText = (row: HierarchyRow) => row.note ?? `${row.name}${usagesOf(row)}${row.container ? ` (${row.container})` : ''}`;
const isDefined = (row: HierarchyRow): boolean => row.mark !== '-' || (row.rows ?? []).some(isDefined);

/** The rows as the tree draws them: in order, and without the types that the filter leaves out. */
export function hierarchyRows(rows: readonly HierarchyRow[], options: { sorted: boolean; filter: boolean }, colorOf: (row: HierarchyRow) => string | undefined = () => undefined): GitTreeRow[] {
	const list = options.filter ? rows.filter(isDefined) : [...rows];
	if (options.sorted) list.sort((a, b) => hierarchyText(a).localeCompare(hierarchyText(b)));
	return list.map((row): GitTreeRow => {
		if (row.note !== undefined) return { key: row.key, text: row.note, data: row, className: 'rb-hw-note' };
		const [icon, color] = row.isException && /^(?:class|abstract)$/u.test(row.kind) ? hierarchyException : hierarchyIcons[row.kind] ?? hierarchyIcons.class, look = `${row.kind === 'abstract' ? ' rb-sw-abstract' : ''}${row.isStatic ? ' rb-sw-static' : ''}${row.isFinal && row.kind !== 'record' ? ' rb-sw-final' : ''}`, mark = { '+': ' rb-hw-defined', '-': ' rb-hw-inherited', '!': ' rb-hw-missing', '': '' }[row.mark ?? ''];
		return { key: row.key, text: hierarchyText(row), icon, color: `var(--vscode-symbolIcon-${color}Foreground)`, data: row, className: `rb-hw-row${row.isBase ? ' rb-hw-base' : ''}${mark}${look}`, ...row.visibility ? { badge: row.visibility } : {},
			pieces: [{ text: row.name, color: colorOf(row) }, { text: `${usagesOf(row)}${row.container ? ` (${row.container})` : ''}`, className: 'rb-hw-place' }], rows: row.rows ? hierarchyRows(row.rows, options, colorOf) : row.more ? [] : undefined };
	});
}
/** What the window writes into a file: the rows that can be seen below the first one, four blanks for each level. */
export function hierarchyExport(rows: readonly GitTreeRow[], closed: ReadonlySet<string>): string {
	const lines: string[] = [], walk = (list: readonly GitTreeRow[], level: number) => { for (const row of list) { lines.push(' '.repeat(4 * level) + row.text); if (row.rows && !closed.has(row.key)) walk(row.rows, level + 1); } };
	walk(rows[0]?.rows ?? [], 0);
	return lines.join('\n');
}

/** The window with the text of the rows, before they are written into a file. */
export function showHierarchyExport(host: GitDialogHost, request: { path: string; text: string; browse(path: string): Promise<string | undefined>; copy(text: string): void }): Promise<{ path: string; text: string } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Export Preview', width: 740, height: 545, ok: 'Save' }, (body, frame) => {
		const path = gitInput(document, request.path, 'Export to file'), box = gitPart(document, 'div', 'rb-gitd-browse'), text = gitPart(document, 'textarea', 'rb-dialog-input rb-hw-export');
		text.value = request.text; text.spellcheck = false; text.setAttribute('aria-label', 'Text to export');
		box.append(path, gitButton(document, 'folder', 'Browse', () => void request.browse(path.value).then(value => { if (value) { path.value = value; check(); } })));
		const copy = gitPart(document, 'button', 'rb-dialog-button', 'Copy'), check = () => { frame.accept.disabled = !path.value.trim(); };
		copy.type = 'button'; copy.addEventListener('click', () => { request.copy(text.value); frame.finish(); });
		path.addEventListener('input', check); frame.accept.after(copy); body.classList.add('rb-hw-export-body'); body.append(gitField(document, 'Export to file:', box), text); check();
		return { focus: path, read: () => ({ path: path.value.trim(), text: text.value }) };
	});
}

export function createHierarchyWindow(host: HierarchyWorkbench) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-hw'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'The hierarchy of a type or of a method appears here.');
	const { dialogs: own } = host, dialogs: GitDialogHost = { root: own.root, get closeDialog() { return own.closeDialog; }, set closeDialog(value) { own.closeDialog = value; }, focusBack: own.focusBack && (previous => own.focusBack!(previous)), menu: () => undefined, pickFile: async () => undefined, pickFolder: async () => undefined };
	const saved = (() => { try { const value = JSON.parse(host.read(hierarchyStorageKey) ?? '{}'); return value && typeof value === 'object' ? value as Record<string, unknown> : {}; } catch { return {}; } })();
	const options = { sorted: saved.sorted === true, filter: saved.filter === true, single: saved.single === true, scope: hierarchyScopes.some(([id]) => id === saved.scope) ? saved.scope as string : 'all', path: typeof saved.path === 'string' ? saved.path : '' };
	const save = () => host.write(hierarchyStorageKey, JSON.stringify(options));
	// turn: counts the trees of a tab, so that an answer for an earlier one is left aside.
	interface Tab { start: HierarchyStart; view: HierarchyView; pinned: boolean; rows: HierarchyRow[]; closed: Set<string>; picked: string; turn: number; state: 'loading' | 'ready' | 'failed' }
	let tabs: Tab[] = [], active: Tab | undefined, strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, wantsFocus = false;
	const closed = new Set<string>(), shown = () => active ? hierarchyRows(active.rows, { sorted: options.sorted, filter: options.filter && active.view === 'method' }, row => { const state = row.uri && host.gitState?.(row.uri); return state ? gitStatusColor(state) ?? 'var(--vscode-gitDecoration-untrackedResourceForeground)' : undefined; }) : [];
	const elements = (rows: readonly HierarchyRow[]): HierarchyRow[] => rows.flatMap(row => [row, ...elements(row.rows ?? [])]);
	const elementOf = (key: string | undefined) => active && elements(active.rows).find(row => row.key === key && row.note === undefined);
	const picked = () => elementOf(tree.picked()[0]?.key);

	// Below a row: asked for once, then kept.
	const loading = new Map<HierarchyRow, Promise<void>>();
	const load = (tab: Tab, row: HierarchyRow): Promise<void> => {
		if (!row.more) return Promise.resolve();
		const known = loading.get(row); if (known) return known;
		const { turn } = tab, work = host.run<HierarchyRow[]>('rocketbrain.java.hierarchy.rows', { id: tab.start.id, view: tab.view, scope: options.scope, key: row.key }).then(list => {
			if (tab.turn !== turn) return;
			row.more = false; row.rows = list?.length ? list : undefined;
			for (const item of list ?? []) if (item.more) (tab === active ? closed : tab.closed).add(item.key);
		}).finally(() => loading.delete(row));
		loading.set(row, work);
		return work;
	};
	// A row without rows below it gets no arrow. The answer is known only for the project's own code: a library can be called from thousands of places.
	const look = async (tab: Tab, rows: readonly HierarchyRow[]) => {
		const { turn } = tab, waiting = rows.filter(row => row.more && (row.isLocal || tab.view === 'supertypes')).slice(0, mostOpened), work = async () => {
			for (let row = waiting.shift(); row && tab.turn === turn && tabs.includes(tab); row = waiting.shift()) {
				await load(tab, row).catch(() => undefined);
				if (tab === active && tab.turn === turn) draw();
			}
		};
		await Promise.all([work(), work(), work()]);
	};
	/** Opens a row. One that stands alone below it is opened, too. */
	const opened = async (tab: Tab, row: HierarchyRow) => {
		const { turn } = tab;
		for (let at: HierarchyRow | undefined = row, steps = 0; at && steps < 30; steps++) {
			if (at.more) { const wait: HierarchyRow = { key: `${at.key}:wait`, kind: '', name: '', container: '', note: 'loading…' }; at.rows = [wait]; draw(); await load(tab, at).catch(error => { if (tab.turn !== turn) return; at!.more = false; at!.rows = [{ ...wait, note: messageOf(error) }]; }); }
			if (tab.turn !== turn || tab !== active) return;
			const list: HierarchyRow[] | undefined = at.rows, only: HierarchyRow | undefined = list?.length === 1 && list[0].note === undefined ? list[0] : undefined;
			draw(); void look(tab, list ?? []);
			if (!only?.isLocal) return;
			await load(tab, only).catch(() => undefined); if (tab.turn !== turn || tab !== active) return; if (!only.rows) { draw(); return; }
			closed.delete(only.key); at = only;
		}
	};
	const messageOf = (error: unknown) => String((error as Error)?.message ?? error);

	const jump = (focus = true, beside = false) => { const row = picked(); if (active && row) void host.run('rocketbrain.java.hierarchy.open', { id: active.start.id, key: row.key, focus, beside, callers: active.view === 'callers' && !row.isBase }).catch(host.say); };
	const base = (row = picked()) => { if (active && row && !row.isBase) void host.run('rocketbrain.java.hierarchy.base', { id: active.start.id, key: row.key }).catch(host.say); };
	const usages = async () => { if (!active || !picked()) return; const at = picked()!; await host.run('rocketbrain.java.hierarchy.open', { id: active.start.id, key: at.key, focus: true }); await host.run('rocketbrain.java.findUsages'); };
	const change = (to: HierarchyView) => { if (active && active.view !== to) { active.view = to; void fill(active); press(); drawTabs(); } };
	const isInterface = () => active?.start.kind === 'type' && active.start.view === 'subtypes';
	/** The refactorings of Project, as the editor does them: it goes to the element first. */
	const refactorings = (row: HierarchyRow | undefined): RecordedMenuEntry[] => {
		const list = (place: string) => { const found = intellijContextMenuSpec.find(item => item.place === place)?.items.find(item => item !== '-' && item.t === 'Refactor'); return found && found !== '-' ? found.s ?? [] : []; };
		const commands = new Map(list('editor').flatMap(item => item !== '-' && item.c ? [[item.t, item.c] as const] : [])), isType = active?.start.kind !== 'call', move = commands.get('Move Members…'), inline = commands.get('Inline Variable');
		return list('project-file').flatMap((item): RecordedMenuEntry[] => {
			if (item === '-') return ['-']; if (/^(?:Rename File|Move File|Copy File)…$/u.test(item.t) || !isType && item.t === 'Copy Class…') return [];
			const isMove = item.t === 'Move Class…', command = isMove ? move : item.t === 'Inline…' ? inline : commands.get(item.t), { id } = active!.start;
			return [{ title: isMove && !isType ? 'Move Members…' : item.t, ...item.k ? { key: item.k } : {}, ...row?.isLocal && command ? { run: () => void host.run('rocketbrain.java.hierarchy.open', { id, key: row.key, focus: true }).then(() => host.run(command)).catch(host.say) } : {} }];
		});
	};
	const menuOf = (row: HierarchyRow | undefined): RecordedMenuEntry[] => {
		const uri = row?.isLocal ? row.uri : undefined, part = (title: string): RecordedMenuEntry => ({ title, rows: projectMenuRows(title, uri, host) });
		const file = (title: string, name: string, key?: string): RecordedMenuEntry => ({ title, ...key ? { key } : {}, ...uri ? { run: () => void host.run(`rocketbrain.project.${name}`, { resourceUri: host.resource(uri) }).catch(host.say) } : {} });
		const kind = active!.start.kind, off = !row, run = (action: () => void) => off ? {} : { run: action }, own = !off && !row!.isBase ? { run: () => base(row) } : {};
		const views: RecordedMenuEntry[] = kind !== 'type' ? [] : [...(['class', 'subtypes', 'supertypes'] as const).map((item): RecordedMenuEntry => ({ title: hierarchyViews[item][1], ...item === 'class' && isInterface() ? {} : { run: () => change(item) } })), '-'];
		return [kind === 'type' ? { title: 'Base on This Class', key: 'Ctrl+H', ...own } : kind === 'call' ? { title: 'Base on This Method', key: 'Ctrl+Alt+H', ...own } : { title: 'Base on This Method', key: 'Ctrl+Shift+H', ...own },
			...views, { title: 'Jump to Source', key: 'F4', ...run(() => jump()) }, '-', { title: 'Find Usages', key: 'Alt+F7', ...run(() => void usages().catch(host.say)) }, { title: 'Refactor', rows: refactorings(row) }, '-',
			{ title: 'Open in Right Split', key: 'Shift+Enter', ...run(() => jump(true, true)) }, part('Open In'), '-', file('Reformat Code', 'reformatCode', 'Ctrl+Alt+L'), file('Optimize Imports', 'optimizeImports', 'Ctrl+Alt+O'), file('Delete…', 'delete', 'Delete'), '-',
			part('Local History'), part('Git'), '-', file('Compare With…', 'compareWith', 'Ctrl+D'), file('Compare File with Editor', 'compareFileWithEditor'), ...kind === 'type' ? [part('Diagrams')] : []];
	};
	const keyed = (event: KeyboardEvent) => {
		const name = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.key.length === 1 ? event.key.toUpperCase() : event.key}`;
		if (name === 'Escape') host.editor(); else if (name === 'Enter' || name === 'F4') jump(); else if (name === 'Shift+Enter') jump(true, true); else if (name === 'Alt+F7') void usages().catch(host.say);
		else if (name === { type: 'Ctrl+H', call: 'Ctrl+Alt+H', method: 'Ctrl+Shift+H' }[active?.start.kind ?? 'type']) base();
		else {
			// The other keys that the menu names.
			if (!/^(?:(?:Ctrl|Alt|Shift)\+.+|F\d+|Delete)$/u.test(name) || !picked()?.isLocal) return false;
			const find = (rows: readonly RecordedMenuEntry[]): (() => void) | undefined => { const list = rows.filter(row => row !== '-' && 'title' in row), own = list.find(row => row.key === name && row.run)?.run; if (own) return own; for (const row of list) { const below = row.rows && find(row.rows); if (below) return below; } return undefined; };
			const run = find(menuOf(picked())); if (!run) return false; run();
		}
		return true;
	};
	const tree = createGitTree(document, { label: 'Hierarchy', closed, openAny: true, key: keyed, open: () => jump(), menu: ([row], point) => { if (active) host.menu(point, 'Hierarchy', menuOf(elementOf(row?.key))); },
		select: ([row], user) => { if (active && row) active.picked = row.key; if (user && options.single && row) jump(false); },
		opened: row => { const own = elementOf(row.key); if (active && own) void opened(active, own); },
		load: async row => { const tab = active, own = elementOf(row.key); if (tab && own) await opened(tab, own); return shown().length ? found(shown(), row.key)?.rows : undefined; } });
	const found = (rows: readonly GitTreeRow[], key: string): GitTreeRow | undefined => { for (const row of rows) { const at = row.key === key ? row : found(row.rows ?? [], key); if (at) return at; } return undefined; };

	const bar = gitPart(document, 'div', 'rb-hw-bar'), legend = gitPart(document, 'div', 'rb-hw-legend'), content = gitPart(document, 'div', 'rb-hw-tab');
	// A press on the bar leaves the focus in the tree, so that the keys still belong to it.
	bar.addEventListener('mousedown', event => { event.preventDefault(); if (active) tree.node.focus({ preventScroll: true }); });
	bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Hierarchy');
	const viewButtons = (Object.keys(hierarchyViews) as Exclude<HierarchyView, 'method'>[]).map(item => [item, gitButton(document, hierarchyViews[item][0], hierarchyViews[item][1], () => change(item))] as const);
	const toggle = (name: 'sorted' | 'filter' | 'single') => { options[name] = !options[name]; save(); press(); if (name === 'filter' && options.filter) void wholeMethod(); draw(); };
	const sorted = gitButton(document, 'sort-precedence', 'Alphabetically', () => toggle('sorted')), filter = gitButton(document, 'filter', 'Hide Types That Do Not Declare the Method', () => toggle('filter'));
	const scope = gitPart(document, 'button', 'rb-hw-scope'), scopeName = gitPart(document, 'span'), single = gitButton(document, 'go-to-file', 'Navigate with Single Click', () => toggle('single'));
	scope.type = 'button'; scope.append(scopeName, gitPart(document, 'span', 'codicon codicon-chevron-down')); scope.setAttribute('aria-haspopup', 'menu');
	const chooseScope = () => { const at = scope.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Scope', [...hierarchyScopes.map(([id, title]): RecordedMenuEntry => ({ title, checked: options.scope === id, run: () => { options.scope = id; save(); press(); if (active) void fill(active); } })), { title: 'Configure…', run: () => void host.run('rocketbrain.desktop.settingsDialog', { page: 'file-scopes', alone: true }).catch(host.say) }]); };
	scope.addEventListener('click', chooseScope);
	const label = gitPart(document, 'span', 'rb-hw-label', 'Scope:'), pin = gitButton(document, 'pin', 'Pin Tab', () => { if (active) { active.pinned = !active.pinned; press(); drawTabs(); } });
	const expand = async () => {
		const tab = active; if (!tab) return; const { turn } = tab; let count = 0;
		// Level by level, the project's own code only: what calls a library method has no end.
		for (let level = tab.rows; level.length && count < mostOpened;) {
			const next: HierarchyRow[] = [];
			for (const row of level) { if (row.more && row.isLocal && count++ < mostOpened) await load(tab, row).catch(() => undefined); if (tab.turn !== turn || tab !== active) return; if (row.rows) { closed.delete(row.key); next.push(...row.rows); } }
			level = next; draw();
		}
	};
	const collapse = () => { for (const row of elements(active?.rows ?? [])) if (row.rows || row.more) closed.add(row.key); const top = active?.rows[0]; if (top) closed.delete(top.key); draw(); if (top && !tree.picked().length) tree.select(top.key); };
	const exporting = async () => {
		if (!active) return; const text = hierarchyExport(shown(), closed), copy = (value: string) => void host.run('rocketbrain.java.hierarchy.copy', value).catch(host.say);
		const answer = await showHierarchyExport(dialogs, { path: options.path || `${host.folder()}hierarchy.txt`, text, copy, browse: path => host.run<string>('rocketbrain.java.hierarchy.browse', path) });
		if (answer) { options.path = answer.path; save(); await host.run('rocketbrain.java.hierarchy.save', answer); }
	};
	bar.append(...viewButtons.map(([, button]) => button), sorted, filter, label, scope, gitButton(document, 'refresh', 'Refresh', () => { if (active) void fill(active); }), single, gitButton(document, 'expand-all', 'Expand All', () => void expand()),
		gitButton(document, 'collapse-all', 'Collapse All', collapse), pin, gitButton(document, 'link-external', 'Export to Text File', () => void exporting().catch(host.say)), gitButton(document, 'close', 'Close', () => { if (active) close(active); }));
	legend.append(...([['defined', 'The method is declared in the type'], ['inherited', 'The method comes from a type above'], ['missing', 'The type has to declare the method: it is not abstract']] as const).map(([mark, text]) => { const line = gitPart(document, 'div', `rb-hw-${mark}`); line.append(gitPart(document, 'span', 'rb-gitw-icon'), gitPart(document, 'span', '', text)); return line; }));
	content.append(bar, tree.node, legend);

	/** The filter keeps a type that stands above one with the method, so all of them have to be known. */
	const wholeMethod = async () => { const tab = active; if (tab?.view !== 'method') return; const { turn } = tab; for (let level = tab.rows, count = 0; level.length && count < mostOpened;) { const next: HierarchyRow[] = []; for (const row of level) { if (row.more && count++ < mostOpened) await load(tab, row).catch(() => undefined); if (tab.turn !== turn) return; next.push(...row.rows ?? []); } level = next; } if (tab === active) draw(); };
	const press = () => {
		for (const [item, button] of viewButtons) { button.hidden = (active?.start.kind === 'type') !== ['class', 'supertypes', 'subtypes'].includes(item) || active?.start.kind === 'method'; button.setAttribute('aria-pressed', String(active?.view === item)); button.disabled = item === 'class' && isInterface(); }
		filter.hidden = legend.hidden = active?.start.kind !== 'method'; sorted.setAttribute('aria-pressed', String(options.sorted)); filter.setAttribute('aria-pressed', String(options.filter)); single.setAttribute('aria-pressed', String(options.single)); pin.setAttribute('aria-pressed', String(!!active?.pinned));
		scopeName.textContent = hierarchyScopes.find(([id]) => id === options.scope)![1]; scope.setAttribute('aria-label', `Scope: ${scopeName.textContent}`);
	};
	const draw = () => {
		if (!active) return; const key = active.picked; tree.show(shown());
		if (key && tree.picked()[0]?.key !== key && tree.rows().some(row => row.key === key)) tree.select(key);
	};
	/** Reads the tree of a tab again. */
	const fill = async (tab: Tab) => {
		const turn = ++tab.turn, own = tab === active ? closed : tab.closed, note = (text: string): HierarchyRow[] => [{ key: 'note', kind: '', name: '', container: '', note: text }];
		tab.state = 'loading'; tab.rows = note('loading…'); tab.picked = ''; own.clear(); if (tab === active) { tree.clear(); draw(); }
		try {
			const top = await host.run<HierarchyRow>('rocketbrain.java.hierarchy.tree', { id: tab.start.id, view: tab.view, scope: options.scope });
			if (tab.turn !== turn) return; if (!top) throw Error('There is no hierarchy to show.');
			tab.state = 'ready'; tab.rows = [top]; const all = elements([top]), origin = all.find(row => row.isBase) ?? top, kept = tab === active ? closed : tab.closed;
			for (const row of all) { if (row.rows && !row.rows.length) row.rows = undefined; if (row.more) kept.add(row.key); }
			tab.picked = origin.key; if (tab !== active) return;
			draw(); if (options.filter) void wholeMethod();
			const children = origin.rows ?? []; void look(tab, children); if (children.length === 1 && children[0].isLocal && children[0].more) { const only = children[0]; await load(tab, only).catch(() => undefined); if (tab.turn !== turn || tab !== active) return; if (only.rows) { closed.delete(only.key); await opened(tab, only); } draw(); }
		} catch (error) { if (tab.turn === turn) { tab.state = 'failed'; tab.rows = note(messageOf(error)); if (tab === active) draw(); } }
	};
	const focus = () => { if (node.isConnected && active) { wantsFocus = false; tree.node.focus(); } else wantsFocus = true; };

	const select = (tab: Tab | undefined) => {
		if (active) active.closed = new Set(closed); active = tab; closed.clear(); for (const key of tab?.closed ?? []) closed.add(key);
		node.replaceChildren(tab ? content : blank); if (tab) { tree.clear(); press(); draw(); } drawTabs();
	};
	const close = (tab: Tab) => { const index = tabs.indexOf(tab); if (index < 0) return; tab.turn++; tabs.splice(index, 1); void host.run('rocketbrain.java.hierarchy.close', tab.start.id).catch(() => undefined); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else drawTabs(); if (!tabs.length) host.hide(); };
	const drawTabs = () => {
		if (!strip) return;
		strip.replaceChildren(...tabs.map(tab => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`), text = hierarchyTitle(tab.view, tab.start.name), shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${text}`);
			item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', text); item.title = text; item.append(gitPart(document, 'span', '', text), ...tab.pinned ? [gitPart(document, 'span', 'codicon codicon-pinned rb-bw-pinned')] : [shut]);
			shut.addEventListener('click', event => { event.stopPropagation(); close(tab); }); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } }); item.addEventListener('click', () => { if (tab !== active) select(tab); });
			return item;
		}));
	};
	/** A new hierarchy takes the tab that is not pinned, whatever kind it is of. */
	const told = async (start: HierarchyStart) => {
		const free = tabs.find(tab => !tab.pinned), tab: Tab = { start, view: start.view, pinned: false, rows: [], closed: new Set(), picked: '', turn: 0, state: 'loading' };
		if (free) { free.turn++; tabs[tabs.indexOf(free)] = tab; void host.run('rocketbrain.java.hierarchy.close', free.start.id).catch(() => undefined); if (active === free) { active = undefined; closed.clear(); } } else tabs.push(tab);
		select(tab); await host.show(); focus(); await fill(tab);
	};
	select(undefined);
	return {
		told, focus, get filled() { return tabs.length > 0; }, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); if (active) draw(); if (wantsFocus) focus(); },
		// The tabs stand in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shownHere: boolean) {
			const title = button.parentElement; if (!shownHere || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Hierarchy'); }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { for (const tab of tabs) tab.turn++; tabs = []; strip?.remove(); node.remove(); },
	};
}

export function connectHierarchy(host: HierarchyWorkbench) {
	const window = createHierarchyWindow(host), drops = [host.command('rocketbrain.desktop.hierarchy.show', start => { if (start && typeof start === 'object' && typeof (start as HierarchyStart).id === 'number') void window.told(start as HierarchyStart).catch(host.say); }), host.command('rocketbrain.desktop.hierarchy.closeAll', () => window.closeAll())];
	return {
		// Runs whenever the tool window headers are drawn. The window belongs to whichever part it was moved to.
		update(button: HTMLButtonElement, shown: boolean) { window.header(button, shown); if (shown) window.attach(host.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const drop of drops.splice(0)) drop.dispose(); window.dispose(); },
	};
}
// END ROCKETBRAIN HIERARCHY WINDOW
