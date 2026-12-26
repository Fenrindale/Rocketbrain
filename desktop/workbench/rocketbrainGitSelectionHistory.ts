import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import { historySettingRows } from './rocketbrainLocalHistory.js';
import type { HistoryDiffOptions, HistorySide, LocalHistoryHost } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT SELECTION HISTORY
// History for Selection of Git ▸ Current File and of the editor's Git menu (IntelliJ IDEA 2026.3, _local/qa-0351/observed.md;
// docs/desktop-03770-git-selection-history.md): a window of its own with the difference of some lines at the top, and below it the
// commits of the file, by default only those that changed the lines. The extension reads them (src/vcs/git-selection-history.js).

export interface GitSelectionLines { text: string; from?: number }
/** A row: 'local' for the editor, or a commit. `block` is the lines after it and `before` the lines before it, null where there were none. */
export interface GitSelectionRow { id: string; parent: string | null; author: string; time: number; message: string; path: string; changed: boolean; block: GitSelectionLines | null; before: GitSelectionLines | null }
export interface GitSelectionRequest {
	rows: GitSelectionRow[];
	/** The time of a row as the Git windows write it. */
	date(time: number): string;
	/** The first line of the lines in the file of a commit, from 0. */
	place(id: string, path: string, text: string, near: number): Promise<number>;
	compare(row: GitSelectionRow): void;
	compareLocal(row: GitSelectionRow): void;
	copy(row: GitSelectionRow): void;
	showInLog(row: GitSelectionRow): void;
	/** Show All Affected Files: the files of the commit in the Changes tool window. */
	affected(row: GitSelectionRow): void;
}

// What was chosen stays while the IDE runs.
const selectionView = { options: { columns: 2, folded: false, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false } as HistoryDiffOptions, changesOnly: true };

export async function showGitSelectionHistory(host: LocalHistoryHost, request: GitSelectionRequest): Promise<void> {
	const frame = await host.open('History for Selection', { width: 1200, height: 792 }), document = frame.root.ownerDocument;
	const root = gitPart(document, 'section', 'rb-gsh'), dialogs = host.dialogs(root); root.setAttribute('aria-label', 'History for Selection');
	let rows: GitSelectionRow[] = [], lead = 0, over = false, showing = 0, oneSided = false;
	const tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run), bar = () => gitPart(document, 'span', 'rb-gitw-bar');
	const menuAt = (button: HTMLElement, label: string, entries: RecordedMenuEntry[]) => { const { left: x, bottom: y } = button.getBoundingClientRect(); dialogs.menu({ x, y }, label, entries); };

	// ---- The difference ----
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => diff.step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => diff.step(1)), jump = tool('edit', 'Jump to Source (F4)', () => {});
	const fold = tool('fold', 'Collapse Unchanged Fragments', () => { selectionView.options.folded = !selectionView.options.folded; apply(); }), differences = gitPart(document, 'span', 'rb-lh-differences');
	const side = tool('split-horizontal', 'Side-by-side viewer', () => { selectionView.options.columns = 2; apply(); }), single = tool('primitive-square', 'Unified viewer', () => { selectionView.options.columns = 1; apply(); });
	const settings = tool('gear', 'Settings', () => menuAt(settings, 'Settings', historySettingRows(selectionView, apply, false)));
	const arrows = gitPart(document, 'span', 'rb-gsh-arrows'), kinds = gitPart(document, 'span', 'rb-lh-kinds'); arrows.append(previous, next, bar()); kinds.append(side, single); jump.disabled = true;
	const tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'); tools.append(arrows, jump, bar(), fold, gitPart(document, 'span', 'rb-gitw-fill'), differences, kinds, settings);
	const note = gitPart(document, 'div', 'rb-lh-note'), hide = gitPart(document, 'button', 'rb-gitd-link', 'Hide'); hide.type = 'button'; hide.addEventListener('click', () => { note.hidden = true; diff.layout(); });
	note.append(gitPart(document, 'span', 'codicon codicon-info'), gitPart(document, 'span', '', 'Contents are identical'), hide); note.setAttribute('role', 'status');
	const title = (label: string) => { const box = gitPart(document, 'div', 'rb-lh-title'), text = gitPart(document, 'span', 'rb-lh-what'); box.setAttribute('aria-label', label); box.append(gitPart(document, 'span', 'codicon codicon-lock'), text); return { box, text }; };
	const titles = gitPart(document, 'div', 'rb-lh-titles'), leftTitle = title('Left side'), rightTitle = title('Right side'); titles.append(leftTitle.box, rightTitle.box);
	const content = gitPart(document, 'div', 'rb-lh-diff'), blank = gitPart(document, 'div', 'rb-gitw-empty rb-lh-blank', 'Nothing to show');
	const upper = gitPart(document, 'div', 'rb-gsh-upper'); upper.append(tools, note, titles, content, blank);
	const apply = () => {
		side.setAttribute('aria-pressed', String(selectionView.options.columns === 2)); single.setAttribute('aria-pressed', String(selectionView.options.columns === 1)); fold.setAttribute('aria-pressed', String(selectionView.options.folded));
		content.classList.toggle('rb-lh-lines', selectionView.options.words === 'lines' || selectionView.options.words === 'none'); content.classList.toggle('rb-lh-plain', selectionView.options.words === 'none');
		titles.classList.toggle('rb-lh-stacked', selectionView.options.columns === 1 && !oneSided); diff.options({ ...selectionView.options, columns: oneSided ? 1 : selectionView.options.columns }); diff.layout();
	};
	const counted = () => { const count = diff.count(); differences.textContent = count === undefined || oneSided ? '' : count ? `${count} difference${count === 1 ? '' : 's'}` : 'No differences'; previous.disabled = next.disabled = !count; };
	const empty = () => { diff.clear(); content.hidden = titles.hidden = note.hidden = true; blank.hidden = false; differences.textContent = ''; arrows.hidden = false; for (const button of [previous, next, fold, side, single, settings]) button.disabled = true; };
	const revision = (id: string) => `Revision ${id === 'local' ? 'Local Changes' : id}`;
	// The first line of some lines, looked for in the file of the commit when the extension did not know it.
	const near = request.rows[0]?.block?.from ?? 0;
	const placed = async (lines: GitSelectionLines, id: string | null, path: string) => {
		if (lines.from === undefined) lines.from = id ? await request.place(id, path, lines.text, near).catch(() => near) : near;
		return lines.from;
	};
	const sideOf = async (lines: GitSelectionLines | null, id: string | null, path: string): Promise<HistorySide> => lines ? { state: 'text', text: lines.text, from: await placed(lines, id, path), part: true, name: path.split('/').at(-1) } : { state: 'none' };
	const show = async (row: GitSelectionRow | undefined) => {
		const turn = ++showing; message.textContent = row?.message ?? '';
		if (!row || !row.block && !row.before) { empty(); return; }
		const [left, right] = await Promise.all([sideOf(row.before, row.parent, row.path), sideOf(row.block, row.id === 'local' ? null : row.id, row.path)]);
		if (over || turn !== showing) return;
		oneSided = left.state === 'none' || right.state === 'none'; arrows.hidden = oneSided;
		content.hidden = titles.hidden = false; blank.hidden = true; for (const button of [fold, side, single, settings]) button.disabled = false; side.disabled = single.disabled = oneSided;
		note.hidden = oneSided || left.text !== right.text;
		leftTitle.box.hidden = left.state === 'none'; rightTitle.box.hidden = right.state === 'none';
		leftTitle.text.textContent = revision(row.parent ?? ''); rightTitle.text.textContent = revision(row.id);
		apply(); await diff.show(left, right);
		if (!over && turn === showing) counted();
	};

	// ---- The commits ----
	const only = gitPart(document, 'input', 'rb-gsh-only'); only.type = 'checkbox'; only.checked = selectionView.changesOnly;
	const onlyLabel = gitPart(document, 'label', 'rb-gsh-check'); onlyLabel.append(only, gitPart(document, 'span', '', 'Changes only'));
	const head = gitPart(document, 'div', 'rb-gsh-head'), list = gitPart(document, 'div', 'rb-gsh-rows'), table = gitPart(document, 'div', 'rb-gsh-table');
	head.setAttribute('role', 'row'); for (const name of ['Version', 'Date', 'Author', 'Commit Message']) { const cell = gitPart(document, 'div', 'rb-gsh-cell', name); cell.setAttribute('role', 'columnheader'); head.append(cell); }
	list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Revisions'); table.append(head, list);
	const messageLabel = gitPart(document, 'div', 'rb-gsh-label', 'Commit Message:'), message = gitPart(document, 'div', 'rb-gsh-message'); message.tabIndex = 0; message.setAttribute('role', 'textbox'); message.setAttribute('aria-readonly', 'true'); message.setAttribute('aria-label', 'Commit Message');
	const lower = gitPart(document, 'div', 'rb-gsh-lower'); lower.append(onlyLabel, table, messageLabel, message);
	const cells = (row: GitSelectionRow) => [row.id === 'local' ? 'Local Changes' : row.id.slice(0, 8), request.date(row.time), row.author, row.message.split('\n')[0]];
	const draw = () => {
		list.replaceChildren(...rows.map((row, index) => {
			const line = gitPart(document, 'div', 'rb-gsh-row'); line.dataset.index = String(index); line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(index === lead));
			for (const text of cells(row)) { const cell = gitPart(document, 'div', 'rb-gsh-cell', text); cell.title = text; line.append(cell); }
			return line;
		}));
	};
	const choose = (index: number) => {
		if (!rows.length) return; lead = Math.max(0, Math.min(rows.length - 1, index));
		for (const line of list.querySelectorAll<HTMLElement>('.rb-gsh-row')) line.setAttribute('aria-selected', String(Number(line.dataset.index) === lead));
		list.querySelector(`[data-index="${lead}"]`)?.scrollIntoView({ block: 'nearest' }); void show(rows[lead]);
	};
	const filter = () => {
		const kept = rows[lead]?.id; rows = selectionView.changesOnly ? request.rows.filter(row => row.changed) : request.rows;
		lead = Math.max(0, rows.findIndex(row => row.id === kept)); draw(); if (rows.length) choose(lead); else { message.textContent = ''; empty(); }
	};
	only.addEventListener('change', () => { selectionView.changesOnly = only.checked; filter(); });
	const commit = (row: GitSelectionRow | undefined) => row && row.id !== 'local' ? row : undefined;
	const compare = () => { const row = commit(rows[lead]); if (row) request.compare(row); }, copy = () => { const row = commit(rows[lead]); if (row) request.copy(row); };
	const indexAt = (event: MouseEvent) => { const line = (event.target as HTMLElement).closest<HTMLElement>('.rb-gsh-row'); return line ? Number(line.dataset.index) : -1; };
	list.addEventListener('mousedown', event => { const index = indexAt(event); if (index >= 0 && index !== lead) choose(index); });
	list.addEventListener('contextmenu', event => {
		event.preventDefault(); const row = commit(rows[indexAt(event)]); if (indexAt(event) < 0) return;
		dialogs.menu({ x: event.clientX, y: event.clientY }, 'History for Selection', [{ title: 'Compare', key: 'Ctrl+D', ...(row ? { run: () => request.compare(row) } : {}) }, { title: 'Compare with Local', ...(row ? { run: () => request.compareLocal(row) } : {}) },
			{ title: 'Show All Affected Files', key: 'Alt+Shift+A', ...(row ? { run: () => request.affected(row) } : {}) }, { title: 'Copy Revision Number', key: 'Ctrl+Alt+Shift+C', ...(row ? { run: () => request.copy(row) } : {}) }, { title: 'Show in Git Log', ...(row ? { run: () => request.showInLog(row) } : {}) }]);
	});
	list.addEventListener('keydown', event => {
		const page = Math.max(1, Math.floor(list.clientHeight / 25) - 1), to = { ArrowDown: lead + 1, ArrowUp: lead - 1, PageDown: lead + page, PageUp: lead - page, Home: 0, End: rows.length - 1 }[event.key];
		if (to === undefined || event.altKey || event.ctrlKey) return;
		event.preventDefault(); event.stopPropagation(); choose(to);
	});

	// ---- The window ----
	const diff = host.diff(content, counted);
	let height = 368;
	const size = () => { lower.style.height = `${height}px`; diff.layout(); };
	const across = gitSash(document, false, () => height, value => { height = Math.max(150, Math.min(root.clientHeight - 160, value)); size(); }, () => {}, true);
	root.append(upper, across, lower); frame.root.append(root);
	root.addEventListener('keydown', event => {
		if (dialogs.closeDialog) return;
		const key = event.key.toLowerCase(), inEditor = (event.target as HTMLElement).closest('.monaco-editor');
		if (key === 'escape' && !event.ctrlKey && !event.altKey && !event.shiftKey) frame.close();
		else if (key === 'f7') diff.step(event.shiftKey ? -1 : 1);
		else if (key === 'd' && event.ctrlKey && !event.shiftKey && !event.altKey && !inEditor) compare();
		else if (key === 'c' && event.ctrlKey && event.altKey && event.shiftKey && !inEditor) copy();
		else if (key === 'a' && event.altKey && event.shiftKey && !event.ctrlKey && !inEditor) { const row = commit(rows[lead]); if (row) request.affected(row); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	size(); filter(); list.focus(); frame.focus();
	await frame.closed; over = true; diff.dispose();
}
// END ROCKETBRAIN GIT SELECTION HISTORY
