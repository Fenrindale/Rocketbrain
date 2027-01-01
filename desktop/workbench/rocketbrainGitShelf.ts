import { createGitTree, gitBrowse, gitButton, gitChoice, gitCount, gitDialog, gitFileRows, gitInput, gitPart, gitRollbackCount, gitThrough, showGitPatch } from './rocketbrainGitDialogs.js';
import { gitChangelistFields } from './rocketbrainGitChangelists.js';
import type { GitChangelist, GitChangelistChoice } from './rocketbrainGitChangelists.js';
import type { GitFile, GitTreeRow } from './rocketbrainGitDialogs.js';
import { gitPatchMade } from './rocketbrainGitMenus.js';
import type { GitRepo, GitWindowHost } from './rocketbrainGitMenus.js';
import type { HistoryDiff, HistorySide } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT SHELF
// The shelf of IntelliJ IDEA 2026.3 (docs/desktop-03800-git-shelf.md): the Shelve Changes window, the Shelf tab of the Commit tool
// window and the Unshelve Changes window. The extension keeps the shelves in the Git folder of the repository (src/vcs/git-shelf.js).
// Delete…, Restore, Rename… and Already Unshelved: docs/desktop-05450-stash-shelf.md.

/** recycled: its files went back and left the shelf (Already Unshelved). deleted: it waits in Recently Deleted. */
export interface GitShelf { id: string; message: string; date: number; files: GitFile[]; recycled: boolean; deleted?: boolean }
type GitShelfAsk = <T>(op: string, details?: object) => Promise<T>;
const shelfName = (file: string) => file.split('/').at(-1)!;
const shelfStatus: Record<string, string> = { M: 'Modified', T: 'Modified', A: 'Added', C: 'Added', D: 'Deleted', R: 'Renamed' };
const shelfAll = (row: GitTreeRow): GitTreeRow[] => [row, ...(row.rows ?? []).flatMap(shelfAll)];
// The rows of Unshelve Changes and Apply Patch: the files with what happens to them.
const shelfFileRows = (files: GitFile[], module?: string) => gitFileRows(files, { module, directory: true }).map(function mark(row): GitTreeRow { return row.rows ? { ...row, rows: row.rows.map(mark) } : { ...row, detail: row.detail ?? shelfStatus[(row.data as GitFile).status] }; });
// The name a patch file gets from a message, as the original makes Probe_shelf.patch of "Probe shelf".
export const gitPatchName = (text: string) => `${text.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'changes'}.patch`;

// A tree with boxes: the row the user turned decides for the rows below it, and a row with rows below it is checked when all of them are.
function shelfChecks(document: Document, label: string, open: (file: GitFile) => void, changed: () => void) {
	let rows: GitTreeRow[] = [], before = new Set<string>();
	const leaves = (row: GitTreeRow) => shelfAll(row).filter(item => !item.rows), every = () => rows.flatMap(shelfAll);
	const tree = createGitTree(document, { label, checks: true, many: true, open: row => { if (row.data) open(row.data as GitFile); }, check: () => {
		const now = tree.checked, list = every();
		for (const row of list) if (now.has(row.key) !== before.has(row.key)) for (const item of shelfAll(row)) if (now.has(row.key)) now.add(item.key); else now.delete(item.key);
		settle(); tree.show(rows); changed();
	} });
	const settle = () => {
		const now = tree.checked, list = every();
		for (const row of [...list].reverse()) if (row.rows) { if (row.rows.length && leaves(row).every(item => now.has(item.key))) now.add(row.key); else now.delete(row.key); }
		before = new Set(now);
	};
	return {
		tree,
		show(next: GitTreeRow[], checked: (file: GitFile) => boolean) {
			rows = next; tree.checked.clear();
			for (const row of every()) if (row.data && checked(row.data as GitFile)) tree.checked.add(row.key);
			settle(); tree.show(rows);
			const first = every().find(row => row.data); if (first && !tree.picked().length) tree.select(first.key);
		},
		files: () => every().filter(row => row.data && tree.checked.has(row.key)).map(row => row.data as GitFile),
		all: () => every().filter(row => row.data).map(row => row.data as GitFile),
		picked: () => tree.picked().filter(row => row.data).map(row => row.data as GitFile),
	};
}

// The Diff part of Shelve Changes: the file of HEAD beside the file as it is, in the diff editor of Local History.
function shelfDiffPart(host: GitWindowHost, ask: GitShelfAsk, files: () => GitFile[], chosen: () => GitFile | undefined) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitd-shelve-diff'), head = gitPart(document, 'button', 'rb-gitd-shelve-fold'), body = gitPart(document, 'div', 'rb-gitd-shelve-diff-body');
	head.type = 'button'; head.setAttribute('aria-expanded', 'true'); head.append(gitPart(document, 'span', 'codicon codicon-chevron-down'), gitPart(document, 'span', '', 'Diff'));
	const tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'), content = gitPart(document, 'div', 'rb-lh-diff rb-gitd-shelve-view'), count = gitPart(document, 'button', 'rb-gitc-link rb-gitd-shelve-files');
	let file: GitFile | undefined, turn = 0, columns: 1 | 2 = 2;
	const make = host.diff; if (!make) { node.hidden = true; return { node, show() {}, layout() {}, dispose() {} }; }
	const diff: HistoryDiff = make(content, () => { previous.disabled = next.disabled = !diff.count(); });
	const tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run);
	const previous = tool('arrow-up', 'Previous Difference', () => diff.step(-1)), next = tool('arrow-down', 'Next Difference', () => diff.step(1));
	const jump = tool('edit', 'Jump to Source', () => { if (file && file.status !== 'D') void ask('openLocal', { path: file.path, line: diff.line() }).catch(() => undefined); });
	const step = (by: number) => { const list = files(), at = list.findIndex(item => item.path === file?.path); const target = list[at + by]; if (target) void show(target); };
	const before = tool('arrow-left', 'Compare Previous File', () => step(-1)), after = tool('arrow-right', 'Compare Next File', () => step(1));
	const side = tool('split-horizontal', 'Side-by-side viewer', () => { columns = 2; apply(); }), single = tool('primitive-square', 'Unified viewer', () => { columns = 1; apply(); });
	count.type = 'button'; count.disabled = true; count.title = 'Quickly navigate to a changed file by name';
	const kinds = gitPart(document, 'span', 'rb-lh-kinds'); kinds.append(side, single);
	tools.append(previous, next, gitPart(document, 'span', 'rb-gitw-bar'), jump, gitPart(document, 'span', 'rb-gitw-bar'), before, count, after, gitPart(document, 'span', 'rb-gitw-fill'), kinds);
	const apply = () => { side.setAttribute('aria-pressed', String(columns === 2)); single.setAttribute('aria-pressed', String(columns === 1)); diff.options({ columns, folded: false, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false }); diff.layout(); };
	const text = (id: string | null, path: string) => ask<HistorySide>('revisionText', id ? { id, path } : { path, local: true }).catch((): HistorySide => ({ state: 'lost' }));
	const show = async (target: GitFile | undefined) => {
		file = target; const mine = ++turn, list = files(), at = list.findIndex(item => item.path === target?.path);
		count.textContent = target ? `${at + 1}/${gitCount(list.length, 'file')}` : ''; before.disabled = at <= 0; after.disabled = at < 0 || at >= list.length - 1; jump.disabled = !target || target.status === 'D';
		if (!target) { diff.clear(); return; }
		const [left, right] = await Promise.all([target.status === 'A' ? { state: 'none' as const } : text('HEAD', target.previous ?? target.path), target.status === 'D' ? { state: 'none' as const } : text(null, target.path)]);
		if (mine !== turn) return; apply(); await diff.show({ ...left, name: shelfName(target.path) }, { ...right, name: shelfName(target.path) });
	};
	head.addEventListener('click', () => { const open = head.getAttribute('aria-expanded') !== 'true'; head.setAttribute('aria-expanded', String(open)); body.hidden = !open; node.classList.toggle('rb-gitd-shelve-shut', !open); if (open) { diff.layout(); void show(chosen()); } });
	body.append(tools, content); node.append(head, body); apply();
	return { node, show: () => { if (!body.hidden) void show(chosen()); }, layout: () => diff.layout(), dispose: () => { turn++; diff.dispose(); } };
}

// Shelve Changes: the changes with boxes, all checked, the message, and the Diff of the chosen file. Unversioned files are not offered.
// Create Patch from Local Changes (patch) is the same window; its message may stay empty and starts with the last one, as the original's.
// The window shows the changes of one changelist, the first one of the given files or the active one; its comment is the message.
export interface GitShelveChanges { files: GitFile[]; lists: GitChangelist[] }
export function showGitShelve(host: GitWindowHost, ask: GitShelfAsk, request: { changes: GitShelveChanges; only?: readonly string[]; module?: string; messages: readonly string[];
	refresh(): Promise<GitShelveChanges>; diff(file: GitFile): void; patch?: boolean }): Promise<{ files: GitFile[]; message: string } | undefined> {
	const document = host.root.ownerDocument, patch = request.patch === true;
	const only = request.only ? new Set(request.only) : undefined, wanted = (file: GitFile) => !only || only.has(file.path) || !!file.previous && only.has(file.previous);
	let changes = request.changes, part: ReturnType<typeof shelfDiffPart> | undefined;
	const inside = (list: GitChangelist) => changes.files.filter(file => file.status !== '?' && file.status !== '!' && list.paths.includes(file.path));
	let shown = only && changes.lists.find(list => inside(list).some(wanted)) || changes.lists.find(list => list.active) || changes.lists[0], files = inside(shown);
	return gitDialog<{ files: GitFile[]; message: string }>(host, { title: patch ? 'Create Patch' : 'Shelve Changes', width: 1124, height: 700, ok: patch ? 'Create Patch…' : 'Shelve Changes', help: true }, (body, frame) => {
		const message = gitPart(document, 'textarea', 'rb-gitd-shelve-message'), count = gitPart(document, 'div', 'rb-gitd-shelve-count');
		const ready = () => { const chosen = checks.files(); count.textContent = gitRollbackCount(chosen); frame.accept.disabled = !chosen.length || !patch && !message.value.trim(); };
		const checks = shelfChecks(document, 'Changes', file => request.diff(file), () => { ready(); part?.show(); });
		const draw = (checked: (file: GitFile) => boolean) => checks.show(gitFileRows(files, { module: request.module, directory: true }), checked);
		const tools = gitPart(document, 'div', 'rb-gitd-tools'), group = gitButton(document, 'eye', 'Group By', () => {}), rollback = gitButton(document, 'discard', 'Rollback…', () => {});
		group.disabled = rollback.disabled = true;
		const list = gitPart(document, 'select', 'rb-dialog-input rb-gitd-shelve-list') as HTMLSelectElement, listLabel = gitPart(document, 'label', 'rb-gitd-shelve-list-label', 'Changelist:');
		const names = () => { list.replaceChildren(...changes.lists.map(item => Object.assign(gitPart(document, 'option'), { value: item.id, textContent: item.name }))); list.value = shown.id; list.disabled = changes.lists.length < 2; };
		list.id = 'rb-gitd-shelve-list'; listLabel.htmlFor = list.id;
		list.addEventListener('change', () => { shown = changes.lists.find(item => item.id === list.value) ?? shown; files = inside(shown); message.value = shown.comment; draw(() => true); ready(); part?.show(); });
		tools.append(gitButton(document, 'diff', 'Show Diff', () => { const [file] = checks.picked().length ? checks.picked() : checks.all(); if (file) request.diff(file); }), rollback,
			gitButton(document, 'refresh', 'Refresh', () => void request.refresh().then(found => { const kept = new Set(checks.files().map(file => file.path)); changes = found; shown = changes.lists.find(item => item.id === shown.id) ?? changes.lists[0]; files = inside(shown); names(); draw(file => kept.has(file.path)); ready(); part?.show(); })),
			group, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => checks.tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => checks.tree.setAll(false)), listLabel, list);
		const box = gitPart(document, 'div', 'rb-gitd-shelve-tree'); box.append(tools, checks.tree.node);
		// Commit Message History: the messages of the commits made in the Commit tool window, the newest first.
		const title = gitPart(document, 'div', 'rb-gitd-shelve-title'), history = gitButton(document, 'history', 'Commit Message History', button => {
			const place = button.getBoundingClientRect();
			host.menu({ x: place.left, y: place.bottom + 2 }, 'Commit Message History', request.messages.map(text => ({ title: text.trim().split(/\r?\n/)[0], run: () => { message.value = text; ready(); message.focus(); } })));
		});
		history.disabled = !request.messages.length;
		title.append(gitPart(document, 'span', '', 'Commit Message'), gitPart(document, 'span', 'rb-gitc-options-rule'), history);
		message.spellcheck = false; message.setAttribute('aria-label', 'Commit Message'); message.addEventListener('input', ready); message.value = shown.comment || (patch ? request.messages[0] ?? '' : ''); names();
		part = shelfDiffPart(host, ask, () => checks.files().length ? checks.files() : checks.all(), () => checks.picked()[0] ?? checks.files()[0]);
		checks.tree.node.addEventListener('click', () => part?.show()); checks.tree.node.addEventListener('keyup', () => part?.show());
		body.classList.add('rb-gitd-shelve'); body.append(box, count, title, message, part.node);
		draw(wanted); ready(); part.show();
		return { focus: message, read: () => { const chosen = checks.files(); part?.dispose(); return chosen.length && (patch || message.value.trim()) ? { files: chosen, message: message.value.trim() } : undefined; },
			leave: async () => { part?.dispose(); return true; } };
	});
}

// Unshelve Changes: the files of the shelf with boxes, the changelist they go to, which may be a new one with the message of the shelf
// for its comment, and whether the files brought back leave the shelf.
export function showGitUnshelve(host: GitWindowHost, shelf: GitShelf, request: { module?: string; lists: readonly GitChangelist[]; picked: readonly string[]; remove: boolean; diff(file: GitFile): void }): Promise<{ paths: string[]; remove: boolean; list: GitChangelistChoice } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ paths: string[]; remove: boolean; list: GitChangelistChoice }>(host, { title: 'Unshelve Changes', width: 1180, height: 622, ok: 'Unshelve Changes', help: true }, (body, frame) => {
		let named = true;
		const ready = () => { frame.accept.disabled = !named || !checks.files().length; };
		const checks = shelfChecks(document, 'Changes', file => request.diff(file), ready);
		const tools = gitPart(document, 'div', 'rb-gitd-tools'), paths = gitButton(document, 'folder-opened', 'Change Directory Paths', () => {}), group = gitButton(document, 'eye', 'Group By', () => {});
		paths.disabled = group.disabled = true;
		tools.append(gitButton(document, 'diff', 'Show Difference', () => { const [file] = checks.picked().length ? checks.picked() : checks.all(); if (file) request.diff(file); }), paths, group,
			gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => checks.tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => checks.tree.setAll(false)));
		const box = gitPart(document, 'div', 'rb-gitd-shelve-tree rb-gitd-unshelve-tree'); box.append(tools, checks.tree.node);
		const fields = shelfListFields(host, request.lists, shelf.message, ok => { named = ok; ready(); });
		const remove = gitChoice(document, 'checkbox', 'Remove successfully applied files from the shelf', request.remove);
		remove.row.classList.add('rb-gitd-unshelve-remove'); frame.footer.insertBefore(remove.row, frame.accept);
		body.classList.add('rb-gitd-unshelve'); body.append(box, ...fields.nodes);
		const picked = new Set(request.picked); checks.show(shelfFileRows(shelf.files, request.module), file => !picked.size || picked.has(file.path)); ready();
		return { focus: checks.tree.node, read: () => { const chosen = checks.files(); return chosen.length ? { paths: chosen.map(file => file.path), remove: remove.input.checked, list: fields.read() } : undefined; } };
	});
}

// The changelist of Unshelve Changes and Apply Patch: the active one first, with the message that came along.
function shelfListFields(host: GitWindowHost, lists: readonly GitChangelist[], comment: string, changed: (ready: boolean) => void) {
	const fields = gitChangelistFields(host, { lists, name: lists.find(list => list.active)?.name ?? 'Changes', choose: lists, comment }, changed);
	fields.comment.classList.add('rb-gitd-unshelve-comment'); return fields;
}
// What the extension is told of the list: an old one keeps its comment.
export const gitListTarget = ({ name, comment, active, fresh }: GitChangelistChoice) => ({ name, active, ...fresh ? { comment } : {} });

// Apply Patch: the patch file, its files with boxes, the changelist and the comment, which
// is the subject of a patch made by git format-patch. OK puts the chosen files on the working tree; Import to Shelf makes a shelf of
// them, named by the comment (docs/desktop-03810-git-patch.md). A patch of the clipboard (pasted) has no file to name, and a project
// without Git (plain) neither changelists nor a shelf.
export interface GitPatchRead { file: string; files: GitFile[]; comment: string }
export interface GitPatchChosen { how: 'apply' | 'shelf'; file: string; paths: string[]; comment: string; list: GitChangelistChoice }
export function showGitApplyPatch(host: GitWindowHost, first: GitPatchRead, request: { module?: string; pasted?: boolean; plain?: boolean; lists: readonly GitChangelist[]; read(file: string): Promise<GitPatchRead>; pick(file: string): Promise<string | undefined>;
	diff(file: GitFile, patch: string): void }): Promise<GitPatchChosen | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<GitPatchChosen>(host, { title: 'Apply Patch', width: 704, height: 732, help: true }, (body, frame) => {
		let shown = first, turn = 0, named = true;
		const toShelf = gitPart(document, 'button', 'rb-dialog-button rb-gitd-apply-shelf', 'Import to Shelf');
		const ready = () => { const none = !checks.files().length; toShelf.disabled = none || request.plain === true; frame.accept.disabled = none || !named; };
		const checks = shelfChecks(document, 'Changes', file => request.diff(file, shown.file), ready);
		const file = gitInput(document, first.file, 'Patch file name:'), fields = shelfListFields(host, request.lists, first.comment, ok => { named = ok; ready(); }), { comment } = fields;
		const draw = (read: GitPatchRead) => { shown = read; checks.show(shelfFileRows(read.files, request.module), () => true); comment.value = read.comment; ready(); };
		const load = async () => {
			const mine = ++turn, name = file.value.trim(); frame.say();
			try { const read = await request.read(name); if (mine === turn) draw(read); }
			catch (failure) { if (mine !== turn) return; frame.say((failure as Error).message); shown = { file: name, files: [], comment: '' }; checks.show([], () => true); ready(); }
		};
		file.addEventListener('change', () => void load());
		file.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void load(); } });
		const place = gitPart(document, 'div', 'rb-gitd-apply-file'), label = gitPart(document, 'label', 'rb-gitd-apply-label', 'Patch file name:');
		file.id = 'rb-gitd-apply-file'; label.htmlFor = file.id; place.append(label, gitBrowse(document, file, value => request.pick(value), () => void load()));
		const tools = gitPart(document, 'div', 'rb-gitd-tools'), paths = gitButton(document, 'folder-opened', 'Change Directory Paths', () => {}), group = gitButton(document, 'eye', 'Group By', () => {});
		paths.disabled = group.disabled = true;
		tools.append(gitButton(document, 'diff', 'Show Difference', () => { const [one] = checks.picked().length ? checks.picked() : checks.all(); if (one) request.diff(one, shown.file); }), paths,
			gitButton(document, 'refresh', 'Refresh', () => void load()), group,
			gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => checks.tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => checks.tree.setAll(false)));
		const box = gitPart(document, 'div', 'rb-gitd-shelve-tree rb-gitd-unshelve-tree'); box.append(tools, checks.tree.node);
		const chosen = (how: GitPatchChosen['how']): GitPatchChosen | undefined => { const list = checks.files(); return list.length ? { how, file: shown.file, paths: list.map(item => item.path), comment: comment.value.trim(), list: fields.read() } : undefined; };
		toShelf.type = 'button'; toShelf.addEventListener('click', () => { const value = chosen('shelf'); if (value && !toShelf.disabled) frame.finish(value); });
		frame.accept.after(toShelf);
		body.classList.add('rb-gitd-unshelve', 'rb-gitd-apply'); body.append(...request.pasted ? [] : [place], box, ...request.plain ? [] : fields.nodes);
		draw(first);
		return { focus: checks.tree.node, read: () => chosen('apply') };
	});
}

// The Shelf tab: the shelves, newest first, with their files, and Recently Deleted. Those whose files went back show with Already Unshelved.
// The options of the Shelf tab stay with the options of the Git tool window; remove is the box of Unshelve Changes and of
// Settings | Version Control | Shelf, which are one setting.
export function createGitShelfPane(host: GitWindowHost, request: GitShelfAsk, settings: { lists(): readonly GitChangelist[]; module(): string | undefined; root(): string; repo(): GitRepo | undefined; option(name: string, value?: unknown): unknown;
	when(date: number): string; remove(value?: boolean): Promise<boolean>; done(): Promise<void> }) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitc-shelf'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-shelf-tools');
	let shelves: GitShelf[] = [];
	const closed = new Set<string>(['recycled']), seen = new Set<string>();
	const ask: GitShelfAsk = (op, details) => Promise.resolve().then(() => request(op, details));
	const saved = (name: string) => settings.option(name) === true;
	const shelfRow = (shelf: GitShelf): GitTreeRow => ({ key: `shelf:${shelf.id}`, text: shelf.message, detail: `${gitCount(shelf.files.length, 'file')}, ${settings.when(shelf.date)}`, icon: 'archive', data: shelf, className: `rb-gitc-shelf-row${shelf.recycled ? ' rb-gitc-shelf-applied' : ''}`,
		rows: gitFileRows(shelf.files, { id: `shelf:${shelf.id}:`, directory: saved('shelfDirectory'), module: saved('shelfModule') && host.mode() === 'java' ? settings.module() : undefined })
			.map(function own(row): GitTreeRow { return { ...row, ...row.rows ? { rows: row.rows.map(own) } : { data: { shelf, file: row.data } } }; }) });
	const top = (): GitTreeRow[] => {
		const live = shelves.filter(isListed), gone = shelves.filter(shelf => shelf.deleted), count = gone.reduce((sum, shelf) => sum + shelf.files.length, 0);
		// A shelf starts closed, as the original's does.
		for (const shelf of shelves) if (!seen.has(shelf.id)) { seen.add(shelf.id); closed.add(`shelf:${shelf.id}`); }
		return [...live.map(shelfRow), { key: 'recycled', text: 'Recently Deleted', className: 'rb-gitc-shelf-recycled', ...gone.length ? { detail: gitCount(count, 'file'), rows: gone.map(shelfRow) } : {} }];
	};
	const isListed = (shelf: GitShelf) => !shelf.deleted && (!shelf.recycled || saved('shelfApplied'));
	// What the rows chosen point at: one shelf and its files; a shelf row, or rows of no file, stand for all of its files.
	const target = (): { shelf: GitShelf; files: GitFile[] } | undefined => {
		let shelf: GitShelf | undefined, whole = false; const files = new Set<GitFile>();
		for (const row of tree.picked()) {
			if (row.key === 'recycled') continue;
			const data = row.data as GitShelf | { shelf: GitShelf; file: GitFile } | undefined;
			if (data && 'files' in data) { if ((shelf ??= data) === data) whole = true; continue; }
			for (const item of shelfAll(row)) { const own = item.data as { shelf: GitShelf; file: GitFile } | undefined; if (own && 'file' in own && (shelf ??= own.shelf) === own.shelf) files.add(own.file); }
		}
		return shelf && { shelf, files: whole || !files.size ? shelf.files : [...files] };
	};
	// The same for several shelves: Delete… and Restore take all of them.
	const targets = (): { shelf: GitShelf; files: GitFile[] }[] => {
		const found = new Map<GitShelf, Set<GitFile>>(), add = (shelf: GitShelf, files: readonly GitFile[]) => { const own = found.get(shelf) ?? new Set(); found.set(shelf, own); for (const file of files) own.add(file); };
		for (const row of tree.picked()) if (row.key !== 'recycled') for (const item of shelfAll(row)) { const data = item.data as GitShelf | { shelf: GitShelf; file: GitFile } | undefined; if (data && 'file' in data) add(data.shelf, [data.file]); else if (data) add(data, data.files); }
		return [...found].map(([shelf, files]) => ({ shelf, files: [...files] }));
	};
	const change = async (op: string, details: object, title: string): Promise<{ back?: object[] } | undefined> => {
		let result: { back?: object[] } | undefined; try { result = await ask<{ back?: object[] } | undefined>(op, details) ?? {}; } catch (failure) { fail(title)(failure); }
		await settings.done(); return result;
	};
	type Chosen = ReturnType<typeof targets>[number];
	const isWhole = (item: Chosen) => item.files.length === item.shelf.files.length;
	// What to choose when these are gone: the next file of the shelf, or the next shelf of the same part of the tree, then the one before.
	const neighbour = (chosen: readonly Chosen[]): string => {
		const whole = chosen.find(isWhole), [{ shelf, files }] = chosen, own = (row: GitTreeRow) => row.data as Partial<GitShelf & { shelf: GitShelf; file: GitFile }> | undefined;
		const rows = tree.rows().filter(row => whole ? own(row)?.files && !!own(row)!.deleted === !!whole.shelf.deleted : own(row)?.shelf === shelf);
		const isGone = (row: GitTreeRow) => whole ? chosen.some(item => item.shelf === row.data && isWhole(item)) : files.includes(own(row)!.file!), at = Math.max(0, rows.findIndex(isGone)), isLeft = (row: GitTreeRow) => !isGone(row);
		return (rows.slice(at).find(isLeft) ?? rows.slice(0, at).reverse().find(isLeft))?.key ?? 'recycled';
	};
	// Delete…: a shelf, or some files of one, goes to Recently Deleted, from where Undo brings it back; what is there already goes for good.
	const remove = async () => {
		const chosen = targets(); if (!chosen.length) return;
		const next = neighbour(chosen), moved = chosen.filter(item => !item.shelf.deleted);
		const result = await change('shelfDelete', { items: chosen.map(item => ({ id: item.shelf.id, ...isWhole(item) ? {} : { paths: item.files.map(file => file.path) } })) }, 'The shelf could not be deleted');
		// The deleted shelf may still be there, below Recently Deleted; one more Delete must not take it for good.
		if (!result) return; tree.select(next); draw();
		if (!moved.length || !result.back?.length) return;
		const whole = moved.filter(isWhole), files = moved.filter(item => !isWhole(item)).reduce((sum, item) => sum + item.files.length, 0), { back } = result;
		const text = [...files ? [files === 1 ? 'One file' : `${files} files`] : [], ...whole.length === 1 ? [`Shelf '${whole[0].shelf.message}'`] : whole.length ? [`${whole.length} shelves`] : []].join(' and ');
		host.notify('info', `${text} deleted from the Shelf tab`, undefined, [{ title: 'Undo', run: () => void change('shelfUndo', { back }, 'Undo failed') }]);
	};
	const restore = async () => {
		const ids = targets().filter(item => item.shelf.deleted).map(item => item.shelf.id); if (!ids.length || !await change('shelfRestore', { ids }, 'The shelf could not be restored')) return;
		tree.select(`shelf:${ids[0]}`); draw();
	};
	const rename = async () => {
		const [found, other] = targets(); if (!found || other) return;
		const key = `shelf:${found.shelf.id}`; tree.select(key); const message = await tree.edit(key); if (message) await change('shelfRename', { id: found.shelf.id, message }, 'The shelf could not be renamed');
	};
	const fail = (title: string) => (failure: unknown) => host.notify('error', title, (failure as Error).message);
	// The first chosen file, with the others behind it: Compare Next File goes on through them.
	const showDiff = (tab = false, local = false) => { const found = target(), request = found && gitThrough(found.files, found.shelf.files, file => ({ id: found.shelf.id, path: file.path, local })); if (request) void ask('shelfDiff', { ...request, tab }).catch(fail('The file could not be compared')); };
	const unshelve = async (silently: boolean) => {
		const found = target(); if (!found) return;
		const remove = await settings.remove().catch(() => false);
		const choice = silently ? { paths: found.files.map(file => file.path), remove, list: undefined } : await showGitUnshelve(host, found.shelf, { lists: settings.lists(), module: settings.module(), picked: found.files.length === found.shelf.files.length ? [] : found.files.map(file => file.path), remove,
			diff: file => void ask('shelfDiff', { id: found.shelf.id, path: file.path }).catch(fail('The file could not be compared')) });
		if (!choice) return;
		if (!silently && choice.remove !== remove) await settings.remove(choice.remove).catch(() => undefined);
		try { await ask('unshelve', { id: found.shelf.id, paths: choice.paths, remove: choice.remove, ...choice.list ? { list: gitListTarget(choice.list) } : {} }); } catch (failure) { fail('Unshelve failed')(failure); }
		await settings.done();
	};
	const copyPatch = async () => { const found = target(); if (!found) return; try { host.copy(await ask<string>('shelfPatch', { id: found.shelf.id, paths: found.files.length === found.shelf.files.length ? undefined : found.files.map(file => file.path) })); } catch (failure) { fail('The patch could not be made')(failure); } };
	// Create Patch…: Patch File Settings, then the patch of the chosen files of the shelf in a file, or in the clipboard.
	const createPatch = async () => {
		const found = target(); if (!found) return;
		const root = settings.root().replace(/\//g, '\\'), choice = await showGitPatch(host, { file: `${root}\\${gitPatchName(found.shelf.message)}`, base: root });
		if (!choice) return;
		const details = { id: found.shelf.id, paths: found.files.length === found.shelf.files.length ? undefined : found.files.map(file => file.path), reverse: choice.reverse };
		try {
			if (choice.clipboard) { host.copy(await ask<string>('shelfPatchFile', details)); host.notify('info', 'The patch is in the clipboard'); return; }
			await ask('shelfPatchFile', { ...details, file: choice.file }); await gitPatchMade(host, settings.repo(), choice.file);
		} catch (failure) { fail('The patch could not be created')(failure); }
	};
	// Import Patches…: a patch file becomes a shelf named by the file.
	const importPatches = async () => {
		const file = await host.run('rocketbrain.desktop.pickPath', { open: settings.root(), title: 'Import Patches' }) as string | undefined;
		if (!file) return;
		try { const made = await ask<{ id: string }>('patchShelf', { file }); await settings.done(); tree.select(`shelf:${made.id}`); draw(); } catch (failure) { fail('The patch could not be imported')(failure); }
	};
	const menu = (point: { x: number; y: number }) => {
		const found = target(); if (!found) return;
		const row = (title: string, run?: () => void, key?: string): RecordedMenuEntry => ({ title, ...run ? { run } : {}, ...key ? { key } : {} }), chosen = targets();
		host.menu(point, 'Shelf', [row('Unshelve…', () => void unshelve(false), 'Ctrl+Shift+U'), row('Restore', chosen.every(item => item.shelf.deleted) ? () => void restore() : undefined), row('Show Diff', () => showDiff(), 'Ctrl+D'), row('Show Diff in a New Tab', () => showDiff(true)),
			row('Compare with Local', () => showDiff(false, true)), row('Create Patch…', () => void createPatch()), row('Copy as Patch to Clipboard', () => void copyPatch()), row('Import Patches…', () => void importPatches()), '-', row('Rename…', chosen.length === 1 ? () => void rename() : undefined, 'F2'), row('Delete…', () => void remove(), 'Delete')]);
	};
	const group = (name: 'shelfDirectory' | 'shelfModule' | 'shelfApplied') => { settings.option(name, !saved(name)); draw(); };
	const ready = () => { silent.disabled = !target(); };
	const tree = createGitTree(document, { label: 'Shelves', many: true, closed, menu: (_rows, point) => menu(point), select: () => ready(),
		open: row => { if ((row.data as { file?: GitFile } | undefined)?.file) showDiff(); },
		key: event => {
			const key = event.key.toLowerCase(), plain = !event.altKey && !event.metaKey;
			if (key === 'u' && event.ctrlKey && event.shiftKey && plain) { void unshelve(false); return true; }
			if (event.code === 'KeyU' && event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey) { void unshelve(true); return true; }
			if (key === 'd' && event.ctrlKey && !event.shiftKey && plain) { showDiff(); return true; }
			if ((event.key === 'Delete' || event.key === 'F2') && !event.ctrlKey && !event.shiftKey && plain) { if (event.key === 'F2') void rename(); else void remove(); return true; }
			if (event.ctrlKey && event.altKey && !event.shiftKey && (event.code === 'KeyP' || event.code === 'KeyM' && host.mode() === 'java')) { group(event.code === 'KeyP' ? 'shelfDirectory' : 'shelfModule'); return true; }
			return false;
		} });
	const silent = gitButton(document, 'export', 'Unshelve Silently', () => void unshelve(true));
	tools.append(silent, gitButton(document, 'eye', 'View Options', button => {
		const box = button.getBoundingClientRect(), flag = (title: string, name: 'shelfDirectory' | 'shelfModule' | 'shelfApplied', key?: string) => ({ title, ...key ? { key } : {}, checked: saved(name), stay: true, run: () => group(name) });
		host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Group By' }, flag('Directory', 'shelfDirectory', 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [flag('Module', 'shelfModule', 'Ctrl+Alt+M')] : [], { caption: 'Show' }, flag('Already Unshelved', 'shelfApplied')]);
	}), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
	const draw = () => { tree.show(top()); ready(); };
	const list = gitPart(document, 'div', 'rb-gitc-shelf-list'); list.append(tree.node); node.append(tools, list);
	return {
		node,
		show(found: GitShelf[]) { const first = !shelves.length; shelves = found; draw(); if (first && found.length && !tree.picked().length) tree.select(`shelf:${found.find(isListed)?.id}`); draw(); },
		// After Shelve Changes the new shelf is the chosen row.
		choose(id: string) { tree.select(`shelf:${id}`); draw(); },
		focus() { tree.node.focus(); },
	};
}
// END ROCKETBRAIN GIT SHELF
