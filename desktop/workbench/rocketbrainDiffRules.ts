import type { CancellationToken } from '../../base/common/cancellation.js';
import { stringDiff } from '../../base/common/diff/diff.js';
import { Emitter } from '../../base/common/event.js';
import { DefaultLinesDiffComputer } from '../../editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.js';
import type { IDocumentDiff, IDocumentDiffProvider, IDocumentDiffProviderOptions } from '../../editor/common/diff/documentDiffProvider.js';
import { DetailedLineRangeMapping, RangeMapping } from '../../editor/common/diff/rangeMapping.js';
import { LineRange } from '../../editor/common/core/ranges/lineRange.js';
import { Range } from '../../editor/common/core/range.js';
import type { ITextModel } from '../../editor/common/model.js';

// BEGIN ROCKETBRAIN DIFF RULES
// What the Settings menu of a comparison chooses (Ignore Differences and Highlighting Differences of IntelliJ IDEA 2026.3): Code OSS knows
// None, Trim whitespaces and Words. The others are made here, before the diff editor draws the differences.

/** What makes no difference: nothing, blanks at the ends of a line, any blank, also empty lines, also line breaks and imports. */
export type DiffIgnore = 'none' | 'trim' | 'blanks' | 'lines' | 'formatting';
/** What is marked inside of a changed line, and with split each group of lines that belongs together is a difference of its own. */
export type DiffWords = 'words' | 'lines' | 'split' | 'characters' | 'none';
export interface DiffRules { readonly ignore: DiffIgnore; readonly words: DiffWords }

/** The lines without what makes no difference, and where each of their characters stands: `lines[k]` is line `at[k]`, its character i column `columns[k][i]`. */
interface BareText { readonly lines: string[]; readonly at: number[]; readonly columns: number[][] }
const importLine = /^\s*import\s+(?:static\s+)?[\w.]+(?:\.\*)?(?:\s+as\s+\w+)?\s*;?\s*$/u;
function bare(text: readonly string[], ignore: DiffIgnore): BareText {
	const lines: string[] = [], at: number[] = [], columns: number[][] = [];
	text.forEach((line, index) => {
		if (ignore === 'formatting' && importLine.test(line)) return;
		let left = ''; const places: number[] = []; for (let i = 0; i < line.length; i++) if (!/\s/u.test(line[i])) { left += line[i]; places.push(i + 1); }
		if (!left && ignore !== 'blanks') return; lines.push(left); at.push(index + 1); columns.push(places);
	});
	return lines.length ? { lines, at, columns } : { lines: [''], at: [1], columns: [[]] };
}
/** A range of the bare text in the text itself. It begins at its first character and ends behind its last one. */
function rangeIn(text: BareText, range: Range): Range {
	const behind = (line: number, column: number) => column > 1 ? text.columns[line - 1][column - 2] + 1 : 1, places = text.columns[range.startLineNumber - 1];
	const end = [text.at[range.endLineNumber - 1], behind(range.endLineNumber, range.endColumn)] as const; if (range.isEmpty()) return new Range(...end, ...end);
	return new Range(text.at[range.startLineNumber - 1], range.startColumn <= places.length ? places[range.startColumn - 1] : behind(range.startLineNumber, range.startColumn), ...end);
}
const linesIn = (text: BareText, lines: LineRange) => lines.isEmpty ? LineRange.ofLength(lines.startLineNumber > 1 ? text.at[lines.startLineNumber - 2] + 1 : 1, 0) : new LineRange(text.at[lines.startLineNumber - 1], text.at[lines.endLineNumberExclusive - 2] + 1);
const textIn = (lines: readonly string[], range: Range) => range.startLineNumber === range.endLineNumber ? lines[range.startLineNumber - 1].slice(range.startColumn - 1, range.endColumn - 1)
	: [lines[range.startLineNumber - 1].slice(range.startColumn - 1), ...lines.slice(range.startLineNumber, range.endLineNumber - 1), lines[range.endLineNumber - 1].slice(0, range.endColumn - 1)].join('\n');

/** The differences of two texts without those that `ignore` leaves out. */
export function differencesBy(original: readonly string[], modified: readonly string[], ignore: DiffIgnore, maxComputationTimeMs: number): { changes: DetailedLineRangeMapping[]; quitEarly: boolean } {
	const left = bare(original, ignore), right = bare(modified, ignore), { changes, hitTimeout } = new DefaultLinesDiffComputer().computeDiff(left.lines, right.lines, { ignoreTrimWhitespace: false, maxComputationTimeMs, computeMoves: false });
	const flat = (lines: readonly string[], range: Range) => textIn(lines, range).replaceAll('\n', ''), whole = (text: BareText, lines: LineRange) => text.lines.slice(lines.startLineNumber - 1, lines.endLineNumberExclusive - 1).join('');
	// Where only a line break differs, the change loses that part, and the lines that have no other one.
	const kept = (change: DetailedLineRangeMapping): DetailedLineRangeMapping[] => {
		if (whole(left, change.original) === whole(right, change.modified)) return []; const all = change.innerChanges, parts = all?.filter(part => flat(left.lines, part.originalRange) !== flat(right.lines, part.modifiedRange)); if (!all || !parts?.length || parts.length === all.length) return [change];
		const span = (side: 'originalRange' | 'modifiedRange', lines: readonly string[]) => new LineRange(touched(parts[0][side], lines)[0], touched(parts.at(-1)![side], lines)[1]);
		return [new DetailedLineRangeMapping(parts[0] === all[0] ? new LineRange(change.original.startLineNumber, span('originalRange', left.lines).endLineNumberExclusive) : span('originalRange', left.lines),
			parts[0] === all[0] ? new LineRange(change.modified.startLineNumber, span('modifiedRange', right.lines).endLineNumberExclusive) : span('modifiedRange', right.lines), parts)];
	};
	const wanted = ignore !== 'formatting' ? changes : changes.flatMap(kept);
	return { quitEarly: hitTimeout, changes: wanted.map(change => new DetailedLineRangeMapping(linesIn(left, change.original), linesIn(right, change.modified),
		change.innerChanges?.map(part => new RangeMapping(rangeIn(left, part.originalRange), rangeIn(right, part.modifiedRange))))) };
}

/** How many lines a change of a text has touched. Where seven lines have become three, or three seven, it was seven. */
export function changedLineCount(before: readonly string[], after: readonly string[]): number {
	return new DefaultLinesDiffComputer().computeDiff([...before], [...after], { ignoreTrimWhitespace: false, maxComputationTimeMs: 1000, computeMoves: false }).changes.reduce((sum, change) => sum + Math.max(change.original.length, change.modified.length), 0);
}

/** The lines a part of a change touches. A part that ends at the begin of a line does not touch that one, and one that begins at the end of a line only with its break. */
function touched(part: Range, lines: readonly string[]): [number, number] {
	const isBreak = part.startColumn === lines[part.startLineNumber - 1].length + 1 && part.endLineNumber > part.startLineNumber, from = isBreak ? part.startLineNumber + 1 : part.startLineNumber;
	return [from, part.endColumn === 1 && part.endLineNumber > part.startLineNumber && !isBreak ? part.endLineNumber : part.endLineNumber + 1];
}
/** Split changes: parts of a change that share no line are differences of their own. */
export function splitChange(change: DetailedLineRangeMapping, original: readonly string[], modified: readonly string[]): DetailedLineRangeMapping[] {
	const parts = change.innerChanges ?? []; if (parts.length < 2) return [change];
	const groups: { left: [number, number]; right: [number, number]; parts: RangeMapping[] }[] = [];
	for (const part of parts) {
		const left = touched(part.originalRange, original), right = touched(part.modifiedRange, modified), last = groups.at(-1);
		if (last && (left[0] < last.left[1] || right[0] < last.right[1])) { last.left[1] = Math.max(last.left[1], left[1]); last.right[1] = Math.max(last.right[1], right[1]); last.parts.push(part); }
		else groups.push({ left, right, parts: [part] });
	}
	// The first and the last one take what the change has beside its parts.
	groups[0].left[0] = change.original.startLineNumber; groups[0].right[0] = change.modified.startLineNumber; groups.at(-1)!.left[1] = change.original.endLineNumberExclusive; groups.at(-1)!.right[1] = change.modified.endLineNumberExclusive;
	return groups.map(group => new DetailedLineRangeMapping(new LineRange(...group.left), new LineRange(...group.right), group.parts));
}

const longest = 5000;
/** Characters: the parts of a change by their letters, where Words takes whole words. */
export function byCharacters(change: DetailedLineRangeMapping, original: readonly string[], modified: readonly string[]): DetailedLineRangeMapping {
	const place = (text: string, from: Range, offset: number) => { const before = text.slice(0, offset).split('\n'); return [from.startLineNumber + before.length - 1, (before.length > 1 ? 1 : from.startColumn) + before.at(-1)!.length] as const; };
	return new DetailedLineRangeMapping(change.original, change.modified, change.innerChanges?.flatMap(part => {
		const left = textIn(original, part.originalRange), right = textIn(modified, part.modifiedRange); if (!left || !right || left.length + right.length > longest) return [part];
		return stringDiff(left, right, false).map(one => new RangeMapping(new Range(...place(left, part.originalRange, one.originalStart), ...place(left, part.originalRange, one.originalStart + one.originalLength)),
			new Range(...place(right, part.modifiedRange, one.modifiedStart), ...place(right, part.modifiedRange, one.modifiedStart + one.modifiedLength))));
	}));
}

/** The differences of a comparison by its rules. What Code OSS can do itself is left to `usual`. */
export class DiffRulesProvider implements IDocumentDiffProvider {
	private rules: DiffRules = { ignore: 'none', words: 'words' };
	private readonly changed = new Emitter<void>();
	readonly onDidChange = this.changed.event;
	/** told: whether the lines between the differences are as many on both sides, which empty lines and imports that are left out can change. */
	constructor(private readonly usual: IDocumentDiffProvider, private readonly told: (isEven: boolean) => void = () => undefined) { usual.onDidChange(() => this.changed.fire()); }
	set(rules: DiffRules): void { const { ignore, words } = this.rules; this.rules = { ignore: rules.ignore, words: rules.words }; if (ignore !== rules.ignore || words !== rules.words) this.changed.fire(); }
	async computeDiff(original: ITextModel, modified: ITextModel, options: IDocumentDiffProviderOptions, cancellation: CancellationToken): Promise<IDocumentDiff> {
		const { ignore, words } = this.rules, isOwn = ignore === 'blanks' || ignore === 'lines' || ignore === 'formatting', isFine = words === 'split' || words === 'characters';
		if (!isOwn && !isFine || original.isDisposed() || modified.isDisposed()) { this.told(true); return this.usual.computeDiff(original, modified, options, cancellation); }
		const versions = [original.getVersionId(), modified.getVersionId()], left = original.getLinesContent(), right = modified.getLinesContent();
		const found = isOwn ? { ...differencesBy(left, right, ignore, options.maxComputationTimeMs), identical: left.length === right.length && left.every((line, index) => line === right[index]), moves: [] } : await this.usual.computeDiff(original, modified, options, cancellation);
		// The texts went on while the worker was at it: another question follows.
		if (cancellation.isCancellationRequested || original.isDisposed() || modified.isDisposed() || original.getVersionId() !== versions[0] || modified.getVersionId() !== versions[1]) return found;
		this.told(DetailedLineRangeMapping.inverse(found.changes, left.length, right.length).every(same => same.original.length === same.modified.length));
		return { ...found, changes: words === 'split' ? found.changes.flatMap(change => splitChange(change, left, right)) : words === 'characters' ? found.changes.map(change => byCharacters(change, left, right)) : found.changes };
	}
}
// END ROCKETBRAIN DIFF RULES
