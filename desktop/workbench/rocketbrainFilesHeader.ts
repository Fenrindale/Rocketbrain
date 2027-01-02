import type { ITreeItem, ITreeView } from '../common/views.js';
import type { IViewsService } from '../services/views/common/viewsService.js';
import { showRecordedMenu, speedSearchRanges } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

interface FilesHeaderActions {
	tree: () => ITreeView | undefined;
	run: (command: string) => Promise<unknown>;
	error: (reason: Error) => void;
}

// BEGIN ROCKETBRAIN FILES HEADER
export async function openDatabaseFiles(views: IViewsService, focus = true): Promise<void> {
	if (!await views.openView('rocketbrain.dbFiles', focus)) {
		// The extension may still be activating. The dedicated container is already reachable.
		await views.openViewContainer('workbench.view.extension.rocketbrain-database-files', focus);
	}
}

/**
 * Opens every row of a tree down to the last one. The pinned workbench attaches children to its rendered root; asking the extension for the root again would replace
 * its handles while the old rows are visible. A window that hears of a change while its rows are read draws them anew, so it goes through the rows as they are then once
 * more, until nothing is left to open. A row whose children don't come is asked three times.
 */
export async function expandWholeTree(treeOf: () => ITreeView | undefined, isCurrent: () => boolean): Promise<void> {
	const asked = new Map<string, number>();
	for (let isNew = true; isNew;) {
		isNew = false;
		const rows = [...(treeOf() as (ITreeView & { root?: ITreeItem }) | undefined)?.root?.children ?? []];
		for (const item of rows) {
			const tree = treeOf(), times = asked.get(item.handle) ?? 0;
			if (!isCurrent() || !tree?.visible) return;
			if (!item.collapsibleState) continue;
			if (!times || !item.children && times < 3) {
				asked.set(item.handle, times + 1); isNew = true;
				try { await tree.expand(item); } catch { continue; /* It was drawn anew. */ }
			}
			rows.push(...item.children ?? []);
		}
	}
}

const filesHeaderState = new WeakMap<HTMLButtonElement, {
	setEnabled(trusted: boolean, selectable: boolean): void;
	dispose(): void;
}>();

export function removeFilesHeader(options: HTMLButtonElement): void {
	filesHeaderState.get(options)?.dispose();
	filesHeaderState.delete(options);
}

export function updateFilesHeader(options: HTMLButtonElement, active: boolean, trusted: boolean,
	selectable: boolean, actions: FilesHeaderActions): void {
	const title = options.parentElement;
	if (!active || !title) { removeFilesHeader(options); return; }
	const existing = filesHeaderState.get(options);
	if (existing) { existing.setEnabled(trusted, selectable); return; }
	let generation = 0;
	const prefix = title.ownerDocument.createElement('div');
	prefix.className = 'rb-files-header-actions';
	const button = (name: string, icon: string, run: () => Promise<unknown>) => {
		const el = title.ownerDocument.createElement('button');
		el.type = 'button'; el.className = 'rb-files-action codicon codicon-' + icon;
		el.title = name; el.setAttribute('aria-label', name);
		el.addEventListener('click', () => { void run().catch(actions.error); });
		return el;
	};
	const attach = button('Attach Directory to Project', 'new-folder', () => actions.run('rocketbrain.db.project.attachDirectory'));
	const select = button('Select Opened File', 'target', () => actions.run('rocketbrain.db.files.selectOpenedFile'));
	const expand = button('Expand All', 'expand-all', () => { const ticket = ++generation; return expandWholeTree(actions.tree, () => generation === ticket); });
	const collapse = button('Collapse All', 'collapse-all', () => {
		generation++;
		return actions.run('workbench.actions.treeView.rocketbrain.dbFiles.collapseAll');
	});
	const hide = button('Hide Files', 'remove', () => actions.run('workbench.action.closeAuxiliaryBar'));
	const controls = [attach, select, expand, collapse, options, hide];
	const navigate = (event: KeyboardEvent) => {
		const enabled = controls.filter(control => !control.disabled);
		const index = enabled.indexOf(event.target as HTMLButtonElement);
		if (index === -1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		let next: number;
		switch (event.key) {
			case 'ArrowLeft': next = (index + enabled.length - 1) % enabled.length; break;
			case 'ArrowRight': next = (index + 1) % enabled.length; break;
			case 'Home': next = 0; break;
			case 'End': next = enabled.length - 1; break;
			default: return;
		}
		event.preventDefault();
		event.stopPropagation();
		enabled[next].focus();
	};
	title.addEventListener('keydown', navigate);
	prefix.append(attach, select, expand, collapse);
	title.insertBefore(prefix, options);
	title.append(hide);
	title.classList.add('rb-files-right-header');
	const header = {
		setEnabled(isTrusted: boolean, canSelect: boolean) { attach.disabled = !isTrusted; select.disabled = !canSelect; },
		dispose() {
			generation++;
			title.removeEventListener('keydown', navigate);
			prefix.remove(); hide.remove(); title.classList.remove('rb-files-right-header');
		}
	};
	filesHeaderState.set(options, header);
	header.setEnabled(trusted, selectable);
}
// IntelliJ IDEA and DataGrip draw the Terminal header as the title, a tab for each session, New Tab and New Predefined
// Session, then Options and Hide. A Code OSS terminal group is a session: a split stays in its tab. The services are the
// Terminal view's own.
interface TerminalListener { (listener: () => void): { dispose(): void } }
interface TerminalInstanceLike { readonly title: string; readonly staticTitle?: string; readonly shellLaunchConfig?: { name?: string }; rename?(title: string): Promise<void> }
// The panes of a session stand side by side (1) or one below the other (0).
interface TerminalPanesLike { _width?: number; _height?: number; setOrientation(orientation: 0 | 1): void; layout(width: number, height: number): void }
interface TerminalGroupLike { readonly terminalInstances: readonly TerminalInstanceLike[]; readonly _splitPaneContainer?: TerminalPanesLike }
export interface TerminalViewLike {
	readonly _terminalGroupService?: {
		readonly groups: readonly TerminalGroupLike[]; readonly activeGroupIndex: number; readonly activeInstance?: TerminalInstanceLike;
		setActiveGroupByIndex(index: number): void; setActiveInstance?(instance: TerminalInstanceLike): void;
		moveGroup?(source: TerminalInstanceLike, target: TerminalInstanceLike): void; moveInstance?(source: TerminalInstanceLike, target: TerminalInstanceLike, side: 'before' | 'after'): void; unsplitInstance?(instance: TerminalInstanceLike): void;
		onDidChangeGroups: TerminalListener; onDidChangeActiveGroup: TerminalListener; onDidChangeInstances: TerminalListener;
	};
	readonly _terminalService?: { safeDisposeTerminal(instance: TerminalInstanceLike): Promise<void>; onAnyInstanceTitleChange: TerminalListener };
	readonly _terminalProfileService?: { readonly availableProfiles: readonly { profileName: string }[] };
}
interface TerminalHeaderActions {
	run: (command: string, ...args: unknown[]) => Promise<unknown>;
	menu: (anchor: HTMLElement, items: { label: string; run: () => unknown }[]) => void;
	error: (reason: unknown) => void;
	// Tools > Terminal > Default tab name.
	defaultName?: () => string;
}
interface TerminalHeaderState { view: TerminalViewLike; tabs: HTMLElement; actions: TerminalHeaderActions; dispose(): void }
const terminalSessionNames = new WeakMap<object, string>();
const terminalHeaderState = new WeakMap<HTMLButtonElement, TerminalHeaderState>();
const terminalStrips = new WeakMap<TerminalViewLike, HTMLElement>();

// The originals name a session Local (Tools > Terminal > Default tab name), or after the shell it was started from, and number
// repeats: Local, Local (2). A renamed session keeps its name: staticTitle. Its titleSource is another one as soon as the folder of the shell changes.
export function terminalSessionLabels(groups: readonly TerminalGroupLike[], fallback = 'Local'): string[] {
	const seen = new Map<string, number>();
	return groups.map(group => {
		const first = group.terminalInstances[0];
		const base = first && (first.staticTitle || first.shellLaunchConfig?.name) ? first.title
			: (first && terminalSessionNames.get(first)) || fallback;
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		return count === 1 ? base : `${base} (${count})`;
	});
}

export function updateTerminalHeader(options: HTMLButtonElement, view: TerminalViewLike | undefined, actions: TerminalHeaderActions): void {
	const title = options.parentElement;
	const groups = view?._terminalGroupService;
	let state = terminalHeaderState.get(options);
	if (state && (state.view !== view || !groups || !title)) {
		state.dispose();
		terminalHeaderState.delete(options);
		state = undefined;
	}
	title?.parentElement?.classList.toggle('rb-terminal-header', !!groups && !!title);
	if (!view || !groups || !title) return;
	if (!state) {
		const tabs = options.ownerDocument.createElement('div');
		tabs.className = 'rb-terminal-tabs';
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', 'Terminal sessions');
		const render = () => renderTerminalTabs(options);
		const listeners = [groups.onDidChangeGroups(render), groups.onDidChangeActiveGroup(render), groups.onDidChangeInstances(render)];
		if (view._terminalService) listeners.push(view._terminalService.onAnyInstanceTitleChange(render));
		terminalStrips.set(view, tabs);
		state = { view, tabs, actions, dispose: () => { for (const listener of listeners) listener.dispose(); tabs.remove(); } };
		terminalHeaderState.set(options, state);
	}
	state.actions = actions; terminalHeaderRuns.set(view, actions.run);
	const label = title.querySelector(':scope > .title-label');
	if (state.tabs.parentElement !== title) title.insertBefore(state.tabs, label?.nextSibling ?? title.firstChild);
	renderTerminalTabs(options);
}

function renderTerminalTabs(options: HTMLButtonElement): void {
	const state = terminalHeaderState.get(options);
	const groups = state?.view._terminalGroupService;
	if (!state || !groups) return;
	const { tabs, actions, view } = state;
	const document = tabs.ownerDocument;
	const button = (className: string, label: string) => {
		const element = document.createElement('button');
		element.type = 'button'; element.className = className;
		element.setAttribute('aria-label', label); element.title = label;
		return element;
	};
	const closeSession = (index: number) => {
		for (const instance of [...(groups.groups[index]?.terminalInstances ?? [])])
			void Promise.resolve(view._terminalService?.safeDisposeTerminal(instance)).catch(actions.error);
	};
	const items = terminalSessionLabels(groups.groups, actions.defaultName?.() || 'Local').map((text, index) => {
		const selected = index === groups.activeGroupIndex;
		const tab = document.createElement('div');
		tab.className = selected ? 'rb-terminal-tab rb-selected' : 'rb-terminal-tab';
		tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(selected)); tab.setAttribute('aria-label', text); tab.title = text;
		const name = document.createElement('span');
		name.className = 'rb-terminal-tab-label'; name.textContent = text;
		const close = button('rb-terminal-tab-close codicon codicon-close', 'Close Tab');
		const select = () => { if (groups.activeGroupIndex !== index) groups.setActiveGroupByIndex(index); }, own = groups.groups[index];
		// A right click acts on the session under it (the header menu: Rename Session, Close Tab and the rest).
		// The tabs are drawn again when the session changes, so a left click selects on click, not as the button goes down.
		// The middle button closes the session, and a second press gives it another name.
		tab.addEventListener('mousedown', event => {
			if (event.button === 2) select(); else if (event.button === 1) { event.preventDefault(); closeSession(index); }
			else if (event.button === 0 && event.detail === 2 && event.target !== close) { event.preventDefault(); renameTerminalSession(view); }
		});
		tab.addEventListener('pointerdown', event => { if (event.button === 0 && event.target !== close) dragTerminalTab(view, tabs, own, event); });
		tab.addEventListener('click', event => {
			if (event.target === close || event.detail > 1) return;
			select();
			void actions.run('workbench.action.terminal.focus').catch(actions.error);
		});
		close.addEventListener('click', event => { event.stopPropagation(); closeSession(index); });
		tab.append(name, close);
		return tab;
	});
	const add = button('rb-terminal-new codicon codicon-add', 'New Tab');
	add.addEventListener('click', () => void actions.run('workbench.action.terminal.new').catch(actions.error));
	const sessions = button('rb-terminal-sessions codicon codicon-chevron-down', 'New Predefined Session');
	sessions.addEventListener('click', () => actions.menu(sessions, [
		...(view._terminalProfileService?.availableProfiles ?? []).map(profile => ({ label: profile.profileName, run: async () => {
			await actions.run('workbench.action.terminal.newWithProfile', { profileName: profile.profileName, location: 'view' });
			const created = groups.activeInstance;
			if (created) terminalSessionNames.set(created, profile.profileName);
			renderTerminalTabs(options);
		} })),
		{ label: '-', run: () => undefined },
		{ label: 'Settings', run: () => actions.run('rocketbrain.desktop.settingsDialog', { page: 'tools-terminal' }) },
	]));
	tabs.replaceChildren(...items, add, sessions);
}
// A tab that is drawn over the middle of another one takes its place; the session on show stays the same.
function dragTerminalTab(view: TerminalViewLike, tabs: HTMLElement, own: TerminalGroupLike, start: PointerEvent): void {
	const groups = view._terminalGroupService!, document = tabs.ownerDocument; let isMoving = false;
	const move = (event: PointerEvent) => {
		if (!isMoving && Math.abs(event.clientX - start.clientX) < 6) return;
		isMoving = true; const from = groups.groups.indexOf(own), boxes = Array.from(tabs.querySelectorAll(':scope > .rb-terminal-tab'), tab => tab.getBoundingClientRect());
		const at = boxes.findIndex(box => event.clientX >= box.left && event.clientX < box.right), box = boxes[at]; if (from < 0 || !box || at === from || (at > from ? event.clientX < box.left + box.width / 2 : event.clientX > box.left + box.width / 2)) return;
		const active = groups.groups[groups.activeGroupIndex]; groups.moveGroup?.(own.terminalInstances[0], groups.groups[at].terminalInstances[0]); groups.setActiveGroupByIndex(groups.groups.indexOf(active));
	};
	const end = () => { document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', end, true); document.removeEventListener('pointercancel', end, true); };
	document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', end, true); document.addEventListener('pointercancel', end, true);
}
/** Rename Session: a field above the tab (IntelliJ IDEA 2026.3). Enter gives the name; Escape and a press anywhere else leave it. */
export function renameTerminalSession(view: TerminalViewLike): boolean {
	const groups = view._terminalGroupService, tab = terminalStrips.get(view)?.querySelector<HTMLElement>(':scope > .rb-selected'), root = tab?.closest<HTMLElement>('.monaco-workbench'), instance = groups?.groups[groups.activeGroupIndex]?.terminalInstances[0];
	if (!tab || !root || !instance?.rename) return false;
	const document = root.ownerDocument, popup = document.createElement('div'), label = document.createElement('label'), field = document.createElement('input'), box = tab.getBoundingClientRect(), place = root.getBoundingClientRect();
	popup.className = 'rb-session-name'; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Rename Session'); label.textContent = 'Session name:'; field.type = 'text'; field.value = tab.getAttribute('aria-label') ?? ''; field.setAttribute('aria-label', 'Session name'); label.append(field); popup.append(label); root.append(popup);
	popup.style.left = `${Math.max(4, box.left - place.left + box.width / 2 - popup.offsetWidth / 2)}px`; popup.style.top = `${Math.max(4, box.top - place.top - popup.offsetHeight - 8)}px`;
	const close = () => { document.removeEventListener('pointerdown', outside, true); popup.remove(); }, outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	document.addEventListener('pointerdown', outside, true);
	field.addEventListener('keydown', event => {
		if (event.key !== 'Enter' && event.key !== 'Escape') return; event.preventDefault(); event.stopPropagation(); const name = field.value.trim(); close();
		if (event.key === 'Enter' && name) void instance.rename!(name); void terminalHeaderRun(view)?.('workbench.action.terminal.focus');
	});
	// The press that opened it may still give the focus to the session.
	for (const delay of [0, 120]) document.defaultView!.setTimeout(() => { if (popup.isConnected && document.activeElement !== field) { field.focus(); field.select(); } }, delay);
	return true;
}
const terminalHeaderRuns = new WeakMap<TerminalViewLike, TerminalHeaderActions['run']>(), terminalHeaderRun = (view: TerminalViewLike) => terminalHeaderRuns.get(view);
// The rows of the menus that Code OSS has no command for. Each runs the command of its name, and many and split tell which of them there are.
export const terminalTabPrefix = 'rocketbrain.desktop.terminalTab.', terminalTabRows = ['rename', 'closeOthers', 'splitRight', 'splitDown', 'moveRight', 'moveDown', 'unsplit'] as const;
export function terminalTabOption(view: TerminalViewLike | undefined, name: string): boolean {
	const groups = view?._terminalGroupService; return !!groups && (name === 'many' ? groups.groups.length > 1 : name === 'split' && (groups.groups[groups.activeGroupIndex]?.terminalInstances.length ?? 0) > 1);
}
export async function runTerminalTab(view: TerminalViewLike | undefined, name: typeof terminalTabRows[number], run: TerminalHeaderActions['run']): Promise<void> {
	const groups = view?._terminalGroupService, index = groups?.activeGroupIndex ?? -1, group = groups?.groups[index], active = groups?.activeInstance; if (!groups || !group) return;
	// A split stays in its tab, so all its panes stand the same way.
	const turn = (own: TerminalGroupLike | undefined) => { const panes = own?._splitPaneContainer; if (!panes) return; panes.setOrientation(name.endsWith('Down') ? 0 : 1); if (panes._width && panes._height) panes.layout(panes._width, panes._height); };
	if (name === 'rename') { if (!renameTerminalSession(view!)) await run('workbench.action.terminal.rename'); return; }
	if (name === 'closeOthers') { for (const other of groups.groups.filter(item => item !== group)) for (const instance of [...other.terminalInstances]) await view!._terminalService?.safeDisposeTerminal(instance); return; }
	if (name === 'splitRight' || name === 'splitDown') { turn(group); await run('workbench.action.terminal.split'); return; }
	if (name === 'unsplit') for (const instance of group.terminalInstances.slice(1)) groups.unsplitInstance?.(instance);
	else {
		const beside = groups.groups[index - 1] ?? groups.groups[index + 1]; if (!beside) return;
		for (const instance of [...group.terminalInstances]) groups.moveInstance?.(instance, beside.terminalInstances.at(-1)!, 'after'); turn(beside);
	}
	if (active) groups.setActiveInstance?.(active);
}
// IntelliJ IDEA and DataGrip draw the Problems header as the title, then the File tab with the number of problems in the open file and
// Project Errors. The Code OSS Problems view shows them through its own filters: File is the open file, Project Errors every
// file with errors only, with their number. A vertical toolbar left of the tree holds View Options, Show Quick-Fixes (Project Errors: Expand All
// and Collapse All) and Open Editor Preview.
type ProblemsFilters = { activeFile: boolean; showErrors: boolean; showWarnings: boolean; showInfos: boolean; onDidChange: TerminalListener };
export interface ProblemsViewLike {
	readonly filters?: ProblemsFilters;
	readonly markerService?: { read(filter?: { resource?: unknown; severities?: number }): readonly unknown[]; onMarkerChanged: TerminalListener };
	readonly editorService?: { readonly activeEditor?: { readonly resource?: unknown; getName?(): string }; onDidActiveEditorChange: TerminalListener };
	readonly element?: HTMLElement;
	readonly widget?: ProblemsTreeLike;
	onDidChangeVisibility?(listener: (visible: boolean) => void): { dispose(): void };
	setCurrentActiveEditor?(): void;
	refreshPanel?(): void;
	openFileAtElement?(element: unknown, preserveFocus: boolean, sideBySide: boolean, pinned: boolean): boolean;
	collapseAll?(): void;
	/** Ours: the errors of all files. */
	countErrors?(): number;
}
interface ProblemsTreeNode { readonly element: unknown; readonly visible?: boolean; readonly collapsed?: boolean; readonly children: readonly ProblemsTreeNode[] }
interface ProblemsTreeLike {
	getHTMLElement(): HTMLElement;
	getNode(): ProblemsTreeNode;
	getFocus(): readonly unknown[];
	setFocus(elements: unknown[]): void;
	setSelection(elements: unknown[]): void;
	reveal(element: unknown): void;
	onDidScroll?: TerminalListener;
	onDidChangeFocus?: TerminalListener;
	expandAll?(): void;
}
// What the chosen row shows and opens (rocketbrainProblemsPreview.ts). The names: single, tab, preview, for the menu plain and any, and for
// View Options severity, name and grouped.
export interface ProblemsFollow {
	option(name: string): boolean; toggle(name: string): void; onDidChange(listener: () => void): { dispose(): void };
	attach(view: ProblemsViewLike, body: HTMLElement): { dispose(): void };
}
// The tabs that other parts put after Project Errors, with what they show in place of the tree.
export interface ProblemsExtra {
	list(): readonly { id: string; title: string }[]; active(): string | undefined; select(id?: string): void; close(id: string): void;
	onDidChange(listener: () => void): { dispose(): void }; attach(element: HTMLElement | undefined): void;
}
type ProblemsActions = { run(id: string): unknown; mode?: 'java' | 'database'; extra?: ProblemsExtra; follow?: ProblemsFollow };
interface ProblemsHeaderState { view: ProblemsViewLike; extra?: ProblemsExtra; tabs: HTMLElement; toolbar: HTMLElement; search?: { dispose(): void }; dispose(): void }
const problemsHeaderState = new WeakMap<HTMLButtonElement, ProblemsHeaderState>();
// The File tab's Warning and Weak Warning marks, kept while Project Errors shows errors alone.
const problemsFileSeverities = new WeakMap<object, { warnings: boolean; infos: boolean }>();

// Code OSS lists no problems of these (unsupportedSchemas of its marker service).
const problemsUnseen = new Set(['inmemory', 'vscode-scm', 'walkThrough', 'walkThroughSnippet', 'vscode-chat-code-block', 'vscode-terminal']);
const problemsErrors = (view: ProblemsViewLike): number => (view.markerService?.read({ severities: 8 /* Error */ }) ?? []).filter(marker => !problemsUnseen.has((marker as { resource?: { scheme?: string } }).resource?.scheme ?? '')).length;

export function updateProblemsHeader(options: HTMLButtonElement, view: ProblemsViewLike | undefined,
	actions?: ProblemsActions): void {
	const title = options.parentElement;
	const filters = view?.filters;
	let state = problemsHeaderState.get(options);
	// The window can be open before the other parts are ready.
	if (state && (state.view !== view || !filters || !title || state.extra !== actions?.extra)) {
		state.dispose();
		problemsHeaderState.delete(options);
		state = undefined;
	}
	title?.parentElement?.classList.toggle('rb-problems-header', !!filters && !!title);
	if (!view || !filters || !title) return;
	// The original opens Problems on the File tab.
	if (!problemsFileSeverities.has(view)) {
		problemsFileSeverities.set(view, { warnings: filters.activeFile ? filters.showWarnings : true,
			infos: filters.activeFile ? filters.showInfos : true });
		if (!filters.activeFile) showProblems(view, 'file');
	}
	if (!state) {
		const document = options.ownerDocument;
		const tabs = document.createElement('div');
		tabs.className = 'rb-problems-tabs';
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', 'Problems');
		const toolbar = problemsToolbar(view, options, actions);
		const render = () => renderProblemsTabs(options);
		const listeners = [filters.onDidChange(render)];
		if (view.markerService) listeners.push(view.markerService.onMarkerChanged(render));
		if (view.editorService) listeners.push(view.editorService.onDidActiveEditorChange(render));
		const extra = actions?.extra; if (extra) listeners.push(extra.onDidChange(render));
		// Code OSS follows the open file only while Problems is visible. A file opened while it was hidden is read again when it
		// shows, so the File tab lists the open file's problems as the originals do.
		const followEditor = () => { view.setCurrentActiveEditor?.(); if (filters.activeFile) view.refreshPanel?.(); };
		if (view.onDidChangeVisibility) listeners.push(view.onDidChangeVisibility(visible => { if (visible) followEditor(); }));
		followEditor();
		state = { view, tabs, toolbar, ...extra ? { extra } : {}, dispose: () => {
			for (const listener of listeners) listener.dispose();
			state?.search?.dispose();
			tabs.remove();
			toolbar.parentElement?.classList.remove('rb-problems-toolbar-host');
			toolbar.remove();
		} };
		problemsHeaderState.set(options, state);
	}
	const label = title.querySelector(':scope > .title-label');
	if (state.tabs.parentElement !== title) title.insertBefore(state.tabs, label?.nextSibling ?? title.firstChild);
	const body = view.element?.querySelector<HTMLElement>('.markers-panel');
	if (body && state.toolbar.parentElement !== body) {
		body.classList.add('rb-problems-toolbar-host');
		body.insertBefore(state.toolbar, body.firstChild);
		state.search?.dispose();
		const search = installProblemsSpeedSearch(view, body);
		// Show Quick-Fixes works on the selected problem, so it is disabled while no problem is selected, as in the originals. The preview
		// needs a row as well, but can always be closed.
		const follow = actions?.follow, button = (label: string) => state!.toolbar.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
		const quickFixes = button('Show Quick-Fixes'), preview = button('Open Editor Preview');
		const selected = () => {
			quickFixes.disabled = !(view.widget?.getFocus()[0] as { marker?: unknown } | undefined)?.marker;
			preview.disabled = !follow?.option('any'); preview.setAttribute('aria-pressed', String(follow?.option('preview') === true));
		};
		// An arrow key chooses a row, and Code OSS opens it at once, in a tab that is kept. The options of this window say whether it opens and in which tab.
		const openAt = follow && view.openFileAtElement; if (openAt) view.openFileAtElement = (element, keep, beside, pinned) => keep && !beside ? false : openAt.call(view, element, keep, beside, pinned);
		const follows = follow?.attach(problemsParts(view), body);
		const heard = [view.widget?.onDidChangeFocus?.(selected), follow?.onDidChange(selected)];
		selected();
		state.search = { dispose: () => { search.dispose(); follows?.dispose(); if (openAt) view.openFileAtElement = openAt; for (const item of heard) item?.dispose(); } };
	}
	state.extra?.attach(view.element);
	renderProblemsTabs(options);
}

type ProblemsTab = 'file' | 'errors';
export function showProblems(view: ProblemsViewLike, tab: ProblemsTab): void {
	const filters = view.filters, saved = problemsFileSeverities.get(view);
	if (!filters || !saved) return;
	if (tab === 'errors' && filters.activeFile) { saved.warnings = filters.showWarnings; saved.infos = filters.showInfos; }
	filters.activeFile = tab === 'file';
	filters.showErrors = true;
	filters.showWarnings = tab === 'file' && saved.warnings;
	filters.showInfos = tab === 'file' && saved.infos;
}

// TODO's Project, Current File and Scope Based tabs, and in a project with Git the one of the active changelist (changes: its name), beside
// its title in the tool window's header (docs/desktop-05630-todo-changelist.md; orig-idea/todo-toolwindow-0281.png,
// orig-dg/todo-toolwindow-0282.png). The extension keeps the chosen tab in the rocketbrain.todo.tab context key and switches it with the
// rocketbrain.todo.tab command; a click on a tab runs that command.
const todoHeaderTabs = new WeakMap<HTMLButtonElement, HTMLElement>();
export function updateTodoHeader(options: HTMLButtonElement, shown: boolean, selected: unknown, run: (id: string, ...args: unknown[]) => unknown, changes?: unknown): void {
	const title = options.parentElement;
	let tabs = todoHeaderTabs.get(options);
	if (!shown || !title) { tabs?.remove(); return; }
	if (!tabs) {
		tabs = options.ownerDocument.createElement('div');
		tabs.className = 'rb-problems-tabs rb-todo-tabs';
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', 'TODO');
		todoHeaderTabs.set(options, tabs);
	}
	const changelist = typeof changes === 'string' ? changes : '', current = selected === 'current' || selected === 'scope' || selected === 'changes' && changelist ? selected : 'project';
	const holder = tabs;
	holder.replaceChildren(...([['project', 'Project'], ['current', 'Current File'], ['scope', 'Scope Based'], ...changelist ? [['changes', changelist] as const] : []] as const).map(([tab, text]) => {
		const element = holder.ownerDocument.createElement('div');
		element.className = current === tab ? 'rb-problems-tab rb-selected' : 'rb-problems-tab';
		element.setAttribute('role', 'tab');
		element.setAttribute('aria-selected', String(current === tab));
		element.setAttribute('aria-label', text);
		const name = holder.ownerDocument.createElement('span');
		name.className = 'rb-problems-tab-label'; name.textContent = text;
		element.append(name);
		element.addEventListener('click', () => { if (current !== tab) void run('rocketbrain.todo.tab', tab); });
		return element;
	}));
	const label = title.querySelector(':scope > .title-label');
	if (holder.parentElement !== title) title.insertBefore(holder, label?.nextSibling ?? title.firstChild);
}

function renderProblemsTabs(options: HTMLButtonElement): void {
	const state = problemsHeaderState.get(options);
	const filters = state?.view.filters;
	if (!state || !filters) return;
	const { tabs, view, extra } = state, open = extra?.active();
	const resource = view.editorService?.activeEditor?.resource;
	const counts = { file: resource ? view.markerService?.read({ resource }).length ?? 0 : 0, errors: problemsErrors(view) };
	const selected: ProblemsTab | undefined = open !== undefined ? undefined : filters.activeFile ? 'file' : 'errors';
	tabs.replaceChildren(...([['file', 'File'], ['errors', 'Project Errors']] as const).map(([tab, text]) => {
		const element = tabs.ownerDocument.createElement('div');
		element.className = selected === tab ? 'rb-problems-tab rb-selected' : 'rb-problems-tab';
		element.setAttribute('role', 'tab');
		element.setAttribute('aria-selected', String(selected === tab));
		const name = tabs.ownerDocument.createElement('span');
		name.className = 'rb-problems-tab-label'; name.textContent = text;
		element.append(name);
		const count = counts[tab];
		if (count) {
			const number = tabs.ownerDocument.createElement('span');
			number.className = 'rb-problems-tab-count'; number.textContent = String(count);
			element.append(number);
		}
		element.setAttribute('aria-label', count ? `${text} ${count}` : text);
		element.addEventListener('click', () => { if (open !== undefined) extra?.select(); if (selected !== tab) showProblems(view, tab); renderProblemsTabs(options); });
		return element;
	}), ...(extra?.list() ?? []).map(({ id, title }) => {
		const element = tabs.ownerDocument.createElement('div'), name = tabs.ownerDocument.createElement('span'), close = tabs.ownerDocument.createElement('button');
		element.className = open === id ? 'rb-problems-tab rb-selected' : 'rb-problems-tab'; element.setAttribute('role', 'tab'); element.setAttribute('aria-selected', String(open === id)); element.setAttribute('aria-label', title); element.title = title;
		name.className = 'rb-problems-tab-label'; name.textContent = title; close.type = 'button'; close.className = 'rb-terminal-tab-close codicon codicon-close'; close.title = 'Close Tab'; close.setAttribute('aria-label', `Close ${title}`); element.append(name, close);
		close.addEventListener('click', event => { event.stopPropagation(); extra?.close(id); }); element.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); extra?.close(id); } });
		element.addEventListener('click', () => { if (open !== id) extra?.select(id); }); return element;
	}));
	// Show Quick-Fixes is a button of the File tab, Expand All and Collapse All are those of Project Errors.
	for (const button of state.toolbar.querySelectorAll?.<HTMLButtonElement>('[data-tab]') ?? []) button.hidden = button.getAttribute('data-tab') !== (filters.activeFile ? 'file' : 'errors');
}
/** The parts of the view, read when they are asked for: Code OSS makes some of them anew. */
const problemsParts = (view: ProblemsViewLike): ProblemsViewLike => ({
	get filters() { return view.filters; }, get markerService() { return view.markerService; }, get editorService() { return view.editorService; }, get widget() { return view.widget; }, countErrors: () => problemsErrors(view), refreshPanel: () => view.refreshPanel?.(),
});

// View Options as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/problems-options-0221.png). Warning and Weak Warning show
// or hide the Code OSS warnings and infos of the File tab. Without Severity and Name the problems stand by their place. Rocketbrain
// has no debugger suggestions and server problems, so those rows keep their recorded mark and are disabled.
export function problemsViewOptions(view: ProblemsViewLike, mode: 'java' | 'database' = 'java', follow?: ProblemsFollow): RecordedMenuEntry[] {
	const filters = view.filters!, saved = problemsFileSeverities.get(view)!;
	const severity = (key: 'warnings' | 'infos', filter: 'showWarnings' | 'showInfos') => {
		const checked = filters.activeFile ? filters[filter] : saved[key];
		return { checked, run: () => { saved[key] = !checked; if (filters.activeFile) filters[filter] = !checked; } };
	};
	const fixed = (title: string, checked = false) => ({ title, checked });
	const row = (title: string, name: string, first = false): RecordedMenuEntry => follow ? { title, checked: follow.option(name), run: () => follow.toggle(name) } : fixed(title, first);
	// DataGrip 2026.3 has no Debugger Suggestion row (orig-dg/problems-options-0221.png).
	return [{ caption: 'Show' }, { title: 'Warning', ...severity('warnings', 'showWarnings') },
		...(mode === 'java' ? [fixed('Debugger Suggestion', true)] : []),
		{ title: 'Weak Warning', ...severity('infos', 'showInfos') }, fixed('Server Problem', true), fixed('Show Other Problems', true), '-',
		{ caption: 'Sort By' }, row('Severity', 'severity', true), row('Name', 'name'), '-', row('Group by Inspection', 'grouped')];
}

function problemsToolbar(view: ProblemsViewLike, options: HTMLButtonElement, actions?: ProblemsActions): HTMLElement {
	const document = options.ownerDocument;
	const toolbar = document.createElement('div');
	toolbar.className = 'rb-problems-toolbar';
	toolbar.setAttribute('role', 'toolbar');
	toolbar.setAttribute('aria-orientation', 'vertical');
	toolbar.setAttribute('aria-label', 'Problems Toolbar');
	const button = (label: string, icon: string, tab?: ProblemsTab) => {
		const element = document.createElement('button');
		element.type = 'button';
		element.className = `rb-problems-toolbar-button codicon codicon-${icon}`;
		element.setAttribute('aria-label', label);
		element.title = label;
		if (tab) element.setAttribute('data-tab', tab);
		toolbar.append(element);
		return element;
	};
	const viewOptions = button('View Options', 'eye');
	viewOptions.setAttribute('aria-haspopup', 'menu');
	viewOptions.addEventListener('click', () => {
		let root: HTMLElement | null = options;
		while (root && !root.classList.contains('monaco-workbench')) root = root.parentElement;
		const box = viewOptions.getBoundingClientRect();
		showRecordedMenu(root ?? document.body, { x: box.left, y: box.bottom + 2 }, 'View Options', problemsViewOptions(view, actions?.mode, actions?.follow));
	});
	button('Show Quick-Fixes', 'lightbulb', 'file').addEventListener('click', () => { void actions?.run('problems.action.showQuickFixes'); });
	const preview = button('Open Editor Preview', 'open-preview'); preview.disabled = true;
	preview.addEventListener('click', () => actions?.follow?.toggle('preview'));
	button('Expand All', 'expand-all', 'errors').addEventListener('click', () => view.widget?.expandAll?.());
	button('Collapse All', 'collapse-all', 'errors').addEventListener('click', () => view.collapseAll?.());
	return toolbar;
}
// Speed Search in the Problems tree, as in IntelliJ IDEA 2026.3 (orig-idea/problems-speed-0221.png): a letter or Ctrl+F opens a
// search box over the top left of the tree while the tree keeps focus. The selection moves to the first row from the current
// one whose file name or message contains the text, Down and Up go to the next and previous match, and the matches are marked.
// Escape, Enter or leaving the tree closes it. The Code OSS Problems tree has no find of its own.
const problemsSpeedSearches = new WeakMap<object, { open(): void }>();
export function openProblemsSpeedSearch(view: ProblemsViewLike | undefined): boolean {
	const search = view && problemsSpeedSearches.get(view);
	search?.open();
	return !!search;
}

function problemsRowText(element: unknown): string {
	const row = element as { name?: string; marker?: { message?: string }; raw?: { message?: string } };
	return row.marker?.message ?? row.raw?.message ?? row.name ?? '';
}

function installProblemsSpeedSearch(view: ProblemsViewLike, body: HTMLElement): { dispose(): void } {
	const document = body.ownerDocument, window = document.defaultView!;
	let box: HTMLElement | undefined, input: HTMLElement | undefined, text = '';
	const rows = () => {
		const out: unknown[] = [];
		const walk = (node: ProblemsTreeNode) => {
			for (const child of node.children) {
				if (child.visible === false) continue;
				out.push(child.element);
				if (!child.collapsed) walk(child);
			}
		};
		if (view.widget) walk(view.widget.getNode());
		return out;
	};
	// The letters as they stand, or as the starts of the words of a row, as in the trees of the other tool windows.
	const matches = (element: unknown) => !!text && !!speedSearchRanges(problemsRowText(element), text);
	const go = (step: 0 | 1 | -1) => {
		const tree = view.widget;
		if (!tree) return;
		const list = rows();
		const current = Math.max(0, list.indexOf(tree.getFocus()[0]));
		for (let offset = step === 0 ? 0 : 1; offset <= list.length; offset++) {
			const element = list[(current + (step === -1 ? -offset : offset) + list.length * 2) % list.length];
			if (!matches(element)) continue;
			tree.setFocus([element]); tree.setSelection([element]); tree.reveal(element);
			break;
		}
		mark();
	};
	const highlights = (window as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
	const Highlight = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
	const mark = () => {
		box?.classList.toggle('rb-no-match', !!text && !rows().some(matches));
		if (!highlights || !Highlight) return;
		const ranges: Range[] = [];
		for (const row of text ? view.widget?.getHTMLElement().querySelectorAll('.monaco-list-row') ?? [] : []) {
			const walker = document.createTreeWalker(row, 4);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const found = speedSearchRanges(node.textContent!, text);
				if (!found) continue;
				for (const [from, to] of found) { const range = document.createRange(); range.setStart(node, from); range.setEnd(node, to); ranges.push(range); }
				break;
			}
		}
		if (ranges.length) highlights.set('rb-problems-speed-search', new Highlight(...ranges));
		else highlights.delete('rb-problems-speed-search');
	};
	const close = () => {
		box?.remove(); box = input = undefined; text = '';
		highlights?.delete('rb-problems-speed-search');
	};
	const open = (initial = '') => {
		const tree = view.widget?.getHTMLElement();
		if (!tree) return;
		if (!box) {
			box = document.createElement('div');
			box.className = 'rb-problems-speed-search';
			box.setAttribute('role', 'search');
			const icon = document.createElement('span');
			icon.className = 'codicon codicon-search';
			input = document.createElement('span');
			input.className = 'rb-problems-speed-search-text';
			input.setAttribute('role', 'textbox');
			input.setAttribute('aria-label', 'Search for');
			box.append(icon, input);
			body.append(box);
			const rect = tree.getBoundingClientRect();
			box.style.left = `${rect.left}px`;
			box.style.top = `${rect.top - 30}px`;
		}
		text += initial;
		input!.textContent = text;
		go(0);
	};
	const keydown = (event: KeyboardEvent) => {
		const tree = view.widget?.getHTMLElement();
		if (!tree || !tree.contains(event.target as Node) || event.isComposing) return;
		const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
		if (event.key.toLowerCase() === 'f' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) open();
		else if (plain && event.key.length === 1 && (box || event.key !== ' ')) open(event.key);
		else if (!box) return;
		else if (event.key === 'Backspace') { text = text.slice(0, -1); input!.textContent = text; mark(); }
		else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') go(event.key === 'ArrowDown' ? 1 : -1);
		else if (event.key === 'Escape') close();
		else { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) close(); return; }
		event.preventDefault();
		event.stopPropagation();
	};
	const focusout = (event: FocusEvent) => {
		const tree = view.widget?.getHTMLElement();
		if (box && tree && !tree.contains(event.relatedTarget as Node)) close();
	};
	body.addEventListener('keydown', keydown, true);
	body.addEventListener('focusout', focusout);
	const scroll = view.widget?.onDidScroll?.(() => { if (box) mark(); });
	problemsSpeedSearches.set(view, { open: () => { view.widget?.getHTMLElement().focus(); open(); } });
	return { dispose: () => {
		close();
		body.removeEventListener('keydown', keydown, true);
		body.removeEventListener('focusout', focusout);
		scroll?.dispose();
		problemsSpeedSearches.delete(view);
	} };
}
// END ROCKETBRAIN FILES HEADER
