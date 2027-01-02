import { URI } from '../../base/common/uri.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { createGitTree, gitButton, gitCount, gitFileRows, gitGroupBy, gitPart, gitRollbackCount, gitShortId, gitStatusColor, gitThrough, gitTreeLeaves, showGitConfirm, showGitExcluded, showGitLineSeparators, showGitPatch, showGitUnstash } from './rocketbrainGitDialogs.js';
import { createGitChangesWindow } from './rocketbrainGitChanges.js';
import { askGitListDelete, gitChangesMenu, gitListKey, gitListsOf, showGitChangelistForm } from './rocketbrainGitChangelists.js';
import type { GitChangelist, GitChangelistChoice, GitChangesActions, GitChangesTarget } from './rocketbrainGitChangelists.js';
import type { GitFile, GitTreeRow, GitUnstash } from './rocketbrainGitDialogs.js';
import { gitMessagesOf, gitPatchMade, gitSettingsOf } from './rocketbrainGitMenus.js';
import type { GitLink, GitMark, GitRepo, GitWindowHost } from './rocketbrainGitMenus.js';
import type { GitSelectionRequest, GitSelectionRow } from './rocketbrainGitSelectionHistory.js';
import { createGitShelfPane, gitListTarget, gitPatchName, showGitApplyPatch, showGitShelve } from './rocketbrainGitShelf.js';
import type { GitPatchRead, GitShelf, GitShelveChanges } from './rocketbrainGitShelf.js';
import { createGitWindow, gitBranchRows, gitWhen, gitWindowStorageKey } from './rocketbrainGitWindow.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT BRANCHES
// The popup of the branch widget in the title bar, and what ties the Git tool window to the workbench.

type GitWindowHandle = ReturnType<typeof createGitWindow>;
// The popups of branches grow at their lower right corner, and keep the size until Restore Popup Size.
function gitPopupSize(popup: HTMLElement, option: GitWindowHandle['option'], name: 'popupSize' | 'compareSize') {
	const document = popup.ownerDocument, view = document.defaultView!, corner = gitPart(document, 'div', 'rb-gitb-corner'), kept = option(name) as { width?: unknown; height?: unknown } | null | undefined;
	const set = (width: number, height: number) => { popup.style.width = `${Math.round(width)}px`; popup.style.height = `${Math.round(height)}px`; };
	if (typeof kept?.width === 'number' && typeof kept.height === 'number') set(Math.min(kept.width, view.innerWidth - 16), Math.min(kept.height, view.innerHeight - 16));
	corner.addEventListener('mousedown', event => event.preventDefault());
	corner.addEventListener('pointerdown', event => {
		if (event.button) return; event.preventDefault(); corner.setPointerCapture?.(event.pointerId);
		const box = popup.getBoundingClientRect(), from = { x: event.clientX - box.width, y: event.clientY - box.height };
		const move = (next: PointerEvent) => set(Math.max(260, Math.min(view.innerWidth - box.left - 8, next.clientX - from.x)), Math.max(180, Math.min(view.innerHeight - box.top - 8, next.clientY - from.y)));
		const end = () => { corner.removeEventListener('pointermove', move); corner.removeEventListener('pointerup', end); corner.removeEventListener('pointercancel', end); const now = popup.getBoundingClientRect(); option(name, { width: Math.round(now.width), height: Math.round(now.height) }); };
		corner.addEventListener('pointermove', move); corner.addEventListener('pointerup', end); corner.addEventListener('pointercancel', end);
	});
	popup.append(corner);
	return { restore() { option(name, null); popup.style.width = popup.style.height = ''; } };
}
// Branches: a search box with Fetch and Settings, the actions of the project, then Recent, Local, Remote and Tags.
export async function showGitBranches(host: GitWindowHost, window: GitWindowHandle, anchor: HTMLElement, commit: () => void): Promise<(() => void) | undefined> {
	// What is known is shown at once, and read again behind it.
	const fresh = window.reload(); if (!window.repo()) await fresh;
	if (!window.repo()) { host.notify('info', 'This project has no Git repository'); return undefined; }
	const document = host.root.ownerDocument, view = document.defaultView!, { actions } = window, option = (name: string) => window.option(name) !== false;
	const popup = gitPart(document, 'div', 'rb-gitb'), head = gitPart(document, 'div', 'rb-gitb-head'), box = gitPart(document, 'div', 'rb-gitw-searching'), search = gitPart(document, 'input', 'rb-gitw-search'), closed = new Set(['local', 'remote', 'tags']);
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Git Branches');
	search.type = 'text'; search.placeholder = 'Search for branches and actions'; search.setAttribute('aria-label', search.placeholder); search.spellcheck = false;
	let watch: ResizeObserver | undefined;
	const close = () => { popup.remove(); watch?.disconnect(); document.removeEventListener('pointerdown', outside, true); };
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
			// While a merge, a rebase or a cherry-pick runs, its rows come first in the group of New Branch… (docs/desktop-03850-git-rebase-state.md,
			// docs/desktop-03890-git-cherry-pick-state.md).
			...repo.during === 'merge' ? [row('Abort Merge', undefined, undefined, () => void actions.abortMerge(), true)]
				: repo.during === 'cherry-pick' ? [row('Abort Cherry-Pick', undefined, undefined, () => void actions.abortCherryPick(), true)]
				: repo.during === 'revert' ? [row('Abort Revert', undefined, undefined, () => void actions.abortRevert(), true)]
				: repo.during === 'rebase' ? [row('Abort Rebase', undefined, undefined, () => void actions.abortRebase(), true),
					row('Continue Rebase', undefined, undefined, () => void actions.continueRebase()), row('Skip Commit', undefined, undefined, () => void actions.skipCommit())] : [],
			row('New Branch…', 'add', 'Ctrl+Alt+N', () => void actions.newBranch(), !['merge', 'rebase', 'cherry-pick', 'revert'].includes(repo.during ?? '')), row('New Worktree…', 'repo-forked', undefined, () => void actions.worktree(actions.current())), row('Checkout Tag or Revision…', undefined, undefined, () => void actions.checkoutRevision())];
		const found = !query ? list : option('popupActions') ? list.filter(item => item.text.toLowerCase().includes(query.toLowerCase())).map(item => ({ ...item, gap: false })) : [];
		const branches = gitBranchRows(repo, { folders: option('popupFolders'), tags: option('popupTags'), query, recent: option('popupRecent') && !query, right: true });
		if (query) for (const key of ['local', 'remote', 'tags']) closed.delete(key); if (branches[0] && found.length) branches[0] = { ...branches[0], gap: true };
		tree.show([...found, ...branches]); if (query) { const first = tree.rows().find(item => !item.rows); if (first) tree.select(first.key); }
	};
	// Fetch may ask for a name and a password in a dialog, and the popup waits for it.
	let isFetching = false; const fetch = gitButton(document, 'repo-fetch', 'Fetch', () => { isFetching = true; void actions.fetch().finally(() => { isFetching = false; }).then(() => window.reload()).then(draw); }); fetch.disabled = !window.repo()!.refs.remotes.length;
	const flag = (title: string, name: string) => { const on = option(name); return { title, checked: on, run: () => { window.option(name, !on); draw(); } }; };
	const gear = gitButton(document, 'gear', 'Settings', button => { const at = button.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Branches popup settings', [flag('Show Actions in Search Results', 'popupActions'), '-', flag('Group by Directory', 'popupFolders'), flag('Show Recent Branches', 'popupRecent'), flag('Show Tags', 'popupTags'), { title: 'Restore Popup Size', run: () => size.restore() }]); });
	box.append(gitPart(document, 'span', 'codicon codicon-search'), search); head.append(box, fetch, gear); popup.append(head, tree.node); const size = gitPopupSize(popup, window.option, 'popupSize');
	search.addEventListener('input', () => { if (!search.value) for (const key of ['local', 'remote', 'tags']) closed.add(key); draw(); });
	popup.addEventListener('keydown', event => {
		if (event.key === 'Escape') { close(); anchor.focus(); } else if (event.target === search && event.key === 'ArrowDown') { const [chosen] = tree.picked(), first = chosen ?? tree.rows()[0]; tree.node.focus(); if (first) tree.select(first.key); }
		else if (event.target === search && event.key === 'Enter') { const [row] = tree.picked(); if (row) open(row); } else return; event.preventDefault(); event.stopPropagation();
	});
	draw(); host.root.append(popup); void fresh.then(() => { if (popup.isConnected) draw(); }); const at = anchor.getBoundingClientRect();
	popup.style.left = `${Math.max(8, Math.min(at.left, view.innerWidth - popup.offsetWidth - 8))}px`;
	// Below the button; from the status bar's widget there is no room below, so the popup is pushed up into the window, as the original
	// pushes it into the screen (docs/desktop-04330-git-branch-widget.md).
	if (view.innerHeight - at.bottom - 16 >= Math.min(popup.offsetHeight, 160)) { popup.style.top = `${at.bottom + 2}px`; popup.style.maxHeight = `${Math.max(160, view.innerHeight - at.bottom - 16)}px`; }
	else {
		const pushUp = () => { popup.style.top = `${Math.max(8, view.innerHeight - popup.offsetHeight - 8)}px`; };
		popup.style.maxHeight = `${Math.max(160, view.innerHeight - 16)}px`; pushUp();
		// A group opened afterwards makes the popup taller; it is pushed up again (installed 0.436.0, docs/desktop-04370-diagram-label-clear.md).
		if (view.ResizeObserver) { watch = new view.ResizeObserver(pushUp); watch.observe(popup); }
	}
	document.addEventListener('pointerdown', outside, true);
	endWithFocus(popup, close, () => anchor.focus(), place => !!place.closest('.rb-tool-window-context-menu') || isFetching && !!place.closest('.rb-dialog-backdrop'));
	search.focus(); return close;
}

// Git ▸ Current File ▸ Compare with Revision… and Compare with Branch or Tag…: a popup over the editors, as in IntelliJ IDEA 2026.3
// (docs/desktop-03700-git-compare-file.md). What is chosen there is compared with the file on the disk.
function gitFilePopup(host: GitWindowHost, label: string, kind: string, { titled = true, place = 'editor' }: { titled?: boolean; place?: 'editor' | 'window' } = {}) {
	const document = host.root.ownerDocument, popup = gitPart(document, 'div', `rb-gitb ${kind}`), previous = document.activeElement as HTMLElement | null;
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', label); if (titled) popup.append(gitPart(document, 'div', 'rb-gitb-title', label));
	// A menu that a button of the popup opened belongs to it.
	const isMenu = (place: Element) => !!place.closest?.('.rb-tool-window-context-menu'), outside = (event: Event) => { if (!popup.contains(event.target as Node) && !isMenu(event.target as Element)) close(false); };
	const close = (back = true) => { popup.remove(); document.removeEventListener('pointerdown', outside, true); if (back) previous?.focus?.(); };
	popup.addEventListener('keydown', event => { if (event.key !== 'Escape') return; close(); event.preventDefault(); event.stopPropagation(); });
	const show = (focus: HTMLElement) => {
		// In the middle of the editors (a Rocketbrain decision; the original placed it near the editor), or of the window as observed.
		host.root.append(popup); const area = (place === 'editor' && host.root.querySelector('.part.editor') || host.root).getBoundingClientRect();
		popup.style.left = `${Math.max(8, Math.round(area.left + (area.width - popup.offsetWidth) / 2))}px`; popup.style.top = `${Math.max(8, Math.round(area.top + (area.height - popup.offsetHeight) / 2))}px`;
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => close(false), () => previous?.focus?.(), isMenu); focus.focus();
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
// chosen: what the branch or tag is for, the diff of the file when it is not given (a folder opens the files that differ there).
export async function showGitCompareBranch(host: GitWindowHost, window: GitWindowHandle, file: string, chosen?: (name: string) => void): Promise<void> {
	const fresh = window.reload(); if (!window.repo()) await fresh;
	if (!window.repo()) return;
	const { document, popup, close, show } = gitFilePopup(host, 'Select Branch to Compare', 'rb-gitb-compare'), closed = new Set(['local', 'remote', 'tags']);
	const head = gitPart(document, 'div', 'rb-gitb-head'), box = gitPart(document, 'div', 'rb-gitw-searching'), search = gitPart(document, 'input', 'rb-gitw-search');
	search.type = 'text'; search.placeholder = 'Search for branches and tags'; search.setAttribute('aria-label', search.placeholder); search.spellcheck = false;
	const option = (name: string) => window.option(name) !== false;
	const compare = (row: GitTreeRow) => { const mark = row.data as GitMark | undefined; if (!mark?.kind) return; close(); if (chosen) chosen(mark.name); else window.actions.currentFileDiff(file, mark.name); };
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
		const rows = gitBranchRows(repo, { folders: option('popupFolders'), tags: option('popupTags'), query, recent: option('popupRecent') && !query }).filter(row => row.key !== 'head')
			.map(row => row.key === 'recent' && row.rows ? { ...row, rows: row.rows.filter(item => item.key !== `recent|local:${current}`) } : row).filter(row => row.key !== 'recent' || row.rows?.length);
		tree.show(rows); const first = tree.rows().find(item => !item.rows); if (first) tree.select(first.key);
	};
	// The rows are those of the Branches popup, and so are the choices.
	const flag = (title: string, name: string) => { const on = option(name); return { title, checked: on, run: () => { window.option(name, !on); draw(); } }; };
	const gear = gitButton(document, 'gear', 'Settings', button => { const at = button.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Settings', [flag('Group by Directory', 'popupFolders'), flag('Show Recent Branches', 'popupRecent'), flag('Show Tags', 'popupTags'), { title: 'Restore Popup Size', run: () => size.restore() }]); });
	box.append(gitPart(document, 'span', 'codicon codicon-search'), search); head.append(box, gear); popup.append(head, tree.node); const size = gitPopupSize(popup, window.option, 'compareSize');
	search.addEventListener('input', () => { if (!search.value) for (const key of ['local', 'remote', 'tags']) closed.add(key); draw(); });
	search.addEventListener('keydown', event => {
		if (event.key === 'ArrowDown') { const [row] = tree.picked(), first = row ?? tree.rows()[0]; tree.node.focus(); if (first) tree.select(first.key); }
		else if (event.key === 'Enter') { const [row] = tree.picked(); if (row) compare(row); } else return; event.preventDefault(); event.stopPropagation();
	});
	draw(); show(search); void fresh.then(() => { if (popup.isConnected) draw(); });
}

// File Revisions: the commits of the file with their hash, date and author, and the message of the chosen one below them. A folder
// ('' for the root) has its own commits there too, and chosen tells what its revision is for.
export async function showGitFileRevisions(host: GitWindowHost, window: GitWindowHandle, file: string, chosen?: (id: string) => void): Promise<void> {
	const fresh = window.reload(); if (!window.repo()) await fresh;
	const repo = window.repo(); if (!repo) return;
	type Row = { id: string; author: string; date: string };
	const tab = 'file-revisions', ask = <T>(op: string, details: object) => host.request<T>(op, { key: repo.key, ...details });
	let rows: Row[];
	try { await ask('log', { tab, filters: file ? { paths: [file] } : {} }); rows = await ask<Row[]>('rows', { tab, from: 0, to: 399, longEdges: false }); }
	catch (error) { host.notify('error', 'The revisions of the file could not be read', (error as Error).message); return; }
	const { document, popup, close, show } = gitFilePopup(host, 'File Revisions', 'rb-gitb-revisions'), now = new Date();
	const table = gitPart(document, 'div', 'rb-gitb-table'), message = gitPart(document, 'textarea', 'rb-gitb-message');
	table.tabIndex = 0; table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', 'Revisions');
	message.readOnly = true; message.setAttribute('aria-label', 'Commit message');
	let at = -1, ticket = 0;
	const lines = rows.map((row, index) => {
		const line = gitPart(document, 'div', 'rb-gitb-revision'); line.setAttribute('role', 'option'); line.dataset.id = row.id;
		line.append(gitPart(document, 'span', 'rb-gitb-hash', row.id), gitPart(document, 'span', 'rb-gitb-date', gitWhen(row.date, now)), gitPart(document, 'span', 'rb-gitb-author', row.author));
		line.addEventListener('click', () => pick(index)); line.addEventListener('dblclick', () => compare());
		return line;
	});
	const pick = (index: number) => {
		if (index < 0 || index >= lines.length) return; at = index;
		lines.forEach((line, at) => line.setAttribute('aria-selected', String(at === index))); lines[index].scrollIntoView?.({ block: 'nearest' });
		const now = ++ticket; void ask<{ message: string }[]>('details', { ids: [rows[index].id] }).then(([commit]) => { if (now === ticket) message.value = commit?.message ?? ''; }, () => undefined);
	};
	const compare = () => { const row = rows[at]; if (!row) return; close(); if (chosen) chosen(row.id); else window.actions.currentFileDiff(file, row.id); };
	table.addEventListener('keydown', event => {
		if (event.key === 'ArrowDown') pick(at + 1); else if (event.key === 'ArrowUp') pick(at - 1); else if (event.key === 'Enter') compare(); else return;
		event.preventDefault(); event.stopPropagation();
	});
	table.append(...lines.length ? lines : [gitPart(document, 'div', 'rb-gitb-none', 'No revisions of this file')]);
	popup.append(table, gitPart(document, 'div', 'rb-gitb-label', 'Commit message'), message); pick(0); show(table);
}

// The Commit tool window of IntelliJ IDEA 2026.3 (docs/desktop-03740-git-commit-window.md): Commit and Stash in the title, the tool
// bar, the changes and the unversioned files with boxes, then Amend, the message and the buttons. Only the checked files go into
// the commit.
// The rest of the message part of Settings > Version Control > Commit: clear begins with an empty message, blank asks for an empty line
// below the first one, show and wrap are the boxes of Limit body line, severity has the severity of each check that is not a warning.
export interface GitCommitLimits { on: boolean; body: number; subject: number | null; clear?: boolean; blank?: boolean; show?: boolean; wrap?: boolean; severity?: Partial<Record<'blank' | 'body' | 'subject', string>>; checks?: GitCommitChecks }
// The checks around a commit (src/vcs/commit-checks-vscode.js): the boxes, and what the links behind them chose; an empty choice is the
// profile of the project or every TODO.
export interface GitCommitChecks { reformat: boolean; rearrange: boolean; optimizeImports: boolean; cleanup: boolean; analyze: boolean; todo: boolean; afterCommit: boolean; cleanupProfile: string; analyzeProfile: string; todoFilter: string }
export interface GitCommitChoices { profiles: { key: string; name: string; current: boolean }[]; filters: string[] }
// question: the files have CRLF, and nobody said yet what to do about it (src/vcs/commit-git-checks.js).
interface GitCommitFound { isStopped?: boolean; id?: string; text?: string; question?: 'crlf'; files?: string[]; count?: number }
// conflicts: the files a merge left unmerged; merge: the message Git keeps for the merge that runs (docs/desktop-03830-git-merge-state.md).
interface GitCommitChanges { files: GitFile[]; unversioned: string[]; ignored?: string[]; totals?: { unversioned: number; ignored?: number }; last: { author: string; message: string } | null; limits?: GitCommitLimits; conflicts?: string[]; merge?: string | null; lists?: GitChangelist[] }
// The lines of a message past Settings > Version Control > Commit: Limit body line and Limit subject line. Without a limit of its
// own the first line follows the body limit.
export function gitCommitLimits(message: string, limits: GitCommitLimits | undefined): { line: number; over: number; limit: number }[] {
	if (!limits) return [];
	return message.split(/\r?\n/).flatMap((line, index) => { const limit = index === 0 && limits.subject || (limits.on ? limits.body : Infinity); return line.length > limit ? [{ line: index + 1, over: line.length - limit, limit }] : []; });
}
export function gitLimitText(found: readonly { line: number; over: number; limit: number }[]): string {
	const shown = found.slice(0, 3).map(item => `Line ${item.line} is ${item.over} ${item.over === 1 ? 'character' : 'characters'} past ${item.limit}`);
	return shown.join(' · ') + (found.length > 3 ? ` · ${found.length - 3} more` : '');
}
/** What the checks say of a message, by their severities, the text below the first line first. */
export function gitMessageProblems(message: string, limits: GitCommitLimits | undefined): { severity: string; text: string }[] {
	const found = new Map<string, string[]>(), add = (check: 'blank' | 'body' | 'subject', text: string) => { if (!text) return; const severity = limits?.severity?.[check] ?? 'WARNING'; found.set(severity, [...found.get(severity) ?? [], text]); };
	if (limits?.blank && message.split(/\r?\n/)[1]?.trim()) add('blank', 'Line 2 should be blank');
	const over = gitCommitLimits(message, limits), isSubject = (item: { line: number }) => item.line === 1 && !!limits?.subject;
	add('subject', gitLimitText(over.filter(isSubject))); add('body', gitLimitText(over.filter(item => !isSubject(item))));
	return [...found].map(([severity, texts]) => ({ severity, text: texts.join(' · ') }));
}
/** Where a line that was typed past the margin breaks: the last blank before it that has words on both sides. The caret stands behind what was typed. */
export function gitWrapAt(text: string, caret: number, margin: number): number | undefined {
	const start = text.lastIndexOf('\n', caret - 1) + 1; if (caret - start <= margin) return undefined;
	const line = text.slice(start, caret), at = line.lastIndexOf(' ', margin);
	return at > 0 && line.slice(0, at).trim() ? start + at : undefined;
}
// What to check when the window is opened by a command: every change (Commit…), the given files (Commit File…) or the files under a
// folder (Commit Directory…). A message given stands in the editor (Undo Commit, Fixup and Squash Into of the Git window).
export interface GitStash { ref: string; id: string; parent: string; date: number; message: string; branch: string | null }
interface GitStashFiles { id: string; files: GitFile[]; index?: GitFile[]; untracked: string[]; untrackedId: string | null }
// The Stash tab of the Commit tool window, there while the repository has stashes (IntelliJ IDEA 2026.3 with a stash;
// docs/desktop-03750-git-stash-tab.md): the stashes with their date and branch, the files of the selected one, Apply and Pop. Unstash…,
// Drop and Clear are of docs/desktop-05450-stash-shelf.md. With several stashes chosen there is nothing to do but Clear.
function createGitStashPane(host: GitWindowHost, ask: <T>(op: string, details?: object) => Promise<T>, repo: () => GitRepo | undefined, done: () => Promise<void>, option?: (name: string, value?: unknown) => unknown) {
	const document = host.root.ownerDocument, group = gitGroupBy(host, () => host.mode() === 'java' ? repo()?.name : undefined, option, () => draw(), 'list-tree');
	const node = gitPart(document, 'div', 'rb-gitc-stash'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-stash-tools'), buttons = gitPart(document, 'div', 'rb-gitc-buttons rb-gitc-stash-buttons');
	const apply = gitPart(document, 'button', 'rb-dialog-button rb-dialog-primary', 'Apply'), pop = gitPart(document, 'button', 'rb-dialog-button', 'Pop');
	const help = gitPart(document, 'span', 'codicon codicon-question rb-gitc-help');
	let stashes: GitStash[] = [], shown: GitStashFiles | undefined, ticket = 0;
	const name = (file: string) => file.split('/').at(-1)!;
	const current = () => { const rows = list.picked(); return rows.length === 1 ? stashes.find(stash => stash.ref === rows[0].key) : undefined; };
	const fileRows = (): GitTreeRow[] => !shown ? [] : [...gitFileRows(shown.files, group.shape()),
		// What was staged when the stash was made.
		...shown.index?.length ? [{ key: 'index', text: `Index on ${current()?.branch ?? 'HEAD'}`, detail: gitCount(shown.index.length, 'file'), rows: gitFileRows(shown.index, { directory: group.shape().directory, id: 'index:' }) }] : [],
		...shown.untracked.length ? [{ key: 'untracked', text: `Untracked files on ${current()?.branch ?? 'HEAD'}`, detail: gitCount(shown.untracked.length, 'file'),
			rows: gitFileRows(shown.untracked.map(path => ({ status: '?', path })), { directory: group.shape().directory, id: 'new:' }) }] : []];
	// A file of the stash beside the one on the disk, or beside the commit the stash was made on, where a file Git did not know was not
	// (Settings > Version Control > Git, the group Stash).
	const diff = (chosen: readonly GitFile[], tab = false) => {
		if (!shown) return; const { id, index, untrackedId } = shown;
		const request = gitThrough(chosen, firstFiles(), file => {
			const untracked = file.status === '?';
			// The stash stands on the left then, with nothing for a file that it deletes.
			if (gitSettingsOf(repo()).stashDiff === 'local') return { file: { status: file.status === 'D' ? 'A' : 'M', path: file.path }, left: untracked ? untrackedId : index?.includes(file) ? `${id}^2` : id, local: true, title: name(file.path) };
			return { file: untracked ? { status: 'A', path: file.path } : file, left: `${id}^1`, right: untracked ? untrackedId : index?.includes(file) ? `${id}^2` : id, title: name(file.path) }; });
		if (request) void ask('diff', { ...request, tab })
			.catch(failure => host.notify('error', 'The file could not be compared', (failure as Error).message));
	};
	const pickedFiles = () => files.picked().filter(row => row.data).map(row => row.data as GitFile);
	const firstFiles = () => gitTreeLeaves(fileRows()).flatMap(row => row.data ? [row.data as GitFile] : []);
	const showDiff = (tab = false) => diff(pickedFiles(), tab);
	const act = async (action: string, args: object, title: string) => {
		try { await ask('action', { name: action, args }); } catch (failure) { host.notify('error', title, (failure as Error).message); return false; }
		return true;
	};
	const unstash = async ({ branch, pop, index }: GitUnstash) => {
		const stash = current(); if (!stash) return;
		if (!await act('unstash', { ref: stash.ref, id: stash.id, pop, index, ...branch ? { branch } : {} }, branch ? 'The branch could not be made from the stash' : pop ? 'Pop failed' : 'Apply failed')) return;
		host.notify('info', branch ? `Stash applied to ${branch}` : 'Stash applied', stash.message); await done();
	};
	const askUnstash = async () => {
		const at = repo(); if (!current() || !at) return;
		const choice = await showGitUnstash(host, { project: at.name, branch: at.refs.branch ?? 'HEAD', existing: at.refs.local.map(branch => branch.name) }); if (choice) await unstash(choice);
	};
	const sure = async (title: string, text: string) => !!await showGitConfirm(host, { title, text, ok: 'Yes', cancel: 'No' });
	const drop = async () => {
		const stash = current(); if (!stash || !await sure('Remove Stash', `Take ${stash.ref} out of the list?\n${stash.message}`)) return;
		if (await act('dropStash', { ref: stash.ref, id: stash.id }, 'Drop failed')) await done();
	};
	const clear = async () => {
		const ids = stashes.map(stash => stash.id); if (!ids.length || !await sure('Remove All Stashes', `Remove ${ids.length === 1 ? 'the only stash' : `all ${ids.length} stashes`}? They can't be brought back.`)) return;
		if (await act('clearStashes', { ids }, 'Clear failed')) await done();
	};
	const menu = (point: { x: number; y: number }) => {
		const row = (title: string, run: () => void, key?: string, isOn = !!current()): RecordedMenuEntry => ({ title, ...isOn ? { run } : {}, ...key ? { key } : {} });
		host.menu(point, 'Stash', [row('Pop', () => void unstash({ pop: true, index: false })), row('Apply', () => void unstash({ pop: false, index: false })), row('Unstash…', () => void askUnstash()), row('Drop', () => void drop(), 'Delete'), row('Clear', () => void clear(), undefined, true), '-',
			row('Show Diff', () => showDiff(), 'Ctrl+D'), row('Show Diff in a New Tab', () => showDiff(true))]);
	};
	const read = async () => {
		const stash = current(), now = ++ticket; if (!stash) { shown = undefined; draw(); return; }
		try { const found = await ask<GitStashFiles>('stashFiles', { id: stash.id }); if (now === ticket) { shown = found; draw(); } }
		catch (failure) { if (now === ticket) { shown = undefined; draw(); host.notify('error', 'The stash could not be read', (failure as Error).message); } }
	};
	const list = createGitTree(document, { label: 'Stashes', many: true, select: () => void read(), menu: (_rows, point) => menu(point),
		key: event => {
			if (event.key.toLowerCase() === 'd' && event.ctrlKey && !event.shiftKey && !event.altKey) { showDiff(); return true; }
			if (event.key === 'Delete' && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) { void drop(); return true; } return false;
		} });
	const files = createGitTree(document, { label: 'Changes', many: true, closed: new Set(['index', 'untracked']), key: event => group.key(event), open: row => { if (row.data) diff([row.data as GitFile]); },
		menu: (_rows, point) => host.menu(point, 'Changes', [{ title: 'Show Diff', key: 'Ctrl+D', run: () => showDiff() }, { title: 'Show Diff in a New Tab', run: () => showDiff(true) }]) });
	const draw = () => {
		files.show(fileRows()); showButton.disabled = !shown || !firstFiles().length;
		apply.disabled = pop.disabled = !current();
	};
	const showButton = gitButton(document, 'diff', 'Show Diff', () => showDiff());
	tools.append(showButton, group.button, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => files.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => files.setAll(false)));
	apply.type = pop.type = 'button'; apply.addEventListener('click', () => void unstash({ pop: false, index: false })); pop.addEventListener('click', () => void unstash({ pop: true, index: false }));
	help.title = 'Apply brings the changes back and keeps the stash. Pop brings them back and takes the stash out of the list.';
	buttons.append(apply, pop, help);
	const upper = gitPart(document, 'div', 'rb-gitc-stash-list'), lower = gitPart(document, 'div', 'rb-gitc-stash-files');
	upper.append(list.node); lower.append(files.node); node.append(upper, tools, lower, buttons);
	return {
		node,
		show(found: GitStash[]) {
			const before = list.picked().map(row => row.key); stashes = found;
			list.show(found.map(stash => ({ key: stash.ref, text: stash.message, detail: gitRevisionTime(stash.date), right: stash.branch ?? undefined, className: 'rb-gitc-stash-row' })));
			// The names of the stashes are their places, so the one behind a dropped stash is chosen next, and the last one behind the last.
			const kept = list.picked(); if (kept.length > 1) { void read(); return; }
			const next = kept[0]?.key ?? (before.length ? found.at(-1) : found[0])?.ref; if (next) list.select(next); else { shown = undefined; draw(); }
		},
		focus() { list.node.focus(); },
	};
}
// The rows below Changes, Unversioned Files and Ignored Files of the Commit tool window (IntelliJ IDEA 2026.3,
// _local/qa-0351/observed.md). In one list they go by file name with the folder beside them, or the project's name for files at
// its root. By Directory a folder holding one folder only joins it, and files at the root put everything in a folder row without
// a name; by Module everything goes below a row of the module. An entry that ends with / is a folder of its own.
// group: what the folder rows are named by when the rows of a file have the same name in several groups, as those of the changelists.
export function gitCommitRows(files: readonly GitFile[], options: { id: string; group?: string; directory: boolean; module?: string; root: string; color?: string; check?: false }): GitTreeRow[] {
	const { id, group: inside = id } = options, path = (file: GitFile) => file.path.replace(/\/$/, ''), name = (file: GitFile) => path(file).split('/').at(-1)!, fixed = options.check === false ? { check: false } : {};
	const row = (file: GitFile, detail?: string): GitTreeRow => ({ key: id + file.path, text: name(file), ...file.path.endsWith('/') ? { icon: 'folder' } : { file: name(file) },
		color: options.color ?? gitStatusColor(file.status), data: file, ...fixed,
		detail: file.previous && file.previous.split('/').at(-1) !== name(file) ? `- renamed from ${file.previous.split('/').at(-1)}` : detail });
	const sorted = [...files].sort((a, b) => name(a).localeCompare(name(b)));
	const folders = (list: GitFile[], at: string): GitTreeRow[] => {
		const groups = new Map<string, GitFile[]>(), own: GitFile[] = [];
		for (const file of list) { const rest = path(file).slice(at.length), cut = rest.indexOf('/'); if (cut < 0) own.push(file); else groups.set(rest.slice(0, cut), [...groups.get(rest.slice(0, cut)) ?? [], file]); }
		return [...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([first, below]): GitTreeRow => {
			let place = `${at}${first}/`, rows = folders(below, place), text = first;
			while (rows.length === 1 && rows[0].rows) { text += `\\${rows[0].text}`; place = rows[0].key.slice(`dir:${inside}`.length); rows = rows[0].rows!; }
			return { key: `dir:${inside}${place}`, text, icon: 'folder', detail: gitCount(below.length, 'file'), rows, ...fixed };
		}), ...own.map(file => row(file))];
	};
	const rows = options.directory ? folders(sorted, '') : sorted.map(file => row(file, path(file).includes('/') ? path(file).slice(0, path(file).lastIndexOf('/')).replace(/\//g, '\\') : options.root));
	if (options.module && files.length) return [{ key: `module:${inside}`, text: options.module, icon: 'root-folder', detail: `${gitCount(files.length, 'file')}  ${options.module}`, rows, ...fixed }];
	return options.directory && rows.some(item => !item.rows) ? [{ key: `dir:${inside}`, text: '', icon: 'folder', detail: gitCount(files.length, 'file'), rows, ...fixed }] : rows;
}
// shelf: the Shelf tab, with this shelf chosen when it is a name. rebase: the commit that the message of Fixup… or Squash Into… is for.
export interface GitCommitOpen { all?: boolean; only?: readonly string[]; under?: string; message?: string; rebase?: string; stash?: boolean; shelf?: boolean | string }
// file: the path of the file of the active editor in the repository.
export function createGitCommitWindow(host: GitWindowHost, window: GitWindowHandle, file: () => string | undefined = () => undefined) {
	const document = host.root.ownerDocument, view = document.defaultView!;
	const node = gitPart(document, 'div', 'rb-gitw rb-gitc'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-tools'), lower = gitPart(document, 'div', 'rb-gitc-lower');
	const amendRow = gitPart(document, 'div', 'rb-gitc-amend'), amend = gitPart(document, 'input'), amendLabel = gitPart(document, 'label', 'rb-gitc-amend-label', 'Amend');
	const lastLink = gitPart(document, 'button', 'rb-gitc-link', 'last commit'), count = gitPart(document, 'span', 'rb-gitc-count'), message = gitPart(document, 'textarea', 'rb-gitc-message');
	const author = gitPart(document, 'div', 'rb-gitc-author'), limit = gitPart(document, 'div', 'rb-gitc-limit'), error = gitPart(document, 'div', 'rb-gitc-error'), buttons = gitPart(document, 'div', 'rb-gitc-buttons');
	const commit = gitPart(document, 'button', 'rb-dialog-button rb-dialog-primary', 'Commit'), commitPush = gitPart(document, 'button', 'rb-dialog-button', 'Commit and Push…');
	// The commit that the message folds into: the arrow beside Commit has Commit and Rebase… while the message says so.
	let folding: string | undefined;
	const others = gitButton(document, 'chevron-down', 'Other Ways to Commit', button => {
		const at = button.getBoundingClientRect(), target = folding; host.menu({ x: at.left, y: at.bottom + 2 }, 'Other Ways to Commit', [{ title: 'Commit and Push…', key: 'Ctrl+Alt+K', run: () => void run(true) }, { title: 'Commit and Rebase…', run: () => void run(false, undefined, target) }]);
	}, 'rb-gitc-others');
	let changes: GitCommitChanges = { files: [], unversioned: [], last: null }, strip: HTMLElement | undefined, header: HTMLButtonElement | undefined;
	let stashes: GitStash[] = [], shelves: GitShelf[] = [], tab: 'commit' | 'shelf' | 'stash' = 'commit', stashFocus = false, shelfFocus: boolean | string = false;
	// warned: the files something was found for; the buttons commit them anyway until something changes.
	let warned: string | undefined, before = new Set<string>(), ticket = 0, drawnTicket = 0, wantsFocus = false, stale = true, waiting = 0, pending: GitCommitOpen | undefined, mergeText: string | undefined, keeping = 0, begun = false, typed = false, given = false;
	const closed = new Set(['unversioned', 'ignored']), seen = new Set<string>(), all = (row: GitTreeRow): GitTreeRow[] => [row, ...(row.rows ?? []).flatMap(all)], leaves = (row: GitTreeRow) => all(row).filter(item => !item.rows);
	const name = (file: string) => file.split('/').at(-1)!;
	// View Options and Show on Double-Click stay with the options of the Git tool window; Author and Sign-off commit stay while the window does.
	const saved = (key: string) => window.option(key) === true;
	let directory = saved('commitDirectory'), byModule = saved('commitModule'), ignoredShown = saved('commitIgnored'), source = saved('commitSource'), commitAuthor = '', signOff = false, closePopup: (() => void) | undefined;
	const messages = (): string[] => gitMessagesOf(window.option('commitMessages'));
	const lists = (): GitChangelist[] => gitListsOf(changes.lists, changes.files), activeList = () => lists().find(list => list.active) ?? lists()[0];
	const listOf = (key: string) => lists().find(list => gitListKey(list) === key);
	// How many files of a group have no row, since there are too many.
	const left = (key: 'unversioned' | 'ignored') => Math.max(0, (changes.totals?.[key] ?? 0) - (changes[key]?.length ?? 0));
	const top = (): GitTreeRow[] => {
		const shape = { directory, module: byModule && host.mode() === 'java' ? window.repo()?.name : undefined, root: window.repo()?.name ?? '' }, ignored = changes.ignored ?? [];
		// While a merge runs, its unmerged files stand first below the active changelist in a row of their own with Resolve after it.
		const conflicted = new Set(changes.conflicts ?? []), plain = changes.files.filter(file => !conflicted.has(file.path));
		const merged: GitTreeRow[] = conflicted.size ? [{ key: 'conflicts', text: 'Merge Conflicts', className: 'rb-gitc-conflicts', link: { text: 'Resolve', run: () => void host.run('rocketbrain.desktop.git', 'conflicts') },
			rows: gitCommitRows([...conflicted].map(path => changes.files.find(file => file.path === path) ?? { status: 'M', path }), { id: 'conflict:', ...shape, module: undefined, color: 'var(--vscode-gitDecoration-conflictingResourceForeground)' }) }] : [];
		// The changelists, the active one first and bold. An empty one has its name only: no arrow, box or count. Another list starts closed.
		const list = lists().map((item): GitTreeRow => {
			const key = gitListKey(item), paths = new Set(item.paths), files = plain.filter(file => paths.has(file.path)), total = files.length + (item.active ? conflicted.size : 0);
			if (!seen.has(key)) { seen.add(key); if (!item.active) closed.add(key); }
			return { key, text: item.name, className: `rb-gitc-group${item.active ? ' rb-gitc-active' : ''}`,
				...total ? { detail: gitCount(total, 'file'), rows: [...item.active ? merged : [], ...gitCommitRows(files, { id: 'file:', group: key === 'changes' ? 'file:' : `${key}:`, ...shape })] } : { check: false } };
		});
		if (changes.unversioned.length) list.push({ key: 'unversioned', text: 'Unversioned Files', className: 'rb-gitc-group', detail: (left('unversioned') ? `${changes.unversioned.length} of ` : '') + gitCount(changes.unversioned.length + left('unversioned'), 'file'),
			rows: gitCommitRows(changes.unversioned.map(path => ({ status: '?', path })), { id: 'new:', ...shape, color: 'var(--vscode-gitDecoration-untrackedResourceForeground)' }) });
		// Ignored Files has no check box and counts its folders apart from its files.
		if (ignoredShown && ignored.length) {
			const folders = ignored.filter(path => path.endsWith('/')).length;
			list.push({ key: 'ignored', text: 'Ignored Files', className: 'rb-gitc-group', check: false,
				detail: [ignored.length > folders ? gitCount(ignored.length - folders, 'file') : '', folders ? gitCount(folders, 'directory', 'directories') : '', left('ignored') ? `${left('ignored')} more` : ''].filter(Boolean).join(', '),
				rows: gitCommitRows(ignored.map(path => ({ status: '!', path })), { id: 'ignored:', ...shape, color: 'var(--vscode-gitDecoration-ignoredResourceForeground)', check: false }) });
		}
		// Folders below Unversioned Files and Ignored Files start closed; the folder without a name stays open.
		for (const row of list.flatMap(all)) if (row.rows && /^dir:(new|ignored):./.test(row.key) && !seen.has(row.key)) { seen.add(row.key); closed.add(row.key); }
		return list;
	};
	const rows = () => top().flatMap(all);
	const ask = <T>(op: string, details: object = {}) => { const repo = window.repo(); if (!repo) throw Error('There is no Git repository in this project.'); return host.request<T>(op, { key: repo.key, ...details }); };
	const diff = (chosen: readonly GitFile[], tab = false) => void Promise.resolve().then(() => ask('diff', { ...gitThrough(chosen, gitTreeLeaves(top()).filter(row => row.data && !row.key.startsWith('ignored:')).map(row => row.data as GitFile), file => ({ file: file.status === '?' ? { status: 'A', path: file.path } : file, left: 'HEAD', local: true, title: name(file.path) })), ...tab ? { tab } : {} })).catch(failure => host.notify('error', 'The file could not be compared', (failure as Error).message));
	// Show on Double-Click: the diff, or the file in the editor (a deleted file has only its diff).
	const place = (file: GitFile) => URI.file(`${window.repo()?.root ?? ''}/${file.path}`);
	const jump = (file: GitFile) => void host.run('vscode.open', place(file)).catch(failure => host.notify('error', 'The file could not be opened', (failure as Error).message));
	const show = (file: GitFile) => { if (source && window.repo() && file.status !== 'D') jump(file); else diff([file]); };
	const tree = createGitTree(document, { label: 'Changes', checks: true, many: true, closed, menuBeside: true, menu: (_rows, point) => host.menu(point, 'Changes', gitChangesMenu({ ...target(), files: acted() }, actions, host.mode())), select: () => ready(), open: row => { const file = row.data as GitFile | undefined; if (file && file.status !== '!') show(file); else if (file && !file.path.endsWith('/') && window.repo()) jump(file); }, check: () => { settle(); draw(); }, drag: () => dragged(),
		// Ctrl+Alt+P and Ctrl+Alt+M turn Group By Directory and Module, as the View Options rows show.
		key: event => {
			const keys = `${event.ctrlKey ? 'C' : ''}${event.altKey ? 'A' : ''}${event.shiftKey ? 'S' : ''}${event.metaKey ? 'M' : ''} ${event.code}`;
			if (keys === 'CA KeyP' || keys === 'CA KeyM' && host.mode() === 'java') { setOption(event.code === 'KeyP' ? 'directory' : 'module'); return true; }
			const { files, lists: rows, own, tracked } = target(), some = files.length > 0, known = files.some(file => file.status !== '?'), [list] = rows, hasFiles = acted().some(file => !file.path.endsWith('/'));
			const work: Record<string, (() => void) | false | undefined> = { ' F2': own && actions.edit, 'S F6': own && actions.edit, 'C Space': rows.length === 1 && !list.active && actions.activate, 'AS KeyM': some && actions.move, 'CA KeyZ': tracked && actions.rollback,
				'C KeyD': some && (() => actions.diff()), ' F4': hasFiles && actions.source, ' Delete': hasFiles && actions.remove, 'CA KeyA': acted().some(file => file.status === '?' || file.status === '!') && actions.add, 'CS KeyH': known && shelveSilently, 'C KeyK': some && actions.commit };
			if (!Object.hasOwn(work, keys)) return false;
			// Without a chosen change Ctrl+K stays the key of the whole window.
			const run = work[keys]; if (!run) return keys !== 'C KeyK';
			run(); return true;
		} });
	// Rows that are gone leave the checked ones; a row with rows below it is checked when all of them are.
	const regroup = () => {
		const list = rows(), known = new Set(list.map(row => row.key));
		for (const key of [...tree.checked]) if (!known.has(key)) tree.checked.delete(key);
		for (const row of [...list].reverse()) if (row.rows && row.check !== false) { if (row.rows.length && leaves(row).every(item => tree.checked.has(item.key))) tree.checked.add(row.key); else tree.checked.delete(row.key); }
		before = new Set(tree.checked);
	};
	const setOption = (option: 'directory' | 'module' | 'ignored' | 'source', value?: boolean) => {
		const now = value ?? !(option === 'directory' ? directory : option === 'module' ? byModule : option === 'ignored' ? ignoredShown : source);
		if (option === 'directory') directory = now; else if (option === 'module') byModule = now; else if (option === 'ignored') ignoredShown = now; else source = now;
		window.option(`commit${option[0].toUpperCase()}${option.slice(1)}`, now);
		if (option === 'ignored') void reload(); else if (option !== 'source') { regroup(); draw(); }
	};
	// The row the user turned decides for the rows below it; a row with rows below it is checked when all of them are.
	const settle = () => {
		const now = tree.checked, list = rows();
		for (const row of list) if (now.has(row.key) !== before.has(row.key)) for (const item of all(row)) if (now.has(row.key)) now.add(item.key); else now.delete(item.key);
		for (const row of [...list].reverse()) if (row.rows) { if (row.rows.length && leaves(row).every(item => now.has(item.key))) now.add(row.key); else now.delete(row.key); }
		before = new Set(now); say();
	};
	const chosen = () => rows().filter(row => row.data && tree.checked.has(row.key)).map(row => row.data as GitFile);
	const say = (text = '', isWarning = false) => { error.replaceChildren(...text ? [gitPart(document, 'span', `codicon codicon-${isWarning ? 'warning' : 'error'}`), gitPart(document, 'span', '', text)] : []); error.classList.toggle('rb-gitc-warning', isWarning); error.hidden = !text; warned = isWarning ? named() : undefined; };
	const named = () => chosen().map(file => file.path).sort().join('\n');
	const draw = () => {
		if (warned !== undefined && warned !== named()) say();
		const files = chosen(), tracked = files.filter(file => file.status !== '?');
		// The group can be ticked, but not what it has no rows for.
		const added = files.length - tracked.length, others = added === changes.unversioned.length && left('unversioned');
		count.textContent = [gitRollbackCount(tracked), added ? `${added}${others ? ` of ${added + others}` : ''} unversioned` : ''].filter(Boolean).join(', ');
		tree.show(top()); press(); ready();
	};
	const press = () => {
		const amending = amend.checked; amend.disabled = lastLink.disabled = !changes.last; history.disabled = !messages().length;
		const verb = warned === undefined ? amending ? 'Amend Commit' : 'Commit' : `${amending ? 'Amend' : 'Commit'} Anyway`; commit.textContent = verb; commitPush.textContent = `${verb} and Push…`; others.hidden = !folding || amending || !/^(?:fixup|squash)! /u.test(message.value);
		author.replaceChildren(...amending && changes.last ? [gitPart(document, 'span', '', 'By '), gitPart(document, 'span', 'rb-gitc-name', changes.last.author)] : []); author.hidden = !amending;
		const problems = gitMessageProblems(message.value, changes.limits), limits = changes.limits, lined = !!limits?.on && limits.show !== false;
		limit.replaceChildren(...problems.map(item => { const part = gitPart(document, 'span', '', item.text); part.dataset.severity = item.severity; return part; })); limit.hidden = !problems.length;
		message.classList.toggle('rb-gitc-margin', lined); if (lined) message.style.setProperty('--rb-margin', String(limits!.body));
	};
	const reload = async () => {
		const now = ++ticket; stale = false;
		if (!window.repo()) await window.reload();
		// A project without Git has nothing to read; the window may still be open from a Git project before it.
		if (!window.repo()) return;
		let found: GitCommitChanges, list: GitStash[], kept: GitShelf[];
		try { [found, list, kept] = await Promise.all([ask<GitCommitChanges>('changes', { ignored: ignoredShown }), ask<GitStash[]>('stashes').catch(() => []), ask<GitShelf[]>('shelves').catch(() => [])]); }
		catch (failure) { if (now === ticket) host.notify('error', 'The changes could not be read', (failure as Error).message); return; }
		// A reading started before the one on the screen is old. A newer one may still run: this one is shown until it comes (0.457.0 installed:
		// each change of a list also sent a signal, and the tree waited seconds while each new reading threw away the one before it).
		if (now < drawnTicket) return;
		drawnTicket = now; stashes = list; stash.show(list); shelves = kept; shelf.show(kept);
		if (typeof shelfFocus === 'string') shelf.choose(shelfFocus);
		turn(stashFocus ? 'stash' : shelfFocus !== false ? 'shelf' : tab, stashFocus || shelfFocus !== false); stashFocus = false; shelfFocus = false;
		changes = found; regroup();
		// The message is the comment of the active changelist, so it is there again when the window opens the next time.
		if (!begun) { begun = true; if (!message.value && !changes.limits?.clear) message.value = activeList().comment; }
		// As in the original, the message Git keeps for the merge fills an empty box, and goes again with the merge. A rebase that stops
		// again keeps the message of the next commit; it takes the place of the last one if the box still holds that unchanged.
		if (changes.merge && !amend.checked && (!message.value.trim() || mergeText !== undefined && changes.merge !== mergeText && message.value === mergeText)) {
			message.value = mergeText = changes.merge; say();
		}
		else if (!changes.merge && mergeText !== undefined) { if (message.value === mergeText) message.value = ''; mergeText = undefined; }
		// Commit… takes the active changelist, and its row is chosen then.
		const active = activeList(), start = pending?.all ? gitListKey(active) : undefined;
		if (pending) { const { all: every, only, under } = pending; pending = undefined; tree.checked.clear();
			for (const row of rows()) { const file = row.data as GitFile | undefined; if (!file || file.status === '!') continue;
				if (every && file.status !== '?' && active.paths.includes(file.path) || only?.some(path => path === file.path || path === file.previous) || under !== undefined && (under === '' || file.path.startsWith(under + '/'))) tree.checked.add(row.key); } }
		regroup(); draw(); if (start) tree.select(start);
	};
	const later = () => { view.clearTimeout(waiting); waiting = view.setTimeout(() => void reload(), 300); };
	// The checked files, the message and Amend go to Git; the unversioned ones are added first.
	const run = async (push: boolean, isAnyway = warned !== undefined, rebase?: string) => {
		const files = chosen(), text = message.value, amending = amend.checked;
		if (!text.trim()) { say(files.length || amending ? 'Specify commit message' : 'Select files to commit and specify commit message'); return; }
		if (!files.length && !amending) { say('Select files to commit'); return; }
		// A merge commit has all that the merge brought, unless the user says otherwise.
		if (!isAnyway && window.repo()?.during === 'merge') {
			const taken = new Set(files), excluded = changes.files.filter(item => !taken.has(item) && !files.some(file => file.path === item.path));
			if (excluded.length && !await showGitExcluded(host, { files: excluded, module: host.mode() === 'java' ? window.repo()?.name : undefined, option: window.option })) return;
		}
		say(); press(); commit.disabled = commitPush.disabled = true;
		const paths = files.map(file => file.path), show = (id: string) => void ask('commitFound', { id, show: true }).catch(failure => host.notify('error', 'The results could not be shown', (failure as Error).message));
		let made: { id?: string; kept?: { conflicts: string[] } } | undefined;
		try {
			// What puts the files in order works before the commit, and the checks as well if they are not left for afterwards. A commit that
			// something was found for waits for the user.
			let found: GitCommitFound | undefined, crlf: 'fixed' | 'kept' | undefined;
			while (!isAnyway && files.length) {
				found = await ask<GitCommitFound>('commitBefore', { paths, push, crlf }); if (found.question !== 'crlf' || crlf) break;
				const answer = await showGitLineSeparators(host, { files: found.files ?? [], count: found.count ?? 1 }); if (!answer) return;
				await ask('lineSeparators', answer); crlf = answer.fix ? 'fixed' : 'kept';
			}
			if (found?.isStopped) return;
			if (found?.text) {
				say(found.text, true); press();
				const { id } = found; let isUsed = false; const once = (work: () => void) => () => { if (!isUsed) { isUsed = true; work(); } };
				host.notify('warning', amending ? 'Amend checks failed' : 'Commit checks failed', found.text, [{ title: amending ? 'Amend Anyway' : 'Commit Anyway', run: once(() => void run(push, true, rebase)) }, ...id ? [{ title: 'Show details', run: () => show(id) }] : []]); return;
			}
			made = await ask<{ id?: string; kept?: { conflicts: string[] } }>('action', { name: 'commitFiles', args: { paths: files.flatMap(file => file.previous ? [file.path, file.previous] : [file.path]), add: files.filter(file => file.status === '?').map(file => file.path), message: text, amend: amending,
				...commitAuthor.trim() ? { author: commitAuthor.trim() } : {}, signoff: signOff } });
		} catch (failure) { host.notify('error', 'Commit failed', (failure as Error).message); return; }
		finally { commit.disabled = commitPush.disabled = false; }
		// Commit Message History keeps the messages of the commits made here, the newest first.
		window.option('commitMessages', [text, ...messages().filter(item => item !== text)].slice(0, 20));
		const summary = text.trim().split(/\r?\n/)[0];
		const own = { id: made?.id ?? '', author: commitAuthor.trim() || (window.repo()?.user.name ?? changes.last?.author ?? '') };
		host.notify('info', files.length ? `${gitCount(files.length, 'file')} committed` : 'Commit amended', summary, own.id && !push && !rebase ? [{ title: 'Edit Commit Message…', run: () => void window.actions.reword(own) }] : []);
		// Amend gives the message from before it back; a commit ends the message of the changelist.
		// Settings > Version Control > Commit: only Clear initial commit message empties the box for the next one.
		if (amending) { amend.checked = false; message.value = activeList().comment; } else { if (changes.limits?.clear) message.value = ''; typed = true; await keep(); }
		window.actions.restored(made); tree.checked.clear(); before = new Set(); await reload();
		// Nobody waits for these: they tell of themselves when they found something.
		if (made?.id && paths.length && !isAnyway) void ask<GitCommitFound>('commitAfter', { paths, id: made.id, push }).then(({ id, text: words }) => {
			if (id) host.notify('warning', 'Commit contains problems', words, [{ title: 'Show details', run: () => show(id) }, { title: 'Ignore', run: () => void ask('commitFound', { id }).catch(() => undefined) }]);
		}, failure => host.notify('error', 'The commit could not be checked', (failure as Error).message));
		folding = undefined; press();
		if (push) await window.actions.push(undefined, undefined, true); else if (rebase) await window.actions.interactive({ id: rebase });
	};
	amend.type = 'checkbox'; amend.id = 'rb-gitc-amend'; amendLabel.htmlFor = amend.id; amend.setAttribute('aria-label', 'Amend');
	lastLink.type = 'button'; lastLink.append(gitPart(document, 'span', 'codicon codicon-chevron-down'));
	const history = gitButton(document, 'history', 'Commit Message History', () => showHistory());
	// What is typed into the message box is the comment of the active changelist; another list becoming active leaves the text as it is.
	// The message of the last commit, there while Amend is checked, and the one Git keeps for a merge are no comment.
	const keep = async (): Promise<void> => {
		view.clearTimeout(keeping); const list = activeList(), text = message.value;
		if (!typed || amend.checked || !window.repo()) return;
		typed = false; if (text === list.comment || mergeText !== undefined && text === mergeText) return;
		changes.lists = lists().map(item => item.id === list.id ? { ...item, comment: text } : item);
		await ask('changelist', { how: 'edit', id: list.id, comment: text, quiet: true }).catch(() => undefined);
	};
	// Amend brings the message of the last commit, and gives the comment of the active changelist back when it is cleared.
	const amendChanged = () => {
		if (amend.checked && changes.last) { amend.checked = false; void keep(); amend.checked = true; message.value = changes.last.message; } else message.value = activeList().comment;
		typed = false; message.focus(); if (amend.checked) message.select(); say(); press();
	};
	amend.addEventListener('change', amendChanged);
	// last commit ▾ has one row, which checks Amend.
	lastLink.addEventListener('click', () => { const box = lastLink.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 4 }, 'Amend', [{ title: 'last commit', checked: true, run: () => { if (!amend.checked && changes.last) { amend.checked = true; amendChanged(); } } }]); });
	message.placeholder = 'Commit Message'; message.spellcheck = false; message.setAttribute('aria-label', 'Commit Message');
	// Wrap when typing reaches right margin. The break is typed too, so Ctrl+Z takes it back.
	const wrap = () => {
		const caret = message.selectionStart, at = changes.limits?.on && changes.limits.wrap && caret === message.selectionEnd ? gitWrapAt(message.value, caret, changes.limits.body) : undefined; if (at === undefined) return;
		message.setSelectionRange(at, at + 1); document.execCommand('insertText', false, '\n'); message.setSelectionRange(caret, caret);
	};
	message.addEventListener('input', event => { if ((event as InputEvent).inputType === 'insertText' && !(event as InputEvent).isComposing) wrap(); }); message.addEventListener('compositionend', wrap);
	message.addEventListener('input', () => { typed = true; say(); press(); view.clearTimeout(keeping); keeping = view.setTimeout(() => void keep(), 1000); }); message.addEventListener('change', () => void keep());
	commit.type = commitPush.type = 'button'; commit.addEventListener('click', () => void run(false)); commitPush.addEventListener('click', () => void run(true));
	const options = gitButton(document, 'gear', 'Show Commit Options', () => showOptions());
	amendRow.append(amend, amendLabel, lastLink, history, gitPart(document, 'span', 'rb-gitw-fill'), count); buttons.append(commit, others, commitPush, gitPart(document, 'span', 'rb-gitw-fill'), options);
	lower.append(amendRow, message, author, limit, error, buttons);
	// What the chosen rows stand for: the files of the rows and of those below them, and the changelists chosen as rows.
	const target = (): GitChangesTarget => {
		const picked = tree.picked(), files = [...new Map(picked.flatMap(all).filter(row => row.data).map(row => [row.key, row.data as GitFile])).values()].filter(item => item.status !== '!');
		const chosenLists = picked.flatMap(row => listOf(row.key) ?? []), owners = lists().filter(list => chosenLists.includes(list) || files.some(item => item.status !== '?' && list.paths.includes(item.path)));
		return { files, lists: chosenLists, own: owners.length === 1 ? owners[0] : undefined, count: lists().length, tracked: changes.files.length > 0, during: window.repo()?.during, stashes: stashes.length > 0 };
	};
	// Files that Git ignores stand in the menu only when nothing else is chosen.
	const acted = (): readonly GitFile[] => { const { files } = target(); return files.length ? files : [...new Map(tree.picked().flatMap(all).filter(row => row.data).map(row => [row.key, row.data as GitFile])).values()]; };
	const known = () => target().files.filter(item => item.status !== '?'), fail = (title: string) => (failure: unknown) => host.notify('error', title, (failure as Error).message);
	// What a row of the menu runs reads the changes again when it is done.
	const change = async (title: string, work: () => Promise<unknown>): Promise<void> => { try { await keep(); await work(); } catch (failure) { fail(title)(failure); } await reload(); };
	const changelist = (how: string, details: object) => change('The changelist could not be changed', () => ask('changelist', { how, ...details }));
	const elsewhere = (command: string, ...args: unknown[]) => void host.run(command, ...args).catch(fail('The command could not run'));
	const projectRows = () => acted().filter(item => item.status !== 'D' && !item.path.endsWith('/')).map(item => ({ resourceUri: place(item), contextValue: 'rocketbrain.project.file' }));
	// The files of the chosen rows are the only checked ones, and the message waits to be typed.
	const commitChosen = () => { const paths = new Set(target().files.map(item => item.path)); tree.checked.clear(); for (const row of rows()) if (row.data && paths.has((row.data as GitFile).path)) tree.checked.add(row.key); regroup(); draw(); message.focus(); message.select(); };
	const follow = (list: GitChangelist | undefined, comment: string) => { if (list?.active && !amend.checked && comment !== list.comment) { message.value = comment; typed = false; press(); } };
	const moveChosen = async () => {
		const { own } = target(), files = acted(), every = lists(), others = every.filter(list => list !== own); if (!files.length) return;
		const choice = await showGitChangelistForm(host, { title: 'Move to Another Changelist', lists: every, choose: others.length ? others : every });
		// The box follows the comment of the active changelist when it is changed here.
		if (choice && !choice.fresh) follow(every.find(list => list.name.toLowerCase() === choice.name.toLowerCase()), choice.comment);
		if (!choice) return;
		const made = showMoved(files.map(item => item.path), choice);
		const ignored = files.some(item => item.status === '!');
		await changelist('move', { paths: files.map(item => item.path), add: files.filter(item => item.status === '?' || item.status === '!').map(item => item.path), ...ignored ? { force: true } : {}, ...listed(choice), ...made ? { made } : {} });
	};
	// The chosen files go to the changelist they are dropped on, unversioned ones into Git too, as with Move to Another Changelist
	// (docs/desktop-04990-git-and-execute.md).
	const dragged = () => {
		const { files } = target(); if (!files.length) return undefined;
		return { text: gitCount(files.length, 'file'), onto: (top: GitTreeRow) => {
			const list = listOf(top.key), moved = list && files.filter(item => item.status === '?' || !list.paths.includes(item.path)); if (!list || !moved?.length) return undefined;
			const choice: GitChangelistChoice = { name: list.name, comment: list.comment, active: !!list.active, fresh: false };
			return () => { const paths = moved.map(item => item.path); showMoved(paths, choice); void changelist('move', { paths, add: moved.filter(item => item.status === '?').map(item => item.path), ...listed(choice) }); };
		} };
	};
	// The tree shows the files in their new list at once, as the originals do; the reading after the move brings what Git and the list
	// file say (0.458.0 installed: the tree changed 1.2 s after OK). A reading started before this one is old now. A new list gets its id
	// here, so that its row keeps its key when the reading comes.
	const showMoved = (paths: readonly string[], choice: GitChangelistChoice): string | undefined => {
		const every = lists(), moved = new Set(paths), name = choice.name.trim().toLowerCase(), target = every.find(list => list.name.trim().toLowerCase() === name);
		const next = every.map(list => ({ ...list, paths: [...list.paths.filter(path => !moved.has(path)), ...list === target ? paths : []], ...choice.active ? { active: list === target } : {} }));
		// A version 4 UUID from random bytes: randomUUID is missing from pages that are not secure.
		const made = target ? undefined : (bytes => [...bytes].map((byte, index) => (index === 6 ? byte & 15 | 64 : index === 8 ? byte & 63 | 128 : byte).toString(16).padStart(2, '0'))
			.join('').replace(/^(.{8})(.{4})(.{4})(.{4})/u, '$1-$2-$3-$4-'))(globalThis.crypto.getRandomValues(new Uint8Array(16)));
		if (made) next.push({ id: made, name: choice.name.trim(), comment: choice.comment, active: choice.active, paths: [...paths] });
		drawnTicket = ++ticket; changes.lists = next; regroup(); draw();
		return made;
	};
	const listed = ({ name, comment, active }: GitChangelistChoice) => ({ name, comment, active });
	const dropList = async () => { const { lists: [list] } = target(), answer = list && await askGitListDelete(host, list, lists()); if (answer) await changelist('remove', { id: list.id, ...answer }); };
	const editList = async () => { const { own } = target(), choice = own && await showGitChangelistForm(host, { title: 'Edit Changelist', lists: lists(), own }); if (own && choice) { follow(own, choice.comment); await changelist('edit', { id: own.id, ...listed(choice) }); } };
	const createList = async () => { const choice = await showGitChangelistForm(host, { title: 'New Changelist', lists: lists() }); if (choice) await changelist('create', listed(choice)); };
	// Shelve Silently asks nothing: the changes of every changelist go to a shelf with its name, and the row after them is chosen.
	const shelveSilently = async () => {
		const files = known(), shown = tree.rows(), gone = new Set(files.map(item => `file:${item.path}`)); if (!files.length) return;
		const last = shown.map(row => gone.has(row.key)).lastIndexOf(true), next = [...shown.slice(last + 1), ...shown.slice(0, Math.max(0, last)).reverse()].find(row => !gone.has(row.key) && !row.key.startsWith('dir:'));
		await change('Shelve failed', async () => { for (const list of lists()) { const own = files.filter(item => list.paths.includes(item.path)); if (own.length) await ask('shelve', { files: own, message: list.name }); } });
		if (next) tree.select(next.key);
	};
	const actions: GitChangesActions = {
		commit: commitChosen, move: () => void moveChosen(), create: () => void createList(), drop: () => void dropList(), edit: () => void editList(), refresh: () => void reload(),
		activate: () => { const { lists: [list] } = target(); if (list) void changelist('activate', { id: list.id }); },
		rollback: () => { const files = known(); void window.actions.rollbackDialog(files.length ? files.map(item => item.path) : undefined); },
		diff: tab => { const { files } = target(); if (files.length) diff(files, tab); },
		// The files chosen themselves open; a row with files below it opens its first one.
		source: () => { const rows = tree.picked().filter(row => row.data).map(row => row.data as GitFile); for (const item of (rows.length ? rows : acted().slice(0, 1)).filter(item => item.status !== 'D' && !item.path.endsWith('/')).slice(0, 20)) jump(item); },
		copyPath: () => { const rows = acted().map(item => ({ resourceUri: place(item), contextValue: 'rocketbrain.project.file' })); elsewhere('rocketbrain.project.copyPathReference', rows[0], rows); },
		remove: () => { const rows = projectRows(); if (rows.length) void host.run('rocketbrain.project.delete', rows[0], rows).then(() => reload(), fail('The files could not be deleted')); },
		add: () => void change('The files could not be added to Git', () => { const files = acted().filter(item => item.status === '?' || item.status === '!'); return ask('action', { name: 'add', args: { paths: files.map(item => item.path), ...files.some(item => item.status === '!') ? { force: true } : {} } }); }),
		ignore: exclude => { const files = target().files.filter(item => item.status === '?'); void (async () => { for (const item of files) await host.run('rocketbrain.desktop.git', exclude ? 'excludeFile' : 'ignoreFile', place(item)); await reload(); })().catch(fail('The files could not be ignored')); },
		patch: () => void createPatch(known().map(item => item.path)),
		copyPatch: () => void ask<string>('createPatch', { files: known() }).then(text => host.copy(text), fail('The patch could not be made')),
		shelve: () => void shelve(known().map(item => item.path)).then(id => { if (id) { shelfFocus = id; return reload(); } return undefined; }),
		history: command => { const { files } = target(); elsewhere(command, ...files.length === 1 && command === 'rocketbrain.localHistory.show' ? [place(files[0])] : []); },
		git: name => { const { files } = target(); elsewhere('rocketbrain.desktop.git', name, ...files.length === 1 ? [place(files[0])] : []); },
	};
	const silent = gitButton(document, 'archive', 'Shelve Silently', () => void shelveSilently()), ready = () => { silent.disabled = !known().length; };
	// Select Opened File in Changes View: the row of the file of the editor, with the rows above it open.
	const selectOpened = () => {
		const path = file(); if (!path) return;
		const above = (list: GitTreeRow[]): GitTreeRow[] | undefined => { for (const row of list) { if (row.data && (row.data as GitFile).path === path) return [row]; const below = row.rows && above(row.rows); if (below) return [row, ...below]; } return undefined; };
		const way = above(top()); if (!way) return;
		for (const row of way.slice(0, -1)) closed.delete(row.key);
		tree.show(top()); tree.select(way.at(-1)!.key); tree.node.focus();
	};
	tools.append(gitButton(document, 'refresh', 'Refresh', () => void reload()),
		gitButton(document, 'discard', 'Rollback…', () => actions.rollback()), gitButton(document, 'diff', 'Show Diff', () => actions.diff()), silent,
		// View Options: rows that stay open when turned, as the list of the original does; Module is IntelliJ IDEA's only.
		gitButton(document, 'eye', 'View Options', button => {
			const box = button.getBoundingClientRect(), flag = (title: string, option: 'directory' | 'module' | 'ignored', checked: boolean, key?: string) => ({ title, key, checked, stay: true, run: () => setOption(option) });
			host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Group By' }, flag('Directory', 'directory', directory, 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [flag('Module', 'module', byModule, 'Ctrl+Alt+M')] : [], { caption: 'Show' }, flag('Ignored Files', 'ignored', ignoredShown)]);
		}), gitPart(document, 'span', 'rb-gitw-bar'),
		gitButton(document, 'target', 'Select Opened File in Changes View', selectOpened), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
	const box = gitPart(document, 'div', 'rb-gitc-tree'); box.append(tree.node);
	const page = gitPart(document, 'div', 'rb-gitc-page'); page.append(tools, box, lower);
	// The keys of the window: Amend, Commit and Push…, Commit Message History and Show Commit Options.
	page.addEventListener('keydown', event => {
		const keys = `${event.ctrlKey ? 'C' : ''}${event.altKey ? 'A' : ''}${event.shiftKey ? 'S' : ''}${event.metaKey ? 'M' : ''} ${event.code}`;
		if (keys === 'A KeyM') { if (!amend.disabled) amend.click(); } else if (keys === 'CA KeyK') void run(true); else if (keys === 'C KeyM') { if (!history.disabled) showHistory(); } else if (keys === 'C KeyO') showOptions(); else return;
		event.preventDefault(); event.stopPropagation();
	});
	const stash = createGitStashPane(host, ask, () => window.repo(), () => reload(), window.option);
	const shelf = createGitShelfPane(host, ask, { lists, module: () => window.repo()?.name, root: () => window.repo()?.root ?? '', repo: () => window.repo(), option: window.option, when: date => gitWhen(new Date(date).toISOString()),
		remove: value => ask<boolean>('shelfRemove', { value }), done: () => reload() });
	node.append(page, shelf.node, stash.node); stash.node.hidden = shelf.node.hidden = true; say(); press(); ready();
	// The message is chosen as a whole, so that typing starts a new one; one that was given stays.
	// A question that came up while the window was opening keeps the keyboard.
	const isBelow = () => [...document.querySelectorAll('[aria-modal="true"]')].some(open => !open.contains(node));
	const focus = () => { if (node.isConnected) { wantsFocus = false; if (isBelow()) return; message.focus(); if (!given) message.select(); } else wantsFocus = true; };
	// A popup of the window closes with Escape, a press outside it, or the next popup.
	const popup = (element: HTMLElement, place: () => void, first: HTMLElement, isOwn: (place: Element) => boolean = () => false) => {
		closePopup?.(); host.root.append(element); place();
		const close = () => { element.remove(); document.removeEventListener('pointerdown', outside, true); if (closePopup === close) closePopup = undefined; };
		const outside = (event: Event) => { if (!element.contains(event.target as Node) && !isOwn(event.target as Element)) close(); };
		element.addEventListener('keydown', event => { if (event.key !== 'Escape') return; event.preventDefault(); event.stopPropagation(); close(); message.focus(); });
		document.addEventListener('pointerdown', outside, true); endWithFocus(element, close, () => message.focus(), isOwn); closePopup = close; first.focus(); return close;
	};
	// Commit Message History stands on the message box at its left edge. Typing filters the messages; Enter or a click puts one in the box.
	const showHistory = () => {
		const list = messages(); if (!list.length) return;
		const box = gitPart(document, 'div', 'rb-tool-window-context-menu rb-gitc-history'), filter = gitPart(document, 'input', 'rb-gitc-history-filter rb-empty') as HTMLInputElement, items = gitPart(document, 'div', 'rb-gitc-history-rows');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Commit Message History'); items.setAttribute('role', 'listbox'); items.setAttribute('aria-label', 'Commit Message History'); filter.setAttribute('aria-label', 'Filter'); filter.spellcheck = false;
		let at = 0, shown = list;
		const place = () => { const area = message.getBoundingClientRect(); box.style.left = `${Math.max(8, Math.min(area.left, view.innerWidth - box.offsetWidth - 8))}px`; box.style.top = `${Math.max(8, area.top - box.offsetHeight)}px`; };
		const choose = (text: string) => { close(); message.value = text; typed = true; message.focus(); say(); press(); void keep(); };
		const fill = () => {
			shown = list.filter(text => text.toLowerCase().includes(filter.value.toLowerCase())); at = Math.max(0, Math.min(at, shown.length - 1)); filter.classList.toggle('rb-empty', !filter.value);
			items.replaceChildren(...shown.map((text, index) => {
				const item = gitPart(document, 'div', `rb-gitc-history-row${index === at ? ' rb-selected' : ''}`, text.trim().split(/\r?\n/)[0]); item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === at)); item.title = text;
				item.addEventListener('mousemove', () => { if (at !== index) { at = index; fill(); } }); item.addEventListener('mousedown', event => event.preventDefault()); item.addEventListener('click', () => choose(text));
				return item;
			}));
			if (box.isConnected) place();
		};
		filter.addEventListener('input', () => { at = 0; fill(); });
		filter.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { if (shown.length) { at = (at + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length; fill(); } }
			else if (event.key === 'Enter') { if (shown[at] !== undefined) choose(shown[at]); }
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		box.append(filter, items); fill();
		const close = popup(box, place, filter);
	};
	// Show Commit Options stands on the button at its left edge. Author and Sign-off commit go to Git; the checks are the settings of
	// Version Control > Commit. Three rows have nothing behind them yet and are off.
	const showOptions = () => {
		const java = host.mode() === 'java', box = gitPart(document, 'div', 'rb-gitc-options');
		box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Commit Options');
		const section = (text: string) => { const line = gitPart(document, 'div', 'rb-gitc-options-section'); line.append(gitPart(document, 'span', '', text), gitPart(document, 'span', 'rb-gitc-options-rule')); return line; };
		const choice = (text: string, checked: boolean, link?: string, on = false) => {
			const row = gitPart(document, 'div', 'rb-gitc-options-row'), input = gitPart(document, 'input') as HTMLInputElement, label = gitPart(document, 'label', '', text);
			input.type = 'checkbox'; input.checked = checked; input.disabled = !on; input.id = `rb-gitc-option-${text.replace(/\W+/g, '-').toLowerCase()}`; label.htmlFor = input.id; row.append(input, label);
			let go: HTMLButtonElement | undefined; if (link) { go = gitPart(document, 'button', 'rb-gitc-link', link) as HTMLButtonElement; go.type = 'button'; go.disabled = true; row.append(go); }
			return { row, input, label, go };
		};
		// A box that is a setting, and the choice behind its link.
		const kept = changes.limits?.checks, save = async (name: keyof GitCommitChecks, value: boolean | string) => {
			try { const now = await ask<GitCommitChecks>('commitOption', { name, value }); if (changes.limits) changes.limits.checks = now; Object.assign(kept!, now); } catch (failure) { host.notify('error', 'The option could not be saved', (failure as Error).message); }
		};
		const bound = (text: string, name: 'reformat' | 'rearrange' | 'optimizeImports' | 'cleanup' | 'analyze' | 'todo' | 'afterCommit', link?: string) => {
			const made = choice(text, kept ? kept[name] : name === 'analyze' || name === 'todo' || name === 'afterCommit', link, !!kept);
			made.input.addEventListener('change', () => void save(name, made.input.checked)); return made;
		};
		const pick = ({ go, label }: { go?: HTMLButtonElement; label: HTMLElement }, name: 'cleanupProfile' | 'analyzeProfile' | 'todoFilter', words: (chosen: string) => string) => {
			if (!go || !kept) return; go.disabled = false; let choices: Promise<GitCommitChoices> | undefined;
			const rows = async () => { const { profiles, filters } = await (choices ??= ask<GitCommitChoices>('commitChoices')); return name === 'todoFilter' ? [{ key: '', title: 'Show All' }, ...filters.map(filter => ({ key: filter, title: filter }))] : profiles.map(profile => ({ key: profile.current ? '' : profile.key, title: profile.name })); };
			const draw = async () => { const chosen = kept[name] ? (await rows()).find(row => row.key === kept[name])?.title : undefined; label.textContent = words(chosen ?? ''); };
			if (kept[name]) void draw().catch(() => undefined);
			go.addEventListener('click', () => void rows().then(list => {
				const at = go.getBoundingClientRect(), chosen = list.some(row => row.key === kept[name]) ? kept[name] : '';
				if (box.isConnected) host.menu({ x: at.left, y: at.bottom + 2 }, go.textContent!, list.map(row => ({ title: row.title, checked: row.key === chosen, run: () => void save(name, row.key).then(draw).catch(() => undefined) })));
			}, failure => host.notify('error', 'The choices could not be read', (failure as Error).message)));
		};
		const who = gitPart(document, 'div', 'rb-gitc-options-author'), whoLabel = gitPart(document, 'label', '', 'Author:'), whoInput = gitPart(document, 'input') as HTMLInputElement;
		whoInput.id = 'rb-gitc-option-author'; whoLabel.htmlFor = whoInput.id; whoInput.value = commitAuthor; whoInput.spellcheck = false; whoInput.addEventListener('input', () => { commitAuthor = whoInput.value; }); who.append(whoLabel, whoInput);
		const sign = choice('Sign-off commit', signOff, undefined, true);
		sign.row.title = 'Ends the message with a Signed-off-by line for the name and e-mail Git commits with'; sign.input.addEventListener('change', () => { signOff = sign.input.checked; });
		const cleanup = bound('Cleanup', 'cleanup', 'Choose profile'), analyze = bound('Analyze code', 'analyze', 'Choose profile'), todo = bound('Check TODO', 'todo', 'Configure');
		pick(cleanup, 'cleanupProfile', name => name ? `Cleanup with '${name}' profile` : 'Cleanup'); pick(analyze, 'analyzeProfile', name => name ? `Analyze code with '${name}' profile` : 'Analyze code'); pick(todo, 'todoFilter', name => name ? `Check TODO (${name})` : 'Check TODO');
		const checks = java ? [bound('Reformat code', 'reformat'), bound('Rearrange code', 'rearrange'), bound('Optimize imports', 'optimizeImports'), cleanup, choice('Check malicious dependencies', false), choice('Update copyright', false)]
			: [bound('Reformat code', 'reformat'), cleanup];
		box.append(section('Git'), who, sign.row, section('Commit Checks'), ...checks.map(item => item.row), section('Advanced Commit Checks'),
			analyze.row, todo.row, choice('Run Configuration', false, 'Choose configuration').row,
			gitPart(document, 'div', 'rb-gitc-options-line'), bound('Run advanced checks after a commit is done', 'afterCommit').row, gitPart(document, 'div', 'rb-gitc-options-note', 'A failed check does not stop the commit'));
		popup(box, () => { const gear = options.getBoundingClientRect(); box.style.left = `${Math.max(8, Math.min(gear.left, view.innerWidth - box.offsetWidth - 8))}px`; box.style.top = `${Math.max(8, gear.top - box.offsetHeight)}px`; }, sign.input, place => !!place.closest?.('.rb-tool-window-context-menu'));
	};
	// The Commit, Shelf and Stash tabs stand in place of the name of the tool window while the repository has shelves or stashes;
	// without them the window has its name only (IntelliJ IDEA 2026.3 with and without a stash, and with a shelf).
	const drawTabs = () => {
		const title = header?.parentElement;
		if (!title || !stashes.length && !shelves.length) { strip?.remove(); title?.classList.remove('rb-gitc-title'); title?.parentElement?.classList.remove('rb-terminal-header'); return; }
		if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Commit'); }
		const item = (text: string, which: 'commit' | 'shelf' | 'stash') => {
			const on = tab === which, made = gitPart(document, 'div', `rb-terminal-tab${on ? ' rb-selected' : ''}`); made.setAttribute('role', 'tab'); made.setAttribute('aria-selected', String(on)); made.setAttribute('aria-label', text);
			made.append(gitPart(document, 'span', 'rb-terminal-tab-label', text)); made.addEventListener('click', event => { event.stopPropagation(); turn(which, true); }); return made;
		};
		strip.replaceChildren(item('Commit', 'commit'), ...shelves.length ? [item('Shelf', 'shelf')] : [], ...stashes.length ? [item('Stash', 'stash')] : []);
		title.classList.add('rb-gitc-title'); title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild);
	};
	const turn = (which: 'commit' | 'shelf' | 'stash', focusIt = false) => {
		tab = which === 'stash' && stashes.length ? 'stash' : which === 'shelf' && shelves.length ? 'shelf' : 'commit'; page.hidden = tab !== 'commit'; stash.node.hidden = tab !== 'stash'; shelf.node.hidden = tab !== 'shelf'; drawTabs();
		if (focusIt && node.isConnected) { if (tab === 'stash') stash.focus(); else if (tab === 'shelf') shelf.focus(); else message.focus(); }
	};
	const listedChanges = async (): Promise<GitShelveChanges> => { const found = await ask<GitCommitChanges>('changes', {}); return { files: found.files, lists: gitListsOf(found.lists, found.files) }; };
	const rollbackOf = (files: readonly GitFile[]) => window.actions.rollbackDialog(files.map(file => file.path));
	// Shelve Changes…: the changes Git knows, all checked, or the given ones; after shelving, the Shelf tab with the new shelf.
	const shelve = async (only?: readonly string[]): Promise<string | undefined> => {
		let found: GitShelveChanges;
		try { await keep(); found = await listedChanges(); } catch (failure) { host.notify('error', 'The changes could not be read', (failure as Error).message); return undefined; }
		const module = host.mode() === 'java' ? window.repo()?.name : undefined;
		const choice = await showGitShelve(host, ask, { changes: found, only, module, messages: messages(), refresh: listedChanges, diff: file => diff([file]), option: window.option, rollback: rollbackOf });
		if (!choice) return undefined;
		try { return (await ask<{ id: string }>('shelve', choice)).id; } catch (failure) { host.notify('error', 'Shelve failed', (failure as Error).message); await reload(); return undefined; }
	};
	// Git > Patch (docs/desktop-03810-git-patch.md). Create Patch from Local Changes: the Shelve Changes window as Create Patch, then
	// Patch File Settings.
	const createPatch = async (only?: readonly string[]) => {
		let found: GitShelveChanges;
		try { await keep(); found = await listedChanges(); } catch (failure) { host.notify('error', 'The changes could not be read', (failure as Error).message); return; }
		const module = host.mode() === 'java' ? window.repo()?.name : undefined, root = (window.repo()?.root ?? '').replace(/\//g, '\\');
		const choice = await showGitShelve(host, ask, { changes: found, only, module, messages: messages(), refresh: listedChanges, diff: file => diff([file]), option: window.option, rollback: rollbackOf, patch: true });
		if (!choice) return;
		const settings = await showGitPatch(host, { file: `${root}\\${gitPatchName(choice.message)}`, base: root });
		if (!settings) return; const { clipboard, file: to, ...how } = settings;
		try {
			if (clipboard) { host.copy(await ask<string>('createPatch', { files: choice.files, ...how })); host.notify('info', 'The patch is in the clipboard'); return; }
			await ask('createPatch', { files: choice.files, file: to, ...how }); await gitPatchMade(host, window.repo(), to);
		} catch (failure) { host.notify('error', 'The patch could not be created', (failure as Error).message); }
	};
	// Apply Patch…: the file chooser, then Apply Patch; Import to Shelf gives the new shelf, for the Shelf tab. The row of a patch file in
	// the Project view gives that file and skips the chooser (docs/desktop-03940-apply-patch-file.md). Apply Patch from Clipboard… has no
	// file at all, and a project without Git no shelf (docs/desktop-04990-git-and-execute.md).
	const applyPatch = async (given?: string, pasted = false): Promise<string | undefined> => {
		const repo = window.repo(), key = repo?.key ?? '', ask = <T>(op: string, details: object) => host.request<T>(op, { key, ...details });
		const pick = (from: string) => host.run('rocketbrain.desktop.pickPath', { open: from, title: 'Select Path' }) as Promise<string | undefined>;
		const root = repo?.root ?? '', file = pasted ? '' : given ?? await pick(root); if (!file && !pasted) return undefined;
		let first: GitPatchRead;
		try { first = pasted ? await ask<GitPatchRead>('clipboardPatch', {}) : await ask<GitPatchRead>('readPatch', { file }); } catch (failure) { host.notify('error', 'The patch could not be read', (failure as Error).message); return undefined; }
		try { return await applyRead(first, { pasted, repo, pick, ask }); } finally { if (pasted) void ask('clipboardPatchDone', { file: first.file }).catch(() => {}); }
	};
	const applyRead = async (first: GitPatchRead, { pasted, repo, pick, ask }: { pasted: boolean; repo: GitRepo | undefined; pick(from: string): Promise<string | undefined>; ask<T>(op: string, details: object): Promise<T> }): Promise<string | undefined> => {
		const module = host.mode() === 'java' ? repo?.name : undefined;
		const choice = await showGitApplyPatch(host, first, { module, pasted, plain: !repo, lists: lists(), read: name => ask<GitPatchRead>('readPatch', { file: name }), pick: value => pick(value || (repo?.root ?? '')),
			root: repo?.root, option: window.option, have: names => ask<boolean[]>('haveFiles', { names }),
			diff: (one, patch, place) => void ask('patchDiff', { file: patch, path: one.path, ...place ? { place } : {} }).catch(failure => host.notify('error', 'The file could not be compared', (failure as Error).message)) });
		if (!choice) return undefined;
		if (choice.how === 'shelf') {
			try { return (await ask<{ id: string }>('patchShelf', { file: choice.file, paths: choice.paths, message: choice.comment })).id; }
			catch (failure) { host.notify('error', 'Import to Shelf failed', (failure as Error).message); return undefined; }
		}
		try {
			// Files that the patch does not fit wait with their conflicts for the merge window.
			const { conflicts, back } = await ask<{ conflicts: string[]; back?: string }>('applyPatch', { file: choice.file, paths: choice.paths, list: gitListTarget(choice.list), ...choice.places ? { places: choice.places } : {} });
			if (conflicts?.length && back) await window.actions.patchConflicts(conflicts, back);
		} catch (failure) { host.notify('error', 'The patch could not be applied', (failure as Error).message); }
		await reload(); return undefined;
	};
	return {
		node, reload, shelve, createPatch, applyPatch,
		// Commit…, Commit File… and Commit Directory…: the window shows the changes read again, with these checked.
		async open(request: GitCommitOpen = {}) {
			given = typeof request.message === 'string';
			if (typeof request.message === 'string') { begun = typed = true; amend.checked = false; message.value = request.message; folding = request.rebase; press(); }
			// Unstash Changes… opens the Stash tab with the focus in the stashes.
			if (request.stash) { stashFocus = true; await reload(); return; }
			// Show Shelf and Shelve Changes… open the Shelf tab with the focus in the shelves.
			if (request.shelf) { shelfFocus = request.shelf; await reload(); return; }
			if (tab !== 'commit') turn('commit');
			pending = request.all || request.only || request.under !== undefined ? request : undefined; focus(); await reload();
		},
		// Show on Double-Click and Configure Local Changes of the Options menu.
		option: (name: string) => name === 'diff' ? !source : name === 'source' ? source : name === 'changelists',
		doubleClick: (value: 'diff' | 'source') => setOption('source', value === 'source'),
		changed(event?: { what?: string }) { if (event?.what !== 'changes' && event?.what !== 'repository') return; if (node.isConnected) later(); else stale = true; },
		// Shown again in the same pane, the window reads what changed while it was out of the page (docs/desktop-03900-module-settings.md).
		attach(body: HTMLElement | undefined) { if (!body) return; if (node.parentElement === body) { if (stale) void reload(); return; } body.classList.add('rb-gitw-body'); body.append(node); if (stale) void reload(); if (wantsFocus) focus(); },
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); title?.classList.remove('rb-gitc-title'); } return; }
			header = button; drawTabs();
		},
		dispose() { view.clearTimeout(waiting); view.clearTimeout(keeping); closePopup?.(); strip?.remove(); node.remove(); },
	};
}

// A tool window of its own beside the Commit tool window. opened: whether it has a tab.
interface GitSideWindow { pane(): HTMLElement | undefined; show(): Promise<unknown>; hide(): void; opened(open: boolean): void }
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
	// The Changes and the Repositories tool window: the view, and the button that stands on the bar while the window has a tab.
	readonly changes: GitSideWindow; readonly repositories: GitSideWindow;
	widget(): HTMLElement;
	// The file of the active editor, when it is on the disk.
	file(): string | undefined;
	// The lines of the active editor's selection, from 0 with the end not included, and its text.
	lines(): { start: number; end: number; text: string } | undefined;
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
		readState: () => workbench.read(gitWindowStorageKey), writeState: value => workbench.write(gitWindowStorageKey, value),
		affected: request => void (request.kind === 'repository' ? repositories() : changes()).open(request), reveal: () => focus(), get diff() { return makeDiff; } };
	// The diff editor of the History tab preview, from the Local History windows (desktop/workbench/rocketbrainLocalHistoryConnect.ts).
	let makeDiff: GitWindowHost['diff']; void workbench.run<GitWindowHost['diff']>('rocketbrain.desktop.historyDiff').then(value => { makeDiff = value ?? undefined; }, () => undefined);
	// Made when something of Git is asked for first.
	let made: ReturnType<typeof createGitWindow> | undefined; const window = () => made ??= createGitWindow(host); let closePopup: (() => void) | undefined;
	let committing: ReturnType<typeof createGitCommitWindow> | undefined; const commitWindow = () => committing ??= createGitCommitWindow(host, window(), () => current());
	let changing: ReturnType<typeof createGitChangesWindow> | undefined;
	const changes = () => changing ??= createGitChangesWindow({ root: workbench.root, make: kind => window().details(kind), difference: (left, under) => window().difference(left, under), history: (file, id) => void focus().then(() => window().showHistory({ file, id })),
		show: () => workbench.changes.show(), hide: () => workbench.changes.hide(), opened: open => workbench.changes.opened(open) });
	// Show Repository at Revision (docs/desktop-05990-git-details.md).
	let browsing: ReturnType<typeof createGitChangesWindow> | undefined;
	const repositories = () => browsing ??= createGitChangesWindow({ root: workbench.root, label: 'Repositories', project: workbench.project, make: kind => window().details(kind), difference: (left, under) => window().difference(left, under), repository: id => window().repository(id),
		history: (file, id) => void focus().then(() => window().showHistory({ file, id })), show: () => workbench.repositories.show(), hide: () => workbench.repositories.hide(), opened: open => workbench.repositories.opened(open) });
	const showCommit = async (request: GitCommitOpen) => { await workbench.run('rocketbrain.gitCommit.focus'); await commitWindow().open(request); };
	// The popup stands at the toolbar's branch button, or at the widget that asked for it, as the status bar's Git Branch.
	const branches = async (anchor?: HTMLElement) => { if (closePopup) { const close = closePopup; closePopup = undefined; if (workbench.root.querySelector('.rb-gitb')) { close(); return; } } closePopup = await showGitBranches(host, window(), anchor ?? workbench.widget(), () => void workbench.run('rocketbrain.vcs.commit.show')); };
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
	// The rows of a folder's Git menu (docs/desktop-03870-git-folder-rows.md): its name in the titles, the root's being the repository's.
	const folderName = (folder: string) => folder.split('/').at(-1) || window().repo()?.name || '';
	const difference = (under: string, left: string, title: string) => void changes().open({ kind: 'difference', left, under, title });
	const tasks: Record<string, (argument?: unknown) => unknown> = {
		branches: () => branches(), push: () => window().actions.push(), update: () => window().actions.updateProject(), fetch: () => window().actions.fetch(), newBranch: () => window().actions.newBranch(), newTag: () => { const head = window().repo()?.refs.head; return head ? window().actions.newTag(head) : undefined; },
		conflicts: () => window().actions.conflicts(), abortMerge: () => window().actions.abortMerge(), abortCherryPick: () => window().actions.abortCherryPick(), abortRevert: () => window().actions.abortRevert(),
		continueRebase: () => window().actions.continueRebase(), skipCommit: () => window().actions.skipCommit(), abortRebase: () => window().actions.abortRebase(),
		copyBranch: () => { const branch = window().repo()?.refs.branch; if (branch) host.copy(branch); },
		remotes: () => window().actions.remotes(), pull: () => window().actions.pullDialog(), merge: () => window().actions.mergeDialog(), rebase: () => window().actions.rebaseDialog(), resetHead: () => window().actions.resetHead(),
		stash: () => window().actions.stashDialog(), fileHistory: async tab => { const file = current(tab); if (file) { await focus(); window().showHistory({ file, id: null }); } },
		fileDiff: tab => { const file = current(tab); if (file) window().actions.currentFileDiff(file); },
		// History for Selection (docs/desktop-03770-git-selection-history.md): the window of its own with the lines of the editor.
		selectionHistory: async tab => {
			const file = current(tab), lines = workbench.lines(), repo = window().repo(); if (!file || !lines || !repo) return;
			const ask = <T>(op: string, details: object) => host.request<T>(op, { key: repo.key, ...details }), { actions } = window();
			let rows: GitSelectionRow[];
			try { rows = await ask<GitSelectionRow[]>('selectionHistory', { path: file, ...lines }); } catch (failure) { host.notify('error', 'The history could not be read', (failure as Error).message); return; }
			const request: GitSelectionRequest = { rows, date: gitRevisionTime, place: (id, path, text, near) => ask<number>('selectionPlace', { id, path, text, near }),
				compare: row => actions.fileDiff({ status: row.parent ? 'M' : 'A', path: row.path }, row.id), compareLocal: row => actions.local({ status: 'M', path: row.path }, row.id),
				copy: row => host.copy(row.id), showInLog: row => void focus().then(() => window().showCommit({ commit: row.id })),
				// The main window takes the focus back from History for Selection, which stays open.
				affected: row => { workbench.root.ownerDocument.defaultView?.focus(); void changes().open({ kind: 'changes', id: row.id, path: row.path }); } };
			void workbench.run('rocketbrain.desktop.gitSelectionHistory', request);
		},
		commitWindow: argument => showCommit({ all: true, ...argument && typeof argument === 'object' && typeof (argument as { message?: unknown }).message === 'string' ? { message: (argument as { message: string }).message, rebase: (argument as { rebase?: string }).rebase } : {} }),
		commitFile: tab => { const file = current(tab); return file ? showCommit({ only: [file] }) : undefined; }, commitDirectory: tab => { const folder = currentFolder(tab); return folder !== undefined ? showCommit({ under: folder }) : undefined; },
		addFolder: tab => { const folder = currentFolder(tab); return folder !== undefined ? window().actions.addFolder(folder) : undefined; },
		folderHistory: async tab => { const folder = currentFolder(tab); if (folder === undefined) return; await focus(); window().openLog({ branches: ['HEAD'], ...folder ? { paths: [folder] } : {} }, `Log: on HEAD for ${folderName(folder)}`); },
		compareFolderRevision: tab => { const folder = currentFolder(tab); return folder !== undefined ? showGitFileRevisions(host, window(), folder, id => difference(folder, id, `Difference Between ${gitShortId(id)} and Local Versions in ${folderName(folder)}`)) : undefined; },
		compareFolderBranch: tab => {
			const folder = currentFolder(tab), branch = window().repo()?.refs.branch; if (folder === undefined) return undefined;
			return showGitCompareBranch(host, window(), folder, name => difference(folder, name, `Difference Between ${name} and ${branch ? `${branch} (Local)` : 'Local'} Versions in ${folderName(folder)}`));
		},
		rollbackFolder: tab => { const folder = currentFolder(tab); return folder !== undefined ? window().actions.rollbackDialog({ under: folder }) : undefined; },
		commitRefresh: () => commitWindow().reload(), unstash: () => showCommit({ stash: true }),
		shelve: async () => { const id = await commitWindow().shelve(); if (id) await showCommit({ shelf: id }); }, showShelf: () => showCommit({ shelf: true }),
		createPatch: () => commitWindow().createPatch(), applyPatch: async (argument?: unknown) => { const file = URI.isUri(argument) ? argument as URI : undefined; const id = await commitWindow().applyPatch(file?.scheme === 'file' ? file.fsPath : undefined); if (id) await showCommit({ shelf: id }); },
		applyClipboardPatch: async () => { const id = await commitWindow().applyPatch(undefined, true); if (id) await showCommit({ shelf: id }); },
		addFile: tab => { const file = current(tab); return file ? window().actions.addFile(file) : undefined; },
		ignoreFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, false); if (written) await workbench.run('vscode.open', URI.file(written)); },
		excludeFile: async tab => { const file = current(tab), written = file && await window().actions.ignoreFile(file, true); if (written) await workbench.run('vscode.open', URI.file(written)); },
		currentRevision: tab => { const file = current(tab); return file ? showGitCurrentRevision(host, window(), file) : undefined; },
		rollbackFile: tab => { const file = current(tab); return file ? window().actions.rollbackDialog(file) : undefined; }, rollback: () => window().actions.rollbackDialog(),
		compareRevision: tab => { const file = current(tab); return file ? showGitFileRevisions(host, window(), file) : undefined; }, compareBranch: tab => { const file = current(tab); return file ? showGitCompareBranch(host, window(), file) : undefined; }, worktree: () => { const { actions } = window(); return actions.worktree(actions.current()); }, worktrees: async () => { await focus(); window().worktrees(); }, checkoutRevision: () => window().actions.checkoutRevision(),
		show: async target => { if (target) await window().showCommit(target as { commit: string }); else window().focus(); }, history: async file => { await focus(); window().showHistory({ file: String(file), id: null }); }, tab: name => window().tab(name as 'next'),
	};
	const commands = [CommandsRegistry.registerCommand('rocketbrain.desktop.gitWindowChanged', (_: ServicesAccessor, event?: { what?: string; settings?: GitRepo['settings'] }) => { committing?.changed(event); if (event?.what === 'changes') return; made?.changed(event); if (event?.what !== 'console') workbench.refreshWidget(); }),
		CommandsRegistry.registerCommand('rocketbrain.desktop.git', async (_: ServicesAccessor, name: string, argument?: unknown) => { const task = Object.hasOwn(tasks, name) ? tasks[name] : undefined; if (!task) return; if (!window().repo() && name !== 'show' && name !== 'tab' && name !== 'branches') await window().reload(); await task(argument); }),
		CommandsRegistry.registerCommand('rocketbrain.desktop.openFolder', (_: ServicesAccessor, folder: string) => workbench.run('vscode.openFolder', URI.file(folder), { forceNewWindow: true })),
		CommandsRegistry.registerCommand('rocketbrain.desktop.pickPath', async (accessor: ServicesAccessor, { file, folder, open, title }: { file?: string; folder?: string; open?: string; title?: string }) => {
			const dialogs = accessor.get(IFileDialogService);
			if (open !== undefined) return (await dialogs.showOpenDialog({ title: title ?? 'Open', canSelectFiles: true, canSelectFolders: false, canSelectMany: false, defaultUri: open ? URI.file(open) : undefined }))?.[0]?.fsPath;
			if (file !== undefined) return (await dialogs.showSaveDialog({ title: 'Patch File', defaultUri: file ? URI.file(file) : undefined }))?.fsPath;
			return (await dialogs.showOpenDialog({ title: 'Location', canSelectFolders: true, canSelectFiles: false, canSelectMany: false, defaultUri: folder ? URI.file(folder) : undefined }))?.[0]?.fsPath;
		}), ...(['next', 'previous', 'list', 'close', 'closeAll', 'closeOthers'] as const).map(name => CommandsRegistry.registerCommand(`rocketbrain.desktop.gitTab.${name}`, () => made?.tab(name))),
		...(['diff', 'source'] as const).map(name => CommandsRegistry.registerCommand(`rocketbrain.desktop.gitCommit.${name}`, () => commitWindow().doubleClick(name))),
		CommandsRegistry.registerCommand('rocketbrain.desktop.gitCommit.changelists', () => undefined), CommandsRegistry.registerCommand('rocketbrain.desktop.gitChanges.closeAll', () => changing?.closeAll()), CommandsRegistry.registerCommand('rocketbrain.desktop.gitRepositories.closeAll', () => browsing?.closeAll())];
	return {
		branches,
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { if (!made && !shown) return; window().header(button, shown); if (shown) window().attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		// The marks of the Commit tool window's Options menu.
		commitOption: (name: string) => commitWindow().option(name),
		updateCommit(button: HTMLButtonElement, shown: boolean) { if (!committing && !shown) return; commitWindow().header(button, shown); if (shown) commitWindow().attach(workbench.commitPane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		updateChanges(button: HTMLButtonElement, shown: boolean) { if (!changing && !shown) return; changes().header(button, shown); if (shown) changes().attach(workbench.changes.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		updateRepositories(button: HTMLButtonElement, shown: boolean) { if (!browsing && !shown) return; repositories().header(button, shown); if (shown) repositories().attach(workbench.repositories.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const command of commands) command.dispose(); closePopup?.(); committing?.dispose(); changing?.dispose(); browsing?.dispose(); made?.dispose(); },
	};
}
// END ROCKETBRAIN GIT BRANCHES
