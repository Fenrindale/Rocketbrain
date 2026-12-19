import { gitDialog, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import type { HistoryWindow } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT MERGE
// The merge window of IntelliJ IDEA 2026.3 that Resolve Manually opens (docs/desktop-03820-git-conflicts.md): the version of each
// side at the left and the right, the result between them, which starts from the common text, and the buttons in the gaps that
// take or ignore each change. The extension gives the changes (src/vcs/git-conflicts.js); the workbench makes the three editors.

export type GitMergeSide = 'ours' | 'result' | 'theirs';
export type GitMergeLines = [number, number];
export interface GitMergeChunk {
	kind: 'ours' | 'theirs' | 'both' | 'conflict'; base: GitMergeLines; ours: GitMergeLines; theirs: GitMergeLines;
	text: { base: string; ours: string; theirs: string };
	// The text a conflict resolves to word by word, when it does.
	simple?: string;
}
export interface GitMergeRequest {
	path: string; full: string; names: { ours: string; theirs: string };
	base: string; ours: string; theirs: string; chunks: GitMergeChunk[];
	// Accept Left and Accept Right take a whole side; Apply Changes saves the result and marks the file resolved; Save and Close
	// only saves it.
	accept(side: 'ours' | 'theirs'): Promise<unknown>;
	save(text: string, resolved: boolean): Promise<unknown>;
}
export interface GitMergeMark { side: GitMergeSide; lines: GitMergeLines; kind: string }
export interface GitMergeOptions { numbers: boolean; blanks: boolean; guides: boolean; wrap: boolean }
/** The three editors, which the workbench makes. Lines count from 0; a range of lines ends before its second number. */
export interface GitMergeView {
	show(texts: { ours: string; result: string; theirs: string; name: string }): void;
	result(): string;
	// A range of lines of the result that follows the edits around it.
	track(lines: GitMergeLines): string;
	lines(id: string): GitMergeLines | undefined;
	replace(id: string, text: string): void;
	paint(marks: readonly GitMergeMark[]): void;
	// Where a line starts, from the top of the shown part of an editor, and the line at the top of it.
	top(side: GitMergeSide, line: number): number;
	topLine(side: GitMergeSide): number;
	showLine(side: GitMergeSide, line: number): void;
	caret(): number;
	moveCaret(line: number): void;
	options(value: GitMergeOptions): void;
	onScroll(listener: (side: GitMergeSide) => void): void;
	onChange(listener: () => void): void;
	onCaret(listener: () => void): void;
	layout(): void; focus(): void; dispose(): void;
}
export interface GitMergeHost {
	open(title: string, size: { width: number; height: number }): Promise<HistoryWindow>;
	view(containers: Record<GitMergeSide, HTMLElement>): GitMergeView;
	dialogs(root: HTMLElement): GitDialogHost;
}

type SideState = 'open' | 'applied' | 'ignored' | 'none';
interface ChunkState { chunk: GitMergeChunk; id: string; left: SideState; right: SideState }

// What a change looks like: inserted, deleted or modified lines of one side, or a conflict.
export function gitMergeKind(chunk: GitMergeChunk, side: 'ours' | 'theirs'): string {
	if (chunk.kind === 'conflict') return 'conflict';
	const [from, to] = chunk[side], [baseFrom, baseTo] = chunk.base;
	return from === to ? 'deleted' : baseFrom === baseTo ? 'inserted' : 'modified';
}
// "No changes, 1 conflict": what is left to do.
export function gitMergeCount(changes: number, conflicts: number): string {
	const changed = changes ? `${changes} change${changes === 1 ? '' : 's'}` : 'No changes';
	return `${changed}, ${conflicts ? `${conflicts} conflict${conflicts === 1 ? '' : 's'}` : 'no conflicts'}`;
}
// The line of one side that stands with a line of another: the lines between changes go one to one.
export function gitMergeMapLine(anchors: readonly [number, number][], line: number): number {
	let before: [number, number] = [0, 0];
	for (const anchor of anchors) {
		if (anchor[0] > line) {
			const span = anchor[0] - before[0];
			return span ? before[1] + (line - before[0]) * (anchor[1] - before[1]) / span : before[1];
		}
		before = anchor;
	}
	return before[1] + line - before[0];
}

const mergeView: { sync: boolean; options: GitMergeOptions } = { sync: true, options: { numbers: true, blanks: false, guides: false, wrap: false } };

export async function showGitMerge(host: GitMergeHost, request: GitMergeRequest): Promise<void> {
	const win = await host.open(`Merge Revisions for ${request.full}`, { width: 1000, height: 700 }), root = win.root, document = root.ownerDocument, dialogs = host.dialogs(root);
	const page = gitPart(document, 'div', 'rb-gitm');
	const tool = (icon: string, label: string, run: () => void, text = '') => {
		const button = gitPart(document, 'button', `rb-gitm-tool${text ? ' rb-gitm-tool-text' : ''}`);
		button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
		if (icon) button.append(gitPart(document, 'span', `codicon codicon-${icon}`));
		if (text) button.append(text);
		button.addEventListener('click', () => { if (!button.disabled) run(); }); return button;
	};
	const bar = gitPart(document, 'div', 'rb-gitm-bar');
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => step(1));
	// Compare Contents and Collapse Unchanged Fragments have no behavior here yet.
	const compare = tool('diff', 'Compare Contents', () => undefined), collapse = tool('fold', 'Collapse Unchanged Fragments', () => undefined);
	compare.disabled = collapse.disabled = true;
	const left = tool('chevron-right', 'Apply Non-Conflicting Changes from the Left Side', () => applyAll('left'), 'Left');
	const all = tool('', 'Apply All Non-Conflicting Changes', () => applyAll('all'), 'All');
	const right = tool('chevron-left', 'Apply Non-Conflicting Changes from the Right Side', () => applyAll('right'), 'Right');
	const simple = tool('wand', 'Resolve Simple Conflicts', () => resolveSimple()), revert = tool('discard', 'Revert Conflict Resolution', () => undefined);
	revert.disabled = true;
	const count = gitPart(document, 'span', 'rb-gitm-count'), gear = tool('gear', 'Settings', () => settings(gear));
	bar.append(previous, next, gitPart(document, 'span', 'rb-gitm-sep'), compare, collapse, gitPart(document, 'span', 'rb-gitm-sep'),
		gitPart(document, 'span', 'rb-gitm-label', 'Apply non-conflicting changes:'), left, all, right, gitPart(document, 'span', 'rb-gitm-sep'), simple, revert,
		gitPart(document, 'span', 'rb-gitw-fill'), count, gear);
	const head = gitPart(document, 'div', 'rb-gitm-head');
	const title = (name: string) => {
		const cell = gitPart(document, 'div', 'rb-gitm-title'), details = gitPart(document, 'span', 'rb-gitm-details', 'Show Details');
		details.setAttribute('aria-disabled', 'true');
		cell.append(gitPart(document, 'span', 'codicon codicon-lock'), 'Changes from ', gitPart(document, 'b', '', name), details); return cell;
	};
	const named = (text: string) => text.replace(/^(?:Yours|Theirs) \((.*)\)$/, '$1');
	const middle = gitPart(document, 'div', 'rb-gitm-title rb-gitm-title-result');
	middle.append('Result', gitPart(document, 'span', 'rb-gitw-detail', request.path.replaceAll('/', '\\')));
	head.append(title(named(request.names.ours)), gitPart(document, 'span', ''), middle, gitPart(document, 'span', ''), title(named(request.names.theirs)));
	const panes = gitPart(document, 'div', 'rb-gitm-panes'), boxes = { ours: gitPart(document, 'div', 'rb-gitm-editor'), result: gitPart(document, 'div', 'rb-gitm-editor'), theirs: gitPart(document, 'div', 'rb-gitm-editor') };
	const gaps = { left: gitPart(document, 'div', 'rb-gitm-gap'), right: gitPart(document, 'div', 'rb-gitm-gap') };
	panes.append(boxes.ours, gaps.left, boxes.result, gaps.right, boxes.theirs);
	const footer = gitPart(document, 'div', 'rb-gitm-footer'), button = (text: string, run: () => void, primary = false) => {
		const item = gitPart(document, 'button', `rb-dialog-button${primary ? ' rb-dialog-primary' : ''}`, text); item.type = 'button'; item.addEventListener('click', () => { if (!busy) run(); }); return item;
	};
	let busy = false, closing = false, edited = false;
	const finish = async (work: () => Promise<unknown>) => {
		busy = true;
		try { await work(); closing = true; win.close(); }
		catch (error) { busy = false; void gitDialog<true>(dialogs, { title: 'Merge', width: 366, mark: 'warning', text: (error as Error).message, cancel: null }, () => ({ read: () => true })); }
	};
	footer.append(button('Accept Left', () => void finish(() => request.accept('ours'))), button('Accept Right', () => void finish(() => request.accept('theirs'))), gitPart(document, 'span', 'rb-gitw-fill'),
		button('Apply Changes', () => void applyChanges(), true), button('Save and Close', () => void finish(() => request.save(editors.result(), false))));
	page.append(bar, head, panes, footer); root.append(page);

	const editors = host.view(boxes);
	editors.show({ ours: request.ours, result: request.base, theirs: request.theirs, name: request.path });
	editors.options(mergeView.options);
	const states: ChunkState[] = request.chunks.map(chunk => ({ chunk, id: editors.track(chunk.base),
		left: chunk.kind === 'theirs' ? 'none' : 'open', right: chunk.kind === 'ours' ? 'none' : 'open' }));
	const open = (state: ChunkState) => state.left === 'open' || state.right === 'open';
	const placed = (state: ChunkState): GitMergeLines => editors.lines(state.id) ?? state.chunk.base;

	// The text of the result where a side is taken: a conflict that already took the other side gets this one after it.
	const take = (state: ChunkState, side: 'left' | 'right', alone = false) => {
		const other = side === 'left' ? state.right : state.left, text = side === 'left' ? state.chunk.text.ours : state.chunk.text.theirs;
		const before = other === 'applied' && state.chunk.kind === 'conflict' && !alone ? (side === 'left' ? state.chunk.text.theirs : state.chunk.text.ours) : '';
		editors.replace(state.id, side === 'left' ? text + before : before + text);
		if (side === 'left') state.left = 'applied'; else state.right = 'applied';
		// The same change on both sides, or a side taken alone, settles both.
		if (state.chunk.kind === 'both' || alone) { if (state.left === 'open') state.left = 'ignored'; if (state.right === 'open') state.right = 'ignored'; }
		edited = true; refresh();
	};
	const ignore = (state: ChunkState, side: 'left' | 'right', both = false) => {
		if (side === 'left' || both) { if (state.left === 'open') state.left = 'ignored'; }
		if (side === 'right' || both) { if (state.right === 'open') state.right = 'ignored'; }
		edited = true; refresh();
	};
	const applyAll = (side: 'left' | 'right' | 'all') => {
		for (const state of states) {
			if (state.chunk.kind === 'conflict') continue;
			if (state.left === 'open' && side !== 'right') take(state, 'left');
			if (state.right === 'open' && side !== 'left') take(state, 'right');
		}
	};
	const resolveSimple = () => {
		for (const state of states) if (state.chunk.simple !== undefined && state.left === 'open' && state.right === 'open') {
			editors.replace(state.id, state.chunk.simple); state.left = state.right = 'applied'; edited = true;
		}
		refresh();
	};
	const step = (by: 1 | -1) => {
		const caret = editors.caret(), lines = states.filter(open).map(state => placed(state)[0]);
		const target = by > 0 ? lines.find(line => line > caret) : lines.reverse().find(line => line < caret);
		if (target !== undefined) { editors.moveCaret(target); editors.showLine('result', target); editors.focus(); }
	};
	const applyChanges = async () => {
		const left = states.filter(open).length;
		if (left && !await showGitConfirm(dialogs, { title: 'Apply Changes', text: `${left === 1 ? 'One change is' : `${left} changes are`} not resolved yet. Save the result and mark the file as resolved?`, ok: 'Apply', cancel: 'Cancel', mark: 'question' })) return;
		await finish(() => request.save(editors.result(), true));
	};

	// The marks of the editors, the bands and buttons between them and the toolbar follow the state of the changes.
	const anchors = (from: GitMergeSide, to: GitMergeSide): [number, number][] => {
		const line = (state: ChunkState, side: GitMergeSide) => side === 'result' ? placed(state) : state.chunk[side];
		return states.flatMap(state => { const a = line(state, from), b = line(state, to); return [[a[0], b[0]], [a[1], b[1]]] as [number, number][]; });
	};
	const svg = 'http://www.w3.org/2000/svg';
	const drawGap = (gap: HTMLElement, side: 'left' | 'right') => {
		const outer: GitMergeSide = side === 'left' ? 'ours' : 'theirs', width = gap.clientWidth, height = gap.clientHeight;
		const picture = document.createElementNS(svg, 'svg'); picture.setAttribute('class', 'rb-gitm-bands'); picture.setAttribute('width', String(width)); picture.setAttribute('height', String(height));
		const parts: Element[] = [picture];
		for (const state of states) {
			const mine = side === 'left' ? state.left : state.right;
			if (mine !== 'open') continue;
			const [from, to] = state.chunk[outer], [rFrom, rTo] = placed(state);
			const oTop = editors.top(outer, from), oBottom = editors.top(outer, to), rTop = editors.top('result', rFrom), rBottom = editors.top('result', rTo);
			if (Math.max(oBottom, rBottom) < 0 || Math.min(oTop, rTop) > height) continue;
			const near = side === 'left' ? [oTop, oBottom] : [rTop, rBottom], far = side === 'left' ? [rTop, rBottom] : [oTop, oBottom];
			const band = document.createElementNS(svg, 'path'), bend = width / 2;
			band.setAttribute('d', `M0 ${near[0]} C${bend} ${near[0]} ${bend} ${far[0]} ${width} ${far[0]} L${width} ${Math.max(far[1], far[0] + 1)} C${bend} ${Math.max(far[1], far[0] + 1)} ${bend} ${Math.max(near[1], near[0] + 1)} 0 ${Math.max(near[1], near[0] + 1)} Z`);
			band.setAttribute('class', `rb-gitm-band rb-gitm-${gitMergeKind(state.chunk, outer)}`); picture.append(band);
			const conflict = state.chunk.kind === 'conflict', other = side === 'left' ? state.right : state.left;
			const apply = gitPart(document, 'button', `rb-gitm-take codicon codicon-${side === 'left' ? 'chevron-right' : 'chevron-left'}`), skip = gitPart(document, 'button', 'rb-gitm-skip codicon codicon-close');
			apply.type = skip.type = 'button';
			apply.title = conflict && other === 'applied' ? 'Append' : 'Accept';
			skip.title = conflict ? 'Ignore\nCtrl+click to resolve conflict' : 'Ignore';
			apply.addEventListener('click', () => take(state, side));
			skip.addEventListener('click', event => ignore(state, side, conflict && event.ctrlKey));
			const row = gitPart(document, 'div', `rb-gitm-actions rb-gitm-actions-${side}`); row.style.top = `${oTop}px`;
			row.append(...side === 'left' ? [skip, apply] : [apply, skip]); parts.push(row);
		}
		gap.replaceChildren(...parts);
	};
	const paint = () => {
		const marks: GitMergeMark[] = [];
		for (const state of states) {
			if (!open(state)) continue;
			if (state.left === 'open') marks.push({ side: 'ours', lines: state.chunk.ours, kind: gitMergeKind(state.chunk, 'ours') });
			if (state.right === 'open') marks.push({ side: 'theirs', lines: state.chunk.theirs, kind: gitMergeKind(state.chunk, 'theirs') });
			marks.push({ side: 'result', lines: placed(state), kind: state.chunk.kind === 'conflict' ? 'conflict' : gitMergeKind(state.chunk, state.left === 'open' ? 'ours' : 'theirs') });
		}
		editors.paint(marks);
	};
	const toolbar = () => {
		const left2 = states.filter(state => state.chunk.kind !== 'conflict' && state.left === 'open'), right2 = states.filter(state => state.chunk.kind !== 'conflict' && state.right === 'open');
		const changes = states.filter(state => state.chunk.kind !== 'conflict' && open(state)).length, conflicts = states.filter(state => state.chunk.kind === 'conflict' && open(state)).length;
		left.disabled = !left2.length; right.disabled = !right2.length; all.disabled = !left2.length && !right2.length;
		simple.disabled = !states.some(state => state.chunk.simple !== undefined && state.left === 'open' && state.right === 'open');
		const caret = editors.caret(), lines = states.filter(open).map(state => placed(state)[0]);
		previous.disabled = !lines.some(line => line < caret); next.disabled = !lines.some(line => line > caret);
		count.textContent = gitMergeCount(changes, conflicts);
	};
	const gapsNow = () => { drawGap(gaps.left, 'left'); drawGap(gaps.right, 'right'); };
	const refresh = () => { paint(); toolbar(); gapsNow(); };
	let syncing = false;
	editors.onScroll(side => {
		if (mergeView.sync && !syncing) {
			syncing = true;
			const line = editors.topLine(side);
			for (const other of ['ours', 'result', 'theirs'] as const) if (other !== side) editors.showLine(other, gitMergeMapLine(anchors(side, other), line));
			syncing = false;
		}
		gapsNow();
	});
	editors.onChange(() => { edited = true; paint(); toolbar(); gapsNow(); });
	editors.onCaret(toolbar);

	const toggles = (): RecordedMenuEntry[] => [{ title: 'Synchronize Scrolling', checked: mergeView.sync, run: () => { mergeView.sync = !mergeView.sync; } }];
	const fixed = (title: string, checked = false): RecordedMenuEntry => ({ title, checked });
	const apply = () => editors.options(mergeView.options);
	const settings = (anchor: HTMLElement) => {
		const box = anchor.getBoundingClientRect(), option = (title: string, key: keyof GitMergeOptions): RecordedMenuEntry => ({ title, checked: mergeView.options[key], run: () => { mergeView.options = { ...mergeView.options, [key]: !mergeView.options[key] }; apply(); gapsNow(); } });
		// The differences are found by lines and nothing is ignored; the other ways have no behavior here yet.
		dialogs.menu({ x: box.right - 220, y: box.bottom + 2 }, 'Settings', [...toggles(), '-',
			{ caption: 'Ignore Differences' }, fixed('None', true), fixed('Trim whitespaces'), fixed('Ignore whitespaces'), '-',
			{ caption: 'Highlighting Differences' }, fixed('Lines', true), fixed('Words'), '-',
			{ title: 'Appearance', rows: [option('Show Whitespaces', 'blanks'), option('Show Line Numbers', 'numbers'), option('Show Indent Guides', 'guides'), option('Soft-Wrap', 'wrap'), '-',
				{ caption: 'Breadcrumbs' }, fixed('Top'), fixed('Bottom'), fixed("Don't Show", true)] },
			'-', { title: 'Help', key: 'F1' }]);
	};
	for (const box of Object.values(boxes)) box.addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation();
		dialogs.menu({ x: event.clientX, y: event.clientY }, 'Editor', [fixed('Compare with Clipboard'), '-', fixed('Collapse Unchanged Fragments'), ...toggles()]);
	}, true);
	// Escape closes the window; with something done in it, after a question.
	root.addEventListener('keydown', event => {
		if (event.key === 'F7' && !event.ctrlKey && !event.altKey) { step(event.shiftKey ? -1 : 1); event.preventDefault(); event.stopPropagation(); return; }
		if (event.key !== 'Escape' || dialogs.closeDialog || root.querySelector('.rb-dialog-backdrop, .monaco-menu-container, .rb-recorded-menu, .rb-tool-menu') || busy) return;
		if ((event.target as HTMLElement | null)?.closest?.('.find-widget.visible, .suggest-widget.visible')) return;
		event.preventDefault(); event.stopPropagation();
		void (async () => {
			if (edited && !await showGitConfirm(dialogs, { title: 'Close Merge', text: 'The result of this merge is not saved. Close the window?', ok: 'Close', cancel: 'Cancel', mark: 'question' })) return;
			closing = true; win.close();
		})();
	});
	refresh();
	const firstLine = states.find(open);
	if (firstLine) { editors.showLine('result', Math.max(0, placed(firstLine)[0] - 3)); }
	editors.focus();
	const resize = new (document.defaultView as typeof globalThis & Window).ResizeObserver(() => { editors.layout(); gapsNow(); });
	resize.observe(panes);
	await win.closed;
	resize.disconnect(); editors.dispose();
	void closing;
}
// END ROCKETBRAIN GIT MERGE
