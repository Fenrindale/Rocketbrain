import { gitButton, gitChoice, gitCount, gitDialog, gitField, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitFile } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT CHANGELISTS
// The changelists of the Commit tool window as IntelliJ IDEA and DataGrip 2026.3 show them (docs/desktop-04570-commit-changelists.md):
// the windows that make, change, choose and delete one, and the menu of the rows of the window. The extension keeps the lists in the
// Git folder of the repository (src/vcs/git-changelists.js).

export interface GitChangelist { id: string; name: string; comment: string; active: boolean; paths: string[] }
// fresh: no list has the name yet.
export interface GitChangelistChoice { name: string; comment: string; active: boolean; fresh: boolean }
export const gitUsualList = 'default';
const sameList = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
// The key of the row of a list.
export const gitListKey = (list: { id: string }) => list.id === gitUsualList ? 'changes' : `list:${list.id}`;
// The lists the extension gave; without them every change is in the one list "Changes".
export const gitListsOf = (lists: readonly GitChangelist[] | undefined, files: readonly GitFile[]): GitChangelist[] =>
	lists?.length ? [...lists] : [{ id: gitUsualList, name: 'Changes', comment: '', active: true, paths: files.map(file => file.path) }];
// "New changelist", then "New changelist-2" while the name before is taken.
export function gitListName(lists: readonly GitChangelist[], base = 'New changelist'): string {
	let name = base;
	for (let number = 2; lists.some(list => sameList(list.name, name)); number++) name = `${base}-${number}`;
	return name;
}

// Name, Comment and Set active. With choose the name is a field with the list of the changelists: a name that is not there yet makes a
// new one and is marked New, and the comment is the one of the list the name is of. A fixed comment stays as it is given.
export function gitChangelistFields(host: GitDialogHost, request: { lists: readonly GitChangelist[]; name: string; choose?: readonly GitChangelist[]; comment?: string; own?: GitChangelist }, changed: (ready: boolean) => void) {
	const document = host.root.ownerDocument, { lists, choose, own } = request, find = (name: string) => lists.find(list => sameList(list.name, name));
	const name = gitInput(document, request.name, 'Name:'), comment = gitPart(document, 'textarea', 'rb-gitd-list-comment'), active = gitChoice(document, 'checkbox', 'Set active', !!own?.active);
	const box = gitPart(document, 'div', 'rb-gitd-list-name'), badge = gitPart(document, 'span', 'rb-gitd-list-new', 'New');
	let written = request.comment ?? '';
	comment.spellcheck = false; comment.setAttribute('aria-label', 'Comment:'); active.input.disabled = !!own?.active;
	const ready = () => {
		const text = name.value.trim(), found = find(text), taken = !choose && !!found && found !== own;
		badge.hidden = !choose || !text || !!found; name.title = taken ? 'Another changelist has this name' : ''; name.classList.toggle('rb-gitd-list-taken', taken);
		changed(!!text && !taken);
	};
	const follow = () => { if (request.comment === undefined && choose) comment.value = find(name.value)?.comment ?? written; ready(); };
	const open = () => {
		if (!choose?.length) return;
		const place = box.getBoundingClientRect();
		host.menu({ x: place.left, y: place.bottom + 2 }, 'Name', choose.map(list => ({ title: list.name, run: () => { name.value = list.name; follow(); name.focus(); } })));
	};
	comment.value = own?.comment ?? written; if (choose) follow();
	comment.addEventListener('input', () => { if (!find(name.value)) written = comment.value; });
	name.addEventListener('input', () => choose ? follow() : ready());
	name.addEventListener('keydown', event => { if (!choose || event.key !== 'ArrowDown') return; event.preventDefault(); event.stopPropagation(); open(); });
	box.append(name); if (choose) { const arrow = gitButton(document, 'chevron-down', 'Show the changelists', open); arrow.tabIndex = -1; box.append(badge, arrow); }
	return { nodes: [gitField(document, 'Name:', box), gitField(document, 'Comment:', comment), active.row], name, comment, ready,
		read: (): GitChangelistChoice => ({ name: name.value.trim(), comment: comment.value.trim(), active: active.input.checked, fresh: !find(name.value) }) };
}
// New Changelist, Edit Changelist (own) and Move to Another Changelist (choose, the lists the changes can go to).
export function showGitChangelistForm(host: GitDialogHost, request: { title: string; lists: readonly GitChangelist[]; own?: GitChangelist; choose?: readonly GitChangelist[] }): Promise<GitChangelistChoice | undefined> {
	const name = request.own?.name ?? request.choose?.[0]?.name ?? gitListName(request.lists);
	return gitDialog<GitChangelistChoice>(host, { title: request.title, width: 500, height: 230, help: !request.own }, (body, frame) => {
		const fields = gitChangelistFields(host, { lists: request.lists, name, own: request.own, choose: request.choose }, ready => { frame.accept.disabled = !ready; });
		body.classList.add('rb-gitd-list'); body.append(...fields.nodes); fields.ready();
		return { focus: fields.name, read: () => fields.read() };
	});
}
// Select Target Changelist of Undo Commit: the list for the changes of the commit, with its message for the comment of a new one.
export function showGitChangelist(host: GitDialogHost, request: { lists: readonly GitChangelist[]; comment: string }): Promise<GitChangelistChoice | undefined> {
	return gitDialog<GitChangelistChoice>(host, { title: 'Select Target Changelist', width: 498, height: 230, help: true }, (body, frame) => {
		const fields = gitChangelistFields(host, { lists: request.lists, name: request.lists.find(list => list.active)?.name ?? 'Changes', choose: request.lists, comment: request.comment }, ready => { frame.accept.disabled = !ready; });
		body.classList.add('rb-gitd-list'); body.append(...fields.nodes); fields.ready();
		return { focus: fields.name, read: () => fields.read() };
	});
}
// Delete Changelist: an empty list goes at once. The changes of another one go to the active list after a question, and those of the
// active one to the list chosen here. Gives where the changes go, or nothing when the list stays.
export async function askGitListDelete(host: GitDialogHost, list: GitChangelist, lists: readonly GitChangelist[]): Promise<{ to?: string } | undefined> {
	const others = lists.filter(item => item.id !== list.id); if (!others.length) return undefined;
	if (!list.active) return !list.paths.length || await showGitConfirm(host, { title: 'Delete Changelist', text: `Delete the changelist '${list.name}'?\nThe active changelist takes its ${gitCount(list.paths.length, 'change')}.`, ok: 'Yes', cancel: 'No' }) ? {} : undefined;
	const document = host.root.ownerDocument;
	return gitDialog<{ to: string }>(host, { title: 'Delete Active Changelist', width: 415, mark: 'question', text: 'The changelist that takes the changes:' }, body => {
		const select = gitPart(document, 'select', 'rb-dialog-input rb-gitd-list-target');
		select.setAttribute('aria-label', 'Changelist'); select.append(...others.map(item => Object.assign(gitPart(document, 'option'), { value: item.id, textContent: item.name }))); body.append(select);
		return { focus: select, read: () => ({ to: select.value }) };
	});
}

// What the menu of the rows is about: the files the chosen rows stand for, the lists chosen as rows, and the lists of the files.
// own: the one list the rows belong to; count: how many lists there are; files that Git ignores come only alone; tracked: whether Git knows any change at all.
export interface GitChangesTarget { files: readonly GitFile[]; lists: readonly GitChangelist[]; own?: GitChangelist; count: number; tracked: boolean; during?: string | null; stashes: boolean }
export interface GitChangesActions {
	commit(): void; rollback(): void; move(): void; diff(tab?: boolean): void; source(): void; copyPath(): void; remove(): void; add(): void; ignore(exclude: boolean): void;
	create(): void; drop(): void; activate(): void; edit(): void; patch(): void; copyPatch(): void; shelve(): void; refresh(): void;
	// Local History by its command, and a row of the Git menu by its name, for the one file or for the project.
	history(command: string): void; git(name: string): void;
}
export function gitChangesMenu(target: GitChangesTarget, act: GitChangesActions, mode: 'java' | 'database'): RecordedMenuEntry[] {
	const { files, lists, own } = target, ignored = files.length > 0 && files.every(file => file.status === '!'), known = files.filter(file => file.status !== '?' && file.status !== '!'), fresh = files.filter(file => file.status === '?');
	const some = files.length > 0, shown = some && !ignored, unknown = some && !known.length, one = files.length === 1, list = lists.length === 1 ? lists[0] : undefined, database = mode === 'database';
	const row = (title: string, run?: (() => void) | false, key?: string): RecordedMenuEntry => ({ title, ...run ? { run } : {}, ...key ? { key } : {} }), when = (on: boolean, run: () => void) => on && run;
	const file = `Commit ${one ? 'File' : 'Files'}…`, single = (name: string) => when(one && known.length === 1, () => act.git(name));
	const merging = target.during === 'merge', rebasing = target.during === 'rebase', picking = target.during === 'cherry-pick', free = !merging && !rebasing && !picking && target.during !== 'revert';
	const git: RecordedMenuEntry[] = [row(file, when(shown, act.commit)), row('Add', when(fresh.length > 0 || ignored, act.add), 'Ctrl+Alt+A'), '-',
		row('Show Diff', when(shown, () => act.diff()), 'Ctrl+D'), row('Compare with Revision…', single('compareRevision')), row('Compare with Branch or Tag…', when(one && !files[0].path.endsWith('/'), () => act.git('compareBranch'))), row('Show History', single('fileHistory')),
		row('Show Current Revision', single('currentRevision')), row('Rollback…', when(target.tracked, act.rollback), 'Ctrl+Alt+Z'), '-',
		row('Push…', () => act.git('push'), 'Ctrl+Shift+K'), row('Pull…', () => act.git('pull')), row('Fetch', () => act.git('fetch')), '-',
		merging ? row('Abort Merge', () => act.git('abortMerge')) : row('Merge…', when(free, () => act.git('merge'))),
		rebasing ? { title: 'Rebase', rows: [row('Abort Rebase', () => act.git('abortRebase')), row('Continue Rebase', () => act.git('continueRebase')), row('Skip Commit', () => act.git('skipCommit'))] } : row('Rebase…', when(free, () => act.git('rebase'))), '-',
		row('Branches…', () => act.git('branches'), 'Ctrl+Shift+Back Quote'), row('New Branch…', () => act.git('newBranch'), 'Ctrl+Alt+N'), row('New Tag…', () => act.git('newTag')), row('Reset HEAD…', () => act.git('resetHead')), '-',
		row('Stash Changes…', () => act.git('stash')), row('Unstash Changes…', when(target.stashes, () => act.git('unstash'))), '-',
		{ title: 'GitHub', rows: [] }, row('Manage Remotes…', () => act.git('remotes')), row('Clone…', () => act.history('rocketbrain.desktop.cloneRepositoryDialog'))];
	const past: RecordedMenuEntry = { title: 'Local History', rows: [row('Show History…', when(one, () => act.history('rocketbrain.localHistory.show'))), '-', row('Show Project History…', () => act.history('rocketbrain.localHistory.showProject')),
		row('Recent Changes', () => act.history('rocketbrain.desktop.recentChanges'), 'Alt+Shift+C'), row('Put Label…', () => act.history('rocketbrain.localHistory.putLabel'))] };
	const make = [row('New Changelist…', act.create), ...lists.length ? [row('Delete Changelist', when(!!list, act.drop))] : [], ...list && !list.active ? [row('Set Active Changelist', act.activate, 'Ctrl+Space')] : [], row('Edit Changelist…', when(!!own, act.edit), 'F2')];
	const open = files.some(item => item.status !== 'D' && !item.path.endsWith('/'));
	return [row(some ? file : 'Commit…', when(shown, act.commit)), row('Rollback…', when(target.tracked, act.rollback), 'Ctrl+Alt+Z'),
		...some ? [row(lists.length ? 'Move Files to Another Changelist…' : 'Move to Another Changelist…', act.move, 'Alt+Shift+M')] : [],
		row('Show Diff', when(shown, () => act.diff()), 'Ctrl+D'), row('Show Diff in a New Tab', when(shown, () => act.diff(true))), ...database ? [row('Show Local Changes as UML', undefined, 'Ctrl+Alt+Shift+D')] : [],
		...some ? [row('Jump to Source', when(open, act.source), 'F4'), row('Copy Path/Reference…', act.copyPath)] : [], '-',
		row('Delete…', when(open, act.remove), 'Delete'),
		...some ? [row('Add to VCS', when(fresh.length > 0 || ignored, act.add), 'Ctrl+Alt+A')] : [], ...unknown && !ignored ? [{ title: 'Add to .gitignore', rows: [row('.gitignore', () => act.ignore(false)), row('.git/info/exclude', () => act.ignore(true))] }] : [], '-',
		...unknown ? [] : make, row('Create Patch from Local Changes…', when(known.length > 0, act.patch)), row('Copy as Patch to Clipboard', when(known.length > 0, act.copyPatch)), row('Shelve Changes…', when(known.length > 0, act.shelve)), '-',
		row('Refresh', act.refresh), ...some ? ['-' as const, ...unknown && !one ? [] : [past], { title: 'Git', rows: git }] : []];
}
// END ROCKETBRAIN GIT CHANGELISTS
