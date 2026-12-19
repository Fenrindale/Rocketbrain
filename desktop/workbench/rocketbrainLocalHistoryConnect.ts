import { Event } from '../../base/common/event.js';
import { DisposableStore } from '../../base/common/lifecycle.js';
import { URI } from '../../base/common/uri.js';
import { DiffEditorWidget } from '../../editor/browser/widget/diffEditor/diffEditorWidget.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { TrackedRangeStickiness } from '../../editor/common/model.js';
import type { ITextModel } from '../../editor/common/model.js';
import { IModelService } from '../../editor/common/services/model.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { ServiceCollection } from '../../platform/instantiation/common/serviceCollection.js';
import { IEditorProgressService, emptyProgressRunner } from '../../platform/progress/common/progress.js';
import type { IAuxiliaryWindow, IAuxiliaryWindowService } from '../services/auxiliaryWindow/browser/auxiliaryWindowService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { connectLocalHistory } from './rocketbrainLocalHistory.js';
import { showGitSelectionHistory } from './rocketbrainGitSelectionHistory.js';
import type { GitSelectionRequest } from './rocketbrainGitSelectionHistory.js';
import type { HistoryDiff, HistorySide, HistoryWindow, LocalHistoryHost } from './rocketbrainLocalHistory.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { showRecordedMenu } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN LOCAL HISTORY CONNECT
// What ties the Local History windows to the separate windows, the diff editor and the documents of Code OSS.

export interface LocalHistoryWorkbench {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>;
	readonly styles: string;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	window(options: Parameters<IAuxiliaryWindowService['open']>[0]): Promise<IAuxiliaryWindow>;
}

// Code OSS gives this service to the editors in its editor area only, and a diff editor cannot be made without it.
const quietProgress = { _serviceBrand: undefined, show: () => emptyProgressRunner, showWhile: async (work: Promise<unknown>) => { await work; } };
const historyScheme = 'rocketbrain-local-history';
let modelCount = 0;

// The diff editor with the two contents. The right side is the document itself when it is the file as it is now.
function createHistoryDiff(accessor: ServicesAccessor, container: HTMLElement, changed: () => void): HistoryDiff {
	const instantiation = accessor.get(IInstantiationService), models = accessor.get(IModelService), languages = accessor.get(ILanguageService), texts = accessor.get(ITextModelService);
	const services = instantiation.createChild(new ServiceCollection([IEditorProgressService, quietProgress])), editor = services.createInstance(DiffEditorWidget, container, { automaticLayout: true, originalEditable: false, readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, useInlineViewWhenSpaceIsLimited: false, renderMarginRevertIcon: false, renderGutterMenu: false, renderOverviewRuler: true, fixedOverflowWidgets: true, enableSplitViewResizing: true }, {});
	const lifetime = new DisposableStore(); let shown = new DisposableStore(), turn = 0, numbers = true, lone = false, starts: [number, number] = [0, 0];
	lifetime.add(editor.onDidUpdateDiff(changed));
	const text = (side: HistorySide, store: DisposableStore): ITextModel => {
		const path = `/${side.name ?? 'file'}`, model = models.createModel(side.text ?? '', languages.createByFilepathOrFirstLine(URI.file(path)), URI.from({ scheme: historyScheme, path, query: String(++modelCount) }));
		store.add(model); return model;
	};
	const count = (start: number) => numbers ? start ? (line: number) => String(line + start) : 'on' as const : 'off' as const;
	const numbering = () => { editor.getOriginalEditor().updateOptions({ lineNumbers: lone ? 'off' : count(starts[0]) }); editor.getModifiedEditor().updateOptions({ lineNumbers: count(starts[1]) }); };
	const drop = () => { editor.setModel(null); shown.dispose(); shown = new DisposableStore(); };
	// The documents go before the editor: a disposed editor refuses to let them go, and they would stay open.
	lifetime.add({ dispose: () => { turn++; drop(); } }); lifetime.add(editor); lifetime.add(services);
	return {
		async show(left, right) {
			const mine = ++turn, store = new DisposableStore(), own = !!right.uri && !right.part;
			// A side that does not exist takes the language of the other one. Then one content is shown, and all of it in the colour of a new or a deleted file.
			const name = left.name ?? right.name, gone = right.state === 'none', made = left.state === 'none' && !gone; let modified: ITextModel;
			if (own) {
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
			numbers = value.numbers;
			editor.updateOptions({ renderSideBySide: value.columns === 2, hideUnchangedRegions: { enabled: value.folded }, ignoreTrimWhitespace: value.trim, renderWhitespace: value.blanks ? 'all' : 'none', guides: { indentation: value.guides }, wordWrap: value.wrap ? 'on' : 'off', diffWordWrap: value.wrap ? 'on' : 'off' });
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
	// History for Selection of Git stands in the same kind of window (docs/desktop-03770-git-selection-history.md).
	command('rocketbrain.desktop.gitSelectionHistory', (given, host) => { const request = given as GitSelectionRequest | undefined; return Array.isArray(request?.rows) ? showGitSelectionHistory(host, request) : undefined; });
	return disposables;
}
// END ROCKETBRAIN LOCAL HISTORY CONNECT
