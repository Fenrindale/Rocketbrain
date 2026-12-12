import type { ITreeItem, ITreeView } from '../common/views.js';
import type { IViewsService } from '../services/views/common/viewsService.js';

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
	const expand = button('Expand All', 'expand-all', async () => {
		// The pinned workbench attaches children to its rendered root. Asking the
		// extension for the root again replaces its handles while the old rows are visible.
		const tree = actions.tree() as (ITreeView & { root?: ITreeItem }) | undefined;
		if (!tree?.root?.children) return;
		const ticket = ++generation;
		const seen = new Set<string>();
		const pending = [...tree.root.children];
		for (let index = 0; index < pending.length; index++) {
			if (generation !== ticket || !tree.visible) return;
			const item = pending[index];
			if (!item.collapsibleState || seen.has(item.handle)) continue;
			seen.add(item.handle);
			await tree.expand(item);
			if (generation !== ticket || !tree.visible) return;
			for (const child of item.children ?? []) pending.push(child);
		}
	});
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
interface TerminalInstanceLike { readonly title: string; readonly titleSource?: number; readonly shellLaunchConfig?: { name?: string } }
interface TerminalGroupLike { readonly terminalInstances: readonly TerminalInstanceLike[] }
export interface TerminalViewLike {
	readonly _terminalGroupService?: {
		readonly groups: readonly TerminalGroupLike[]; readonly activeGroupIndex: number; readonly activeInstance?: TerminalInstanceLike;
		setActiveGroupByIndex(index: number): void;
		onDidChangeGroups: TerminalListener; onDidChangeActiveGroup: TerminalListener; onDidChangeInstances: TerminalListener;
	};
	readonly _terminalService?: { safeDisposeTerminal(instance: TerminalInstanceLike): Promise<void>; onAnyInstanceTitleChange: TerminalListener };
	readonly _terminalProfileService?: { readonly availableProfiles: readonly { profileName: string }[] };
}
interface TerminalHeaderActions {
	run: (command: string, ...args: unknown[]) => Promise<unknown>;
	menu: (anchor: HTMLElement, items: { label: string; run: () => unknown }[]) => void;
	error: (reason: unknown) => void;
}
interface TerminalHeaderState { view: TerminalViewLike; tabs: HTMLElement; actions: TerminalHeaderActions; dispose(): void }
const terminalSessionNames = new WeakMap<object, string>();
const terminalHeaderState = new WeakMap<HTMLButtonElement, TerminalHeaderState>();

// The originals name a session Local, or after the shell it was started from, and number repeats: Local, Local (2).
// A renamed session keeps its name.
export function terminalSessionLabels(groups: readonly TerminalGroupLike[]): string[] {
	const seen = new Map<string, number>();
	return groups.map(group => {
		const first = group.terminalInstances[0];
		const base = first && (first.titleSource === 0 || first.shellLaunchConfig?.name) ? first.title
			: (first && terminalSessionNames.get(first)) || 'Local';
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
		state = { view, tabs, actions, dispose: () => { for (const listener of listeners) listener.dispose(); tabs.remove(); } };
		terminalHeaderState.set(options, state);
	}
	state.actions = actions;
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
	const items = terminalSessionLabels(groups.groups).map((text, index) => {
		const selected = index === groups.activeGroupIndex;
		const tab = document.createElement('div');
		tab.className = selected ? 'rb-terminal-tab rb-selected' : 'rb-terminal-tab';
		tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(selected)); tab.setAttribute('aria-label', text); tab.title = text;
		const name = document.createElement('span');
		name.className = 'rb-terminal-tab-label'; name.textContent = text;
		const close = button('rb-terminal-tab-close codicon codicon-close', 'Close Tab');
		const select = () => { if (groups.activeGroupIndex !== index) groups.setActiveGroupByIndex(index); };
		// A right click acts on the session under it (the header menu: Rename Session, Close Tab and the rest).
		// The tabs are drawn again when the session changes, so a left click selects on click, not as the button goes down.
		tab.addEventListener('mousedown', event => { if (event.button === 2) select(); });
		tab.addEventListener('click', event => {
			if (event.target === close) return;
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
		{ label: 'Settings', run: () => actions.run('rocketbrain.desktop.settingsDialog') },
	]));
	tabs.replaceChildren(...items, add, sessions);
}
// IntelliJ IDEA draws the Problems header as the title, then the File tab with the number of problems in the open file and
// Project Errors. The Code OSS Problems view shows them through its own filters: File is the open file with every severity,
// Project Errors every file with errors only.
export interface ProblemsViewLike {
	readonly filters?: { activeFile: boolean; showErrors: boolean; showWarnings: boolean; showInfos: boolean;
		onDidChange: TerminalListener };
	readonly markerService?: { read(filter?: { resource?: unknown }): readonly unknown[]; onMarkerChanged: TerminalListener };
	readonly editorService?: { readonly activeEditor?: { readonly resource?: unknown }; onDidActiveEditorChange: TerminalListener };
}
interface ProblemsHeaderState { view: ProblemsViewLike; tabs: HTMLElement; dispose(): void }
const problemsHeaderState = new WeakMap<HTMLButtonElement, ProblemsHeaderState>();
const problemsViewsShown = new WeakSet<object>();

export function updateProblemsHeader(options: HTMLButtonElement, view: ProblemsViewLike | undefined): void {
	const title = options.parentElement;
	const filters = view?.filters;
	let state = problemsHeaderState.get(options);
	if (state && (state.view !== view || !filters || !title)) {
		state.dispose();
		problemsHeaderState.delete(options);
		state = undefined;
	}
	title?.parentElement?.classList.toggle('rb-problems-header', !!filters && !!title);
	if (!view || !filters || !title) return;
	// The original opens Problems on the File tab.
	if (!problemsViewsShown.has(view)) {
		problemsViewsShown.add(view);
		if (problemsTab(filters) === undefined) showProblems(filters, 'file');
	}
	if (!state) {
		const tabs = options.ownerDocument.createElement('div');
		tabs.className = 'rb-problems-tabs';
		tabs.setAttribute('role', 'tablist');
		tabs.setAttribute('aria-label', 'Problems');
		const render = () => renderProblemsTabs(options);
		const listeners = [filters.onDidChange(render)];
		if (view.markerService) listeners.push(view.markerService.onMarkerChanged(render));
		if (view.editorService) listeners.push(view.editorService.onDidActiveEditorChange(render));
		state = { view, tabs, dispose: () => { for (const listener of listeners) listener.dispose(); tabs.remove(); } };
		problemsHeaderState.set(options, state);
	}
	const label = title.querySelector(':scope > .title-label');
	if (state.tabs.parentElement !== title) title.insertBefore(state.tabs, label?.nextSibling ?? title.firstChild);
	renderProblemsTabs(options);
}

type ProblemsTab = 'file' | 'errors';
function problemsTab(filters: NonNullable<ProblemsViewLike['filters']>): ProblemsTab | undefined {
	if (filters.activeFile && filters.showErrors && filters.showWarnings && filters.showInfos) return 'file';
	if (!filters.activeFile && filters.showErrors && !filters.showWarnings && !filters.showInfos) return 'errors';
	return undefined;
}

function showProblems(filters: NonNullable<ProblemsViewLike['filters']>, tab: ProblemsTab): void {
	filters.activeFile = tab === 'file';
	filters.showErrors = true;
	filters.showWarnings = tab === 'file';
	filters.showInfos = tab === 'file';
}

function renderProblemsTabs(options: HTMLButtonElement): void {
	const state = problemsHeaderState.get(options);
	const filters = state?.view.filters;
	if (!state || !filters) return;
	const { tabs, view } = state;
	const resource = view.editorService?.activeEditor?.resource;
	const count = resource ? view.markerService?.read({ resource }).length ?? 0 : 0;
	const selected = problemsTab(filters);
	tabs.replaceChildren(...([['file', 'File'], ['errors', 'Project Errors']] as const).map(([tab, text]) => {
		const element = tabs.ownerDocument.createElement('div');
		element.className = selected === tab ? 'rb-problems-tab rb-selected' : 'rb-problems-tab';
		element.setAttribute('role', 'tab');
		element.setAttribute('aria-selected', String(selected === tab));
		const name = tabs.ownerDocument.createElement('span');
		name.className = 'rb-problems-tab-label'; name.textContent = text;
		element.append(name);
		if (tab === 'file' && count) {
			const number = tabs.ownerDocument.createElement('span');
			number.className = 'rb-problems-tab-count'; number.textContent = String(count);
			element.append(number);
		}
		element.setAttribute('aria-label', tab === 'file' && count ? `${text} ${count}` : text);
		element.addEventListener('click', () => { if (problemsTab(filters) !== tab) showProblems(filters, tab); renderProblemsTabs(options); });
		return element;
	}));
}
// END ROCKETBRAIN FILES HEADER
