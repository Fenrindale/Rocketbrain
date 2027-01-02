import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { URI } from '../../base/common/uri.js';
import { EditorExtensionsRegistry } from '../../editor/browser/editorExtensions.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { IModelService } from '../../editor/common/services/model.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import type { SqlField, SqlFieldOptions } from './rocketbrainDebugDialogs.js';

// BEGIN ROCKETBRAIN SQL FIELD
// The field of the Evaluate window of a console, as DataGrip 2026.3 has it: an editor of SQL with its colors, its completion, its problems
// and its bulb. Its text stands in no file; the extension reads it with the data source of the console that its address names
// (src/db/evaluate-field.js). What is completed and mended is written here and runs nothing.
const fieldParts = ['editor.contrib.suggestController', 'snippetController2', 'editor.controller.parameterHints', 'editor.contrib.markerDecorations', 'editor.contrib.codeActionController', 'editor.contrib.lightbulb', 'editor.contrib.contentHover'];
// The commands that stay in the field. Any other key of the workbench would work on the editor behind the window.
const fieldCommands = /^(?:cursor|delete|undo$|redo$|accept|hideSuggest|select(?:Next|Prev|First|Last)|toggleSuggest|focusSuggestion|insert(?:Best|Next|Prev)|jumpTo|leaveSnippet|closeParameterHints|show(?:Next|Prev)ParameterHint|removeSecondaryCursors|scrollLine|editor\.action\.(?:clipboard|selectAll|insertLine|deleteLines|moveLines|copyLines|triggerParameterHints|smartSelect|transformTo|commentLine|blockComment|showHover|inPlaceReplace))/u;

/** What a key does in the field. `command`: what the keymap has for it there; `open`: the field has several lines. 'leave' is for the window. */
export function fieldKey({ key, code, ctrlKey: ctrl, shiftKey: shift, altKey: alt }: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey'>, command: string | undefined, open: boolean): 'run' | 'fix' | 'suggest' | 'give' | 'leave' | 'stay' {
	const given = command ?? '';
	if (key === 'Enter' && alt && !ctrl && !shift || ctrl && !alt && !shift && key === '.') return 'fix';
	if (key === 'Enter') return /^(?:accept|insertBest)/u.test(given) ? 'give' : !shift && !alt && (!open || ctrl) ? 'run' : 'stay';
	if (key === 'Escape') return /^(?:hideSuggest|leaveSnippet|closeParameterHints|removeSecondaryCursors)/u.test(given) ? 'give' : 'leave';
	if (key === 'Tab') return /^(?:accept|jumpTo|insert)/u.test(given) ? 'give' : 'leave';
	if (ctrl && !alt && !shift && code === 'Space') return 'suggest';
	return fieldCommands.test(given) ? 'give' : 'stay';
}

interface FieldServices { make: IInstantiationService; models: IModelService; languages: ILanguageService; keys: IKeybindingService; settings: IConfigurationService }
export function createSqlField({ make, models, languages, keys, settings }: FieldServices, { value, label, console: owner, over, enter }: SqlFieldOptions): SqlField {
	const document = over.ownerDocument, box = document.createElement('div'), float = document.createElement('div'); box.className = 'rb-dbgd-code rb-dbgd-sql'; float.className = 'monaco-editor rb-dbgd-over';
	// Its scheme is one that Problems leaves out and whose text the edits of a fix find.
	const model = models.createModel(value, languages.createById('sql'), URI.from({ scheme: 'inmemory', authority: 'rocketbrain-evaluate', path: '/console.sql', query: owner })); let open = false, editor: CodeEditorWidget;
	// The lists stand beside the window, which would cut them off.
	over.append(float);
	try {
		const own = settings.getValue<{ fontFamily?: string; fontLigatures?: boolean | string; suggest?: object; lightbulb?: object } | undefined>('editor') ?? {};
		editor = make.createInstance(CodeEditorWidget, box, {
			ariaLabel: label, automaticLayout: true, fontFamily: own.fontFamily, fontSize: 13, fontLigatures: own.fontLigatures, lineHeight: 18, minimap: { enabled: false }, lineNumbers: 'off', glyphMargin: false, folding: false, lineDecorationsWidth: 6, lineNumbersMinChars: 0, scrollBeyondLastLine: false, renderLineHighlight: 'none',
			overviewRulerLanes: 0, overviewRulerBorder: false, hideCursorInOverviewRuler: true, contextmenu: false, stickyScroll: { enabled: false }, occurrencesHighlight: 'off', guides: { indentation: false }, scrollbar: { vertical: 'hidden', horizontal: 'hidden' }, padding: { top: 4, bottom: 4 }, fixedOverflowWidgets: true, overflowWidgetsDomNode: float, suggest: own.suggest, lightbulb: own.lightbulb,
		}, { isSimpleWidget: true, contributions: EditorExtensionsRegistry.getSomeEditorContributions(fieldParts) });
	} catch (error) { model.dispose(); float.remove(); throw error; }
	editor.setModel(model); editor.setSelection(model.getFullModelRange());
	const pressed = (event: KeyboardEvent) => {
		if (event.isComposing || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return; const key = new StandardKeyboardEvent(event), target = event.target as HTMLElement, { commandId } = keys.softDispatch(key, target) as { commandId?: string | null }, what = fieldKey(event, commandId ?? undefined, open);
		if (what === 'leave') return; event.stopPropagation(); if (what === 'stay') return;
		if (what === 'give') { if (keys.dispatchEvent(key, target)) event.preventDefault(); return; }
		event.preventDefault(); if (what === 'run') enter(); else if (what === 'fix') void editor.getAction('editor.action.quickFix')?.run(); else editor.trigger('keyboard', 'editor.action.triggerSuggest', {});
	};
	box.addEventListener('keydown', pressed); box.focus = () => editor.focus();
	return {
		box, text: () => model.getValue(), focus: () => editor.focus(),
		show(text) { editor.executeEdits('rocketbrain.field', [{ range: model.getFullModelRange(), text }]); editor.setPosition(model.getFullModelRange().getEndPosition()); },
		grow(on) { open = on; editor.updateOptions({ scrollbar: { vertical: on ? 'auto' : 'hidden', horizontal: on ? 'auto' : 'hidden' } }); },
		dispose() { box.removeEventListener('keydown', pressed); editor.dispose(); model.dispose(); float.remove(); }
	};
}
// Services are handed to commands only.
CommandsRegistry.registerCommand('rocketbrain.desktop.sqlField', (accessor: ServicesAccessor) => {
	const services: FieldServices = { make: accessor.get(IInstantiationService), models: accessor.get(IModelService), languages: accessor.get(ILanguageService), keys: accessor.get(IKeybindingService), settings: accessor.get(IConfigurationService) };
	return (options: SqlFieldOptions) => createSqlField(services, options);
});
// END ROCKETBRAIN SQL FIELD
