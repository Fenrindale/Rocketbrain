import { gitButton, gitCount, gitDialog, gitFileIcon, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN GIT CONFLICTS
// The Conflicts dialog of IntelliJ IDEA 2026.3 (docs/desktop-03820-git-conflicts.md): the files Git left unmerged with what each
// side did, Accept for each side, Resolve All Simple Conflicts and Resolve Manually. The extension reads and resolves them
// (src/vcs/git-conflicts.js); the merge window is rocketbrainGitMerge.ts.

export interface GitConflictFile { path: string; base: boolean; ours: 'Modified' | 'Deleted'; theirs: 'Modified' | 'Deleted' }
// While a rebase runs, ours is the branch being rebased, theirs what it goes onto and applying the commit it stopped at.
export interface GitConflicts { files: GitConflictFile[]; during: string | null; ours: string | null; theirs: { kind: 'branch' | 'commit' | 'cherry-pick'; name: string; id?: string } | null;
	applying?: { id: string; author: string; subject: string } | null }
export interface GitConflictActions {
	read(): Promise<GitConflicts>;
	accept(paths: string[], side: 'ours' | 'theirs'): Promise<unknown>;
	simple(paths: string[]): Promise<unknown>;
	// The merge window for one file; it ends when that window closes.
	manual(file: GitConflictFile, names: { ours: string; theirs: string }): Promise<unknown>;
	grouped: { get(): boolean; set(value: boolean): void };
}

// "Yours (main)" and "Theirs (long)": the names of the two sides while a merge or a rebase runs; "Theirs (cherry-pick)" while a
// cherry-pick runs (docs/desktop-03890-git-cherry-pick-state.md).
export function gitConflictNames(state: Pick<GitConflicts, 'during' | 'ours' | 'theirs' | 'applying'>): { ours: string; theirs: string; line?: { what: string; from: string; into: string };
	rebase?: { branch: string; onto: { kind: string; name: string; id?: string }; applying?: { id: string; author: string; subject: string } | null };
	picking?: { id: string; author: string; subject: string } | null } {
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
		const simple = gitPart(document, 'button', 'rb-dialog-button rb-gitd-conflicts-simple');
		simple.type = 'button'; simple.append(gitPart(document, 'span', 'codicon codicon-wand'), 'Resolve All Simple Conflicts');
		simple.title = 'Apply all non-conflicting changes and resolve simple conflicts in all files';
		const eye = gitButton(document, 'eye', 'View Options', button => {
			const box = button.getBoundingClientRect();
			host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ title: 'Group by directory', checked: actions.grouped.get(), run: () => { actions.grouped.set(!actions.grouped.get()); draw(); } }]);
		});
		bar.append(simple, gitPart(document, 'span', 'rb-gitw-fill'), eye);
		const table = gitPart(document, 'div', 'rb-gitd-conflicts-table'), head = gitPart(document, 'div', 'rb-gitd-conflicts-head'), rows = gitPart(document, 'div', 'rb-gitd-conflicts-rows show-file-icons');
		table.setAttribute('role', 'treegrid'); table.setAttribute('aria-label', 'Conflicts'); table.tabIndex = 0; table.append(head, rows);
		body.append(line, bar, table);
		// Close, Accept and Finish, Resolve Manually: the order of the original.
		const close = frame.footer.lastElementChild as HTMLButtonElement, finishing = gitPart(document, 'button', 'rb-dialog-button', 'Accept and Finish');
		finishing.type = 'button'; finishing.disabled = true; frame.footer.replaceChildren(close, finishing, frame.accept);
		let state: GitConflicts = { files: [], during: null, ours: null, theirs: null }, chosen = '', open = true, busy = false;
		const names = () => gitConflictNames(state);
		const file = () => state.files.find(item => item.path === chosen);
		const ready = () => {
			const one = file();
			frame.accept.disabled = busy || !one || one.ours === 'Deleted' || one.theirs === 'Deleted';
			simple.disabled = busy || !state.files.length;
		};
		const run = async (work: () => Promise<unknown>) => {
			if (busy) return; busy = true; ready(); frame.say();
			try { await work(); } catch (error) { frame.say((error as Error).message); }
			busy = false; await load();
		};
		const pick = (key: string) => { chosen = key; for (const row of rows.querySelectorAll<HTMLElement>('[data-path]')) row.setAttribute('aria-selected', String(row.dataset.path === chosen)); ready(); };
		const side = (item: GitConflictFile, which: 'ours' | 'theirs') => {
			const cell = gitPart(document, 'div', 'rb-gitd-conflicts-side'), accept = gitPart(document, 'button', 'rb-dialog-button rb-gitd-conflicts-accept', 'Accept');
			accept.type = 'button'; accept.addEventListener('click', event => { event.stopPropagation(); void run(() => actions.accept([item.path], which)); });
			cell.append(gitPart(document, 'span', 'rb-gitd-conflicts-status', item[which]), accept); return cell;
		};
		const fileRow = (item: GitConflictFile, level: number, grouped: boolean) => {
			const row = gitPart(document, 'div', 'rb-gitd-conflicts-row'), name = gitPart(document, 'div', 'rb-gitd-conflicts-name'), at = item.path.lastIndexOf('/');
			row.dataset.path = item.path; row.setAttribute('role', 'row'); row.setAttribute('aria-level', String(level)); row.setAttribute('aria-selected', String(item.path === chosen));
			name.style.paddingLeft = `${6 + 19 * level}px`;
			name.append(gitPart(document, 'span', `rb-gitw-text ${gitFileIcon(item.path.slice(at + 1))}`, item.path.slice(at + 1)));
			if (!grouped && at >= 0) name.append(gitPart(document, 'span', 'rb-gitw-detail', item.path.slice(0, at).replaceAll('/', '\\')));
			row.append(name, side(item, 'ours'), side(item, 'theirs'));
			row.addEventListener('mousedown', () => pick(item.path));
			row.addEventListener('dblclick', () => { pick(item.path); if (!frame.accept.disabled) frame.accept.click(); });
			return row;
		};
		const draw = () => {
			const { ours, theirs, line: said, rebase, picking } = names(), short = (id: string) => id.slice(0, 8);
			// IntelliJ IDEA 2026.3 during a rebase: "Rebasing branch main onto branch long, revision 3fe48da6. Current commit f8e19d53 made by
			// <author>:" with the subject of that commit below it.
			if (rebase) line.replaceChildren('Rebasing branch ', gitPart(document, 'b', '', rebase.branch), ' onto ',
				...rebase.onto.kind === 'branch' ? ['branch ', gitPart(document, 'b', '', rebase.onto.name), rebase.onto.id ? `, revision ${short(rebase.onto.id)}` : ''] : [`revision ${rebase.onto.name}`],
				rebase.applying ? `. Current commit ${short(rebase.applying.id)} made by ${rebase.applying.author}:` : '.',
				...rebase.applying ? [gitPart(document, 'div', 'rb-gitd-conflicts-subject', rebase.applying.subject)] : []);
			// IntelliJ IDEA 2026.3 during a cherry-pick: "Conflicts during cherry-picking commit b62a821c made by <author>" and the subject below.
			else if (picking) line.replaceChildren(`Conflicts during cherry-picking commit ${short(picking.id)} made by ${picking.author}`, gitPart(document, 'div', 'rb-gitd-conflicts-subject', picking.subject));
			else line.replaceChildren(...said ? [`Merging ${said.what} `, gitPart(document, 'b', '', said.from), ` into branch `, gitPart(document, 'b', '', said.into)] : []);
			line.hidden = !said && !rebase && !picking;
			head.replaceChildren(gitPart(document, 'div', ''), gitPart(document, 'div', '', ours), gitPart(document, 'div', '', theirs));
			const group = gitPart(document, 'div', 'rb-gitd-conflicts-group'), list: HTMLElement[] = [group];
			group.setAttribute('role', 'row'); group.style.paddingLeft = '6px';
			group.append(gitPart(document, 'span', 'rb-gitw-twisty codicon codicon-chevron-down'), gitPart(document, 'span', 'codicon codicon-close rb-gitd-conflicts-mark'),
				gitPart(document, 'b', '', 'Unresolved'), gitPart(document, 'span', 'rb-gitw-detail', gitCount(state.files.length, 'file')));
			if (actions.grouped.get()) {
				const folders = new Map<string, GitConflictFile[]>();
				for (const item of state.files) { const at = item.path.lastIndexOf('/'), folder = at < 0 ? '' : item.path.slice(0, at); folders.set(folder, [...folders.get(folder) ?? [], item]); }
				for (const [folder, items] of [...folders].sort(([a], [b]) => a.localeCompare(b))) {
					if (folder) { const row = gitPart(document, 'div', 'rb-gitd-conflicts-folder'); row.style.paddingLeft = '25px'; row.append(gitPart(document, 'span', 'rb-gitw-icon codicon codicon-folder'), folder.replaceAll('/', '\\')); list.push(row); }
					list.push(...items.map(item => fileRow(item, folder ? 2 : 1, true)));
				}
			} else list.push(...state.files.map(item => fileRow(item, 1, false)));
			rows.replaceChildren(...list); ready();
		};
		const load = async () => {
			try { state = await actions.read(); } catch (error) { frame.say((error as Error).message); return; }
			if (!open) return;
			if (!state.files.length) { open = false; frame.finish(); return; }
			if (!file()) chosen = state.files[0].path;
			draw();
		};
		table.addEventListener('keydown', event => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			const index = state.files.findIndex(item => item.path === chosen), next = state.files[Math.max(0, Math.min(state.files.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
			if (next) pick(next.path); event.preventDefault(); event.stopPropagation();
		});
		simple.addEventListener('click', () => void run(() => actions.simple(state.files.map(item => item.path))));
		void load();
		return {
			focus: table,
			// Resolve Manually leaves the dialog open; it reads the files again when the merge window closes.
			read() { const one = file(); if (one) void run(() => actions.manual(one, names())); return undefined; },
			leave: async () => { open = false; return true; },
		};
	});
}
// END ROCKETBRAIN GIT CONFLICTS
