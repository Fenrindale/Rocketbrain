import { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { createGitTree, gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import type { GitLink, GitMark, GitWindowHost } from './rocketbrainGitMenus.js';
import { createGitWindow, gitBranchRows, gitWhen, gitWindowStorageKey } from './rocketbrainGitWindow.js';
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

// Git ▸ Current File ▸ Compare with Revision… and Compare with Branch or Tag…: a popup over the editors, as in IntelliJ IDEA 2026.3
// (docs/desktop-03700-git-compare-file.md). What is chosen there is compared with the file on the disk.
function gitFilePopup(host: GitWindowHost, label: string, kind: string, { titled = true, place = 'editor' }: { titled?: boolean; place?: 'editor' | 'window' } = {}) {
	const document = host.root.ownerDocument, popup = gitPart(document, 'div', `rb-gitb ${kind}`), previous = document.activeElement as HTMLElement | null;
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', label); if (titled) popup.append(gitPart(document, 'div', 'rb-gitb-title', label));
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(false); };
	const close = (back = true) => { popup.remove(); document.removeEventListener('pointerdown', outside, true); if (back) previous?.focus?.(); };
	popup.addEventListener('keydown', event => { if (event.key !== 'Escape') return; close(); event.preventDefault(); event.stopPropagation(); });
	const show = (focus: HTMLElement) => {
		// In the middle of the editors (a Rocketbrain decision; the original placed it near the editor), or of the window as observed.
		host.root.append(popup); const area = (place === 'editor' && host.root.querySelector('.part.editor') || host.root).getBoundingClientRect();
		popup.style.left = `${Math.max(8, Math.round(area.left + (area.width - popup.offsetWidth) / 2))}px`; popup.style.top = `${Math.max(8, Math.round(area.top + (area.height - popup.offsetHeight) / 2))}px`;
		document.addEventListener('pointerdown', outside, true); focus.focus();
	};
	return { document, popup, close, show };
}

// Show Current Revision (docs/desktop-03730-git-revision-rollback.md): the last commit of the file as lines of text in the middle of
// the window, as IntelliJ IDEA 2026.3 showed it; Escape or a press elsewhere closes it. The time is written the Rocketbrain way.
export function gitRevisionTime(time: number): string {
	const date = new Date(time), two = (value: number) => String(value).padStart(2, '0'), hours = date.getHours();
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${hours % 12 || 12}:${two(date.getMinutes())} ${hours < 12 ? 'AM' : 'PM'}`;
}
export async function showGitCurrentRevision(host: GitWindowHost, window: GitWindowHandle, file: string): Promise<void> {
	const fresh = window.reload(); if (!window.repo()) await fresh;
	if (!window.repo()) return;
	const revision = await window.actions.currentRevision(file); if (!revision) return;
	const { popup, show } = gitFilePopup(host, 'Current Revision', 'rb-gitb-current', { titled: false, place: 'window' });
	popup.tabIndex = -1;
	popup.textContent = [file.split('/').at(-1), '', `Current version is ${revision.id}.`, `Modified by ${revision.author}`, gitRevisionTime(revision.date), revision.subject].join('\n');
	show(popup);
}

// Select Branch to Compare: a search box and Settings, then Recent, Local, Remote and Tags. A branch or tag compares at once.
export async function showGitCompareBranch(host: GitWindowHost, window: GitWindowHandle, file: string): Promise<void> {
	const fresh = window.reload(); if (!window.repo()) await fresh;
	if (!window.repo()) return;
	const { document, popup, close, show } = gitFilePopup(host, 'Select Branch to Compare', 'rb-gitb-compare'), closed = new Set(['local', 'remote', 'tags']);
	const head = gitPart(document, 'div', 'rb-gitb-head'), box = gitPart(document, 'div', 'rb-gitw-searching'), search = gitPart(document, 'input', 'rb-gitw-search');
	search.type = 'text'; search.placeholder = 'Search for branches and tags'; search.setAttribute('aria-label', search.placeholder); search.spellcheck = false;
	const compare = (row: GitTreeRow) => { const mark = row.data as GitMark | undefined; if (!mark?.kind) return; close(); window.actions.currentFileDiff(file, mark.name); };
	const tree = createGitTree(document, { label: 'Branches', closed, open: compare, key: event => {
		if (event.key === 'ArrowUp' && tree.picked()[0] === tree.rows()[0]) { search.focus(); return true; }
		if (event.key.length === 1 && !event.ctrlKey && !event.altKey) { search.focus(); search.value += event.key; draw(); return true; }
		return false;
	} });
	tree.node.addEventListener('click', event => { const key = (event.target as HTMLElement).closest<HTMLElement>('.rb-gitw-row')?.dataset.key, row = tree.rows().find(item => item.key === key); if (!row) return; if (row.rows) { if (!(event.target as HTMLElement).matches('.rb-gitw-twisty')) tree.toggle(row); } else compare(row); });
	const draw = () => {
		const repo = window.repo(); if (!repo) return; const query = search.value.trim(); if (query) for (const key of ['local', 'remote', 'tags']) closed.delete(key);
		// No HEAD (Current Branch) row here, and Recent without the current branch: the original started with Recent, its first branch
		// chosen (found in the installed 0.370.0).
		const current = repo.refs.local.find(item => item.current)?.name;
		const rows = gitBranchRows(repo, { folders: true, tags: true, query, recent: !query }).filter(row => row.key !== 'head')
			.map(row => row.key === 'recent' && row.rows ? { ...row, rows: row.rows.filter(item => item.key !== `recent|local:${current}`) } : row).filter(row => row.key !== 'recent' || row.rows?.length);
		tree.show(rows); const first = tree.rows().find(item => !item.rows); if (first) tree.select(first.key);
	};
	// The settings of this popup were not recorded, so the button stays off.
	const gear = gitButton(document, 'gear', 'Settings', () => undefined); gear.disabled = true;
	box.append(gitPart(document, 'span', 'codicon codicon-search'), search); head.append(box, gear); popup.append(head, tree.node);
	search.addEventListener('input', () => { if (!search.value) for (const key of ['local', 'remote', 'tags']) closed.add(key); draw(); });
	search.addEventListener('keydown', event => {
		if (event.key === 'ArrowDown') { const [chosen] = tree.picked(), first = chosen ?? tree.rows()[0]; tree.node.focus(); if (first) tree.select(first.key); }
		else if (event.key === 'Enter') { const [row] = tree.picked(); if (row) compare(row); } else return; event.preventDefault(); event.stopPropagation();
	});
	draw(); show(search); void fresh.then(() => { if (popup.isConnected) draw(); });
}

// File Revisions: the commits of the file with their hash, date and author, and the message of the chosen one below them.
export async function showGitFileRevisions(host: GitWindowHost, window: GitWindowHandle, file: string): Promise<void> {
	const fresh = window.reload(); if (!window.repo()) await fresh;
	const repo = window.repo(); if (!repo) return;
	type Row = { id: string; author: string; date: string };
	const tab = 'file-revisions', ask = <T>(op: string, details: object) => host.request<T>(op, { key: repo.key, ...details });
	let rows: Row[];
	try { await ask('log', { tab, filters: { paths: [file] } }); rows = await ask<Row[]>('rows', { tab, from: 0, to: 399, longEdges: false }); }
	catch (error) { host.notify('error', 'The revisions of the file could not be read', (error as Error).message); return; }
	const { document, popup, close, show } = gitFilePopup(host, 'File Revisions', 'rb-gitb-revisions'), now = new Date();
	const table = gitPart(document, 'div', 'rb-gitb-table'), message = gitPart(document, 'textarea', 'rb-gitb-message');
	table.tabIndex = 0; table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', 'Revisions');
	message.readOnly = true; message.setAttribute('aria-label', 'Commit message');
	let chosen = -1, ticket = 0;
	const lines = rows.map((row, index) => {
		const line = gitPart(document, 'div', 'rb-gitb-revision'); line.setAttribute('role', 'option'); line.dataset.id = row.id;
		line.append(gitPart(document, 'span', 'rb-gitb-hash', row.id), gitPart(document, 'span', 'rb-gitb-date', gitWhen(row.date, now)), gitPart(document, 'span', 'rb-gitb-author', row.author));
		line.addEventListener('click', () => pick(index)); line.addEventListener('dblclick', () => compare());
		return line;
	});
	const pick = (index: number) => {
		if (index < 0 || index >= lines.length) return; chosen = index;
		lines.forEach((line, at) => line.setAttribute('aria-selected', String(at === index))); lines[index].scrollIntoView?.({ block: 'nearest' });
		const now = ++ticket; void ask<{ message: string }[]>('details', { ids: [rows[index].id] }).then(([commit]) => { if (now === ticket) message.value = commit?.message ?? ''; }, () => undefined);
	};
	const compare = () => { const row = rows[chosen]; if (!row) return; close(); window.actions.currentFileDiff(file, row.id); };
	table.addEventListener('keydown', event => {
		if (event.key === 'ArrowDown') pick(chosen + 1); else if (event.key === 'ArrowUp') pick(chosen - 1); else if (event.key === 'Enter') compare(); else return;
		event.preventDefault(); event.stopPropagation();
	});
	table.append(...lines.length ? lines : [gitPart(document, 'div', 'rb-gitb-none', 'No revisions of this file')]);
	popup.append(table, gitPart(document, 'div', 'rb-gitb-label', 'Commit message'), message); pick(0); show(table);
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
		fileDiff: tab => { const file = current(tab); if (file) window().actions.currentFileDiff(file); },
		addFile: tab => { const file = current(tab); return file ? window().actions.addFile(file) : undefined; },
		ignoreFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, false); if (written) await workbench.run('vscode.open', URI.file(written)); },
		excludeFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, true); if (written) await workbench.run('vscode.open', URI.file(written)); },
		currentRevision: tab => { const file = current(tab); return file ? showGitCurrentRevision(host, window(), file) : undefined; },
		rollbackFile: tab => { const file = current(tab); return file ? window().actions.rollbackDialog(file) : undefined; }, rollback: () => window().actions.rollbackDialog(),
		compareRevision: tab => { const file = current(tab); return file ? showGitFileRevisions(host, window(), file) : undefined; }, compareBranch: tab => { const file = current(tab); return file ? showGitCompareBranch(host, window(), file) : undefined; }, worktree: () => { const { actions } = window(); return actions.worktree(actions.current()); }, checkoutRevision: () => window().actions.checkoutRevision(),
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
