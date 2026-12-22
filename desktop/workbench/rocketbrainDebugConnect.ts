import { VSBuffer } from '../../base/common/buffer.js';
import { URI } from '../../base/common/uri.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { IModelService } from '../../editor/common/services/model.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IFileDialogService } from '../../platform/dialogs/common/dialogs.js';
import { IFileService } from '../../platform/files/common/files.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IOpenerService } from '../../platform/opener/common/opener.js';
import { IDebugService } from '../contrib/debug/common/debug.js';
import type { IDebugSession, IStackFrame } from '../contrib/debug/common/debug.js';
import { Expression } from '../contrib/debug/common/debugModel.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { showDebugAsk, showDebugBreakpoints, showDebugEvaluate, showDebugInspect, showDebugParallel, showDebugPointPopup, showDebugTerminate, showDebugText } from './rocketbrainDebugDialogs.js';
import type { DebugExceptionState, DebugExpressionHost, DebugPointData, DebugPoints } from './rocketbrainDebugDialogs.js';
import { createHttpViewer } from './rocketbrainHttpViewer.js';
import { createDebugWindows, debugOwner, debugWay, debugWindowStorageKey, readDebugOptions } from './rocketbrainDebugWindow.js';
import type { DebugInlineLine, DebugKind, DebugRun, DebugWatch, DebugWay, DebugWindowHost } from './rocketbrainDebugWindow.js';
import { showTestExport, testHistoryTitle } from './rocketbrainTestRunner.js';
import type { TestExport, TestRunnerPast } from './rocketbrainTestRunner.js';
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
export const debugPointsStorageKey = 'rocketbrain.workbench.breakpoints.v1', debugAskStorageKey = 'rocketbrain.workbench.runQuestions.v1';
const debugUsualExceptions: DebugExceptionState = { any: false, caught: true, uncaught: true, types: [], filter: '' };
export interface DebugPointStore extends DebugExceptionState { once: string[]; stay: string[] }
export function readDebugPoints(raw: string | null): DebugPointStore {
	let saved: Partial<Record<keyof DebugPointStore, unknown>> = {};
	try { const value = JSON.parse(raw ?? '{}'); if (value && typeof value === 'object') saved = value; } catch { /* Start without exception breakpoints. */ }
	const on = (value: unknown, usual: boolean) => typeof value === 'boolean' ? value : usual, names = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 500) : [];
	return { any: on(saved.any, false), caught: on(saved.caught, true), uncaught: on(saved.uncaught, true), filter: typeof saved.filter === 'string' ? saved.filter : debugUsualExceptions.filter, once: names(saved.once), stay: names(saved.stay),
		types: Array.isArray(saved.types) ? saved.types.filter(type => typeof type?.name === 'string').slice(0, 24).map(type => ({ name: type.name, enabled: type.enabled !== false })) : [] };
}
export const debugSoftWrapSetting = 'rocketbrain.editor.consoleSoftWraps';
const debugScheme = (session: IDebugSession) => session.configuration.type === 'rocketbrain-java';

export function connectDebug(workbench: DebugWorkbench) {
	let windows: ReturnType<typeof createDebugWindows> | undefined, host: DebugWindowHost & DebugExpressionHost, points: DebugPoints, wrapped: boolean | undefined;
	const drops: (() => void)[] = [], say = (error: unknown) => { const text = error instanceof Error ? error.message : String(error); if (text && text !== 'Canceled') workbench.prompt(3, text, []); }, fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(say); };
	const asks = (name: 'terminate' | 'parallel', value?: boolean): boolean => { let saved: Record<string, unknown> = {}; try { saved = JSON.parse(workbench.read(debugAskStorageKey) ?? '{}') ?? {}; } catch { /* Ask again. */ } if (value !== undefined) workbench.write(debugAskStorageKey, JSON.stringify({ ...saved, [name]: value })); return value ?? saved[name] !== false; };

	// Runs once, with the services of the workbench.
	const start = (accessor: ServicesAccessor) => {
		if (windows) return;
		const debug = accessor.get(IDebugService), models = accessor.get(IModelService), texts = accessor.get(ITextModelService), editors = accessor.get(IEditorService), opener = accessor.get(IOpenerService), files = accessor.get(IFileService), pick = accessor.get(IFileDialogService), make = accessor.get(IInstantiationService), code = accessor.get(ICodeEditorService), model = debug.getModel();
		const options = readDebugOptions(workbench.read(debugWindowStorageKey));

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
			history: text => { if (text) { options.history = [text, ...options.history.filter(item => item !== text)].slice(0, 20); host.write(JSON.stringify(options)); } return options.history; },
			softWrap: value => { if (value !== undefined) workbench.change(debugSoftWrapSetting, wrapped = value); return wrapped ?? workbench.setting(debugSoftWrapSetting) === true; },
			text: frame => models.getModel(frame.source.uri)?.getValue(), inline: (frame, lines) => { if (frame) mark(frame.source.uri, lines); else unmark(); },
			reveal: (frame: IStackFrame, line: number) => fail(editors.openEditor({ resource: frame.source.uri, options: { selection: { startLineNumber: line, startColumn: 1 }, pinned: !options.preview } })),
			evaluate: expression => showDebugEvaluate(host, expression), ask: title => showDebugAsk(host, title), inspect: (name, value) => showDebugInspect(host, name, value), viewText: text => showDebugText(host, text),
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
			link: link => {
				if (link.kind === 'url') fail(opener.open(link.file!, { fromUserGesture: true }));
				else if (link.kind === 'file') fail(editors.openEditor({ resource: URI.file(link.file!), options: { selection: link.line ? { startLineNumber: link.line, startColumn: link.column ?? 1 } : undefined } }));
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
			const on = store.any || store.types.some(type => type.enabled);
			for (const point of model.getExceptionBreakpoints()) { const want = point.filter === 'caught' ? on && store.caught : point.filter === 'uncaught' ? on && store.uncaught : undefined; if (want !== undefined && !(point as { supportsCondition?: boolean }).supportsCondition && point.enabled !== want) fail(debug.enableOrDisableBreakpoints(want, point)); }
		};
		const classes = () => { const only = store.any ? [] : store.types.filter(type => type.enabled).map(type => type.name), next = JSON.stringify([only, store.filter]); if (next === sent || workbench.mode() !== 'java') return; sent = next; fail(workbench.run('rocketbrain.java.debugWindow.exceptions', { only, filter: store.filter }).catch(error => { sent = ''; throw error; })); };
		points = { java: () => workbench.mode() === 'java', exceptions: () => ({ any: store.any, caught: store.caught, uncaught: store.uncaught, types: store.types, filter: store.filter }), keep: state => { Object.assign(store, state); save(); filters(); classes(); },
			option: (id, name, value) => { const list = store[name]; if (value !== undefined && value !== list.includes(id)) { if (value) list.push(id); else list.splice(list.indexOf(id), 1); save(); } return list.includes(id); },
			locate: point => workbench.run<{ uri: string; line: number }>('rocketbrain.java.debugWindow.locate', point).then(found => found && { uri: URI.parse(found.uri), line: found.line }),
			preview: (box, uri, line) => {
				let gone = false; const undo: (() => void)[] = [];
				void texts.createModelReference(uri).then(found => {
					if (gone) { found.dispose(); return; }
					const editor = make.createInstance(CodeEditorWidget, box, { readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, lineNumbersMinChars: 4, folding: false, contextmenu: false, renderLineHighlight: 'none', overviewRulerLanes: 0, stickyScroll: { enabled: false } }, { isSimpleWidget: true, contributions: [] });
					editor.setModel(found.object.textEditorModel); editor.revealLineInCenter(line); const ids = editor.createDecorationsCollection([{ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { description: 'rocketbrain-breakpoint', isWholeLine: true, className: 'rb-dbgd-line-mark', glyphMarginClassName: 'codicon codicon-debug-breakpoint rb-dbgd-glyph' } }]);
					undo.push(() => { ids.clear(); editor.dispose(); found.dispose(); });
				}).catch(() => undefined);
				return () => { gone = true; for (const item of undo) item(); };
			},
		};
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
		const listeners = [model.onDidChangeBreakpoints(event => { filters(); if (event?.removed) for (const point of event.removed) for (const name of ['once', 'stay'] as const) points.option(point.getId(), name, false); }), debug.onWillNewSession(() => { filters(); classes(); }),
			debug.getViewModel().onDidFocusStackFrame(({ session }) => { if (session) hits(session); })];
		drops.push(() => { for (const item of listeners) item.dispose(); });
		// The classes chosen before this page existed stay chosen.
		if (workbench.read(debugPointsStorageKey) === null) void workbench.run<string[]>('rocketbrain.java.debugWindow.exceptions', {}).then(types => { if (types?.length && !store.types.length) { store.types = types.map(name => ({ name, enabled: true })); save(); } }).catch(() => undefined);

		const exporting = async (text: string) => { const target = await pick.showSaveDialog({ title: 'Export to Text File', defaultUri: URI.joinPath(await pick.defaultFilePath(), 'threads_report.txt') }); if (target) await files.writeFile(target, VSBuffer.fromString(text)); };
		// A breakpoint has a popup below its mark; a right click on the mark opens it in place of the menu of Code OSS.
		let popup: { close(): void } | undefined; const removed = new Map<string, DebugPointData>(), lineOf = (uri: URI, line: number) => `${uri.toString()}#${line}`;
		const leaving = model.onDidChangeBreakpoints(event => { for (const point of event?.removed ?? []) if ('uri' in point) { const { uri, lineNumber, condition, hitCondition, logMessage } = point as unknown as { uri: URI; lineNumber: number } & DebugPointData; removed.delete(lineOf(uri, lineNumber)); removed.set(lineOf(uri, lineNumber), { condition, hitCondition, logMessage }); if (removed.size > 200) removed.delete(removed.keys().next().value!); } }); drops.push(() => leaving.dispose());
		const pointPopup = (editor: ICodeEditor, line: number): boolean => {
			const uri = editor.getModel()?.uri, [point] = uri ? model.getBreakpoints({ uri, lineNumber: line }) : [], node = editor.getDomNode(); if (!point || !node) return false;
			popup?.close(); editor.revealLine(line); const box = node.getBoundingClientRect(), { glyphMarginLeft, glyphMarginWidth } = editor.getLayoutInfo(), place = editor.getScrolledVisiblePosition({ lineNumber: line, column: 1 }), height = place?.height ?? 19, top = box.top + (place?.top ?? 0);
			popup = showDebugPointPopup(host, points, point.getId(), { x: box.left + glyphMarginLeft + glyphMarginWidth / 2, y: top + height }, () => editor.focus(), point.condition || point.hitCondition || point.logMessage ? undefined : removed.get(lineOf(point.uri, line))); return !!popup;
		};
		const pressed = (event: MouseEvent) => {
			const target = event.target as Element | null; if (event.button !== 2 && (event.button || event.shiftKey || event.type === 'contextmenu') || !target?.closest?.('.margin')) return;
			const editor = code.listCodeEditors().find(item => item.getDomNode()?.contains(target)), line = editor?.getTargetAtClientPoint(event.clientX, event.clientY)?.position?.lineNumber, uri = editor?.getModel()?.uri; if (!editor || !line || !uri) return; const here = model.getBreakpoints({ uri, lineNumber: line }); if (!here.length || !event.button && !here.some(point => point.condition || point.hitCondition || point.logMessage || point.triggeredBy)) return;
			const { glyphMarginLeft, glyphMarginWidth } = editor.getLayoutInfo(), x = event.clientX - editor.getDomNode()!.getBoundingClientRect().left; if (x < glyphMarginLeft || x > glyphMarginLeft + glyphMarginWidth) return;
			// Without its default a pressed pointer brings no click of the mouse.
			if (event.type !== 'pointerdown') event.preventDefault(); event.stopImmediatePropagation(); if (event.type === 'contextmenu') pointPopup(editor, line);
			// A click takes a breakpoint with a condition away without a question; its popup can bring the condition back.
			else if (event.type === 'mousedown' && !event.button) for (const point of here) fail(debug.removeBreakpoints(point.getId()));
		};
		const page = workbench.root.ownerDocument; for (const type of ['mousedown', 'pointerdown', 'contextmenu']) { page.addEventListener(type, pressed as EventListener, true); drops.push(() => page.removeEventListener(type, pressed as EventListener, true)); } drops.push(() => popup?.close());
		const commands: Record<string, (...args: never[]) => unknown> = {
			// Ctrl+Shift+F8 in an editor: the breakpoint of the line, else the window with all of them.
			breakpointHere: () => { const editor = code.getActiveCodeEditor(), line = editor?.getPosition()?.lineNumber; if (!editor || !line || !pointPopup(editor, line)) showDebugBreakpoints(host, points, undefined); },
			breakpoints: (id?: string) => showDebugBreakpoints(host, points, typeof id === 'string' ? id : undefined), evaluate: (expression?: string) => showDebugEvaluate(host, typeof expression === 'string' ? expression : ''), export: exporting, search: (text: string) => opener.open(`https://www.google.com/search?q=${encodeURIComponent(text.trim().slice(0, 500))}`, { fromUserGesture: true }),
			exceptionBreakpoint: (name: string) => { if (!store.types.some(type => type.name === name && type.enabled)) points.keep({ ...points.exceptions(), types: [...store.types.filter(type => type.name !== name), { name, enabled: true }] }); showDebugBreakpoints(host, points, `exception:${name}`); },
			parallel: async (name: string) => { if (!asks('parallel')) return true; const answer = await showDebugParallel(host, name); if (answer && !answer.again) asks('parallel', false); return !!answer; },
			...Object.fromEntries((['resetFrame', 'forceReturn', 'throwException', 'threadDump'] as const).map(name => [name, () => windows!.debugged.act(name)])),
			// The extension tells that a test run changed; its tab asks for the run again.
			testRunner: (id: string) => { if (typeof id === 'string') for (const kind of ['run', 'cover', 'services'] as const) windows?.side(kind).testChanged(id); },
			// The earlier test runs, for Run > Test History.
			testHistory: (rows: TestRunnerPast[]) => { const known = Array.isArray(rows) ? rows.map(row => ({ id: row.id, title: testHistoryTitle(row) })) : []; nameTestHistoryRows(() => known); workbench.rows?.(); },
			exportTests: (asked: Partial<TestExport> & { name: string; folder: string }) => showTestExport(host, asked, options => workbench.run<string>('rocketbrain.desktop.pickPath', options)),
			httpRun: (id: string) => { if (typeof id === 'string') for (const kind of ['run', 'services'] as const) windows?.side(kind).testChanged(id); },
			actuator: (id: string) => windows?.actuator(typeof id === 'string' ? id : undefined),
			stop: () => stop(), rerun: () => { const [last] = debugKinds.map(kind => windows!.side(kind)).filter(side => side.active).sort((a, b) => b.active!.order - a.active!.order); return last?.rerun(); },
		};
		for (const [name, action] of Object.entries(commands)) { const item = CommandsRegistry.registerCommand(`rocketbrain.desktop.debug.${name}`, (_: ServicesAccessor, ...args: unknown[]) => action(...args as never[])); drops.push(() => item.dispose()); }
		for (const kind of debugTabKinds) for (const name of ['next', 'previous', 'close', 'closeAll', 'closeOthers'] as const) { const item = CommandsRegistry.registerCommand(`rocketbrain.desktop.${kind}Tab.${name}`, () => windows!.side(kind).tab(name)); drops.push(() => item.dispose()); }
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
		settings() { wrapped = undefined; windows?.wrapped(); },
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
