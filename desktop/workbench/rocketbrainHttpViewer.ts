import { URI } from '../../base/common/uri.js';
import { EditorExtensionsRegistry } from '../../editor/browser/editorExtensions.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { IModelService } from '../../editor/common/services/model.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import type { IInstantiationService, ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import type { HttpAction, HttpShown, HttpViewer, HttpViewerOptions } from './rocketbrainHttpResponses.js';

// BEGIN ROCKETBRAIN HTTP VIEWER
// The text of an answer in an editor of Code OSS that cannot be written: it colors the body, folds it and finds text in it. The marks,
// chips and arrows of rocketbrainHttpResponses.ts are its decorations.
let httpViewerCount = 0;
const httpViewerParts = ['editor.contrib.folding', 'editor.contrib.findController', 'editor.linkDetector'];

export function createHttpViewer(accessor: ServicesAccessor, make: IInstantiationService, { box, label, write = false, act }: HttpViewerOptions): HttpViewer {
	const models = accessor.get(IModelService), languages = accessor.get(ILanguageService), own = accessor.get(IConfigurationService).getValue<{ fontFamily?: string; fontSize?: number; fontLigatures?: boolean | string } | undefined>('editor') ?? {};
	const editor = make.createInstance(CodeEditorWidget, box, {
		readOnly: !write, domReadOnly: !write, ariaLabel: label, automaticLayout: true, fontFamily: own.fontFamily, fontSize: own.fontSize, fontLigatures: own.fontLigatures, minimap: { enabled: false }, lineNumbers: 'off', glyphMargin: false, lineDecorationsWidth: write ? 8 : 18, folding: !write, showFoldingControls: 'always',
		scrollBeyondLastLine: false, renderLineHighlight: 'none', overviewRulerLanes: 0, overviewRulerBorder: false, contextmenu: false, stickyScroll: { enabled: false }, occurrencesHighlight: 'off', selectionHighlight: false, matchBrackets: 'never', guides: { indentation: false }, unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false }, padding: { top: 4, bottom: 4 }, fixedOverflowWidgets: true,
	}, { isSimpleWidget: true, contributions: write ? [] : EditorExtensionsRegistry.getSomeEditorContributions(httpViewerParts) });
	const model = models.createModel('', null, URI.from({ scheme: 'rocketbrain-http-answer', path: `/${++httpViewerCount}` })), marks = editor.createDecorationsCollection(); editor.setModel(model);
	let language = '', shown: HttpShown | undefined, zone: { id: string; node: HTMLElement; line: number; height: number } | undefined, down: { line: number; column: number } | undefined;
	const at = (line: number, from: number, to = from) => ({ startLineNumber: line, startColumn: from, endLineNumber: line, endColumn: to });
	const hang = (next?: HttpShown['zone']) => {
		if (zone?.node === next?.node && zone?.line === next?.line && zone?.height === next?.height) return;
		editor.changeViewZones(zones => { if (zone) zones.removeZone(zone.id); zone = undefined; if (next) { next.node.style.zIndex = '10'; zone = { ...next, id: zones.addZone({ afterLineNumber: next.line, heightInPx: next.height, domNode: next.node, suppressMouseDown: true }) }; } });
	};
	const listeners = [
		editor.onMouseDown(event => {
			const { target } = event; if (!event.event.leftButton) return; const data = (target as { detail?: { injectedText?: { options?: { attachedData?: { http?: HttpAction } } } } }).detail?.injectedText?.options?.attachedData?.http; down = undefined;
			if (data) { event.event.preventDefault(); act(data); return; }
			const fold = target.type === 4 && shown?.folds.find(item => item.line === target.position?.lineNumber); if (fold) { event.event.preventDefault(); act(fold.action); return; }
			if (target.position && target.type === 6) down = { line: target.position.lineNumber, column: target.position.column };
		}),
		// A part with an action is pressed, not marked: the button goes up where it went down.
		editor.onMouseUp(({ target }) => { const from = down; down = undefined; if (!from || target.position?.lineNumber !== from.line || target.position.column !== from.column) return; const mark = shown?.marks.find(item => item.action && item.line === from.line && item.from <= from.column && from.column < item.to); if (mark?.action) act(mark.action); }),
	];
	return {
		show(next, same) {
			if (next.language !== language) { language = next.language; model.setLanguage(languages.createById(language)); }
			const old = model.getValue(), { text } = next;
			if (old !== text) {
				// A text that only goes on keeps the place it is read at; a stream read at its end is followed.
				const start = same && old && text.startsWith(old) ? model.getFullModelRange().getEndPosition() : undefined, state = same && !start ? editor.saveViewState() : undefined;
				if (start) { const below = next.follow && editor.getScrollTop() + editor.getLayoutInfo().height >= editor.getScrollHeight() - 30; model.applyEdits([{ range: { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: start.lineNumber, endColumn: start.column }, text: text.slice(old.length) }]); if (below) editor.revealLine(model.getLineCount()); }
				else { model.setValue(text); if (state) editor.restoreViewState(state); else editor.setScrollPosition({ scrollTop: 0, scrollLeft: 0 }); }
			}
			shown = next; hang(next.zone);
			marks.set([
				...next.marks.map(mark => ({ range: at(mark.line, mark.from, mark.to), options: { description: 'rocketbrain-http', inlineClassName: `rb-http-mark-${mark.look}` } })),
				...next.chips.map(chip => { const column = model.getLineMaxColumn(chip.line); return { range: at(chip.line, column), options: { description: 'rocketbrain-http', showIfCollapsed: true, after: { content: ` ${chip.text.replace(/ /gu, ' ')} `, inlineClassName: 'rb-http-chip', inlineClassNameAffectsLetterSpacing: true, attachedData: { http: chip.action } } } }; }),
				...next.folds.map(fold => ({ range: at(fold.line, 1), options: { description: 'rocketbrain-http', linesDecorationsClassName: `codicon codicon-chevron-${fold.open ? 'down' : 'right'} rb-http-arrow` } })),
			]);
		},
		wrap(on) { editor.updateOptions({ wordWrap: on ? 'on' : 'off' }); }, scroll(to) { if (to === 'start') editor.setScrollTop(0); else editor.setScrollTop(editor.getScrollHeight()); },
		text: () => model.getValue(), focus: () => editor.focus(), layout: () => editor.layout(), dispose() { for (const item of listeners) item.dispose(); hang(); editor.dispose(); model.dispose(); },
	};
}
// END ROCKETBRAIN HTTP VIEWER
