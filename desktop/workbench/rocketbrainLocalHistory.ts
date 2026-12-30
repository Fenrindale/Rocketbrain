import { createGitTree, gitButton, gitDialog, gitField, gitInput, gitPart, showGitConfirm, showGitPatch } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import type { DiffIgnore, DiffWords } from './rocketbrainDiffRules.js';

// BEGIN ROCKETBRAIN LOCAL HISTORY
// The Local History windows, laid out as IntelliJ IDEA 2026.3 shows them: the changes at the left, newest first, below them the files of
// a folder, and at the right the difference. Each stands in a window of its own. The extension keeps the history (src/local-history-vscode.js).

export interface HistoryRow { id: string; time: number; name: string; kind?: string; system?: boolean }
export interface HistoryChange { file: string; was?: string; kind: 'create' | 'modify' | 'delete' | 'rename'; before?: string | null; after?: string | null }
export interface HistorySide { state: 'none' | 'lost' | 'binary' | 'text'; text?: string; name?: string; uri?: string; from?: number; part?: boolean }
export interface LocalHistoryRequest { id: string; title: string; name: string; folder: boolean; uri: string; project: string; base: string }
export type HistoryAsk = <T>(action: string, request?: Record<string, unknown>) => Promise<T & { error?: string }>;
export interface HistoryDiffOptions { columns: 1 | 2; folded: boolean; ignore: DiffIgnore; words: DiffWords; blanks: boolean; numbers: boolean; guides: boolean; wrap: boolean }
/** The view of the difference, which the workbench makes of its own diff editor. */
export interface HistoryDiff {
	show(left: HistorySide, right: HistorySide): Promise<void>;
	clear(): void; layout(): void; options(value: HistoryDiffOptions): void;
	step(by: 1 | -1): void; count(): number | undefined; line(): number; find(text: string): void; focus(): void; dispose(): void;
}
export interface HistoryWindow { readonly root: HTMLElement; focus(): void; close(): void; readonly closed: Promise<void> }
export interface LocalHistoryHost {
	open(title: string, size: { width: number; height: number }): Promise<HistoryWindow>;
	diff(container: HTMLElement, changed: () => void): HistoryDiff;
	dialogs(root: HTMLElement): GitDialogHost;
	jump(uri: string, line: number): Promise<void>;
}

const rowHeight = 46, shownAtOnce = 200;
const rowIcons: Record<string, string> = { merge: 'git-merge', 'cherry-pick': 'git-commit', revert: 'discard' };
const changeColors: Record<HistoryChange['kind'], string> = { create: 'var(--vscode-gitDecoration-addedResourceForeground)', modify: 'var(--vscode-gitDecoration-modifiedResourceForeground)', delete: 'var(--vscode-gitDecoration-deletedResourceForeground)', rename: 'var(--vscode-gitDecoration-modifiedResourceForeground)' };
const filesWord = (count: number) => `${count} file${count === 1 ? '' : 's'}`;
const baseName = (file: string) => file.slice(file.lastIndexOf('/') + 1);
// The words of earlier searches and what was chosen in the menus stay while the IDE runs.
const searches: { file: string[]; folder: string[] } = { file: [], folder: [] };
const view = { system: true, directories: true, next: false, options: { columns: 2, folded: false, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false } as HistoryDiffOptions };
/** The Settings menu (gear) of a history window's difference. History for Selection of Git shows Align Changes without its mark. */
export function historySettingRows(view: { options: HistoryDiffOptions }, apply: () => void, align = true, separate?: () => void): RecordedMenuEntry[] {
	const { options: set } = view, sides: RecordedMenuEntry[] = set.columns === 2 ? [{ title: 'Align Changes In Side-by-Side Diff', checked: align }, { title: 'Synchronize Scrolling', checked: true }] : [], apart: RecordedMenuEntry[] = separate ? [{ title: 'Show Diff in Separate Window', run: separate }] : [];
	const change = (value: Partial<HistoryDiffOptions>) => () => { Object.assign(set, value); apply(); }, ignore = (ignore: DiffIgnore) => ({ checked: set.ignore === ignore, run: change({ ignore }) }), mark = (words: DiffWords) => ({ checked: set.words === words, run: change({ words }) });
	return [...sides, ...apart, ...(sides.length || apart.length ? ['-' as const] : []), { caption: 'Ignore Differences' }, { title: 'None', ...ignore('none') }, { title: 'Trim whitespaces', ...ignore('trim') }, { title: 'Ignore whitespaces', ...ignore('blanks') }, { title: 'Ignore whitespaces and empty lines', ...ignore('lines') }, { title: 'Ignore imports and formatting', ...ignore('formatting') }, '-',
		{ caption: 'Highlighting Differences' }, { title: 'Lines', ...mark('lines') }, { title: 'Words', ...mark('words') }, { title: 'Split changes', ...mark('split') }, { title: 'Characters', ...mark('characters') }, ...(set.columns === 2 ? [{ title: 'None', ...mark('none') }] : []), '-',
		{ title: 'Appearance', rows: [{ title: 'Show Whitespaces', checked: set.blanks, run: change({ blanks: !set.blanks }) }, { title: 'Show Line Numbers', checked: set.numbers, run: change({ numbers: !set.numbers }) }, { title: 'Show Indent Guides', checked: set.guides, run: change({ guides: !set.guides }) }, { title: 'Soft-Wrap', checked: set.wrap, run: change({ wrap: !set.wrap }) },
			'-', { caption: 'Breadcrumbs' }, { title: 'Top' }, { title: 'Bottom' }, { title: "Don't Show", checked: true }] }, { title: 'Help', key: 'F1' }];
}

/** The rows of the tree: the project, its folders with the ones that hold only one folder drawn together, and the files. */
export function historyTreeRows(project: string, changes: readonly HistoryChange[], directories: boolean, query = ''): GitTreeRow[] {
	const leaf = (change: HistoryChange, detail?: string): GitTreeRow => {
		const name = baseName(change.file), at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
		return { key: change.file, text: name, file: change.file, color: changeColors[change.kind], data: change, ...(detail === undefined ? change.was !== undefined ? { detail: `from ${change.was}` } : {} : { detail }),
			...(at < 0 ? {} : { pieces: [{ text: name.slice(0, at) }, { text: name.slice(at, at + query.length), className: 'rb-lh-found' }, { text: name.slice(at + query.length) }] }) };
	};
	if (!changes.length) return [];
	if (!directories) return [{ key: '/', text: project, icon: 'project', detail: filesWord(changes.length), rows: changes.map(change => leaf(change, change.file.slice(0, Math.max(0, change.file.lastIndexOf('/'))))) }];
	interface Folder { name: string; folders: Map<string, Folder>; files: HistoryChange[] }
	const top: Folder = { name: '', folders: new Map(), files: [] };
	for (const change of changes) {
		let place = top;
		for (const part of change.file.split('/').slice(0, -1)) { if (!place.folders.has(part)) place.folders.set(part, { name: part, folders: new Map(), files: [] }); place = place.folders.get(part)!; }
		place.files.push(change);
	}
	const count = (folder: Folder): number => folder.files.length + [...folder.folders.values()].reduce((sum, one) => sum + count(one), 0);
	const rows = (folder: Folder, path: string): GitTreeRow[] => [...[...folder.folders.values()].map(one => {
		let name = one.name, last = one;
		while (!last.files.length && last.folders.size === 1) { last = [...last.folders.values()][0]; name += `\\${last.name}`; }
		const at = `${path}${name.replace(/\\/gu, '/')}/`;
		return { key: at, text: name, icon: 'folder', detail: filesWord(count(last)), rows: rows(last, at) };
	}), ...folder.files.map(change => leaf(change))];
	return [{ key: '/', text: project, icon: 'project', detail: filesWord(changes.length), rows: rows(top, '/') }];
}
const changesOf = (rows: readonly GitTreeRow[]): HistoryChange[] => rows.flatMap(row => row.rows ? changesOf(row.rows) : [row.data as HistoryChange]);

export async function showLocalHistory(host: LocalHistoryHost, request: LocalHistoryRequest, ask: HistoryAsk): Promise<void> {
	const frame = await host.open(request.title, { width: 1200, height: 792 }), document = frame.root.ownerDocument, { folder } = request;
	const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }), date = (row: HistoryRow) => when.format(row.time);
	const root = gitPart(document, 'section', `rb-lh${folder ? ' rb-lh-folder' : ''}`), left = gitPart(document, 'div', 'rb-lh-left'), right = gitPart(document, 'div', 'rb-lh-right');
	root.setAttribute('aria-label', request.title);
	const dialogs = host.dialogs(root), remembered = folder ? searches.folder : searches.file;
	let all: HistoryRow[] = [], rows: HistoryRow[] = [], chosen = new Set<string>(), lead = 0, anchor = 0, drawn = shownAtOnce, changes: HistoryChange[] = [], asked = 0, shownChange: HistoryChange | undefined, rightUri: string | undefined, over = false;

	const menuAt = (button: HTMLElement, label: string, entries: RecordedMenuEntry[]) => { const { left: x, bottom: y } = button.getBoundingClientRect(); dialogs.menu({ x, y }, label, entries); };
	const tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run);
	const bar = () => gitPart(document, 'span', 'rb-gitw-bar');

	// ---- The list ----
	const words: HTMLInputElement | HTMLTextAreaElement = folder ? gitInput(document) : gitPart(document, 'textarea', 'rb-dialog-input'); words.classList.add('rb-lh-search');
	words.placeholder = folder ? 'Search by file name' : 'Search'; words.setAttribute('aria-label', words.placeholder); words.spellcheck = false; if ('rows' in words) words.rows = 1;
	const history = tool('search', 'Search History', () => menuAt(history, 'Search History', remembered.map(text => ({ title: text, run: () => { words.value = text; void load(); } }))));
	const clear = tool('close', 'Clear', () => { words.value = ''; words.focus(); void load(); }), lineBreak = tool('word-wrap', 'New Line', () => { words.setRangeText('\n', words.selectionStart ?? 0, words.selectionEnd ?? 0, 'end'); words.focus(); typed(); });
	const revert = tool('discard', 'Revert Selected and Later Changes', () => void revertAll()), patch = tool('diff', 'Create Patch…', () => void createPatch());
	const options = tool('eye', 'View Options', () => menuAt(options, 'View Options', [{ title: 'Show System Events', checked: view.system, run: () => { view.system = !view.system; filter(); } }]));
	const field = gitPart(document, 'div', 'rb-lh-field'); field.append(history, words, clear, ...(folder ? [] : [lineBreak]));
	const top = gitPart(document, 'div', 'rb-lh-top'); top.append(field, revert, patch, options);
	const list = gitPart(document, 'div', 'rb-lh-list'); list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Activity History'); list.setAttribute('aria-multiselectable', 'true');
	const line = (row: HistoryRow, index: number) => {
		const item = gitPart(document, 'div', 'rb-lh-row'), name = gitPart(document, 'div', 'rb-lh-name', row.name);
		if (row.kind && rowIcons[row.kind]) name.prepend(gitPart(document, 'span', `codicon codicon-${rowIcons[row.kind]}`));
		item.dataset.index = String(index); item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(chosen.has(row.id))); item.title = row.name;
		item.append(name, gitPart(document, 'div', 'rb-lh-date', date(row)));
		return item;
	};
	const draw = () => {
		const at = list.scrollTop;
		list.replaceChildren(...rows.slice(0, drawn).map(line));
		if (!rows.length) list.append(gitPart(document, 'div', 'rb-gitw-empty', words.value ? 'Nothing found' : 'No changes yet'));
		list.scrollTop = at;
	};
	const mark = () => { for (const item of list.querySelectorAll<HTMLElement>('.rb-lh-row')) item.setAttribute('aria-selected', String(chosen.has(rows[Number(item.dataset.index)]?.id))); };
	const reveal = (index: number) => { if (index >= drawn) { drawn = index + shownAtOnce; draw(); } list.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' }); };
	const choose = (index: number, { many = false, one = false } = {}) => {
		if (!rows.length) return;
		lead = Math.max(0, Math.min(rows.length - 1, index));
		if (many) { const [from, to] = [Math.min(anchor, lead), Math.max(anchor, lead)]; chosen = new Set(rows.slice(from, to + 1).map(({ id }) => id)); }
		else if (one) { anchor = lead; const { id } = rows[lead]; if (!chosen.delete(id)) chosen.add(id); }
		else { anchor = lead; chosen = new Set([rows[lead].id]); }
		mark(); reveal(lead); void compare();
	};
	list.addEventListener('scroll', () => { if (drawn < rows.length && list.scrollTop + list.clientHeight > list.scrollHeight - rowHeight * 10) { drawn += shownAtOnce; draw(); } });
	const indexAt = (event: MouseEvent) => { const item = (event.target as HTMLElement).closest<HTMLElement>('.rb-lh-row'); return item ? Number(item.dataset.index) : -1; };
	list.addEventListener('mousedown', event => { const index = indexAt(event); if (index < 0 || event.button === 2 && chosen.has(rows[index].id)) return; choose(index, { many: event.shiftKey, one: event.ctrlKey }); });
	list.addEventListener('contextmenu', event => {
		event.preventDefault(); if (indexAt(event) < 0) return;
		dialogs.menu({ x: event.clientX, y: event.clientY }, 'Local History', [{ title: 'Revert Selected and Later Changes', ...(revert.disabled ? {} : { run: () => void revertAll() }) }, { title: 'Create Patch…', ...(patch.disabled ? {} : { run: () => void createPatch() }) },
			{ title: 'Show Diff', key: 'Ctrl+D', ...(folder && changes.length ? { run: () => diff.focus() } : {}) }]);
	});
	list.addEventListener('keydown', event => {
		const page = Math.max(1, Math.floor(list.clientHeight / rowHeight) - 1), to = { ArrowDown: lead + 1, ArrowUp: lead - 1, PageDown: lead + page, PageUp: lead - page, Home: 0, End: rows.length - 1 }[event.key];
		if (event.key.toLowerCase() === 'a' && event.ctrlKey) { anchor = 0; choose(rows.length - 1, { many: true }); } else if (to !== undefined && !event.altKey) choose(to, { many: event.shiftKey }); else return;
		event.preventDefault(); event.stopPropagation();
	});
	// The chosen rows, newest first. The oldest of them says where the left side stands.
	const picked = () => rows.filter(({ id }) => chosen.has(id));
	const filter = () => {
		rows = view.system ? all : all.filter(({ system }) => !system);
		chosen = new Set(rows.filter(({ id }) => chosen.has(id)).map(({ id }) => id)); drawn = Math.max(shownAtOnce, drawn);
		if (!chosen.size && rows.length) { chosen.add(rows[0].id); lead = anchor = 0; } else lead = anchor = Math.max(0, rows.findIndex(({ id }) => chosen.has(id)));
		draw(); reveal(lead); void compare();
	};
	let loading = 0;
	const load = async () => {
		const turn = ++loading, text = words.value;
		clear.hidden = !text;
		const answer = await ask<{ rows: HistoryRow[] }>('rows', text ? folder ? { names: text } : { text } : {});
		if (over || turn !== loading) return;
		if (answer.error) { message(answer.error); return; }
		all = answer.rows; filter();
	};
	let wait: ReturnType<typeof setTimeout> | undefined;
	const typed = () => { clear.hidden = !words.value; clearTimeout(wait); wait = setTimeout(() => void load(), 250); };
	const remember = () => { const text = words.value.trim(); if (text) remembered.splice(0, remembered.length, ...[text, ...remembered.filter(one => one !== text)].slice(0, 20)); };
	words.addEventListener('input', typed); words.addEventListener('change', remember);
	words.addEventListener('keydown', event => {
		const key = (event as KeyboardEvent).key;
		if (key === 'Enter' && !(event as KeyboardEvent).shiftKey) { event.preventDefault(); remember(); list.focus(); } else if (key === 'ArrowDown' && !words.value.includes('\n')) { event.preventDefault(); list.focus(); choose(lead + 1); }
	});

	// ---- The files of a folder ----
	const tree = createGitTree(document, { label: 'Changes', many: true, empty: 'No changes detected',
		select: (list, user) => { checkFiles(); const [one] = list; if (user && one && !one.rows) void showFile(one.data as HistoryChange); },
		open: row => { if (!row.rows) diff.focus(); },
		menu: (_rows, point) => dialogs.menu(point, 'Changes', [{ title: 'Show Diff', key: 'Ctrl+D', ...(chosenFiles().length ? { run: () => { const [one] = chosenFiles(); void showFile(one).then(() => diff.focus()); } } : {}) }, { title: 'Show Diff in a New Tab' },
			{ title: 'Revert Selection', ...(chosenFiles().length ? { run: () => void revertAll(chosenFiles()) } : {}) }])
	});
	const chosenFiles = () => [...new Set(changesOf(tree.picked()))];
	const showDiff = tool('compare-changes', 'Show Diff', () => { const [one] = chosenFiles(); if (one) void showFile(one).then(() => diff.focus()); }), revertFiles = tool('discard', 'Revert Selection', () => void revertAll(chosenFiles()));
	const group = tool('eye', 'Group By', () => menuAt(group, 'Group By', [{ caption: 'Group By' }, { title: 'Directory', key: 'Ctrl+Alt+P', checked: view.directories, run: () => { view.directories = !view.directories; drawFiles(); } }, { title: 'Module', key: 'Ctrl+Alt+M', checked: false }]));
	const treeTools = gitPart(document, 'div', 'rb-gitw-tools'); treeTools.append(showDiff, revertFiles, bar(), group, gitPart(document, 'span', 'rb-gitw-fill'), tool('expand-all', 'Expand All', () => tree.setAll(true)), tool('collapse-all', 'Collapse All', () => tree.setAll(false)));
	const mode = gitPart(document, 'div', 'rb-lh-mode'), modeText = gitPart(document, 'span'), modeLink = gitPart(document, 'button', 'rb-gitd-link'); modeLink.type = 'button'; mode.append(modeText, modeLink);
	modeLink.addEventListener('click', () => { view.next = !view.next; void compare(); });
	const checkFiles = () => { const none = !chosenFiles().length; showDiff.disabled = none; revertFiles.disabled = none; };
	const drawFiles = () => {
		tree.show(historyTreeRows(request.project, changes, view.directories, words.value.trim())); checkFiles();
		mode.hidden = !changes.length || picked().length > 1; modeText.textContent = view.next ? 'Diff with the next revision.' : 'Diff with the local directory.'; modeLink.textContent = view.next ? 'Switch to diff with the local directory' : 'Switch to diff with the next revision';
	};

	// ---- The difference ----
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => diff.step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => diff.step(1)), jump = tool('edit', 'Jump to Source (F4)', () => void jumpToSource());
	const previousFile = tool('arrow-left', 'Previous File', () => stepFile(-1)), nextFile = tool('arrow-right', 'Next File', () => stepFile(1)), fileCount = gitPart(document, 'span', 'rb-lh-count');
	const fold = tool('fold', 'Collapse Unchanged Fragments', () => { view.options.folded = !view.options.folded; apply(); }), differences = gitPart(document, 'span', 'rb-lh-differences');
	const side = tool('split-horizontal', 'Side-by-side viewer', () => { view.options.columns = 2; apply(); }), single = tool('primitive-square', 'Unified viewer', () => { view.options.columns = 1; apply(); });
	const settings = tool('gear', 'Settings', () => menuAt(settings, 'Settings', settingRows()));
	const kinds = gitPart(document, 'span', 'rb-lh-kinds'); kinds.append(side, single);
	const tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'); tools.append(previous, next, bar(), jump, bar(), ...(folder ? [previousFile, fileCount, nextFile, bar()] : []), fold, gitPart(document, 'span', 'rb-gitw-fill'), differences, kinds, settings);
	const note = gitPart(document, 'div', 'rb-lh-note'), noteText = gitPart(document, 'span'), hide = gitPart(document, 'button', 'rb-gitd-link', 'Hide'); hide.type = 'button'; hide.addEventListener('click', () => { note.hidden = true; diff.layout(); });
	note.append(gitPart(document, 'span', 'codicon codicon-info'), noteText, hide); note.setAttribute('role', 'status');
	const titles = gitPart(document, 'div', 'rb-lh-titles'), title = (label: string) => { const box = gitPart(document, 'div', 'rb-lh-title'), text = gitPart(document, 'span', 'rb-lh-what'), end = gitPart(document, 'span', 'rb-lh-end'); box.setAttribute('aria-label', label); box.append(gitPart(document, 'span', 'codicon codicon-lock'), text, end); return { box, text, end }; };
	const leftTitle = title('Left side'), rightTitle = title('Right side'); titles.append(leftTitle.box, rightTitle.box);
	const content = gitPart(document, 'div', 'rb-lh-diff'), blank = gitPart(document, 'div', 'rb-gitw-empty rb-lh-blank', 'Nothing to show');
	right.append(tools, note, titles, content, blank);
	const settingRows = (): RecordedMenuEntry[] => historySettingRows(view, apply);
	let oneSided = false;
	const apply = () => {
		side.setAttribute('aria-pressed', String(view.options.columns === 2)); single.setAttribute('aria-pressed', String(view.options.columns === 1)); fold.setAttribute('aria-pressed', String(view.options.folded));
		content.classList.toggle('rb-lh-lines', view.options.words === 'lines' || view.options.words === 'none'); content.classList.toggle('rb-lh-plain', view.options.words === 'none');
		titles.classList.toggle('rb-lh-stacked', view.options.columns === 1 && !oneSided); diff.options({ ...view.options, columns: oneSided ? 1 : view.options.columns }); diff.layout();
	};
	const counted = () => {
		const count = diff.count(), any = !!count;
		differences.textContent = count === undefined || oneSided ? '' : count ? `${count} difference${count === 1 ? '' : 's'}` : 'No differences'; previous.disabled = next.disabled = !any;
	};
	const message = (text: string) => { diff.clear(); content.hidden = titles.hidden = note.hidden = true; blank.hidden = false; blank.textContent = text; differences.textContent = ''; for (const button of [previous, next, jump, fold, side, single, settings]) button.disabled = true; };
	const ending = (side: HistorySide) => side.text === undefined || !side.text.includes('\n') ? '' : /\r\n/u.test(side.text) ? 'CRLF' : 'LF';
	let showing = 0;
	const showSides = async (known?: HistoryChange) => {
		const turn = ++showing, ids = picked().map(({ id }) => id); if (!ids.length) { message(rows.length ? 'Nothing to show' : ''); return; }
		const after = ids.length > 1 || folder && view.next, answer = await ask<{ left: HistorySide; right: HistorySide }>('sides', { ids, next: after, ...(known ? { known: true, ...known } : {}) });
		if (over || turn !== showing) return;
		if (answer.error) { message(answer.error); return; }
		const { left: old, right: now } = answer, list = picked(), oldest = list.at(-1)!, newest = list[0]; rightUri = now.uri;
		const trouble = old.state === 'lost' || now.state === 'lost' ? 'This file was too large to be kept.' : old.state === 'binary' || now.state === 'binary' ? 'The contents of this file cannot be compared as text.' : old.state === 'none' && now.state === 'none' ? 'Nothing to show' : undefined;
		if (trouble) { message(trouble); jump.disabled = !rightUri; return; }
		content.hidden = titles.hidden = false; blank.hidden = true; for (const button of [jump, fold, side, single, settings]) button.disabled = false;
		oneSided = old.state === 'none' || now.state === 'none'; side.disabled = single.disabled = oneSided; jump.disabled = now.state !== 'text' && !rightUri;
		const same = !oneSided && old.text!.replace(/\r\n?/gu, '\n') === now.text!.replace(/\r\n?/gu, '\n');
		noteText.textContent = old.text === now.text ? 'Contents are identical' : 'Contents have differences only in line separators'; note.hidden = !same;
		leftTitle.box.hidden = old.state === 'none'; rightTitle.box.hidden = now.state === 'none';
		leftTitle.text.textContent = `Before ${date(oldest)}${known?.was !== undefined ? ` (${known.was})` : ''}`; rightTitle.text.textContent = after ? `After ${date(newest)}` : 'Current'; rightTitle.box.classList.toggle('rb-lh-own', !!now.uri && !now.part && !after);
		const ends = [ending(old), ending(now)], differ = !oneSided && ends[0] && ends[1] && ends[0] !== ends[1]; leftTitle.end.textContent = differ ? ends[0] : ''; rightTitle.end.textContent = differ ? ends[1] : '';
		apply(); await diff.show(old, now);
		if (over || turn !== showing) return;
		counted(); if (!folder && words.value && old.state === 'text') diff.find(words.value);
	};
	const showFile = async (change: HistoryChange) => {
		shownChange = change; const at = changes.indexOf(change);
		fileCount.textContent = changes.length > 1 ? `${at + 1}/${filesWord(changes.length)}` : filesWord(changes.length); previousFile.disabled = at <= 0; nextFile.disabled = at < 0 || at >= changes.length - 1;
		await showSides(change);
	};
	const stepFile = (by: 1 | -1) => { const change = changes[changes.indexOf(shownChange!) + by]; if (change) { tree.select(change.file); void showFile(change); } };
	const jumpToSource = async () => { if (rightUri) await host.jump(rightUri, diff.line()); };
	const compare = async () => {
		const turn = ++asked, list = picked(), ids = list.map(({ id }) => id);
		patch.disabled = !ids.length; revert.disabled = !ids.length;
		if (!folder) { shownChange = undefined; await showSides(); return; }
		if (!ids.length) { changes = []; drawFiles(); message('Nothing to show'); return; }
		const answer = await ask<{ changes: HistoryChange[] }>('changes', { ids, next: ids.length > 1 || view.next });
		if (over || turn !== asked) return;
		changes = answer.changes ?? []; changes = changesOf(historyTreeRows('', changes, view.directories)); revert.disabled = patch.disabled = !changes.length; drawFiles();
		const query = words.value.trim().toLowerCase(), fits = changes.filter(({ file }) => baseName(file).toLowerCase().includes(query)), keep = [...fits, ...changes].find(({ file }, index) => file === shownChange?.file && (index < fits.length || !fits.length)) ?? fits[0] ?? changes[0];
		if (answer.error || !keep) { fileCount.textContent = 'No files'; previousFile.disabled = nextFile.disabled = true; shownChange = undefined; ++showing; message(answer.error ?? 'Nothing to show'); return; }
		tree.select(keep.file); checkFiles(); await showFile(keep);
	};

	// ---- What the buttons do ----
	const tell = (title: string, text: string) => gitDialog(dialogs, { title, width: 400, cancel: null, mark: 'warning', text }, () => ({ read: () => true }));
	const revertAll = async (files?: readonly HistoryChange[]) => {
		const oldest = picked().at(-1); if (!oldest) return;
		const what = files ? files.length === 1 ? baseName(files[0].file) : filesWord(files.length) : request.name, text = `Put ${what} back to how ${files && files.length !== 1 ? 'they were' : 'it was'} before "${oldest.name}" of ${date(oldest)}? The revert becomes an entry of the history itself.`;
		if (!await showGitConfirm(dialogs, { title: 'Revert', text, ok: 'Revert' })) return;
		const answer = await ask<{ count?: number }>('revert', { ids: [oldest.id], ...(files ? { files: files.map(({ file }) => file) } : {}), name: `Revert to ${date(oldest)}` });
		if (over) return;
		if (answer.error) { await tell('Cannot Revert', answer.error); return; }
		chosen.clear(); await load(); list.focus();
	};
	const createPatch = async () => {
		const ids = picked().map(({ id }) => id); if (!ids.length) return;
		const choice = await showGitPatch(dialogs, { file: `${request.base}\\unnamed.patch`, base: request.base });
		if (!choice) return;
		const answer = await ask<{ files: number; left: number }>('patch', { ids, next: ids.length > 1 || folder && view.next, ...choice });
		if (over) return;
		if (answer.error) await tell('Cannot Create Patch', answer.error); else if (answer.left) await tell('Create Patch', `${filesWord(answer.left)} could not be written as text and ${answer.left === 1 ? 'is' : 'are'} not in the patch.`);
	};

	// ---- The window ----
	const diff = host.diff(content, counted);
	let width = folder ? 473 : 237, height = 340;
	const size = () => { left.style.width = `${width}px`; list.style.flex = folder ? `0 0 ${height}px` : ''; diff.layout(); };
	const across = gitSash(document, true, () => width, value => { width = Math.max(180, Math.min(root.clientWidth - 320, value)); size(); }, () => {});
	left.append(top, list);
	if (folder) left.append(gitSash(document, false, () => height, value => { height = Math.max(92, Math.min(left.clientHeight - 160, value)); size(); }, () => {}), treeTools, tree.node, mode);
	root.append(left, across, right); frame.root.append(root); clear.hidden = true; mode.hidden = true; message('');
	root.addEventListener('keydown', event => {
		if (dialogs.closeDialog) return;
		const inText = (event.target as HTMLElement).closest('input, textarea, .monaco-editor');
		if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey) { if (inText && inText.matches('input, textarea') && !inText.closest('.monaco-editor')) list.focus(); else frame.close(); }
		else if (event.key === 'F7') diff.step(event.shiftKey ? -1 : 1);
		else if (event.key === 'F4' && !event.altKey && !event.ctrlKey) void jumpToSource();
		else if (event.key.toLowerCase() === 'd' && event.ctrlKey && !event.shiftKey && !inText) diff.focus();
		else if (event.key.toLowerCase() === 'f' && event.ctrlKey && !event.shiftKey && !inText) { words.focus(); words.select(); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	size(); await load(); if (!over) { list.focus(); frame.focus(); }
	await frame.closed; over = true; clearTimeout(wait); diff.dispose();
}

/** Put Label…: the name of a place in the history. */
export function showPutLabel(host: GitDialogHost): Promise<string | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Put Label', width: 376 }, (body, frame) => {
		const name = gitInput(document, '', 'Label name'), check = () => { frame.accept.disabled = !name.value.trim(); };
		body.classList.add('rb-lh-label'); body.append(gitField(document, 'Label name:', name)); name.addEventListener('input', check); check();
		return { focus: name, read: () => name.value.trim() };
	});
}

export function connectLocalHistory({ dialogs, run, command }: { dialogs: GitDialogHost; run(command: string, ...args: unknown[]): Promise<unknown>; command(id: string, run: (request: unknown, host: LocalHistoryHost) => unknown): void }): void {
	command('rocketbrain.desktop.localHistory', (given, host) => {
		const request = given as LocalHistoryRequest | undefined;
		if (typeof request?.id !== 'string' || typeof request.title !== 'string') return undefined;
		return showLocalHistory(host, request, async <T>(action: string, more: Record<string, unknown> = {}) => {
			const answer = await run('rocketbrain.localHistory.ask', { ...more, id: request.id, action }).catch(error => ({ error: error instanceof Error ? error.message : String(error) }));
			return (typeof answer === 'object' && answer !== null ? answer : { error: 'The extension did not answer.' }) as T & { error?: string };
		});
	});
	command('rocketbrain.desktop.putLabel', () => dialogs.closeDialog ? undefined : showPutLabel(dialogs));
}
// END ROCKETBRAIN LOCAL HISTORY
