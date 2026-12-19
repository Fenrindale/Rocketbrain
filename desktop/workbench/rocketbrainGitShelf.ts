import { createGitTree, gitButton, gitChoice, gitCount, gitDialog, gitField, gitFileRows, gitInput, gitPart, gitRollbackCount } from './rocketbrainGitDialogs.js';
import type { GitFile, GitTreeRow } from './rocketbrainGitDialogs.js';
import type { GitWindowHost } from './rocketbrainGitMenus.js';
import type { HistoryDiff, HistorySide } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT SHELF
// The shelf of IntelliJ IDEA 2026.3 (docs/desktop-03800-git-shelf.md): the Shelve Changes window, the Shelf tab of the Commit tool
// window and the Unshelve Changes window. The extension keeps the shelves in the Git folder of the repository (src/vcs/git-shelf.js).

export interface GitShelf { id: string; message: string; date: number; files: GitFile[]; recycled: boolean }
type GitShelfAsk = <T>(op: string, details?: object) => Promise<T>;
const shelfName = (file: string) => file.split('/').at(-1)!;
const shelfStatus: Record<string, string> = { M: 'Modified', T: 'Modified', A: 'Added', C: 'Added', D: 'Deleted', R: 'Renamed' };
const shelfAll = (row: GitTreeRow): GitTreeRow[] => [row, ...(row.rows ?? []).flatMap(shelfAll)];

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
	const apply = () => { side.setAttribute('aria-pressed', String(columns === 2)); single.setAttribute('aria-pressed', String(columns === 1)); diff.options({ columns, folded: false, trim: false, blanks: false, numbers: true, guides: false, wrap: false }); diff.layout(); };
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
export function showGitShelve(host: GitWindowHost, ask: GitShelfAsk, request: { files: GitFile[]; only?: readonly string[]; module?: string; messages: readonly string[];
	refresh(): Promise<GitFile[]>; diff(file: GitFile): void }): Promise<{ files: GitFile[]; message: string } | undefined> {
	const document = host.root.ownerDocument;
	let files = request.files.filter(file => file.status !== '?' && file.status !== '!'), part: ReturnType<typeof shelfDiffPart> | undefined;
	return gitDialog<{ files: GitFile[]; message: string }>(host, { title: 'Shelve Changes', width: 1124, height: 700, ok: 'Shelve Changes', help: true }, (body, frame) => {
		const message = gitPart(document, 'textarea', 'rb-gitd-shelve-message'), count = gitPart(document, 'div', 'rb-gitd-shelve-count');
		const ready = () => { const chosen = checks.files(); count.textContent = gitRollbackCount(chosen); frame.accept.disabled = !chosen.length || !message.value.trim(); };
		const checks = shelfChecks(document, 'Changes', file => request.diff(file), () => { ready(); part?.show(); });
		const draw = (checked: (file: GitFile) => boolean) => checks.show(gitFileRows(files, { module: request.module, directory: true }), checked);
		const tools = gitPart(document, 'div', 'rb-gitd-tools'), group = gitButton(document, 'eye', 'Group By', () => {}), rollback = gitButton(document, 'discard', 'Rollback…', () => {});
		group.disabled = rollback.disabled = true;
		const list = gitPart(document, 'select', 'rb-gitd-shelve-list') as HTMLSelectElement, listLabel = gitPart(document, 'label', 'rb-gitd-shelve-list-label', 'Changelist:');
		list.append(Object.assign(gitPart(document, 'option'), { value: 'Changes', textContent: 'Changes' })); list.disabled = true; list.id = 'rb-gitd-shelve-list'; listLabel.htmlFor = list.id;
		tools.append(gitButton(document, 'diff', 'Show Diff', () => { const [file] = checks.picked().length ? checks.picked() : checks.all(); if (file) request.diff(file); }), rollback,
			gitButton(document, 'refresh', 'Refresh', () => void request.refresh().then(found => { const kept = new Set(checks.files().map(file => file.path)); files = found.filter(file => file.status !== '?' && file.status !== '!'); draw(file => kept.has(file.path)); ready(); part?.show(); })),
			group, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => checks.tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => checks.tree.setAll(false)), listLabel, list);
		const box = gitPart(document, 'div', 'rb-gitd-shelve-tree'); box.append(tools, checks.tree.node);
		// Commit Message History: the messages of the commits made in the Commit tool window, the newest first.
		const title = gitPart(document, 'div', 'rb-gitd-shelve-title'), history = gitButton(document, 'history', 'Commit Message History', button => {
			const place = button.getBoundingClientRect();
			host.menu({ x: place.left, y: place.bottom + 2 }, 'Commit Message History', request.messages.map(text => ({ title: text.trim().split(/\r?\n/)[0], run: () => { message.value = text; ready(); message.focus(); } })));
		});
		history.disabled = !request.messages.length;
		title.append(gitPart(document, 'span', '', 'Commit Message'), gitPart(document, 'span', 'rb-gitc-options-rule'), history);
		message.spellcheck = false; message.setAttribute('aria-label', 'Commit Message'); message.addEventListener('input', ready);
		part = shelfDiffPart(host, ask, () => checks.files().length ? checks.files() : checks.all(), () => checks.picked()[0] ?? checks.files()[0]);
		checks.tree.node.addEventListener('click', () => part?.show()); checks.tree.node.addEventListener('keyup', () => part?.show());
		body.classList.add('rb-gitd-shelve'); body.append(box, count, title, message, part.node);
		const only = request.only ? new Set(request.only) : undefined;
		draw(file => !only || only.has(file.path) || !!file.previous && only.has(file.previous)); ready(); part.show();
		return { focus: message, read: () => { const chosen = checks.files(); part?.dispose(); return chosen.length && message.value.trim() ? { files: chosen, message: message.value.trim() } : undefined; },
			leave: async () => { part?.dispose(); return true; } };
	});
}

// Unshelve Changes: the files of the shelf with boxes, the changelist they go to (Rocketbrain has the one list "Changes"), the
// comment of the shelf, and whether the files brought back leave the shelf.
export function showGitUnshelve(host: GitWindowHost, shelf: GitShelf, request: { module?: string; picked: readonly string[]; remove: boolean; diff(file: GitFile): void }): Promise<{ paths: string[]; remove: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ paths: string[]; remove: boolean }>(host, { title: 'Unshelve Changes', width: 1180, height: 622, ok: 'Unshelve Changes', help: true }, (body, frame) => {
		const ready = () => { frame.accept.disabled = !checks.files().length; };
		const checks = shelfChecks(document, 'Changes', file => request.diff(file), ready);
		const tools = gitPart(document, 'div', 'rb-gitd-tools'), paths = gitButton(document, 'folder-opened', 'Change Directory Paths', () => {}), group = gitButton(document, 'eye', 'Group By', () => {});
		paths.disabled = group.disabled = true;
		tools.append(gitButton(document, 'diff', 'Show Difference', () => { const [file] = checks.picked().length ? checks.picked() : checks.all(); if (file) request.diff(file); }), paths, group,
			gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => checks.tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => checks.tree.setAll(false)));
		const box = gitPart(document, 'div', 'rb-gitd-shelve-tree rb-gitd-unshelve-tree'); box.append(tools, checks.tree.node);
		const name = gitInput(document, 'Changes'), comment = gitPart(document, 'textarea', 'rb-gitd-unshelve-comment'), active = gitChoice(document, 'checkbox', 'Set active', false);
		name.disabled = true; comment.value = shelf.message; comment.readOnly = true; comment.setAttribute('aria-label', 'Comment:'); active.input.disabled = true;
		const remove = gitChoice(document, 'checkbox', 'Remove successfully applied files from the shelf', request.remove);
		remove.row.classList.add('rb-gitd-unshelve-remove'); frame.footer.insertBefore(remove.row, frame.accept);
		body.classList.add('rb-gitd-unshelve'); body.append(box, gitField(document, 'Name:', name), gitField(document, 'Comment:', comment), active.row);
		const rows = gitFileRows(shelf.files, { module: request.module, directory: true }).map(function mark(row): GitTreeRow { return row.rows ? { ...row, rows: row.rows.map(mark) } : { ...row, detail: row.detail ?? shelfStatus[(row.data as GitFile).status] }; });
		const picked = new Set(request.picked); checks.show(rows, file => !picked.size || picked.has(file.path)); ready();
		return { focus: checks.tree.node, read: () => { const chosen = checks.files(); return chosen.length ? { paths: chosen.map(file => file.path), remove: remove.input.checked } : undefined; } };
	});
}

// The Shelf tab: the shelves, newest first, with their files, and Recently Deleted for the ones all of whose files went back.
// The options of the Shelf tab stay with the options of the Git tool window; remove is the box of Unshelve Changes and of
// Settings | Version Control | Shelf, which are one setting.
export function createGitShelfPane(host: GitWindowHost, request: GitShelfAsk, settings: { module(): string | undefined; option(name: string, value?: unknown): unknown;
	when(date: number): string; remove(value?: boolean): Promise<boolean>; done(): Promise<void> }) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitc-shelf'), tools = gitPart(document, 'div', 'rb-gitw-tools rb-gitc-shelf-tools');
	let shelves: GitShelf[] = [];
	const closed = new Set<string>(), seen = new Set<string>();
	const ask: GitShelfAsk = (op, details) => Promise.resolve().then(() => request(op, details));
	const saved = (name: string) => settings.option(name) === true;
	const shelfRow = (shelf: GitShelf): GitTreeRow => ({ key: `shelf:${shelf.id}`, text: shelf.message, detail: `${gitCount(shelf.files.length, 'file')}, ${settings.when(shelf.date)}`, icon: 'archive', data: shelf, className: 'rb-gitc-shelf-row',
		rows: gitFileRows(shelf.files, { id: `shelf:${shelf.id}:`, directory: saved('shelfDirectory'), module: saved('shelfModule') && host.mode() === 'java' ? settings.module() : undefined })
			.map(function own(row): GitTreeRow { return { ...row, ...row.rows ? { rows: row.rows.map(own) } : { data: { shelf, file: row.data } } }; }) });
	const top = (): GitTreeRow[] => {
		const live = shelves.filter(shelf => !shelf.recycled), gone = shelves.filter(shelf => shelf.recycled);
		// A shelf starts closed, as the original's does.
		for (const shelf of shelves) if (!seen.has(shelf.id)) { seen.add(shelf.id); closed.add(`shelf:${shelf.id}`); }
		return [...live.map(shelfRow), { key: 'recycled', text: 'Recently Deleted', className: 'rb-gitc-shelf-recycled', ...gone.length ? { rows: gone.map(shelfRow) } : {} }];
	};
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
	const fail = (title: string) => (failure: unknown) => host.notify('error', title, (failure as Error).message);
	// The diff of the first chosen file; Rocketbrain shows one file in a diff editor, where the original goes through all of them.
	const showDiff = (tab = false, local = false) => { const found = target(); if (found?.files[0]) void ask('shelfDiff', { id: found.shelf.id, path: found.files[0].path, tab, local }).catch(fail('The file could not be compared')); };
	const unshelve = async (silently: boolean) => {
		const found = target(); if (!found || found.shelf.recycled) return;
		const remove = await settings.remove().catch(() => false);
		const choice = silently ? { paths: found.files.map(file => file.path), remove } : await showGitUnshelve(host, found.shelf, { module: settings.module(), picked: found.files.length === found.shelf.files.length ? [] : found.files.map(file => file.path), remove,
			diff: file => void ask('shelfDiff', { id: found.shelf.id, path: file.path }).catch(fail('The file could not be compared')) });
		if (!choice) return;
		if (!silently && choice.remove !== remove) await settings.remove(choice.remove).catch(() => undefined);
		try { await ask('unshelve', { id: found.shelf.id, paths: choice.paths, remove: choice.remove }); } catch (failure) { fail('Unshelve failed')(failure); }
		await settings.done();
	};
	const copyPatch = async () => { const found = target(); if (!found) return; try { host.copy(await ask<string>('shelfPatch', { id: found.shelf.id, paths: found.files.length === found.shelf.files.length ? undefined : found.files.map(file => file.path) })); } catch (failure) { fail('The patch could not be made')(failure); } };
	const menu = (point: { x: number; y: number }) => {
		const found = target(); if (!found) return;
		const row = (title: string, run?: () => void, key?: string): RecordedMenuEntry => ({ title, ...run ? { run } : {}, ...key ? { key } : {} }), live = !found.shelf.recycled;
		host.menu(point, 'Shelf', [row('Unshelve…', live ? () => void unshelve(false) : undefined, 'Ctrl+Shift+U'), row('Restore'), row('Show Diff', () => showDiff(), 'Ctrl+D'), row('Show Diff in a New Tab', () => showDiff(true)),
			row('Compare with Local', () => showDiff(false, true)), row('Create Patch…'), row('Copy as Patch to Clipboard', () => void copyPatch()), row('Import Patches…'), '-', row('Rename…', undefined, 'F2'), row('Delete…', undefined, 'Delete')]);
	};
	const group = (name: 'shelfDirectory' | 'shelfModule') => { settings.option(name, !saved(name)); draw(); };
	const ready = () => { const found = target(); silent.disabled = !found || found.shelf.recycled; };
	const tree = createGitTree(document, { label: 'Shelves', many: true, closed, menu: (_rows, point) => menu(point), select: () => ready(),
		open: row => { if ((row.data as { file?: GitFile } | undefined)?.file) showDiff(); },
		key: event => {
			const key = event.key.toLowerCase(), plain = !event.altKey && !event.metaKey;
			if (key === 'u' && event.ctrlKey && event.shiftKey && plain) { void unshelve(false); return true; }
			if (key === 'd' && event.ctrlKey && !event.shiftKey && plain) { showDiff(); return true; }
			if (event.ctrlKey && event.altKey && !event.shiftKey && (event.code === 'KeyP' || event.code === 'KeyM' && host.mode() === 'java')) { group(event.code === 'KeyP' ? 'shelfDirectory' : 'shelfModule'); return true; }
			return false;
		} });
	const silent = gitButton(document, 'export', 'Unshelve Silently', () => void unshelve(true));
	tools.append(silent, gitButton(document, 'eye', 'View Options', button => {
		const box = button.getBoundingClientRect(), flag = (title: string, name: 'shelfDirectory' | 'shelfModule', key: string) => ({ title, key, checked: saved(name), stay: true, run: () => group(name) });
		host.menu({ x: box.left, y: box.bottom + 2 }, 'View Options', [{ caption: 'Group By' }, flag('Directory', 'shelfDirectory', 'Ctrl+Alt+P'), ...host.mode() === 'java' ? [flag('Module', 'shelfModule', 'Ctrl+Alt+M')] : [], { caption: 'Show' }, { title: 'Already Unshelved', checked: false }]);
	}), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
	const draw = () => { tree.show(top()); ready(); };
	const list = gitPart(document, 'div', 'rb-gitc-shelf-list'); list.append(tree.node); node.append(tools, list);
	return {
		node,
		show(found: GitShelf[]) { const first = !shelves.length; shelves = found; draw(); if (first && found.length && !tree.picked().length) tree.select(`shelf:${found.find(shelf => !shelf.recycled)?.id ?? found[0].id}`); draw(); },
		// After Shelve Changes the new shelf is the chosen row.
		choose(id: string) { tree.select(`shelf:${id}`); draw(); },
		focus() { tree.node.focus(); },
	};
}
// END ROCKETBRAIN GIT SHELF
