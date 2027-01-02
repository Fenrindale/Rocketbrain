import { VSBuffer } from '../../base/common/buffer.js';
import { URI } from '../../base/common/uri.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import type { ITextModel } from '../../editor/common/model.js';
import { ILanguageFeaturesService } from '../../editor/common/services/languageFeatures.js';
import { IModelService } from '../../editor/common/services/model.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { IClipboardService } from '../../platform/clipboard/common/clipboardService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ContextKeyExpr } from '../../platform/contextkey/common/contextkey.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../platform/files/common/files.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IOpenerService } from '../../platform/opener/common/opener.js';
import { IDebugService } from '../contrib/debug/common/debug.js';
import type { IBreakpoint, IDataBreakpoint, IDebugSession, IFunctionBreakpoint, IStackFrame } from '../contrib/debug/common/debug.js';
import { Expression } from '../contrib/debug/common/debugModel.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { IViewsService } from '../services/views/common/viewsService.js';
import { breakpointAction, breakpointDrawn, breakpointGrounds, breakpointLineKind, breakpointMarks, breakpointMemberLine, breakpointNumbersSetting, breakpointSight, isBreakpointByNumber, isBreakpointOverNumber, toggleFieldWatchpoint } from './rocketbrainBreakpointLook.js';
import { consoleFolding } from './rocketbrainConsoleFolds.js';
import { connectConsoleFolds } from './rocketbrainDebugConsole.js';
import { showDebugAsk, showDebugBreakpoints, showDebugEvaluate, showDebugFilter, showDebugInspect, showDebugParallel, showDebugPointPopup, showDebugReload, showDebugRemoval, showDebugTerminate, showDebugText } from './rocketbrainDebugDialogs.js';
import type { DebugExceptionState, DebugExpressionHost, DebugPointData, DebugPoints } from './rocketbrainDebugDialogs.js';
import { chooseDebugStep, connectHotSwap } from './rocketbrainDebugEditor.js';
import type { DebugStepChoice, DebugStepTarget } from './rocketbrainDebugEditor.js';
import { createHttpViewer } from './rocketbrainHttpViewer.js';
import { debugInlineSetting, debugRenderersSetting, debugSortSetting, debugStepFiltersSetting, debugTextsSetting, debugViewsSetting } from './rocketbrainDebugViews.js';
import { createDebugWindows, debugOwner, debugWay, debugWindowStorageKey, readDebugOptions } from './rocketbrainDebugWindow.js';
import type { DebugInlineLine, DebugKind, DebugRun, DebugWatch, DebugWay, DebugWindowHost } from './rocketbrainDebugWindow.js';
import { openTraceLink, showStackTrace, stackTraceType } from './rocketbrainStackTrace.js';
import { tellAutoTests } from './rocketbrainAutoTests.js';
import { showRecentTests, showTestExport, testHistoryTitle } from './rocketbrainTestRunner.js';
import type { RecentTest, TestExport, TestRunnerPast } from './rocketbrainTestRunner.js';
import { nameTestHistoryRows } from './rocketbrainTitlebarMenu.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DEBUG CONNECT
// What ties the Run and Debug tool windows to the debugger of Code OSS, its editors and the Java side of Rocketbrain.

export interface DebugWorkbench {
	readonly root: HTMLElement;
	dialogs: { closeDialog: (() => void) | undefined };
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	closeMenu(): void;
	prompt(severity: number, message: string, choices: { label: string; run(): void }[]): void;
	copy(text: string): void;
	mode(): 'java' | 'database';
	show(kind: DebugKind, focus?: boolean): void;
	pane(kind: DebugKind): HTMLElement | undefined;
	changed(): void;
	// Rows of the Run menu have changed.
	rows?(): void;
	setting(key: string): unknown;
	change(key: string, value: unknown): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	// Whether the Services tool window shows the programs of a configuration, and the run that came to the front there.
	service?(program: { id?: string; type?: string; name: string }): boolean;
	picked?(run: DebugRun): void;
}
const debugKinds = ['run', 'debug', 'cover', 'services', 'servicesDebug'] as const, debugTabKinds = ['run', 'debug', 'cover'] as const;
/** `window` is the tool window of the program; a program in Services runs or is debugged there. */
export interface DebugProgram { name: string; kind: DebugWay; window: DebugKind; configuration: string; main?: string; stop(): void }
export const debugPointsStorageKey = 'rocketbrain.workbench.breakpoints.v1', debugAskStorageKey = 'rocketbrain.workbench.runQuestions.v1', debugRerunSetting = 'rocketbrain.run.confirmRerun', debugExpressionsSetting = 'rocketbrain.debugger.recentExpressions';
const debugUsualExceptions: DebugExceptionState = { any: false, caught: true, uncaught: true, types: [], filter: '' };
export interface DebugPointStore extends DebugExceptionState { once: string[]; stay: string[] }
export function readDebugPoints(raw: string | null): DebugPointStore {
	let saved: Partial<Record<keyof DebugPointStore, unknown>> = {};
	try { const value = JSON.parse(raw ?? '{}'); if (value && typeof value === 'object') saved = value; } catch { /* Start without exception breakpoints. */ }
	const on = (value: unknown, usual: boolean) => typeof value === 'boolean' ? value : usual, names = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 500) : [], word = (value: unknown) => typeof value === 'string' && value ? value : undefined;
	const actions = Object.entries(saved.actions && typeof saved.actions === 'object' ? saved.actions : {}).slice(0, 25).flatMap(([name, told]) => { const mode = word(told?.mode), condition = word(told?.condition); return mode || condition ? [[name, { mode, condition }] as const] : []; });
	return { any: on(saved.any, false), caught: on(saved.caught, true), uncaught: on(saved.uncaught, true), filter: typeof saved.filter === 'string' ? saved.filter : debugUsualExceptions.filter, actions: Object.fromEntries(actions), once: names(saved.once), stay: names(saved.stay),
		types: Array.isArray(saved.types) ? saved.types.filter(type => typeof type?.name === 'string').slice(0, 24).map(type => ({ name: type.name, enabled: type.enabled !== false })) : [] };
}
export const debugSoftWrapSetting = 'rocketbrain.editor.consoleSoftWraps';
// Settings > Debugger: the line where a program stops, the numbers of the lines, and breakpoints with something written into them.
const debugCenterSetting = 'rocketbrain.debug.centerExecutionPoint', debugNumberSetting = 'rocketbrain.debug.runToCursorByNumber', debugRemovalSetting = 'rocketbrain.debug.confirmRemoval', debugToggleCommand = 'editor.debug.action.toggleBreakpoint', debugIntoCommand = 'workbench.action.debug.stepInto';
// How a breakpoint goes, what is shown of the selected text, and the classes of a running program (Settings > Debugger and its pages).
const debugRemovesSetting = 'rocketbrain.debug.removeBreakpoint', debugSelectionSetting = 'rocketbrain.debug.valueTooltipOnSelection', debugExpressionsNearSetting = 'rocketbrain.debug.autoExpressions', debugSwapSetting = 'rocketbrain.java.hotSwap', debugReplaceSetting = 'rocketbrain.java.hotCodeReplace';
const debugScheme = (session: IDebugSession) => session.configuration.type === 'rocketbrain-java';

export function connectDebug(workbench: DebugWorkbench) {
	let windows: ReturnType<typeof createDebugWindows> | undefined, host: DebugWindowHost & DebugExpressionHost, points: DebugPoints, wrapped: boolean | undefined;
	const drops: (() => void)[] = [], say = (error: unknown) => { const text = error instanceof Error ? error.message : String(error); if (text && text !== 'Canceled') workbench.prompt(3, text, []); }, fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(say); };
	const asks = (name: 'terminate' | 'parallel', value?: boolean): boolean => { let saved: Record<string, unknown> = {}; try { saved = JSON.parse(workbench.read(debugAskStorageKey) ?? '{}') ?? {}; } catch { /* Ask again. */ } if (value !== undefined) workbench.write(debugAskStorageKey, JSON.stringify({ ...saved, [name]: value })); return value ?? saved[name] !== false; };

	// Runs once, with the services of the workbench.
	const start = (accessor: ServicesAccessor) => {
		if (windows) return;
		const debug = accessor.get(IDebugService), models = accessor.get(IModelService), texts = accessor.get(ITextModelService), editors = accessor.get(IEditorService), opener = accessor.get(IOpenerService), files = accessor.get(IFileService), pick = accessor.get(IFileDialogService), make = accessor.get(IInstantiationService), code = accessor.get(ICodeEditorService), clipboard = accessor.get(IClipboardService), views = accessor.get(IViewsService), languages = accessor.get(ILanguageFeaturesService), model = debug.getModel();
		const options = readDebugOptions(workbench.read(debugWindowStorageKey));
		// "Do not show this dialog in the future" of Stop and Rerun is a row of Advanced Settings since 0.595.0.
		if (!asks('parallel')) { asks('parallel', true); workbench.change(debugRerunSetting, false); }
		// Before 0.596.0 Show values inline turned on the values of Code OSS, which stood beside those of Rocketbrain.
		if (workbench.setting('debug.inlineValues') === 'auto') workbench.change('debug.inlineValues', undefined);

		drops.push(connectConsoleFolds({ root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, menu: workbench.menu,
			pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) }, workbench));

		// The values beside the code of the paused frame.
		let marked: { uri: URI; lines: readonly DebugInlineLine[]; ids: string[] } | undefined;
		const unmark = () => { if (marked?.ids.length) models.getModel(marked.uri)?.deltaDecorations(marked.ids, []); marked = undefined; };
		const mark = (uri: URI, lines: readonly DebugInlineLine[]) => {
			unmark(); const text = models.getModel(uri); if (!text || !lines.length) return;
			marked = { uri, lines, ids: text.deltaDecorations([], lines.filter(line => line.line <= text.getLineCount()).flatMap(({ line, values }) => {
				const column = text.getLineMaxColumn(line), range = { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column };
				const part = (content: string, look = '') => ({ range, options: { description: 'rocketbrain-debug-value', showIfCollapsed: true, after: { content: content.replace(/\s/gu, '\u00a0'), inlineClassName: `rb-dbg-inline${look}`, inlineClassNameAffectsLetterSpacing: true } } });
				return values.flatMap((value, index) => [part(`${index ? '    ' : '   '}${value.name}: `), part(value.text || ' ', value.changed ? ' rb-dbg-inline-changed' : '')]);
			})) };
		};
		const added = models.onModelAdded(text => { const frame = debug.getViewModel().focusedStackFrame; if (frame && text.uri.toString() === frame.source.uri.toString()) windows?.refresh(); }); drops.push(() => { added.dispose(); unmark(); });

		host = { root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, menu: workbench.menu, copy: workbench.copy, say, debug,
			pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined), run: (command, ...args) => workbench.run(command, ...args),
			expression: name => new Expression(name) as unknown as DebugWatch, read: () => workbench.read(debugWindowStorageKey), write: value => workbench.write(debugWindowStorageKey, value),
			history: text => { if (text) { options.history = [text, ...options.history.filter(item => item !== text)].slice(0, Math.max(1, Number(workbench.setting(debugExpressionsSetting)) || 50)); host.write(JSON.stringify(options)); } return options.history; },
			softWrap: value => { if (value !== undefined) workbench.change(debugSoftWrapSetting, wrapped = value); return wrapped ?? workbench.setting(debugSoftWrapSetting) === true; },
			text: frame => models.getModel(frame.source.uri)?.getValue(), source: async frame => frame.source.uri.scheme === 'file' ? (await files.readFile(frame.source.uri)).value.toString() : undefined, inline: (frame, lines) => { if (frame) mark(frame.source.uri, lines); else unmark(); },
			reveal: (frame: IStackFrame, line: number) => fail(editors.openEditor({ resource: frame.source.uri, options: { selection: { startLineNumber: line, startColumn: 1 }, pinned: !options.preview, ...options.preview ? { rocketbrainPreview: true } : {} } })),
			evaluate: expression => showDebugEvaluate(host, expression), ask: title => showDebugAsk(host, title), inspect: (name, value, known) => showDebugInspect(host, name, value, known), setting: workbench.setting, change: workbench.change, filter: type => showDebugFilter(host, type),
			hide: kind => { if (kind === 'debug') { views.closeViewContainer('workbench.view.extension.rocketbrain-java-debug'); workbench.changed(); } }, viewText: text => showDebugText(host, text),
			terminate: async name => { if (!asks('terminate')) return 'terminate'; const answer = await showDebugTerminate(host, name); if (answer && !answer.again) asks('terminate', false); return answer?.how; },
			rerun: async (session, kind) => {
				if (await workbench.run<boolean>('rocketbrain.java.debugWindow.rerun', { session: session.getId(), debug: debugWay(kind) === 'debug', ...kind === 'cover' && { coverage: true } }).catch(error => { if (debugScheme(session)) throw error; return false; })) return;
				// The running program ends first; the new one gets a console of its own.
				if (session.state) await debug.stopSession(session);
				for (let turns = 0; session.state && turns < 200; turns++) await new Promise(resolve => setTimeout(resolve, 50));
				if (session.state) throw new Error('The earlier run of this program has not ended.');
				await debug.startDebugging(session.root ? debug.getConfigurationManager().getLaunch(session.root.uri) : undefined, session.unresolvedConfiguration ?? session.configuration, { noDebug: debugWay(kind) !== 'debug' });
			},
			modify: session => fail(workbench.run<{ id: string }>('rocketbrain.java.debugWindow.configuration', session.getId()).then(found => workbench.run('rocketbrain.desktop.runConfigurationsDialog', found && { selectedId: found.id }))),
			link: (link, session) => {
				if (link.kind === 'url') fail(opener.open(link.file!, { fromUserGesture: true }));
				else if (link.kind === 'file') fail(editors.openEditor({ resource: URI.file(link.file!), options: { selection: link.line ? { startLineNumber: link.line, startColumn: link.column ?? 1 } : undefined } }));
				else if (link.kind === 'frame' && session.configuration.type === stackTraceType) fail(openTraceLink({ root: workbench.root, run: (command, ...args) => workbench.run(command, ...args), tell: text => workbench.prompt(1, text, []),
					open: (uri, line) => editors.openEditor({ resource: URI.parse(uri), options: { selection: { startLineNumber: line, startColumn: 1 }, pinned: true } }) }, link));
				else if (link.kind === 'frame') fail(workbench.run('rocketbrain.java.debugWindow.openFrame', { type: link.type, file: link.file, line: link.line }));
			},
			show: workbench.show, changed: workbench.changed, picked: run => workbench.picked?.(run),
			service: session => workbench.mode() === 'java' && workbench.service?.({ id: debugOwner(session), type: (session.configuration as { rocketbrainRunWindow?: { type?: string } }).rocketbrainRunWindow?.type, name: session.configuration.name }) === true,
			viewer: options => make.invokeFunction(accessor => createHttpViewer(accessor, make, options)),
			keep: (key, value) => { if (value !== undefined) workbench.write(key, value); return workbench.read(key); },
		};

		// Exception breakpoints are kept here; the debugger has one pair of filters and one list of classes for all of them.
		const store = readDebugPoints(workbench.read(debugPointsStorageKey)), save = () => workbench.write(debugPointsStorageKey, JSON.stringify(store)); let sent = '';
		const filters = () => {
			// Mute Breakpoints is for all of them; the debugger of Code OSS leaves exceptions out.
			const on = model.areBreakpointsActivated() && (store.any || store.types.some(type => type.enabled));
			for (const point of model.getExceptionBreakpoints()) { const want = point.filter === 'caught' ? on && store.caught : point.filter === 'uncaught' ? on && store.uncaught : undefined; if (want !== undefined && !(point as { supportsCondition?: boolean }).supportsCondition && point.enabled !== want) fail(debug.enableOrDisableBreakpoints(want, point)); }
		};
		const classes = () => {
			const types = store.types.filter(type => type.enabled).map(type => type.name), only = store.any ? [] : types, all = [...store.any ? [''] : [], ...types];
			// Several can be meant by one exception, and each does what it is set to. So one that has the usual settings is named beside the others.
			const actions = all.some(name => store.actions?.[name]) ? Object.fromEntries(all.map(name => [name, store.actions?.[name] ?? { mode: 'rocketbrain:{"suspend":"all"}' }])) : {}, next = JSON.stringify([only, store.filter, actions]); if (next === sent || workbench.mode() !== 'java') return;
			sent = next; fail(workbench.run('rocketbrain.java.debugWindow.exceptions', { only, filter: store.filter, actions }).catch(error => { sent = ''; throw error; }));
		};
		points = { java: () => workbench.mode() === 'java', exceptions: () => ({ any: store.any, caught: store.caught, uncaught: store.uncaught, types: store.types, filter: store.filter, actions: store.actions }), keep: state => { Object.assign(store, state); save(); filters(); classes(); },
			option: (id, name, value) => { const list = store[name]; if (value !== undefined && value !== list.includes(id)) { if (value) list.push(id); else list.splice(list.indexOf(id), 1); save(); } return list.includes(id); },
			locate: point => workbench.run<{ uri: string; line: number }>('rocketbrain.java.debugWindow.locate', point).then(found => found && { uri: URI.parse(found.uri), line: found.line }),
			kind: point => { const text = models.getModel(point.uri); return text ? breakpointLineKind(text, point.lineNumber) : 'line'; },
			preview: (box, uri, line, look) => {
				let gone = false; const undo: (() => void)[] = [];
				void texts.createModelReference(uri).then(found => {
					if (gone) { found.dispose(); return; }
					const editor = make.createInstance(CodeEditorWidget, box, { readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, lineNumbersMinChars: 4, folding: false, contextmenu: false, renderLineHighlight: 'none', overviewRulerLanes: 0, stickyScroll: { enabled: false } }, { isSimpleWidget: true, contributions: [] });
					editor.setModel(found.object.textEditorModel); editor.revealLineInCenter(line); const ids = editor.createDecorationsCollection(), draw = () => { const marks = [{ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { description: 'rocketbrain-breakpoint', ...breakpointDrawn(look(), isOver(editor)) } }]; ids.set([...marks, ...breakpointGrounds(marks)]); }; draw();
					const heard = model.onDidChangeBreakpoints(() => setTimeout(() => { if (!gone) draw(); }, 0));
					undo.push(() => { heard.dispose(); ids.clear(); editor.dispose(); found.dispose(); });
				}).catch(() => undefined);
				return () => { gone = true; for (const item of undo) item(); };
			},
		};
		const isOver = (editor: ICodeEditor) => isBreakpointOverNumber(editor, workbench.setting(breakpointNumbersSetting));

		// Method breakpoints and field watchpoints know a class and a member. In an open file of the class their marks stand beside the member.
		const members = new Map<ICodeEditor, { marks: ReturnType<ICodeEditor['createDecorationsCollection']>; at: Map<number, string>; drops: { dispose(): void }[] }>(); let membersTimer: ReturnType<typeof setTimeout> | undefined;
		const memberMarks = (editor: ICodeEditor, text: ITextModel) => [...model.getFunctionBreakpoints().map((point: IFunctionBreakpoint) => ({ point, kind: 'method' as const, named: point.name })), ...model.getDataBreakpoints().map((point: IDataBreakpoint) => ({ point, kind: 'field' as const, named: point.description }))].flatMap(({ point, kind, named }) => {
			const line = breakpointMemberLine(text, kind, named); if (!line || model.getBreakpoints({ uri: text.uri, lineNumber: line }).length) return [];
			return [{ id: point.getId(), range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { description: 'rocketbrain-breakpoint', glyphMargin: { position: 3 /* the right one, as for lines */ }, stickiness: 1 /* never grows */, ...breakpointMarks(named.slice(named.lastIndexOf('.') + 1).replace('#', '.'), breakpointSight(kind, point, model.getSessions(), model.areBreakpointsActivated()), point, isOver(editor)) } }];
		});
		const drawMembers = () => { for (const [editor, own] of members) { const text = editor.getModel(), marks = text ? memberMarks(editor, text) : []; own.at = new Map(marks.map(mark => [mark.range.startLineNumber, mark.id])); if (marks.length || own.marks.length) own.marks.set([...marks.map(({ range, options }) => ({ range, options })), ...breakpointGrounds(marks)]); } };
		const drawMembersSoon = (delay = 30) => { if (membersTimer !== undefined) clearTimeout(membersTimer); membersTimer = setTimeout(() => { membersTimer = undefined; drawMembers(); swap.update(); }, delay); };

		// The bar of changed code. The texts that are open are heard from the start of this window on.
		const followed = new Map<ITextModel, { dispose(): void }[]>();
		const swap = connectHotSwap({ root: workbench.root, editors: () => code.listCodeEditors().filter(editor => !editor.isSimpleWidget), models: () => [...followed.keys()], debugged: () => model.getSessions().some(session => debugScheme(session) && !session.configuration.noDebug && session.state >= 2),
			wanted: () => workbench.setting(`${debugSwapSetting}.suggest`) !== false && workbench.setting(debugReplaceSetting) !== 'never', reload: () => workbench.run('rocketbrain.java.hotCodeReplace') });
		const follow = (text: ITextModel | null) => {
			if (!text || followed.has(text) || text.uri.scheme !== 'file' || text.getLanguageId() !== 'java') return; swap.opened(text);
			followed.set(text, [text.onDidChangeContent(() => swap.edited(text)), text.onWillDispose(() => { for (const item of followed.get(text) ?? []) item.dispose(); followed.delete(text); })]);
		};
		const followMore = models.onModelAdded(follow); drops.push(() => { followMore.dispose(); for (const heard of followed.values()) for (const item of heard) item.dispose(); followed.clear(); swap.dispose(); });

		// Show value tooltip on code selection: the tooltip of the debugger, asked for the selected text in place of the word under the pointer.
		let picking: ReturnType<typeof setTimeout> | undefined; drops.push(() => { if (picking !== undefined) clearTimeout(picking); });
		const showPicked = async (editor: ICodeEditor) => {
			const text = editor.getModel(), range = editor.getSelection(), frame = debug.getViewModel().focusedStackFrame; if (!text || !range || range.isEmpty() || !editor.hasTextFocus() || debug.state !== 2 || frame?.source.uri.toString() !== text.uri.toString()) return;
			const expression = text.getValueInRange(range).trim(), tooltip = (editor.getContribution('editor.contrib.debug') as unknown as { hoverWidget?: { showAt(at: unknown, focus: boolean): Promise<unknown> } } | null)?.hoverWidget; if (!expression || expression.length > 2000 || !tooltip) return;
			const answer = languages.evaluatableExpressionProvider.register({ language: text.getLanguageId(), scheme: text.uri.scheme, exclusive: true }, { provideEvaluatableExpression: (asked, position) => asked === text && range.containsPosition(position) ? { range, expression } : undefined });
			try { await tooltip.showAt(range.getStartPosition(), false); } finally { answer.dispose(); }
		};
		const pickedText = (editor: ICodeEditor) => { if (picking !== undefined) clearTimeout(picking); picking = undefined; if (workbench.setting(debugSelectionSetting) === true && debug.state === 2) picking = setTimeout(() => { picking = undefined; void showPicked(editor).catch(() => undefined); }, 300); };
		const hearEditor = (editor: ICodeEditor) => {
			// The Breakpoints window draws the mark of its preview itself.
			if (members.has(editor) || editor.isSimpleWidget) return;
			// While somebody types, the marks move with their lines; which line the member has is looked up after a pause.
			follow(editor.getModel());
			members.set(editor, { marks: editor.createDecorationsCollection(), at: new Map(), drops: [editor.onDidChangeCursorSelection(() => pickedText(editor)), editor.onDidChangeModel(() => { follow(editor.getModel()); drawMembersSoon(); }), editor.onDidLayoutChange(() => drawMembersSoon()), editor.onDidChangeModelContent(() => { if (model.getFunctionBreakpoints().length + model.getDataBreakpoints().length) drawMembersSoon(500); })] }); drawMembersSoon();
		};
		for (const editor of code.listCodeEditors()) hearEditor(editor);
		const memberDrops = [code.onCodeEditorAdd(hearEditor), code.onCodeEditorRemove((editor: ICodeEditor) => { for (const item of members.get(editor)?.drops ?? []) item.dispose(); members.delete(editor); }), model.onDidChangeBreakpoints(() => drawMembersSoon()), debug.onDidChangeState(() => drawMembersSoon()),
			accessor.get(IConfigurationService).onDidChangeConfiguration((event: { affectsConfiguration(key: string): boolean }) => { if (event.affectsConfiguration(breakpointNumbersSetting)) drawMembersSoon(); if (event.affectsConfiguration(debugSwapSetting) || event.affectsConfiguration(debugReplaceSetting)) swap.update(); })];
		drops.push(() => { if (membersTimer !== undefined) clearTimeout(membersTimer); for (const own of members.values()) { for (const item of own.drops) item.dispose(); own.marks.clear(); } members.clear(); for (const item of memberDrops) item.dispose(); });

		// The editor has opened the frame by now and shows its line, wherever it stands.
		const center = (frame: IStackFrame) => {
			const uri = frame.source.uri.toString(), shows = (editor: ICodeEditor | undefined | null) => !!editor && !editor.isSimpleWidget && editor.getModel()?.uri.toString() === uri, now = code.getActiveCodeEditor(), editor = shows(now) ? now : code.listCodeEditors().find(shows);
			if (editor && frame.range.startLineNumber > 0) editor.revealLineInCenter(frame.range.startLineNumber, 1 /* at once */);
		};
		const mayRemove = async (points: readonly IBreakpoint[]): Promise<boolean> => {
			const told = workbench.setting(debugRemovalSetting) === true ? points.map(point => ({ condition: point.condition, log: breakpointAction(point).log })).find(item => item.condition || item.log) : undefined; if (!told) return true;
			const answer = await showDebugRemoval(host, told); if (answer && !answer.again) workbench.change(debugRemovalSetting, false); return !!answer;
		};
		const removeHere = async (points: readonly IBreakpoint[]) => { if (await mayRemove(points)) for (const point of points) await debug.removeBreakpoints(point.getId()); };
		// The key for a breakpoint takes one away as a click does.
		const toggling = CommandsRegistry.getCommand?.(debugToggleCommand);
		if (toggling) { const item = CommandsRegistry.registerCommand(debugToggleCommand, (services: ServicesAccessor, ...args: unknown[]) => {
			const editor = code.getFocusedCodeEditor() ?? code.getActiveCodeEditor(), uri = editor?.getModel()?.uri, line = editor?.getPosition()?.lineNumber, here = uri && line && workbench.setting(debugRemovalSetting) === true ? model.getBreakpoints({ uri, lineNumber: line }) : [];
			return here.some((point: IBreakpoint) => point.condition || breakpointAction(point).log) ? removeHere(here) : toggling.handler(services, ...args);
		}); drops.push(() => item.dispose()); }
		// Always do smart step into: in a line with more than one call Step Into asks for the call, and the same key takes the marked one.
		const usualInto = CommandsRegistry.getCommand?.(debugIntoCommand); let choice: DebugStepChoice | undefined, entering = false;
		if (usualInto) { const item = CommandsRegistry.registerCommand(debugIntoCommand, (services: ServicesAccessor, ...args: unknown[]) => {
			if (choice) { choice.accept(); return undefined; } if (entering) return undefined;
			const session = debug.getViewModel().focusedSession, filters = workbench.setting(debugStepFiltersSetting) as { alwaysSmart?: unknown } | undefined;
			if (!session || !debugScheme(session) || debug.state !== 2 || filters?.alwaysSmart === false) return usualInto.handler(services, ...args);
			entering = true;
			return workbench.run<boolean>('rocketbrain.java.stepInto').catch(() => false).then(done => done === false ? make.invokeFunction(inner => usualInto.handler(inner, ...args)) : undefined).finally(() => { entering = false; });
		}); drops.push(() => item.dispose()); }
		const stepTargets = async (uri: string, targets: readonly DebugStepTarget[]): Promise<{ id?: number } | undefined> => {
			const shows = (editor: ICodeEditor | null | undefined) => !!editor && !editor.isSimpleWidget && editor.getModel()?.uri.toString() === URI.parse(uri).toString(), now = code.getActiveCodeEditor(), editor = shows(now) ? now : code.listCodeEditors().find(shows);
			choice?.cancel(); const own = choice = editor ? chooseDebugStep(editor, targets) : undefined; if (!own) return undefined;
			try { return { id: await own.done }; } finally { if (choice === own) choice = undefined; }
		};
		const leftLine = [debug.onDidChangeState(() => { if (debug.state !== 2) choice?.cancel(); }), debug.getViewModel().onDidFocusStackFrame(() => choice?.cancel())]; drops.push(() => { choice?.cancel(); for (const item of leftLine) item.dispose(); });
		// A breakpoint that was hit may go, or let the one that waited for it sleep again.
		const hits = (session: IDebugSession) => {
			for (const thread of session.getAllThreads()) {
				const reason = thread.stoppedDetails?.reason ?? '', top = thread.getTopStackFrame(); if (!thread.stopped || !/breakpoint/u.test(reason) || !top) continue;
				const told = thread.stoppedDetails?.hitBreakpointIds, near = model.getBreakpoints().filter(point => point.enabled && (told?.length ? told.includes(point.getIdFromAdapter(session.getId()) ?? -1) : point.uri.toString() === top.source.uri.toString() && point.lineNumber === top.range.startLineNumber));
				for (const point of near) {
					if (store.once.includes(point.getId())) { points.option(point.getId(), 'once', false); fail(debug.removeBreakpoints(point.getId())); continue; }
					if (point.triggeredBy && !store.stay.includes(point.getId()) && point.getSessionDidTrigger(session.getId())) { point.setSessionDidTrigger(session.getId(), false); fail(debug.updateBreakpoints(point.originalUri, new Map([[point.getId(), {}]]), false)); }
				}
			}
		};
		// The debugger takes one away that is to go with its first hit, and Code OSS then clears its list only: the breakpoint would be back after the
		// next start, stay in the other programs, and those that wait for it would wait for ever.
		const spent = (id: string, kind: 'line' | 'method' | 'field') => {
			if (kind !== 'line') { fail(kind === 'method' ? debug.removeFunctionBreakpoints(id) : debug.removeDataBreakpoints(id)); return; }
			for (const point of model.getBreakpoints()) if (point.triggeredBy === id) fail(debug.updateBreakpoints(point.originalUri, new Map([[point.getId(), { triggeredBy: undefined }]]), false));
			fail(debug.removeBreakpoints([]).then(() => model.getSessions().length > 1 ? debug.sendAllBreakpoints() : undefined));
		};
		const listeners = [model.onDidChangeBreakpoints(event => { filters(); for (const point of event?.removed ?? []) { for (const name of ['once', 'stay'] as const) points.option(point.getId(), name, false); if (breakpointAction(point).once) setTimeout(() => spent(point.getId(), 'uri' in point ? 'line' : 'name' in point ? 'method' : 'field'), 0); } }), debug.onWillNewSession(() => { filters(); classes(); }),
			debug.getViewModel().onDidFocusStackFrame(({ stackFrame, session }) => { if (session) hits(session); if (stackFrame && workbench.setting(debugCenterSetting) === true) center(stackFrame); }),
			accessor.get(IConfigurationService).onDidChangeConfiguration((event: { affectsConfiguration(key: string): boolean }) => { if ([debugViewsSetting, debugTextsSetting, debugRenderersSetting, debugSortSetting, debugInlineSetting, debugStepFiltersSetting, debugExpressionsNearSetting].some(key => event.affectsConfiguration(key))) windows?.viewed(); })];
		drops.push(() => { for (const item of listeners) item.dispose(); });
		// The classes chosen before this page existed stay chosen.
		if (workbench.read(debugPointsStorageKey) === null) void workbench.run<string[]>('rocketbrain.java.debugWindow.exceptions', {}).then(types => { if (types?.length && !store.types.length) { store.types = types.map(name => ({ name, enabled: true })); save(); } }).catch(() => undefined);

		const exporting = async (text: string) => { const target = await pick.showSaveDialog({ title: 'Export to Text File', defaultUri: URI.joinPath(await pick.defaultFilePath(), 'threads_report.txt') }); if (target) await files.writeFile(target, VSBuffer.fromString(text)); };
		// A breakpoint has a popup below its mark; a right click on the mark opens it in place of the menu of Code OSS.
		let popup: { close(): void } | undefined; const removed = new Map<string, DebugPointData>(), lineOf = (uri: URI, line: number) => `${uri.toString()}#${line}`;
		const leaving = model.onDidChangeBreakpoints(event => { for (const point of event?.removed ?? []) if ('uri' in point) { const { uri, lineNumber, condition, hitCondition, logMessage, mode } = point as unknown as { uri: URI; lineNumber: number } & DebugPointData; removed.delete(lineOf(uri, lineNumber)); removed.set(lineOf(uri, lineNumber), { condition, hitCondition, logMessage, mode }); if (removed.size > 200) removed.delete(removed.keys().next().value!); } }); drops.push(() => leaving.dispose());
		const pointPopup = (editor: ICodeEditor, line: number): boolean => {
			const uri = editor.getModel()?.uri, [point] = uri ? model.getBreakpoints({ uri, lineNumber: line }) : [], node = editor.getDomNode(); if (!point || !node) return false;
			popup?.close(); editor.revealLine(line); const box = node.getBoundingClientRect(), { glyphMarginLeft, glyphMarginWidth, lineNumbersLeft, lineNumbersWidth } = editor.getLayoutInfo(), place = editor.getScrolledVisiblePosition({ lineNumber: line, column: 1 }), height = place?.height ?? 19, top = box.top + (place?.top ?? 0);
			popup = showDebugPointPopup(host, points, point.getId(), { x: box.left + (isOver(editor) ? lineNumbersLeft + lineNumbersWidth - 8 : glyphMarginLeft + glyphMarginWidth / 2), y: top + height }, () => editor.focus(), point.condition || point.hitCondition || point.logMessage || point.mode ? undefined : removed.get(lineOf(point.uri, line))); return !!popup;
		};
		// A press on the number of a line and its release there run a paused program to the line. The numbers are free for it only where no breakpoints stand over them.
		let numbered: { editor: ICodeEditor; line: number } | undefined;
		// A mark that is pressed may be dragged to another line, with Ctrl a copy of it. Dropped on its own line it was clicked.
		let held: { editor: ICodeEditor; line: number; points: readonly IBreakpoint[]; member?: string; copies: boolean } | undefined; const byDrag = () => workbench.setting(debugRemovesSetting) === 'drag';
		const removeMark = (points: readonly IBreakpoint[], member?: string) => { if (points.length) fail(removeHere(points)); else if (member) fail(model.getDataBreakpoints().some((point: IDataBreakpoint) => point.getId() === member) ? debug.removeDataBreakpoints(member) : debug.removeFunctionBreakpoints(member)); };
		const turnMark = (points: readonly IBreakpoint[], member?: string) => { const all = points.length ? points : [...model.getDataBreakpoints(), ...model.getFunctionBreakpoints()].filter(point => point.getId() === member), on = !all.some(point => point.enabled); for (const point of all) fail(debug.enableOrDisableBreakpoints(on, point)); };
		const dropped = (event: MouseEvent) => {
			const from = held; held = undefined; if (!from) return; workbench.root.classList.remove('rb-bp-dragging'); const uri = from.editor.getModel()?.uri, spot = from.editor.getTargetAtClientPoint(event.clientX, event.clientY), line = spot?.position?.lineNumber; if (event.button || !uri || !spot) return;
			const beside = [2, 3, 4].includes(spot.type) && !(spot as { detail?: { isAfterLines?: boolean } }).detail?.isAfterLines;
			if (beside && line === from.line) { if (!from.copies) (byDrag() ? turnMark : removeMark)(from.points, from.member); return; }
			if (!beside) { if (byDrag() && spot.type > 5 && !from.copies) removeMark(from.points, from.member); return; }
			if (!line || !from.points.length || model.getBreakpoints({ uri, lineNumber: line }).length) return;
			if (from.copies) fail(debug.addBreakpoints(uri, from.points.slice(0, 1).map(({ enabled, condition, hitCondition, logMessage, triggeredBy, mode, modeLabel }) => ({ lineNumber: line, enabled, condition, hitCondition, logMessage, triggeredBy, mode, modeLabel }))));
			// During a session a mark has the line the program told until it answers. Only then the extensions can hear of the new one.
			else fail(debug.updateBreakpoints(uri, new Map(from.points.map(point => [point.getId(), { lineNumber: line, column: undefined }])), false).then(() => debug.updateBreakpoints(uri, new Map(from.points.map(point => [point.getId(), {}])), true)));
		};
		const dragged = (event: MouseEvent) => { if (!held) return; if (!(event.buttons & 1)) { held = undefined; workbench.root.classList.remove('rb-bp-dragging'); return; } workbench.root.classList.add('rb-bp-dragging'); };
		const released = (event: MouseEvent) => {
			dropped(event); const from = numbered; numbered = undefined; if (!from || event.button) return; const uri = from.editor.getModel()?.uri, spot = from.editor.getTargetAtClientPoint(event.clientX, event.clientY);
			if (uri && spot?.type === 3 && spot.position?.lineNumber === from.line && debug.state === 2) fail(debug.runTo(uri, from.line));
		};
		const pressed = (event: MouseEvent) => {
			numbered = undefined;
			const target = event.target as Element | null, right = event.button === 2, middle = event.button === 1; if (!right && !middle && (event.button || event.type === 'contextmenu') || !target?.closest?.('.margin') || target.closest('.rb-dialog')) return;
			// An editor may stand in another one, as in a peek. A row between the lines, as that of the usages, names the line beside it and is none (type 5).
			const own = target.closest('.monaco-editor'), editor = code.listCodeEditors().find(item => item.getDomNode() === own), spot = editor?.getTargetAtClientPoint(event.clientX, event.clientY), line = spot?.position?.lineNumber, text = editor?.getModel(); if (!editor || !line || !text || spot.type === 5) return;
			const { uri } = text, here = model.getBreakpoints({ uri, lineNumber: line }), member = members.get(editor)?.at.get(line);
			const { glyphMarginLeft, glyphMarginWidth, lineNumbersLeft, lineNumbersWidth } = editor.getLayoutInfo(), x = event.clientX - editor.getDomNode()!.getBoundingClientRect().left, onNumber = isOver(editor) && x >= lineNumbersLeft && x < lineNumbersLeft + lineNumbersWidth;
			if (!right && !middle && event.type === 'mousedown' && !isOver(editor) && x >= lineNumbersLeft && x < lineNumbersLeft + lineNumbersWidth && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && debug.state === 2 && debug.getViewModel().focusedStackFrame && workbench.setting(debugNumberSetting) !== false && debug.canSetBreakpointsIn(text)) { numbered = { editor, line }; return; }
			if (!onNumber && (x < glyphMarginLeft || x > glyphMarginLeft + glyphMarginWidth) || (right || middle) && !here.length && !member) return;
			if (!right && !middle) {
				if (event.ctrlKey && !here.length || event.altKey || event.metaKey || event.shiftKey && !(onNumber && here.length)) return;
				// Beside the numbers the debugger of Code OSS answers a click on a line that has no mark.
				if (!onNumber && !here.length && !(member && target.closest('.rb-bp'))) return;
				if (!here.length && !member && ((spot as { detail?: { isAfterLines?: boolean } }).detail?.isAfterLines || onNumber && !isBreakpointByNumber(true, text.getLanguageId(), uri.scheme) || !debug.getAdapterManager().hasEnabledDebuggers() || !debug.canSetBreakpointsIn(text))) return;
			}
			// Without its default a pressed pointer brings no click of the mouse.
			if (event.type !== 'pointerdown') event.preventDefault(); event.stopImmediatePropagation();
			if (event.type === 'contextmenu') { if (here.length) pointPopup(editor, line); else showDebugBreakpoints(host, points, member); }
			else if (event.type !== 'mousedown' || right) return;
			else if (middle) (byDrag() ? removeMark : turnMark)(here, member);
			else if (event.shiftKey) { const on = !here.some((point: IBreakpoint) => point.enabled); for (const point of here) fail(debug.enableOrDisableBreakpoints(on, point)); }
			// A click takes a breakpoint with a condition away without a question, unless the settings want one; its popup can bring the condition back.
			else if (here.length || member) held = { editor, line, points: here, member: here.length ? undefined : member, copies: event.ctrlKey };
			else {
				const field = points.java() && toggleFieldWatchpoint(debug, text, line);
				fail(field || debug.addBreakpoints(uri, [{ lineNumber: line }]));
			}
		};
		const page = workbench.root.ownerDocument; page.addEventListener('mouseup', released, true); page.addEventListener('mousemove', dragged, true); drops.push(() => { page.removeEventListener('mouseup', released, true); page.removeEventListener('mousemove', dragged, true); }); for (const type of ['mousedown', 'pointerdown', 'contextmenu']) { page.addEventListener(type, pressed as EventListener, true); drops.push(() => page.removeEventListener(type, pressed as EventListener, true)); } drops.push(() => popup?.close());
		// The earlier test runs, for Run > Test History.
		const testHistory = (rows: unknown) => { const known = Array.isArray(rows) ? (rows as TestRunnerPast[]).map(row => ({ id: row.id, title: testHistoryTitle(row) })) : []; nameTestHistoryRows(() => known); workbench.rows?.(); };
		const commands: Record<string, (...args: never[]) => unknown> = {
			// Ctrl+Shift+F8 in an editor: the breakpoint of the line, else the window with all of them.
			breakpointHere: () => { const editor = code.getActiveCodeEditor(), line = editor?.getPosition()?.lineNumber; if (!editor || !line || !pointPopup(editor, line)) showDebugBreakpoints(host, points, undefined); },
			breakpoints: (id?: string) => showDebugBreakpoints(host, points, typeof id === 'string' ? id : undefined), evaluate: (expression?: string) => showDebugEvaluate(host, typeof expression === 'string' ? expression : ''), export: exporting, search: (text: string) => opener.open(`https://www.google.com/search?q=${encodeURIComponent(text.trim().slice(0, 500))}`, { fromUserGesture: true }),
			exceptionBreakpoint: (name: string) => { if (!store.types.some(type => type.name === name && type.enabled)) points.keep({ ...points.exceptions(), types: [...store.types.filter(type => type.name !== name), { name, enabled: true }] }); showDebugBreakpoints(host, points, `exception:${name}`); },
			// Asked by the extension, whose command removes the breakpoint of a line in a Java file.
			mayRemove: (uri: string, line: number) => mayRemove(model.getBreakpoints({ uri: URI.parse(uri), lineNumber: line })),
			parallel: async (name: string) => { if (workbench.setting(debugRerunSetting) === false) return true; const answer = await showDebugParallel(host, name); if (answer && !answer.again) workbench.change(debugRerunSetting, false); return !!answer; },
			...Object.fromEntries((['resetFrame', 'forceReturn', 'throwException', 'threadDump'] as const).map(name => [name, () => windows!.debugged.act(name)])),
			// Code > Analyze Stack Trace or Thread Dump…
			stackTrace: () => showStackTrace(host, { clipboard: () => clipboard.readText(), tell: (session, threads) => windows!.side('run').tell(session, threads) }),
			// The extension tells that a test run changed; its tab asks for the run again.
			testRunner: (id: string) => { if (typeof id === 'string') windows?.testChanged(id); },
			// Rerun Automatically: which runs repeat by themselves, how long after a change, and whether the editors say so.
			autoTests: tellAutoTests,
			// Run Recent Tests: what the extension knows was tested last. The answer is the pressed row and how.
			recentTests: (rows: RecentTest[]) => showRecentTests(workbench.root, Array.isArray(rows) ? rows : []),
			testHistory,
			// Step Into with several calls in the line, and the classes of a program after a change (src/java/debug-step.js, hot-swap.js).
			stepTargets: ({ uri, targets }: { uri: string; targets: DebugStepTarget[] }) => stepTargets(uri, targets),
			hotSwap: (on: boolean, done?: boolean) => swap.tell(on, done === true),
			reloadClasses: (names: string[]) => showDebugReload(host, names),
			exportTests: (asked: Partial<TestExport> & { name: string; folder: string }) => showTestExport(host, asked, options => workbench.run<string>('rocketbrain.desktop.pickPath', options)),
			httpRun: (id: string) => { if (typeof id === 'string') for (const kind of ['run', 'services'] as const) windows?.side(kind).testChanged(id); },
			actuator: (id: string) => windows?.actuator(typeof id === 'string' ? id : undefined),
			stop: () => stop(), rerun: () => { const [last] = debugKinds.map(kind => windows!.side(kind)).filter(side => side.active).sort((a, b) => b.active!.order - a.active!.order); return last?.rerun(); },
		};
		for (const [name, action] of Object.entries(commands)) { const item = CommandsRegistry.registerCommand(`rocketbrain.desktop.debug.${name}`, (_: ServicesAccessor, ...args: unknown[]) => action(...args as never[])); drops.push(() => item.dispose()); }
		// The extension tells them once it has read them. If that was before this window could hear it, they are asked for.
		void Promise.resolve(workbench.run<{ history?: TestRunnerPast[] }>('rocketbrain.java.testRunner.state', '')).then(told => { if (told?.history?.length) testHistory(told.history); }, () => undefined);
		for (const kind of debugTabKinds) for (const name of ['next', 'previous', 'close', 'closeAll', 'closeOthers'] as const) { const item = CommandsRegistry.registerCommand(`rocketbrain.desktop.${kind}Tab.${name}`, () => windows!.side(kind).tab(name)); drops.push(() => item.dispose()); }
		// Appearance > Breakpoints Over Line Numbers of the menu beside the text.
		const numbers = 'rocketbrain.desktop.editor.breakpointsOverLineNumbers', numberDrops = [CommandsRegistry.registerCommand(numbers, () => workbench.change(breakpointNumbersSetting, workbench.setting(breakpointNumbersSetting) === false)),
			MenuRegistry.addCommand({ id: numbers, title: 'Breakpoints Over Line Numbers', toggled: ContextKeyExpr.has(`config.${breakpointNumbersSetting}`) })]; drops.push(() => { for (const item of numberDrops) item.dispose(); });
		windows = createDebugWindows(host, options); filters(); workbench.changed();
	};

	let halt: HTMLButtonElement | undefined;
	// One program is stopped at once. Of several the last started stands first, and the same key stops them all.
	const stop = () => {
		const runs = [...windows?.running ?? []].sort((a, b) => b.order - a.order), all = () => { for (const run of runs) fail(windows!.side(run.kind).stopRun(run)); };
		if (runs.length < 2 || workbench.root.querySelector('.rb-tool-window-context-menu[aria-label="Stop"]')) { workbench.closeMenu(); all(); return; }
		const button = halt?.isConnected ? halt.getBoundingClientRect() : undefined;
		workbench.menu({ x: button?.left ?? 400, y: (button?.bottom ?? 34) + 4 }, 'Stop', [...runs.map(run => ({ title: `Stop '${run.name}'`, run: () => fail(windows!.side(run.kind).stopRun(run)) })), '-', { title: `Stop All ${runs.length}`, key: 'Ctrl+F2', run: all }]);
	};
	const programs = (): DebugProgram[] => (windows?.running ?? []).map(run => ({ name: run.name, kind: debugWay(run.kind), window: run.kind, configuration: run.session.configuration.name, main: (run.session.configuration as { mainClass?: string }).mainClass,
		stop: () => fail(windows!.side(run.kind).stopRun(run)) }));
	const opened = CommandsRegistry.registerCommand('rocketbrain.desktop.debug.connect', start); drops.push(() => opened.dispose());
	void workbench.run('rocketbrain.desktop.debug.connect').catch(say);
	return {
		stop,
		get windows() { return windows; },
		// The programs that run now, for the buttons of the title bar and the dots on the stripe.
		running: programs,
		// The button that started the chosen configuration starts it again; Stop is there only while something runs, with the number of programs.
		buttons(buttons: { run?: HTMLButtonElement; debug?: HTMLButtonElement; stop?: HTMLButtonElement }, chosen: (item: DebugProgram) => boolean) {
			const all = programs();
			for (const kind of ['run', 'debug'] as const) {
				const button = buttons[kind], icon = button?.querySelector('.codicon'), item = all.find(each => each.kind === kind && chosen(each)); if (!button || !icon) continue;
				button.classList.toggle('rb-dbg-again', !!item); icon.className = `codicon codicon-${item ? 'debug-rerun' : kind === 'run' ? 'play' : 'debug-alt'}`; button.title = item ? `Rerun '${item.name}' Ctrl+F5` : button.title;
			}
			const { stop } = buttons; if (!stop) return; halt = stop;
			stop.hidden = !all.length; stop.classList.add('rb-dbg-halt'); stop.dataset.count = all.length > 1 ? String(all.length) : ''; stop.title = all.length === 1 ? `Stop '${all[0].name}' Ctrl+F2` : `Stop Ctrl+F2`;
		},
		// The setting of the console was changed.
		settings() { wrapped = undefined; windows?.wrapped(); consoleFolding.changed(); },
		// The Run window in a window or panel of its own has the same content.
		attach(kind: DebugKind, body: HTMLElement, button: HTMLButtonElement) { if (!windows) return; const side = windows.side(kind); side.header(button, true); side.attach(body); },
		focus(kind: DebugKind) { windows?.side(kind).focus(); },
		// Shows one of them in its window.
		reveal(item: { kind: DebugWay; window?: DebugKind; configuration: string }) { const run = windows?.running.find(each => each.kind === (item.window ?? item.kind) && each.session.configuration.name === item.configuration); if (run) windows!.side(run.kind).choose(run); },
		// Runs whenever the tool window headers are drawn.
		update(kind: DebugKind, button: HTMLButtonElement, shown: boolean) {
			if (!windows) return; const side = windows.side(kind); side.header(button, shown);
			if (shown) side.attach(workbench.pane(kind)?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined);
		},
		dispose() { for (const drop of drops.splice(0)) drop(); windows?.dispose(); windows = undefined; },
	};
}
// END ROCKETBRAIN DEBUG CONNECT
