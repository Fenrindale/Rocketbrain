import { Event } from '../../base/common/event.js';
import { DisposableStore } from '../../base/common/lifecycle.js';
import { URI } from '../../base/common/uri.js';
import { EditorExtensionsRegistry } from '../../editor/browser/editorExtensions.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { DiffEditorWidget } from '../../editor/browser/widget/diffEditor/diffEditorWidget.js';
import { IDiffProviderFactoryService } from '../../editor/browser/widget/diffEditor/diffProviderFactoryService.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { Range } from '../../editor/common/core/range.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { OverviewRulerLane, TrackedRangeStickiness } from '../../editor/common/model.js';
import type { ITextModel } from '../../editor/common/model.js';
import { IModelService } from '../../editor/common/services/model.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { IClipboardService } from '../../platform/clipboard/common/clipboardService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import { ServiceCollection } from '../../platform/instantiation/common/serviceCollection.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IUndoRedoService, UndoRedoElementType, UndoRedoGroup } from '../../platform/undoRedo/common/undoRedo.js';
import type { IAuxiliaryWindow, IAuxiliaryWindowService } from '../services/auxiliaryWindow/browser/auxiliaryWindowService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { connectLocalHistory } from './rocketbrainLocalHistory.js';
import { showGitSelectionHistory } from './rocketbrainGitSelectionHistory.js';
import type { GitSelectionRequest } from './rocketbrainGitSelectionHistory.js';
import { showGitMerge } from './rocketbrainGitMerge.js';
import type { GitMergeLines, GitMergeRequest, GitMergeSide, GitMergeView } from './rocketbrainGitMerge.js';
import type { HistoryDiff, HistorySide, HistoryWindow, LocalHistoryHost } from './rocketbrainLocalHistory.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { previewServices } from './rocketbrainPreviewServices.js';
import { DiffRulesProvider } from './rocketbrainDiffRules.js';
import { showRecordedMenu } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN LOCAL HISTORY CONNECT
// What ties the Local History windows to the separate windows, the diff editor and the documents of Code OSS.

export interface LocalHistoryWorkbench {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>;
	readonly styles: string;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	window(options: Parameters<IAuxiliaryWindowService['open']>[0]): Promise<IAuxiliaryWindow>;
}

const historyScheme = 'rocketbrain-local-history';
let modelCount = 0;

// The diff editor with the two contents. The right side is the document itself when it is the file as it is now.
function createHistoryDiff(accessor: ServicesAccessor, container: HTMLElement, changed: () => void): HistoryDiff {
	const instantiation = accessor.get(IInstantiationService), models = accessor.get(IModelService), languages = accessor.get(ILanguageService), texts = accessor.get(ITextModelService);
	// The differences come from Code OSS or from the rules of the Settings menu.
	const rules = new DiffRulesProvider(accessor.get(IDiffProviderFactoryService).createDiffProvider({ diffAlgorithm: 'advanced' }), isEven => folding(isEven));
	const outer = previewServices(instantiation), services = outer.createChild(new ServiceCollection([IDiffProviderFactoryService, { _serviceBrand: undefined, createDiffProvider: () => rules }])), editor = services.createInstance(DiffEditorWidget, container, { automaticLayout: true, originalEditable: false, readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, useInlineViewWhenSpaceIsLimited: false, renderMarginRevertIcon: false, renderGutterMenu: false, renderOverviewRuler: false, fixedOverflowWidgets: true, enableSplitViewResizing: true }, {});
	const lifetime = new DisposableStore(); let folded = false, isEven = true;
	// Unchanged parts fold on both sides at once, so they have to be equally long.
	function folding(value = isEven): void { isEven = value; if (!lifetime.isDisposed) editor.updateOptions({ hideUnchangedRegions: { enabled: folded && isEven } }); }
	let shown = new DisposableStore(), turn = 0, numbers = true, lone = false, starts: [number, number] = [0, 0];
	lifetime.add(editor.onDidUpdateDiff(changed));
	const text = (side: HistorySide, store: DisposableStore): ITextModel => {
		const path = `/${side.name ?? 'file'}`, model = models.createModel(side.text ?? '', languages.createByFilepathOrFirstLine(URI.file(path)), URI.from({ scheme: historyScheme, path, query: String(++modelCount) }));
		store.add(model); return model;
	};
	const count = (start: number) => numbers ? start ? (line: number) => String(line + start) : 'on' as const : 'off' as const;
	const numbering = () => { editor.getOriginalEditor().updateOptions({ lineNumbers: lone ? 'off' : count(starts[0]) }); editor.getModifiedEditor().updateOptions({ lineNumbers: count(starts[1]) }); };
	const drop = () => { editor.setModel(null); shown.dispose(); shown = new DisposableStore(); };
	// The documents go before the editor: a disposed editor refuses to let them go, and they would stay open.
	lifetime.add({ dispose: () => { turn++; drop(); } }); lifetime.add(editor); lifetime.add(services); lifetime.add(outer);
	return {
		async show(left, right) {
			const mine = ++turn, store = new DisposableStore(), own = !!right.uri && !right.part;
			// A side that does not exist takes the language of the other one. Then one content is shown, and all of it in the colour of a new or a deleted file.
			const name = left.name ?? right.name, gone = right.state === 'none', made = left.state === 'none' && !gone; let modified: ITextModel;
			const held = own ? models.getModel(URI.parse(right.uri!)) : null;
			// The result of a merge is a document of its window, which no provider gives.
			if (held?.uri.scheme === mergeScheme) modified = held;
			else if (own) {
				const reference = await texts.createModelReference(URI.parse(right.uri!)).catch(() => undefined);
				if (mine !== turn) { reference?.dispose(); store.dispose(); return; }
				if (reference) { store.add(reference); modified = reference.object.textEditorModel; } else modified = text({ ...right, name: right.name ?? name }, store);
			} else modified = text(gone ? { ...left, name } : { ...right, name: right.name ?? name }, store);
			const original = text(gone || made ? { ...left, text: modified.getValue(), name } : { ...left, name }, store);
			if (gone || made) {
				const kind = gone ? 'delete' : 'insert', marks = modified.deltaDecorations([], [{ range: modified.getFullModelRange(), options: { description: 'rocketbrain-local-history', isWholeLine: true, className: `line-${kind}`, marginClassName: `gutter-${kind}`, stickiness: TrackedRangeStickiness.AlwaysGrowsWhenTypingAtEdges } }]), model = modified;
				store.add({ dispose: () => { if (!model.isDisposed()) model.deltaDecorations(marks, []); } }); store.add(modified.onDidChangeContent(() => original.setValue(model.getValue())));
			}
			drop(); shown = store; lone = gone || made; starts = gone ? [0, left.from ?? 0] : [left.from ?? 0, right.from ?? 0];
			editor.updateOptions({ readOnly: !own }); editor.setModel({ original, modified }); numbering();
			await editor.waitForDiff(); if (mine === turn && editor.getLineChanges()?.length) editor.revealFirstDiff();
		},
		clear() { turn++; drop(); },
		layout() { editor.layout(); },
		options(value) {
			numbers = value.numbers; folded = value.folded; folding(); rules.set(value);
			editor.updateOptions({ renderSideBySide: value.columns === 2, ignoreTrimWhitespace: value.ignore === 'trim', renderWhitespace: value.blanks ? 'all' : 'none', guides: { indentation: value.guides }, wordWrap: value.wrap ? 'on' : 'off', diffWordWrap: value.wrap ? 'on' : 'off' });
			numbering();
		},
		step(by) { editor.goToDiff(by < 0 ? 'previous' : 'next'); },
		count() { return editor.getModel() ? editor.getLineChanges()?.length : undefined; },
		line() { return (editor.getModifiedEditor().getPosition()?.lineNumber ?? 1) + starts[1]; },
		find(word) { void (lone ? editor.getModifiedEditor() : editor.getOriginalEditor()).getAction('editor.actions.findWithArgs')?.run({ searchString: word, isRegex: false, matchWholeWord: false, isCaseSensitive: false, findInSelection: false }); },
		focus() { editor.getModifiedEditor().focus(); },
		dispose() { lifetime.dispose(); }
	};
}

// The three editors of the merge window of Git (docs/desktop-03820-git-conflicts.md, docs/desktop-05890-merge-window.md). The sides are
// read-only; the result is a document of its own until the window saves it.
const mergeScheme = 'rocketbrain-git-merge';
const mergeColors: Record<string, string> = { conflict: '#e85c5ccc', modified: '#568ee8cc', inserted: '#5cb45ccc', deleted: '#969696cc' };
function createGitMergeView(accessor: ServicesAccessor, containers: Record<GitMergeSide, HTMLElement>): GitMergeView {
	const instantiation = accessor.get(IInstantiationService), models = accessor.get(IModelService), languages = accessor.get(ILanguageService), undoing = accessor.get(IUndoRedoService);
	const services = previewServices(instantiation), lifetime = new DisposableStore(), sides = ['ours', 'result', 'theirs'] as const;
	const make = (side: GitMergeSide) => services.createInstance(CodeEditorWidget, containers[side], { automaticLayout: true, readOnly: side !== 'result', minimap: { enabled: false }, scrollBeyondLastLine: false,
		contextmenu: false, fixedOverflowWidgets: true, glyphMargin: false, folding: false, lineDecorationsWidth: 6, lineNumbersMinChars: 3, overviewRulerLanes: 1, stickyScroll: { enabled: false },
		renderLineHighlight: side === 'result' ? 'line' : 'none', occurrencesHighlight: 'off', selectionHighlight: false }, { contributions: EditorExtensionsRegistry.getSomeEditorContributions(['editor.contrib.findController']) });
	const editors = { ours: make('ours'), result: make('result'), theirs: make('theirs') };
	const tracked = new Map<string, string>(), paints = new Map<GitMergeSide, string[]>(), zones = new Map<GitMergeSide, string[]>(), changes: (() => void)[] = [];
	let tracks = 0, shown = new DisposableStore(), folded: Record<GitMergeSide, GitMergeLines[]> = { ours: [], result: [], theirs: [] };
	// The documents go before the editors, as in the diff of Local History.
	const drop = () => { for (const side of sides) editors[side].setModel(null); shown.dispose(); shown = new DisposableStore(); tracked.clear(); paints.clear(); zones.clear(); folded = { ours: [], result: [], theirs: [] }; };
	lifetime.add({ dispose: drop });
	for (const side of sides) lifetime.add(editors[side]);
	lifetime.add(services);
	const model = (side: GitMergeSide) => editors[side].getModel()!;
	const at = (text: ITextModel, line: number) => line < text.getLineCount() ? { lineNumber: line + 1, column: 1 } : { lineNumber: text.getLineCount(), column: text.getLineMaxColumn(text.getLineCount()) };
	const rangeOf = (text: ITextModel, [from, to]: GitMergeLines) => { const start = at(text, from), end = at(text, to); return new Range(start.lineNumber, start.column, end.lineNumber, end.column); };
	const height = (side: GitMergeSide) => editors[side].getOption(EditorOption.lineHeight) || 19;
	// Where the wave of a folded part starts in the whole text of an editor. It stands below the line before the part.
	const waveTop = (side: GitMergeSide, [from]: GitMergeLines) => from ? editors[side].getBottomForLineNumber(from) : 0;
	const place = (key: string, lines: GitMergeLines) => { const id = tracked.get(key), text = model('result'); if (id) text.changeDecorations(change => change.changeDecoration(id, rangeOf(text, lines))); };
	return {
		show({ ours, result, theirs, name }) {
			drop(); const language = languages.createByFilepathOrFirstLine(URI.file(`/${name}`));
			for (const [side, text] of [['ours', ours], ['result', result], ['theirs', theirs]] as const) {
				const made = models.createModel(text, language, URI.from({ scheme: mergeScheme, path: `/${side}/${name}`, query: String(++modelCount) }));
				shown.add(made); editors[side].setModel(made);
			}
			shown.add(model('result').onDidChangeContent(() => { for (const listener of changes) listener(); }));
		},
		result() { return model('result').getValue(); },
		address() { return model('result').uri.toString(); },
		track(lines) {
			const key = String(++tracks), [id] = model('result').deltaDecorations([], [{ range: rangeOf(model('result'), lines), options: { description: 'rocketbrain-git-merge-track', stickiness: TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } }]);
			tracked.set(key, id); return key;
		},
		lines(key) {
			const id = tracked.get(key), range = id ? model('result').getDecorationRange(id) : null;
			if (!range) return undefined;
			return [range.startColumn === 1 ? range.startLineNumber - 1 : range.startLineNumber, range.endColumn === 1 ? range.endLineNumber - 1 : range.endLineNumber];
		},
		move(key, lines) { place(key, lines); },
		text(key) { const id = tracked.get(key), range = id ? model('result').getDecorationRange(id) : null; return range ? model('result').getValueInRange(range) : ''; },
		apply(list, undone, redone) {
			const result = model('result'), group = new UndoRedoGroup(), nothing = () => {};
			// The states stand on both sides of the text in the stack of Undo: they come back after the text whichever way it goes.
			const step = (undo: () => void, redo: () => void) => undoing.pushElement({ type: UndoRedoElementType.Resource, resource: result.uri, label: 'Merge', code: 'rocketbrain.gitMerge', undo, redo }, group);
			const edits = list.flatMap(({ id: key, text }) => { const id = tracked.get(key), range = id ? result.getDecorationRange(id) : null; return range ? [{ range, text, forceMoveMarkers: true }] : []; });
			result.pushStackElement(); step(undone, edits.length ? nothing : redone);
			if (!edits.length) return;
			result.pushEditOperations(editors.result.getSelections(), edits, () => null, group); result.pushStackElement(); step(nothing, redone);
		},
		paint(marks) {
			for (const side of sides) {
				const text = model(side), description = 'rocketbrain-git-merge', last = text.getLineCount(), list = marks.filter(mark => mark.side === side).flatMap(({ lines: [from, to], kind, isSettled, words }) => {
					const look = `rb-gitm-line rb-gitm-${kind}${isSettled ? ' rb-gitm-settled' : words ? ' rb-gitm-light' : ''}`, overviewRuler = isSettled ? null : { color: mergeColors[kind], position: OverviewRulerLane.Full };
					// Lines that a side took away show as a line between the lines around them.
					if (from === to) {
						const isBelow = from >= last, line = isBelow ? last : from + 1;
						return [{ range: new Range(line, 1, line, 1), options: { description, isWholeLine: true, className: `${look} rb-gitm-empty rb-gitm-empty-${isBelow ? 'below' : 'above'}`, overviewRuler } }];
					}
					const end = Math.min(to, last), whole = (start: number, stop: number, className: string) => ({ range: new Range(start, 1, stop, 1), options: { description, isWholeLine: true, className } });
					// What is settled has only a dotted line above and below.
					if (isSettled) return [whole(from + 1, from + 1, `${look} rb-gitm-settled-top`), whole(end, end, `${look} rb-gitm-settled-bottom`)];
					return [{ range: new Range(from + 1, 1, end, 1), options: { description, isWholeLine: true, className: look, linesDecorationsClassName: `rb-gitm-margin rb-gitm-${kind}`, overviewRuler } },
						...(words ?? []).filter(([line]) => line < last).map(([line, start, stop]) => ({ range: new Range(line + 1, start + 1, line + 1, stop + 1), options: { description, className: `rb-gitm-word rb-gitm-${kind}` } }))];
				});
				paints.set(side, text.deltaDecorations(paints.get(side) ?? [], list));
			}
		},
		fold(parts, open) {
			for (const side of sides) {
				const editor = editors[side], same = (a: readonly GitMergeLines[], b: readonly GitMergeLines[]) => a.length === b.length && a.every(([from, to], index) => from === b[index][0] && to === b[index][1]);
				if (same(parts[side], folded[side])) continue;
				editor.setHiddenAreas(parts[side].map(([from, to]) => new Range(from + 1, 1, to, 1)));
				editor.changeViewZones(accessor => {
					for (const id of zones.get(side) ?? []) accessor.removeZone(id);
					zones.set(side, parts[side].map(([from, to], index) => {
						const domNode = editor.getDomNode()!.ownerDocument.createElement('div'); domNode.className = 'rb-gitm-fold'; domNode.title = `${to - from} lines, press to show them`;
						domNode.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); open(index); });
						return accessor.addZone({ afterLineNumber: from, heightInLines: 1, domNode, showInHiddenAreas: true });
					}));
				});
			}
			folded = parts;
		},
		count(side) { return model(side).getLineCount(); },
		top(side, line) {
			const editor = editors[side], text = model(side), shown = line < text.getLineCount() ? editor.getTopForLineNumber(line + 1) : editor.getBottomForLineNumber(text.getLineCount());
			return shown - editor.getScrollTop();
		},
		foldTop(side, index) { return waveTop(side, folded[side][index]) - editors[side].getScrollTop(); },
		topLine(side) {
			const editor = editors[side], scroll = editor.getScrollTop(), wave = folded[side].find(part => scroll >= waveTop(side, part) && scroll < waveTop(side, part) + height(side));
			if (wave) return wave[0] + (scroll - waveTop(side, wave)) / height(side) * (wave[1] - wave[0]);
			let low = 1, high = model(side).getLineCount();
			while (low < high) { const middle = Math.ceil((low + high) / 2); if (editor.getTopForLineNumber(middle) <= scroll) low = middle; else high = middle - 1; }
			// A folded line counts as the shown one before it.
			const line = folded[side].find(([from, to]) => low > from && low <= to)?.[0] ?? low, top = editor.getTopForLineNumber(line), tall = editor.getBottomForLineNumber(line) - top;
			return line - 1 + Math.min(1, Math.max(0, scroll - top) / (tall || height(side)));
		},
		showLine(side, line) {
			const editor = editors[side], wave = folded[side].find(([from, to]) => line >= from && line < to);
			if (wave) { editor.setScrollTop(waveTop(side, wave) + (line - wave[0]) / (wave[1] - wave[0]) * height(side)); return; }
			const whole = Math.max(0, Math.min(Math.floor(line), model(side).getLineCount() - 1)), top = editor.getTopForLineNumber(whole + 1);
			editor.setScrollTop(top + Math.min(1, line - whole) * (editor.getBottomForLineNumber(whole + 1) - top));
		},
		caret() { return (editors.result.getPosition()?.lineNumber ?? 1) - 1; },
		moveCaret(line) { editors.result.setPosition({ lineNumber: Math.min(line + 1, model('result').getLineCount()), column: 1 }); },
		selection(side) { const range = editors[side].getSelection(); return range && !range.isEmpty() ? model(side).getValueInRange(range) : ''; },
		options(value) {
			for (const side of sides) editors[side].updateOptions({ lineNumbers: value.numbers ? 'on' : 'off', renderWhitespace: value.blanks ? 'all' : 'none', guides: { indentation: value.guides }, wordWrap: value.wrap ? 'on' : 'off' });
		},
		onScroll(listener) { for (const side of sides) lifetime.add(editors[side].onDidScrollChange(event => { if (event.scrollTopChanged) listener(side); })); },
		onChange(listener) { changes.push(listener); },
		onCaret(listener) { lifetime.add(editors.result.onDidChangeCursorPosition(() => listener())); },
		layout() { for (const side of sides) editors[side].layout(); },
		focus() { editors.result.focus(); },
		dispose() { lifetime.dispose(); }
	};
}

export function connectLocalHistoryWindows(workbench: LocalHistoryWorkbench): DisposableStore {
	const disposables = new DisposableStore(), { dialogs } = workbench;
	const pick = (request: Record<string, unknown>) => workbench.run<string>('rocketbrain.desktop.pickPath', request).then(value => value ?? undefined);
	const hostOf = (root: HTMLElement, own: Pick<GitDialogHost, 'closeDialog' | 'focusBack' | 'menu'>): GitDialogHost => ({ root, get closeDialog() { return own.closeDialog; }, set closeDialog(value) { own.closeDialog = value; }, focusBack: own.focusBack, menu: own.menu, pickFile: file => pick({ file }), pickFolder: folder => pick({ folder }) });
	const open = async (title: string, { width, height }: { width: number; height: number }): Promise<HistoryWindow> => {
		const owner = dialogs.root.ownerDocument.defaultView!, screen = owner.screen;
		const auxiliary = await workbench.window({ bounds: { width: Math.min(width, (screen?.availWidth ?? width) - 40), height: Math.min(height, (screen?.availHeight ?? height) - 40) }, nativeTitlebar: true }), { container, window } = auxiliary;
		const style = dialogs.root.ownerDocument.createElement('style'); style.className = 'rb-workbench-style'; style.textContent = workbench.styles;
		container.classList.add('rb-workbench'); container.append(style); window.document.title = title;
		// A window that is closed from here tells nobody that it was unloaded.
		let end = () => {}; const closed = new Promise<void>(resolve => { end = resolve; Event.once(auxiliary.onUnload)(() => resolve()); }), close = () => { end(); auxiliary.dispose(); };
		const key = (event: KeyboardEvent) => { if (event.key === 'F4' && event.altKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); event.stopImmediatePropagation(); close(); } };
		window.addEventListener('keydown', key, true);
		await auxiliary.whenStylesHaveLoaded;
		return { root: container, focus: () => window.focus(), close, closed };
	};
	const command = (id: string, run: (request: unknown, host: LocalHistoryHost) => unknown) => disposables.add(CommandsRegistry.registerCommand(id, (accessor: ServicesAccessor, request: unknown) => {
			const instantiation = accessor.get(IInstantiationService), editors = accessor.get(IEditorService);
			return run(request, {
				open, diff: (container, changed) => instantiation.invokeFunction(createHistoryDiff, container, changed),
				dialogs: root => hostOf(root, { closeDialog: undefined, menu: (point, label, entries) => { showRecordedMenu(root, point, label, entries); } }),
				jump: async (uri, line) => { await editors.openEditor({ resource: URI.parse(uri), options: { pinned: true, selection: { startLineNumber: line, startColumn: 1 } } }); dialogs.root.ownerDocument.defaultView!.focus(); }
			});
		}));
	connectLocalHistory({ dialogs: hostOf(dialogs.root, dialogs), run: (command, ...args) => workbench.run(command, ...args), command });
	// The diff preview of a History tab of Git uses the same diff editor; the Git window asks for the way to make one once.
	disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.historyDiff', (accessor: ServicesAccessor) => {
		const instantiation = accessor.get(IInstantiationService);
		return (container: HTMLElement, changed: () => void) => instantiation.invokeFunction(createHistoryDiff, container, changed);
	}));
	// The merge window of Git stands in the same kind of window too.
	disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.gitMergeWindow', (accessor: ServicesAccessor, request: GitMergeRequest) => {
		const instantiation = accessor.get(IInstantiationService), configuration = accessor.get(IConfigurationService), clipboard = accessor.get(IClipboardService), editors = accessor.get(IEditorService);
		return showGitMerge({ open, view: containers => instantiation.invokeFunction(createGitMergeView, containers), diff: (container, changed) => instantiation.invokeFunction(createHistoryDiff, container, changed),
			settings: () => ({ context: Math.max(1, Number(configuration.getValue('diffEditor.hideUnchangedRegions.contextLineCount')) || 3), applyChanges: configuration.getValue('rocketbrain.merge.applyNonConflicting') === true, resolveImports: configuration.getValue('rocketbrain.merge.resolveImports') === true }),
			clipboard: () => clipboard.readText(),
			jump: async (file, line) => { await editors.openEditor({ resource: URI.file(file), options: { pinned: true, selection: { startLineNumber: line, startColumn: 1 } } }); dialogs.root.ownerDocument.defaultView!.focus(); },
			dialogs: root => hostOf(root, { closeDialog: undefined, menu: (point, label, entries) => { showRecordedMenu(root, point, label, entries); } }) }, request);
	}));
	// History for Selection of Git stands in the same kind of window (docs/desktop-03770-git-selection-history.md).
	command('rocketbrain.desktop.gitSelectionHistory', (given, host) => { const request = given as GitSelectionRequest | undefined; return Array.isArray(request?.rows) ? showGitSelectionHistory(host, request) : undefined; });
	return disposables;
}
// END ROCKETBRAIN LOCAL HISTORY CONNECT
