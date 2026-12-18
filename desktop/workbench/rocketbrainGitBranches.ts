import { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { createGitTree, gitButton, gitCount, gitFileRows, gitPart, gitRollbackCount } from './rocketbrainGitDialogs.js';
import type { GitFile, GitTreeRow } from './rocketbrainGitDialogs.js';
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

// The Commit tool window of IntelliJ IDEA 2026.3 (docs/desktop-03740-git-commit-window.md): Commit and Stash in the title, the tool
// bar, the changes and the unversioned files with boxes, then Amend, the message and the buttons. Only the checked files go into
// the commit.
export interface GitCommitLimits { on: boolean; body: number; subject: number | null }
interface GitCommitChanges { files: GitFile[]; unversioned: string[]; last: { author: string; message: string } | null; limits?: GitCommitLimits }
// The lines of a message past Settings > Version Control > Commit: Limit body line and Limit subject line. Without a limit of its
// own the first line follows the body limit.
export function gitCommitLimits(message: string, limits: GitCommitLimits | undefined): { line: number; over: number; limit: number }[] {
	if (!limits?.on) return [];
	return message.split(/\r?\n/).flatMap((line, index) => { const limit = index === 0 ? limits.subject ?? limits.body : limits.body; return line.length > limit ? [{ line: index + 1, over: line.length - limit, limit }] : []; });
}
export function gitLimitText(found: readonly { line: number; over: number; limit: number }[]): string {
	const shown = found.slice(0, 3).map(item => `Line ${item.line} is ${item.over} ${item.over === 1 ? 'character' : 'characters'} past ${item.limit}`);
	return shown.join(' · ') + (found.length > 3 ? ` · ${found.length - 3} more` : '');
}
// What to check when the window is opened by a command: every change (Commit…), the given files (Commit File…) or the files under a
// folder (Commit Directory…). A message given stands in the editor (Undo Commit, Fixup and Squash Into of the Git window).
export interface GitStash { ref: string; id: string; parent: string; date: number; message: string; branch: string | null }
interface GitStashFiles { id: string; files: GitFile[]; untracked: string[]; untrackedId: string | null }
// The Stash tab of the Commit tool window, there while the repository has stashes (IntelliJ IDEA 2026.3 with a stash;
// docs/desktop-03750-git-stash-tab.md): the stashes with their date and branch, the files of the selected one, Apply and Pop.
function createGitStashPane(host: GitWindowHost, ask: <T>(op: string, details?: object) => Promise<T>, module: () => string | undefined, done: () => Promise<void>) {
	const document = host.root.ownerDocument;
	const node = gitPart(document, 'div', 'rb-gitc-stash'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-stash-tools'), buttons = gitPart(document, 'div', 'rb-gitc-buttons rb-gitc-stash-buttons');
	const apply = gitPart(document, 'button', 'rb-dialog-button rb-dialog-primary', 'Apply'), pop = gitPart(document, 'button', 'rb-dialog-button', 'Pop');
	const help = gitPart(document, 'span', 'codicon codicon-question rb-gitc-help');
	let stashes: GitStash[] = [], shown: GitStashFiles | undefined, ticket = 0;
	const name = (file: string) => file.split('/').at(-1)!;
	const current = () => { const [row] = list.picked(); return stashes.find(stash => stash.ref === row?.key); };
	const fileRows = (): GitTreeRow[] => !shown ? [] : [...gitFileRows(shown.files, { module: module(), directory: true }),
		...shown.untracked.length ? [{ key: 'untracked', text: `Untracked files on ${current()?.branch ?? 'HEAD'}`, detail: gitCount(shown.untracked.length, 'file'),
			rows: gitFileRows(shown.untracked.map(path => ({ status: '?', path })), { directory: true, id: 'new:' }) }] : []];
	// A file of the stash beside the commit the stash was made on; a file Git did not know beside nothing.
	const diff = (file: GitFile, tab = false) => {
		if (!shown) return; const untracked = file.status === '?', { id, untrackedId } = shown;
		void ask('diff', { file: untracked ? { status: 'A', path: file.path } : file, left: `${id}^1`, right: untracked ? untrackedId : id, title: name(file.path), tab })
			.catch(failure => host.notify('error', 'The file could not be compared', (failure as Error).message));
	};
	const pickedFiles = () => files.picked().filter(row => row.data).map(row => row.data as GitFile);
	const firstFiles = () => { const all = (rows: GitTreeRow[]): GitFile[] => rows.flatMap(row => row.rows ? all(row.rows) : row.data ? [row.data as GitFile] : []); return all(fileRows()); };
	const showDiff = (tab = false) => { for (const file of (pickedFiles().length ? pickedFiles() : firstFiles()).slice(0, 20)) diff(file, tab); };
	const unstash = async (pop: boolean) => {
		const stash = current(); if (!stash) return;
		try { await ask('action', { name: 'unstash', args: { ref: stash.ref, id: stash.id, pop } }); }
		catch (failure) { host.notify('error', pop ? 'Pop failed' : 'Apply failed', (failure as Error).message); return; }
		await done();
	};
	const menu = (point: { x: number; y: number }) => {
		const one = current(); if (!one) return;
		const row = (title: string, run?: () => void, key?: string): RecordedMenuEntry => ({ title, run, ...key ? { key } : {} });
		host.menu(point, 'Stash', [row('Pop', () => void unstash(true)), row('Apply', () => void unstash(false)), row('Unstash…'), row('Drop', undefined, 'Delete'), row('Clear'), '-',
			row('Show Diff', () => showDiff(), 'Ctrl+D'), row('Show Diff in a New Tab', () => showDiff(true))]);
	};
	const read = async () => {
		const stash = current(), now = ++ticket; if (!stash) { shown = undefined; draw(); return; }
		try { const found = await ask<GitStashFiles>('stashFiles', { id: stash.id }); if (now === ticket) { shown = found; draw(); } }
		catch (failure) { if (now === ticket) { shown = undefined; draw(); host.notify('error', 'The stash could not be read', (failure as Error).message); } }
	};
	const list = createGitTree(document, { label: 'Stashes', select: () => void read(), menu: (_rows, point) => menu(point),
		key: event => { if (event.key.toLowerCase() === 'd' && event.ctrlKey && !event.shiftKey && !event.altKey) { showDiff(); return true; } return false; } });
	const files = createGitTree(document, { label: 'Changes', many: true, closed: new Set(['untracked']), open: row => { if (row.data) diff(row.data as GitFile); },
		menu: (_rows, point) => host.menu(point, 'Changes', [{ title: 'Show Diff', key: 'Ctrl+D', run: () => showDiff() }, { title: 'Show Diff in a New Tab', run: () => showDiff(true) }]) });
	const draw = () => {
		files.show(fileRows()); showButton.disabled = !shown || !firstFiles().length;
		apply.disabled = pop.disabled = !current();
	};
	const showButton = gitButton(document, 'diff', 'Show Diff', () => showDiff()), group = gitButton(document, 'list-tree', 'Group By', () => {}); group.disabled = true;
	tools.append(showButton, group, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => files.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => files.setAll(false)));
	apply.type = pop.type = 'button'; apply.addEventListener('click', () => void unstash(false)); pop.addEventListener('click', () => void unstash(true));
	help.title = 'Apply brings the changes back and keeps the stash. Pop brings them back and takes the stash out of the list.';
	buttons.append(apply, pop, help);
	const upper = gitPart(document, 'div', 'rb-gitc-stash-list'), lower = gitPart(document, 'div', 'rb-gitc-stash-files');
	upper.append(list.node); lower.append(files.node); node.append(upper, tools, lower, buttons);
	return {
		node,
		show(found: GitStash[]) {
			const before = current()?.ref; stashes = found;
			list.show(found.map(stash => ({ key: stash.ref, text: stash.message, detail: gitRevisionTime(stash.date), right: stash.branch ?? undefined, className: 'rb-gitc-stash-row' })));
			const keep = found.find(stash => stash.ref === before) ?? found[0]; if (keep) list.select(keep.ref); else { shown = undefined; draw(); }
		},
		focus() { list.node.focus(); },
	};
}
export interface GitCommitOpen { all?: boolean; only?: readonly string[]; under?: string; message?: string; stash?: boolean }
export function createGitCommitWindow(host: GitWindowHost, window: GitWindowHandle) {
	const document = host.root.ownerDocument, view = document.defaultView!;
	const node = gitPart(document, 'div', 'rb-gitw rb-gitc'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-tools'), lower = gitPart(document, 'div', 'rb-gitc-lower');
	const amendRow = gitPart(document, 'div', 'rb-gitc-amend'), amend = gitPart(document, 'input'), amendLabel = gitPart(document, 'label', 'rb-gitc-amend-label', 'Amend');
	const lastLink = gitPart(document, 'button', 'rb-gitc-link', 'last commit'), count = gitPart(document, 'span', 'rb-gitc-count'), message = gitPart(document, 'textarea', 'rb-gitc-message');
	const author = gitPart(document, 'div', 'rb-gitc-author'), limit = gitPart(document, 'div', 'rb-gitc-limit'), error = gitPart(document, 'div', 'rb-gitc-error'), buttons = gitPart(document, 'div', 'rb-gitc-buttons');
	const commit = gitPart(document, 'button', 'rb-dialog-button rb-dialog-primary', 'Commit'), commitPush = gitPart(document, 'button', 'rb-dialog-button', 'Commit and Push…');
	let changes: GitCommitChanges = { files: [], unversioned: [], last: null }, strip: HTMLElement | undefined, header: HTMLButtonElement | undefined;
	let stashes: GitStash[] = [], tab: 'commit' | 'stash' = 'commit', stashFocus = false;
	let before = new Set<string>(), ticket = 0, wantsFocus = false, stale = true, waiting = 0, pending: GitCommitOpen | undefined, filled: string | undefined, kept = '';
	const closed = new Set(['unversioned']), all = (row: GitTreeRow): GitTreeRow[] => [row, ...(row.rows ?? []).flatMap(all)], leaves = (row: GitTreeRow) => all(row).filter(item => !item.rows);
	const name = (file: string) => file.split('/').at(-1)!, folder = (file: string) => file.includes('/') ? file.slice(0, file.lastIndexOf('/')).replace(/\//g, '\\') : undefined;
	const top = (): GitTreeRow[] => [{ key: 'changes', text: 'Changes', className: 'rb-gitc-group', detail: changes.files.length ? gitCount(changes.files.length, 'file') : undefined, rows: gitFileRows(changes.files, { directory: false }) },
		...changes.unversioned.length ? [{ key: 'unversioned', text: 'Unversioned Files', className: 'rb-gitc-group', detail: gitCount(changes.unversioned.length, 'file'),
			rows: changes.unversioned.map(file => ({ key: `new:${file}`, text: name(file), file: name(file), detail: folder(file), color: 'var(--vscode-gitDecoration-untrackedResourceForeground)', data: { status: '?', path: file } })) }] : []];
	const rows = () => top().flatMap(all);
	const ask = <T>(op: string, details: object = {}) => { const repo = window.repo(); if (!repo) throw Error('There is no Git repository in this project.'); return host.request<T>(op, { key: repo.key, ...details }); };
	const diff = (file: GitFile) => void Promise.resolve().then(() => ask('diff', { file: file.status === '?' ? { status: 'A', path: file.path } : file, left: 'HEAD', local: true, title: name(file.path) })).catch(failure => host.notify('error', 'The file could not be compared', (failure as Error).message));
	const tree = createGitTree(document, { label: 'Changes', checks: true, many: true, closed, open: row => { if (row.data) diff(row.data as GitFile); }, check: () => { settle(); draw(); } });
	// The row the user turned decides for the rows below it; a row with rows below it is checked when all of them are.
	const settle = () => {
		const now = tree.checked, list = rows();
		for (const row of list) if (now.has(row.key) !== before.has(row.key)) for (const item of all(row)) if (now.has(row.key)) now.add(item.key); else now.delete(item.key);
		for (const row of [...list].reverse()) if (row.rows) { if (row.rows.length && leaves(row).every(item => now.has(item.key))) now.add(row.key); else now.delete(row.key); }
		before = new Set(now); say();
	};
	const chosen = () => rows().filter(row => !row.rows && tree.checked.has(row.key)).map(row => row.data as GitFile);
	const say = (text = '') => { error.replaceChildren(...text ? [gitPart(document, 'span', 'codicon codicon-error'), gitPart(document, 'span', '', text)] : []); error.hidden = !text; };
	const draw = () => {
		const files = chosen(), tracked = files.filter(file => file.status !== '?');
		count.textContent = [gitRollbackCount(tracked), files.length > tracked.length ? `${files.length - tracked.length} unversioned` : ''].filter(Boolean).join(', ');
		tree.show(top()); press();
	};
	const press = () => {
		const amending = amend.checked; amend.disabled = !changes.last;
		commit.textContent = amending ? 'Amend Commit' : 'Commit'; commitPush.textContent = amending ? 'Amend Commit and Push…' : 'Commit and Push…';
		author.replaceChildren(...amending && changes.last ? [gitPart(document, 'span', '', 'By '), gitPart(document, 'span', 'rb-gitc-name', changes.last.author)] : []); author.hidden = !amending;
		limit.textContent = gitLimitText(gitCommitLimits(message.value, changes.limits)); limit.hidden = !limit.textContent;
	};
	const reload = async () => {
		const now = ++ticket; stale = false;
		if (!window.repo()) await window.reload();
		let found: GitCommitChanges, list: GitStash[];
		try { [found, list] = await Promise.all([ask<GitCommitChanges>('changes'), ask<GitStash[]>('stashes').catch(() => [])]); }
		catch (failure) { if (now === ticket) host.notify('error', 'The changes could not be read', (failure as Error).message); return; }
		if (now !== ticket) return;
		stashes = list; stash.show(list); turn(stashFocus ? 'stash' : tab, stashFocus); stashFocus = false;
		changes = found; const known = new Set(rows().map(row => row.key));
		for (const key of [...tree.checked]) if (!known.has(key)) tree.checked.delete(key);
		if (pending) { const { all: every, only, under } = pending; pending = undefined; tree.checked.clear();
			for (const row of rows()) { const file = row.data as GitFile | undefined; if (!file) continue;
				if (every && file.status !== '?' || only?.some(path => path === file.path || path === file.previous) || under !== undefined && (under === '' || file.path.startsWith(under + '/'))) tree.checked.add(row.key); } }
		for (const row of [...rows()].reverse()) if (row.rows) { if (row.rows.length && leaves(row).every(item => tree.checked.has(item.key))) tree.checked.add(row.key); else tree.checked.delete(row.key); }
		before = new Set(tree.checked); draw();
	};
	const later = () => { view.clearTimeout(waiting); waiting = view.setTimeout(() => void reload(), 300); };
	// The checked files, the message and Amend go to Git; the unversioned ones are added first.
	const run = async (push: boolean) => {
		const files = chosen(), text = message.value, amending = amend.checked;
		if (!text.trim()) { say(files.length || amending ? 'Specify commit message' : 'Select files to commit and specify commit message'); return; }
		if (!files.length && !amending) { say('Select files to commit'); return; }
		say(); commit.disabled = commitPush.disabled = true;
		try {
			await ask('action', { name: 'commitFiles', args: { paths: files.flatMap(file => file.previous ? [file.path, file.previous] : [file.path]), add: files.filter(file => file.status === '?').map(file => file.path), message: text, amend: amending } });
		} catch (failure) { host.notify('error', 'Commit failed', (failure as Error).message); return; }
		finally { commit.disabled = commitPush.disabled = false; }
		const summary = text.trim().split(/\r?\n/)[0];
		host.notify('info', files.length ? `${gitCount(files.length, 'file')} committed: ${summary}` : `Commit amended: ${summary}`);
		message.value = ''; amend.checked = false; filled = undefined; tree.checked.clear(); before = new Set(); await reload();
		if (push) await window.actions.push();
	};
	amend.type = 'checkbox'; amend.id = 'rb-gitc-amend'; amendLabel.htmlFor = amend.id; amend.setAttribute('aria-label', 'Amend');
	lastLink.type = 'button'; lastLink.disabled = true; lastLink.append(gitPart(document, 'span', 'codicon codicon-chevron-down'));
	const history = gitButton(document, 'history', 'Commit Message History', () => {}); history.disabled = true;
	// Amend brings the message of the last commit into an empty editor, and takes it away again while it is not changed.
	amend.addEventListener('change', () => {
		if (amend.checked && changes.last && !message.value.trim()) { kept = message.value; message.value = filled = changes.last.message; message.focus(); message.select(); }
		else if (!amend.checked && filled !== undefined) { if (message.value === filled) message.value = kept; filled = undefined; }
		say(); press();
	});
	message.placeholder = 'Commit Message'; message.spellcheck = false; message.setAttribute('aria-label', 'Commit Message');
	message.addEventListener('input', () => { say(); press(); });
	commit.type = commitPush.type = 'button'; commit.addEventListener('click', () => void run(false)); commitPush.addEventListener('click', () => void run(true));
	const options = gitButton(document, 'gear', 'Show Commit Options', () => {}); options.disabled = true;
	amendRow.append(amend, amendLabel, lastLink, history, gitPart(document, 'span', 'rb-gitw-fill'), count); buttons.append(commit, commitPush, gitPart(document, 'span', 'rb-gitw-fill'), options);
	lower.append(amendRow, message, author, limit, error, buttons);
	const selected = () => tree.picked().filter(row => row.data).map(row => row.data as GitFile);
	const off = (icon: string, label: string) => { const button = gitButton(document, icon, label, () => {}); button.disabled = true; return button; };
	tools.append(gitButton(document, 'refresh', 'Refresh', () => void reload()),
		gitButton(document, 'discard', 'Rollback…', () => { const files = selected().filter(file => file.status !== '?'); void window.actions.rollbackDialog(files.length ? files.map(file => file.path) : undefined); }),
		gitButton(document, 'diff', 'Show Diff', () => { const [file] = selected(); if (file) diff(file); }), off('archive', 'Shelve Silently'), off('eye', 'View Options'), gitPart(document, 'span', 'rb-gitw-bar'),
		off('target', 'Select Opened File in Changes View'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
	const box = gitPart(document, 'div', 'rb-gitc-tree'); box.append(tree.node);
	const page = gitPart(document, 'div', 'rb-gitc-page'); page.append(tools, box, lower);
	const stash = createGitStashPane(host, ask, () => host.mode() === 'java' ? window.repo()?.name : undefined, () => reload());
	node.append(page, stash.node); stash.node.hidden = true; say(); press();
	const focus = () => { if (node.isConnected) { wantsFocus = false; message.focus(); } else wantsFocus = true; };
	// The Commit and Stash tabs stand in place of the name of the tool window while the repository has stashes; without stashes the
	// window has its name only (IntelliJ IDEA 2026.3 with and without a stash).
	const drawTabs = () => {
		const title = header?.parentElement;
		if (!title || !stashes.length) { strip?.remove(); title?.classList.remove('rb-gitc-title'); title?.parentElement?.classList.remove('rb-terminal-header'); return; }
		if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Commit'); }
		const item = (text: string, which: 'commit' | 'stash') => {
			const on = tab === which, made = gitPart(document, 'div', `rb-terminal-tab${on ? ' rb-selected' : ''}`); made.setAttribute('role', 'tab'); made.setAttribute('aria-selected', String(on)); made.setAttribute('aria-label', text);
			made.append(gitPart(document, 'span', 'rb-terminal-tab-label', text)); made.addEventListener('click', event => { event.stopPropagation(); turn(which, true); }); return made;
		};
		strip.replaceChildren(item('Commit', 'commit'), item('Stash', 'stash'));
		title.classList.add('rb-gitc-title'); title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild);
	};
	const turn = (which: 'commit' | 'stash', focusIt = false) => {
		tab = which === 'stash' && stashes.length ? 'stash' : 'commit'; page.hidden = tab !== 'commit'; stash.node.hidden = tab !== 'stash'; drawTabs();
		if (focusIt && node.isConnected) { if (tab === 'stash') stash.focus(); else message.focus(); }
	};
	return {
		node, reload,
		// Commit…, Commit File… and Commit Directory…: the window shows the changes read again, with these checked.
		async open(request: GitCommitOpen = {}) {
			if (typeof request.message === 'string') { message.value = request.message; filled = undefined; press(); }
			// Unstash Changes… opens the Stash tab with the focus in the stashes.
			if (request.stash) { stashFocus = true; await reload(); return; }
			if (tab !== 'commit') turn('commit');
			pending = request.all || request.only || request.under !== undefined ? request : undefined; focus(); await reload();
		},
		changed(event?: { what?: string }) { if (event?.what !== 'changes' && event?.what !== 'repository') return; if (node.isConnected) later(); else stale = true; },
		attach(body: HTMLElement | undefined) { if (!body || node.parentElement === body) return; body.classList.add('rb-gitw-body'); body.append(node); if (stale) void reload(); if (wantsFocus) focus(); },
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); title?.classList.remove('rb-gitc-title'); } return; }
			header = button; drawTabs();
		},
		dispose() { view.clearTimeout(waiting); strip?.remove(); node.remove(); },
	};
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
	// The view of the Commit tool window.
	commitPane(): HTMLElement | undefined;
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
	let committing: ReturnType<typeof createGitCommitWindow> | undefined; const commitWindow = () => committing ??= createGitCommitWindow(host, window());
	const showCommit = async (request: GitCommitOpen) => { await workbench.run('rocketbrain.gitCommit.focus'); await commitWindow().open(request); };
	const branches = async () => { if (closePopup) { const close = closePopup; closePopup = undefined; if (workbench.root.querySelector('.rb-gitb')) { close(); return; } } closePopup = await showGitBranches(host, window(), workbench.widget(), () => void workbench.run('rocketbrain.vcs.commit.show')); };
	const focus = () => workbench.run('rocketbrain.gitLog.focus');
	// The path of the editor's file, or of the file of the tab whose menu ran the row, in the repository of the Git window, with forward slashes.
	const current = (tab?: unknown) => {
		const file = (URI.isUri(tab) && tab.scheme === 'file' ? tab.fsPath : workbench.file())?.replace(/\\/g, '/'), root = window().repo()?.root.replace(/\\/g, '/').replace(/\/+$/, '');
		return file && root && file.toLowerCase().startsWith(root.toLowerCase() + '/') ? file.slice(root.length + 1) : undefined;
	};
	// A folder of the repository from its root, '' for the root itself.
	const currentFolder = (tab?: unknown) => {
		const folder = URI.isUri(tab) && tab.scheme === 'file' ? tab.fsPath.replace(/\\/g, '/').replace(/\/+$/, '') : undefined, root = window().repo()?.root.replace(/\\/g, '/').replace(/\/+$/, '');
		return folder && root && folder.toLowerCase() === root.toLowerCase() ? '' : current(tab);
	};
	const tasks: Record<string, (argument?: unknown) => unknown> = {
		branches, push: () => window().actions.push(), update: () => window().actions.updateProject(), fetch: () => window().actions.fetch(), newBranch: () => window().actions.newBranch(), newTag: () => { const head = window().repo()?.refs.head; return head ? window().actions.newTag(head) : undefined; },
		remotes: () => window().actions.remotes(), pull: () => window().actions.pullDialog(), merge: () => window().actions.mergeDialog(), rebase: () => window().actions.rebaseDialog(), resetHead: () => window().actions.resetHead(),
		stash: () => window().actions.stashDialog(), fileHistory: async tab => { const file = current(tab); if (file) { await focus(); window().showHistory({ file, id: null }); } },
		fileDiff: tab => { const file = current(tab); if (file) window().actions.currentFileDiff(file); },
		commitWindow: argument => showCommit({ all: true, ...argument && typeof argument === 'object' && typeof (argument as { message?: unknown }).message === 'string' ? { message: (argument as { message: string }).message } : {} }),
		commitFile: tab => { const file = current(tab); return file ? showCommit({ only: [file] }) : undefined; }, commitDirectory: tab => { const folder = currentFolder(tab); return folder !== undefined ? showCommit({ under: folder }) : undefined; },
		commitRefresh: () => commitWindow().reload(), unstash: () => showCommit({ stash: true }),
		addFile: tab => { const file = current(tab); return file ? window().actions.addFile(file) : undefined; },
		ignoreFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, false); if (written) await workbench.run('vscode.open', URI.file(written)); },
		excludeFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, true); if (written) await workbench.run('vscode.open', URI.file(written)); },
		currentRevision: tab => { const file = current(tab); return file ? showGitCurrentRevision(host, window(), file) : undefined; },
		rollbackFile: tab => { const file = current(tab); return file ? window().actions.rollbackDialog(file) : undefined; }, rollback: () => window().actions.rollbackDialog(),
		compareRevision: tab => { const file = current(tab); return file ? showGitFileRevisions(host, window(), file) : undefined; }, compareBranch: tab => { const file = current(tab); return file ? showGitCompareBranch(host, window(), file) : undefined; }, worktree: () => { const { actions } = window(); return actions.worktree(actions.current()); }, checkoutRevision: () => window().actions.checkoutRevision(),
		show: async target => { if (target) await window().showCommit(target as { commit: string }); else window().focus(); }, history: async file => { await focus(); window().showHistory({ file: String(file), id: null }); }, tab: name => window().tab(name as 'next'),
	};
	const commands = [CommandsRegistry.registerCommand('rocketbrain.desktop.gitWindowChanged', (_: ServicesAccessor, event?: { what?: string }) => { committing?.changed(event); if (event?.what === 'changes') return; made?.changed(event); if (event?.what !== 'console') workbench.refreshWidget(); }),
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
		updateCommit(button: HTMLButtonElement, shown: boolean) { if (!committing && !shown) return; commitWindow().header(button, shown); if (shown) commitWindow().attach(workbench.commitPane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const command of commands) command.dispose(); closePopup?.(); committing?.dispose(); made?.dispose(); },
	};
}
// END ROCKETBRAIN GIT BRANCHES
