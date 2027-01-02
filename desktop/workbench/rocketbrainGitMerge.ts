import { createGitTree, gitButton, gitChoice, gitDialog, gitFileRows, gitPart, gitShortId, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitFile } from './rocketbrainGitDialogs.js';
import { historySettingRows } from './rocketbrainLocalHistory.js';
import type { HistoryDiff, HistoryDiffOptions, HistorySide, HistoryWindow } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN GIT MERGE
// The merge window of IntelliJ IDEA 2026.3 that Resolve Manually opens (docs/desktop-03820-git-conflicts.md,
// docs/desktop-05890-merge-window.md): the version of each side at the left and the right, the result between them, which starts from
// the common text, and the buttons in the gaps that take or ignore each change. The extension gives the changes
// (src/vcs/git-conflicts.js); the workbench makes the three editors. How far a file has come is a GitMergeKept, which the Conflicts
// window keeps while it is open.

export type GitMergeSide = 'ours' | 'result' | 'theirs';
export type GitMergeLines = [number, number];
export type GitMergeIgnore = 'none' | 'trim' | 'all';
export interface GitMergeChunk {
	kind: 'ours' | 'theirs' | 'both' | 'conflict'; base: GitMergeLines; ours: GitMergeLines; theirs: GitMergeLines;
	text: { base: string; ours: string; theirs: string };
	// The text a conflict resolves to word by word, or as import statements, when it does.
	simple?: string; imports?: string;
	// The words that differ, by their place in the three texts.
	words?: { base: GitMergeLines[]; ours: GitMergeLines[]; theirs: GitMergeLines[] };
}
export interface GitMergeVersions {
	base: string; ours: string; theirs: string; chunks: GitMergeChunk[];
	// The commit of the right side, and whether the commits of both sides can be told.
	revision?: string | null; hasDetails?: boolean;
}
export type GitMergeState = 'open' | 'applied' | 'ignored' | 'none';
export interface GitMergePart { left: GitMergeState; right: GitMergeState; lines: GitMergeLines }
/** How far the merge of a file has come: the result and, for each change, what was done with it and where it stands in the result. */
export interface GitMergeKept { ignore: GitMergeIgnore; text: string; parts: GitMergePart[] }
export interface GitMergeOutcome { kept: GitMergeKept; isResolved: boolean }
export interface GitMergeSettling { index: number; text?: string; left: GitMergeState; right: GitMergeState }
export interface GitMergeCommit { id: string; author: string; email: string; time: string; message: string; subject: string }
export interface GitMergeRequest {
	/** The title of the window, Merge Revisions for the file when it is not given. */
	title?: string;
	/** Abort… in place of Save and Close: asks what shall become of the file, and answers whether the window closes. */
	abort?(host: GitDialogHost): Promise<boolean>;
	path: string; full: string; names: { ours: string; theirs: string }; versions: GitMergeVersions;
	kept?: GitMergeKept;
	read(ignore: GitMergeIgnore): Promise<GitMergeVersions>;
	// Accept Left and Accept Right take a whole side; Apply Changes and Save and Close write the result to the file.
	accept(side: 'ours' | 'theirs'): Promise<unknown>;
	save(text: string): Promise<unknown>;
	// Show Details: the commits of a side, all or those of this file, and the files of one.
	commits(side: 'ours' | 'theirs', all: boolean): Promise<{ commits: GitMergeCommit[]; isCut: boolean }>;
	files(id: string): Promise<GitFile[]>;
	diff(file: GitFile, id: string): void;
	date(time: string): string;
}
export interface GitMergeMark { side: GitMergeSide; lines: GitMergeLines; kind: string; isSettled?: boolean; words?: GitMergeSpot[] }
/** A piece of a line that is marked: the line, and the columns from 0. */
export type GitMergeSpot = [number, number, number];
export interface GitMergeOptions { numbers: boolean; blanks: boolean; guides: boolean; wrap: boolean }
/** The three editors, which the workbench makes. Lines count from 0; a range of lines ends before its second number. */
export interface GitMergeView {
	// Begins anew with these texts; what was tracked before is gone.
	show(texts: { ours: string; result: string; theirs: string; name: string }): void;
	result(): string;
	// The address of the result, for a comparison that changes it.
	address(): string | undefined;
	// A range of lines of the result that follows the edits around it.
	track(lines: GitMergeLines): string;
	lines(id: string): GitMergeLines | undefined;
	move(id: string, lines: GitMergeLines): void;
	text(id: string): string;
	// One step of Undo: the texts of these ranges, and what goes with it when it is undone and done again.
	apply(changes: readonly { id: string; text: string }[], undone: () => void, redone: () => void): void;
	paint(marks: readonly GitMergeMark[]): void;
	// The lines that are folded away, with a wave in place of each part. open gets the part that was pressed.
	fold(parts: Record<GitMergeSide, GitMergeLines[]>, open: (index: number) => void): void;
	count(side: GitMergeSide): number;
	// Where a line, or the wave of a folded part, starts, from the top of the shown part of an editor, and the line at the top of it.
	top(side: GitMergeSide, line: number): number;
	foldTop(side: GitMergeSide, index: number): number;
	topLine(side: GitMergeSide): number;
	showLine(side: GitMergeSide, line: number): void;
	caret(): number;
	moveCaret(line: number): void;
	selection(side: GitMergeSide): string;
	options(value: GitMergeOptions): void;
	onScroll(listener: (side: GitMergeSide) => void): void;
	onChange(listener: () => void): void;
	onCaret(listener: () => void): void;
	layout(): void; focus(): void; dispose(): void;
}
/** Settings > Tools > Diff & Merge. */
export interface GitMergeSettings { context: number; applyChanges: boolean; resolveImports: boolean }
export interface GitMergeHost {
	open(title: string, size: { width: number; height: number }): Promise<HistoryWindow>;
	view(containers: Record<GitMergeSide, HTMLElement>): GitMergeView;
	diff(container: HTMLElement, changed: () => void): HistoryDiff;
	dialogs(root: HTMLElement): GitDialogHost;
	settings(): GitMergeSettings;
	clipboard(): Promise<string>;
	jump(file: string, line: number): Promise<void>;
}

const mergeSides: readonly GitMergeSide[] = ['ours', 'result', 'theirs'];
const linesOfMerge = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
export const gitMergeOpen = (part: GitMergePart) => part.left === 'open' || part.right === 'open';
/** What the badge of a file in the Conflicts window says: how many of its changes are settled. */
export const gitMergeProgress = ({ parts }: GitMergeKept) => ({ done: parts.filter(part => !gitMergeOpen(part)).length, all: parts.length });
export function gitMergeStart({ base, chunks }: GitMergeVersions, ignore: GitMergeIgnore): GitMergeKept {
	return { ignore, text: base, parts: chunks.map(chunk => ({ left: chunk.kind === 'theirs' ? 'none' : 'open', right: chunk.kind === 'ours' ? 'none' : 'open', lines: [...chunk.base] })) };
}
/** The changes after some of them were settled; a text that is longer or shorter than the one before moves those below it. */
export function gitMergeSettled(parts: readonly GitMergePart[], changes: readonly GitMergeSettling[]): GitMergePart[] {
	const settling = new Map(changes.map(change => [change.index, change])); let moved = 0;
	return parts.map(({ left, right, lines: [from, to] }, index) => {
		const change = settling.get(index), length = change?.text === undefined ? to - from : linesOfMerge(change.text).length, start = from + moved;
		moved += length - (to - from);
		return { left: change?.left ?? left, right: change?.right ?? right, lines: [start, start + length] };
	});
}
/** The same for a file that no window shows. */
export function gitMergeWith(kept: GitMergeKept, changes: readonly GitMergeSettling[]): GitMergeKept {
	const lines = linesOfMerge(kept.text);
	for (const { index, text } of [...changes].sort((a, b) => b.index - a.index)) if (text !== undefined) { const [from, to] = kept.parts[index].lines; lines.splice(from, to - from, text); }
	return { ...kept, text: lines.join(''), parts: gitMergeSettled(kept.parts, changes) };
}
/** What can be settled without a choice: the changes that meet no other, and the conflicts that resolve word by word or as imports. */
export function gitMergeEasy({ chunks }: GitMergeVersions, parts: readonly GitMergePart[], how: { changes?: boolean; simple?: boolean; imports?: boolean }): GitMergeSettling[] {
	return parts.flatMap((part, index): GitMergeSettling[] => {
		const { kind, text, simple, imports } = chunks[index], settled = (state: GitMergeState): GitMergeState => state === 'open' ? 'applied' : state;
		if (!gitMergeOpen(part)) return [];
		if (kind !== 'conflict') return how.changes ? [{ index, text: kind === 'theirs' ? text.theirs : text.ours, left: settled(part.left), right: settled(part.right) }] : [];
		if (part.left !== 'open' || part.right !== 'open') return [];
		const found = how.imports && imports !== undefined ? imports : how.simple ? simple : undefined;
		return found === undefined ? [] : [{ index, text: found, left: 'applied', right: 'applied' }];
	});
}
/** A file that took one side as a whole. */
export function gitMergeAccepted(versions: GitMergeVersions, side: 'ours' | 'theirs', ignore: GitMergeIgnore): GitMergeKept {
	const state = (kind: GitMergeChunk['kind'], own: 'ours' | 'theirs'): GitMergeState => kind !== 'both' && kind !== 'conflict' && kind !== own ? 'none' : own === side ? 'applied' : 'ignored';
	return { ignore, text: versions[side], parts: versions.chunks.map(chunk => ({ left: state(chunk.kind, 'ours'), right: state(chunk.kind, 'theirs'), lines: [...chunk[side]] })) };
}

// What a change looks like: inserted, deleted or modified lines of one side, or a conflict.
export function gitMergeKind(chunk: GitMergeChunk, side: 'ours' | 'theirs'): string {
	if (chunk.kind === 'conflict') return 'conflict';
	const [from, to] = chunk[side], [baseFrom, baseTo] = chunk.base;
	return from === to ? 'deleted' : baseFrom === baseTo ? 'inserted' : 'modified';
}
// "No changes, 1 conflict": what is left to do.
export function gitMergeCount(changes: number, conflicts: number): string {
	if (!changes && !conflicts) return 'All conflicts resolved';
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
/** Places in a text, from its start, as pieces of the lines that the text has from `first` on. */
export function gitMergeSpots(text: string, places: readonly GitMergeLines[], first: number): GitMergeSpot[] {
	const spots: GitMergeSpot[] = []; let start = 0;
	linesOfMerge(text).forEach((line, index) => {
		const length = line.replace(/\r?\n$/, '').length;
		for (const [from, to] of places) { const [a, b] = [Math.max(0, from - start), Math.min(length, to - start)]; if (a < b) spots.push([first + index, a, b]); }
		start += line.length;
	});
	return spots;
}
/** Collapse Unchanged Fragments: the lines of each side that stand farther from every change than `context`. The parts of the three sides go together. */
export function gitMergeFolds(places: readonly Record<GitMergeSide, GitMergeLines>[], counts: Record<GitMergeSide, number>, context: number, opened: ReadonlySet<number> = new Set()): { parts: Record<GitMergeSide, GitMergeLines[]>; ids: number[] } {
	const parts: Record<GitMergeSide, GitMergeLines[]> = { ours: [], result: [], theirs: [] }, ids: number[] = [];
	if (!places.length) return { parts, ids };
	for (let index = 0; index <= places.length; index++) {
		const area = (side: GitMergeSide): GitMergeLines => [index ? places[index - 1][side][1] + context : 0, index < places.length ? places[index][side][0] - context : counts[side]];
		const areas = mergeSides.map(area); if (opened.has(index) || areas.some(([from, to]) => to - from < 2)) continue;
		ids.push(index); mergeSides.forEach((side, at) => parts[side].push(areas[at]));
	}
	return { parts, ids };
}

// What was chosen in the Settings menus stays while the IDE runs.
const mergeView: { sync: boolean; isFolded: boolean; ignore: GitMergeIgnore; hasWords: boolean; options: GitMergeOptions; compare: { options: HistoryDiffOptions } } = { sync: true, isFolded: false, ignore: 'none', hasWords: true,
	options: { numbers: true, blanks: false, guides: false, wrap: false }, compare: { options: { columns: 2, folded: false, ignore: 'none', words: 'words', blanks: false, numbers: true, guides: false, wrap: false } } };
/** How the differences of a file are looked for that no window has shown yet. */
export const gitMergeIgnored = (): GitMergeIgnore => mergeView.ignore;

export async function showGitMerge(host: GitMergeHost, request: GitMergeRequest): Promise<GitMergeOutcome> {
	const win = await host.open(request.title ?? `Merge Revisions for ${request.full}`, { width: 1000, height: 700 }), root = win.root, document = root.ownerDocument, dialogs = host.dialogs(root), set = host.settings();
	const page = gitPart(document, 'div', 'rb-gitm');
	const tool = (icon: string, label: string, run: () => void, text = '') => {
		const button = gitPart(document, 'button', `rb-gitm-tool${text ? ' rb-gitm-tool-text' : ''}`);
		button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
		if (icon) button.append(gitPart(document, 'span', `codicon codicon-${icon}`));
		if (text) button.append(text);
		button.addEventListener('click', () => { if (!button.disabled && !busy) run(); }); return button;
	};
	const bar = gitPart(document, 'div', 'rb-gitm-bar');
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => step(1));
	const compare = tool('diff', 'Compare Contents', () => compareMenu()), collapse = tool('fold', 'Collapse Unchanged Fragments', () => folding());
	compare.setAttribute('aria-haspopup', 'menu');
	const left = tool('chevron-right', 'Apply Non-Conflicting Changes from the Left Side', () => applyAll('left'), 'Left');
	const all = tool('', 'Apply All Non-Conflicting Changes', () => applyAll('all'), 'All');
	const right = tool('chevron-left', 'Apply Non-Conflicting Changes from the Right Side', () => applyAll('right'), 'Right');
	const simple = tool('wand', 'Resolve Simple Conflicts', () => settle(gitMergeEasy(versions, snapshot(), { changes: true, simple: true, imports: set.resolveImports }))), revert = tool('discard', 'Revert Conflict Resolution', () => void reverting());
	const count = gitPart(document, 'span', 'rb-gitm-count'), gear = tool('gear', 'Settings', () => settings(gear)); count.setAttribute('role', 'status');
	bar.append(previous, next, gitPart(document, 'span', 'rb-gitm-sep'), compare, collapse, gitPart(document, 'span', 'rb-gitm-sep'),
		gitPart(document, 'span', 'rb-gitm-label', 'Apply non-conflicting changes:'), left, all, right, gitPart(document, 'span', 'rb-gitm-sep'), simple, revert,
		gitPart(document, 'span', 'rb-gitw-fill'), count, gear);
	const head = gitPart(document, 'div', 'rb-gitm-head'), named = (text: string) => text.replace(/^(?:Yours|Theirs) \((.*)\)$/, '$1');
	const title = (side: 'ours' | 'theirs') => {
		const cell = gitPart(document, 'div', 'rb-gitm-title'), name = named(request.names[side]), details = gitPart(document, 'button', 'rb-gitm-details', 'Show Details');
		details.type = 'button'; details.disabled = !request.versions.hasDetails;
		details.addEventListener('click', () => void showGitMergeDetails(dialogs, { title: `Changes from ${name}`, read: isAll => request.commits(side, isAll), files: request.files, diff: request.diff, date: request.date }));
		cell.append(gitPart(document, 'span', 'codicon codicon-lock'), 'Changes from ', gitPart(document, 'b', '', name), details); return cell;
	};
	const middle = gitPart(document, 'div', 'rb-gitm-title rb-gitm-title-result');
	middle.append('Result', gitPart(document, 'span', 'rb-gitw-detail', request.path.replaceAll('/', '\\')));
	head.append(title('ours'), gitPart(document, 'span', ''), middle, gitPart(document, 'span', ''), title('theirs'));
	const panes = gitPart(document, 'div', 'rb-gitm-panes'), boxes = { ours: gitPart(document, 'div', 'rb-gitm-editor'), result: gitPart(document, 'div', 'rb-gitm-editor'), theirs: gitPart(document, 'div', 'rb-gitm-editor') };
	const gaps = { left: gitPart(document, 'div', 'rb-gitm-gap'), right: gitPart(document, 'div', 'rb-gitm-gap') };
	panes.append(boxes.ours, gaps.left, boxes.result, gaps.right, boxes.theirs);
	const footer = gitPart(document, 'div', 'rb-gitm-footer'), button = (text: string, run: () => void, primary = false) => {
		const item = gitPart(document, 'button', `rb-dialog-button${primary ? ' rb-dialog-primary' : ''}`, text); item.type = 'button'; item.addEventListener('click', () => { if (!busy) run(); }); return item;
	};
	let busy = false, outcome: GitMergeOutcome | undefined, isWritten: boolean | undefined = false;
	const failed = (error: unknown) => void gitDialog<true>(dialogs, { title: 'Merge', width: 366, mark: 'warning', text: (error as Error).message, cancel: null }, () => ({ read: () => true }));
	const finish = async (work: () => Promise<unknown>, end: () => GitMergeOutcome) => {
		busy = true;
		try { await work(); outcome = end(); win.close(); }
		catch (error) { busy = false; failed(error); }
	};
	const accept = (side: 'ours' | 'theirs') => () => void finish(() => request.accept(side), () => ({ kept: gitMergeAccepted(versions, side, ignore), isResolved: true }));
	footer.append(button('Accept Left', accept('ours')), button('Accept Right', accept('theirs')), gitPart(document, 'span', 'rb-gitw-fill'),
		button('Apply Changes', () => void applyChanges(), true), request.abort ? button('Abort…', () => void request.abort!(dialogs).then(isGone => { if (isGone) win.close(); }, failed)) : button('Save and Close', () => void finish(() => request.save(editors.result()), () => { const kept = keep(); return { kept, isResolved: !kept.parts.some(gitMergeOpen) }; })));
	page.append(bar, head, panes, footer); root.append(page);

	const editors = host.view(boxes);
	editors.options(mergeView.options);
	let versions = request.versions, ignore = request.kept?.ignore ?? mergeView.ignore, parts: GitMergePart[] = [], ids: string[] = [], folds: number[] = [];
	const opened = new Set<number>();
	const placed = (index: number): GitMergeLines => editors.lines(ids[index]) ?? parts[index].lines, snapshot = (): GitMergePart[] => parts.map((part, index) => ({ ...part, lines: [...placed(index)] }));
	const keep = (): GitMergeKept => ({ ignore, text: editors.result(), parts: snapshot() });
	const begin = (kept: GitMergeKept) => {
		editors.show({ ours: versions.ours, result: kept.text, theirs: versions.theirs, name: request.path });
		parts = kept.parts.map(part => ({ ...part })); ids = parts.map(part => editors.track(part.lines)); isWritten = undefined; opened.clear();
	};
	// A file that is opened for the first time takes what Settings > Tools > Diff & Merge wants taken by itself.
	const started = () => { const start = gitMergeStart(versions, ignore); return gitMergeWith(start, gitMergeEasy(versions, start.parts, { changes: set.applyChanges, imports: set.resolveImports })); };

	// One step: the texts and the states of these changes. Undo and Redo bring both back and forth.
	const settle = (changes: readonly GitMergeSettling[]) => {
		if (!changes.length) return;
		const before = snapshot(), after = gitMergeSettled(before, changes);
		const show = (list: readonly GitMergePart[]) => () => { parts = list.map(part => ({ ...part })); parts.forEach((part, index) => editors.move(ids[index], part.lines)); refresh(); };
		editors.apply(changes.flatMap(({ index, text }) => text === undefined ? [] : [{ id: ids[index], text }]), show(before), show(after)); show(after)();
	};
	// The text of the result where a side is taken: a conflict that already took the other side gets this one after it.
	const takeOf = (index: number, side: 'left' | 'right'): GitMergeSettling => {
		const part = parts[index], { kind, text } = versions.chunks[index], own = side === 'left' ? text.ours : text.theirs;
		const before = (side === 'left' ? part.right : part.left) !== 'applied' || kind !== 'conflict' ? '' : side === 'left' ? text.theirs : text.ours;
		// The same change on both sides settles both.
		const other = (state: GitMergeState): GitMergeState => kind === 'both' && state === 'open' ? 'ignored' : state;
		return { index, text: side === 'left' ? own + before : before + own, left: side === 'left' ? 'applied' : other(part.left), right: side === 'right' ? 'applied' : other(part.right) };
	};
	const ignoreSide = (index: number, side: 'left' | 'right', isBoth = false) => {
		const { left, right } = parts[index], away = (state: GitMergeState, own: boolean): GitMergeState => state === 'open' && (own || isBoth) ? 'ignored' : state;
		settle([{ index, left: away(left, side === 'left'), right: away(right, side === 'right') }]);
	};
	const applyAll = (side: 'left' | 'right' | 'all') => settle(parts.flatMap((part, index) => versions.chunks[index].kind === 'conflict' ? []
		: part.left === 'open' && side !== 'right' ? [takeOf(index, 'left')] : part.right === 'open' && side !== 'left' ? [takeOf(index, 'right')] : []));
	const openLines = () => parts.flatMap((part, index) => gitMergeOpen(part) ? [placed(index)[0]] : []);
	const step = (by: 1 | -1) => {
		const caret = editors.caret(), lines = openLines(), target = by > 0 ? lines.find(line => line > caret) : lines.reverse().find(line => line < caret);
		if (target !== undefined) { editors.moveCaret(target); editors.showLine('result', target); editors.focus(); }
	};
	const applyChanges = async () => {
		const remaining = parts.filter(gitMergeOpen).length;
		if (remaining && !await showGitConfirm(dialogs, { title: 'Unprocessed Changes', text: `${remaining === 1 ? 'One change is' : `${remaining} changes are`} not settled yet. The file gets the text of the Result pane as it is now.`, ok: 'Save Current Result', cancel: 'Back to Resolving', mark: 'warning' })) return;
		await finish(() => request.save(editors.result()), () => { const kept = keep(), end = (state: GitMergeState): GitMergeState => state === 'open' ? 'ignored' : state; return { kept: { ...kept, parts: kept.parts.map(part => ({ ...part, left: end(part.left), right: end(part.right) })) }, isResolved: true }; });
	};
	// Something was settled, or the result has other text than it began with.
	const plain = (text: string) => text.replaceAll('\r\n', '\n');
	const hasWork = () => parts.some((part, index) => { const { kind } = versions.chunks[index]; return part.left !== (kind === 'theirs' ? 'none' : 'open') || part.right !== (kind === 'ours' ? 'none' : 'open'); }) || (isWritten ??= plain(editors.result()) !== plain(versions.base));
	const reverting = async () => {
		if (!await showGitConfirm(dialogs, { title: 'Confirm Revert', text: 'Give up all that was done with this file here? Its merge starts again from the conflicts.', ok: 'Revert', cancel: 'Cancel', mark: 'warning' })) return;
		begin(gitMergeStart(versions, ignore)); refresh(); editors.focus();
	};
	// The differences are looked for again with other blanks that count, so that what was settled has no place any more.
	const ignoring = async (value: GitMergeIgnore) => {
		if (value === ignore || hasWork() && !await showGitConfirm(dialogs, { title: 'Update Highlighting Settings', text: 'The differences are looked for again and the merge of this file starts over. Give up what was done here?', ok: 'Discard Changes and Restart Merge', cancel: 'Continue Merge', mark: 'question' })) return;
		busy = true;
		try { versions = await request.read(value); ignore = mergeView.ignore = value; begin(started()); refresh(); } catch (error) { failed(error); }
		busy = false;
	};

	// ---- What the menus open ----
	const compareWith = (from: 'ours' | 'theirs' | 'base', to: GitMergeSide) => {
		const side = (which: GitMergeSide | 'base'): GitMergeCompareSide => which === 'base' ? { label: 'Base version', text: versions.base } : which === 'result' ? { label: 'Result', text: editors.result(), uri: editors.address() }
			: which === 'ours' ? { label: 'Your version', text: versions.ours } : { label: versions.revision ? `Changes from server (revision ${versions.revision})` : 'Changes from server', text: versions.theirs };
		return showGitMergeCompare(host, { title: `Merge Revisions for ${request.full}`, name: request.path, left: side(from), right: side(to), jump: line => host.jump(request.full, line) }).then(refresh);
	};
	const compareMenu = () => {
		const box = compare.getBoundingClientRect(), row = (title: string, from: 'ours' | 'theirs' | 'base', to: GitMergeSide): RecordedMenuEntry => ({ title, run: () => void compareWith(from, to) });
		dialogs.menu({ x: box.left, y: box.bottom + 2 }, 'Compare Contents', [{ caption: 'Compare Contents' }, row('Left and Middle', 'ours', 'result'), row('Right and Middle', 'theirs', 'result'), row('Left and Right', 'ours', 'theirs'),
			row('Base and Left', 'base', 'ours'), row('Base and Middle', 'base', 'result'), row('Base and Right', 'base', 'theirs')]);
	};
	const compareClipboard = async (side: GitMergeSide) => {
		const chosen = editors.selection(side), text = chosen || (side === 'result' ? editors.result() : versions[side]), label = side === 'result' ? 'Result' : `Changes from ${named(request.names[side])}`;
		await showGitMergeCompare(host, { title: 'Clipboard vs Editor', name: request.path, left: { label: 'Clipboard', text: await host.clipboard() }, right: { label, text, ...!chosen && side === 'result' ? { uri: editors.address() } : {} } }); refresh();
	};
	const folding = () => { mergeView.isFolded = !mergeView.isFolded; opened.clear(); refresh(); };

	// The marks of the editors, the bands and buttons between them and the toolbar follow the state of the changes.
	const anchors = (from: GitMergeSide, to: GitMergeSide): [number, number][] => {
		const line = (index: number, side: GitMergeSide) => side === 'result' ? placed(index) : versions.chunks[index][side];
		return parts.flatMap((_, index) => { const a = line(index, from), b = line(index, to); return [[a[0], b[0]], [a[1], b[1]]] as [number, number][]; });
	};
	const svg = 'http://www.w3.org/2000/svg';
	const drawGap = (gap: HTMLElement, side: 'left' | 'right') => {
		const outer: GitMergeSide = side === 'left' ? 'ours' : 'theirs', width = gap.clientWidth, height = gap.clientHeight;
		const picture = document.createElementNS(svg, 'svg'); picture.setAttribute('class', 'rb-gitm-bands'); picture.setAttribute('width', String(width)); picture.setAttribute('height', String(height));
		const draw = (path: string, name: string) => { const line = document.createElementNS(svg, 'path'); line.setAttribute('d', path); line.setAttribute('class', name); picture.append(line); }, bend = width / 2;
		const curve = (from: number, to: number) => `M0 ${from} C${bend} ${from} ${bend} ${to} ${width} ${to}`, shown: Element[] = [picture];
		parts.forEach((part, index) => {
			const chunk = versions.chunks[index], mine = side === 'left' ? part.left : part.right; if (mine === 'none') return;
			const [from, to] = chunk[outer as 'ours' | 'theirs'], [rFrom, rTo] = placed(index), kind = gitMergeKind(chunk, outer as 'ours' | 'theirs');
			const oTop = editors.top(outer, from), oBottom = editors.top(outer, to), rTop = editors.top('result', rFrom), rBottom = editors.top('result', rTo);
			if (Math.max(oBottom, rBottom) < 0 || Math.min(oTop, rTop) > height) return;
			const near = side === 'left' ? [oTop, oBottom] : [rTop, rBottom], far = side === 'left' ? [rTop, rBottom] : [oTop, oBottom];
			if (mine !== 'open') { draw(curve(near[0], far[0]), `rb-gitm-dots rb-gitm-${kind}`); if (near[1] !== near[0] || far[1] !== far[0]) draw(curve(near[1], far[1]), `rb-gitm-dots rb-gitm-${kind}`); return; }
			draw(`${curve(near[0], far[0])} L${width} ${Math.max(far[1], far[0] + 1)} C${bend} ${Math.max(far[1], far[0] + 1)} ${bend} ${Math.max(near[1], near[0] + 1)} 0 ${Math.max(near[1], near[0] + 1)} Z`, `rb-gitm-band rb-gitm-${kind}`);
			const isConflict = chunk.kind === 'conflict', other = side === 'left' ? part.right : part.left, press = (className: string, icon: string, title: string, run: (event: MouseEvent) => void) => {
				const button = gitPart(document, 'button', `${className} codicon codicon-${icon}`); button.type = 'button'; button.title = title; button.setAttribute('aria-label', title.split('\n')[0]); button.addEventListener('click', run); return button;
			};
			const take = press('rb-gitm-take', side === 'left' ? 'chevron-right' : 'chevron-left', isConflict && other === 'applied' ? 'Append' : 'Accept', () => settle([takeOf(index, side)]));
			const skip = press('rb-gitm-skip', 'close', isConflict ? 'Ignore\nCtrl+click to resolve conflict' : 'Ignore', event => ignoreSide(index, side, isConflict && event.ctrlKey));
			const row = gitPart(document, 'div', `rb-gitm-actions rb-gitm-actions-${side}`); row.style.top = `${oTop}px`;
			row.append(...side === 'left' ? [skip, take] : [take, skip]); shown.push(row);
			if (side !== 'left' || chunk.simple === undefined || other !== 'open') return;
			const wand = press('rb-gitm-wand', 'wand', 'Resolve this conflict by its words', () => settle([{ index, text: chunk.simple, left: 'applied', right: 'applied' }])); wand.style.top = `${rTop}px`; shown.push(wand);
		});
		folds.forEach((_, index) => {
			const from = editors.foldTop(side === 'left' ? 'ours' : 'result', index) + 9, to = editors.foldTop(side === 'left' ? 'result' : 'theirs', index) + 9, steps = Math.max(1, Math.round(width / 12));
			if (Math.max(from, to) < 0 || Math.min(from, to) > height) return;
			draw(`M0 ${from}${Array.from({ length: steps }, (_, at) => { const x = (at + 1) * width / steps, y = from + (to - from) * (at + 1) / steps; return ` Q${x - width / steps / 2} ${y - (at % 2 ? -5 : 5)} ${x} ${y}`; }).join('')}`, 'rb-gitm-wave');
		});
		gap.replaceChildren(...shown);
	};
	const paint = () => {
		const marks: GitMergeMark[] = [], put = (side: GitMergeSide, index: number, kind: string, isSettled: boolean, words?: GitMergeLines[], text = '') => {
			const lines = side === 'result' ? placed(index) : versions.chunks[index][side], spots = mergeView.hasWords && !isSettled && words ? gitMergeSpots(text, words, lines[0]) : [];
			marks.push({ side, lines, kind, ...isSettled ? { isSettled } : {}, ...spots.length ? { words: spots } : {} });
		};
		parts.forEach((part, index) => {
			const chunk = versions.chunks[index], { words, text } = chunk;
			if (part.left !== 'none') put('ours', index, gitMergeKind(chunk, 'ours'), part.left !== 'open', words?.ours, text.ours);
			if (part.right !== 'none') put('theirs', index, gitMergeKind(chunk, 'theirs'), part.right !== 'open', words?.theirs, text.theirs);
			// The words of the common text stand in the result as long as nothing was done there.
			put('result', index, chunk.kind === 'conflict' ? 'conflict' : gitMergeKind(chunk, part.left === 'none' ? 'theirs' : 'ours'), !gitMergeOpen(part), words && plain(editors.text(ids[index])) === plain(text.base) ? words.base : undefined, text.base);
		});
		editors.paint(marks);
	};
	const toolbar = () => {
		const isChange = (index: number) => versions.chunks[index].kind !== 'conflict', some = (test: (part: GitMergePart, index: number) => boolean) => parts.some(test);
		left.disabled = !some((part, index) => isChange(index) && part.left === 'open'); right.disabled = !some((part, index) => isChange(index) && part.right === 'open'); all.disabled = left.disabled && right.disabled;
		simple.disabled = !some((part, index) => versions.chunks[index].simple !== undefined && part.left === 'open' && part.right === 'open'); revert.disabled = !hasWork();
		collapse.setAttribute('aria-pressed', String(mergeView.isFolded));
		const caret = editors.caret(), lines = openLines(), open = parts.flatMap((part, index) => gitMergeOpen(part) ? [isChange(index)] : []);
		previous.disabled = !lines.some(line => line < caret); next.disabled = !lines.some(line => line > caret);
		count.replaceChildren(...open.length ? [] : [gitPart(document, 'span', 'codicon codicon-check')], gitMergeCount(open.filter(Boolean).length, open.filter(change => !change).length)); count.classList.toggle('rb-gitm-all-done', !open.length);
	};
	const fold = () => {
		const found = mergeView.isFolded ? gitMergeFolds(parts.map((_, index) => ({ ours: versions.chunks[index].ours, result: placed(index), theirs: versions.chunks[index].theirs })), { ours: editors.count('ours'), result: editors.count('result'), theirs: editors.count('theirs') }, set.context, opened) : { parts: { ours: [], result: [], theirs: [] }, ids: [] };
		folds = found.ids; editors.fold(found.parts, index => { opened.add(folds[index]); refresh(); });
	};
	const gapsNow = () => { drawGap(gaps.left, 'left'); drawGap(gaps.right, 'right'); };
	const refresh = () => { fold(); paint(); toolbar(); gapsNow(); };
	let syncing = false;
	const follow = (side: GitMergeSide) => {
		if (!mergeView.sync || syncing) return;
		syncing = true; const line = editors.topLine(side);
		for (const other of mergeSides) if (other !== side) editors.showLine(other, gitMergeMapLine(anchors(side, other), line));
		syncing = false;
	};
	editors.onScroll(side => { follow(side); gapsNow(); });
	editors.onChange(() => { isWritten = undefined; refresh(); });
	editors.onCaret(toolbar);

	const toggles = (): RecordedMenuEntry[] => [{ title: 'Synchronize Scrolling', checked: mergeView.sync, run: () => { mergeView.sync = !mergeView.sync; if (mergeView.sync) follow('result'); } }];
	const settings = (anchor: HTMLElement) => {
		const box = anchor.getBoundingClientRect(), option = (title: string, key: keyof GitMergeOptions): RecordedMenuEntry => ({ title, checked: mergeView.options[key], run: () => { mergeView.options = { ...mergeView.options, [key]: !mergeView.options[key] }; editors.options(mergeView.options); gapsNow(); } });
		const ignored = (title: string, value: GitMergeIgnore): RecordedMenuEntry => ({ title, checked: ignore === value, run: () => void ignoring(value) }), marked = (title: string, value: boolean): RecordedMenuEntry => ({ title, checked: mergeView.hasWords === value, run: () => { mergeView.hasWords = value; paint(); } });
		dialogs.menu({ x: box.right - 220, y: box.bottom + 2 }, 'Settings', [...toggles(), '-',
			{ caption: 'Ignore Differences' }, ignored('None', 'none'), ignored('Trim whitespaces', 'trim'), ignored('Ignore whitespaces', 'all'), '-',
			{ caption: 'Highlighting Differences' }, marked('Lines', false), marked('Words', true), '-',
			// The editors have no breadcrumbs.
			{ title: 'Appearance', rows: [option('Show Whitespaces', 'blanks'), option('Show Line Numbers', 'numbers'), option('Show Indent Guides', 'guides'), option('Soft-Wrap', 'wrap'), '-',
				{ caption: 'Breadcrumbs' }, { title: 'Top' }, { title: 'Bottom' }, { title: "Don't Show", checked: true }] },
			'-', { title: 'Help', key: 'F1' }]);
	};
	for (const side of mergeSides) boxes[side].addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation();
		dialogs.menu({ x: event.clientX, y: event.clientY }, 'Editor', [{ title: 'Compare with Clipboard', run: () => void compareClipboard(side).catch(failed) }, '-', { title: 'Collapse Unchanged Fragments', checked: mergeView.isFolded, run: folding }, ...toggles()]);
	}, true);
	// Escape closes the window. What was done is kept by the Conflicts window until that is closed.
	root.addEventListener('keydown', event => {
		if (event.key === 'F7' && !event.ctrlKey && !event.altKey) { step(event.shiftKey ? -1 : 1); event.preventDefault(); event.stopPropagation(); return; }
		if (event.key !== 'Escape' || dialogs.closeDialog || root.querySelector('.rb-dialog-backdrop, .monaco-menu-container, .rb-recorded-menu, .rb-tool-menu') || busy) return;
		if ((event.target as HTMLElement | null)?.closest?.('.find-widget.visible, .suggest-widget.visible')) return;
		event.preventDefault(); event.stopPropagation(); win.close();
	});
	begin(request.kept ?? started()); refresh();
	const [firstLine] = openLines();
	if (firstLine !== undefined) editors.showLine('result', Math.max(0, firstLine - 3));
	editors.focus();
	const resize = new (document.defaultView as typeof globalThis & Window).ResizeObserver(() => { editors.layout(); gapsNow(); });
	resize.observe(panes);
	await win.closed;
	resize.disconnect(); const result = outcome ?? { kept: keep(), isResolved: false }; editors.dispose();
	return result;
}

export interface GitMergeCompareSide { label: string; text: string; uri?: string }
/** Two of the texts of a merge beside each other, in a window over it. The result can be changed there. */
export async function showGitMergeCompare(host: GitMergeHost, request: { title: string; name: string; left: GitMergeCompareSide; right: GitMergeCompareSide; jump?(line: number): Promise<void> }): Promise<void> {
	const frame = await host.open(request.title, { width: 1000, height: 700 }), document = frame.root.ownerDocument, root = gitPart(document, 'section', 'rb-gsh rb-gitm-compare'), dialogs = host.dialogs(frame.root), view = mergeView.compare, bar = () => gitPart(document, 'span', 'rb-gitw-bar');
	root.setAttribute('aria-label', request.title);
	const tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run), jumping = () => void request.jump?.(diff.line());
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => diff.step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => diff.step(1)), jump = tool('edit', 'Jump to Source (F4)', jumping);
	const fold = tool('fold', 'Collapse Unchanged Fragments', () => { view.options.folded = !view.options.folded; apply(); }), differences = gitPart(document, 'span', 'rb-lh-differences'), kinds = gitPart(document, 'span', 'rb-lh-kinds');
	const side = tool('split-horizontal', 'Side-by-side viewer', () => { view.options.columns = 2; apply(); }), single = tool('primitive-square', 'Unified viewer', () => { view.options.columns = 1; apply(); });
	const settings = tool('gear', 'Settings', () => { const box = settings.getBoundingClientRect(); dialogs.menu({ x: box.right - 220, y: box.bottom + 2 }, 'Settings', historySettingRows(view, apply)); });
	const tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'); jump.disabled = !request.jump; kinds.append(side, single); tools.append(previous, next, bar(), jump, bar(), fold, gitPart(document, 'span', 'rb-gitw-fill'), differences, kinds, settings);
	const note = gitPart(document, 'div', 'rb-lh-note'); note.setAttribute('role', 'status'); note.hidden = true; note.append(gitPart(document, 'span', 'codicon codicon-info'), gitPart(document, 'span', '', 'Contents are identical'));
	const titles = gitPart(document, 'div', 'rb-lh-titles'), content = gitPart(document, 'div', 'rb-lh-diff');
	for (const { label, uri } of [request.left, request.right]) { const box = gitPart(document, 'div', `rb-lh-title${uri ? ' rb-lh-own' : ''}`); box.append(gitPart(document, 'span', 'codicon codicon-lock'), gitPart(document, 'span', 'rb-lh-what', label)); titles.append(box); }
	const apply = () => {
		side.setAttribute('aria-pressed', String(view.options.columns === 2)); single.setAttribute('aria-pressed', String(view.options.columns === 1)); fold.setAttribute('aria-pressed', String(view.options.folded));
		content.classList.toggle('rb-lh-lines', view.options.words === 'lines' || view.options.words === 'none'); content.classList.toggle('rb-lh-plain', view.options.words === 'none'); titles.classList.toggle('rb-lh-stacked', view.options.columns === 1);
		diff.options(view.options); diff.layout();
	};
	const counted = () => { const count = diff.count(); differences.textContent = count === undefined ? '' : count ? `${count} difference${count === 1 ? '' : 's'}` : 'No differences'; previous.disabled = next.disabled = !count; note.hidden = count !== 0; };
	root.append(tools, note, titles, content); frame.root.append(root);
	const diff = host.diff(content, counted), sideOf = ({ text, uri }: GitMergeCompareSide): HistorySide => ({ state: 'text', text, name: request.name.split('/').at(-1), ...uri ? { uri } : {} });
	root.addEventListener('keydown', event => {
		if (dialogs.closeDialog || root.ownerDocument.querySelector('.rb-tool-window-context-menu')) return;
		if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey && !(event.target as HTMLElement).closest('.find-widget.visible')) frame.close(); else if (event.key === 'F7') diff.step(event.shiftKey ? -1 : 1); else if (event.key === 'F4' && !event.altKey && request.jump) jumping(); else return;
		event.preventDefault(); event.stopPropagation();
	});
	apply(); await diff.show(sideOf(request.left), sideOf(request.right)); counted(); diff.focus(); frame.focus();
	await frame.closed; diff.dispose();
}

// Whether Show Details lists only the commits of the file, and its files by folder, stays while the IDE runs.
const mergeDetailsView = { isOfFile: true, hasFolders: true };
/** Show Details beside the name of a side: the commits that the side brought, with their files. */
export function showGitMergeDetails(host: GitDialogHost, request: { title: string; read(isAll: boolean): Promise<{ commits: GitMergeCommit[]; isCut: boolean }>; files(id: string): Promise<GitFile[]>; diff(file: GitFile, id: string): void; date(time: string): string }): Promise<true | undefined> {
	return gitDialog<true>(host, { title: request.title, width: 616, height: 500, cancel: null }, (body, frame) => {
		const document = host.root.ownerDocument, left = gitPart(document, 'div', 'rb-gitd-rebase-left'), list = gitPart(document, 'div', 'rb-gitd-rebase-list'), right = gitPart(document, 'div', 'rb-gitd-rebase-right'), tools = gitPart(document, 'div', 'rb-gitd-tools'), note = gitPart(document, 'div', 'rb-gitd-rebase-details');
		let commits: GitMergeCommit[] = [], lead = -1, files: GitFile[] = [], turn = 0;
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Commits');
		const compare = () => { const row = tree.picked().find(item => item.data) ?? tree.rows().find(item => item.data), commit = commits[lead]; if (row && commit) request.diff(row.data as GitFile, commit.id); };
		const tree = createGitTree(document, { label: 'Changed files', empty: 'No changes', open: compare }), show = gitButton(document, 'diff', 'Show Diff', compare);
		const draw = () => { tree.show(gitFileRows(files, { directory: mergeDetailsView.hasFolders })); show.disabled = !files.length; };
		const group = gitButton(document, 'eye', 'Group By', button => { const box = button.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Group By', [{ title: 'Directory', checked: mergeDetailsView.hasFolders, run: () => { mergeDetailsView.hasFolders = !mergeDetailsView.hasFolders; draw(); } }]); });
		tools.append(show, gitPart(document, 'span', 'rb-gitw-bar'), group, gitPart(document, 'span', 'rb-gitw-fill'), gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false)));
		const choose = async (index: number) => {
			const mine = ++turn, commit = commits[lead = Math.max(0, Math.min(commits.length - 1, index))];
			for (const row of list.querySelectorAll<HTMLElement>('[data-id]')) row.setAttribute('aria-selected', String(row.dataset.id === commit?.id)); list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
			note.replaceChildren(...commit ? [gitPart(document, 'div', 'rb-gitw-message', commit.message), gitPart(document, 'div', '', `${gitShortId(commit.id)} ${commit.author} <${commit.email}> ${request.date(commit.time)}`)] : []);
			files = []; draw(); if (!commit) return;
			const found = await request.files(commit.id).catch(error => { frame.say((error as Error).message); return []; }); if (mine === turn) { files = found; draw(); }
		};
		const load = async () => {
			const kept = commits[lead]?.id, mine = ++turn; frame.say();
			try {
				const found = await request.read(!mergeDetailsView.isOfFile); if (mine !== turn) return; commits = found.commits;
				list.replaceChildren(...commits.map(commit => { const row = gitPart(document, 'div', 'rb-gitd-rebase-row', commit.subject); row.setAttribute('role', 'option'); row.dataset.id = commit.id; row.title = commit.subject; return row; }),
					...commits.length ? found.isCut ? [gitPart(document, 'div', 'rb-gitd-rebase-row rb-gitw-detail', `Only the newest ${commits.length} commits are listed`)] : [] : [gitPart(document, 'div', 'rb-gitd-rebase-row rb-gitw-detail', 'No commits')]);
				await choose(commits.findIndex(commit => commit.id === kept));
			} catch (error) { frame.say((error as Error).message); }
		};
		list.addEventListener('mousedown', event => { const index = commits.findIndex(commit => commit.id === (event.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id); if (index >= 0) { event.preventDefault(); list.focus(); void choose(index); } });
		list.addEventListener('keydown', event => { const to = { ArrowDown: lead + 1, ArrowUp: lead - 1, Home: 0, End: commits.length - 1 }[event.key]; if (to === undefined) return; event.preventDefault(); event.stopPropagation(); void choose(to); });
		const only = gitChoice(document, 'checkbox', 'Filter by conflicted file', mergeDetailsView.isOfFile); only.input.addEventListener('change', () => { mergeDetailsView.isOfFile = only.input.checked; void load(); });
		only.row.classList.add('rb-gitm-only'); frame.footer.prepend(only.row);
		left.append(list); right.append(tools, tree.node, note); body.classList.add('rb-gitd-rebase', 'rb-gitm-commits'); body.append(left, right); draw(); void load();
		return { focus: list, read: () => true };
	});
}
// END ROCKETBRAIN GIT MERGE
