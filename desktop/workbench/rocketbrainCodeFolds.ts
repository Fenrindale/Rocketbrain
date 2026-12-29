import { visit as visitFoldJson } from '../../base/common/json.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { EditorContributionInstantiation, registerEditorContribution } from '../../editor/browser/editorExtensions.js';
import { StableEditorScrollState } from '../../editor/browser/stableEditorScroll.js';
import { TokenArray } from '../../editor/common/tokens/lineTokens.js';
import { ILanguageFeaturesService } from '../../editor/common/services/languageFeatures.js';
import { FoldingController } from '../../editor/contrib/folding/browser/folding.js';
import { ICommandService } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { registerThemingParticipant } from '../../platform/theme/common/themeService.js';
import type { IColorTheme, ICssStyleCollector } from '../../platform/theme/common/themeService.js';

// BEGIN ROCKETBRAIN CODE FOLDS
// What is folded when a file is opened, and how a folded place is drawn.
// Every fold of whole lines stays a fold of Code OSS: its folding model hides the lines, draws the arrow, answers the keys,
// opens a fold the caret is put into and keeps the state of a tab. This module asks the extension which places IntelliJ IDEA
// folds on opening, hands them to that model once per file and session, and dresses the first line of a folded place as the
// original draws it: "import ...", "{ statement }" and "{...}" with grey boxes. A dress is made of decorations only: it
// changes no text, and a line without one shows the plain "..." of the model. A fold inside one line (@SuppressWarnings,
// repeated type arguments) is a decoration of its own, since the folding model knows whole lines only.

/** A place the extension wants folded; lines and characters count from 0. */
export interface CodeFold {
	kind: string; startLine: number; endLine: number; startCharacter?: number; endCharacter?: number; placeholder?: string;
	statement?: { line: number; from: number; to: number }; partner?: number;
}
interface CodeFoldSpan { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number; positionLineNumber?: number; positionColumn?: number }
interface CodeFoldDrop { dispose(): void }
interface CodeFoldText {
	uri: { toString(): string };
	getLanguageId(): string;
	getVersionId(): number;
	getValueLength(): number;
	getValue(): string;
	getPositionAt(offset: number): { lineNumber: number; column: number };
	/** Comes back to an earlier number when an edit is undone. */
	getAlternativeVersionId(): number;
	getLineCount(): number;
	getLineContent(line: number): string;
	getLineMaxColumn(line: number): number;
	getOptions(): { tabSize: number };
}
interface CodeFoldMarks { set(marks: readonly { range: CodeFoldSpan; options: object }[]): unknown; clear(): void; getRanges(): CodeFoldSpan[] }
interface CodeFoldCaret { position: { lineNumber: number; column: number }; source?: string }
interface CodeFoldPress {
	event: { leftButton: boolean };
	target: { type: number; position?: { lineNumber: number; column: number } | null; detail?: unknown; element?: { className?: string; offsetLeft?: number } | null };
}
/** A decoration of the text, whoever made it. */
interface CodeFoldSeen {
	range: CodeFoldSpan;
	options: { description?: string; isWholeLine?: boolean; className?: string | null; zIndex?: number; glyphMarginClassName?: string | null; glyphMargin?: { position: number } | null; glyphMarginHoverMessage?: unknown;
		linesDecorationsClassName?: string | null; linesDecorationsTooltip?: string | null; overviewRuler?: { color?: unknown; position?: number } | null };
}
export interface CodeFoldEditor {
	getModel(): CodeFoldText | null;
	getSelections(): CodeFoldSpan[] | null;
	setSelections(selections: readonly object[]): void;
	getVisibleRanges(): CodeFoldSpan[];
	getScrollTop(): number;
	setScrollTop(top: number): void;
	hasPendingScrollAnimation(): boolean;
	getTopForLineNumber(line: number): number;
	hasTextFocus(): boolean;
	createDecorationsCollection(): CodeFoldMarks;
	getDecorationsInRange(range: CodeFoldSpan): readonly CodeFoldSeen[] | null;
	_getViewModel(): { getHiddenAreas(): CodeFoldSpan[] } | null;
	onDidChangeModel(listener: () => void): CodeFoldDrop;
	onDidChangeModelLanguage?(listener: () => void): CodeFoldDrop;
	onDidChangeHiddenAreas(listener: () => void): CodeFoldDrop;
	onDidChangeModelContent(listener: (event: { changes: readonly { range: CodeFoldSpan }[] }) => void): CodeFoldDrop;
	onDidChangeModelTokens(listener: () => void): CodeFoldDrop;
	onDidChangeModelDecorations(listener: () => void): CodeFoldDrop;
	onDidScrollChange(listener: () => void): CodeFoldDrop;
	onDidChangeCursorPosition(listener: (event: CodeFoldCaret) => void): CodeFoldDrop;
	onMouseDown(listener: (event: CodeFoldPress) => void): CodeFoldDrop;
}
interface CodeFoldRegion { startLineNumber: number; endLineNumber: number; isCollapsed: boolean; source?: number }
/** The part of the folding of Code OSS this module uses. */
export interface CodeFoldFolding {
	saveViewState(): { collapsedRegions?: CodeFoldRegion[]; provider?: string; foldedImports?: boolean } | undefined;
	restoreViewState(state: object): void;
	getFoldingModel(): Promise<{ getRegionAtLine(line: number): CodeFoldRegion | null; toggleCollapseState(regions: CodeFoldRegion[]): void } | null> | null;
}
export interface CodeFoldHost {
	run(command: string, ...args: unknown[]): Promise<unknown>;
	setting(key: string): unknown;
	/** Tells the command that is about to run, and the one that has run. */
	beforeCommand(listener: (command: string) => void): CodeFoldDrop;
	afterCommand(listener: (command: string) => void): CodeFoldDrop;
	/** Tells that a setting the look depends on has changed. */
	onSettings(listener: (changed: (key: string) => boolean) => void): CodeFoldDrop;
	/** Remembers the first visible line; what it answers brings the editor back to it. */
	keepTop(): () => void;
	folding(): CodeFoldFolding | null;
	/** An editor of a file tab, not a part of a comparison or of a window inside the text. */
	main(): boolean;
	/** The colours of a piece of a line, in the form an inserted text takes them. */
	colours?(line: number, from: number, to: number): unknown;
}
/** How the first line of a folded place is drawn: its text from column `from` on gives way to the box and what follows it. */
export interface CodeFoldDress { line: number; from: number; box: string; text?: { line: number; from: number; to: number }; tail?: string; suffix?: string }

export const codeFoldBoxClass = 'rocketbrain-fold-box';
export const codeFoldGoneClass = 'rocketbrain-fold-gone';
/** A box that stands for hidden lines; one inside a line does not take the place of the "..." of its line. */
export const codeFoldDressClass = 'rocketbrain-fold-dress';
/** A mark of a hidden line that stands beside the line which shows its statement. desktop/java-gutter-breakpoints.cjs knows it: a click sets no breakpoint. */
export const codeFoldCarriedClass = 'rocketbrain-fold-carried';
export const codeFoldOneLineKey = 'rocketbrain.editor.folding.oneLineMethods';
const codeFoldWarningsKey = 'rocketbrain.editor.folding.suppressWarnings';
const codeFoldClosureKey = 'rocketbrain.editor.folding.closures';
const codeFoldJsonKey = 'rocketbrain.editor.folding.jsonKeyCount', codeFoldFirstKey = 'rocketbrain.editor.folding.jsonFirstKey';
const codeFoldXmlKey = 'rocketbrain.editor.folding.xmlEntities', codeFoldTagKey = 'rocketbrain.editor.folding.xmlTags', codeFoldSqlKey = 'rocketbrain.editor.folding.numericUnderscores';
const codeFoldSql = new Set(['sql', 'duckdb-sql', 'rocketbrain-sqlite', 'rocketbrain-jdbc']);
export const codeFoldCommand = 'rocketbrain.java.defaultFolds';
// The files that got their folds in this window: a tab that is shown again keeps what the user made of them.
export const codeFoldsOpened = new Set<string>();
// Folds that end on the line of their closing brace are ranges of our own; the others are ranges a provider knows too.
const codeFoldOwnRanges: ReadonlySet<string> = new Set(['oneLineMethod', 'methodBody', 'propertyAccessor', 'innerClass', 'anonymousClass', 'closure', 'closureEnd', 'xmlTags']);
// Commands that work on the line of the caret take the lines folded into it along. The first of them work on whole lines, also when
// a part of a line is selected; the others take a selection as it is.
const codeFoldDuplicate = 'editor.action.duplicateSelection', codeFoldMoveUp = 'editor.action.moveLinesUpAction', codeFoldMoveDown = 'editor.action.moveLinesDownAction';
const codeFoldWholeLines: ReadonlySet<string> = new Set(['editor.action.deleteLines', 'editor.action.commentLine', codeFoldMoveUp, codeFoldMoveDown]);
const codeFoldLineCommands: ReadonlySet<string> = new Set([...codeFoldWholeLines, codeFoldDuplicate, 'editor.action.clipboardCutAction',
	'editor.action.clipboardCopyAction', 'rocketbrain.desktop.copyEditorSelection']);
// Behind these the caret is where the command left it, since its lines are gone.
const codeFoldRemovals: ReadonlySet<string> = new Set(['editor.action.deleteLines', 'editor.action.clipboardCutAction']);
const codeFoldOpenCommands: ReadonlySet<string> = new Set(['editor.unfold', 'editor.unfoldRecursively', 'editor.toggleFold', 'editor.unfoldAll']);
// The text Code OSS attaches to a click on an inserted text.
const codeFoldMark = 'rocketbrain.fold';
// InjectedTextCursorStops.None: the caret skips the text.
const codeFoldNoStop = 3;
// MouseTargetType.CONTENT_TEXT, GUTTER_GLYPH_MARGIN and GUTTER_LINE_DECORATIONS. In the last, all but its left edge belongs to the arrow.
const codeFoldTextTarget = 6, codeFoldGlyphTarget = 2, codeFoldEdgeTarget = 4, codeFoldEdge = 4;
// The marks beside the text that are drawn for the line of the statement by themselves (rocketbrainGutterMarks.ts), those of the folding, and
// the offer of a breakpoint under the pointer, which takes no place.
const codeFoldOtherMarks = /^(?:Rocketbrain gutter mark|folding-.*|rocketbrain-fold-.*|breakpoint-helper-decoration)$/;
const codeFoldChange = /\bdirty-diff-glyph\b/, codeFoldProblem = /\bsquiggly-(?:error|warning)\b/;
/**
 * The bar of a bookmark: src/bookmarks-vscode.js draws it on the whole line, not in the gutter. The description names no extension (Code OSS
 * writes the identifier as an object: "exthost-api-[object Object]"), so its blue mark in the left lane of the overview tells it from others.
 */
const codeFoldBar = ({ description, isWholeLine, className, overviewRuler }: CodeFoldSeen['options']): string | undefined => isWholeLine && className && /^exthost-api-/.test(description ?? '') &&
	overviewRuler?.position === 1 && (overviewRuler.color as { id?: string } | undefined)?.id === 'charts.blue' ? className : undefined;
// Only folds near the visible lines are dressed, so a long file costs no more than a short one.
const codeFoldReach = 100;

// Header and annotation labels also apply to ranges the user collapses manually.
// Keep them only for the exact source version; never serialize annotation arguments.
const codeFoldJavaCache = new WeakMap<CodeFoldText, { version: number; labels: Map<number, CodeFold> }>();
function codeFoldJavaLabels(model: CodeFoldText, folds: CodeFold[] | undefined): void {
	const labels = new Map<number, CodeFold>();
	if (Array.isArray(folds)) {
		for (const fold of folds) {
			if (fold.startCharacter !== undefined && fold.startCharacter >= 0 && fold.endLine > fold.startLine &&
				typeof fold.placeholder === 'string' && fold.placeholder.length <= 256) labels.set(fold.startLine + 1, fold);
		}
	}
	codeFoldJavaCache.set(model, { version: model.getVersionId(), labels });
}

function codeFoldJavaDress(model: CodeFoldText, label: CodeFold): CodeFoldDress {
	const line = label.startLine + 1, from = label.startCharacter! + 1, box = label.placeholder!;
	if (!label.statement && label.kind !== 'closureEnd') return { line, from, box };
	// Leave everything following the class (including chained calls) outside the box.
	const last = model.getLineContent(label.endLine + 1), suffix = last.slice(last.indexOf('}') + 1);
	if (label.statement) {
		const text = { ...label.statement, line: label.statement.line + 1 };
		return { line, from, box: `${box} `, text, tail: ' }', suffix };
	}
	return { line, from: Math.min(from, last.indexOf('}') + 1), box, suffix };
}

// The built-in JSON range ends *before* the closing delimiter. Include it for a complete box, so a comma can stay outside
// the box and commands like Duplicate operate on the whole member. Count immediate children, including repeated keys.
interface CodeFoldJsonPair { key: string; value: string }
interface CodeFoldJsonItem { array: boolean; count: number; first?: CodeFoldJsonPair; named?: CodeFoldJsonPair }
interface CodeFoldJsonRange extends CodeFoldJsonItem { start: number; end: number; from: number; comma: number }
const codeFoldJsonCache = new WeakMap<CodeFoldText, { version: number; language: string; ranges: Map<number, CodeFoldJsonRange> }>();
function codeFoldJsonRanges(model: CodeFoldText): Map<number, CodeFoldJsonRange> {
	const version = model.getVersionId(), language = model.getLanguageId(), previous = codeFoldJsonCache.get(model);
	if (previous?.version === version && previous.language === language) return previous.ranges;
	const ranges = new Map<number, CodeFoldJsonRange>();
	codeFoldJsonCache.set(model, { version, language, ranges });
	if (model.getValueLength() > 512 * 1024) return ranges;
	const stack: (CodeFoldJsonItem & { offset: number; key?: string })[] = [], stop = new Error(), source = model.getValue();
	const value = () => { const top = stack.at(-1); if (top?.array) top.count++; };
	const begin = (offset: number, array: boolean) => {
		if (stack.length >= 128) throw stop;
		value();
		stack.push({ offset, array, count: 0 });
	};
	const end = (offset: number) => {
		const item = stack.pop();
		if (!item) throw stop;
		const first = model.getPositionAt(item.offset), last = model.getPositionAt(offset);
		if (last.lineNumber <= first.lineNumber) return;
		const head = model.getLineContent(first.lineNumber), foot = model.getLineContent(last.lineNumber);
		if (head.trimEnd().length !== first.column || !/^\s*[\]}]\s*,?\s*$/.test(foot)) return;
		if (ranges.size >= 5000) throw stop;
		ranges.set(first.lineNumber, { start: first.lineNumber, end: last.lineNumber, from: first.column, comma: foot.indexOf(','),
			array: item.array, count: item.count, first: item.first, named: item.named });
	};
	try {
		visitFoldJson(source, {
			onObjectBegin: offset => begin(offset, false), onArrayBegin: offset => begin(offset, true),
			onObjectProperty: key => { const item = stack[stack.length - 1]; item.key = key; item.count++; },
			onLiteralValue: (_, offset, length) => {
				value();
				const item = stack.at(-1);
				if (item?.key === undefined || item.key.length + length > 256) return;
				const pair = { key: item.key, value: source.slice(offset, offset + length) };
				item.first ??= pair;
				if (item.key === 'id' || item.key === 'name') item.named ??= pair;
			},
			onArrayEnd: end, onObjectEnd: end,
			onError: () => { throw stop; }
		}, { disallowComments: language === 'json', allowTrailingComma: language === 'jsonc' });
	} catch (error) {
		if (error !== stop) throw error;
		ranges.clear();
	}
	return ranges;
}

const codeFoldJsonServices = new WeakSet<ILanguageFeaturesService>();
function codeFoldJsonProvider(features: ILanguageFeaturesService): void {
	if (codeFoldJsonServices.has(features)) return;
	codeFoldJsonServices.add(features);
	features.foldingRangeProvider.register(['json', 'jsonc'], {
		provideFoldingRanges(model) {
			return Array.from(codeFoldJsonRanges(model).values(), ({ start, end }) => ({ start, end })).sort((a, b) => a.start - b.start);
		}
	});
}

function codeFoldJsonDress(model: CodeFoldText, line: number, last: number, counts: boolean, firstKey: boolean): CodeFoldDress | undefined {
	const region = codeFoldJsonRanges(model).get(line);
	if (!region || region.end !== last) return undefined;
	const { from, comma, array, count } = region;
	const pair = firstKey ? region.first : region.named ?? region.first;
	const inside = counts || array ? ` ${count} ${array ? 'element' : 'key'}${count === 1 ? '' : 's'} ` :
		pair ? `${JSON.stringify(pair.key)}: ${pair.value}...` : '...';
	const text = comma < 0 ? undefined : { line: last, from: comma, to: comma + 1 };
	return { line, from, box: array ? `[${inside}]` : `{${inside}}`, text };
}

function codeFoldXmlDress(model: CodeFoldText, line: number, last: number): CodeFoldDress | undefined {
	const head = model.getLineContent(line).trimEnd(), foot = model.getLineContent(last).trim();
	const name = /^\s*<([^\s/<>!?]+)(?:\s[^<]*)?>$/.exec(head)?.[1];
	if (!name || foot !== `</${name}>`) return undefined;
	return { line, from: head.length, box: '...', text: { line, from: head.length - 1, to: head.length } };
}

const codeFoldWidth = (text: string, tabSize: number): number => {
	let cells = 0;
	for (const letter of text) cells = letter === '\t' ? cells + tabSize - cells % tabSize : cells + 1;
	return cells;
};

/** Selections as one text, to see whether they are still the same. */
const codeFoldSign = (selections: readonly CodeFoldSpan[] | null): string =>
	(selections ?? []).map(({ startLineNumber, startColumn, endLineNumber, endColumn }) => [startLineNumber, startColumn, endLineNumber, endColumn].join(':')).join(' ');
/** A place in the form the editor takes selections; a selection made upwards keeps its caret at the start. */
const codeFoldSelection = (span: CodeFoldSpan, isUpwards: boolean): object => isUpwards
	? { selectionStartLineNumber: span.endLineNumber, selectionStartColumn: span.endColumn, positionLineNumber: span.startLineNumber, positionColumn: span.startColumn }
	: { selectionStartLineNumber: span.startLineNumber, selectionStartColumn: span.startColumn, positionLineNumber: span.endLineNumber, positionColumn: span.endColumn };
const codeFoldIsUpwards = (span: CodeFoldSpan): boolean => span.positionLineNumber === span.startLineNumber && span.positionColumn === span.startColumn &&
	(span.startLineNumber !== span.endLineNumber || span.startColumn !== span.endColumn);

/** The dress of the fold that hides the lines after `line` up to `last`; undefined keeps the plain look. */
export function codeFoldDress(lineText: (line: number) => string, line: number, last: number, oneLine: boolean, margin: number, tabSize: number): CodeFoldDress | undefined {
	const head = lineText(line), imports = /^\s*import\s+/.exec(head);
	if (imports) return { line, from: imports[0].length + 1, box: '...' };
	// The brace ends the first line, or stands alone on it or on the next one, as some write a method.
	const isBelow = !!head.trim() && !/\{\s*$/.test(head) && /^\s*\{\s*$/.test(lineText(line + 1)), isAlone = head.trim() === '{';
	const at = isBelow ? line + 1 : line, opening = lineText(at), brace = /\s*\{\s*$/.exec(opening), foot = lineText(last), end = /^\s*\}/.exec(foot);
	if (!brace || !end || last <= at) return undefined;
	// A deeper brace closes a block inside; the one that belongs to this line is still on the screen, below the fold.
	if (codeFoldWidth(end[0].slice(0, -1), tabSize) > codeFoldWidth(/^\s*/.exec(opening)![0], tabSize)) return undefined;
	// What stays of the first line: all before the brace, and the indentation of a brace that stands alone.
	const kept = isBelow ? head.trimEnd().length : isAlone ? head.indexOf('{') : brace.index;
	const body = last === at + 2 ? lineText(at + 1) : '', statement = body.trim(), box = isAlone ? '{ ' : ' { ';
	if (oneLine && statement && foot.trim() === '}' && codeFoldWidth(head.slice(0, kept), tabSize) + box.length + statement.length + 2 <= margin) {
		const from = body.length - body.trimStart().length;
		return { line, from: kept + 1, box, text: { line: at + 1, from, to: from + statement.length }, tail: ' }' };
	}
	// What stands behind the closing brace, as in "});", stays readable.
	const rest = foot.trimEnd().length, text = rest > end[0].length ? { line: last, from: end[0].length, to: rest } : undefined;
	return isBelow ? { line, from: kept + 1, box: ' {...}', text } : { line, from: head.lastIndexOf('{') + 1, box: '{...}', text };
}

/** The rules of the look; without colours of the theme for folded text the boxes are grey. */
export function codeFoldStyles(box: string, ink: string): string[] {
	return [
		`.monaco-editor .${codeFoldBoxClass}, .monaco-editor .inline-folded:after { background-color: ${box}; color: ${ink}; }`,
		'.monaco-editor .inline-folded:after { content: "..."; margin: 0; line-height: inherit; }',
		// The real text of a folded place keeps its nodes, so every column can still be measured, but takes no room.
		`.monaco-editor .${codeFoldGoneClass} { font-size: 0; }`,
		`.monaco-editor .view-line:has(.${codeFoldDressClass}) .inline-folded:after { content: none; }`,
	];
}

// A body of one line that is folded: the line of its statement -> the line that shows it, for each editor.
const codeFoldStatements = new WeakMap<object, ReadonlyMap<number, number>>(), codeFoldStatementListeners = new Set<(editor: object) => void>();
/** The line on which the editor shows a line of its text: the first one of a folded body of one line for the statement in it, else its own. */
export const codeFoldLineOf = (editor: object, line: number): number => codeFoldStatements.get(editor)?.get(line) ?? line;
/** Tells an editor in which other statements are shown so, or no longer. */
export function onCodeFoldLines(listener: (editor: object) => void): CodeFoldDrop { codeFoldStatementListeners.add(listener); return { dispose: () => { codeFoldStatementListeners.delete(listener); } }; }

export class CodeFolds {
	private readonly drops: CodeFoldDrop[] = [];
	private readonly dresses: CodeFoldMarks;
	private readonly inline: CodeFoldMarks;
	private readonly wrappers: CodeFoldMarks;
	/** The placeholders of the folds inside a line, in the order of their marks. */
	private placeholders: string[] = [];
	/** The texts these folds hide. */
	private insides: string[] = [];
	/** First line of a dressed fold -> the column its hidden text starts at. */
	private dressed = new Map<number, number>();
	private drawn = '';
	private stale = false;
	private caretLine = 0;
	private turn = 0;
	private inlineRequest = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private validateTimer: ReturnType<typeof setTimeout> | undefined;
	private javaTimer: ReturnType<typeof setTimeout> | undefined;
	private javaRequest = 0;
	/** The places of the user's selections while a command works on the lines folded into them. */
	private readonly places: CodeFoldMarks;
	/** The first lines of all folds at the last look, and which of the folds the user has closed. What a problem opens is only what this module closed. */
	private readonly known: CodeFoldMarks;
	private isUsers: boolean[] = [];
	/** The folds that are new at the next look are those of opening or of the state of the tab. */
	private isOurs = true;
	private statements = '';
	private taken: { command: string; version: number; wide: string; own: { isWide: boolean; isUpwards: boolean; at: object }[] } | undefined;
	/** State of the text -> the selections a command was given or left there, and those of the user, for Undo and Redo. */
	private readonly given = new Map<number, { wide: string; own: object[] }>();
	/** The selections change because of this module, not because of the user. */
	private isOwn = false;

	constructor(private readonly editor: CodeFoldEditor, private readonly host: CodeFoldHost) {
		this.dresses = editor.createDecorationsCollection();
		this.inline = editor.createDecorationsCollection();
		this.wrappers = editor.createDecorationsCollection();
		this.places = editor.createDecorationsCollection();
		this.known = editor.createDecorationsCollection();
		const soon = () => this.soon();
		this.drops.push(editor.onDidChangeModel(() => this.shown()), editor.onDidChangeHiddenAreas(soon), editor.onDidChangeModelContent(event => this.edited(event.changes)), editor.onDidScrollChange(soon),
			editor.onDidChangeModelTokens(() => { this.stale = true; this.soon(); }), editor.onDidChangeModelDecorations(() => { if (this.dressed.size) this.soon(); }), editor.onDidChangeCursorPosition(event => this.caret(event)),
			editor.onMouseDown(event => this.pressed(event)), host.beforeCommand(command => this.before(command)), host.afterCommand(command => this.after(command)), host.onSettings(changed => {
				this.soon();
				const model = editor.getModel(), language = model?.getLanguageId();
				if (!model || !language || !host.main()) return;
				if (language === 'java' && (changed(codeFoldWarningsKey) || changed(codeFoldClosureKey))) {
					if (changed(codeFoldClosureKey) && host.setting(codeFoldClosureKey) === false) {
						void this.openAll(this.wrappers.getRanges().map(range => range.startLineNumber));
						this.wrappers.clear();
					}
					codeFoldJavaCache.delete(model);
					this.javaRequest++;
				}
				if (language === 'xml' && changed(codeFoldXmlKey) || codeFoldSql.has(language) && changed(codeFoldSqlKey)) {
					this.inlineRequest++;
					clearTimeout(this.validateTimer);
					this.setInline([]);
					if (this.inlineEnabled(language)) void this.ask(model, model.uri.toString(), this.turn, true);
				}
			}));
		if (editor.onDidChangeModelLanguage) this.drops.push(editor.onDidChangeModelLanguage(() => {
			const model = editor.getModel();
			if (model) codeFoldsOpened.delete(model.uri.toString());
			this.shown();
		}));
		this.shown();
	}

	dispose(): void {
		clearTimeout(this.timer); clearTimeout(this.validateTimer); clearTimeout(this.javaTimer); this.turn++;
		for (const drop of this.drops.splice(0)) drop.dispose();
		this.dresses.clear(); this.inline.clear(); this.places.clear(); this.known.clear(); this.wrappers.clear();
		codeFoldStatements.delete(this.editor);
	}

	/** The folds inside a line travel with the state of the tab, and which of the others the user closed; those are kept by Code OSS. */
	saveViewState(): { inline?: [number, number, number, string, string][]; closed?: number[]; language?: string; slots?: [number, number, number][] } | undefined {
		const model = this.editor.getModel(), ranges = this.inline.getRanges(), closed = this.known.getRanges().filter((_, at) => this.isUsers[at]).map(range => range.startLineNumber);
		if (!model || !ranges.length && !closed.length) return undefined;
		// Keep only coordinates for SQL and XML. Rebuild their labels from the current tokens before showing anything.
		const language = model.getLanguageId();
		if (language === 'xml' || codeFoldSql.has(language)) {
			return { ...closed.length && { closed }, language, slots: ranges.map(range => [range.startLineNumber, range.startColumn, range.endColumn]) };
		}
		return { ...closed.length && { closed }, inline: ranges.map((range, at) => [range.startLineNumber, range.startColumn, range.endColumn,
			model.getLineContent(range.startLineNumber).slice(range.startColumn - 1, range.endColumn - 1), this.placeholders[at]]) };
	}

	restoreViewState(state: unknown): void {
		const model = this.editor.getModel(), { inline: saved, closed, language, slots } = (state ?? {}) as { inline?: unknown; closed?: unknown; language?: unknown; slots?: unknown };
		if (!model || !this.host.main()) return;
		if (Array.isArray(closed)) this.learn(closed.filter(line => Number.isInteger(line) && line >= 1 && line <= model.getLineCount()).map(line => ({ line, isUsers: true })));
		if (typeof language === 'string' && language === model.getLanguageId() && (language === 'xml' || codeFoldSql.has(language)) && Array.isArray(slots)) {
			this.inlineRequest++;
			this.setInline([]);
			if (this.inlineEnabled(language) && slots.length && slots.length <= 2000) {
				const positions = new Set(slots.filter(slot => Array.isArray(slot) && slot.length === 3 && slot.every(Number.isInteger)).map(slot => slot.join(':')));
				void this.ask(model, model.uri.toString(), this.turn, true, positions);
			}
			return;
		}
		if (model.getLanguageId() !== 'java' || !Array.isArray(saved)) return;
		const marks: { span: CodeFoldSpan; placeholder: string }[] = [];
		for (const row of saved) {
			if (!Array.isArray(row)) continue;
			const [line, from, to, text, placeholder] = row as [number, number, number, string, string];
			// A text that has changed since is shown as it is.
			if (line >= 1 && line <= model.getLineCount() && to > from && typeof placeholder === 'string' && model.getLineContent(line).slice(from - 1, to - 1) === text) {
				marks.push({ span: { startLineNumber: line, startColumn: from, endLineNumber: line, endColumn: to }, placeholder });
			}
		}
		this.setInline(marks);
	}

	/** Draws the dresses now; changes of the editor ask for it through a timer of their own. */
	refresh(): void {
		clearTimeout(this.timer); this.timer = undefined;
		const model = this.editor.getModel(), view = this.editor._getViewModel();
		const marks: { range: CodeFoldSpan; options: object }[] = [], dressed = new Map<number, number>(), statements = new Map<number, number>(), troubled: number[] = [];
		let sign = '';
		if (model && view && this.host.main()) {
			const json = model.getLanguageId() === 'json' || model.getLanguageId() === 'jsonc';
			const java = model.getLanguageId() === 'java', cached = java ? codeFoldJavaCache.get(model) : undefined;
			const labels = cached?.version === model.getVersionId() ? cached.labels : undefined;
			if (java && !labels && this.wrappers.getRanges().length) this.refreshJava(model);
			const visible = this.editor.getVisibleRanges(), top = (visible[0]?.startLineNumber ?? 1) - codeFoldReach, bottom = (visible.at(-1)?.endLineNumber ?? 0) + codeFoldReach;
			const oneLine = this.host.setting(codeFoldOneLineKey) !== false, margin = Number(this.host.setting('editor.wordWrapColumn')) || 120, tabSize = model.getOptions().tabSize;
			const piece = (content: string, boxed: boolean, colours?: unknown) => ({ content, cursorStops: codeFoldNoStop, attachedData: codeFoldMark,
				...(boxed ? { inlineClassName: `${codeFoldBoxClass} ${codeFoldDressClass}`, inlineClassNameAffectsLetterSpacing: true } : { tokens: colours }) });
			// A fold that was not there at the last look, and that this module has not made, is one the user has closed.
			const areas = view.getHiddenAreas(), before = new Map(this.known.getRanges().map((range, at) => [range.startLineNumber, this.isUsers[at]]));
			const folds = areas.filter(area => area.startLineNumber > 1).map(({ startLineNumber }) => ({ line: startLineNumber - 1, isUsers: before.get(startLineNumber - 1) ?? !this.isOurs }));
			if (labels?.size) {
				const hidden = new Set(areas.map(area => area.startLineNumber - 1));
				for (const area of areas) {
					const line = area.startLineNumber - 1, label = labels.get(line);
					if (label?.partner === undefined || label.endLine + 1 !== area.endLineNumber || hidden.has(label.partner + 1)) continue;
					const other = labels.get(label.partner + 1);
					if (other?.partner !== line - 1) continue;
					// Opening either box reveals the entire wrapper. Collapsing one
					// manually also collapses its matching brace, unless the caret is there.
					if (before.has(label.partner + 1)) void this.openAll([line]);
					else if (!before.has(line)) this.fold(model, [other]);
				}
			}
			// Those under a larger fold, as in a class that was closed, are the same ones when it is opened again.
			for (const [line, isUsers] of before) if (areas.some(area => line >= area.startLineNumber && line <= area.endLineNumber)) folds.push({ line, isUsers });
			if (folds.length !== before.size || folds.some(fold => before.get(fold.line) !== fold.isUsers)) this.learn(folds);
			this.isOurs = false; const closed = new Set(folds.filter(fold => fold.isUsers).map(fold => fold.line));
			for (const area of areas) {
				const line = area.startLineNumber - 1;
				if (line < 1 || line < top || line > bottom || area.endLineNumber > model.getLineCount()) continue;
				if (java && !labels && /^(?:\s*(?:@|\/[*/]|\})|.*\bnew\s)/.test(model.getLineContent(line))) this.refreshJava(model);
				const label = labels?.get(line);
				const dress: CodeFoldDress | undefined = label && label.endLine + 1 === area.endLineNumber ?
					codeFoldJavaDress(model, label) :
					json ? codeFoldJsonDress(model, line, area.endLineNumber, this.host.setting(codeFoldJsonKey) !== false, this.host.setting(codeFoldFirstKey) === true) :
					model.getLanguageId() === 'xml' ? codeFoldXmlDress(model, line, area.endLineNumber) :
					codeFoldDress(at => model.getLineContent(at), line, area.endLineNumber, oneLine, margin, tabSize);
				if (!dress) continue;
				const end = model.getLineMaxColumn(line), text = dress.text ? model.getLineContent(dress.text.line).slice(dress.text.from, dress.text.to) : '';
				marks.push({ range: { startLineNumber: line, startColumn: dress.from, endLineNumber: line, endColumn: end }, options: { description: 'rocketbrain-fold-dress',
					// Behind a header whose brace is on the next line there is no text to hide, only the box to show.
					inlineClassName: codeFoldGoneClass, inlineClassNameAffectsLetterSpacing: true, showIfCollapsed: true, before: piece(dress.box, true) } });
				if (text || dress.tail) {
					marks.push({ range: { startLineNumber: line, startColumn: end, endLineNumber: line, endColumn: end }, options: { description: 'rocketbrain-fold-dress', showIfCollapsed: true,
						before: text ? piece(text, false, this.host.colours?.(dress.text!.line, dress.text!.from, dress.text!.to)) : undefined, after: dress.tail ? piece(dress.tail, true) : undefined } });
				}
				if (dress.suffix) {
					marks.push({ range: { startLineNumber: line, startColumn: end, endLineNumber: line, endColumn: end }, options: {
						description: 'rocketbrain-fold-dress', showIfCollapsed: true, after: piece(dress.suffix, false) } });
				}
				dressed.set(line, dress.from);
				sign += `${line}:${dress.from}:${end}:${dress.box}:${text}:${dress.tail ?? ''}:${dress.suffix ?? ''}\n`;
				if (!dress.tail) continue;
				// A statement that can be read is read as it is: what is wrong with it is shown at its own place, and what the gutter says of it here.
				statements.set(dress.text!.line, line);
				const seen = this.seen(line + 1, area.endLineNumber);
				if (!closed.has(line) && this.hasProblem(seen, line)) { troubled.push(line); continue; }
				for (const options of this.carried(line, seen)) {
					marks.push({ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options });
					sign += `${options.glyphMarginClassName ?? ''}@${options.glyphMargin?.position ?? ''}:${options.linesDecorationsClassName ?? ''}:${options.className ?? ''}\n`;
				}
			}
		}
		this.dressed = dressed;
		if (sign !== this.drawn || this.stale && marks.length) { this.drawn = sign; this.dresses.set(marks); }
		this.stale = false;
		const shown = [...statements].join(' ');
		if (shown !== this.statements) { this.statements = shown; codeFoldStatements.set(this.editor, statements); for (const listener of [...codeFoldStatementListeners]) listener(this.editor); }
		if (troubled.length) void this.openAll(troubled);
		// A fold inside a line that an edit emptied or spread over lines is gone.
		const ranges = this.inline.getRanges();
		if (ranges.some(range => range.startLineNumber !== range.endLineNumber || range.endColumn <= range.startColumn)) this.dropInline(range => range.startLineNumber !== range.endLineNumber || range.endColumn <= range.startColumn);
	}

	/** The decorations that a run of lines has. */
	private seen(from: number, to: number): readonly CodeFoldSeen[] {
		return this.editor.getDecorationsInRange({ startLineNumber: from, startColumn: 1, endLineNumber: to, endColumn: this.editor.getModel()?.getLineMaxColumn(to) ?? 1 }) ?? [];
	}

	/** Whether an error or a warning begins behind the first line of a fold: neither its wave nor its text could be seen. */
	private hasProblem(seen: readonly CodeFoldSeen[], line: number): boolean {
		return seen.some(({ range, options }) => range.startLineNumber > line && codeFoldProblem.test(options.className ?? ''));
	}

	/** What stands beside the hidden lines, for the line that shows their statement: a change, a breakpoint and what else is in the gutter, and the bar of a bookmark. */
	private carried(line: number, seen: readonly CodeFoldSeen[]): CodeFoldSeen['options'][] {
		const others = seen.filter(({ options }) => (options.linesDecorationsClassName || options.glyphMarginClassName || codeFoldBar(options)) && !codeFoldOtherMarks.test(options.description ?? '')); if (!others.length) return [];
		const lane = (options: CodeFoldSeen['options']) => options.glyphMargin?.position ?? 2 /* the middle */, edges = new Set<string>(), lanes = new Set<number>(), bars = new Set<string | undefined>([undefined]);
		// One change is as good as another, and a lane shows one mark.
		const edge = (name: string) => codeFoldChange.test(name) ? 'change' : name;
		for (const { options } of this.seen(line, line)) {
			if (codeFoldOtherMarks.test(options.description ?? '')) continue;
			if (options.linesDecorationsClassName) edges.add(edge(options.linesDecorationsClassName)); if (options.glyphMarginClassName) lanes.add(lane(options)); bars.add(codeFoldBar(options));
		}
		const marks: CodeFoldSeen['options'][] = [], description = 'rocketbrain-fold-carried';
		for (const { options } of [...others].sort((a, b) => (b.options.zIndex ?? 0) - (a.options.zIndex ?? 0) || a.range.startLineNumber - b.range.startLineNumber)) {
			const { linesDecorationsClassName: side, glyphMarginClassName: glyph } = options, bar = codeFoldBar(options);
			if (side && !edges.has(edge(side))) { edges.add(edge(side)); marks.push({ description, linesDecorationsClassName: `${side} ${codeFoldCarriedClass}`, linesDecorationsTooltip: options.linesDecorationsTooltip }); }
			if (glyph && !lanes.has(lane(options))) { lanes.add(lane(options)); marks.push({ description, glyphMarginClassName: `${glyph} ${codeFoldCarriedClass}`, glyphMargin: { position: lane(options) }, glyphMarginHoverMessage: options.glyphMarginHoverMessage, zIndex: options.zIndex }); }
			if (!bars.has(bar)) { bars.add(bar); marks.push({ description, isWholeLine: true, className: bar }); }
		}
		return marks;
	}

	/** Remembers the folds of this look; their marks move with the text until the next one. */
	private learn(folds: readonly { line: number; isUsers: boolean }[]): void {
		const model = this.editor.getModel(); if (!model) return;
		this.isUsers = folds.map(fold => fold.isUsers);
		this.known.set(folds.map(({ line }) => ({ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: model.getLineMaxColumn(line) }, options: { description: 'rocketbrain-fold-known', stickiness: 1 } })));
	}

	private edited(changes: readonly { range: CodeFoldSpan }[]): void {
		// Lines replaced as one piece, as when the file has changed on disk, leave the marks among them on whatever stands at their old places.
		const language = this.editor.getModel()?.getLanguageId() ?? '';
		clearTimeout(this.javaTimer); this.javaTimer = undefined;
		if (language === 'xml' || codeFoldSql.has(language) || changes.some(({ range }) => range.endLineNumber > range.startLineNumber)) this.dropInline((range, at) => this.inside(range) !== this.insides[at]);
		else this.insides = this.inline.getRanges().map(range => this.inside(range));
		this.validateInline();
		this.soon();
	}

	// After editing or returning to a tab, update visible labels without applying opening defaults again.
	private refreshJava(model: CodeFoldText): void {
		if (this.javaTimer !== undefined) return;
		const turn = this.turn, version = model.getVersionId();
		this.javaTimer = setTimeout(async () => {
			const request = ++this.javaRequest;
			const answer = await this.host.run(codeFoldCommand, model.uri.toString(), { suppressWarnings: this.host.setting(codeFoldWarningsKey) !== false, closures: this.host.setting(codeFoldClosureKey) !== false })
				.catch(() => undefined) as { version: number; javaLabels?: CodeFold[] } | undefined;
			if (turn !== this.turn || this.editor.getModel() !== model || model.getVersionId() !== version) return;
			this.javaTimer = undefined;
			if (request !== this.javaRequest) { this.soon(); return; }
			if (answer?.version !== version || model.getLanguageId() !== 'java') return;
			this.javaLabels(model, answer.javaLabels);
			this.soon();
		}, 150);
	}

	// A changed declaration can invalidate an entire pair. Never leave the old
	// wrapper collapsed around a different class, or close a newly eligible one.
	private javaLabels(model: CodeFoldText, folds: CodeFold[] | undefined): void {
		codeFoldJavaLabels(model, folds);
		const labels = codeFoldJavaCache.get(model)!.labels;
		const old = this.wrappers.getRanges();
		const invalid = old.filter(range => {
			const label = labels.get(range.startLineNumber);
			return !label || label.endLine + 1 !== range.endLineNumber || label.kind !== 'closure' && label.kind !== 'closureEnd';
		});
		if (invalid.length) void this.openAll(invalid.map(range => range.startLineNumber));
		const wrappers = [...labels.values()].filter(label => label.kind === 'closure' || label.kind === 'closureEnd');
		if (old.length || wrappers.length) this.wrappers.set(wrappers.map(label => ({
			range: { startLineNumber: label.startLine + 1, startColumn: 1, endLineNumber: label.endLine + 1, endColumn: model.getLineMaxColumn(label.endLine + 1) },
			options: { description: 'rocketbrain-fold-wrapper', stickiness: 1 }
		})));
	}

	private inlineEnabled(language: string): boolean {
		return language === 'xml' ? this.host.setting(codeFoldXmlKey) !== false : !codeFoldSql.has(language) || this.host.setting(codeFoldSqlKey) === true;
	}

	// The spelling can stay the same while a number becomes part of a string, or an entity moves into a comment.
	// Only remove stale marks. Never close a place that the user has opened to edit.
	private validateInline(): void {
		clearTimeout(this.validateTimer);
		const model = this.editor.getModel(), language = model?.getLanguageId(), turn = this.turn, request = this.inlineRequest;
		if (!model || !language || !this.insides.length || language !== 'xml' && !codeFoldSql.has(language)) return;
		this.validateTimer = setTimeout(async () => {
			if (this.turn !== turn || !this.insides.length) return;
			const version = model.getVersionId();
			const answer = await this.host.run(codeFoldCommand, model.uri.toString(), this.settings(language, true)).catch(() => undefined) as { version: number; folds: CodeFold[] } | undefined;
			if (turn !== this.turn || request !== this.inlineRequest || model !== this.editor.getModel() || model.getVersionId() !== version) return;
			const valid = new Set(answer?.version === version && Array.isArray(answer.folds) ? answer.folds.map(fold => `${fold.startLine}:${fold.startCharacter}:${fold.endCharacter}:${fold.placeholder}`) : []);
			this.dropInline((range, at) => !valid.has(`${range.startLineNumber - 1}:${range.startColumn - 1}:${range.endColumn - 1}:${this.placeholders[at]}`));
		}, 150);
	}

	private inside(range: CodeFoldSpan): string {
		return range.startLineNumber === range.endLineNumber ? this.editor.getModel()?.getLineContent(range.startLineNumber).slice(range.startColumn - 1, range.endColumn - 1) ?? '' : '';
	}

	private soon(): void {
		if (this.timer === undefined) this.timer = setTimeout(() => this.refresh(), 0);
	}

	/** Another text is shown: it is dressed, and a file that is new to this window gets the folds of opening. */
	private shown(): void {
		const model = this.editor.getModel(), turn = ++this.turn;
		clearTimeout(this.validateTimer);
		clearTimeout(this.javaTimer); this.javaTimer = undefined;
		this.setInline([]); this.dresses.clear(); this.wrappers.clear(); this.dressed.clear(); this.drawn = '';
		this.places.clear(); this.taken = undefined; this.given.clear(); this.known.clear(); this.isUsers = []; this.isOurs = true;
		this.caretLine = this.editor.getSelections()?.[0]?.positionLineNumber ?? 0;
		if (!model || !this.host.main()) return;
		this.soon();
		const key = model.uri.toString(), language = model.getLanguageId();
		const cached = language === 'java' && codeFoldJavaCache.get(model);
		if (cached && cached.version === model.getVersionId()) this.javaLabels(model, [...cached.labels.values()]);
		if (codeFoldSql.has(language) ? !this.inlineEnabled(language) : language !== 'java' && language !== 'xml') return;
		if (codeFoldsOpened.has(key)) return;
		codeFoldsOpened.add(key);
		void this.ask(model, key, turn);
	}

	private settings(language: string, inlineOnly: boolean): object | undefined {
		if (language === 'xml') return { xmlEntities: this.inlineEnabled(language), xmlTags: !inlineOnly && this.host.setting(codeFoldTagKey) === true };
		if (codeFoldSql.has(language)) return { numericUnderscores: this.inlineEnabled(language) };
		return undefined;
	}

	private async ask(model: CodeFoldText, key: string, turn: number, inlineOnly = false, positions?: ReadonlySet<string>): Promise<void> {
		const language = model.getLanguageId(), request = this.inlineRequest, version = model.getVersionId();
		// The extension may still be starting, and its copy of the text may lag behind an edit.
		for (let attempt = 0; attempt < 12; attempt++) {
			let answer: { version?: number; folds?: CodeFold[]; javaLabels?: CodeFold[] } | undefined;
			try { answer = await this.host.run(codeFoldCommand, key, this.settings(language, inlineOnly)) as typeof answer; } catch { answer = undefined; }
			// The tab was left before its folds came: it gets them the next time it is shown.
			if (turn !== this.turn || this.editor.getModel() !== model) { codeFoldsOpened.delete(key); return; }
			if (model.getLanguageId() !== language || inlineOnly && request !== this.inlineRequest || positions && version !== model.getVersionId()) return;
			if (answer && Array.isArray(answer.folds) && answer.version === model.getVersionId()) {
				if (language === 'java') this.javaLabels(model, answer.javaLabels);
				const inline = request === this.inlineRequest && this.inlineEnabled(language);
				this.fold(model, answer.folds.filter(fold => fold.startLine !== fold.endLine ? !inlineOnly : inline &&
					(!positions || fold.startCharacter !== undefined && fold.endCharacter !== undefined &&
						positions.has(`${fold.startLine + 1}:${fold.startCharacter + 1}:${fold.endCharacter + 1}`))));
				return;
			}
			await new Promise(done => setTimeout(done, 500 * (attempt + 1)));
			if (turn !== this.turn || this.editor.getModel() !== model) { codeFoldsOpened.delete(key); return; }
		}
	}

	/** Folds the places of opening on top of what the tab already shows; a place the caret stands in stays open. */
	fold(model: CodeFoldText, folds: readonly CodeFold[]): void {
		const selections = this.editor.getSelections() ?? [], lines = model.getLineCount();
		const regions: object[] = [], inside: { span: CodeFoldSpan; placeholder: string }[] = [];
		const protectedLines = new Set<number>();
		for (const fold of folds) {
			if (fold.partner !== undefined && selections.some(selection => selection.startLineNumber <= fold.endLine + 1 &&
				(selection.endLineNumber > fold.startLine + 1 || selection.endLineNumber === fold.startLine + 1 && selection.endColumn > (fold.startCharacter ?? 0)))) {
				protectedLines.add(fold.partner);
			}
		}
		let imports = false;
		for (const fold of folds) {
			const line = fold.startLine + 1, last = fold.endLine + 1;
			if (!(line >= 1 && last >= line && last <= lines)) continue;
			if (last > line) {
				imports ||= fold.kind === 'imports';
				if (selections.some(selection => selection.startLineNumber <= last && (selection.endLineNumber > line ||
					selection.endLineNumber === line && fold.startCharacter !== undefined && selection.endColumn > fold.startCharacter))) continue;
				if (fold.partner !== undefined && protectedLines.has(fold.startLine)) continue;
				if ((fold.kind === 'oneLineMethod' || fold.statement) && this.hasProblem(this.seen(line + 1, last), line)) continue;
				regions.push({ startLineNumber: line, endLineNumber: last, isCollapsed: true, source: codeFoldOwnRanges.has(fold.kind) ? 1 : 0 });
			} else if (fold.placeholder && fold.startCharacter !== undefined && fold.endCharacter !== undefined && fold.endCharacter > fold.startCharacter) {
				const span = { startLineNumber: line, startColumn: fold.startCharacter + 1, endLineNumber: line, endColumn: fold.endCharacter + 1 };
				if (span.endColumn > model.getLineMaxColumn(line) || selections.some(selection => selection.startLineNumber <= line && selection.endLineNumber >= line &&
					(selection.endLineNumber > line || selection.endColumn > span.startColumn) && (selection.startLineNumber < line || selection.startColumn < span.endColumn))) continue;
				inside.push({ span, placeholder: fold.placeholder });
			}
		}
		const folding = this.host.folding();
		if (folding && (regions.length || imports)) {
			// The state Code OSS restores for a tab takes ranges on top of the present ones. What becomes of the imports is decided here, so it
			// does not fold them again: not those that are folded now, and not those the caret stands in.
			const state = folding.saveViewState();
			this.isOurs = true;
			this.keepPlace(() => folding.restoreViewState({ collapsedRegions: regions, lineCount: lines, provider: state?.provider, foldedImports: imports || !!state?.foldedImports }));
		}
		const kept = this.inline.getRanges().map((span, at) => ({ span, placeholder: this.placeholders[at] }));
		const known = new Set(kept.map(mark => `${mark.span.startLineNumber}:${mark.span.startColumn}`));
		this.setInline([...kept, ...inside.filter(mark => !known.has(`${mark.span.startLineNumber}:${mark.span.startColumn}`))]);
		this.soon();
	}

	/** Hides lines without moving what the user looks at: the line of the caret if it is in view, as after Go to Declaration, else the first line. */
	private keepPlace(hide: () => void): void {
		const { editor } = this, caret = editor.getSelections()?.[0], line = caret?.positionLineNumber ?? caret?.startLineNumber ?? 0;
		if (editor.hasPendingScrollAnimation() || !editor.getVisibleRanges().some(range => line >= range.startLineNumber && line <= range.endLineNumber)) {
			const back = this.host.keepTop();
			hide(); back();
			return;
		}
		const above = editor.getTopForLineNumber(line) - editor.getScrollTop();
		hide();
		editor.setScrollTop(editor.getTopForLineNumber(line) - above);
	}

	private setInline(marks: readonly { span: CodeFoldSpan; placeholder: string }[]): void {
		this.placeholders = marks.map(mark => mark.placeholder);
		this.inline.set(marks.map(mark => ({ range: mark.span, options: { description: 'rocketbrain-fold-inline', inlineClassName: codeFoldGoneClass, inlineClassNameAffectsLetterSpacing: true,
			// TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges: what is typed beside a folded place is not part of it.
			stickiness: 1, before: { content: mark.placeholder, inlineClassName: codeFoldBoxClass, inlineClassNameAffectsLetterSpacing: true, cursorStops: codeFoldNoStop, attachedData: codeFoldMark } } })));
		this.insides = marks.map(mark => this.inside(mark.span));
	}

	/** Opens the folds inside a line that `gone` names. */
	private dropInline(gone: (range: CodeFoldSpan, at: number) => boolean): void {
		const marks = this.inline.getRanges().map((span, at) => ({ span, placeholder: this.placeholders[at] }));
		const left = marks.filter((mark, at) => !gone(mark.span, at));
		if (left.length !== marks.length) this.setInline(left);
	}

	private async open(line: number): Promise<void> {
		const regions = await this.host.folding()?.getFoldingModel(), region = regions?.getRegionAtLine(line);
		if (regions && region && region.isCollapsed && region.startLineNumber === line) regions.toggleCollapseState([region]);
	}

	/** Opens folds the user has not asked for, without moving what is looked at. */
	private async openAll(lines: readonly number[]): Promise<void> {
		const turn = this.turn, regions = await this.host.folding()?.getFoldingModel(); if (!regions || turn !== this.turn) return;
		const closed = lines.map(line => regions.getRegionAtLine(line)).filter((region, at): region is CodeFoldRegion => !!region?.isCollapsed && region.startLineNumber === lines[at]);
		if (closed.length) this.keepPlace(() => regions.toggleCollapseState(closed));
	}

	/** A caret that is moved into a folded place opens it; one that only passes the line on its way up or down does not. */
	private caret(event: CodeFoldCaret): void {
		const { lineNumber, column } = event.position, passing = this.caretLine !== lineNumber && (event.source ?? 'keyboard') === 'keyboard';
		this.caretLine = lineNumber;
		// An edit elsewhere that shifts the caret along is no move of the user, and neither is what this module does around a command.
		if (this.isOwn || event.source === 'modelChange') return;
		// Inside a line the hidden text is where the caret now is, so it shows in any case.
		this.dropInline(range => range.startLineNumber === lineNumber && column > range.startColumn && column < range.endColumn);
		const from = this.dressed.get(lineNumber);
		if (from !== undefined && column > from && !passing) void this.open(lineNumber);
	}

	/** A click on a grey box, or on a mark of a hidden line, opens its fold; Code OSS itself only knows the arrow and the end of the line. */
	private pressed(event: CodeFoldPress): void {
		if (event.event.leftButton && event.target.position && event.target.element?.className?.includes?.(codeFoldCarriedClass)) {
			const { type, element, detail } = event.target, offset = ((detail as { offsetX?: number } | undefined)?.offsetX ?? 0) - (element.offsetLeft ?? 0);
			if (type === codeFoldGlyphTarget || type === codeFoldEdgeTarget && offset < codeFoldEdge) void this.open(event.target.position.lineNumber);
			return;
		}
		const target = event.target, inserted = (target.detail as { injectedText?: { options?: { attachedData?: unknown } } | null } | undefined)?.injectedText;
		if (!event.event.leftButton || target.type !== codeFoldTextTarget || !target.position || inserted?.options?.attachedData !== codeFoldMark) return;
		const { lineNumber, column } = target.position, from = this.dressed.get(lineNumber);
		if (from !== undefined && column >= from) void this.open(lineNumber);
		else this.dropInline(range => range.startLineNumber === lineNumber && range.startColumn === column);
	}

	private before(command: string): void {
		// A comparison hides the lines that are the same on both sides: they are no fold, and a command must not take them along unseen.
		if (!this.editor.hasTextFocus() || !this.host.main()) return;
		const model = this.editor.getModel(), selections = this.editor.getSelections();
		if (!model || !selections) return;
		if (codeFoldOpenCommands.has(command)) {
			// The key that opens a fold opens the one inside the line of the caret too.
			if (command === 'editor.unfoldAll') this.inlineRequest++;
			this.dropInline(range => command === 'editor.unfoldAll' || selections.some(selection => selection.startLineNumber === range.startLineNumber &&
				selection.startColumn >= range.startColumn && selection.startColumn <= range.endColumn));
			return;
		}
		if (command === codeFoldMoveUp || command === codeFoldMoveDown) this.openBeside(selections, command === codeFoldMoveDown);
		const areas = codeFoldLineCommands.has(command) ? this.editor._getViewModel()?.getHiddenAreas() ?? [] : [];
		// The copy command of the workbench runs the one of the editor, which finds the lines selected already.
		if (!areas.length || this.taken?.wide === codeFoldSign(selections)) return;
		const isWhole = codeFoldWholeLines.has(command), wide = selections.map(selection => {
			const isCaret = selection.startLineNumber === selection.endLineNumber && selection.startColumn === selection.endColumn;
			const area = isCaret || isWhole ? areas.find(hidden => hidden.startLineNumber === this.lastLine(selection) + 1) : undefined;
			if (!area) return selection;
			// The commands for whole lines find them by themselves; the others take what is selected. Behind the last line of the text a copy
			// begins with the line break before the lines.
			const line = selection.startLineNumber, next = !isWhole && area.endLineNumber < model.getLineCount(), isLast = command === codeFoldDuplicate && !next && line > 1;
			return { startLineNumber: isLast ? line - 1 : line, startColumn: isLast ? model.getLineMaxColumn(line - 1) : isCaret ? 1 : selection.startColumn,
				endLineNumber: next ? area.endLineNumber + 1 : area.endLineNumber, endColumn: next ? 1 : model.getLineMaxColumn(area.endLineNumber) };
		});
		if (wide.every((lines, at) => lines === selections[at])) return;
		// The places move with the text while the command edits it, as a caret does.
		this.places.set(selections.map(selection => ({ range: selection, options: { description: 'rocketbrain-fold-place', stickiness: 1 } })));
		const own = selections.map((selection, at) => { const isUpwards = codeFoldIsUpwards(selection); return { isWide: wide[at] !== selection, isUpwards, at: codeFoldSelection(selection, isUpwards) }; });
		this.select(wide.map((lines, at) => own[at].isWide ? codeFoldSelection(lines, false) : own[at].at));
		this.taken = { command, version: model.getAlternativeVersionId(), wide: codeFoldSign(this.editor.getSelections()), own };
	}

	/** Puts the carets back where they were, so that the next key does not replace the lines the command took along. */
	private after(command: string): void {
		const model = this.editor.getModel(), taken = this.taken;
		if (!model) return;
		if (command === 'undo' || command === 'redo') {
			const given = this.given.get(model.getAlternativeVersionId());
			if (given && given.wide === codeFoldSign(this.editor.getSelections())) this.select(given.own);
			return;
		}
		if (taken?.command !== command) return;
		const places = this.places.getRanges(), left = this.editor.getSelections() ?? [], isSame = places.length === left.length, version = model.getAlternativeVersionId();
		this.taken = undefined; this.places.clear();
		if (version !== taken.version) this.given.set(taken.version, { wide: taken.wide, own: taken.own.map(({ at }) => at) });
		if (!places.length || codeFoldRemovals.has(command) && version !== taken.version) return;
		const own = places.map((place, at) => {
			const { isWide, isUpwards } = taken.own[at], lines = left[at];
			if (isSame && !isWide) return codeFoldSelection(lines, codeFoldIsUpwards(lines));
			if (!isSame || command !== codeFoldDuplicate) return codeFoldSelection(place, isUpwards);
			// Duplicate leaves the copy of the lines selected: the caret goes to the same place in it, as it does for one line.
			const line = lines.startColumn > 1 ? lines.startLineNumber + 1 : lines.startLineNumber;
			return codeFoldSelection({ startLineNumber: line, startColumn: place.startColumn, endLineNumber: line, endColumn: place.startColumn }, false);
		});
		if (version !== taken.version) this.given.set(version, { wide: codeFoldSign(left), own });
		this.select(own);
	}

	/** The last line a command for whole lines works on: a selection that ends before the first letter of a line leaves that line out. */
	private lastLine(selection: CodeFoldSpan): number {
		return selection.endColumn === 1 && selection.endLineNumber > selection.startLineNumber ? selection.endLineNumber - 1 : selection.endLineNumber;
	}

	/**
	 * Lines are moved over one line at a time. A fold they would be moved into is opened, so that nothing changes behind it. A range of our
	 * own that begins or ends on the line they pass is left to the language: that line is written anew on the other side of them, where the
	 * range would end among them, and Code OSS would give up their own fold for it.
	 */
	private openBeside(selections: readonly CodeFoldSpan[], isDown: boolean): void {
		const folding = this.host.folding(), state = folding?.saveViewState(), areas = this.editor._getViewModel()?.getHiddenAreas() ?? [];
		const moved = selections.map(selection => {
			const last = this.lastLine(selection), area = areas.find(hidden => hidden.startLineNumber === last + 1);
			return { first: selection.startLineNumber, last: area?.endLineNumber ?? last };
		});
		const passed = new Set(moved.map(({ first, last }) => isDown ? last + 1 : first - 1).filter(line => !moved.some(({ first, last }) => line >= first && line <= last)));
		const regions = (state?.collapsedRegions ?? []).filter(region => passed.has(region.startLineNumber) || passed.has(region.endLineNumber))
			.map(({ startLineNumber, endLineNumber }) => ({ startLineNumber, endLineNumber, isCollapsed: false, source: 0 }));
		if (folding && regions.length) folding.restoreViewState({ ...state, collapsedRegions: regions });
	}

	private select(selections: readonly object[]): void {
		this.isOwn = true;
		try { this.editor.setSelections(selections); } finally { this.isOwn = false; }
	}
}

class CodeFoldsContribution {
	static readonly ID = 'editor.contrib.rocketbrainCodeFolds';
	private readonly folds: CodeFolds;

	constructor(editor: ICodeEditor) {
		codeFoldJsonProvider(editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(ILanguageFeaturesService)));
		const commands = editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(ICommandService));
		const settings = editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(IConfigurationService));
		this.folds = new CodeFolds(editor as unknown as CodeFoldEditor, {
			run: (command, ...args) => commands.executeCommand(command, ...args),
			setting: key => settings.getValue(key),
			beforeCommand: listener => commands.onWillExecuteCommand((event: { commandId: string }) => listener(event.commandId)),
			afterCommand: listener => commands.onDidExecuteCommand((event: { commandId: string }) => listener(event.commandId)),
			onSettings: listener => settings.onDidChangeConfiguration((event: { affectsConfiguration(key: string): boolean }) => {
				if (event.affectsConfiguration(codeFoldOneLineKey) || event.affectsConfiguration(codeFoldWarningsKey) || event.affectsConfiguration(codeFoldClosureKey) || event.affectsConfiguration('editor.wordWrapColumn') ||
					event.affectsConfiguration(codeFoldJsonKey) || event.affectsConfiguration(codeFoldFirstKey) || event.affectsConfiguration(codeFoldXmlKey) ||
					event.affectsConfiguration(codeFoldTagKey) || event.affectsConfiguration(codeFoldSqlKey)) listener(key => event.affectsConfiguration(key));
			}),
			keepTop: () => { const state = StableEditorScrollState.capture(editor); return () => state.restore(editor); },
			folding: () => FoldingController.get(editor) as unknown as CodeFoldFolding | null,
			main: () => {
				const node = editor.getContainerDomNode();
				return !!node.closest('.editor-group-container') && !node.closest('.monaco-diff-editor, .merge-editor, .zone-widget');
			},
			colours: (line, from, to) => {
				const model = editor.getModel();
				if (!model) return undefined;
				const tokens = model.tokenization.getLineTokens(line), parts: { length: number; metadata: number }[] = [];
				for (let at = 0; at < tokens.getCount(); at++) {
					const start = Math.max(from, tokens.getStartOffset(at)), end = Math.min(to, tokens.getEndOffset(at));
					if (end > start) parts.push({ length: end - start, metadata: tokens.getMetadata(at) });
				}
				return TokenArray.create(parts);
			},
		});
	}

	dispose(): void { this.folds.dispose(); }
	saveViewState(): unknown { return this.folds.saveViewState(); }
	restoreViewState(state: unknown): void { this.folds.restoreViewState(state); }
}

// The build that joins the modules for the tests has no registry of editor parts: there the module only offers its pieces.
if (typeof registerEditorContribution === 'function') {
	// Only eager parts take part in the state of a tab.
	registerEditorContribution(CodeFoldsContribution.ID, CodeFoldsContribution, EditorContributionInstantiation.Eager);
	// The original tints the boxes only, never the whole line of a fold.
	Registry.as<{ registerDefaultConfigurations(defaults: { overrides: Record<string, unknown> }[]): void }>('base.contributions.configuration')
		.registerDefaultConfigurations([{ overrides: { 'editor.foldingHighlight': false } }]);
	registerThemingParticipant((theme: IColorTheme, collector: ICssStyleCollector) => {
		const type: string = theme.type, dark = type === 'dark' || type === 'hcDark';
		const colour = (id: string, fallback: string) => theme.defines(id) ? theme.getColor(id)?.toString() ?? fallback : fallback;
		for (const rule of codeFoldStyles(colour('editor.foldBackground', dark ? '#393b40' : '#ebecf0'), colour('editor.foldPlaceholderForeground', dark ? '#868a91' : '#6c707e'))) collector.addRule(rule);
	});
}
// END ROCKETBRAIN CODE FOLDS
