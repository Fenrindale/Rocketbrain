import { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { createGitTree, gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import type { GitLink, GitMark, GitWindowHost } from './rocketbrainGitMenus.js';
import { createGitWindow, gitBranchRows, gitWindowStorageKey } from './rocketbrainGitWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT BRANCHES
// The popup of the branch widget in the title bar, and what ties the Git tool window to the workbench.

type GitWindowHandle = ReturnType<typeof createGitWindow>;
// Branches: a search box with Fetch and Settings, the actions of the project, then Recent, Local, Remote and Tags.
export async function showGitBranches(host: GitWindowHost, window: GitWindowHandle, anchor: HTMLElement, commit: () => void): Promise<(() => void) | undefined> {
	// What is known is shown at once, and read again behind it.
	const fresh = window.reload(); if (!window.repo()) await fresh;
	if (!window.repo()) { host.notify('info', 'This project has no Git repository'); return undefined; }
	const document = host.root.ownerDocument, view = document.defaultView!, { actions } = window, option = (name: string) => window.option(name) !== false;
	const popup = gitPart(document, 'div', 'rb-gitb'), head = gitPart(document, 'div', 'rb-gitb-head'), box = gitPart(document, 'div', 'rb-gitw-searching'), search = gitPart(document, 'input', 'rb-gitw-search'), closed = new Set(['local', 'remote', 'tags']);
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Git Branches');
	search.type = 'text'; search.placeholder = 'Search for branches and actions'; search.setAttribute('aria-label', search.placeholder); search.spellcheck = false;
	const close = () => { popup.remove(); document.removeEventListener('pointerdown', outside, true); };
	// The menu of a branch stands outside the popup and belongs to it.
	const outside = (event: Event) => { const target = event.target as HTMLElement; if (!popup.contains(target) && !target.closest?.('.rb-tool-window-context-menu')) close(); };
	const closing = (entries: RecordedMenuEntry[]): RecordedMenuEntry[] => entries.map(entry => entry === '-' || 'caption' in entry ? entry : { ...entry, ...entry.rows ? { rows: closing(entry.rows) } : {}, ...entry.run ? { run: () => { close(); entry.run!(); } } : {} });
	const open = (row: GitTreeRow) => {
		const data = row.data as { run?: () => void } | GitMark | undefined; if (!data) return;
		if ('run' in data) { close(); data.run?.(); }
		else if ('kind' in data) { const line = tree.node.querySelector(`[data-key="${CSS.escape(row.key)}"]`)!.getBoundingClientRect(), side = popup.getBoundingClientRect(); host.menu({ x: side.right - 2, y: line.top - 6 }, row.text, closing(actions.refMenu(data))); }
	};
	const tree = createGitTree(document, { label: 'Branches', closed, open, key: event => {
		if (event.key === 'ArrowRight') { const [row] = tree.picked(); if (row && !row.rows && (row.data as GitMark | undefined)?.kind) { open(row); return true; } return false; }
		if (event.key === 'ArrowUp' && tree.picked()[0] === tree.rows()[0]) { search.focus(); return true; }
		if (event.key.length === 1 && !event.ctrlKey && !event.altKey) { search.focus(); search.value += event.key; draw(); return true; }
		return false;
	} });
	tree.node.addEventListener('click', event => { const key = (event.target as HTMLElement).closest<HTMLElement>('.rb-gitw-row')?.dataset.key, row = tree.rows().find(item => item.key === key); if (!row) return; if (row.rows) { if (!(event.target as HTMLElement).matches('.rb-gitw-twisty')) tree.toggle(row); } else open(row); });
	const draw = () => {
		const repo = window.repo(); if (!repo) return; const query = search.value.trim(), attached = !!repo.refs.remotes.length;
		const row = (text: string, icon: string | undefined, right: string | undefined, run: () => void, gap = false): GitTreeRow => ({ key: `action:${text}`, text, icon: icon ?? 'blank', right, gap, data: { run } });
		const list = [...attached ? [row('Update Project…', 'repo-pull', 'Ctrl+T', () => void actions.updateProject())] : [], row('Commit…', 'git-commit', 'Ctrl+K', commit), row('Push…', 'repo-push', 'Ctrl+Shift+K', () => void actions.push()),
			row('New Branch…', 'add', 'Ctrl+Alt+N', () => void actions.newBranch(), true), row('New Worktree…', 'repo-forked', undefined, () => void actions.worktree(actions.current())), row('Checkout Tag or Revision…', undefined, undefined, () => void actions.checkoutRevision())];
		const found = !query ? list : option('popupActions') ? list.filter(item => item.text.toLowerCase().includes(query.toLowerCase())).map(item => ({ ...item, gap: false })) : [];
		const branches = gitBranchRows(repo, { folders: option('popupFolders'), tags: option('popupTags'), query, recent: option('popupRecent') && !query, right: true });
		if (query) for (const key of ['local', 'remote', 'tags']) closed.delete(key); if (branches[0] && found.length) branches[0] = { ...branches[0], gap: true };
		tree.show([...found, ...branches]); if (query) { const first = tree.rows().find(item => !item.rows); if (first) tree.select(first.key); }
	};
	const fetch = gitButton(document, 'repo-fetch', 'Fetch', () => void actions.fetch().then(() => window.reload()).then(draw)); fetch.disabled = !window.repo()!.refs.remotes.length;
	const flag = (title: string, name: string) => { const on = option(name); return { title, checked: on, run: () => { window.option(name, !on); draw(); } }; };
	const gear = gitButton(document, 'gear', 'Settings', button => { const at = button.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Branches popup settings', [flag('Show Actions in Search Results', 'popupActions'), '-', flag('Group by Directory', 'popupFolders'), flag('Show Recent Branches', 'popupRecent'), flag('Show Tags', 'popupTags'), { title: 'Restore Popup Size' }]); });
	box.append(gitPart(document, 'span', 'codicon codicon-search'), search); head.append(box, fetch, gear); popup.append(head, tree.node);
	search.addEventListener('input', () => { if (!search.value) for (const key of ['local', 'remote', 'tags']) closed.add(key); draw(); });
	popup.addEventListener('keydown', event => {
		if (event.key === 'Escape') { close(); anchor.focus(); } else if (event.target === search && event.key === 'ArrowDown') { const [chosen] = tree.picked(), first = chosen ?? tree.rows()[0]; tree.node.focus(); if (first) tree.select(first.key); }
		else if (event.target === search && event.key === 'Enter') { const [row] = tree.picked(); if (row) open(row); } else return; event.preventDefault(); event.stopPropagation();
	});
	draw(); host.root.append(popup); void fresh.then(() => { if (popup.isConnected) draw(); }); const at = anchor.getBoundingClientRect();
	popup.style.left = `${Math.max(8, Math.min(at.left, view.innerWidth - popup.offsetWidth - 8))}px`; popup.style.top = `${at.bottom + 2}px`; popup.style.maxHeight = `${Math.max(160, view.innerHeight - at.bottom - 16)}px`;
	document.addEventListener('pointerdown', outside, true); search.focus(); return close;
}

interface GitWorkbench {
	readonly root: HTMLElement;
	dialogs: { closeDialog: (() => void) | undefined };
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	prompt(severity: number, message: string, choices: { label: string; run(): void }[]): void;
	copy(text: string): void;
	mode(): 'java' | 'database';
	project(): string;
	pane(): HTMLElement | undefined;
	widget(): HTMLElement;
	// The file of the active editor, when it is on the disk.
	file(): string | undefined;
	refreshWidget(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
}
// The window, its popup and the commands that open them.
export function connectGit(workbench: GitWorkbench) {
	const host: GitWindowHost = { root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, menu: workbench.menu, copy: workbench.copy, project: workbench.project, mode: workbench.mode,
		async request<T>(op: string, details: object = {}): Promise<T> { const answer = await workbench.run<{ value: T; error?: string }>('rocketbrain.gitWindow.request', { ...details, op }); if (!answer) throw Error('The Git support of Rocketbrain is starting. Try again in a moment.'); if (answer.error) throw Error(answer.error); return answer.value; },
		run: (command, ...args) => workbench.run(command, ...args),
		notify: (kind, title, text, links: GitLink[] = []) => workbench.prompt(kind === 'info' ? 1 : kind === 'warning' ? 2 : 3, text ? `${title}\n${text}` : title, links.map(link => ({ label: link.title, run: link.run }))),
		pickFile: file => workbench.run<string>('rocketbrain.desktop.pickPath', { file }).then(value => value ?? undefined), pickFolder: folder => workbench.run<string>('rocketbrain.desktop.pickPath', { folder }).then(value => value ?? undefined),
		openFolder: folder => void workbench.run('rocketbrain.desktop.openFolder', folder),
		readState: () => workbench.read(gitWindowStorageKey), writeState: value => workbench.write(gitWindowStorageKey, value) };
	// Made when something of Git is asked for first.
	let made: ReturnType<typeof createGitWindow> | undefined; const window = () => made ??= createGitWindow(host); let closePopup: (() => void) | undefined;
	const branches = async () => { if (closePopup) { const close = closePopup; closePopup = undefined; if (workbench.root.querySelector('.rb-gitb')) { close(); return; } } closePopup = await showGitBranches(host, window(), workbench.widget(), () => void workbench.run('rocketbrain.vcs.commit.show')); };
	const focus = () => workbench.run('rocketbrain.gitLog.focus');
	// The path of the editor's file, or of the file of the tab whose menu ran the row, in the repository of the Git window, with forward slashes.
	const current = (tab?: unknown) => {
		const file = (URI.isUri(tab) && tab.scheme === 'file' ? tab.fsPath : workbench.file())?.replace(/\\/g, '/'), root = window().repo()?.root.replace(/\\/g, '/').replace(/\/+$/, '');
		return file && root && file.toLowerCase().startsWith(root.toLowerCase() + '/') ? file.slice(root.length + 1) : undefined;
	};
	const tasks: Record<string, (argument?: unknown) => unknown> = {
		branches, push: () => window().actions.push(), update: () => window().actions.updateProject(), fetch: () => window().actions.fetch(), newBranch: () => window().actions.newBranch(), newTag: () => { const head = window().repo()?.refs.head; return head ? window().actions.newTag(head) : undefined; },
		remotes: () => window().actions.remotes(), pull: () => window().actions.pullDialog(), merge: () => window().actions.mergeDialog(), rebase: () => window().actions.rebaseDialog(), resetHead: () => window().actions.resetHead(),
		stash: () => window().actions.stashDialog(), fileHistory: async tab => { const file = current(tab); if (file) { await focus(); window().showHistory({ file, id: null }); } },
		fileDiff: tab => { const file = current(tab); if (file) window().actions.currentFileDiff(file); }, worktree: () => { const { actions } = window(); return actions.worktree(actions.current()); }, checkoutRevision: () => window().actions.checkoutRevision(),
		show: async target => { if (target) await window().showCommit(target as { commit: string }); else window().focus(); }, history: async file => { await focus(); window().showHistory({ file: String(file), id: null }); }, tab: name => window().tab(name as 'next'),
	};
	const commands = [CommandsRegistry.registerCommand('rocketbrain.desktop.gitWindowChanged', (_: ServicesAccessor, event?: { what?: string }) => { made?.changed(event); if (event?.what !== 'console') workbench.refreshWidget(); }),
		CommandsRegistry.registerCommand('rocketbrain.desktop.git', async (_: ServicesAccessor, name: string, argument?: unknown) => { const task = Object.hasOwn(tasks, name) ? tasks[name] : undefined; if (!task) return; if (!window().repo() && name !== 'show' && name !== 'tab' && name !== 'branches') await window().reload(); await task(argument); }),
		CommandsRegistry.registerCommand('rocketbrain.desktop.openFolder', (_: ServicesAccessor, folder: string) => workbench.run('vscode.openFolder', URI.file(folder), { forceNewWindow: true })),
		CommandsRegistry.registerCommand('rocketbrain.desktop.pickPath', async (accessor: ServicesAccessor, { file, folder, open, title }: { file?: string; folder?: string; open?: string; title?: string }) => {
			const dialogs = accessor.get(IFileDialogService);
			if (open !== undefined) return (await dialogs.showOpenDialog({ title: title ?? 'Open', canSelectFiles: true, canSelectFolders: false, canSelectMany: false, defaultUri: open ? URI.file(open) : undefined }))?.[0]?.fsPath;
			if (file !== undefined) return (await dialogs.showSaveDialog({ title: 'Patch File', defaultUri: file ? URI.file(file) : undefined }))?.fsPath;
			return (await dialogs.showOpenDialog({ title: 'Location', canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: folder ? URI.file(folder) : undefined }))?.[0]?.fsPath;
		}), ...(['next', 'previous', 'list', 'close', 'closeAll', 'closeOthers'] as const).map(name => CommandsRegistry.registerCommand(`rocketbrain.desktop.gitTab.${name}`, () => made?.tab(name)))];
	return {
		branches,
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { if (!made && !shown) return; window().header(button, shown); if (shown) window().attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const command of commands) command.dispose(); closePopup?.(); made?.dispose(); },
	};
}
// END ROCKETBRAIN GIT BRANCHES
