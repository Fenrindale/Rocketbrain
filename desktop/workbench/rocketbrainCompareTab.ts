import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import { historySettingRows } from './rocketbrainLocalHistory.js';
import type { HistoryDiffOptions } from './rocketbrainLocalHistory.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN COMPARE TAB
// What stands above the two texts of a comparison tab, laid out as IntelliJ IDEA 2026.3 shows it (docs/desktop-05530-compare-tab.md):
// the tools with the count of the differences, the note over equal contents, and the names of the sides. rocketbrainCompareTabConnect.ts
// ties it to the diff editor of Code OSS.

/** Code OSS copies the classes of the main window to every window it opens for a tab, but not the styles that stand beside them (main: where they are).
 *  Its title bar stays the one of Code OSS: the rules for ours are made for the main window, and they hide the title. */
export function dressWindow(root: HTMLElement, main: HTMLElement | null): void {
	const own = ':scope > style.rb-workbench-style', styles = root === main || root.querySelector(own) ? undefined : main?.querySelector(own)?.textContent; if (!styles) return;
	const style = main!.ownerDocument.createElement('style'); style.className = 'rb-workbench-style'; style.textContent = styles.replaceAll('.part.titlebar', '.part.titlebar:not(*)'); root.append(style); root.classList.add('rb-workbench');
}

/** Which differences count and how they look, where Code OSS has no setting of its own for it. */
export const comparisonSetting = 'rocketbrain.desktop.comparison';
const ownIgnores = ['blanks', 'lines', 'formatting'] as const, ownWords = ['lines', 'split', 'characters', 'none'] as const;

/** The settings of a document, as far as a comparison reads them. */
export interface CompareConfiguration {
	diffEditor?: { renderSideBySide?: boolean; ignoreTrimWhitespace?: boolean; wordWrap?: string; hideUnchangedRegions?: { enabled?: boolean } };
	editor?: { wordWrap?: string };
	rocketbrain?: { desktop?: { comparison?: unknown } };
}
/** One side: its name above the text, where it is, whether it can only be read, and its line separator where the two sides differ in it. */
export interface CompareSide { name: string; tip: string; isLocked: boolean; end: string }
export interface CompareView {
	left: CompareSide; right: CompareSide; count: number | undefined; same?: 'all' | 'ends';
	hasPrevious: boolean; hasNext: boolean; hasSource: boolean; canSwap: boolean;
	/** The files behind a comparison of Git: which of them is shown, and whether there is one before and after it. */
	files?: { text: string; hasPrevious: boolean; hasNext: boolean };
}
export interface CompareBarHost {
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	step(by: 1 | -1): void; file(by: 1 | -1): void; source(): void; swap(): void; separate(): void;
	choose(next: HistoryDiffOptions): void; resized(): void;
}
export interface CompareBar { readonly node: HTMLElement; show(view: CompareView | undefined): void; options(value: HistoryDiffOptions): void; settings(): void }

/** The choices of the Settings menu. What Code OSS has a setting for stays there, so its own commands go on working. */
export function comparisonOptions(configuration: CompareConfiguration): HistoryDiffOptions {
	const saved = configuration.rocketbrain?.desktop?.comparison, own = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>, diff = configuration.diffEditor ?? {}, wrap = diff.wordWrap ?? 'inherit';
	return { columns: diff.renderSideBySide === false ? 1 : 2, folded: diff.hideUnchangedRegions?.enabled === true,
		ignore: ownIgnores.find(one => one === own.ignore) ?? (diff.ignoreTrimWhitespace ? 'trim' : 'none'), words: ownWords.find(one => one === own.words) ?? 'words',
		blanks: own.blanks === true, numbers: own.numbers !== false, guides: own.guides === true, wrap: wrap === 'inherit' ? (configuration.editor?.wordWrap ?? 'off') !== 'off' : wrap === 'on' };
}

/** What has to be written so that `next` is chosen instead of `now`. */
export function comparisonWrites(now: HistoryDiffOptions, next: HistoryDiffOptions): [key: string, value: unknown][] {
	const writes: [string, unknown][] = [];
	if (now.columns !== next.columns) { writes.push(['diffEditor.renderSideBySide', next.columns === 2]); if (next.columns === 2) writes.push(['diffEditor.useInlineViewWhenSpaceIsLimited', false]); }
	if (now.folded !== next.folded) writes.push(['diffEditor.hideUnchangedRegions.enabled', next.folded]);
	if (now.wrap !== next.wrap) writes.push(['diffEditor.wordWrap', next.wrap ? 'on' : 'off']);
	if ((now.ignore === 'trim') !== (next.ignore === 'trim')) writes.push(['diffEditor.ignoreTrimWhitespace', next.ignore === 'trim']);
	// Only what is not as at first is kept.
	const own = (set: HistoryDiffOptions) => ({ ...(ownIgnores.some(one => one === set.ignore) ? { ignore: set.ignore } : {}), ...(set.words === 'words' ? {} : { words: set.words }), ...(set.blanks ? { blanks: true } : {}), ...(set.numbers ? {} : { numbers: false }), ...(set.guides ? { guides: true } : {}) });
	const kept = own(next); if (JSON.stringify(own(now)) !== JSON.stringify(kept)) writes.push([comparisonSetting, Object.keys(kept).length ? kept : undefined]);
	return writes;
}

/** The options of the editors of a comparison: the blanks, numbers and guides are chosen there, not in the settings of the other editors. */
export function withComparisonOptions<T extends object>(options: T, configuration: CompareConfiguration): T {
	const set = comparisonOptions(configuration), guides = (options as { guides?: object }).guides;
	return Object.assign(options, { ignoreTrimWhitespace: set.ignore === 'trim', renderWhitespace: set.blanks ? 'all' : 'none', guides: { ...guides, indentation: set.guides } }, set.numbers ? {} : { lineNumbers: 'off' });
}

export function createCompareBar(document: Document, host: CompareBarHost): CompareBar {
	const node = gitPart(document, 'div', 'rb-compare-bar'), tool = (icon: string, title: string, run: () => void) => gitButton(document, icon, title, run), line = () => gitPart(document, 'span', 'rb-gitw-bar');
	let set = comparisonOptions({}), shown = '';
	const previous = tool('arrow-up', 'Previous Difference (Shift+F7)', () => host.step(-1)), next = tool('arrow-down', 'Next Difference (F7)', () => host.step(1)), source = tool('edit', 'Jump to Source (F4)', () => host.source());
	const previousFile = tool('arrow-left', 'Compare Previous File (Alt+Shift+Left)', () => host.file(-1)), nextFile = tool('arrow-right', 'Compare Next File (Alt+Shift+Right)', () => host.file(1)), fileCount = gitPart(document, 'span', 'rb-lh-count'), fileTools = gitPart(document, 'span', 'rb-compare-group');
	fileTools.append(previousFile, fileCount, nextFile, line());
	const fold = tool('fold', 'Collapse Unchanged Fragments', () => host.choose({ ...set, folded: !set.folded })), swap = tool('arrow-swap', 'Swap Sides', () => host.swap()), swapTools = gitPart(document, 'span', 'rb-compare-group'); swapTools.append(line(), swap);
	const differences = gitPart(document, 'span', 'rb-lh-differences'), side = tool('split-horizontal', 'Side-by-side viewer', () => host.choose({ ...set, columns: 2 })), single = tool('primitive-square', 'Unified viewer', () => host.choose({ ...set, columns: 1 }));
	differences.setAttribute('role', 'status');
	const kinds = gitPart(document, 'span', 'rb-lh-kinds'); kinds.append(side, single);
	const settings = tool('gear', 'Settings (Ctrl+Shift+D)', () => openSettings());
	const openSettings = () => {
		const box = settings.getBoundingClientRect(), view = { options: { ...set } };
		host.menu({ x: box.left, y: box.bottom }, 'Settings', historySettingRows(view, () => host.choose(view.options), true, () => host.separate()));
	};
	const tools = gitPart(document, 'div', 'rb-gitw-tools rb-lh-tools'); tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', 'Comparison');
	tools.append(previous, next, line(), source, line(), fileTools, fold, swapTools, gitPart(document, 'span', 'rb-gitw-fill'), differences, kinds, settings);
	const note = gitPart(document, 'div', 'rb-lh-note'), noteText = gitPart(document, 'span'), hide = gitPart(document, 'button', 'rb-gitd-link', 'Hide'); hide.type = 'button'; note.setAttribute('role', 'status');
	note.append(gitPart(document, 'span', 'codicon codicon-info'), noteText, hide); hide.addEventListener('click', () => { note.hidden = true; host.resized(); });
	const titles = gitPart(document, 'div', 'rb-lh-titles'), title = (label: string) => {
		const box = gitPart(document, 'div', 'rb-lh-title'), text = gitPart(document, 'span', 'rb-lh-what'), end = gitPart(document, 'span', 'rb-lh-end'); box.setAttribute('aria-label', label); box.append(gitPart(document, 'span', 'codicon codicon-lock'), text, end);
		return (now: CompareSide) => { box.classList.toggle('rb-lh-own', !now.isLocked); text.textContent = now.name; text.title = now.tip; end.textContent = now.end; end.classList.toggle('rb-compare-crlf', now.end === 'CRLF'); return box; };
	};
	const left = title('Left side'), right = title('Right side'), empty: CompareSide = { name: '', tip: '', isLocked: false, end: '' };
	titles.append(left(empty), right(empty)); node.append(tools, note, titles); note.hidden = true;
	return {
		node,
		show(view) {
			node.classList.toggle('rb-compare-empty', !view); left(view?.left ?? empty); right(view?.right ?? empty);
			differences.textContent = view?.count === undefined ? '' : view.count ? `${view.count} difference${view.count === 1 ? '' : 's'}` : 'No differences';
			previous.disabled = !view?.hasPrevious; next.disabled = !view?.hasNext; source.disabled = !view?.hasSource; swapTools.hidden = !view?.canSwap;
			fileTools.hidden = !view?.files; fileCount.textContent = view?.files?.text ?? ''; previousFile.disabled = !view?.files?.hasPrevious; nextFile.disabled = !view?.files?.hasNext;
			// Hide lasts until the contents are other ones, or are equal in another way.
			const about = view?.same ? `${view.same} ${view.left.tip}\n${view.right.tip}` : ''; if (about === shown) return;
			shown = about; note.hidden = !about; noteText.textContent = view?.same === 'ends' ? 'Contents have differences only in line separators' : 'Contents are identical'; host.resized();
		},
		options(value) {
			const stacked = titles.classList.contains('rb-lh-stacked'); set = value;
			side.setAttribute('aria-pressed', String(set.columns === 2)); single.setAttribute('aria-pressed', String(set.columns === 1)); fold.setAttribute('aria-pressed', String(set.folded));
			titles.classList.toggle('rb-lh-stacked', set.columns === 1); if (stacked !== (set.columns === 1)) host.resized();
		},
		settings: openSettings
	};
}
/** How the texts below look: Lines and None leave out the marks inside of a line, None also the lines. */
export function markComparison(content: HTMLElement, { words }: HistoryDiffOptions): void { content.classList.toggle('rb-lh-lines', words === 'lines' || words === 'none'); content.classList.toggle('rb-lh-plain', words === 'none'); }
// END ROCKETBRAIN COMPARE TAB
