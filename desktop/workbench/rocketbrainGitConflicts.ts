import { gitButton, gitCount, gitDialog, gitFileIcon, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { gitMergeAccepted, gitMergeEasy, gitMergeIgnored, gitMergeProgress, gitMergeStart, gitMergeWith } from './rocketbrainGitMerge.js';
import type { GitMergeIgnore, GitMergeKept, GitMergeOutcome, GitMergeVersions } from './rocketbrainGitMerge.js';

// BEGIN ROCKETBRAIN GIT CONFLICTS
// The Conflicts dialog of IntelliJ IDEA 2026.3 (docs/desktop-03820-git-conflicts.md, docs/desktop-05890-merge-window.md): the files Git
// left unmerged with what each side did, Accept for each side, Resolve All Simple Conflicts and Resolve Manually. It keeps how far each
// file has come and marks the resolved ones for Git at its end. The extension reads and writes them (src/vcs/git-conflicts.js); the
// merge window is rocketbrainGitMerge.ts.

export interface GitConflictFile { path: string; base: boolean; ours: 'Modified' | 'Deleted'; theirs: 'Modified' | 'Deleted' }
// While a rebase runs, ours is the branch being rebased, theirs what it goes onto and applying the commit it stopped at.
export interface GitConflicts { files: GitConflictFile[]; during: string | null; ours: string | null; theirs: { kind: 'branch' | 'commit' | 'cherry-pick' | 'revert'; name: string; id?: string } | null;
	applying?: { id: string; author: string; subject: string } | null }
export interface GitConflictActions {
	read(): Promise<GitConflicts>;
	// The name of the folder of the repository, which stands beside a file right in it.
	readonly folder: string;
	// These write to the working tree; finish marks the files resolved.
	accept(paths: string[], side: 'ours' | 'theirs'): Promise<unknown>;
	save(path: string, text: string): Promise<unknown>;
	finish(paths: string[]): Promise<unknown>;
	versions(path: string, ignore: GitMergeIgnore): Promise<GitMergeVersions>;
	// The merge in a program of External Diff Tools (docs/desktop-05900-external-diff-tools.md): whether the file is resolved, or nothing when the
	// merge window is to show it.
	external?(path: string): Promise<boolean | undefined>;
	// The merge window for one file; it ends when that window closes.
	manual(file: GitConflictFile, names: { ours: string; theirs: string }, versions: GitMergeVersions, kept: GitMergeKept | undefined): Promise<GitMergeOutcome | undefined>;
	grouped: { get(): boolean; set(value: boolean): void };
}

// "Yours (main)" and "Theirs (long)": the names of the two sides while a merge or a rebase runs; "Theirs (cherry-pick)" while a
// cherry-pick runs (docs/desktop-03890-git-cherry-pick-state.md), "Theirs (revert)" while a revert does.
export function gitConflictNames(state: Pick<GitConflicts, 'during' | 'ours' | 'theirs' | 'applying'>): { ours: string; theirs: string; line?: { what: string; from: string; into: string };
	rebase?: { branch: string; onto: { kind: string; name: string; id?: string }; applying?: { id: string; author: string; subject: string } | null };
	picking?: { id: string; author: string; subject: string } | null; reverting?: { id: string; author: string; subject: string } | null } {
	if (state.during === 'revert') return { ours: `Yours (${state.ours ?? 'HEAD'})`, theirs: 'Theirs (revert)', reverting: state.applying ?? null };
	if (state.during === 'cherry-pick') return { ours: `Yours (${state.ours ?? 'HEAD'})`, theirs: 'Theirs (cherry-pick)', picking: state.applying ?? null };
	if (state.during === 'rebase' && state.theirs) {
		const branch = state.ours ?? 'HEAD';
		return { ours: `Yours (${branch})`, theirs: `Theirs (${state.theirs.name})`, rebase: { branch, onto: state.theirs, applying: state.applying } };
	}
	if (state.during !== 'merge' || !state.theirs) return { ours: 'Yours', theirs: 'Theirs' };
	const into = state.ours ?? 'HEAD';
	return { ours: `Yours (${into})`, theirs: `Theirs (${state.theirs.name})`, line: { what: state.theirs.kind, from: state.theirs.name, into } };
}

export function showGitConflicts(host: GitDialogHost, actions: GitConflictActions): Promise<void> {
	return gitDialog<void>(host, { title: 'Conflicts', width: 890, height: 527, ok: 'Resolve Manually', cancel: 'Close' }, (body, frame) => {
		const document = host.root.ownerDocument;
		body.classList.add('rb-gitd-conflicts');
		const line = gitPart(document, 'div', 'rb-gitd-conflicts-line'), bar = gitPart(document, 'div', 'rb-gitd-conflicts-bar');
		const simple = gitPart(document, 'button', 'rb-dialog-button rb-gitd-conflicts-simple'), simpleText = gitPart(document, 'span', '', 'Resolve All Simple Conflicts'), told = gitPart(document, 'span', 'rb-gitw-detail');
		simple.type = 'button'; simple.append(gitPart(document, 'span', 'codicon codicon-wand'), simpleText); told.setAttribute('role', 'status');
		const eye = gitButton(document, 'eye', 'View Options', button => {
			const box = button.getBoundingClientRect();
			host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ title: 'Group by directory', checked: actions.grouped.get(), run: () => { actions.grouped.set(!actions.grouped.get()); draw(); } }]);
		});
		bar.append(simple, told, gitPart(document, 'span', 'rb-gitw-fill'), eye);
		const table = gitPart(document, 'div', 'rb-gitd-conflicts-table'), head = gitPart(document, 'div', 'rb-gitd-conflicts-head'), rows = gitPart(document, 'div', 'rb-gitd-conflicts-rows show-file-icons');
		table.setAttribute('role', 'treegrid'); table.setAttribute('aria-label', 'Conflicts'); table.tabIndex = 0; table.append(head, rows);
		body.append(line, bar, table);
		// Close, Accept and Finish, Resolve Manually: the order of the original.
		const close = frame.footer.lastElementChild as HTMLButtonElement, finishing = gitPart(document, 'button', 'rb-dialog-button', 'Accept and Finish');
		finishing.type = 'button'; finishing.disabled = true; frame.footer.replaceChildren(close, finishing, frame.accept);
		let state: GitConflicts = { files: [], during: null, ours: null, theirs: null }, chosen = '', open = true, busy = false, hasEasy = true;
		// How far each file has come, and the files whose text is in the working tree as it shall be. Git hears of them at the end.
		const kept = new Map<string, GitMergeKept>(), resolved = new Set<string>(), closed = new Set<string>();
		const names = () => gitConflictNames(state), file = () => state.files.find(item => item.path === chosen), isWhole = (item: GitConflictFile) => item.ours !== 'Deleted' && item.theirs !== 'Deleted';
		const unresolved = () => state.files.filter(item => !resolved.has(item.path)), done = () => state.files.filter(item => resolved.has(item.path));
		const ready = () => {
			const one = file(), isAll = state.files.length > 0 && !unresolved().length;
			frame.accept.disabled = busy || !one || !isWhole(one); frame.accept.textContent = one && resolved.has(one.path) ? 'Review Changes' : 'Resolve Manually';
			frame.accept.classList.toggle('rb-dialog-primary', !isAll); finishing.classList.toggle('rb-dialog-primary', isAll); finishing.disabled = busy || !isAll;
			// With nothing left to resolve the window has only Close and Accept and Finish; a double click still opens a file.
			frame.accept.hidden = isAll;
			simple.disabled = busy || !hasEasy || !unresolved().some(isWhole); simple.title = hasEasy ? 'Apply all changes that meet no other, and resolve the conflicts whose sides changed different words, in all files' : 'No simple conflicts are left';
		};
		const run = async (work: () => Promise<unknown>) => {
			if (busy) return; busy = true; ready(); frame.say();
			try { await work(); } catch (error) { frame.say((error as Error).message); }
			busy = false; await load();
		};
		const pick = (key: string) => { chosen = key; for (const row of rows.querySelectorAll<HTMLElement>('[data-path]')) row.setAttribute('aria-selected', String(row.dataset.path === chosen)); ready(); };
		const versionsOf = (path: string) => actions.versions(path, kept.get(path)?.ignore ?? gitMergeIgnored());
		// Accept: the file is resolved with the text of that side.
		const accept = (item: GitConflictFile, which: 'ours' | 'theirs') => run(async () => {
			const versions = isWhole(item) ? await versionsOf(item.path) : undefined;
			await actions.accept([item.path], which);
			if (versions) kept.set(item.path, gitMergeAccepted(versions, which, gitMergeIgnored())); else kept.delete(item.path);
			resolved.add(item.path);
		});
		// All that can be settled without a choice. A file that has more keeps its place here until it is opened; its text is not written yet.
		const easy = () => run(async () => {
			let settled = 0, left = 0, files = 0;
			simpleText.textContent = 'Resolving Conflicts…'; told.textContent = '';
			try {
				for (const item of unresolved()) {
					const versions = isWhole(item) ? await versionsOf(item.path).catch(() => undefined) : undefined; if (!versions) { files++; left++; continue; }
					const now = kept.get(item.path) ?? gitMergeStart(versions, gitMergeIgnored()), found = gitMergeEasy(versions, now.parts, { changes: true, simple: true }), next = gitMergeWith(now, found), { done, all } = gitMergeProgress(next);
					settled += found.length; if (done === all) { await actions.save(item.path, next.text); resolved.add(item.path); } else { files++; left += all - done; }
					kept.set(item.path, next); draw();
				}
			} finally { simpleText.textContent = 'Resolve All Simple Conflicts'; hasEasy = false; }
			told.textContent = `${gitCount(settled, 'conflict')} resolved.${left ? ` ${gitCount(left, 'conflict')} in ${gitCount(files, 'file')} ${left === 1 ? 'is' : 'are'} left to you.` : ''}`;
		});
		// Resolve Manually and Review Changes: the merge window. A file that is resolved there leads to the next one that is not.
		const manual = (first: GitConflictFile) => run(async () => {
			for (let item: GitConflictFile | undefined = first; item && open;) {
				const { path } = item, wasResolved = resolved.has(path), isDone = wasResolved ? undefined : await actions.external?.(path);
				if (isDone === false) return;
				// What another program has merged goes into the index at once, as in the original, and the next file follows.
				if (isDone) { await actions.finish([path]); kept.delete(path); state.files = state.files.filter(other => other.path !== path); item = unresolved().find(isWhole); if (item) pick(item.path); draw(); continue; }
				const versions = await versionsOf(path), outcome = await actions.manual(item, names(), versions, kept.get(path));
				if (!outcome || wasResolved && !outcome.isResolved) return;
				kept.set(path, outcome.kept); hasEasy = true; told.textContent = '';
				if (!outcome.isResolved) return;
				resolved.add(path); draw(); item = wasResolved ? undefined : unresolved().find(isWhole); if (item) pick(item.path);
			}
		});
		const side = (item: GitConflictFile, which: 'ours' | 'theirs') => {
			const cell = gitPart(document, 'div', 'rb-gitd-conflicts-side'); cell.append(gitPart(document, 'span', 'rb-gitd-conflicts-status', item[which])); if (resolved.has(item.path)) return cell;
			const button = gitPart(document, 'button', 'rb-dialog-button rb-gitd-conflicts-accept', 'Accept');
			button.type = 'button'; button.addEventListener('click', event => { event.stopPropagation(); void accept(item, which); }); cell.append(button); return cell;
		};
		const fileRow = (item: GitConflictFile, level: number, grouped: boolean) => {
			const row = gitPart(document, 'div', 'rb-gitd-conflicts-row'), name = gitPart(document, 'div', 'rb-gitd-conflicts-name'), at = item.path.lastIndexOf('/'), far = kept.get(item.path);
			row.dataset.path = item.path; row.setAttribute('role', 'row'); row.setAttribute('aria-level', String(level)); row.setAttribute('aria-selected', String(item.path === chosen));
			name.style.paddingLeft = `${6 + 19 * level}px`;
			name.append(gitPart(document, 'span', `rb-gitw-text ${gitFileIcon(item.path.slice(at + 1))}`, item.path.slice(at + 1)));
			if (far) { const { done, all } = gitMergeProgress(far), badge = gitPart(document, 'span', `rb-gitd-conflicts-badge${done ? ' rb-gitd-conflicts-some' : ''}`, `${done}/${all}`); badge.title = `${done} of ${gitCount(all, 'change')} settled`; name.append(badge); }
			if (!grouped) name.append(gitPart(document, 'span', 'rb-gitw-detail', at < 0 ? actions.folder : item.path.slice(0, at).replaceAll('/', '\\')));
			row.append(name, side(item, 'ours'), side(item, 'theirs'));
			row.addEventListener('mousedown', () => pick(item.path));
			row.addEventListener('dblclick', () => { pick(item.path); if (!frame.accept.disabled) frame.accept.click(); });
			return row;
		};
		const group = (title: 'Unresolved' | 'Resolved', files: readonly GitConflictFile[]): HTMLElement[] => {
			const row = gitPart(document, 'div', 'rb-gitd-conflicts-group'), isClosed = closed.has(title), list: HTMLElement[] = [row];
			row.setAttribute('role', 'row'); row.setAttribute('aria-expanded', String(!isClosed)); row.style.paddingLeft = '6px';
			row.append(gitPart(document, 'span', `rb-gitw-twisty codicon codicon-chevron-${isClosed ? 'right' : 'down'}`), gitPart(document, 'span', title === 'Resolved' ? 'codicon codicon-check rb-gitd-conflicts-done' : 'codicon codicon-close rb-gitd-conflicts-mark'),
				gitPart(document, 'b', '', title), gitPart(document, 'span', 'rb-gitw-detail', gitCount(files.length, 'file')));
			row.addEventListener('mousedown', event => { event.preventDefault(); table.focus(); if (!closed.delete(title)) closed.add(title); draw(); }); if (isClosed) return list;
			if (!actions.grouped.get()) return [...list, ...files.map(item => fileRow(item, 1, false))];
			const folders = new Map<string, GitConflictFile[]>();
			for (const item of files) { const at = item.path.lastIndexOf('/'), folder = at < 0 ? '' : item.path.slice(0, at); folders.set(folder, [...folders.get(folder) ?? [], item]); }
			for (const [folder, items] of [...folders].sort(([a], [b]) => a.localeCompare(b))) {
				if (folder) { const row = gitPart(document, 'div', 'rb-gitd-conflicts-folder'); row.style.paddingLeft = '25px'; row.append(gitPart(document, 'span', 'rb-gitw-icon codicon codicon-folder'), folder.replaceAll('/', '\\')); list.push(row); }
				list.push(...items.map(item => fileRow(item, folder ? 2 : 1, true)));
			}
			return list;
		};
		const draw = () => {
			const { ours, theirs, line: said, rebase, picking, reverting } = names(), applied = picking ?? reverting, short = (id: string) => id.slice(0, 8);
			// IntelliJ IDEA 2026.3 during a rebase: "Rebasing branch main onto branch long, revision 3fe48da6. Current commit f8e19d53 made by
			// <author>:" with the subject of that commit below it.
			if (rebase) line.replaceChildren('Rebasing branch ', gitPart(document, 'b', '', rebase.branch), ' onto ',
				...rebase.onto.kind === 'branch' ? ['branch ', gitPart(document, 'b', '', rebase.onto.name), rebase.onto.id ? `, revision ${short(rebase.onto.id)}` : ''] : [`revision ${rebase.onto.name}`],
				rebase.applying ? `. Current commit ${short(rebase.applying.id)} made by ${rebase.applying.author}:` : '.',
				...rebase.applying ? [gitPart(document, 'div', 'rb-gitd-conflicts-subject', rebase.applying.subject)] : []);
			// IntelliJ IDEA 2026.3 during a cherry-pick: "Conflicts during cherry-picking commit b62a821c made by <author>" and the subject below.
			else if (applied) line.replaceChildren(`Conflicts during ${picking ? 'cherry-picking' : 'reverting'} commit ${short(applied.id)} made by ${applied.author}`, gitPart(document, 'div', 'rb-gitd-conflicts-subject', applied.subject));
			else line.replaceChildren(...said ? [`Merging ${said.what} `, gitPart(document, 'b', '', said.from), ` into branch `, gitPart(document, 'b', '', said.into)] : []);
			line.hidden = !said && !rebase && !applied;
			if (state.files.length && !unresolved().length) { line.replaceChildren(gitPart(document, 'span', 'codicon codicon-pass-filled rb-gitd-conflicts-done'), ' Every file is resolved'); line.hidden = false; }
			head.replaceChildren(gitPart(document, 'div', ''), gitPart(document, 'div', '', ours), gitPart(document, 'div', '', theirs));
			rows.replaceChildren(...unresolved().length ? group('Unresolved', unresolved()) : [], ...resolved.size ? group('Resolved', done()) : []); ready();
		};
		const load = async () => {
			try { state = await actions.read(); } catch (error) { frame.say((error as Error).message); return; }
			if (!open) return;
			for (const path of resolved) if (!state.files.some(item => item.path === path)) resolved.delete(path);
			if (!state.files.length) { open = false; frame.finish(); return; }
			if (!file()) chosen = (unresolved()[0] ?? state.files[0]).path;
			draw();
		};
		table.addEventListener('keydown', event => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			const shown = [...rows.querySelectorAll<HTMLElement>('[data-path]')].map(row => row.dataset.path!), at = shown.indexOf(chosen), next = shown[Math.max(0, Math.min(shown.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))];
			if (next) pick(next); event.preventDefault(); event.stopPropagation();
		});
		simple.addEventListener('click', () => void easy());
		// What is resolved goes into the index; what is not stays in conflict.
		const end = async (): Promise<boolean> => { const paths = done().map(item => item.path); try { if (paths.length) await actions.finish(paths); return true; } catch (error) { frame.say((error as Error).message); return false; } };
		finishing.addEventListener('click', () => void run(end));
		// Nothing can be pressed before the files are there.
		ready(); void load();
		return {
			focus: table,
			// The dialog stays open behind the merge window.
			read() { const one = file(); if (one) void manual(one); return undefined; },
			leave: async () => {
				if (busy) return false;
				if (unresolved().some(item => { const far = kept.get(item.path); return far && gitMergeProgress(far).done > 0; }) && !await showGitConfirm(host, { title: 'Discard Changes?', text: 'Some files are resolved only in part. What was done with them is lost when this window closes.', ok: 'Discard Changes', cancel: 'Continue Merge', mark: 'warning' })) return false;
				busy = true; ready(); const isDone = await end(); busy = false; if (!isDone) { ready(); return false; }
				open = false; return true;
			},
		};
	});
}
// END ROCKETBRAIN GIT CONFLICTS
