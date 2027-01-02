import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { EditorContributionInstantiation, registerEditorContribution } from '../../editor/browser/editorExtensions.js';
import { stripeMarks } from '../../editor/browser/viewParts/overviewRuler/decorationsOverviewRuler.js';
import { caretScrolling } from '../../editor/browser/viewParts/viewLines/viewLines.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { EditorZoom } from '../../editor/common/config/editorZoom.js';
import { Position } from '../../editor/common/core/position.js';
import { Range } from '../../editor/common/core/range.js';
import type { IEditorDecorationsCollection } from '../../editor/common/editorCommon.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import type { IModelDeltaDecoration, ITextModel } from '../../editor/common/model.js';
import { wrapIndents } from '../../editor/common/viewModel/monospaceLineBreaksComputer.js';
import { ICommandService } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { softWraps } from '../contrib/codeEditor/browser/toggleWordWrap.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { saveTypeDefaults, saveTypesKey } from './rocketbrainActionsOnSavePage.js';
import { afterLineComment, applyEditorExtras, editorExtraKeys, hasLongLines, showZoomBox, sizeLineNumbers } from './rocketbrainEditorExtras.js';
import { caretLinesKey, caretTextOf, caretWordsKey, connectCaretStops } from './rocketbrainCaretStops.js';
import type { CaretText } from './rocketbrainCaretStops.js';

// BEGIN ROCKETBRAIN EDITOR SETTINGS
// The rows of Settings > Editor > General and Editor > Code Editing that Code OSS has no option for, as IntelliJ IDEA 2026.3 does them
// (_local/qa-0582/observed.md): files that open wrapped, the signs and the indent of wrapped lines, how the canvas follows the caret, the
// font size of one editor with the wheel, and the mark of the block around the caret. desktop/editor-settings.cjs holds the places in
// Code OSS that ask here.

export const editorSettingKeys = {
	wraps: 'rocketbrain.editor.softWrapFiles', wrapPatterns: 'rocketbrain.editor.softWrapFilePatterns', wrapIndent: 'rocketbrain.editor.softWrapAdditionalIndent', wrapSigns: 'rocketbrain.editor.softWrapSignsOnCaretLineOnly',
	jump: 'rocketbrain.editor.verticalScrollJump', columns: 'rocketbrain.editor.horizontalScrollOffset', columnJump: 'rocketbrain.editor.horizontalScrollJump', caret: 'rocketbrain.editor.caretBehavior',
	zoom: 'rocketbrain.editor.wheelZoomEditors', scope: 'rocketbrain.editor.currentScope', stripe: 'rocketbrain.editor.errorStripeMarkHeight', reparse: 'rocketbrain.editor.autoreparseDelay',
	refactoring: 'rocketbrain.editor.refactoringOptions', preselect: 'rocketbrain.editor.preselectRename', inline: 'rocketbrain.editor.inlineDialogForLocals', suppress: 'rocketbrain.java.suppressWithAnnotation',
} as const;
type EditorSettingNode = { type: string; default: unknown; scope: number; enum?: string[]; minimum?: number; maximum?: number; description: string };
const editorSettingNode = (type: string, usual: unknown, description: string, more: Partial<EditorSettingNode> = {}): EditorSettingNode => ({ type, default: usual, scope: 1 /* the application */, description, ...more });
const editorSettingNumber = (usual: number, maximum: number, description: string, minimum = 0) => editorSettingNode('number', usual, description, { minimum, maximum });
export const editorSettingNodes: Record<string, EditorSettingNode> = {
	[editorSettingKeys.wraps]: editorSettingNode('boolean', true, 'Opens the files whose name matches "rocketbrain.editor.softWrapFilePatterns" with wrapped lines.'),
	[editorSettingKeys.wrapPatterns]: editorSettingNode('string', '*.md; *.txt; *.rst; *.adoc', 'Names of files that open with wrapped lines: "*" is any text, "?" is one character, and ";" stands between two patterns.'),
	[editorSettingKeys.wrapIndent]: editorSettingNumber(0, 40, 'Characters by which the continued rows of a wrapped line stand further in than the line, where "editor.wrappingIndent" keeps its indent.'),
	[editorSettingKeys.wrapSigns]: editorSettingNode('boolean', true, 'Shows the signs of a wrapped line only for the line of the caret.'),
	[editorSettingKeys.jump]: editorSettingNumber(0, 100, 'The least number of lines by which the text scrolls when the caret leaves the view.'),
	[editorSettingKeys.columns]: editorSettingNumber(3, 100, 'Characters that stay visible beside the caret.'),
	[editorSettingKeys.columnJump]: editorSettingNumber(0, 200, 'The least number of characters by which the text scrolls sideways when the caret leaves the view.'),
	[editorSettingKeys.caret]: editorSettingNode('string', 'keep', 'Whether a place that you go to always moves to the same height of the view, or the text stays where it is when the place can be seen.', { enum: ['keep', 'move'] }),
	[caretWordsKey]: editorSettingNode('string', 'current', 'Where the caret stops when it moves by words.', { enum: ['current', 'start', 'end', 'neighbor', 'both'] }),
	[caretLinesKey]: editorSettingNode('string', 'neighbor', 'Where the caret stops at the end and at the start of a line when it moves by words.', { enum: ['neighbor', 'none', 'both', 'current', 'start', 'end'] }),
	[editorSettingKeys.zoom]: editorSettingNode('string', 'active', 'The editors whose font size changes with Ctrl and the mouse wheel.', { enum: ['active', 'all'] }),
	[editorSettingKeys.scope]: editorSettingNode('boolean', false, 'Marks the block around the caret beside the line numbers.'),
	[editorSettingKeys.stripe]: editorSettingNumber(2, 50, 'The least height in pixels of a mark beside the scroll bar.', 1),
	[editorSettingKeys.reparse]: editorSettingNumber(300, 60000, 'Milliseconds without a change after which the inspections look at the text again.'),
	[editorSettingKeys.refactoring]: editorSettingNode('string', 'editor', 'Whether a refactoring asks for its options in the editor or in a window.', { enum: ['editor', 'dialog'] }),
	[editorSettingKeys.preselect]: editorSettingNode('boolean', true, 'Selects the old name when Rename starts in the editor.'),
	[editorSettingKeys.inline]: editorSettingNode('boolean', true, 'Asks what to do when Inline is used at one of several usages of a local variable.'),
	[editorSettingKeys.suppress]: editorSettingNode('boolean', true, 'Suppresses an inspection of Java with "@SuppressWarnings", or with a comment.'),
};

// ----- Rules, without an editor

/** Whether a file has one of the names: "*.md; notes?.txt". Upper and lower case are the same, as in the names of files on Windows. */
export function isWrappedFile(patterns: unknown, name: string): boolean {
	return String(patterns ?? '').split(';').map(item => item.trim()).filter(Boolean)
		.some(item => new RegExp(`^${item.replace(/[.+^${}()|[\]\\]/gu, '\\$&').replace(/\*+/gu, '.*').replace(/\?/gu, '.')}$`, 'isu').test(name));
}

const scopeSpace = (sign: string) => /\s/u.test(sign);
/** The line where the statement of a brace begins. In JSON a brace has no statement. */
export function scopeStart(source: CaretText, line: number, at: number): number {
	if (/^jsonc?$/u.test(source.language)) return line;
	const isJava = source.language === 'java'; let start = line, round = 0, blocks = 0, after = '';
	for (let number = line, place = at; number >= 1 && line - number < 3000; number--, place = Infinity) {
		const { text, kinds } = source.line(number);
		for (let index = Math.min(place, text.length) - 1; index >= 0; index--) {
			const sign = text[index]; if (kinds[index] === 1 || scopeSpace(sign)) { if (after && !after.startsWith(' ')) after = ` ${after}`; continue; }
			if (!kinds[index]) {
				if (blocks) { if (sign === '}') blocks++; else if (sign === '{') blocks--; start = number; continue; }
				if (sign === ')' || sign === ']') round++;
				else if (sign === '(' || sign === '[') { if (!round) return start; round--; }
				else if (!round && sign === '}' && isJava && /^\s*(?:else|catch|finally)\b/u.test(after)) { blocks = 1; after = ''; start = number; continue; }
				else if (!round && (/[;{}]/u.test(sign) || sign === ',' && !isJava)) return start;
			}
			after = (sign + after).slice(0, 12); start = number;
		}
	}
	return start;
}

/** The elements of a markup text: where each begins and ends, the outer one before those inside. */
export function markupElements(text: string, isHtml = false): [number, number][] {
	const made: [number, number][] = [], open: { name: string; at: number }[] = [], single = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/iu;
	for (const found of text.matchAll(/<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[?!][^>]*>|<(\/?)([^\s/>"'=<]+)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gu)) {
		const [all, close, name, rest] = found; if (!name) continue;
		if (close) { const index = open.findLastIndex(item => item.name === name); if (index >= 0) { made.push([open[index].at, found.index + all.length]); open.length = index; } }
		else if (rest.endsWith('/') || isHtml && single.test(name)) made.push([found.index, found.index + all.length]); else open.push({ name, at: found.index });
	}
	return made.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
}

// ----- The parts of one editor

const editorParts = new Map<ICodeEditor, EditorSettingsPart>();
interface EditorSettingsHost {
	read(key: string): unknown;
	/** Whether the lines of a language wrap although nobody asked for it. */
	wrapsByLanguage(model: ITextModel): boolean;
	fontSize(model: ITextModel): number;
	settings(page: string): void;
}
const editorNumber = (value: unknown, usual: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : usual;

export class EditorSettingsPart {
	static readonly ID = 'editor.contrib.rocketbrainEditorSettings';
	private readonly host: EditorSettingsHost;
	private readonly drops: { dispose(): void }[] = [];
	private readonly signs: IEditorDecorationsCollection;
	private readonly scope: IEditorDecorationsCollection;
	/** What Soft-Wrap was turned to, and by how much the font was changed, for each tab of this editor. */
	private readonly turned = new Map<string, 'on' | 'off'>();
	private readonly zoomed = new Map<string, number>();
	private hasZoomed = false; private isZooming = false; private wheel = 0; private frame = 0; private isGone = false;
	private elements: { model: ITextModel; version: number; list: [number, number][] } | undefined;

	constructor(private readonly editor: ICodeEditor) {
		this.host = editor.invokeWithinContext((accessor: ServicesAccessor) => connectEditorSettings(accessor));
		this.signs = editor.createDecorationsCollection(); this.scope = editor.createDecorationsCollection();
		if (editor.isSimpleWidget) return;
		editorParts.set(editor, this); sizeLineNumbers(editor, this.host.read(editorExtraKeys.numbers));
		const later = () => this.later(), isAll = () => this.host.read(editorSettingKeys.wrapSigns) === false;
		this.drops.push(
			editor.onDidChangeModel(() => { this.zoom(); this.later(); }), editor.onDidChangeCursorPosition(later), editor.onDidChangeModelContent(later), editor.onDidChangeModelTokens(later), editor.onDidLayoutChange(later), editor.onDidChangeHiddenAreas(later),
			editor.onDidScrollChange(event => { if (event.scrollTopChanged && isAll()) this.later(); }),
			editor.onDidChangeConfiguration(event => { if (event.hasChanged(EditorOption.wrappingInfo)) this.later(); if (event.hasChanged(EditorOption.fontInfo)) this.zoom(); }));
		const node = editor.getContainerDomNode(), wheel = (event: WheelEvent) => this.turn(event);
		node.addEventListener('wheel', wheel, { capture: true, passive: false }); this.drops.push({ dispose: () => node.removeEventListener('wheel', wheel, { capture: true }) });
	}

	dispose(): void {
		this.isGone = true; editorParts.delete(this.editor); for (const drop of this.drops) drop.dispose();
	}

	/** Another value of a setting. */
	changed(affects: (key: string) => boolean): void {
		if ([editorSettingKeys.wraps, editorSettingKeys.wrapPatterns, 'editor.wordWrap'].some(affects)) this.wrap();
		// The view keeps what it knows of the wraps and the stripe until an option changes.
		if (affects(editorSettingKeys.wrapIndent) && this.isWrapping()) { const now = this.editor.getRawOptions().wrappingIndent ?? 'same'; this.editor.updateOptions({ wrappingIndent: now === 'none' ? 'same' : 'none' }); this.editor.updateOptions({ wrappingIndent: now }); }
		if (affects(editorSettingKeys.stripe)) { const now = this.editor.getRawOptions().overviewRulerBorder ?? true; this.editor.updateOptions({ overviewRulerBorder: !now }); this.editor.updateOptions({ overviewRulerBorder: now }); }
		if (affects(editorSettingKeys.zoom) && this.host.read(editorSettingKeys.zoom) === 'all') this.resetZoom(true);
		if (affects(editorExtraKeys.tabs)) { const now = this.editor.getRawOptions().renderWhitespace ?? 'selection'; this.editor.updateOptions({ renderWhitespace: now === 'none' ? 'all' : 'none' }); this.editor.updateOptions({ renderWhitespace: now }); }
		if (affects(editorExtraKeys.numbers)) sizeLineNumbers(this.editor, this.host.read(editorExtraKeys.numbers));
		this.later();
	}

	private get address(): string | undefined { return this.editor.getModel()?.uri.toString(); }
	private isWrapping(): boolean { return this.editor.getOption(EditorOption.wrappingInfo).wrappingColumn !== -1; }

	// Wraps: the editor of a tab. The two sides of a comparison and the small editors inside another one keep the rules of Code OSS.
	private isTab(): boolean {
		const node = this.editor.getContainerDomNode();
		return !this.editor.getOption(EditorOption.inDiffEditor) && !!node.closest('.editor-group-container') && !node.closest('.monaco-diff-editor, .merge-editor, .zone-widget, .notebookOverlay');
	}
	wraps(): { wordWrapOverride: 'on' | 'off' } | null | undefined {
		const model = this.editor.getModel(); if (!model || !this.isTab()) return undefined;
		const turned = this.turned.get(model.uri.toString()); if (turned) return { wordWrapOverride: turned };
		if (this.host.read(editorSettingKeys.wraps) !== false && isWrappedFile(this.host.read(editorSettingKeys.wrapPatterns), model.uri.path.split('/').at(-1) ?? '')) return { wordWrapOverride: 'on' };
		if (hasLongLines(model, this.host.read(editorExtraKeys.longLines))) return { wordWrapOverride: 'on' };
		return this.host.wrapsByLanguage(model) ? { wordWrapOverride: 'off' } : null;
	}
	private wrap(): void { const state = this.wraps(); if (state !== undefined) this.editor.updateOptions({ wordWrapOverride2: state?.wordWrapOverride ?? 'inherit' }); }
	turnWraps(): boolean {
		const address = this.address; if (!address || !this.isTab()) return false;
		this.turned.set(address, this.isWrapping() ? 'off' : 'on'); this.wrap(); return true;
	}
	/** A closed tab forgets what was turned. */
	forget(address: string): void {
		this.turned.delete(address); this.zoomed.delete(address);
	}

	// The font size of this editor alone. A change of the settings goes on counting.
	private turn(event: WheelEvent): void {
		if (!event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !event.deltaY || !this.editor.getOption(EditorOption.mouseWheelZoom) || this.host.read(editorSettingKeys.zoom) === 'all') return;
		const address = this.address, model = this.editor.getModel(); if (!address || !model) return;
		event.preventDefault(); event.stopPropagation();
		// A touch pad tells many small steps.
		const step = event.deltaMode ? Math.sign(event.deltaY) * 100 : event.deltaY; this.wheel = Math.sign(step) === Math.sign(this.wheel) ? this.wheel + step : step;
		if (Math.abs(this.wheel) < 50) return;
		// A fast wheel tells several of its steps at once.
		const by = -Math.sign(this.wheel) * Math.max(1, Math.round(Math.abs(this.wheel) / 100)), usual = this.host.fontSize(model), now = usual + (this.zoomed.get(address) ?? 0); this.wheel = 0;
		this.zoomed.set(address, Math.min(Math.max(usual, 40), Math.max(Math.min(usual, 6 /* the least of Code OSS */), now + by)) - usual); this.hasZoomed = true; this.zoom(); this.tellZoom();
	}
	/** Says the font size of this editor for a moment. */
	tellZoom(): void {
		const model = this.editor.getModel(); if (!model || this.host.read(editorExtraKeys.zoomBox) === false) return;
		showZoomBox(this.editor, this.editor.getOption(EditorOption.fontInfo).fontSize, this.host.fontSize(model), { reset: () => { this.resetZoom(); EditorZoom.setZoomLevel(0); }, settings: () => this.host.settings('Editor > General') });
	}
	private zoom(): void {
		const model = this.editor.getModel(); if (!model || !this.hasZoomed || this.isZooming) return;
		const size = this.host.fontSize(model) + (this.zoomed.get(model.uri.toString()) ?? 0); if (this.editor.getRawOptions().fontSize === size) return;
		this.isZooming = true; try { this.editor.updateOptions({ fontSize: size }); } finally { this.isZooming = false; }
	}
	resetZoom(isAll = false): void { if (isAll) this.zoomed.clear(); else if (this.address) this.zoomed.delete(this.address); this.zoom(); }

	private later(): void {
		if (this.frame || this.isGone) return;
		this.frame = (this.editor.getContainerDomNode().ownerDocument.defaultView ?? globalThis).requestAnimationFrame(() => { this.frame = 0; if (!this.isGone) { this.drawSigns(); this.drawScope(); } });
	}

	/** The arrows behind a row that goes on, and before the row that continues it. */
	private drawSigns(): void {
		const model = this.editor.getModel(), view = this.editor._getViewModel(), caret = this.editor.getPosition();
		if (!model || !view || !caret || !this.isWrapping()) { if (this.signs.length) this.signs.clear(); return; }
		const converter = view.coordinatesConverter, marks: IModelDeltaDecoration[] = [], mark = (className: string, from: number, to: number, line: number) => marks.push({ range: model.validateRange(new Range(line, from, line, to)), options: { description: 'rocketbrain-soft-wrap', className, stickiness: 1 } });
		const lines = this.host.read(editorSettingKeys.wrapSigns) === false ? this.editor.getVisibleRanges() : [new Range(caret.lineNumber, 1, caret.lineNumber, 1)];
		for (const { startLineNumber, endLineNumber } of lines) for (let line = startLineNumber; line <= endLineNumber; line++) {
			if (!converter.modelPositionIsVisible(new Position(line, 1))) continue;
			const rows = converter.getModelLineViewLineCount(line), first = rows > 1 ? converter.getViewLineNumberOfModelPosition(line, 1) : 0;
			for (let row = 1; row < rows; row++) { const { column } = converter.convertViewPositionToModelPosition(new Position(first + row, view.getLineMinColumn(first + row))); mark('rb-wrap-on', column - 1, column, line); mark('rb-wrap-from', column, column + 1, line); }
		}
		this.signs.set(marks);
	}

	/** The block around the caret, when it has more than one line. */
	private drawScope(): void {
		const model = this.editor.getModel(), caret = this.editor.getPosition();
		const lines = model && caret && this.host.read(editorSettingKeys.scope) === true ? this.block(model, caret) : undefined;
		if (!lines || lines[0] === lines[1]) { if (this.scope.length) this.scope.clear(); return; }
		const [now] = this.scope.getRanges(); if (now?.startLineNumber === lines[0] && now.endLineNumber === lines[1]) return;
		this.scope.set([{ range: new Range(lines[0], 1, lines[1], 1), options: { description: 'rocketbrain-current-scope', isWholeLine: true, marginClassName: 'rb-current-scope', stickiness: 1 } }]);
	}
	private block(model: ITextModel, caret: Position): [number, number] | undefined {
		const language = model.getLanguageId();
		if (/^(?:xml|html)$/u.test(language)) {
			if (model.isTooLargeForSyncing()) return undefined;
			if (this.elements?.model !== model || this.elements.version !== model.getVersionId()) this.elements = { model, version: model.getVersionId(), list: markupElements(model.getValue(), language === 'html') };
			const at = model.getOffsetAt(caret), found = this.elements.list.findLast(([from, to]) => from <= at && at <= to);
			return found && [model.getPositionAt(found[0]).lineNumber, model.getPositionAt(found[1]).lineNumber];
		}
		// Also with the caret before the first brace or behind the last one.
		const near = new Range(caret.lineNumber, Math.max(1, caret.column - 1), caret.lineNumber, Math.min(model.getLineMaxColumn(caret.lineNumber), caret.column + 1));
		let inner: { from: Range; to: Range } | undefined;
		for (const pair of model.bracketPairs.getBracketPairsInRange(near).toArray()) {
			const from = pair.openingBracketRange, to = pair.closingBracketRange; if (!to || model.getValueInRange(from) !== '{') continue;
			if (Range.fromPositions(from.getStartPosition(), to.getEndPosition()).containsPosition(caret) && (!inner || inner.from.getStartPosition().isBefore(from.getStartPosition()))) inner = { from, to };
		}
		return inner && [scopeStart(caretTextOf(model), inner.from.startLineNumber, inner.from.startColumn - 1), inner.to.endLineNumber];
	}
}

let editorSettingsHost: EditorSettingsHost | undefined;
/** Once for the window: gives Code OSS the values, and tells the editors when they change. */
export function connectEditorSettings(accessor: ServicesAccessor): EditorSettingsHost {
	if (editorSettingsHost) return editorSettingsHost;
	const configuration = accessor.get(IConfigurationService), commands = accessor.get(ICommandService), groups = accessor.get(IEditorGroupsService), read = (key: string) => configuration.getValue(key);
	const apply = () => {
		Object.assign(caretScrolling, { isOn: true, jump: editorNumber(read(editorSettingKeys.jump), 0), columns: editorNumber(read(editorSettingKeys.columns), 3), columnJump: editorNumber(read(editorSettingKeys.columnJump), 0), keepsPlace: read(editorSettingKeys.caret) !== 'move' });
		Object.assign(wrapIndents, { isOn: true, additional: Math.round(editorNumber(read(editorSettingKeys.wrapIndent), 0)) });
		stripeMarks.height = Math.max(1, editorNumber(read(editorSettingKeys.stripe), 2));
		applyEditorExtras(read);
	};
	apply(); connectCaretStops(read);
	// Tools > Actions on Save: a language that an action leaves out has a default of its own, which goes before the setting for all of them.
	const languages = accessor.get(ILanguageService), registry = Registry.as<{ deltaConfiguration(delta: { removedDefaults: unknown[]; addedDefaults: unknown[] }): void }>('base.contributions.configuration'); let left: unknown[] = [];
	const leave = () => { const next = saveTypeDefaults(read(saveTypesKey), languages.getRegisteredLanguageIds(), read('editor.codeActionsOnSave')); if (JSON.stringify(next) === JSON.stringify(left)) return; const before = left; left = next; registry.deltaConfiguration({ removedDefaults: before, addedDefaults: next }); };
	leave(); languages.onDidChange(leave); configuration.onDidChangeConfiguration(event => { if (event.affectsConfiguration(saveTypesKey) || event.affectsConfiguration('editor.codeActionsOnSave')) leave(); });
	configuration.onDidChangeConfiguration(event => {
		const affects = (key: string) => event.affectsConfiguration(key); if (![...Object.values(editorSettingKeys), ...Object.values(editorExtraKeys)].some(affects) && !affects('editor.wordWrap')) return;
		apply(); for (const part of [...editorParts.values()]) part.changed(affects);
	});
	softWraps.toggle = editor => editorParts.get(editor)?.turnWraps() ?? false; softWraps.stateOf = editor => editorParts.get(editor)?.wraps();
	accessor.get(IEditorService).onDidCloseEditor(({ groupId, editor }) => {
		const address = editor.resource?.toString(), group = groups.getGroup(groupId) as unknown as { element?: HTMLElement } | undefined; if (!address) return;
		for (const [shown, part] of editorParts) if (!group?.element || group.element.contains(shown.getContainerDomNode())) part.forget(address);
	});
	commands.onDidExecuteCommand(({ commandId }) => {
		const isReset = commandId === 'editor.action.fontZoomReset', isZoom = isReset || commandId === 'editor.action.fontZoomIn' || commandId === 'editor.action.fontZoomOut';
		if (isZoom || commandId === 'editor.action.commentLine' && read(editorExtraKeys.comment) !== false) for (const [editor, part] of [...editorParts]) if (editor.hasWidgetFocus()) {
			if (isReset) part.resetZoom(); if (isZoom) part.tellZoom(); else if (editor.hasTextFocus()) afterLineComment(editor);
		}
	});
	return editorSettingsHost = {
		read,
		wrapsByLanguage: model => {
			const at = { overrideIdentifier: model.getLanguageId(), resource: model.uri }; if ((configuration.getValue('editor.wordWrap', at) ?? 'off') === 'off') return false;
			const { userValue, workspaceValue, workspaceFolderValue } = configuration.inspect('editor.wordWrap', at); return (userValue ?? workspaceValue ?? workspaceFolderValue) === undefined;
		},
		fontSize: model => Number(configuration.getValue('editor.fontSize', { overrideIdentifier: model.getLanguageId(), resource: model.uri })) || 13,
		settings: page => void commands.executeCommand('rocketbrain.desktop.settingsDialog', { page }),
	};
}

// The build that joins the modules for the tests has no registry of editor parts: there the module only offers its pieces.
if (typeof registerEditorContribution === 'function') {
	Registry.as<{ registerConfiguration(node: { id: string; properties: Record<string, EditorSettingNode> }): unknown }>('base.contributions.configuration').registerConfiguration({ id: 'rocketbrainEditorSettings', properties: editorSettingNodes });
	registerEditorContribution(EditorSettingsPart.ID, EditorSettingsPart, EditorContributionInstantiation.Eager);
}
// END ROCKETBRAIN EDITOR SETTINGS
