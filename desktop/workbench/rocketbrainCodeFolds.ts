import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { EditorContributionInstantiation, registerEditorContribution } from '../../editor/browser/editorExtensions.js';
import { TokenArray } from '../../editor/common/tokens/lineTokens.js';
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
export interface CodeFold { kind: string; startLine: number; endLine: number; startCharacter?: number; endCharacter?: number; placeholder?: string }
interface CodeFoldSpan { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number; positionLineNumber?: number }
interface CodeFoldDrop { dispose(): void }
interface CodeFoldText {
	uri: { toString(): string };
	getLanguageId(): string;
	getVersionId(): number;
	getLineCount(): number;
	getLineContent(line: number): string;
	getLineMaxColumn(line: number): number;
	getOptions(): { tabSize: number };
}
interface CodeFoldMarks { set(marks: readonly { range: CodeFoldSpan; options: object }[]): unknown; clear(): void; getRanges(): CodeFoldSpan[] }
interface CodeFoldCaret { position: { lineNumber: number; column: number }; source?: string }
interface CodeFoldPress {
	event: { leftButton: boolean };
	target: { type: number; position?: { lineNumber: number; column: number } | null; detail?: unknown };
}
export interface CodeFoldEditor {
	getModel(): CodeFoldText | null;
	getSelections(): CodeFoldSpan[] | null;
	setSelections(selections: readonly object[]): void;
	getVisibleRanges(): CodeFoldSpan[];
	hasTextFocus(): boolean;
	createDecorationsCollection(): CodeFoldMarks;
	_getViewModel(): { getHiddenAreas(): CodeFoldSpan[] } | null;
	onDidChangeModel(listener: () => void): CodeFoldDrop;
	onDidChangeHiddenAreas(listener: () => void): CodeFoldDrop;
	onDidChangeModelContent(listener: () => void): CodeFoldDrop;
	onDidChangeModelTokens(listener: () => void): CodeFoldDrop;
	onDidScrollChange(listener: () => void): CodeFoldDrop;
	onDidChangeCursorPosition(listener: (event: CodeFoldCaret) => void): CodeFoldDrop;
	onMouseDown(listener: (event: CodeFoldPress) => void): CodeFoldDrop;
}
interface CodeFoldRegion { startLineNumber: number; isCollapsed: boolean }
/** The part of the folding of Code OSS this module uses. */
export interface CodeFoldFolding {
	saveViewState(): { provider?: string; foldedImports?: boolean } | undefined;
	restoreViewState(state: object): void;
	getFoldingModel(): Promise<{ getRegionAtLine(line: number): CodeFoldRegion | null; toggleCollapseState(regions: CodeFoldRegion[]): void } | null> | null;
}
export interface CodeFoldHost {
	run(command: string, ...args: unknown[]): Promise<unknown>;
	setting(key: string): unknown;
	/** Tells the command that is about to run. */
	beforeCommand(listener: (command: string) => void): CodeFoldDrop;
	folding(): CodeFoldFolding | null;
	/** An editor of a file tab, not a part of a comparison or of a window inside the text. */
	main(): boolean;
	/** The colours of a piece of a line, in the form an inserted text takes them. */
	colours?(line: number, from: number, to: number): unknown;
}
/** How the first line of a folded place is drawn: its text from column `from` on gives way to the box and what follows it. */
export interface CodeFoldDress { line: number; from: number; box: string; text?: { line: number; from: number; to: number }; tail?: string }

export const codeFoldBoxClass = 'rocketbrain-fold-box';
export const codeFoldGoneClass = 'rocketbrain-fold-gone';
export const codeFoldOneLineKey = 'rocketbrain.editor.folding.oneLineMethods';
export const codeFoldCommand = 'rocketbrain.java.defaultFolds';
// The files that got their folds in this window: a tab that is shown again keeps what the user made of them.
export const codeFoldsOpened = new Set<string>();
// Folds that end on the line of their closing brace are ranges of our own; the others are ranges a provider knows too.
const codeFoldOwnRanges: ReadonlySet<string> = new Set(['oneLineMethod', 'methodBody', 'innerClass', 'anonymousClass']);
// Commands that work on the line of the caret take the lines folded into it along.
const codeFoldLineCommands: ReadonlySet<string> = new Set(['editor.action.deleteLines', 'editor.action.duplicateSelection', 'editor.action.clipboardCutAction',
	'editor.action.clipboardCopyAction', 'rocketbrain.desktop.copyEditorSelection']);
const codeFoldOpenCommands: ReadonlySet<string> = new Set(['editor.unfold', 'editor.unfoldRecursively', 'editor.toggleFold', 'editor.unfoldAll']);
// The text Code OSS attaches to a click on an inserted text.
const codeFoldMark = 'rocketbrain.fold';
// InjectedTextCursorStops.None: the caret skips the text.
const codeFoldNoStop = 3;
// MouseTargetType.CONTENT_TEXT.
const codeFoldTextTarget = 6;
// Only folds near the visible lines are dressed, so a long file costs no more than a short one.
const codeFoldReach = 100;

const codeFoldWidth = (text: string, tabSize: number): number => {
	let cells = 0;
	for (const letter of text) cells = letter === '\t' ? cells + tabSize - cells % tabSize : cells + 1;
	return cells;
};

/** The dress of the fold that hides the lines after `line` up to `last`; undefined keeps the plain look. */
export function codeFoldDress(lineText: (line: number) => string, line: number, last: number, oneLine: boolean, margin: number, tabSize: number): CodeFoldDress | undefined {
	const head = lineText(line), imports = /^\s*import\s+/.exec(head);
	if (imports) return { line, from: imports[0].length + 1, box: '...' };
	const brace = /\s*\{\s*$/.exec(head), foot = lineText(last), end = /^\s*\}/.exec(foot);
	if (!brace || !end) return undefined;
	const body = last === line + 2 ? lineText(line + 1) : '', statement = body.trim();
	if (oneLine && statement && foot.trim() === '}' && codeFoldWidth(head.slice(0, brace.index), tabSize) + 2 + 1 + statement.length + 2 <= margin) {
		const from = body.length - body.trimStart().length;
		return { line, from: brace.index + 1, box: ' { ', text: { line: line + 1, from, to: from + statement.length }, tail: ' }' };
	}
	// What stands behind the closing brace, as in "});", stays readable.
	const rest = foot.trimEnd().length;
	return { line, from: head.lastIndexOf('{') + 1, box: '{...}', text: rest > end[0].length ? { line: last, from: end[0].length, to: rest } : undefined };
}

/** The rules of the look; without colours of the theme for folded text the boxes are grey. */
export function codeFoldStyles(box: string, ink: string): string[] {
	return [
		`.monaco-editor .${codeFoldBoxClass}, .monaco-editor .inline-folded:after { background-color: ${box}; color: ${ink}; }`,
		'.monaco-editor .inline-folded:after { content: "..."; margin: 0; line-height: inherit; }',
		// The real text of a folded place keeps its nodes, so every column can still be measured, but takes no room.
		`.monaco-editor .${codeFoldGoneClass} { font-size: 0; }`,
		`.monaco-editor .view-line:has(.${codeFoldBoxClass}) .inline-folded:after { content: none; }`,
	];
}

export class CodeFolds {
	private readonly drops: CodeFoldDrop[] = [];
	private readonly dresses: CodeFoldMarks;
	private readonly inline: CodeFoldMarks;
	/** The placeholders of the folds inside a line, in the order of their marks. */
	private placeholders: string[] = [];
	/** First line of a dressed fold -> the column its hidden text starts at. */
	private dressed = new Map<number, number>();
	private drawn = '';
	private stale = false;
	private caretLine = 0;
	private turn = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly editor: CodeFoldEditor, private readonly host: CodeFoldHost) {
		this.dresses = editor.createDecorationsCollection();
		this.inline = editor.createDecorationsCollection();
		const soon = () => this.soon();
		this.drops.push(editor.onDidChangeModel(() => this.shown()), editor.onDidChangeHiddenAreas(soon), editor.onDidChangeModelContent(soon), editor.onDidScrollChange(soon),
			editor.onDidChangeModelTokens(() => { this.stale = true; this.soon(); }), editor.onDidChangeCursorPosition(event => this.caret(event)),
			editor.onMouseDown(event => this.pressed(event)), host.beforeCommand(command => this.before(command)));
		this.shown();
	}

	dispose(): void {
		clearTimeout(this.timer); this.turn++;
		for (const drop of this.drops.splice(0)) drop.dispose();
		this.dresses.clear(); this.inline.clear();
	}

	/** The folds inside a line travel with the state of the tab; those of whole lines are kept by Code OSS. */
	saveViewState(): { inline: [number, number, number, string, string][] } | undefined {
		const model = this.editor.getModel(), ranges = this.inline.getRanges();
		if (!model || !ranges.length) return undefined;
		return { inline: ranges.map((range, at) => [range.startLineNumber, range.startColumn, range.endColumn,
			model.getLineContent(range.startLineNumber).slice(range.startColumn - 1, range.endColumn - 1), this.placeholders[at]]) };
	}

	restoreViewState(state: unknown): void {
		const model = this.editor.getModel(), saved = (state as { inline?: unknown } | undefined)?.inline;
		if (!model || !Array.isArray(saved) || !this.host.main()) return;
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
		const marks: { range: CodeFoldSpan; options: object }[] = [], dressed = new Map<number, number>();
		let sign = '';
		if (model && view && this.host.main()) {
			const visible = this.editor.getVisibleRanges(), top = (visible[0]?.startLineNumber ?? 1) - codeFoldReach, bottom = (visible.at(-1)?.endLineNumber ?? 0) + codeFoldReach;
			const oneLine = this.host.setting(codeFoldOneLineKey) !== false, margin = Number(this.host.setting('editor.wordWrapColumn')) || 120, tabSize = model.getOptions().tabSize;
			const piece = (content: string, boxed: boolean, colours?: unknown) => ({ content, cursorStops: codeFoldNoStop, attachedData: codeFoldMark,
				...(boxed ? { inlineClassName: codeFoldBoxClass, inlineClassNameAffectsLetterSpacing: true } : { tokens: colours }) });
			for (const area of view.getHiddenAreas()) {
				const line = area.startLineNumber - 1;
				if (line < 1 || line < top || line > bottom || area.endLineNumber > model.getLineCount()) continue;
				const dress = codeFoldDress(at => model.getLineContent(at), line, area.endLineNumber, oneLine, margin, tabSize);
				if (!dress) continue;
				const end = model.getLineMaxColumn(line), text = dress.text ? model.getLineContent(dress.text.line).slice(dress.text.from, dress.text.to) : '';
				marks.push({ range: { startLineNumber: line, startColumn: dress.from, endLineNumber: line, endColumn: end }, options: { description: 'rocketbrain-fold-dress',
					inlineClassName: codeFoldGoneClass, inlineClassNameAffectsLetterSpacing: true, before: piece(dress.box, true) } });
				if (text || dress.tail) {
					marks.push({ range: { startLineNumber: line, startColumn: end, endLineNumber: line, endColumn: end }, options: { description: 'rocketbrain-fold-dress', showIfCollapsed: true,
						before: text ? piece(text, false, this.host.colours?.(dress.text!.line, dress.text!.from, dress.text!.to)) : undefined, after: dress.tail ? piece(dress.tail, true) : undefined } });
				}
				dressed.set(line, dress.from);
				sign += `${line}:${dress.from}:${end}:${dress.box}:${text}:${dress.tail ?? ''}\n`;
			}
		}
		this.dressed = dressed;
		if (sign !== this.drawn || this.stale && marks.length) { this.drawn = sign; this.dresses.set(marks); }
		this.stale = false;
		// A fold inside a line that an edit emptied or spread over lines is gone.
		const ranges = this.inline.getRanges();
		if (ranges.some(range => range.startLineNumber !== range.endLineNumber || range.endColumn <= range.startColumn)) this.dropInline(range => range.startLineNumber !== range.endLineNumber || range.endColumn <= range.startColumn);
	}

	private soon(): void {
		if (this.timer === undefined) this.timer = setTimeout(() => this.refresh(), 0);
	}

	/** Another text is shown: it is dressed, and a file that is new to this window gets the folds of opening. */
	private shown(): void {
		const model = this.editor.getModel(), turn = ++this.turn;
		this.setInline([]); this.dresses.clear(); this.dressed.clear(); this.drawn = '';
		this.caretLine = this.editor.getSelections()?.[0]?.positionLineNumber ?? 0;
		if (!model || !this.host.main()) return;
		this.soon();
		const key = model.uri.toString();
		if (model.getLanguageId() !== 'java' || codeFoldsOpened.has(key)) return;
		codeFoldsOpened.add(key);
		void this.ask(model, key, turn);
	}

	private async ask(model: CodeFoldText, key: string, turn: number): Promise<void> {
		// The extension may still be starting, and its copy of the text may lag behind an edit.
		for (let attempt = 0; attempt < 12; attempt++) {
			let answer: { version?: number; folds?: CodeFold[] } | undefined;
			try { answer = await this.host.run(codeFoldCommand, key) as typeof answer; } catch { answer = undefined; }
			// The tab was left before its folds came: it gets them the next time it is shown.
			if (turn !== this.turn || this.editor.getModel() !== model) { codeFoldsOpened.delete(key); return; }
			if (answer && Array.isArray(answer.folds) && answer.version === model.getVersionId()) { this.fold(model, answer.folds); return; }
			await new Promise(done => setTimeout(done, 500 * (attempt + 1)));
			if (turn !== this.turn || this.editor.getModel() !== model) { codeFoldsOpened.delete(key); return; }
		}
	}

	/** Folds the places of opening on top of what the tab already shows; a place the caret stands in stays open. */
	fold(model: CodeFoldText, folds: readonly CodeFold[]): void {
		const selections = this.editor.getSelections() ?? [], lines = model.getLineCount();
		const regions: object[] = [], inside: { span: CodeFoldSpan; placeholder: string }[] = [];
		let imports = false;
		for (const fold of folds) {
			const line = fold.startLine + 1, last = fold.endLine + 1;
			if (!(line >= 1 && last >= line && last <= lines)) continue;
			if (last > line) {
				if (selections.some(selection => selection.endLineNumber > line && selection.startLineNumber <= last)) continue;
				regions.push({ startLineNumber: line, endLineNumber: last, isCollapsed: true, source: codeFoldOwnRanges.has(fold.kind) ? 1 : 0 });
				imports ||= fold.kind === 'imports';
			} else if (fold.placeholder && fold.startCharacter !== undefined && fold.endCharacter !== undefined && fold.endCharacter > fold.startCharacter) {
				const span = { startLineNumber: line, startColumn: fold.startCharacter + 1, endLineNumber: line, endColumn: fold.endCharacter + 1 };
				if (span.endColumn > model.getLineMaxColumn(line) || selections.some(selection => selection.startLineNumber <= line && selection.endLineNumber >= line &&
					(selection.endLineNumber > line || selection.endColumn > span.startColumn) && (selection.startLineNumber < line || selection.startColumn < span.endColumn))) continue;
				inside.push({ span, placeholder: fold.placeholder });
			}
		}
		const folding = this.host.folding();
		if (folding && regions.length) {
			// The state Code OSS restores for a tab takes ranges on top of the present ones; imports folded here are not folded by it again.
			const state = folding.saveViewState();
			folding.restoreViewState({ collapsedRegions: regions, lineCount: lines, provider: state?.provider, foldedImports: imports || !!state?.foldedImports });
		}
		const kept = this.inline.getRanges().map((span, at) => ({ span, placeholder: this.placeholders[at] }));
		const known = new Set(kept.map(mark => `${mark.span.startLineNumber}:${mark.span.startColumn}`));
		this.setInline([...kept, ...inside.filter(mark => !known.has(`${mark.span.startLineNumber}:${mark.span.startColumn}`))]);
		this.soon();
	}

	private setInline(marks: readonly { span: CodeFoldSpan; placeholder: string }[]): void {
		this.placeholders = marks.map(mark => mark.placeholder);
		this.inline.set(marks.map(mark => ({ range: mark.span, options: { description: 'rocketbrain-fold-inline', inlineClassName: codeFoldGoneClass, inlineClassNameAffectsLetterSpacing: true,
			// TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges: what is typed beside a folded place is not part of it.
			stickiness: 1, before: { content: mark.placeholder, inlineClassName: codeFoldBoxClass, inlineClassNameAffectsLetterSpacing: true, cursorStops: codeFoldNoStop, attachedData: codeFoldMark } } })));
	}

	/** Opens the folds inside a line that `gone` names. */
	private dropInline(gone: (range: CodeFoldSpan) => boolean): void {
		const marks = this.inline.getRanges().map((span, at) => ({ span, placeholder: this.placeholders[at] }));
		const left = marks.filter(mark => !gone(mark.span));
		if (left.length !== marks.length) this.setInline(left);
	}

	private async open(line: number): Promise<void> {
		const regions = await this.host.folding()?.getFoldingModel(), region = regions?.getRegionAtLine(line);
		if (regions && region && region.isCollapsed && region.startLineNumber === line) regions.toggleCollapseState([region]);
	}

	/** A caret that is moved into a folded place opens it; one that only passes the line on its way up or down does not. */
	private caret(event: CodeFoldCaret): void {
		const { lineNumber, column } = event.position, passing = this.caretLine !== lineNumber && (event.source ?? 'keyboard') === 'keyboard';
		this.caretLine = lineNumber;
		// An edit elsewhere that shifts the caret along is no move of the user.
		if (event.source === 'modelChange') return;
		// Inside a line the hidden text is where the caret now is, so it shows in any case.
		this.dropInline(range => range.startLineNumber === lineNumber && column > range.startColumn && column < range.endColumn);
		const from = this.dressed.get(lineNumber);
		if (from !== undefined && column > from && !passing) void this.open(lineNumber);
	}

	/** A click on a grey box opens its fold; Code OSS itself only knows the end of the line. */
	private pressed(event: CodeFoldPress): void {
		const target = event.target, inserted = (target.detail as { injectedText?: { options?: { attachedData?: unknown } } | null } | undefined)?.injectedText;
		if (!event.event.leftButton || target.type !== codeFoldTextTarget || !target.position || inserted?.options?.attachedData !== codeFoldMark) return;
		const { lineNumber, column } = target.position, from = this.dressed.get(lineNumber);
		if (from !== undefined && column >= from) void this.open(lineNumber);
		else this.dropInline(range => range.startLineNumber === lineNumber && range.startColumn === column);
	}

	private before(command: string): void {
		if (!this.editor.hasTextFocus()) return;
		const model = this.editor.getModel(), selections = this.editor.getSelections();
		if (!model || !selections) return;
		if (codeFoldOpenCommands.has(command)) {
			// The key that opens a fold opens the one inside the line of the caret too.
			this.dropInline(range => command === 'editor.unfoldAll' || selections.some(selection => selection.startLineNumber === range.startLineNumber &&
				selection.startColumn >= range.startColumn && selection.startColumn <= range.endColumn));
			return;
		}
		const areas = codeFoldLineCommands.has(command) ? this.editor._getViewModel()?.getHiddenAreas() ?? [] : [];
		if (!areas.length) return;
		let widened = false;
		const wide = selections.map(selection => {
			const area = selection.startLineNumber === selection.endLineNumber && selection.startColumn === selection.endColumn
				? areas.find(hidden => hidden.startLineNumber === selection.startLineNumber + 1) : undefined;
			if (!area) return selection;
			widened = true;
			// Deleting takes whole lines by itself; the other commands take what is selected.
			const next = command !== 'editor.action.deleteLines' && area.endLineNumber < model.getLineCount();
			return { selectionStartLineNumber: selection.startLineNumber, selectionStartColumn: 1, positionLineNumber: next ? area.endLineNumber + 1 : area.endLineNumber,
				positionColumn: next ? 1 : model.getLineMaxColumn(area.endLineNumber) };
		});
		if (widened) this.editor.setSelections(wide);
	}
}

class CodeFoldsContribution {
	static readonly ID = 'editor.contrib.rocketbrainCodeFolds';
	private readonly folds: CodeFolds;

	constructor(editor: ICodeEditor) {
		const commands = editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(ICommandService));
		const settings = editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(IConfigurationService));
		this.folds = new CodeFolds(editor as unknown as CodeFoldEditor, {
			run: (command, ...args) => commands.executeCommand(command, ...args),
			setting: key => settings.getValue(key),
			beforeCommand: listener => commands.onWillExecuteCommand((event: { commandId: string }) => listener(event.commandId)),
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
