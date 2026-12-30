import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import type { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { Range } from '../../editor/common/core/range.js';
import { Selection } from '../../editor/common/core/selection.js';
import { EndOfLinePreference } from '../../editor/common/model.js';
import type { ITextModel } from '../../editor/common/model.js';
import { javaBackspace, javaClosing, javaEnter, javaIndent, javaTyped, smartBlanks, typedQuote, type SmartEdit } from './rocketbrainSmartKeysJava.js';
import { smartSqlTokens, sqlEnter, sqlIndent } from './rocketbrainSmartKeysSql.js';

// BEGIN ROCKETBRAIN SMART KEYS
// Editor > General > Smart Keys of IntelliJ IDEA and DataGrip 2026.3 for Java and SQL (docs/desktop-04860-smart-keys.md): what Enter,
// Backspace, Tab and End do beside what the editor does by itself, and the signs that bring something with them.

export interface SmartKeysHost {
	readonly editors: ICodeEditorService;
	active(): ICodeEditor | undefined;
	setting(key: string): unknown;
	context(key: string): unknown;
	run?(command: string): Promise<unknown>;
	on(id: string, title: string, run: () => unknown, precondition?: string): void;
	keep(item: { dispose(): void }): void;
}
export const smartKeysPrefix = 'rocketbrain.editor.smartKeys.';
/** A text this long is left to the editor: reading all of it for a key takes too long. */
const smartKeysLongest = 1024 * 1024;

interface SmartPlace { readonly editor: ICodeEditor; readonly model: ITextModel; readonly text: string; readonly at: number; readonly language: 'java' | 'sql'; readonly unit: number }
const smartLanguageOf = (model: ITextModel | null | undefined): 'java' | 'sql' | undefined => { const id = model?.getLanguageId(); return id === 'java' || id === 'sql' ? id : undefined; };

/** Turns the blanks that begin a new line into tabs where the file has them. */
const smartIndented = (text: string, model: ITextModel) => {
	const { insertSpaces, tabSize } = model.getOptions(); return insertSpaces ? text : text.replace(/\n( +)/gu, (_, blanks: string) => `\n${'\t'.repeat(Math.floor(blanks.length / tabSize))}${' '.repeat(blanks.length % tabSize)}`);
};

export function connectSmartKeys(host: SmartKeysHost): void {
	const isOn = (name: string) => host.setting(smartKeysPrefix + name) !== false, plain = (editor: ICodeEditor, command: string, payload: unknown = null) => editor.trigger('keyboard', command, payload);
	const read = (editor: ICodeEditor | undefined): SmartPlace | undefined => {
		const model = editor?.getModel(), language = smartLanguageOf(model), selections = editor?.getSelections(); if (!editor || !model || !language || selections?.length !== 1 || model.getValueLength() > smartKeysLongest) return undefined;
		const start = selections[0].getStartPosition(); return { editor, model, language, text: model.getValue(EndOfLinePreference.LF), at: model.getValueInRange(new Range(1, 1, start.lineNumber, start.column), EndOfLinePreference.LF).length, unit: model.getOptions().indentSize };
	};
	const positionOf = (text: string, at: number) => { const before = text.slice(0, at), line = before.lastIndexOf('\n'); return { lineNumber: before.split('\n').length, column: at - line }; };
	/**
	 * Changes the text as one step with what was typed before it, and puts the caret where the change says. It runs as a command of the
	 * editor: executeEdits moves the caret behind the new text for a moment, tells the extensions, and says nothing when it goes back.
	 */
	const apply = ({ editor, model, text }: SmartPlace, edit: SmartEdit) => {
		const from = positionOf(text, edit.start), to = positionOf(text, edit.end), before = smartIndented(edit.text.slice(0, edit.caret - edit.start), model), after = smartIndented(edit.text.slice(edit.caret - edit.start), model);
		const whole = before + after, lines = before.split('\n'), line = from.lineNumber + lines.length - 1, column = lines.length > 1 ? lines.at(-1)!.length + 1 : from.column + before.length, caret = new Selection(line, column, line, column);
		editor.executeCommand('rocketbrain.smartKeys', { getEditOperations: (_, builder) => builder.addEditOperation(new Range(from.lineNumber, from.column, to.lineNumber, to.column), whole, !after), computeCursorState: () => caret }); editor.revealPosition({ lineNumber: line, column });
	};
	const enter = (editor: ICodeEditor | undefined): boolean => {
		if (!isOn('enterSmartIndent')) return false; let place = read(editor); if (!place) return false;
		const selection = place.editor.getSelection(); place.editor.pushUndoStop();
		if (selection && !selection.isEmpty()) { place.editor.executeEdits('rocketbrain.smartKeys', [{ range: selection, text: '' }]); place = read(editor); if (!place) return false; }
		const options = { unit: place.unit, closeBrace: isOn('enterPairBrace'), closeComment: isOn('enterCloseBlockComment'), stub: isOn('enterDocumentationStub') };
		const edit = place.language === 'java' ? javaEnter(place.text, place.at, options) : sqlEnter(place.text, place.at, { ...options, concatenate: isOn('sqlConcatenation'), closeBlock: isOn('sqlCloseBlocks'), dialect: String(host.context('rocketbrain.sql.caretDialect') ?? '') });
		if (!edit) return false; apply(place, edit); place.editor.pushUndoStop(); return true;
	};
	const editable = 'editorTextFocus && !editorReadonly';
	host.on('rocketbrain.desktop.smart.enter', 'New Line', () => { const editor = host.active(); if (editor && !enter(editor)) plain(editor, 'type', { text: '\n' }); }, editable);
	// Split Line: what Enter does, and the caret goes back to where it was.
	host.on('rocketbrain.desktop.splitLine', 'Split Line', () => {
		const editor = host.active(), model = editor?.getModel(); if (!editor || !model) return; const carets = editor.getSelections() ?? [], start = carets.length === 1 ? carets[0].getStartPosition() : undefined;
		if (start && enter(editor)) { editor.setPosition(start); return; }
		editor.pushUndoStop(); plain(editor, 'type', { text: '\n' });
		editor.setSelections((editor.getSelections() ?? []).map(({ positionLineNumber }) => { const line = Math.max(1, positionLineNumber - 1), column = model.getLineMaxColumn(line); return new Selection(line, column, line, column); })); editor.pushUndoStop();
	}, editable);
	host.on('rocketbrain.desktop.smart.backspace', 'Backspace', () => {
		const editor = host.active(); if (!editor) return; const mode = host.setting(`${smartKeysPrefix}unindentOnBackspace`), place = mode !== 'disabled' && mode !== 'nearest' && editor.getSelection()?.isEmpty() ? read(editor) : undefined;
		const edit = place?.language === 'java' ? javaBackspace(place.text, place.at, place.unit) : undefined; if (place && edit) { apply(place, edit); return; }
		// Disabled: one blank at a time.
		const caret = editor.getPosition(), model = editor.getModel(); if (mode === 'disabled' && caret && model && editor.getSelections()?.length === 1 && editor.getSelection()?.isEmpty() && /^[ \t]+$/u.test(model.getLineContent(caret.lineNumber).slice(0, caret.column - 1))) { editor.executeEdits('rocketbrain.smartKeys', [{ range: new Range(caret.lineNumber, caret.column - 1, caret.lineNumber, caret.column), text: '' }]); return; }
		plain(editor, 'deleteLeft');
	}, editable);
	// Tab goes behind a bracket or quote that came with the one that was typed.
	host.on('rocketbrain.desktop.smart.tab', 'Tab', () => {
		const editor = host.active(), selections = editor?.getSelections(); if (!editor || !selections) return undefined; const caret = selections[0].getPosition();
		const isBefore = isOn('tabOutOfBrackets') && selections.length === 1 && selections[0].isEmpty() && editor._getViewModel()?.getCursorAutoClosedCharacters().some(range => range.startLineNumber === caret.lineNumber && range.startColumn === caret.column);
		if (isBefore) { editor.setPosition({ lineNumber: caret.lineNumber, column: caret.column + 1 }); return undefined; }
		// Behind the key of a postfix template, as in name.sout, Tab writes the template.
		const model = editor.getModel(), language = smartLanguageOf(model);
		const before = model && host.run && selections.length === 1 && selections[0].isEmpty() ? model.getLineContent(caret.lineNumber).slice(0, caret.column - 1) : '';
		const isKey = language === 'sql' ? /\S\.(?:[ac]?from|cast|join)$/u.test(before) : language === 'java' && /[\p{L}\p{N}_$)\]"]\.[A-Za-z]+$/u.test(before);
		if (!isKey || !host.run) { plain(editor, 'tab'); return undefined; }
		const version = model?.getVersionId?.();
		return host.run(`rocketbrain.${language}.postfix.expand`).catch(() => false).then(isDone => {
			const now = editor.getPosition();
			if (!isDone && host.active() === editor && editor.getModel() === model && model?.getVersionId?.() === version &&
				now?.lineNumber === caret.lineNumber && now.column === caret.column && editor.getSelections()?.length === 1 && editor.getSelection()?.isEmpty()) plain(editor, 'tab');
		});
	}, editable);
	host.on('rocketbrain.desktop.smart.end', 'Move Caret to Line End', () => {
		const editor = host.active(); if (!editor) return; const place = isOn('endBlankLineIndent') ? read(editor) : undefined, line = editor.getPosition()?.lineNumber ?? 0;
		if (!place || place.model.getLineContent(line).trim()) { plain(editor, 'cursorEnd', {}); return; }
		const start = place.text.lastIndexOf('\n', place.at - 1) + 1, found = place.text.indexOf('\n', place.at), end = found < 0 ? place.text.length : found;
		const depth = place.language === 'java' ? javaIndent(place.text, place.at, place.unit) : sqlIndent(place.text, place.at, { unit: place.unit, dialect: String(host.context('rocketbrain.sql.caretDialect') ?? '') });
		if (end - start >= depth) plain(editor, 'cursorEnd', {}); else apply(place, { start, end, text: ' '.repeat(depth), caret: start + depth });
	}, editable);

	// ---- the typed signs
	const typed = (editor: ICodeEditor, sign: string, blanks: string | undefined) => {
		const language = smartLanguageOf(editor.getModel()), isQuote = sign === '"' || sign === '\'' || sign === '`' && language === 'sql'; if (!language || !editor.hasTextFocus()) return; if (['(', '[', '{'].includes(sign)) open(editor); if (language === 'java' && (sign === '}' || sign === ':')) { if (sign === ':' || !over(editor, blanks)) closing(editor, sign); return; } if (!isQuote && !(language === 'java' && ['{', '<', '>', ';'].includes(sign))) return;
		const closeTag = sign === '>' && isOn('javadocClosingTag');
		const disabled = (isQuote ? host.setting('editor.autoClosingQuotes') : sign === ';' ? undefined : host.setting('editor.autoClosingBrackets')) === 'never';
		if (disabled && !closeTag) return;
		const selection = editor.getSelection(), model = editor.getModel()!; if (!selection) return;
		if (!selection.isEmpty()) { if (sign === '{') block(editor, model, selection); return; }
		const place = read(editor), edit = place && (language === 'java' ? javaTyped(place.text, place.at, sign, place.unit, closeTag) : typedQuote(place.text, place.at, sign, text => smartSqlTokens(text, ['mysql', 'mariadb'].includes(String(host.context('rocketbrain.sql.caretDialect') ?? '')))));
		if (place && edit && (!disabled || edit.text.startsWith('</'))) apply(place, edit);
	};
	/**
	 * A typed } goes over the one that stands there, where the braces around it are whole. It closes no block then, and nothing is laid out.
	 * Code OSS has moved the line by then: it looks for the partner behind everything that follows the brace, and at the line of that brace
	 * instead of the one its head begins on. blanks: what the line began with before the sign, where nothing else stood in front of it.
	 */
	const over = (editor: ICodeEditor, blanks: string | undefined) => {
		const place = host.setting('editor.autoClosingBrackets') === 'never' ? undefined : read(editor), edit = place && javaTyped(place.text, place.at, '}', place.unit); if (!place || !edit) return false;
		const start = place.text.lastIndexOf('\n', place.at - 1) + 1, isMoved = blanks !== undefined && place.text.slice(start, place.at - 1) !== blanks; place.model.popStackElement();
		apply(place, isMoved ? { start, end: edit.end, text: `${blanks}}`, caret: start + blanks.length + 1 } : edit); return true;
	};
	/**
	 * A typed } goes under the line that opened its block and the colon of a case label one step into its switch, at every caret and as one
	 * step with the sign. The Java engine lays the closed block out afterwards, which is a step of its own (src/java/closing-keys.js).
	 */
	const closing = (editor: ICodeEditor, sign: string) => {
		const model = editor.getModel(), carets = editor.getSelections(); if (!model || !carets?.length || carets.some(caret => !caret.isEmpty()) || model.getValueLength() > smartKeysLongest) return;
		const text = model.getValue(EndOfLinePreference.LF), starts = [0]; for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
		const { lines, blocks } = javaClosing(text, carets.map(caret => starts[caret.positionLineNumber - 1] + caret.positionColumn - 1), sign, model.getOptions().indentSize);
		if (lines.length) model.popStackElement();
		if (lines.length) editor.executeCommands('rocketbrain.smartKeys', carets.map(caret => {
			const row = caret.positionLineNumber, line = lines.find(item => item.start === starts[row - 1]); if (!line) return null; let kept = '';
			return { getEditOperations: (_, builder) => { builder.addEditOperation(new Range(row, 1, row, line.end - line.start + 1), smartIndented(`\n${smartBlanks(line.width)}`, model).slice(1)); kept = builder.trackSelection(caret); }, computeCursorState: (_, helper) => helper.getTrackedSelection(kept) };
		}));
		if (blocks && host.run && host.setting('rocketbrain.java.reformatBlockOnBrace') !== false) void host.run('rocketbrain.java.reformatClosedBlock').catch(() => undefined);
	};
	/** Before a string a bracket stays alone: it opens a call around what is there. The one that the editor added goes away. */
	const open = (editor: ICodeEditor) => {
		const caret = editor.getPosition(), next = caret && editor.getModel()?.getLineContent(caret.lineNumber).slice(caret.column - 1, caret.column + 1); if (!caret || !next || !/^[)\]}]["'`]$/u.test(next) || !editor.getSelection()?.isEmpty()) return;
		if (editor._getViewModel()?.getCursorAutoClosedCharacters().some(range => range.startLineNumber === caret.lineNumber && range.startColumn === caret.column)) editor.executeEdits('rocketbrain.smartKeys', [{ range: new Range(caret.lineNumber, caret.column, caret.lineNumber, caret.column + 1), text: '' }]);
	};
	/** Statements that a brace was typed around go into a block of their own lines. */
	const block = (editor: ICodeEditor, model: ITextModel, selection: Selection) => {
		const { startLineNumber, startColumn, endLineNumber, endColumn } = selection, code = model.getValueInRange(selection, EndOfLinePreference.LF), around = new Range(startLineNumber, startColumn - 1, endLineNumber, endColumn + 1);
		if (startColumn < 2 || !/[;}]\s*$/u.test(code) || !model.getValueInRange(around).startsWith('{') || !model.getValueInRange(around).endsWith('}') || model.getLineContent(startLineNumber).slice(0, startColumn - 2).trim()) return;
		const { indentSize } = model.getOptions(), pad = model.getLineContent(startLineNumber).slice(0, startColumn - 2), deeper = pad + ' '.repeat(indentSize), lines = code.replace(/\s+$/u, '').split('\n').map((line, index) => index ? line && ' '.repeat(indentSize) + line : line);
		editor.executeEdits('rocketbrain.smartKeys', [{ range: around, text: smartIndented(`{\n${deeper}${lines.join('\n')}\n${pad}}`, model) }], [new Selection(startLineNumber + 1, deeper.length + 1, startLineNumber + lines.length, (lines.length > 1 ? 0 : deeper.length) + lines.at(-1)!.length + 1)]);
	};
	const meet = (editor: ICodeEditor) => {
		let blanks: string | undefined;
		const before = editor.onWillType((text: string) => { const caret = text === '}' && editor.getSelection()?.isEmpty() ? editor.getPosition() : null, line = caret && editor.getModel()?.getLineContent(caret.lineNumber).slice(0, caret.column - 1); blanks = line === null || line?.trim() ? undefined : line; });
		const listener = editor.onDidType(text => typed(editor, text, blanks)), gone = editor.onDidDispose(() => { for (const item of [before, listener, gone]) item.dispose(); }); host.keep(before); host.keep(listener);
	};
	for (const editor of host.editors.listCodeEditors()) meet(editor); host.keep(host.editors.onCodeEditorAdd(meet));
}
// END ROCKETBRAIN SMART KEYS
