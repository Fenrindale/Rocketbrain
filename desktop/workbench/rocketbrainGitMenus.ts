import { confirmGitRemove, gitShortId, gitThrough, showGitAsk, showGitConfirm, showGitDefineRemote, showGitMessage, showGitNewBranch, showGitPatch,
	showGitBlocked, showGitChoice, showGitRejected, showGitPush, showGitRebase, showGitRemotes, showGitRenameBranch, showGitReset, showGitRebaseRun, showGitResetHead, showGitRollback, showGitRun, showGitStash, showGitUpdate, showGitWorktree } from './rocketbrainGitDialogs.js';
import { gitListKey, gitListsOf, showGitChangelist } from './rocketbrainGitChangelists.js';
import type { GitChangelist } from './rocketbrainGitChangelists.js';
import type { GitDialogHost, GitFile, GitPushChoice, GitPushInfo, GitRebaseRow, GitRemote } from './rocketbrainGitDialogs.js';
import type { HistoryDiff } from './rocketbrainLocalHistory.js';
import { showGitConflicts } from './rocketbrainGitConflicts.js';
import type { GitConflicts } from './rocketbrainGitConflicts.js';
import type { GitMergeCommit, GitMergeOutcome, GitMergeRequest, GitMergeVersions } from './rocketbrainGitMerge.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT MENUS
// The menus of branches, tags, commits and changed files, and what their rows do. The Git tool window and the Branches popup of
// the title bar share them. The rows and their order are the ones IntelliJ IDEA and DataGrip 2026.3 show.

export interface GitLocal { name: string; commit: string; current: boolean; upstream: string | null; gone: boolean; ahead: number; behind: number }
export interface GitRefs { head: string | null; branch: string | null; local: GitLocal[]; remote: { name: string; remote: string; commit: string }[]; tags: { name: string; commit: string }[]; remotes: string[] }
// What Settings > Version Control > Git and > Confirmation say of these menus (src/vcs/git-settings.js).
export interface GitWindowSettings { protectedBranches: readonly string[]; updateMethod: 'merge' | 'rebase'; updateRejectedPush: boolean; showPushDialog: boolean; showPushDialogForProtected: boolean; stashDiff: 'local' | 'parent'; confirmUpdate: boolean; confirmDrop: boolean; patchCreated: 'ask' | 'nothing' | 'explorer'; safeForcePush: boolean; warnForcePush: boolean; openUpdateInfo: boolean; branchNameSymbol: string }
const gitUsualSettings: GitWindowSettings = { protectedBranches: ['master', 'main'], updateMethod: 'merge', updateRejectedPush: false, showPushDialog: true, showPushDialogForProtected: false, stashDiff: 'local', confirmUpdate: true, confirmDrop: true, patchCreated: 'ask', safeForcePush: true, warnForcePush: true, openUpdateInfo: true, branchNameSymbol: '-' };
export const gitSettingsOf = (repo: { settings?: Partial<GitWindowSettings> } | undefined): GitWindowSettings => ({ ...gitUsualSettings, ...repo?.settings });
export interface GitRepo { key: string; name: string; root: string; refs: GitRefs; settings?: Partial<GitWindowSettings>; favorites: string[]; user: { name: string; email: string }; during: string | null; recent: string[]; used: string[]; repositories: { key: string; name: string; root: string }[] }
export interface GitMark { kind: 'head' | 'local' | 'remote' | 'tag'; name: string; current?: boolean; upstream?: string | null }
export interface GitCommit { id: string; parents: number; subject: string; author: string; refs: GitMark[]; head: boolean; current: boolean; open: boolean }
export interface GitLink { title: string; run(): void }
export interface GitWindowHost extends GitDialogHost {
	request<T>(op: string, details?: object): Promise<T>;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	notify(kind: 'info' | 'warning' | 'error', title: string, text?: string, links?: GitLink[]): void;
	copy(text: string): void;
	project(): string;
	mode(): 'java' | 'database';
	openFolder(folder: string): void;
	readState(): string | null;
	writeState(value: string): void;
	// Show All Affected Files: the Changes tool window with the files of a commit, the given file chosen.
	affected?(request: { kind: 'changes' | 'paths'; id: string; path?: string }): void;
	// Shows the Git tool window, for the rows that open a tab of it from elsewhere.
	reveal?(): Promise<unknown>;
	// The diff editor of the preview of a History tab.
	diff?(container: HTMLElement, changed: () => void): HistoryDiff;
}
// What the menus need from the place that shows them.
export interface GitPlace {
	repo(): GitRepo | undefined;
	reload(): Promise<void>;
	compare(left: string, right: string): void;
	changes(left: string, right: string | null): void;
	show(id: string): void;
	history(file: string, id: string): void;
	// A Log tab with these commits only: a range of Git (a..b).
	log?(range: string, name: string): void;
	option(name: string, value?: unknown): unknown;
}
// waits: local changes are on the shelf and come back when what Git does has ended; left: commits after the one it stopped at.
interface GitStopped { ok: boolean; during?: string | null; conflicts?: string[]; message?: string; waits?: boolean; left?: string[] }
// blocked: the files Git would not overwrite; kept: changes that were put aside and did not fit afterwards.
interface GitAround { blocked?: { files: string[]; isUntracked: boolean }; kept?: { conflicts: string[]; shelf?: boolean } }
interface GitUpdated extends GitStopped { before: string; after: string; commits: number; files: number }
// So many times a refused push brings the new commits in and is sent again.
const gitPushTurns = 5;
/** Tells of a new patch file as Settings > Version Control > Confirmation, When patch is created wants it. */
export async function gitPatchMade(host: GitWindowHost, repo: GitRepo | undefined, file: string): Promise<void> {
	const how = gitSettingsOf(repo).patchCreated, reveal = () => void host.request('showFile', { file }).catch(failure => host.notify('error', 'The folder could not be shown', (failure as Error).message));
	if (how === 'ask') {
		const answer = await showGitChoice(host, { title: 'Create Patch', text: `Created the patch ${file}`, ok: 'Show in Explorer', cancel: 'Close', width: 370 }); if (!answer) return;
		if (!answer.again) await host.request('gitOptions', { changes: { patchCreated: answer.isAccepted ? 'explorer' : 'nothing' } }).catch(failure => host.notify('error', 'The setting could not be changed', (failure as Error).message));
		if (answer.isAccepted) reveal();
	} else if (how === 'explorer') reveal(); else host.notify('info', 'Patch created', file);
}
const gitDated = (iso: string) => { const date = new Date(iso); return `on ${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} at ${new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(date)}`; };
const gitNamed = (files: readonly string[]) => `${files.slice(0, 5).join(', ')}${files.length > 5 ? ` and ${files.length - 5} more` : ''}`;
// Group by directory of the Conflicts dialog stays while the IDE runs.
let conflictsGrouped = false;

export function createGitActions(host: GitWindowHost, place: GitPlace) {
	const repo = () => { const found = place.repo(); if (!found) throw Error('There is no Git repository in this project.'); return found; };
	const ask = <T>(op: string, details: object = {}) => host.request<T>(op, { key: repo().key, ...details });
	const current = () => repo().refs.branch ?? 'HEAD';
	const names = () => repo().refs.local.map(item => item.name);
	const module = () => host.mode() === 'java' ? repo().name : undefined;
	// Runs an action of the extension. A failure is told with Git's own words.
	const act = async <T = object>(name: string, args: object, failed: string): Promise<T | undefined> => {
		try {
			const result = await ask<T & GitAround>('action', { name, args }); restored(result); return result;
		} catch (error) { host.notify('error', failed, (error as Error).message); return undefined; }
	};
	// Tells of changes that were put aside and did not fit afterwards.
	const restored = (result: GitAround | undefined) => {
		if (result?.kept) host.notify('warning', 'Local changes were not restored', `They are kept ${result.kept.shelf ? 'on the shelf' : 'in a stash'}.${result.kept.conflicts.length ? ` Conflicts in ${gitNamed(result.kept.conflicts)}` : ''}`, result.kept.conflicts.length ? [{ title: 'Resolve…', run: () => void conflicts() }] : []);
	};
	// The same for what Git refuses while changed files are in its way (Git Checkout Problem of the originals).
	const around = async <T = object>(name: string, args: object, failed: string, operation: 'Checkout' | 'Merge'): Promise<T | undefined> => {
		const result = await act<T & GitAround>(name, args, failed); if (!result?.blocked) return result; const { files, isUntracked } = result.blocked;
		if (isUntracked) { host.notify('error', `Untracked Files Prevent ${operation}`, `Git does not know ${gitNamed(files)}. Move or commit ${files.length === 1 ? 'it' : 'them'} first.`); return undefined; }
		const how = await showGitBlocked(host, { operation, files }); return how && await act<T>(name, { ...args, how }, failed);
	};
	// Merge, rebase, cherry-pick and revert can stop at conflicts. They go on, or back, from the message.
	const went = (result: GitStopped | undefined, failed: string): boolean => {
		if (!result) return false;
		if (result.ok) return true;
		const files = result.conflicts ?? [];
		const more = [...result.left?.length ? [`${result.left.length === 1 ? '1 commit' : `${result.left.length} commits`} after it ${result.left.length === 1 ? 'was' : 'were'} not picked.`] : [], ...result.waits ? ['Your local changes are on the shelf and come back when this has ended.'] : []];
		host.notify('warning', failed, [files.length ? `Conflicts in ${gitNamed(files)}` : result.message ?? '', ...more].filter(Boolean).join('\n') || undefined, [
			...files.length ? [{ title: 'Resolve…', run: () => void conflicts() }] : [],
			{ title: 'Continue', run: () => void proceed() }, { title: 'Abort', run: () => void abort() }]);
		return false;
	};
	const proceed = async () => { const result = await act<GitStopped>('proceed', {}, 'Git could not go on'); if (went(result, 'Conflicts are left')) host.notify('info', 'Finished'); };
	const abort = async () => { const result = await act<{ during: string | null }>('abort', {}, 'Git could not stop'); if (result?.during) host.notify('info', `Aborted the ${result.during}`); };
	// Resolve Conflicts… (docs/desktop-03820-git-conflicts.md): the Conflicts dialog, and from it the merge window of one file.
	const conflicts = () => {
		const root = repo().root, run = <T>(name: string, args: object) => ask<T>('action', { name, args });
		return showGitConflicts(host, {
			read: () => run<GitConflicts>('conflicts', {}), folder: root.split(/[\\/]/).filter(Boolean).at(-1) ?? '',
			accept: (paths, side) => run('acceptConflict', { paths, side }),
			finish: paths => run('finishConflicts', { paths }),
			versions: (path, ignore) => run<GitMergeVersions>('mergeVersions', { path, ignore }),
			save: (path, text) => run('writeMerge', { path, text }),
			external: path => host.run('rocketbrain.desktop.externalMerge', { path, files: () => run('mergeFiles', { path }) }) as Promise<boolean | undefined>,
			manual: async (file, names, versions, kept) => {
				const full = root.includes('\\') ? `${root.replace(/\\+$/, '')}\\${file.path.replaceAll('/', '\\')}` : `${root.replace(/\/+$/, '')}/${file.path}`;
				const request: GitMergeRequest = { path: file.path, full, names, versions, kept, read: ignore => run<GitMergeVersions>('mergeVersions', { path: file.path, ignore }),
					accept: side => run('acceptConflict', { paths: [file.path], side }), save: text => run('writeMerge', { path: file.path, text }),
					commits: (side, isAll) => run<{ commits: GitMergeCommit[]; isCut: boolean }>('mergeCommits', { side, ...isAll ? {} : { path: file.path } }),
					files: id => ask<{ files: GitFile[] }[]>('details', { ids: [id] }).then(details => details[0].files), diff: (changed, id) => fileDiff(changed, id), date: gitDated };
				return await host.run('rocketbrain.desktop.gitMergeWindow', request) as GitMergeOutcome | undefined;
			},
			grouped: { get: () => conflictsGrouped, set: value => { conflictsGrouped = value; } }
		});
	};
	// Abort Merge of the Git menu. The original was not pressed; asking first is Rocketbrain's own decision.
	const abortMerge = async () => {
		if (!await showGitConfirm(host, { title: 'Abort Merge', text: `Abort the merge into ${current()}? The changes of the merge are lost.`, ok: 'Abort', cancel: 'Cancel', mark: 'warning' })) return;
		await abort();
	};
	// The Rebase submenu of the Git menu while a rebase runs (docs/desktop-03850-git-rebase-state.md). The originals' rows were not
	// pressed: what they do, the question before Abort Rebase and the notifications are Rocketbrain's own.
	const continueRebase = async () => { if (went(await act<GitStopped>('proceed', {}, 'Rebase failed'), 'Rebase stopped')) host.notify('info', 'Rebase successful'); };
	const skipCommit = async () => { if (went(await act<GitStopped>('skip', {}, 'Rebase failed'), 'Rebase stopped')) host.notify('info', 'Rebase successful'); };
	const abortRebase = async () => {
		if (!await showGitConfirm(host, { title: 'Abort Rebase', text: 'Abort the rebase? The branch goes back to where it was before the rebase.', ok: 'Abort', cancel: 'Cancel', mark: 'warning' })) return;
		await abort();
	};

	// Abort Cherry-Pick of the Git menu, the Branches popup and the title bar (docs/desktop-03890-git-cherry-pick-state.md). The original
	// was not pressed; asking first is Rocketbrain's own decision, as for Abort Merge.
	const abortCherryPick = async () => {
		if (!await showGitConfirm(host, { title: 'Abort Cherry-Pick', text: 'Abort the cherry-pick? The changes it brought are lost.', ok: 'Abort', cancel: 'Cancel', mark: 'warning' })) return;
		await abort();
	};

	const checkout = async (kind: 'local' | 'remote' | 'tag' | 'commit', name: string) => {
		const result = await around<{ name: string }>('checkout', { kind, name }, `Couldn't checkout ${kind === 'commit' ? gitShortId(name) : name}`, 'Checkout');
		if (result) host.notify('info', `Checked out ${kind === 'commit' ? gitShortId(name) : result.name}`);
		return !!result;
	};
	const newBranch = async (from?: string, shown = from) => {
		const choice = await showGitNewBranch(host, { from: shown, name: from ? shown!.replace(/^HEAD$/, '') && repo().refs.remote.some(item => item.name === from) ? from.split('/').slice(1).join('/') : repo().refs.local.some(item => item.name === from) ? from : '' : repo().refs.branch ?? '', existing: names(), symbol: settings().branchNameSymbol });
		if (!choice) return;
		const result = await around('newBranch', { ...choice, from }, `Couldn't create ${choice.name}`, 'Checkout');
		if (result) host.notify('info', choice.checkout ? `Checked out new branch ${choice.name}` : `Branch ${choice.name} was created`);
	};
	const newTag = async (commit: string) => {
		const name = await showGitAsk(host, { title: `Create New Tag On ${gitShortId(commit)}`, caption: 'Enter the name of new tag', width: 366, mark: true, needed: true, taken: repo().refs.tags.map(item => item.name) });
		if (name && await act('newTag', { name, commit }, `Couldn't create tag ${name}`)) host.notify('info', `Created tag ${name}`);
	};
	const rename = async (name: string) => {
		const choice = await showGitRenameBranch(host, { name, symbol: settings().branchNameSymbol, existing: names(), upstream: !!repo().refs.local.find(item => item.name === name)?.upstream });
		if (choice && choice.to !== name) { if (await act('renameBranch', { name, ...choice }, `Couldn't rename ${name}`)) host.notify('info', `Branch ${name} was renamed to ${choice.to}`); }
	};
	const worktree = async (from: string) => {
		const { refs, root, name, used } = repo();
		const choice = await showGitWorktree(host, { from, branches: [...new Set([from, ...refs.local.map(item => item.name), ...refs.remote.map(item => item.name)])], used, project: name, folder: root.replace(/[\\/][^\\/]+$/, '') });
		if (choice && await act('addWorktree', choice, "Couldn't create the worktree")) host.openFolder(choice.folder);
	};
	const remove = async (marks: readonly GitMark[]) => {
		for (const { kind, name } of marks) {
			if (kind === 'local') {
				const gone = await act<{ commit: string; upstream: string | null; discarded: boolean }>('deleteBranch', { name }, `Couldn't delete ${name}`);
				if (gone) host.notify('info', `Deleted Branch: ${name}`, gone.discarded ? 'Unmerged commits were discarded' : undefined, [
					{ title: 'Restore', run: () => void act('restoreBranch', { name, commit: gone.commit, upstream: gone.upstream }, `Couldn't restore ${name}`) },
					...gone.discarded ? [{ title: 'View Commits', run: () => place.compare(current(), gone.commit) }] : []]);
			} else if (kind === 'tag') {
				const gone = await act<{ object: string }>('deleteTag', { name }, `Couldn't delete ${name}`);
				if (gone) host.notify('info', `Deleted Tag: ${name}`, undefined, [{ title: 'Restore', run: () => void act('restoreTag', { name, object: gone.object }, `Couldn't restore ${name}`) }]);
			} else if (kind === 'remote' && await showGitConfirm(host, { title: 'Delete Remote Branch', text: `Delete remote branch ${name}?`, ok: 'Delete' })) {
				if (await act('deleteRemoteBranch', { name }, `Couldn't delete ${name}`)) host.notify('info', `Deleted remote branch ${name}`);
			}
		}
	};
	const merge = (name: string) => around<GitStopped & { nothing: boolean }>('merge', { name }, 'Merge failed', 'Merge').then(result => merged(result, name));
	const merged = (result: (GitStopped & { nothing: boolean }) | undefined, name: string) => {
		if (!went(result, 'Merge stopped')) return;
		if (result!.nothing) { host.notify('info', 'Already up-to-date'); return; }
		const local = repo().refs.local.some(item => item.name === name && !item.current);
		host.notify('info', `Merged ${name} to ${current()}`, undefined, local ? [{ title: `Delete ${name}`, run: () => void remove([{ kind: 'local', name }]) }] : []);
	};
	const rebase = async (onto: string) => { const branch = current(); if (went(await act<GitStopped>('rebase', { onto }, 'Rebase failed'), 'Rebase stopped')) host.notify('info', `Rebased ${branch} on ${onto}`); };
	const checkoutRebase = async (kind: string, name: string) => { const onto = current(); if (went(await around<GitStopped>('checkoutRebase', { kind, name, onto }, 'Rebase failed', 'Checkout'), 'Rebase stopped')) host.notify('info', `Checked out ${name} and rebased it on ${onto}`); };
	const pull = async (name: string, byRebase: boolean) => {
		const result = await act<GitStopped & { nothing: boolean }>('pull', { name, rebase: byRebase }, 'Pull failed');
		if (went(result, 'Pull stopped')) host.notify('info', result!.nothing ? 'All files are up-to-date' : `Pulled ${name} into ${current()}`);
	};
	const update = async (list: string[]) => {
		const result = await act<GitStopped & { changed: number }>('update', { names: list }, 'Update failed');
		if (went(result, 'Update stopped')) host.notify('info', result!.changed ? `Updated ${list.join(', ')}` : `Fetched ${list.length} targets`);
	};
	const fetch = async () => { if (await act('fetch', {}, 'Fetch failed')) host.notify('info', 'Fetch finished'); };
	const settings = () => gitSettingsOf(repo());
	const setSettings = async (changes: Partial<GitWindowSettings>) => { if (Object.keys(changes).length) await ask('gitOptions', { changes }).then(place.reload, error => host.notify('error', 'The setting could not be changed', (error as Error).message)); };
	// The tab of the commits an update brought, named by the time as in the originals.
	const received = (result: GitUpdated) => { const now = new Date(); void Promise.resolve(host.reveal?.()).then(() => place.log?.(`${result.before}..${result.after}`, `Update Info: ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { timeStyle: 'short' })}`)); };
	// Update Project asks how, until Don't show again is ticked (Settings > Version Control > Git and > Confirmation).
	const updateProject = async () => {
		const { confirmUpdate, updateMethod } = settings();
		const choice = confirmUpdate ? await showGitUpdate(host, updateMethod === 'rebase') : { how: updateMethod, again: true };
		if (!choice) return;
		if (choice.how === 'reset') {
			if (!await showGitConfirm(host, { title: 'Reset to the Remote Branch', text: `Commits and changes of '${current()}' that are not in its remote branch will be lost.`, ok: 'Reset', mark: 'warning' })) return;
		} else await setSettings({ ...choice.how === updateMethod ? {} : { updateMethod: choice.how }, ...choice.again ? {} : { confirmUpdate: false } });
		const result = await act<GitUpdated>('updateProject', { how: choice.how }, 'Update failed');
		if (went(result, 'Update stopped')) host.notify('info', result!.commits ? `${result!.files} file${result!.files === 1 ? '' : 's'} updated in ${result!.commits} commit${result!.commits === 1 ? '' : 's'}` : 'All files are up-to-date', undefined, result!.commits && place.log ? [{ title: 'View Commits', run: () => received(result!) }] : []);
		// Advanced Settings: the received commits show by themselves.
		if (result?.ok !== false && result?.commits && place.log && settings().openUpdateInfo) received(result);
	};

	const define = async (remote?: GitRemote) => {
		const next = await showGitDefineRemote(host, remote, repo().refs.remotes);
		return !!next && !!await (remote ? act('editRemote', { ...next, name: remote.name, to: next.name }, "Couldn't change the remote") : act('addRemote', next, "Couldn't add the remote"));
	};
	const remotes = () => showGitRemotes(host, { read: () => ask<GitRemote[]>('action', { name: 'remotes' }), add: remote => ask('action', { name: 'addRemote', args: remote }),
		edit: (name, next) => ask('action', { name: 'editRemote', args: { ...next, name, to: next.name } }), remove: name => ask('action', { name: 'removeRemote', args: { name } }) });
	const remoteNamed = async (name: string) => (await ask<GitRemote[]>('action', { name: 'remotes' })).find(item => item.name === name);
	const removeRemote = async (name: string) => { const remote = await remoteNamed(name); if (remote && await confirmGitRemove(host, remote)) await act('removeRemote', { name }, "Couldn't remove the remote"); };

	const throughDiff = (request: object | undefined) => { if (request) void ask('diff', request).catch(error => host.notify('error', 'The file could not be compared', error.message)); };
	const fileDiff = (file: GitFile, right: string, left?: string) => void ask('diff', { file, left: left ?? `${right}^`, right }).catch(error => host.notify('error', 'The file could not be compared', error.message));
	// The branch of the remote may have commits that are not here. They come into the current branch, by the way chosen or kept, and it is pushed again.
	const send = async (first: GitPushInfo, choice: GitPushChoice, tracked: boolean) => {
		let info = first, count = 0; const name = `${choice.remote}/${choice.target}`, updates: GitUpdated[] = [];
		if (choice.force && settings().warnForcePush) {
			const answer = await showGitConfirm(host, { title: 'Force Push', mark: 'warning', ok: 'Force Push', again: true, text: `${name} will have the commits of ${info.branch ?? 'this commit'} only. ${settings().safeForcePush ? 'Commits of others that were fetched before are lost there.' : 'Commits of others are lost there, also those that were never fetched.'}` });
			if (!answer) return; if (!answer.again) await setSettings({ warnForcePush: false });
		}
		for (let turn = 0; ; turn++) {
			const done = await act<{ isRejected?: boolean; isCurrent?: boolean }>('push', { source: info.source, branch: info.branch, ...choice, setUpstream: !tracked }, 'Push rejected'); if (!done) return;
			if (!done.isRejected) break;
			if (!done.isCurrent || turn === gitPushTurns) { host.notify('error', 'Push rejected', `${name} has commits that ${info.branch ?? 'this commit'} does not have. Update it first.`); return; }
			const { updateRejectedPush, updateMethod } = settings(); let how = updateMethod;
			if (!updateRejectedPush) {
				const answer = await showGitRejected(host, info.branch ?? 'HEAD'); if (!answer) { host.notify('warning', 'Push rejected', `${name} has commits that ${info.branch ?? 'HEAD'} does not have.`); return; }
				how = answer.how; if (answer.isLast) await setSettings({ updateRejectedPush: true, updateMethod: how });
			}
			const result = await act<GitUpdated>('updateProject', { how, from: { remote: choice.remote, branch: choice.target } }, 'Update failed'); if (!went(result, 'Update stopped')) return;
			updates.push(result!); count += result!.commits;
			try { info = await ask<GitPushInfo>('pushInfo', { branch: info.branch ?? undefined, remote: choice.remote, target: choice.target }); } catch (error) { host.notify('error', "Can't push", (error as Error).message); return; }
		}
		const shown = updates.length ? { ...updates[0], after: updates.at(-1)!.after } : undefined;
		host.notify('info', info.commits.length ? `Pushed ${info.commits.length === 1 ? '1 commit' : `${info.commits.length} commits`} to ${name}` : 'Everything is up-to-date', count ? `${count === 1 ? '1 commit' : `${count} commits`} came in from ${name} before.` : undefined,
			shown && count && place.log ? [{ title: count === 1 ? 'View Received Commit' : 'View Received Commits', run: () => received(shown) }] : []);
	};
	// quietly: Commit and Push… without the dialog, where Settings > Version Control > Git leaves it out.
	const push = async (branch?: string, upTo?: string, quietly = false) => {
		let info: GitPushInfo;
		const read = (remote: string | null = null, target: string | null = null) => ask<GitPushInfo>('pushInfo', { branch, upTo, remote, target });
		try { info = await read(); } catch (error) { host.notify('error', "Can't push", (error as Error).message); return; }
		const { showPushDialog, showPushDialogForProtected } = settings(), isShown = !quietly || !info.remote || !info.target || (showPushDialog && (!showPushDialogForProtected || !!info.isProtected));
		const choice: GitPushChoice | undefined = !isShown ? { remote: info.remote!, target: info.target!, force: false, tags: null } : await showGitPush(host, { project: host.project(), module: module(), info }, { read, files: id => ask<{ files: GitFile[] }[]>('details', { ids: [id] }).then(list => list[0].files),
			diff: (file, id) => fileDiff(file, id ?? info.source, id ? undefined : info.base ?? undefined), addRemote: () => define() });
		if (!choice) return;
		await send(info, choice, !!repo().refs.local.find(item => item.name === info.branch)?.upstream);
	};
	const pushTag = async (name: string, remote: string) => { if (await act('pushTag', { name, remote }, 'Push failed')) host.notify('info', `Pushed tag ${name} to ${remote}`); };

	// The menu of a branch or a tag. short: the menu inside a commit's menu leaves the name out of New Worktree.
	const refMenu = (mark: GitMark, short = false, inner = false): RecordedMenuEntry[] => {
		const { refs } = repo(), into = current(), attached = !!refs.branch, name = mark.kind === 'head' ? refs.branch ?? 'HEAD' : mark.name;
		const info = mark.kind === 'remote' || mark.kind === 'tag' ? undefined : refs.local.find(item => item.name === name);
		const start = short ? 'New Worktree…' : `New Worktree from '${mark.kind === 'remote' && inner ? name.split('/').slice(1).join('/') : name}'…`;
		const fresh = { title: start, run: () => void worktree(name) }, tree = { title: 'Show Diff with Working Tree', run: () => place.changes(name, null) };
		const branchFrom = { title: `New Branch from '${name}'…`, run: () => void newBranch(name) };
		if (mark.kind === 'tag') return [{ title: 'Checkout', run: () => void checkout('tag', name) }, '-', tree, '-', ...attached ? [{ title: `Merge '${name}' into '${into}'`, run: () => void merge(name) }, '-' as const] : [],
			fresh, '-', ...refs.remotes.length ? [...refs.remotes.map(remote => ({ title: `Push to ${remote}`, run: () => void pushTag(name, remote) })), '-' as const] : [], { title: 'Delete', key: 'Delete', run: () => void remove([mark]) }];
		const tail: RecordedMenuEntry[] = info ? [...info.upstream && !info.gone ? [{ title: 'Update', run: () => void update([name]) }] : [], { title: 'Push…', key: 'Ctrl+Shift+K', run: () => void push(name) },
			...info.upstream && mark.kind !== 'head' && refs.remote.some(item => item.name === info.upstream) ? [{ title: `Tracked Branch '${info.upstream}'`, rows: refMenu({ kind: 'remote', name: info.upstream }, false, true) }] : [], '-', { title: 'Rename…', key: 'F2', run: () => void rename(name) }] : [];
		if (mark.kind === 'head' || info?.current) return [branchFrom, '-', tree, '-', fresh, ...tail.length ? ['-' as const, ...tail] : []];
		const kind = mark.kind as 'local' | 'remote';
		const owner = kind === 'remote' ? refs.local.find(item => item.upstream === name) : undefined;
		return [{ title: 'Checkout', run: () => void checkout(kind, name) }, branchFrom, ...attached ? [{ title: `Checkout and Rebase onto '${into}'`, run: () => void checkoutRebase(kind, name) }] : [],
			...info?.upstream && !info.gone || inner && owner ? [{ title: 'Checkout and Update', run: () => void checkout(kind, name).then(done => { if (done) void update([info?.name ?? owner!.name]); }) }] : [],
			'-', ...attached ? [{ title: `Compare with '${into}'`, run: () => place.compare(name, into) }] : [], tree, '-',
			...attached ? [{ title: `Rebase '${into}' onto '${name}'`, run: () => void rebase(name) }, { title: `Merge '${name}' into '${into}'`, run: () => void merge(name) }, '-' as const] : [], fresh, '-',
			...info ? [...tail, { title: 'Delete', key: 'Delete', run: () => void remove([mark]) }]
				: [...attached ? [{ title: `Pull into '${into}' Using Rebase`, run: () => void pull(name, true) }, { title: `Pull into '${into}' Using Merge`, run: () => void pull(name, false) }, '-' as const] : [],
					// Nobody deletes a protected branch by mistake.
					{ title: 'Delete', key: 'Delete', run: gitProtected(repo(), name) ? undefined : () => void remove([mark]) }]];
	};
	const updatable = (marks: readonly GitMark[]) => marks.map(mark => repo().refs.local.find(item => item.name === (mark.kind === 'head' ? repo().refs.branch : mark.kind === 'local' ? mark.name : undefined))).filter(item => item?.upstream && !item.gone).map(item => item!.name);
	const deletable = (marks: readonly GitMark[]) => marks.filter(mark => mark.kind === 'tag' || mark.kind === 'local' && mark.name !== repo().refs.branch || mark.kind === 'remote' && !gitProtected(repo(), mark.name));
	const refsMenu = (marks: readonly GitMark[]): RecordedMenuEntry[] => {
		if (marks.length === 1) return refMenu(marks[0]);
		const two = marks.length === 2 && marks.every(mark => mark.kind !== 'tag'), name = (mark: GitMark) => mark.kind === 'head' ? current() : mark.name, moving = [...new Set(updatable(marks))], gone = deletable(marks);
		return [{ title: 'Compare Branches', run: two ? () => place.compare(name(marks[0]), name(marks[1])) : undefined }, { title: 'Show Files Diff', run: two ? () => place.changes(name(marks[0]), name(marks[1])) : undefined },
			{ title: 'Update Selected', run: moving.length ? () => void update(moving) : undefined }, { title: 'Delete Branches', key: 'Alt+Delete', run: gone.length === marks.length ? () => void remove(gone) : undefined }];
	};
	const remoteMenu = (name: string): RecordedMenuEntry[] => [{ title: 'Edit Remote', run: () => void remoteNamed(name).then(remote => remote && define(remote)) }, { title: 'Remove Remote', run: () => void removeRemote(name) }];
	const remoteGroupMenu = (): RecordedMenuEntry[] => [{ title: 'Manage Remotes…', run: () => void remotes() }];

	// What the rewriting rows do. The commits come newest first.
	const picked = (result: GitStopped | undefined, title: string, commits: readonly GitCommit[]) => { if (went(result, `${title} stopped`)) host.notify('info', `${title} successful`, commits.map(item => `${gitShortId(item.id)} ${item.subject}`).join('\n')); };
	const cherryPick = async (commits: readonly GitCommit[]) => picked(await act<GitStopped>('cherryPick', { ids: commits.map(item => item.id).reverse() }, 'Cherry-pick failed'), 'Cherry-pick', commits);
	const revert = async (commits: readonly GitCommit[]) => picked(await act<GitStopped>('revert', { ids: commits.map(item => item.id) }, 'Revert failed'), 'Revert', commits);
	const reset = async (commit: GitCommit) => {
		const mode = await showGitReset(host, { head: repo().refs.head ?? '', target: commit.id, subject: commit.subject, author: commit.author });
		if (mode) await act('reset', { id: commit.id, mode }, 'Reset failed');
	};
	const message = async (id: string) => (await ask<{ message: string }[]>('details', { ids: [id] }))[0].message;
	const undo = async (commit: GitCommit) => {
		const [{ message: text, files }] = await ask<{ message: string; files: GitFile[] }[]>('details', { ids: [commit.id] }), subject = text.split('\n')[0], found = await ask<{ files: GitFile[]; lists?: GitChangelist[] }>('changes');
		const target = await showGitChangelist(host, { lists: gitListsOf(found.lists, found.files), comment: subject });
		if (!target) return;
		const result = await act<{ message: string }>('undoCommit', { id: commit.id }, 'Undo failed');
		if (!result) return;
		// The changes of the commit go to the list; a new one keeps the whole message for its comment.
		await ask('changelist', { how: 'move', paths: files.map(file => file.path), name: target.name, active: target.active, ...target.fresh ? { comment: target.comment === subject ? result.message : target.comment } : {} })
			.catch(failure => host.notify('error', 'The changes could not be moved', (failure as Error).message));
		await ask('commitMessage', { text: result.message }).catch(() => undefined);
	};
	const reword = async (commit: GitCommit) => {
		const text = await message(commit.id), next = await showGitMessage(host, { title: 'Edit Commit Message', caption: `Edit message for commit ${gitShortId(commit.id)} by ${commit.author}`, message: text });
		if (next !== undefined && next.trim() !== text.trim()) went(await act<GitStopped>('reword', { id: commit.id, message: next }, 'Reword failed'), 'Reword stopped');
	};
	const drop = async (commits: readonly GitCommit[]) => {
		const count = commits.length === 1 ? '1 commit' : `${commits.length} commits`;
		if (settings().confirmDrop) {
			const answer = await showGitConfirm(host, { title: commits.length === 1 ? 'Drop Commit' : 'Drop Commits', text: `Drop ${count} from the '${current()}' branch?`, again: true });
			if (!answer) return;
			if (!answer.again) await setSettings({ confirmDrop: false });
		}
		const result = await act<GitStopped & { before: string; after: string }>('drop', { ids: commits.map(item => item.id) }, 'Drop failed');
		if (went(result, 'Drop stopped')) host.notify('info', `Dropped ${count}`, commits.map(item => item.subject).join('\n'), [{ title: 'Undo', run: () => void act('moveBack', { from: result!.after, to: result!.before }, 'Undo failed') }]);
	};
	const squash = async (commits: readonly GitCommit[]) => {
		const texts = await ask<{ message: string }[]>('details', { ids: commits.map(item => item.id).reverse() });
		const next = await showGitMessage(host, { title: 'Squash Commits', caption: `Message of the commit that replaces ${commits.length} commits`, message: texts.map(item => item.message.trim()).join('\n\n') });
		if (next !== undefined && went(await act<GitStopped>('squash', { ids: commits.map(item => item.id), message: next }, 'Squash failed'), 'Squash stopped')) host.notify('info', `Squashed ${commits.length} commits`);
	};
	const interactive = async (commit: GitCommit) => {
		let list: GitRebaseRow[];
		try { list = await ask<GitRebaseRow[]>('line', { id: commit.id }); } catch (error) { host.notify('error', 'Rebase failed', (error as Error).message); return; }
		const steps = await showGitRebase(host, list, { files: id => ask<{ files: GitFile[] }[]>('details', { ids: [id] }).then(details => details[0].files), diff: (file, id) => fileDiff(file, id), module: module() });
		if (steps && went(await act<GitStopped>('rebaseFrom', { id: commit.id, steps }, 'Rebase failed'), 'Rebase stopped')) host.notify('info', `Rebased ${list.length === 1 ? '1 commit' : `${list.length} commits`}`);
	};
	const patch = async (commits: readonly GitCommit[]) => {
		const { root } = repo(), subject = commits[0].subject.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'changes';
		const choice = await showGitPatch(host, { file: `${root}\\${subject}.patch`.replace(/\//g, '\\'), base: root.replace(/\//g, '\\') });
		if (!choice) return;
		const ids = commits.map(item => item.id).reverse();
		try {
			if (choice.clipboard) { host.copy(await ask<string>('patchText', { ids, reverse: choice.reverse })); host.notify('info', 'The patch is in the clipboard'); return; }
			await ask('savePatch', { ids, file: choice.file, reverse: choice.reverse }); await gitPatchMade(host, repo(), choice.file);
		} catch (error) { host.notify('error', 'The patch could not be created', (error as Error).message); }
	};
	const copyRevision = (commits: readonly GitCommit[]) => host.copy(commits.map(item => item.id).join(' '));
	const later = (commit: GitCommit, kind: 'fixup' | 'squash') => void ask('commitMessage', { text: `${kind}! ${commit.subject}` }).catch(error => host.notify('error', 'The Commit window could not be opened', error.message));

	// commits: the selected ones, newest first. open: still only here, with a plain line up to HEAD, so that it can be rewritten.
	const commitMenu = (commits: readonly GitCommit[], steps: { child?: () => void; parent?: () => void }): RecordedMenuEntry[] => {
		const { refs } = repo(), one = commits.length === 1 ? commits[0] : undefined, open = commits.every(item => item.open), single = !!one && open;
		const row = (title: string, run: (() => void) | undefined | false, key?: string) => ({ title, run: run || undefined, ...key ? { key } : {} });
		const locals = one?.refs.filter(mark => mark.kind === 'local') ?? [], remote = one?.refs.filter(mark => mark.kind === 'remote') ?? [], tags = one?.refs.filter(mark => mark.kind === 'tag') ?? [];
		if (commits.length > 1) return [row('Copy Revision Number', () => copyRevision(commits), 'Ctrl+Alt+Shift+C'), row('Add to Agent Context', undefined), row('Create Patch…', () => void patch(commits)),
			row('Cherry-Pick', commits.some(item => !item.current) && !!refs.head && (() => void cherryPick(commits.filter(item => !item.current)))), '-', row('Show Repository at Revision', undefined),
			row('Compare Versions', commits.length === 2 && (() => place.changes(commits[1].id, commits[0].id))), '-', row('Reset Current Branch to Here…', undefined), row('Revert Commits', commits.every(item => item.parents < 2) && (() => void revert(commits))), '-',
			row('Drop Commits', () => void drop(commits)), row('Squash Commits…', () => void squash(commits)), row('Push All up to Here…', undefined), '-', row('New Branch…', undefined, 'Ctrl+Alt+N'), row('New Tag…', undefined), '-',
			row('Go to Child Commit', undefined, 'Left'), row('Go to Parent Commit', undefined, 'Right')];
		const revision = row('Checkout Revision', one && (() => void checkout('commit', one.id))), others = locals.filter(mark => !mark.current);
		return [row('Copy Revision Number', () => copyRevision(commits), 'Ctrl+Alt+Shift+C'), row('Add to Agent Context', undefined), row('Create Patch…', () => void patch(commits)),
			row('Cherry-Pick', one && !one.current && !!refs.head && (() => void cherryPick(commits))), '-',
			others.length ? { title: 'Checkout', rows: [...others.map(mark => row(mark.name, () => void checkout('local', mark.name))), revision] } : revision,
			row('Show Repository at Revision', undefined), row('Compare with Local', one && (() => place.changes(one.id, null))), '-',
			row('Reset Current Branch to Here…', one && (() => void reset(one))), row('Revert Commit', one && one.parents < 2 && (() => void revert(commits))), row('Undo Commit…', single && one.head && one.parents === 1 && (() => void undo(one))), '-',
			row('Edit Commit Message…', one && (open || one.head && one.parents > 1 && !gitPublished(repo(), one.id)) && (() => void reword(one)), 'F2'), row('Fixup…', single && (() => later(one, 'fixup'))), row('Squash Into…', single && (() => later(one, 'squash'))),
			row(single ? 'Drop Commit' : 'Drop Commits', open && (() => void drop(commits))), ...single ? [] : [row('Squash Commits…', undefined)],
			row('Interactively Rebase from Here…', single && (() => void interactive(one))), row('Push All up to Here…', one?.current && !!refs.branch && (() => void push(refs.branch!, one.id))), '-',
			...[...locals, ...remote].map(mark => ({ title: `Branch '${mark.name}'`, rows: refMenu(mark, true) })), ...tags.map(mark => ({ title: `Tag '${mark.name}'`, rows: refMenu(mark, true) })),
			row('New Branch…', one && (() => void newBranch(one.id, gitShortId(one.id))), 'Ctrl+Alt+N'), row('New Tag…', one && (() => void newTag(one.id))), '-', row('Go to Child Commit', steps.child, 'Left'), row('Go to Parent Commit', steps.parent, 'Right')];
	};

	// Files of a commit. id is the commit, left its parent or the other side of a comparison.
	const take = async (kind: 'get' | 'revert' | 'pick', files: readonly GitFile[], id: string, title: string) => {
		try { const { count } = await ask<{ count: number }>('files', { id, files, take: kind }); host.notify('info', title, count === 1 ? files[0].path : `${count} files`); } catch (error) { host.notify('error', `${title} failed`, (error as Error).message); }
	};
	const localRequest = (file: GitFile, id: string) => ({ file: { ...file, status: file.status === 'D' ? 'M' : 'C' }, left: id, local: true, title: `${file.path.split('/').at(-1)} (${gitShortId(id)}) and Local` });
	const local = (file: GitFile, id: string) => throughDiff(localRequest(file, id));
	// changes: the menu of the Changes tool window, which has Edit Source and Copy Revision Number (_local/qa-0351/observed.md).
	const fileMenu = (files: readonly GitFile[], at: { id: string; left?: string; single: boolean; parents?: boolean; changes?: boolean; diff?(): void }): RecordedMenuEntry[] => {
		const one = files.length === 1 ? files[0] : undefined, left = at.left ?? `${at.id}^`, some = files.length > 0;
		const row = (title: string, run: (() => void) | undefined | false, key?: string) => ({ title, run: run || undefined, ...key ? { key } : {} });
		const diff = at.diff ?? (() => throughDiff(gitThrough(files, files, file => ({ file, left, right: at.id }))));
		const source = row('Edit Source', one && one.status !== 'D' && (() => void ask('openLocal', { path: one.path }).catch(error => host.notify('error', 'The file could not be opened', error.message))), 'F4');
		if (at.changes) return [row('Show Diff', some && diff, 'Ctrl+D'), row('Show Diff in a New Tab', some && diff), row('Compare with Local', one && one.status !== 'D' && (() => local(one, at.id))), row('Compare Before with Local', one && one.status !== 'A' && (() => local({ ...one, path: one.previous ?? one.path }, left))), source,
			row('Open Repository Version', one && one.status !== 'D' && (() => void ask('openRevision', { file: one, id: at.id }).catch(error => host.notify('error', 'The file could not be opened', error.message)))), '-',
			row('Revert Selected Changes', some && at.single && (() => void take('revert', files, at.id, 'Revert Selected Changes'))), row('Cherry-Pick Selected Changes', some && at.single && (() => void take('pick', files, at.id, 'Cherry-Pick Selected Changes'))),
			row('Create Patch…', undefined), row('Get from Revision', some && (() => void take('get', files, at.id, 'Get from Revision'))),
			row('History Up to Here', one && (() => void Promise.resolve(host.reveal?.()).then(() => place.history(one.path, at.id)))), row('Copy Revision Number', () => host.copy(at.id), 'Ctrl+Alt+Shift+C')];
		return [row('Show Diff', some && diff, 'Ctrl+D'), row('Show Diff in a New Tab', some && diff), row('Compare with Local', one && one.status !== 'D' && (() => local(one, at.id))), row('Compare Before with Local', one && one.status !== 'A' && (() => local({ ...one, path: one.previous ?? one.path }, left))),
			row('Open Repository Version', one && one.status !== 'D' && (() => void ask('openRevision', { file: one, id: at.id }).catch(error => host.notify('error', 'The file could not be opened', error.message)))), '-',
			row('Revert Selected Changes', some && at.single && (() => void take('revert', files, at.id, 'Revert Selected Changes'))), row('Cherry-Pick Selected Changes', some && at.single && (() => void take('pick', files, at.id, 'Cherry-Pick Selected Changes'))),
			row('Extract Selected Changes to Separate Commit…', undefined), row('Drop Selected Changes', undefined), row('Create Patch…', undefined), row('Get from Revision', some && (() => void take('get', files, at.id, 'Get from Revision'))),
			row('History Up to Here', one && (() => place.history(one.path, at.id))), { title: 'Show Changes to Parents', checked: place.option('toParents') === true, run: () => place.option('toParents', place.option('toParents') !== true) }, row('Add to Agent Context', undefined)];
	};

	// The Pull…, Merge…, Reset HEAD… and Stash Changes… rows of the Git menu (docs/desktop-03640-git-menu-dialogs.md).
	const pullDialog = async () => {
		const { refs } = repo(), upstream = refs.local.find(item => item.current)?.upstream ?? null;
		const owner = upstream ? refs.remotes.filter(name => upstream.startsWith(name + '/')).sort((a, b) => b.length - a.length)[0] : undefined;
		const branches = Object.fromEntries(refs.remotes.map(name => [name, refs.remote.filter(item => item.remote === name).map(item => item.name.slice(name.length + 1))]));
		const choice = await showGitRun(host, { title: `Pull to ${current()}`, command: 'git pull', ok: 'Pull', width: 465,
			remotes: { value: owner ?? refs.remotes[0] ?? '', branches }, branch: { value: owner ? upstream!.slice(owner.length + 1) : '', list: [], placeholder: 'Specify branch' },
			options: { title: 'Add Pull Options', rows: gitPullOptions, apart: gitPullApart } });
		if (!choice) return;
		const result = await act<GitStopped & { nothing: boolean }>('pullWith', choice, 'Pull failed');
		// --squash and --no-commit leave the changes staged for the Commit window, with no message.
		if (went(result, 'Pull stopped') && !gitStaging(choice.options)) host.notify('info', result!.nothing ? 'All files are up-to-date' : `Pulled ${choice.remote}/${choice.branch} into ${current()}`);
	};
	const mergeDialog = async () => {
		const { refs } = repo(), into = current();
		const choice = await showGitRun(host, { title: `Merge into ${into}`, command: 'git merge', ok: 'Merge', width: 440,
			branch: { value: refs.branch ?? '', list: [...refs.local.map(item => item.name), ...refs.remote.map(item => item.name)] },
			options: { title: 'Add Merge Options', rows: gitMergeOptions, apart: gitMergeApart, message: '-m' } });
		if (!choice) return;
		const result = await around<GitStopped & { nothing: boolean }>('mergeWith', { name: choice.branch, options: choice.options, message: choice.message }, 'Merge failed', 'Merge');
		if (gitStaging(choice.options)) went(result, 'Merge stopped'); else merged(result, choice.branch);
	};
	const rebaseDialog = async () => {
		const { refs } = repo(), into = current();
		const choice = await showGitRebaseRun(host, { branches: [...refs.local.map(item => item.name), ...refs.remote.map(item => item.name), ...refs.tags.map(item => item.name)],
			options: { title: 'Add Rebase Options', rows: gitRebaseOptions, apart: gitRebaseApart } });
		if (!choice) return;
		const result = await act<GitStopped>('rebaseWith', choice, 'Rebase failed');
		if (went(result, 'Rebase stopped')) host.notify('info', `Rebased ${choice.branch ?? into} on ${choice.onto ?? choice.upstream ?? 'its first commit'}`);
	};
	const resetHead = async () => {
		const { root, refs } = repo(), choice = await showGitResetHead(host, { roots: [root], root, branch: refs.branch ?? 'HEAD' });
		if (choice) await act('reset', { id: choice.commit, mode: choice.mode }, 'Reset failed');
	};
	const stashDialog = async () => {
		const { root, refs } = repo(), choice = await showGitStash(host, { roots: [root], root, branch: refs.branch ?? 'HEAD' });
		if (!choice) return;
		const result = await act<{ stashed: boolean }>('stash', { message: choice.message, keepIndex: choice.keepIndex, untracked: choice.untracked }, 'Stash failed');
		if (result && !result.stashed) host.notify('info', 'There are no local changes to stash');
	};
	// Git ▸ Current File ▸ Show Diff: the file of the editor beside its last commit (docs/desktop-03680-git-current-file.md); Compare with
	// Revision… and Compare with Branch or Tag… give another revision (docs/desktop-03700-git-compare-file.md).
	const currentFileDiff = (path: string, left = 'HEAD') => void ask('diff', { file: { status: 'M', path }, left, local: true, title: path.split('/').at(-1) })
		.catch(error => host.notify('error', 'The file could not be compared', error.message));
	// Git ▸ Add and Add to .gitignore of one file (docs/desktop-03720-git-add-ignore.md): no dialog, as in IntelliJ IDEA 2026.3.
	// Add to .gitignore gives the file it wrote, which the original opened.
	const addFile = (path: string) => act('add', { paths: [path] }, 'The file could not be added to Git');
	// Add of a folder ('' for the root) puts the files below it that Git does not know into the index (docs/desktop-03870-git-folder-rows.md).
	const addFolder = (under: string) => act('add', { under }, 'The files could not be added to Git');
	const ignoreFile = async (path: string, exclude: boolean) => (await act<{ file?: string }>('ignore', { path, exclude }, 'The file could not be ignored'))?.file;
	// Show Current Revision and Rollback… (docs/desktop-03730-git-revision-rollback.md). Rollback… of a file lists the changes of that file,
	// otherwise every change Git tracks.
	const currentRevision = (path: string) => act<{ id: string; author: string; date: number; subject: string } | null>('currentRevision', { path }, 'The revision could not be read');
	// Rollback… of a folder lists every change, with only the ones below the folder checked.
	const rollbackDialog = async (only?: string | readonly string[] | { under: string }) => {
		let files: GitFile[], lists: GitChangelist[];
		try { const found = await ask<{ files: GitFile[]; lists?: GitChangelist[] }>('changes'); files = found.files; lists = gitListsOf(found.lists, found.files); } catch (error) { host.notify('error', 'The changes could not be read', (error as Error).message); return; }
		const folder = typeof only === 'object' && 'under' in only ? only.under : undefined, kept = folder !== undefined ? undefined : typeof only === 'string' ? [only] : only as readonly string[] | undefined;
		if (kept) files = files.filter(file => kept.includes(file.path) || file.previous !== undefined && kept.includes(file.previous));
		if (!files.length) { host.notify('info', 'There are no changes to roll back'); return; }
		const below = (path: string) => !folder || path === folder || path.startsWith(`${folder}/`);
		const checked = folder !== undefined ? files.filter(file => below(file.path) || file.previous !== undefined && below(file.previous)) : undefined;
		const groups = lists.map(list => ({ key: gitListKey(list), name: list.name, files: files.filter(file => list.paths.includes(file.path)) })).filter(group => group.files.length);
		const choice = await showGitRollback(host, { module: module(), files, checked, lists: groups }, {
			diff: file => void ask('diff', { file, left: 'HEAD', local: true, title: file.path.split('/').at(-1) }).catch(error => host.notify('error', 'The file could not be compared', error.message)) });
		if (choice) await act('rollback', choice, 'The changes could not be rolled back');
	};
	return { abort, abortMerge, abortCherryPick, continueRebase, skipCommit, abortRebase, conflicts, addFile, addFolder, ignoreFile, currentRevision, rollbackDialog, checkout, cherryPick, commitMenu, copyRevision, current, deletable, fetch, fileDiff, throughDiff, localRequest, fileMenu, local, newBranch, newTag, proceed, push, refMenu, refsMenu, remotes, remoteGroupMenu, remoteMenu, remove, restored, rename, reword,
		pullDialog, mergeDialog, rebaseDialog, resetHead, stashDialog, currentFileDiff,
		take, updatable, update, updateProject, worktree, checkoutRevision: async () => {
			const text = await showGitAsk(host, { title: 'Checkout', caption: 'Enter reference (branch, tag) name or commit hash:', width: 326 }); if (!text) return;
			const { refs } = repo(); await checkout(refs.local.some(item => item.name === text) ? 'local' : refs.remote.some(item => item.name === text) ? 'remote' : refs.tags.some(item => item.name === text) ? 'tag' : 'commit', text);
		} };
}
// Whether a branch of a remote is protected. Each of Protected branches is a name, or a regular expression for whole names
// (isProtectedBranch of src/vcs/git-settings.js).
export function gitProtected(repo: GitRepo, name: string): boolean {
	const remote = repo.refs.remote.find(item => item.name === name)?.remote ?? name.split('/')[0], branch = name.slice(remote.length + 1);
	return gitSettingsOf(repo).protectedBranches.some(pattern => { const text = pattern.trim(); if (!text) return false; if (text === branch) return true; try { return new RegExp(`^(?:${text})$`).test(branch); } catch { return false; } });
}
// The options of the Pull… and Merge… dialogs, in the originals' order, and the pairs that do not go together. The extension
// checks the same lists (src/vcs/git-log-actions.js).
export const gitPullOptions = [{ flag: '--rebase', text: 'Put the local commits on top of the pulled ones' }, { flag: '--ff-only', text: 'Pull only when the branch can move forward' },
	{ flag: '--no-ff', text: 'Always make a merge commit' }, { flag: '--squash', text: 'Put the pulled changes into one commit' },
	{ flag: '--no-commit', text: 'Merge without committing' }, { flag: '--no-verify', text: 'Skip the commit hooks' }] as const;
export const gitPullApart = [['--rebase', '--ff-only'], ['--rebase', '--no-ff'], ['--rebase', '--squash'], ['--rebase', '--no-commit'], ['--no-ff', '--ff-only'], ['--no-ff', '--squash']] as const;
export const gitMergeOptions = [{ flag: '--no-ff', text: 'Always make a merge commit' }, { flag: '--ff-only', text: 'Merge only when the branch can move forward' },
	{ flag: '--squash', text: 'Put the merged changes into one commit' }, { flag: '-m', text: 'Write the message of the merge commit' },
	{ flag: '--no-commit', text: 'Merge without committing' }, { flag: '--no-verify', text: 'Skip the commit hooks' },
	{ flag: '--allow-unrelated-histories', text: 'Merge histories that share no commit' }] as const;
const gitStaging = (options: readonly string[]) => options.includes('--squash') || options.includes('--no-commit');
export const gitMergeApart = [['--no-ff', '--ff-only'], ['--no-ff', '--squash'], ['-m', '--no-commit']] as const;
// "branch" and --onto add fields instead of tags. --interactive has no action here yet and stays off.
export const gitRebaseOptions = [{ id: 'branch', flag: '', text: 'Rebase a branch other than the current one', field: true },
	{ flag: '--onto', text: 'Move the commits onto another base', field: true }, { flag: '--rebase-merges', text: 'Keep the merge commits' },
	{ flag: '--keep-empty', text: 'Keep the commits that change nothing' }, { flag: '--root', text: 'Rebase every commit of the branch' }, '-',
	{ flag: '--interactive', text: 'Choose what happens to each commit', off: true }, { flag: '--update-refs', text: 'Move the branches that point at the rebased commits' },
	{ flag: '--autosquash', text: 'Fold the fixup and squash commits into their targets' }, { flag: '--no-autosquash', text: 'Leave fixup and squash commits as they are' }] as const;
export const gitRebaseApart = [['--autosquash', '--no-autosquash']] as const;
export const gitPublished = (repo: GitRepo, id: string) => repo.refs.remote.some(item => gitProtected(repo, item.name) && item.commit === id);
// END ROCKETBRAIN GIT MENUS
