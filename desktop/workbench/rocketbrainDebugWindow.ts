import { createDebugConsole } from './rocketbrainDebugConsole.js';
import type { DebugConsole, DebugConsoleElement } from './rocketbrainDebugConsole.js';
import { debugDumpRows, debugDumpText, debugFieldLines, debugFilters, debugFrameLabel, debugInline, debugInlineLines, debugInside, debugLinks, debugMergeRows, debugMethodLine, debugThreadLabel, debugUsedFields, debugValue } from './rocketbrainDebugText.js';
import type { DebugDumpFrame, DebugDumpRow, DebugFrameInfo, DebugLink, DebugThreadInfo } from './rocketbrainDebugText.js';
import { createDebugTree } from './rocketbrainDebugTree.js';
import type { DebugNode, DebugTree } from './rocketbrainDebugTree.js';
import { addClassWatch, changeClassWatch, createDebugFrameFilter, createDebugLook, debugBlock, debugEngineViews, debugFullType, debugInlineSetting, debugRenderersSetting, debugShown, debugSortSetting, debugStepFiltersSetting, readDebugViews } from './rocketbrainDebugViews.js';
import type { DebugLook, DebugViewOptions, DebugViewRow } from './rocketbrainDebugViews.js';
import { gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import { createHttpResponses } from './rocketbrainHttpResponses.js';
import type { HttpContent, HttpRunState, HttpViewer, HttpViewerOptions } from './rocketbrainHttpResponses.js';
import { createTestRunner } from './rocketbrainTestRunner.js';
import type { TestRunner, TestRunnerPast, TestRunnerRun } from './rocketbrainTestRunner.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import type { IDebugService, IDebugSession, IExpression, IStackFrame, IThread } from '../contrib/debug/common/debug.js';

// BEGIN ROCKETBRAIN DEBUG WINDOW
// The Run and Debug tool windows as IntelliJ IDEA 2026.3 lays them out: a tab for each run, the buttons of the run, and below them the
// console or the threads, frames, variables and watches of a paused program (docs/desktop-02960-debug-window.md).

/** A program whose coverage is measured has a tool window of its own. */
export type DebugWay = 'run' | 'debug' | 'cover';
/** A configuration whose type is shown in Services runs there instead, with the same content. */
export type DebugKind = DebugWay | 'services' | 'servicesDebug';
const debugLabels: Record<DebugKind, string> = { run: 'Run', debug: 'Debug', cover: 'Cover', services: 'Services', servicesDebug: 'Services' };
export const debugWay = (kind: DebugKind): DebugWay => kind === 'services' ? 'run' : kind === 'servicesDebug' ? 'debug' : kind;
// The configuration a program was started from, as src/java/run-process.js marks it.
export const debugOwner = (session: IDebugSession): string | undefined => (session.configuration as { rocketbrainConfiguration?: string }).rocketbrainConfiguration;
export interface DebugInlineLine { line: number; values: { name: string; text: string; changed: boolean }[] }
export type DebugWatch = IExpression & { evaluate(session: IDebugSession | undefined, frame: IStackFrame | undefined, context: string): Promise<void>; readonly available?: boolean };
export interface DebugWindowHost extends GitDialogHost {
	readonly debug: IDebugService;
	expression(name: string): DebugWatch;
	run(command: string, ...args: unknown[]): Promise<unknown>;
	copy(text: string): void;
	// The last expressions, with a new one in front.
	history(text?: string): readonly string[];
	say(error: unknown): void;
	read(): string | null;
	write(value: string): void;
	// Settings | Editor | General | Console: Use soft wraps in console. The button of the console is the same switch.
	softWrap(value?: boolean): boolean;
	// The text of a file that is open in an editor, and that of any file.
	text(frame: IStackFrame): string | undefined;
	source?(frame: IStackFrame): Promise<string | undefined>;
	inline(frame: IStackFrame | undefined, lines: readonly DebugInlineLine[]): void;
	reveal(frame: IStackFrame, line: number): void;
	evaluate(expression: string, frame: IStackFrame | undefined): void;
	ask(title: string): Promise<string | undefined>;
	terminate(name: string): Promise<'terminate' | 'disconnect' | undefined>;
	inspect(name: string, value: IExpression, known?: DebugNode): void;
	viewText(text: string): void;
	// What the extension does with a run: start it again, change its configuration, open a line of a stack trace.
	rerun(session: IDebugSession, kind: DebugKind): Promise<void>;
	modify(session: IDebugSession): void;
	link(link: DebugLink, session: IDebugSession): void;
	show(kind: DebugKind, focus?: boolean): void;
	changed(): void;
	// Whether the program belongs to the Services tool window, and the run that came to the front there.
	service?(session: IDebugSession): boolean;
	picked?(run: DebugRun): void;
	// The editor an answer is read in.
	viewer?(options: HttpViewerOptions): HttpViewer;
	// The settings of the values (rocketbrainDebugViews.ts) and of the debugger; the class or pattern that stepping is to pass over; the
	// tool window goes out of sight.
	setting?(key: string): unknown;
	change?(key: string, value: unknown): void;
	filter?(type: string): Promise<string | undefined>;
	hide?(kind: DebugKind): void;
	// A stored value of the Run window apart from its options, such as those of the test runner.
	keep?(key: string, value?: string): string | null;
}
interface DebugOptions { frames: boolean; threads: boolean; variables: boolean; console: boolean; watches: boolean; library: boolean; hint: boolean; inline: boolean; sort: boolean; unmute: boolean; preview: boolean;
	left: number; right: number; dumps: number; merge: boolean; groups: boolean; platform: boolean; byName: boolean; history: string[] }
const debugUsual: DebugOptions = { frames: true, threads: false, variables: true, console: true, watches: false, library: false, hint: true, inline: true, sort: false, unmute: false, preview: true,
	left: 260, right: 262, dumps: 376, merge: true, groups: true, platform: false, byName: false, history: [] };
export const debugWindowStorageKey = 'rocketbrain.workbench.debugWindow.v1';
export const debugWindowRequest = 'rocketbrain/debugWindow', debugConsoleRequest = 'rocketbrain/console', debugBlockRequest = 'rocketbrain/stepOutOfBlock';
export const debugHideSetting = 'rocketbrain.debug.hideWindowOnEnd', debugFiltersSetting = 'rocketbrain.java.stepFilters';
// What the engine was told of the views. Until it is told something it reads the settings itself.
interface DebugTelling { setting(key: string): unknown; tell(views: DebugViewOptions): Promise<boolean> }
export function readDebugOptions(raw: string | null): DebugOptions {
	let saved: Record<string, unknown> = {};
	try { const value = JSON.parse(raw ?? '{}'); if (value && typeof value === 'object' && !Array.isArray(value)) saved = value; } catch { /* Start again with the usual layout. */ }
	const options = { ...debugUsual } as unknown as Record<string, unknown>;
	for (const [key, usual] of Object.entries(debugUsual)) {
		const value = saved[key];
		if (typeof usual === 'number') { if (typeof value === 'number' && value >= 120 && value <= 1600) options[key] = value; }
		else if (Array.isArray(usual)) { if (Array.isArray(value)) options[key] = value.filter(item => typeof item === 'string'); }
		else if (typeof value === 'boolean') options[key] = value;
	}
	return options as unknown as DebugOptions;
}
interface DebugDump { id: string; title: string; rows: DebugDumpRow[]; node?: HTMLElement; redraw?(): void }
/** What stands in place of the console, with its buttons for the row of the window. */
export interface RunContent extends Pick<TestRunner, 'node' | 'before' | 'after' | 'moreRows' | 'refresh' | 'tools' | 'focus' | 'shown' | 'dispose'> { readonly result: string | undefined; readonly icon?: string; readonly detail?: string; readonly restored?: boolean }
export interface DebugRun {
	session: IDebugSession; kind: DebugKind; name: string; order: number; ended: boolean; started: boolean; view: string; message: string; console?: DebugConsole; dumps: DebugDump[]; result?: DebugWatch; failed?: boolean;
	threads: DebugThreadInfo[]; frames: Map<number, DebugDumpFrame[]>; info: Map<string, Promise<DebugFrameInfo | undefined>>; ticket: number; drop: (() => void)[]; all?: boolean; stopping?: boolean; paused?: boolean; actuator?: DebugActuator;
	// The variables of the method that was shown last, to find the new ones.
	locals?: { where: string; names: Set<string> };
	// Mute Renderers: the values of this program as they are in memory.
	muted?: boolean;
	// A run of tests or of HTTP requests: their own view stands in place of the console, and its id names the run in the extension.
	tests?: RunContent; testRun?: string; httpRun?: string;
	// Tests that are debugged show their tree, the threads once one of them stops, and the tree again at the end, until a tab was chosen.
	turns?: boolean;
	// A stack trace or a thread dump from elsewhere (rocketbrainStackTrace.ts): there is no program to run again.
	isTold?: boolean;
	// Draws the buttons of the window the run stands in now.
	touch?(): void;
}
export type DebugWindowSide = ReturnType<typeof createDebugSide>;
let debugRunCount = 0;
const sameProgram = (a: IDebugSession, b: IDebugSession) => { const owner = debugOwner(a); return owner !== undefined && owner === debugOwner(b) || a.configuration.name === b.configuration.name; };
// How a program ended, as the last line of its console tells it.
export function debugExit(session: IDebugSession): number | undefined {
	const last = session.getReplElements().slice(-4).map(item => String(item)).join('').match(/exit code (-?\d+)\s*$/u)?.[1];
	return last === undefined ? undefined : Number(last);
}

// The Actuator tab of a Spring Boot program: what its management address told (src/java/spring-services-vscode.js).
const debugSpring = (session: IDebugSession) => (session.configuration as { __rocketbrainSpringBootLaunch?: boolean }).__rocketbrainSpringBootLaunch === true;
interface DebugActuatorState { pid: number | null; linked: boolean; state?: string; baseUrl?: string; counts?: { beans: number; mappings: number; propertyKeys: number }; beans?: string[]; mappings?: string[]; environment?: string[] }
interface DebugActuator { node: HTMLElement; read(): void }
function createDebugActuator(document: Document, session: IDebugSession, host: DebugWindowHost): DebugActuator {
	const node = gitPart(document, 'div', 'rb-dbg-actuator'), bar = gitPart(document, 'div', 'rb-dbg-actuator-bar'), line = gitPart(document, 'span', 'rb-dbg-actuator-line'), list = gitPart(document, 'div', 'rb-dbg-actuator-list');
	const pages = ['Beans', 'Mappings', 'Environment'] as const; let page: typeof pages[number] = 'Beans', state: DebugActuatorState | undefined, asked = 0;
	const ask = (action: string) => host.run('rocketbrain.java.springService', { session: session.getId(), action }) as Promise<DebugActuatorState | undefined>;
	const button = (text: string, action: string) => { const item = gitPart(document, 'button', 'rb-dialog-button', text); item.type = 'button'; item.addEventListener('click', () => { void ask(action).then(read, host.say); }); return item; };
	const connect = button('Connect…', 'connect'), again = button('Refresh', 'refresh'), health = button('Health', 'health');
	const tabs = pages.map(name => { const item = gitPart(document, 'button', 'rb-dbg-actuator-page', name); item.type = 'button'; item.addEventListener('click', () => { page = name; draw(); }); return item; });
	const draw = () => {
		const linked = state?.linked === true, rows = !linked ? [] : (page === 'Beans' ? state!.beans : page === 'Mappings' ? state!.mappings : state!.environment) ?? [], count = { Beans: state?.counts?.beans, Mappings: state?.counts?.mappings, Environment: state?.counts?.propertyKeys };
		line.textContent = linked ? `${state!.baseUrl} · PID ${state!.pid}` : state?.pid ? `No Actuator address of PID ${state.pid} is known` : 'The program has no process yet';
		connect.hidden = linked; connect.disabled = !state?.pid; again.hidden = health.hidden = !linked;
		tabs.forEach((item, index) => { item.hidden = !linked; item.textContent = `${pages[index]} ${count[pages[index]] ?? 0}`; item.setAttribute('aria-pressed', String(pages[index] === page)); });
		list.replaceChildren(...rows.length ? rows.map(text => gitPart(document, 'div', 'rb-dbg-actuator-row', text)) : linked ? [gitPart(document, 'div', 'rb-dbg-actuator-none', 'The endpoint told nothing')] : []);
	};
	const read = () => { const turn = ++asked; void ask('state').then(next => { if (turn === asked) { state = next; draw(); } }, () => undefined); };
	bar.append(line, connect, again, health, ...tabs); node.append(bar, list); draw(); read();
	return { node, read };
}

const debugJava = (session: IDebugSession) => session.configuration.type === 'rocketbrain-java';
// A tab shows the icon of its kind of configuration; a Database Script has the database one, as in DataGrip.
const tabIcon = (run: { session: IDebugSession; tests?: RunContent }) => run.tests ? run.tests.result ?? run.tests.icon ?? 'beaker'
	: (run.session.configuration as { rocketbrainRunWindow?: { icon?: string } }).rocketbrainRunWindow?.icon?.match(/^(?:database|tools)$/u)?.[0] ?? 'window';
const ownRunOf = (session: IDebugSession, name: 'testRun' | 'httpRun') => { const id = (session.configuration as { rocketbrainRunWindow?: { testRun?: unknown; httpRun?: unknown } }).rocketbrainRunWindow?.[name]; return typeof id === 'string' && id ? id : undefined; };
const debugClock = (document: Document) => new Intl.DateTimeFormat(document.defaultView?.navigator.language, { timeStyle: 'medium' }).format(new Date());

export function createDebugWindows(host: DebugWindowHost, options = readDebugOptions(host.read())) {
	const save = () => host.write(JSON.stringify(options));
	// The order by name and the values beside the code were options of this window before they became those of Settings.
	if (options.sort) { options.sort = false; save(); if (host.setting?.(debugSortSetting) !== true) host.change?.(debugSortSetting, true); }
	if (!options.inline) { options.inline = true; save(); host.change?.(debugInlineSetting, false); }
	const setting = (key: string) => host.setting?.(key); let told = JSON.stringify(debugEngineViews(readDebugViews(setting)));
	const telling: DebugTelling = { setting, tell: async views => { const next = JSON.stringify(debugEngineViews(views)), before = told; if (next === told) return false; told = next; try { await host.run('rocketbrain.java.debugWindow.views', JSON.parse(next)); return true; } catch { told = before; return false; } } };
	const sides: Partial<Record<DebugKind, DebugWindowSide>> = {}, side = (kind: DebugKind) => sides[kind] ??= createDebugSide(host, kind, options, save, telling);
	const { debug } = host, model = debug.getModel(), view = debug.getViewModel(), root = (session: IDebugSession): IDebugSession => session.parentSession && session.parentSession !== session ? root(session.parentSession) : session;
	// A program stays in the window it opened in until its type moves to another one.
	const kinds = new WeakMap<IDebugSession, DebugKind>();
	const wanted = (session: IDebugSession): DebugKind => { const { configuration } = session, way = (configuration as { rocketbrainRunWindow?: { coverage?: boolean } }).rocketbrainRunWindow?.coverage === true ? 'cover' : configuration.noDebug ? 'run' : 'debug';
		return way !== 'cover' && host.service?.(session) ? way === 'debug' ? 'servicesDebug' : 'services' : way; };
	const kindOf = (session: IDebugSession): DebugKind => { const top = root(session), kind = kinds.get(top) ?? wanted(top); kinds.set(top, kind); return kind; };
	const debugging = () => [sides.debug, sides.servicesDebug].filter((item): item is DebugWindowSide => !!item);
	const sideOf = (session: IDebugSession | undefined) => session ? side(kindOf(session)) : undefined;
	const refresh = () => { for (const item of debugging()) item.refresh(true); };
	const listeners = [
		debug.onWillNewSession(session => { if (root(session) === session) { const kind = kindOf(session); if (kind === 'services' || kind === 'servicesDebug') sides[kind === 'services' ? 'servicesDebug' : 'services']?.forget(session); sideOf(session)!.add(session); } else sideOf(session)!.refresh(); }),
		debug.onDidNewSession(session => sideOf(session)!.started(session)),
		debug.onDidEndSession(({ session, restart }) => { if (root(session) === session && !restart) sideOf(session)!.ended(session); else sideOf(session)!.refresh(); }),
		debug.onDidChangeState(state => { if (state === 3) for (const item of debugging()) item.resumed(); for (const item of Object.values(sides)) item.refresh(); host.changed(); }),
		model.onDidChangeCallStack(() => { for (const item of debugging()) item.refresh(); }),
		model.onDidChangeBreakpoints(() => { for (const item of Object.values(sides)) item.tools(); }),
		model.onDidChangeWatchExpressions(() => refresh()),
		view.onDidFocusStackFrame(() => refresh()), view.onDidFocusThread(() => { for (const item of debugging()) item.refresh(); }), view.onDidFocusSession(session => { if (session) sideOf(session)!.focused(session); }),
		view.onWillUpdateViews(() => refresh()),
	];
	for (const session of model.getSessions(true)) if (root(session) === session) { sideOf(session)!.add(session, true); if (session.state) sideOf(session)!.started(session); }
	return {
		side, options, refresh,
		// The window of the program the debugger looks at, else the Debug window.
		get debugged() { const now = view.focusedSession, found = now && sideOf(now); return found && debugging().includes(found) ? found : side('debug'); },
		// The programs of a type that came to Services, or left it, go along.
		sort() {
			let shown: DebugKind | undefined;
			for (const [kind, from] of Object.entries(sides) as [DebugKind, DebugWindowSide][]) for (const run of [...from.runs]) { const to = wanted(run.session); if (to !== kind) { kinds.set(run.session, to); from.release(run); side(to).adopt(run); if (!run.ended) shown = to; } }
			// What still runs stays in sight.
			if (shown) host.show(shown, false);
			host.changed();
		},
		// A run of tests or of HTTP requests changed: its tab asks for it again.
		testChanged(id: string) { for (const item of Object.values(sides)) item.testChanged(id); },
		// The address of a Spring Boot program's Actuator was found, or lost.
		actuator(id?: string) { for (const item of Object.values(sides)) for (const run of item.runs) if (id === undefined || run.session.getId() === id) run.actuator?.read(); },
		// The settings of the values were changed.
		viewed() { for (const item of debugging()) item.viewed(); },
		wrapped() { for (const item of Object.values(sides)) for (const run of item.runs) run.console?.refresh(); },
		get running() { return Object.values(sides).flatMap(item => item.runs).filter(run => !run.ended); },
		dispose() { for (const item of listeners) item.dispose(); for (const item of Object.values(sides)) item.dispose(); host.inline(undefined, []); },
	};
}

function createDebugSide(host: DebugWindowHost, kind: DebugKind, options: DebugOptions, save: () => void, telling: DebugTelling) {
	const document = host.root.ownerDocument, window = document.defaultView!, { debug } = host, model = debug.getModel(), focus = debug.getViewModel(), label = debugLabels[kind], way = debugWay(kind), debugging = way === 'debug', service = kind === 'services' || kind === 'servicesDebug';
	const node = gitPart(document, 'div', `rb-dbg rb-dbg-${way}${service ? ' rb-dbg-service' : ''}`), bar = gitPart(document, 'div', 'rb-dbg-bar'), content = gitPart(document, 'div', 'rb-dbg-content');
	bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', label); node.append(bar, content);
	const runs: DebugRun[] = []; let active: DebugRun | undefined, strip: HTMLElement | undefined, holder: HTMLButtonElement | undefined, frame = 0, due = false, disposed = false;

	const inRun = (run: DebugRun) => { const inside = (session: IDebugSession): boolean => session === run.session || !!session.parentSession && session.parentSession !== session && inside(session.parentSession); return model.getSessions(true).filter(inside); };
	const threadsOf = (run: DebugRun) => run.ended ? [] : inRun(run).flatMap(session => session.getAllThreads());
	const stoppedThread = (run: DebugRun): IThread | undefined => { const all = threadsOf(run), now = focus.focusedThread; return now && all.includes(now) && now.stopped ? now : all.find(thread => thread.stopped); };
	const frameOf = (run: DebugRun): IStackFrame | undefined => { const thread = stoppedThread(run), now = focus.focusedStackFrame; return !thread ? undefined : now && now.thread === thread ? now : thread.getTopStackFrame(); };
	const fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(error => host.say(error)); };
	const ask = async <T>(session: IDebugSession, request: string, args: object) => (await session.customRequest(request, args))?.body as T | undefined;

	// The runs and their tabs in the header.
	const select = (run: DebugRun | undefined, show = false, focusWindow = false, follow = true) => {
		active = run; if (run && follow) host.picked?.(run); drawTabs(); draw();
		if (run && !run.ended && follow) { const thread = stoppedThread(run); if (focus.focusedSession && !inRun(run).includes(focus.focusedSession)) fail(debug.focusStackFrame(undefined, thread, run.session)); }
		if (show) host.show(kind, focusWindow);
	};
	const drawTabs = () => {
		if (!strip) return;
		strip.replaceChildren(...runs.map(run => {
			const tab = gitPart(document, 'div', `rb-terminal-tab${run === active ? ' rb-selected' : ''}`), icon = gitPart(document, 'span', `rb-dbg-tab-icon codicon codicon-${tabIcon(run)}${run.ended ? '' : ' rb-dbg-live'}`), close = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close');
			tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(run === active)); tab.tabIndex = run === active ? 0 : -1; tab.setAttribute('aria-label', run.name);
			close.type = 'button'; close.setAttribute('aria-label', `Close ${run.name}`); close.addEventListener('click', event => { event.stopPropagation(); fail(closeRun(run)); });
			tab.append(icon, gitPart(document, 'span', 'rb-terminal-tab-label', run.name), close);
			tab.addEventListener('mousedown', event => { if (event.button === 0 && !(event.target as HTMLElement).closest('button')) select(run); else if (event.button === 2) select(run); else if (event.button === 1) { event.preventDefault(); fail(closeRun(run)); } });
			tab.addEventListener('keydown', event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); tabCommand(event.key === 'ArrowRight' ? 'next' : 'previous'); (strip?.querySelector('.rb-selected') as HTMLElement | null)?.focus(); } });
			return tab;
		}));
	};
	const closeRun = async (run: DebugRun) => {
		if (!run.ended) {
			const how = await host.terminate(run.name); if (!how) return;
			fail(how === 'terminate' ? stop(run) : run.session.disconnect(false, false));
		}
		drop(run);
	};
	const drop = (run: DebugRun) => {
		const index = runs.indexOf(run); if (index < 0) return;
		runs.splice(index, 1); for (const item of run.drop) item(); run.console?.node.remove();
		if (active === run) select(service ? undefined : runs[Math.min(index, runs.length - 1)]); else drawTabs();
		host.changed();
	};
	const tabCommand = (name: 'next' | 'previous' | 'close' | 'closeAll' | 'closeOthers') => {
		const index = active ? runs.indexOf(active) : -1;
		if (name === 'next' || name === 'previous') { if (runs.length) select(runs[(index + (name === 'next' ? 1 : runs.length - 1)) % runs.length]); }
		else if (name === 'close') { if (active) fail(closeRun(active)); }
		else fail((async () => { for (const run of [...runs]) if (name === 'closeAll' || run !== active) await closeRun(run); })());
	};

	// The user looks at another tab of the run.
	const turnTo = (run: DebugRun, id: string) => { run.turns = false; run.view = id; draw(); };
	// What a run can do.
	const stop = async (run: DebugRun) => {
		if (run.ended) return;
		// A program with its console here may finish its work first; asked again, it is ended.
		if (debugJava(run.session)) try { await ask(run.session, debugConsoleRequest, { action: 'stop' }); run.stopping = true; return; } catch { /* Not a program of this window. */ }
		await debug.stopSession(run.session);
	};
	const command = (id: string) => () => { const run = active; if (!run) return; fail((async () => { const thread = stoppedThread(run); if (focus.focusedSession !== (thread?.session ?? run.session)) await debug.focusStackFrame(undefined, thread, thread?.session ?? run.session); await host.run(id); })()); };
	const dump = async (run: DebugRun) => {
		const paused = debugging && debugJava(run.session), rows = paused ? debugDumpRows((await ask<{ threads: DebugThreadInfo[] }>(run.session, debugWindowRequest, { action: 'dump' }))?.threads ?? [])
			: debugDumpText((await ask<{ text: string }>(run.session, debugConsoleRequest, { action: 'dump' }))?.text ?? '');
		const entry: DebugDump = { id: `dump:${Date.now()}`, title: `Dump ${!debugging ? '(platform threads) ' : ''}${debugClock(document)}`, rows };
		run.dumps.push(entry); turnTo(run, entry.id);
	};
	const onTop = (run: DebugRun | undefined) => { const thread = run && stoppedThread(run), top = thread?.getTopStackFrame(); return top && frameOf(run!) === top ? top : undefined; };
	const forceReturn = async (run: DebugRun) => {
		const top = onTop(run), info = top && await frameInfo(run, top); if (!top || !info) return;
		const expression = info.returns === 'void' ? '' : await host.ask('Return Value'); if (expression === undefined) return;
		await ask(top.thread.session, debugWindowRequest, { action: 'forceReturn', frameId: top.frameId, expression });
		// The method returns with the next step the program makes.
		await top.thread.stepOut();
	};
	const throwing = async (run: DebugRun) => {
		const top = onTop(run), expression = top && await host.ask('Exception To Throw'); if (!top || expression === undefined) return;
		await ask(top.thread.session, debugWindowRequest, { action: 'throw', frameId: top.frameId, expression }); await top.thread.continue();
	};
	// The engine steps by lines, so a block is told by its lines (src/java/debug-views.js). In the body of a method there is none, and the method is left.
	const leaveBlock = async (run: DebugRun) => {
		const thread = stoppedThread(run), top = thread?.getTopStackFrame(), source = top && host.text(top), block = source ? debugBlock(source, top!.range.startLineNumber) : undefined; if (!thread) return;
		if (block) await thread.session.customRequest(debugBlockRequest, { threadId: thread.threadId, ...block }); else await thread.stepOut();
	};
	// A running program has the filters it was started with, so a new one acts from the next start.
	const addFilter = async (run: DebugRun, item: IStackFrame) => {
		const pattern = await host.filter?.((await frameInfo(run, item))?.type ?? ''); if (!pattern) return;
		const raw = telling.setting(debugFiltersSetting), saved = (raw && typeof raw === 'object' ? raw : {}) as { skipClasses?: string[]; inactiveClasses?: string[] }, { inactiveClasses = [], skipClasses = [], ...rest } = saved, off = inactiveClasses.filter(name => name !== pattern);
		host.change?.(debugFiltersSetting, { ...rest, skipClasses: skipClasses.includes(pattern) ? skipClasses : [...skipClasses, pattern], ...off.length && { inactiveClasses: off } });
	};
	const reread = (run: DebugRun | undefined) => { if (!run) return; frameOf(run)?.forgetScopes(); run.info.clear(); refresh(true); };
	const canReset = (run: DebugRun, item?: IStackFrame) => { const thread = stoppedThread(run), stack = thread?.getCallStack() ?? [], at = item ?? frameOf(run); return !!at?.canRestart && stack.indexOf(at) < stack.length - 1; };
	const reset = (item: IStackFrame | undefined) => { if (item) fail(item.restart()); };

	const tool = (icon: string, title: string, key: string, run: () => void, className = '') => { const button = gitButton(document, icon, title, run, `rb-dbg-button${className ? ` ${className}` : ''}`); if (key) button.title = `${title} ${key}`; return button; };
	const line = () => gitPart(document, 'span', 'rb-dbg-line-between');
	const rerun = tool(kind === 'cover' ? 'shield' : 'debug-rerun', 'Rerun', 'Ctrl+F5', () => { const run = active; if (run) fail(again(run)); }, `rb-dbg-rerun-${way}`), halt = tool('debug-stop', 'Stop', 'Ctrl+F2', () => { if (active) fail(stop(active)); }, 'rb-dbg-stop');
	const resume = tool('debug-continue', 'Resume Program', 'F9', command('workbench.action.debug.continue'), 'rb-dbg-resume'), pause = tool('debug-pause', 'Pause Program', '', () => { const run = active, thread = run && threadsOf(run)[0]; if (thread) fail(thread.pause()); });
	const over = tool('debug-step-over', 'Step Over', 'F8', command('workbench.action.debug.stepOver')), into = tool('debug-step-into', 'Step Into', 'F7', command('workbench.action.debug.stepInto')), out = tool('debug-step-out', 'Step Out', 'Shift+F8', command('workbench.action.debug.stepOut'));
	const points = tool('record', 'View Breakpoints…', 'Ctrl+Shift+F8', () => fail(host.run('rocketbrain.desktop.debug.breakpoints')), 'rb-dbg-points'), mute = tool('circle-slash', 'Mute Breakpoints', '', () => fail(debug.setBreakpointsActivated(!model.areBreakpointsActivated())), 'rb-dbg-mute');
	const shot = tool('device-camera', 'Dump Threads', '', () => { if (active) fail(dump(active)); }), exit = tool('sign-out', 'Exit', '', () => { const run = active; if (run) fail(ask(run.session, debugConsoleRequest, { action: 'exit' }).catch(() => debug.stopSession(run.session))); }, 'rb-dbg-exit');
	const more = tool('kebab-vertical', 'More', '', () => showMenu(more, 'More', moreRows())), layout = tool('editor-layout', 'Layout Settings', '', () => showMenu(layout, 'Layout Settings', layoutRows()), 'rb-dbg-layout');
	const tabs = gitPart(document, 'div', 'rb-dbg-tabs'); tabs.setAttribute('role', 'tablist');
	const gap = line();
	// In Services both ways to start stand beside each other.
	const go = (other: 'run' | 'debug') => () => { const run = active; if (run) fail(other === way ? again(run) : host.rerun(run.session, other)); };
	const starts = service ? { run: tool('play', 'Run', '', go('run'), 'rb-dbg-rerun-run'), debug: tool('debug-alt', 'Debug', '', go('debug'), 'rb-dbg-rerun-debug') } : undefined;
	// A test run without a configuration starts its tests again; one with a configuration runs the configuration, as IntelliJ IDEA does.
	const again = (run: DebugRun) => run.testRun && !debugOwner(run.session)
		? host.run('rocketbrain.java.testRunner.act', { id: run.testRun, action: 'rerun', ...debugging ? { settings: { debug: true } } : {} }) : host.rerun(run.session, way);
	const testHost = (run: DebugRun) => ({ document, menu: host.menu, copy: host.copy, say: host.say, softWrap: host.softWrap,
		open: (link: DebugLink) => host.link(link, run.session),
		scratch: (text: string) => fail(host.run('rocketbrain.editor.scratchFile', text)),
		search: (text: string) => fail(host.run('rocketbrain.desktop.debug.search', text)), compare: (text: string) => fail(host.run('rocketbrain.java.debugWindow.compare', text)),
		repeats: true, state: (id: string) => host.run('rocketbrain.java.testRunner.state', id) as Promise<{ run: TestRunnerRun | null; history: TestRunnerPast[] } | undefined>,
		act: (id: string, action: string, nodeId?: string, settings?: object) => host.run('rocketbrain.java.testRunner.act', { id, action, ...nodeId ? { nodeId } : {}, ...settings ? { settings: { ...settings, ...debugging && action === 'rerunFailed' ? { debug: true } : {} } } : {} }),
		modify: () => host.modify(run.session), read: (key: string) => host.keep?.(key) ?? null, write: (key: string, value: string) => { host.keep?.(key, value); },
		changed: () => { run.touch?.(); if (run === active) placeTools(); } });
	const httpHost = (run: DebugRun) => ({ ...testHost(run), rerun: () => fail(again(run)), viewer: (options: HttpViewerOptions) => host.viewer!(options),
		state: (id: string) => host.run('rocketbrain.http.runState', id) as Promise<HttpRunState | undefined>, content: (id: string, number: number, format?: string) => host.run('rocketbrain.http.response', { id, number, ...format ? { format } : {} }) as Promise<HttpContent>,
		tests: (id: string, number: number) => host.run('rocketbrain.http.tests', { id, number }) as Promise<TestRunnerRun>, act: (id: string, number: number, action: string, value?: unknown) => host.run('rocketbrain.http.act', { id, number, action, ...value === undefined ? {} : { value } }) });
	// The buttons of the test runner stand between those of the Run window while its run is on show.
	let placed: HTMLElement[] = [];
	const placeTools = () => {
		const tests = active?.tests, wanted = tests ? [...tests.before, ...tests.after] : [];
		if (placed.length !== wanted.length || placed.some((item, index) => item !== wanted[index])) {
			for (const item of placed) item.remove();
			if (tests) { halt.before(...tests.before); halt.after(...tests.after); }
			placed = wanted;
		}
		gap.hidden = !!tests?.after.length; shot.hidden = exit.hidden = !!active?.httpRun || !!tests?.restored; tests?.tools();
	};
	bar.append(...starts ? [starts.run, starts.debug] : [rerun], halt, gap, ...debugging ? [resume, pause, over, into, out, line(), points, mute] : [shot, exit], more, tabs, ...debugging ? [layout] : []);
	const showMenu = (at: HTMLElement, name: string, rows: RecordedMenuEntry[]) => { const box = at.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, name, rows); };
	const paused = () => !!active && !!stoppedThread(active), java = () => !!active && debugJava(active.session);
	const when = <T>(value: boolean, run: T) => value ? { run } : {};
	const moreRows = (): RecordedMenuEntry[] => {
		const run = active, modify: RecordedMenuEntry = { title: 'Modify Run Configuration…', ...when(!!run && !run.isTold, () => host.modify(run!.session)) };
		if (!debugging) return run?.tests ? run.tests.moreRows(modify) : [modify];
		const can = paused() && java(), top = !!onTop(run);
		return [{ title: 'Force Step Over', key: 'Alt+Shift+F8', ...when(can, command('rocketbrain.java.forceStepOver')) }, { title: 'Force Step Into', key: 'Alt+Shift+F7', ...when(can, command('rocketbrain.java.forceStepInto')) },
			{ title: 'Smart Step Into', key: 'Shift+F7', ...when(can, command('rocketbrain.java.smartStepInto')) }, { title: 'Step Out of Code Block', ...when(can, () => fail(leaveBlock(run!))) }, '-',
			{ title: 'Run to Cursor', key: 'Alt+F9', ...when(paused(), command('editor.debug.action.runToCursor')) }, { title: 'Force Run to Cursor', key: 'Ctrl+Alt+F9', ...when(can, command('rocketbrain.java.forceRunToCursor')) }, '-',
			{ title: 'Show Execution Point', key: 'Alt+F10', ...when(paused(), command('workbench.action.debug.callStackTop')) }, '-',
			{ title: 'Evaluate Expression…', key: 'Alt+F8', ...when(!!run && !run.ended, () => host.evaluate('', run && frameOf(run))) }, ...run && canReset(run) ? [{ title: 'Reset Frame', run: () => reset(frameOf(run)) }] : [],
			{ title: 'Get Thread Dump', ...when(!!run && !run.ended && java(), () => fail(dump(run!))) }, { title: 'Force Return', ...when(can && top, () => fail(forceReturn(run!))) }, { title: 'Throw Exception', ...when(can && top, () => fail(throwing(run!))) }, '-',
			{ title: 'Debugger Settings', rows: [{ title: 'Open Files in Preview Tab', ...toggle('preview') }, { title: 'Show Variable Values in Editor', checked: telling.setting(debugInlineSetting) !== false, ...when(!!host.change, () => { host.change!(debugInlineSetting, telling.setting(debugInlineSetting) === false); refresh(true); }) }, '-', { title: 'Show Method Return Values', checked: false }, { title: 'Show Variables Near Execution Point Only', checked: false },
				{ title: 'Sort Variables Alphabetically', checked: telling.setting(debugSortSetting) === true, ...when(!!host.change, () => { host.change!(debugSortSetting, telling.setting(debugSortSetting) !== true); refresh(true); }) }, '-', { title: 'Unmute Breakpoints on Session Finish', ...toggle('unmute') }] }, ...run?.tests ? ['-' as const, ...run.tests.moreRows(modify)] : [modify]];
	};
	type DebugSwitch = { [K in keyof DebugOptions]: DebugOptions[K] extends boolean ? K : never }[keyof DebugOptions];
	const toggle = (name: DebugSwitch, then: () => void = () => undefined) => ({ checked: options[name], run: () => { options[name] = !options[name]; save(); then(); } });
	const layoutRows = (): RecordedMenuEntry[] => [{ title: 'Frames', ...toggle('frames', draw) }, { title: 'Threads', ...toggle('threads', draw) }, { title: 'Variables', ...toggle('variables', draw) }, { title: 'Console', ...toggle('console', draw) },
		{ title: 'Memory', checked: false }, { title: 'Overhead', checked: false }, '-', { title: 'Separate Watches', ...toggle('watches', draw) }, '-', { title: 'Show Tab Labels', checked: false },
		{ title: 'Restore Default Layout', run: () => { const { frames, threads, variables, console, watches, left, right } = debugUsual; Object.assign(options, { frames, threads, variables, console, watches, left, right }); save(); draw(); } }];

	// What a Java frame knows beyond the standard answer: its class, parameters, lines and fields.
	const frameInfo = (run: DebugRun, item: IStackFrame) => {
		const key = item.getId(); let info = run.info.get(key);
		if (!info) { info = debugJava(item.thread.session) ? ask<DebugFrameInfo>(item.thread.session, debugWindowRequest, { action: 'frame', frameId: item.frameId }).catch(() => undefined) : Promise.resolve(undefined); run.info.set(key, info); }
		return info;
	};
	const readThreads = async (run: DebugRun) => {
		const ticket = ++run.ticket, stopped = threadsOf(run).filter(thread => thread.stopped && debugJava(thread.session)), session = stopped[0]?.session ?? (debugJava(run.session) ? run.session : undefined);
		if (!session || !debugging) { run.threads = []; return; }
		const [list, ...stacks] = await Promise.all([ask<{ threads: DebugThreadInfo[] }>(session, debugWindowRequest, { action: 'threads' }).catch(() => undefined),
			...(stoppedThread(run) ? [stoppedThread(run)!] : []).map(async thread => ({ id: thread.threadId, frames: (await ask<{ frames: DebugDumpFrame[] }>(session, debugWindowRequest, { action: 'frames', threadId: thread.threadId }).catch(() => undefined))?.frames ?? [] }))]);
		if (ticket !== run.ticket) return;
		run.threads = list?.threads ?? []; for (const { id, frames } of stacks) run.frames.set(id, frames);
		if (run === active) parts?.frames();
	};
	const threadText = (run: DebugRun, thread: IThread) => { const info = run.threads.find(item => item.id === thread.threadId); return info ? debugThreadLabel(info) : `"${thread.name}"${thread.stopped ? '' : ': RUNNING'}`; };
	const frameText = (run: DebugRun, thread: IThread, item: IStackFrame, index: number) => {
		const known = run.frames.get(thread.threadId)?.[index], name = /([^.()]+)\(.*\)$/u.exec(item.name)?.[1];
		return debugFrameLabel(item.name, item.range.startLineNumber, item.source.name ?? '', known && (!name || name === known.method || known.method.startsWith('<')) ? known : undefined);
	};
	const library = (item: IStackFrame) => item.source.uri.scheme !== 'file' && item.source.uri.scheme !== 'vscode-remote' || item.source.presentationHint === 'deemphasize' || item.source.available === false;

	// The debugger names the class of a frame without its package, which stands in the file.
	const packages = new Map<string, string | undefined>();
	const packageOf = (item: IStackFrame, known: () => void): string | undefined => {
		const key = item.source.uri.toString(); if (packages.has(key)) return packages.get(key);
		const read = (text: string | undefined) => text === undefined ? undefined : /^\s*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/mu.exec(text)?.[1].replace(/\s+/gu, '') ?? '', open = read(host.text(item)); packages.set(key, open);
		if (open === undefined) void host.source?.(item).then(text => { packages.set(key, read(text)); known(); }, () => undefined); return open;
	};

	// The threads, frames, variables and watches of the run on show.
	let parts: ReturnType<typeof createParts> | undefined;
	const createParts = () => {
		const box = gitPart(document, 'div', 'rb-dbg-parts'), left = gitPart(document, 'div', 'rb-dbg-frames'), head = gitPart(document, 'div', 'rb-dbg-head'), list = gitPart(document, 'div', 'rb-dbg-list'), hint = gitPart(document, 'div', 'rb-dbg-hint');
		const which = gitPart(document, 'button', 'rb-dbg-thread'), filter = tool('filter', 'Show All Frames', '', () => { options.library = !options.library; save(); frames(); }), drops = tool('chevron-down', 'Threads', '', () => listThreads());
		which.type = 'button'; which.addEventListener('click', () => listThreads()); head.append(which, filter, drops);
		hint.append(gitPart(document, 'span', '', 'Ctrl+Alt+Up and Ctrl+Alt+Down switch frames from the editor too'), tool('close', 'Close', '', () => { options.hint = false; save(); hint.hidden = true; })); left.append(head, list, hint);
		list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Frames');
		const middle = gitPart(document, 'div', 'rb-dbg-variables'), variables = createDebugTree(document, { label: 'Variables', open: openNode, menu: nodeMenu, key: nodeKey }), field = createField(), extra = gitPart(document, 'div', 'rb-dbg-threads');
		const threads = createDebugTree(document, { label: 'Threads', open: item => { const thread = item.data as IThread | IStackFrame | undefined; if (thread && 'thread' in thread) { fail(debug.focusStackFrame(thread, undefined, undefined, { explicit: true })); return true; } return false; } });
		const right = gitPart(document, 'div', 'rb-dbg-watches'), watchBar = gitPart(document, 'div', 'rb-dbg-watch-bar'), watches = createDebugTree(document, { label: 'Watches', open: openNode, menu: nodeMenu, key: nodeKey });
		const chosenWatch = () => { const item = watches.selected(); return item?.watch ? item : undefined; }, shift = (by: number) => { const item = chosenWatch(); if (item) { const at = model.getWatchExpressions().findIndex(watch => watch.getId() === item.data); debug.moveWatchExpression(String(item.data), Math.max(0, Math.min(model.getWatchExpressions().length - 1, at + by))); } };
		watchBar.append(tool('add', 'New Watch…', 'Insert', () => newWatch()), tool('remove', 'Remove Watch', 'Delete', () => { const item = chosenWatch(); if (item) debug.removeWatchExpressions(String(item.data)); }), tool('arrow-up', 'Move Watch Up', 'Alt+Up', () => shift(-1)), tool('arrow-down', 'Move Watch Down', 'Alt+Down', () => shift(1)),
			tool('copy', 'Duplicate Watch', 'Ctrl+D', () => { const item = chosenWatch(); if (item) debug.addWatchExpression(item.name); }));
		middle.append(field.node, variables.node); extra.append(threads.node); right.append(watchBar, watches.node);
		const sashes = [gitSash(document, true, () => left.offsetWidth, size => { options.left = Math.max(120, size); left.style.width = `${options.left}px`; }, save), gitSash(document, true, () => right.offsetWidth || extra.offsetWidth, size => { options.right = Math.max(120, size); right.style.width = extra.style.width = `${options.right}px`; }, save, true)];
		box.append(left, sashes[0], middle, sashes[1], extra, right);

		const listThreads = () => { const run = active, now = run && stoppedThread(run); if (!run) return; const all = threadsOf(run); showMenu(head, 'Threads', [...all].sort((a, b) => Number(b === now) - Number(a === now) || a.name.localeCompare(b.name)).map(thread => ({ title: threadText(run, thread), checked: thread === now, ...when(thread.stopped, () => fail(pickThread(thread))) }))); };
		const pickThread = async (thread: IThread) => { if (!thread.getCallStack().length) await model.fetchCallstack(thread, 20); await debug.focusStackFrame(undefined, thread, thread.session, { explicit: true }); if (active) await readThreads(active); };
		const frames = () => {
			const run = active, thread = run && stoppedThread(run); left.hidden = !options.frames; sashes[0].hidden = !options.frames || !options.variables; left.style.width = `${options.left}px`; left.classList.toggle('rb-dbg-fill', !options.variables);
			head.hidden = !thread; hint.hidden = !options.hint; filter.setAttribute('aria-pressed', String(!options.library)); filter.title = options.library ? 'Hide Frames from Libraries' : 'Show All Frames';
			if (!run || !thread) { list.replaceChildren(gitPart(document, 'div', 'rb-dbg-empty', 'Frames are not available')); return; }
			const text = threadText(run, thread), cut = Math.max(0, text.length - 13); which.replaceChildren(gitPart(document, 'span', 'rb-dbg-icon rb-dbg-icon-paused'), gitPart(document, 'span', 'rb-dbg-thread-start', text.slice(0, cut)), gitPart(document, 'span', 'rb-dbg-thread-end', text.slice(cut))); which.title = text;
			const now = frameOf(run), stack = thread.getCallStack(), rows: HTMLElement[] = []; let hidden: number[] = [], waiting = false;
			const filtered = !options.library && !run.all && debugJava(run.session) ? createDebugFrameFilter(telling.setting(debugStepFiltersSetting)) : undefined, later = () => { if (waiting) return; waiting = true; setTimeout(() => { if (active === run && stoppedThread(run) === thread) frames(); }, 0); };
			const passed = (item: IStackFrame) => { if (!filtered) return false; const folder = packageOf(item, later); return folder !== undefined && filtered(item.name, folder); };
			const flush = () => { if (!hidden.length) return; const row = gitPart(document, 'div', 'rb-dbg-frame rb-dbg-hidden', `${hidden.length} hidden frame${hidden.length > 1 ? 's' : ''}`); row.addEventListener('click', () => { run.all = true; frames(); }); rows.push(row); hidden = []; };
			for (const [index, item] of stack.entries()) {
				if (index && !options.library && !run.all && (library(item) || passed(item))) { hidden.push(index); continue; }
				flush();
				const row = gitPart(document, 'div', 'rb-dbg-frame'), { text, detail } = frameText(run, thread, item, index); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(item === now)); row.dataset.frame = String(index); row.classList.toggle('rb-dbg-faded', library(item) && index > 0);
				if (!index && canReset(run, item)) { const back = tool('discard', 'Reset Frame', '', () => reset(item), 'rb-dbg-reset'); row.append(back); }
				row.append(gitPart(document, 'span', 'rb-dbg-frame-name', text), gitPart(document, 'i', 'rb-dbg-faded', detail)); row.title = `${text}${detail}`;
				row.addEventListener('mousedown', event => { if (event.button === 1 || (event.target as HTMLElement).closest('button')) return; list.focus(); fail(pickFrame(item)); });
				row.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); frameMenu(run, item, { x: event.clientX, y: event.clientY }); }); rows.push(row);
			}
			flush(); list.replaceChildren(...rows);
			if (!thread.reachedEndOfCallStack && stack.length > 1 && stack.length < 1000) void model.fetchCallstack(thread, 200).catch(() => undefined);
		};
		const pickFrame = (item: IStackFrame) => debug.focusStackFrame(item, undefined, undefined, { explicit: true, preserveFocus: true });
		list.addEventListener('keydown', event => {
			const run = active, thread = run && stoppedThread(run), now = run && frameOf(run); if (!thread || !now) return;
			const shown = [...list.querySelectorAll<HTMLElement>('[data-frame]')].map(row => thread.getCallStack()[Number(row.dataset.frame)]), index = shown.indexOf(now), to = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? shown.length - 1 : undefined;
			if (to === undefined || event.ctrlKey || event.altKey) return; event.preventDefault(); event.stopPropagation(); if (shown[to]) fail(pickFrame(shown[to]));
		});
		const frameMenu = (run: DebugRun, item: IStackFrame, point: { x: number; y: number }) => {
			const can = debugJava(item.thread.session), top = item.thread.getTopStackFrame() === item, stack = item.thread.getCallStack();
			host.menu(point, 'Frames', [...canReset(run, item) ? [{ title: 'Reset Frame', run: () => reset(item) }] : [], { title: 'Throw Exception', ...when(can && top, () => fail(throwing(run))) }, { title: 'Force Return', ...when(can && top, () => fail(forceReturn(run))) },
				{ title: 'Copy Stack', run: () => host.copy(stack.map((each, index) => { const { text, detail } = frameText(run, item.thread, each, index); return `${text}${detail}`; }).join('\n')) },
				{ title: 'Hide Frames from Libraries', checked: !options.library, run: () => { options.library = !options.library; run.all = false; save(); frames(); } }, { title: 'Async Stack Traces', checked: true }, { title: 'Customize Threads View…' }, { title: 'Add Stepping Filter…', ...when(can && !!host.filter, () => fail(addFilter(run, item))) },
				{ title: 'Export Threads…', ...when(can, () => fail(exportThreads(run))) }]);
		};

		// Variables come from the frame, watches from the workbench; a change of the frame reads both again.
		let ticket = 0, look: DebugLook | undefined;
		// `by`: the options and the frame the row was read with, also for what is below it.
		const node = (key: string, name: string, icon: DebugNode['icon'], expression: IExpression, more: Partial<DebugNode> = {}, by = look): DebugNode => ({ key, name, icon, expression, value: expression.value, type: expression.type, changed: expression.valueChanged, ...by && { shown: debugShown(expression, by.views) },
			...expression.hasChildren ? { children: async () => { const list = await expression.getChildren(); return by ? Promise.all((await by.rows(expression, list)).map(row => rowNode(key, row, expression, by))) : list.map(child => node(`${key}/${child.name}`, child.name, debugInside(child), child, { owner: expression }, by)); } } : {}, ...more });
		const rowNode = async (key: string, row: DebugViewRow, owner: IExpression, by: DebugLook): Promise<DebugNode> => {
			const { expression } = row; if (!expression) return { key: `${key}/${row.name}`, icon: 'info', name: '', note: row.note };
			const failed = !!row.watch && (expression as DebugWatch).available === false; return complete(node(`${key}/${row.name}`, row.label, row.icon ?? debugInside(expression), expression, { owner, declared: row.declared, classWatch: row.watch, ...failed && { failed, children: undefined } }, by), by);
		};
		// What a renderer or toString says has to be asked for.
		const complete = async (item: DebugNode, by = look): Promise<DebugNode> => item.expression && by && !item.failed && item.value !== undefined ? { ...item, shown: await by.shown(item.expression) } : item;
		const watchNode = (item: DebugWatch, index: number, run: DebugRun, there: boolean): DebugNode => { const good = there && item.available !== false; return { ...node(`watch:${index}`, item.name, 'watch', item), watch: true, data: item.getId(), ...there ? {} : { value: undefined, children: undefined }, ...there && !good ? { failed: true, children: undefined } : {} }; };
		const values = async () => {
			const run = active, item = run && frameOf(run), now = ++ticket; middle.hidden = !options.variables; extra.hidden = !options.threads; right.hidden = !options.watches; sashes[1].hidden = !options.threads && !options.watches; right.style.width = extra.style.width = `${options.right}px`;
			if (field.node.parentElement !== (options.watches ? right : middle)) { if (options.watches) watchBar.after(field.node); else middle.prepend(field.node); }
			const watched = model.getWatchExpressions() as ReadonlyArray<DebugWatch>;
			const put = (first: DebugNode[], rest: DebugNode[]) => { if (options.watches) { watches.show(first); variables.show(rest); } else variables.show([...first, ...rest]); };
			if (!run || !item) {
				if (run?.ended === false && debugging) host.inline(undefined, []);
				put(watched.map((watch, index) => watchNode(watch, index, run!, false)), run && !run.ended && run.message ? [{ key: 'message', icon: 'info', name: '', note: run.message }] : []); showThreads(); return;
			}
			const session = item.thread.session, extraRows: DebugNode[] = [], views = readDebugViews(telling.setting, !!run.muted); run.paused = true;
			if (debugJava(session) && await telling.tell(views)) { item.forgetScopes(); run.info.clear(); } if (now !== ticket) return;
			const by = look = createDebugLook(views, session, item, debugJava(session), host.expression);
			await Promise.all(watched.map(watch => watch.evaluate(session, item, 'watch').catch(() => undefined)));
			if (run.result && !run.failed) await run.result.evaluate(session, item, 'watch').catch(() => undefined);
			const [info, scopes] = await Promise.all([frameInfo(run, item), item.getScopes().catch(() => [])]);
			if (now !== ticket || disposed) return;
			const first = scopes.find(scope => !scope.expensive) ?? scopes[0], locals = first ? await first.getChildren().catch(() => [] as IExpression[]) : [], source = host.text(item); if (now !== ticket) return;
			Object.assign(by.about, { info, source, that: locals.find(local => local.name === 'this') });
			const own = locals.filter(local => local.name !== 'this' && !by.isStatic(local, locals)), names = new Set(own.map(local => local.name)), parameters = new Set(info?.parameters ?? []), that = locals.find(local => local.name === 'this'), returned = own.filter(local => local.name.startsWith('⎯►'));
			const simple = (value: IExpression) => !value.hasChildren && debugValue(value.value).type === undefined;
			if (info?.static) { const members = info.fields.filter(entry => entry.static && entry.own); extraRows.push({ key: 'static', icon: 'static', name: 'static', detail: `members of ${info.type.slice(info.type.lastIndexOf('.') + 1)}`, children: () => staticRows(session, item, members.map(entry => entry.name), by) }); }
			const mine = [...that ? [node('this', 'this', 'object', that)] : [], ...own.filter(local => !returned.includes(local)).map(local => node(`local:${local.name}`, local.name, parameters.has(local.name) ? 'parameter' : simple(local) ? 'bits' : 'object', local, { owner: first as unknown as IExpression, declared: by.declared(local) })),
				...(await by.caught()).map(row => node(`caught:${row.name}`, row.label, simple(row.expression!) ? 'bits' : 'object', row.expression!, { owner: that, declared: row.declared }))];
			extraRows.push(...views.sort ? mine.sort((a, b) => a.name.localeCompare(b.name)) : mine);
			if (info && !info.parameters.length && own.length === 0 && info.end < 0) extraRows.push({ key: 'none', icon: 'info', name: '', note: 'Variables debug info not available' });
			const statics = new Set(info?.fields.filter(entry => entry.static).map(entry => entry.name)), used = info && source ? debugUsedFields(source, info.first, info.end, info.fields.map(entry => entry.name), names) : [];
			used.sort((a, b) => Number(statics.has(b)) - Number(statics.has(a)));
			const near = await readNames(session, item, used.slice(0, 20), 'near', 'watch'); if (now !== ticket) return;
			extraRows.push(...telling.setting('rocketbrain.debug.autoExpressions') === false ? [] : near, ...scopes.filter(scope => scope !== first).map(scope => ({ key: `scope:${scope.name}`, icon: 'object' as const, name: scope.name, children: async () => Promise.all((await scope.getChildren()).map(child => complete(node(`scope:${scope.name}/${child.name}`, child.name, simple(child) ? 'bits' as const : 'object' as const, child, { owner: scope as unknown as IExpression }, by), by))) })));
			const result = run.result && !run.failed ? [{ ...node('result', 'result', 'result', run.result), changed: false }] : [];
			const [above, below] = await Promise.all([[...result, ...watched.map((watch, index) => watchNode(watch, index, run, true))], extraRows].map(list => Promise.all(list.map(row => complete(row, by))))); if (now !== ticket || disposed) return;
			put(above, below);
			// A variable that came with the last step is brought into sight.
			const where = `${info?.type}#${info?.method}#${info?.depth}`, fresh = views.scrollToNewLocals && run.locals?.where === where ? own.filter(local => !run.locals!.names.has(local.name)).at(-1) : undefined; run.locals = { where, names };
			if (fresh) variables.reveal(`local:${fresh.name}`);
			showThreads(); showInline(item, info, source, own, that, near, now);
		};
		const readNames = async (session: IDebugSession, item: IStackFrame, list: string[], key: string, icon: DebugNode['icon']) => (await Promise.all(list.map(async name => { const value = host.expression(name); await value.evaluate(session, item, 'watch').catch(() => undefined); return { name, value }; })))
			.filter(({ value }) => value.available !== false).map(({ name, value }) => node(`${key}:${name}`, name, icon, value));
		const staticRows = async (session: IDebugSession, item: IStackFrame, names: string[], by: DebugLook) => Promise.all((await readNames(session, item, names, 'static', 'field')).map(row => complete(row, by)));
		const showInline = async (item: IStackFrame, info: DebugFrameInfo | undefined, source: string | undefined, locals: IExpression[], that: IExpression | undefined, near: DebugNode[], now: number) => {
			if (telling.setting(debugInlineSetting) === false || !source) { host.inline(item, []); return; }
			const known = new Map<string, { value: string; changed: boolean }>(), here = item.range.startLineNumber; const start = info ? debugMethodLine(source, info.first > 0 ? info.first : here, info.method === '<init>' ? info.type.slice(Math.max(info.type.lastIndexOf('.'), info.type.lastIndexOf('$')) + 1) : info.method) : Math.max(1, here - 60);
			const add = async (name: string, expression: IExpression) => {
				let { value } = expression; const size = /\[(\d+)\]@\d+$/u.exec(value)?.[1];
				// A short array shows what it holds.
				if (size !== undefined && Number(size) <= 20) { const inside = Number(size) ? await expression.getChildren().catch(() => []) : []; value = `[${inside.map(child => debugInline(child.value).trim()).join(', ')}]`; }
				known.set(name, { value, changed: !!expression.valueChanged });
			};
			await Promise.all(locals.map(local => add(local.name, local))); for (const entry of near) if (entry.expression && !entry.name.includes('.')) await add(entry.name, entry.expression);
			const fields = that ? (await that.getChildren().catch(() => [])).filter(child => info?.fields.some(entry => entry.name === child.name && entry.own && !entry.static)) : []; for (const child of fields) if (!known.has(child.name)) await add(child.name, child);
			if (now !== ticket) return;
			const usable = new Set([...locals.map(local => local.name), ...near.map(entry => entry.name)]), lines = [...info && that ? debugFieldLines(source, start, fields.map(child => child.name)) : [], ...debugInlineLines(source, start, here, usable, new Set(locals.map(local => local.name)))];
			host.inline(item, lines.map(({ line, names }) => ({ line, values: names.map(name => ({ name, text: debugInline(known.get(name)!.value), changed: known.get(name)!.changed })) })));
		};
		const showThreads = () => {
			if (!options.threads) return; const run = active;
			threads.show(!run ? [] : threadsOf(run).map(thread => ({ key: `thread:${thread.threadId}`, icon: 'thread', name: threadText(run, thread), data: thread, ...thread.stopped ? { children: async () => { if (!thread.getCallStack().length) await model.fetchCallstack(thread, 50); return thread.getCallStack().map((item, index) => { const { text, detail } = frameText(run, thread, item, index); return { key: `thread:${thread.threadId}/${index}`, icon: 'frame' as const, name: text, detail, data: item }; }); } } : {} })));
		};

		// The menu and the keys of a variable or watch.
		const setValue = async (tree: DebugTree, item: DebugNode) => {
			const run = active, at = run && frameOf(run), target = item.expression as IExpression & { setVariable?(value: string, frame: IStackFrame): Promise<void>; errorMessage?: string } | undefined;
			if (!run || !at || !target) return; if (item.classWatch) { await editClassWatch(tree, item); return; }
			if (item.watch) { const name = await tree.edit({ ...item }, item.name, 'Watch'); if (name?.trim()) debug.renameWatchExpression(String(item.data), name.trim()); return; }
			if (!target.setVariable) return;
			const value = await tree.edit(item, debugValue(item.value ?? '').text || item.value || '', `Value of ${item.name}`); if (value === undefined) return;
			await target.setVariable(value, at); if (target.errorMessage) host.say(Error(target.errorMessage));
			at.forgetScopes(); run.info.clear(); refresh(true);
		};
		// A class level watch stands first below every object of its class. The settings keep it, and their change draws the rows again.
		const newClassWatch = async (tree: DebugTree, item: DebugNode) => {
			const type = debugFullType(item.expression!), text = (await tree.edit({ key: `${item.key}/watch:new`, icon: 'watch', name: '' }, '', 'New Class Level Watch', item))?.trim(); if (type && text) host.change?.(debugRenderersSetting, addClassWatch(telling.setting(debugRenderersSetting), type, text));
		};
		const setClassWatch = ({ renderer, index }: NonNullable<DebugNode['classWatch']>, expression?: string) => host.change?.(debugRenderersSetting, changeClassWatch(telling.setting(debugRenderersSetting), renderer, index, expression));
		const editClassWatch = async (tree: DebugTree, item: DebugNode) => { const { renderer, index } = item.classWatch!, now = Array.isArray(renderer.children) ? renderer.children[index].expression : '', text = (await tree.edit(item, now, 'Class Level Watch'))?.trim(); if (text && text !== now) setClassWatch({ renderer, index }, text); };
		const newWatch = async () => {
			const tree = options.watches ? watches : variables, item: DebugNode = { key: 'watch:new', icon: 'watch', name: '' }; tree.show([item]); const name = await tree.edit(item, '', 'New Watch'); if (name?.trim()) debug.addWatchExpression(name.trim()); else refresh(true);
		};
		const path = (item: DebugNode) => (item.expression as { evaluateName?: string } | undefined)?.evaluateName || item.name;
		const toText = async (item: DebugNode) => { const run = active, at = run && frameOf(run); if (!at || !item.expression) return item.value ?? ''; const answer = await at.thread.session.evaluate(path(item), at.frameId, 'clipboard').catch(() => undefined); return (answer?.body?.result ?? debugValue(item.value ?? '').text).replace(/^"([\s\S]*)"$/u, '$1'); };
		function openNode(): boolean { return false; }
		function nodeMenu(this: unknown, item: DebugNode | undefined, point: { x: number; y: number }) {
			const run = active, at = run && frameOf(run), tree = item && watches.selected() === item ? watches : variables, value = item?.expression, has = !!value && item.value !== undefined, source = at && host.text(at), can = !!at && debugJava(at.thread.session);
			const declared = item && at && source && item.key.startsWith('local:') ? source.split('\n').findIndex((text, index) => index < at.range.startLineNumber + 400 && new RegExp(`[\\w>\\]]\\s+${item.name.replace(/[$]/gu, '\\$&')}\\s*[=;:,)]`, 'u').test(text) && index >= 0) + 1 : 0;
			const classy = can && has && !!host.change && !!item!.children && !item!.failed && /^[\p{L}_$][^\s"@]*@\d+/u.test(item!.value!) && !debugFullType(value!)?.endsWith('[]'), java = !run || debugJava(run.session);
			host.menu(point, 'Variables', [...item?.classWatch ? [{ title: 'Remove Watch', key: 'Delete', run: () => setClassWatch(item.classWatch!) }, { title: 'Edit…', key: 'F2', run: () => fail(editClassWatch(tree, item)) }] : [], { title: 'New Watch…', key: 'Insert', run: () => fail(newWatch()) }, { title: 'New Class Level Watch…', ...when(classy, () => fail(newClassWatch(tree, item!))) }, { title: 'Remove All Watches', ...when(model.getWatchExpressions().length > 0, () => debug.removeWatchExpressions()) }, '-',
				{ title: 'Inspect…', ...when(has, () => host.inspect(item!.name, value!, item)) }, { title: 'Set Value…', key: 'F2', ...when(has && !!at, () => fail(setValue(tree, item!))) }, { title: 'Copy Value', key: 'Ctrl+C', ...when(has, () => fail(toText(item!).then(text => host.copy(text)))) },
				{ title: 'Compare Value with Clipboard', ...when(has, () => fail(toText(item!).then(text => host.run('rocketbrain.java.debugWindow.compare', text)))) }, { title: 'Copy Name', ...when(!!item?.name, () => host.copy(item!.name)) }, '-',
				{ title: 'Evaluate Expression…', key: 'Alt+F8', ...when(!!run && !run.ended, () => host.evaluate(item && has ? path(item) : '', at)) }, { title: 'Add to Watches', ...when(has && !item?.watch, () => debug.addWatchExpression(path(item!))) }, { title: 'Show Referring Objects…' }, { title: 'Show Instances' }, { title: 'Show PSI Structure…' }, '-',
				{ title: 'Jump To Source', key: 'F4', ...when(declared > 0, () => host.reveal(at!, declared)) }, { title: 'Jump To Type Source', key: 'Shift+F4', ...when(can && !!value?.type && /[.\w]/u.test(value.type), () => fail(host.run('rocketbrain.java.debugWindow.openType', value!.type))) }, '-',
				{ title: 'View Text', ...when(has, () => { const shown = debugValue(item!.value!); if (shown.kind === 'text') fail(toText(item!).then(text => host.viewText(text))); else host.viewText(shown.text); }) }, { title: 'View as' }, { title: 'Show types', checked: true }, { title: 'Mute Renderers', checked: !!run?.muted, ...when(can, () => { run!.muted = !run!.muted; reread(run); }) }, { title: 'Customize Data Views…', ...when(java, () => fail(host.run('rocketbrain.desktop.settingsDialog', { page: 'recorded:Build, Execution, Deployment > Debugger > Data Views > Java' }))) }]);
		}
		function nodeKey(event: KeyboardEvent, item: DebugNode | undefined): boolean {
			const tree = item && watches.selected() === item && options.watches ? watches : variables, plain = !event.ctrlKey && !event.altKey && !event.shiftKey;
			if (event.key === 'Insert' && plain) { fail(newWatch()); return true; }
			if (event.key === 'F2' && plain && item?.expression) { fail(setValue(tree, item)); return true; }
			if (event.key === 'Delete' && plain && item?.classWatch) { setClassWatch(item.classWatch); return true; }
			if (event.key === 'Delete' && plain && item?.watch) { debug.removeWatchExpressions(String(item.data)); return true; }
			if (event.key.toLowerCase() === 'c' && event.ctrlKey && !event.altKey && !event.shiftKey && item?.expression) { fail(toText(item).then(text => host.copy(text))); return true; }
			return false;
		}
		return { node: box, frames, values, field, variables, watches, newWatch };
	};
	// Where an expression is evaluated or becomes a watch.
	function createField() {
		const box = gitPart(document, 'div', 'rb-dbg-head rb-dbg-evaluate'), input = gitPart(document, 'input', 'rb-dbg-field'); input.type = 'text'; input.spellcheck = false; input.placeholder = 'Evaluate expression (Enter) or add a watch (Ctrl+Shift+Enter)'; input.setAttribute('aria-label', 'Evaluate expression');
		const remember = host.history;
		const watch = () => { const text = input.value.trim(); if (!text) return; remember(text); debug.addWatchExpression(text); input.value = ''; state(); };
		const evaluate = async () => {
			const run = active, at = run && frameOf(run), text = input.value.trim(); if (!run || !at || !text) return;
			remember(text); const value = host.expression(text); await value.evaluate(at.thread.session, at, 'watch').catch(() => undefined); run.failed = value.available === false; box.classList.toggle('rb-dbg-wrong', run.failed); input.title = run.failed ? value.value : ''; run.result = value; refresh(true);
		};
		const add = tool('eye-watch', 'Add to Watches', 'Ctrl+Shift+Enter', watch), recent = tool('chevron-down', 'Recent Expressions', '', () => { if (options.history.length) showMenu(box, 'Recent Expressions', options.history.map(text => ({ title: text, run: () => { input.value = text; state(); input.focus(); } }))); });
		const state = () => { add.disabled = !input.value.trim(); box.classList.remove('rb-dbg-wrong'); input.title = ''; };
		input.addEventListener('input', state); input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); if (event.ctrlKey && event.shiftKey) watch(); else fail(evaluate()); } else if (event.key === 'Escape') { input.value = ''; state(); } else if (event.ctrlKey || event.altKey || /^F\d+$/u.test(event.key)) return; event.stopPropagation(); });
		box.append(input, add, recent); state(); return { node: box, input };
	}
	const exportThreads = async (run: DebugRun) => { const rows = debugDumpRows((await ask<{ threads: DebugThreadInfo[] }>(run.session, debugWindowRequest, { action: 'dump' }))?.threads ?? []); await host.run('rocketbrain.desktop.debug.export', rows.map(row => row.text).join('\n\n')); };

	// A thread dump has its own strip, the list of the threads and the text of the chosen one.
	const dumpNode = (run: DebugRun, entry: DebugDump): HTMLElement => {
		if (entry.node) return entry.node;
		const box = entry.node = gitPart(document, 'div', 'rb-dbg-console rb-dbg-dump'), side = gitPart(document, 'div', 'rb-dbg-strip'), left = gitPart(document, 'div', 'rb-dbg-dump-list'), list = gitPart(document, 'div', 'rb-dbg-list'), find = gitPart(document, 'input', 'rb-dbg-field rb-dbg-find'), text = gitPart(document, 'div', 'rb-dbg-scroll rb-dbg-dump-text');
		find.type = 'text'; find.placeholder = 'Filter'; find.hidden = true; find.setAttribute('aria-label', 'Filter'); list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Threads'); text.tabIndex = 0; let chosen = 0, shown: DebugDumpRow[] = [];
		const switchOf = (icon: string, title: string, name: DebugSwitch) => { const button = tool(icon, title, '', () => { options[name] = !options[name]; save(); button.setAttribute('aria-pressed', String(options[name])); chosen = 0; fill(); }); button.setAttribute('aria-pressed', String(options[name])); return button; };
		const filter = tool('filter', 'Filter', 'Ctrl+F', () => { find.hidden = !find.hidden; if (find.hidden) { find.value = ''; fill(); } else find.focus(); });
		side.append(filter, tool('copy', 'Copy to Clipboard', '', () => host.copy(entry.rows.map(row => row.text).join('\n\n'))), switchOf('sort-precedence', 'Sort Threads by Name', 'byName'), tool('link-external', 'Export to Text File', 'Alt+O', () => fail(host.run('rocketbrain.desktop.debug.export', entry.rows.map(row => row.text).join('\n\n')))),
			switchOf('collapse-all', 'Merge Identical Stacktraces', 'merge'), switchOf('type-hierarchy', 'Show in Groups', 'groups'), switchOf('server-process', 'Show Only Platform Threads', 'platform'));
		const write = () => {
			const row = shown[chosen]; text.replaceChildren(...(row?.text ?? '').split('\n').map(value => {
				const item = gitPart(document, 'div', 'rb-dbg-line'), link = debugLinks(value).find(found => found.kind === 'frame'); if (!link) { item.textContent = value || ' '; return item; }
				const part = gitPart(document, 'span', `rb-dbg-link${/^(?:javax?|jdk|sun)\./u.test(link.type ?? '') ? ' rb-dbg-library' : ''}`, value.slice(link.from, link.to)); part.addEventListener('click', () => host.link(link, run.session)); item.append(value.slice(0, link.from), part, value.slice(link.to)); return item;
			}));
		};
		const fill = () => {
			const query = find.value.trim().toLowerCase(); let rows = entry.rows.filter(row => (!options.platform || row.platform) && (!query || row.text.toLowerCase().includes(query))); if (options.merge) rows = debugMergeRows(rows); if (options.byName) rows = [...rows].sort((a, b) => a.name.localeCompare(b.name)); shown = rows;
			list.replaceChildren(...rows.map((row, index) => { const item = gitPart(document, 'div', `rb-dbg-frame rb-dbg-dump-${row.kind}`); item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(index === chosen)); item.append(gitPart(document, 'span', `rb-dbg-icon rb-dbg-icon-dump rb-dbg-icon-${row.kind}`), gitPart(document, 'span', row.kind === 'sleep' ? 'rb-dbg-faded' : '', `${row.name}${row.similar ? ` [and ${row.similar} similar]` : ''} (${row.state})`)); item.addEventListener('mousedown', () => { chosen = index; pick(); }); return item; })); write();
		};
		const pick = () => { for (const [index, item] of [...list.children].entries()) item.setAttribute('aria-selected', String(index === chosen)); (list.children[chosen] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' }); write(); };
		list.addEventListener('keydown', event => { const to = event.key === 'ArrowDown' ? chosen + 1 : event.key === 'ArrowUp' ? chosen - 1 : undefined; if (to === undefined || !shown[to]) return; event.preventDefault(); event.stopPropagation(); chosen = to; pick(); });
		box.addEventListener('keydown', event => { if (event.ctrlKey && event.key.toLowerCase() === 'f') { event.preventDefault(); event.stopPropagation(); find.hidden = false; find.focus(); } }); find.addEventListener('input', () => { chosen = 0; fill(); }); find.addEventListener('keydown', event => { if (event.key === 'Escape') { find.hidden = true; find.value = ''; fill(); list.focus(); } event.stopPropagation(); });
		left.append(find, list); left.style.width = `${options.dumps}px`; box.append(side, left, gitSash(document, true, () => left.offsetWidth, size => { options.dumps = Math.max(120, size); left.style.width = `${options.dumps}px`; }, save), text); fill(); return box;
	};

	const consoleOf = (run: DebugRun): DebugConsole => {
		if (run.console) return run.console;
		const says = createDebugConsole({ document, menu: host.menu, copy: host.copy, running: () => !run.ended,
			input: text => fail(ask(run.session, debugConsoleRequest, { action: 'input', text }).catch(() => run.session.addReplExpression(frameOf(run), text.replace(/\n$/u, '')))), endInput: () => fail(ask(run.session, debugConsoleRequest, { action: 'end' }).catch(() => undefined)),
			open: link => host.link(link, run.session), breakpoint: type => fail(host.run('rocketbrain.desktop.debug.exceptionBreakpoint', type)), scratch: text => fail(host.run('rocketbrain.editor.scratchFile', text)), search: text => fail(host.run('rocketbrain.desktop.debug.search', text)),
			compare: text => fail(host.run('rocketbrain.java.debugWindow.compare', text)), clear: () => run.session.removeReplExpressions(), softWrap: host.softWrap }, { fold: debugging, label: `Console of ${run.name}`, filters: debugFilters((run.session.configuration as { rocketbrainRunWindow?: { filters?: unknown[] } }).rocketbrainRunWindow?.filters ?? []) });
		run.console = says; let waiting = 0;
		const read = () => { waiting = 0; says.sync(run.session.getReplElements() as unknown as readonly DebugConsoleElement[]); };
		const listener = run.session.onDidChangeReplElements(() => { waiting ||= window.setTimeout(read, 16); }); run.drop.push(() => { listener.dispose(); window.clearTimeout(waiting); }); read(); return says;
	};

	// The tabs beside the buttons, and what the chosen one shows.
	const views = (run: DebugRun) => [...debugging && (options.frames || options.threads || options.variables) ? [{ id: 'frames', title: 'Threads & Variables' }] : [], ...(options.console || !debugging) && !(run.isTold && run.dumps.length) ? [{ id: 'console', title: 'Console' }] : [], ...debugSpring(run.session) ? [{ id: 'actuator', title: 'Actuator' }] : [], ...run.dumps.map(entry => ({ id: entry.id, title: entry.title, entry }))];
	const drawViews = () => {
		const run = active, list = run ? views(run) : []; if (run && !list.some(item => item.id === run.view)) run.view = list[0]?.id ?? '';
		tabs.hidden = !debugging && list.length < 2;
		tabs.replaceChildren(...list.map(item => {
			const tab = gitPart(document, 'div', `rb-dbg-tab${item.id === run!.view ? ' rb-selected' : ''}`), entry = 'entry' in item ? item.entry : undefined; tab.setAttribute('role', 'tab'); tab.tabIndex = 0; tab.setAttribute('aria-selected', String(item.id === run!.view)); tab.append(gitPart(document, 'span', '', item.title));
			if (entry) { const close = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); close.type = 'button'; close.setAttribute('aria-label', `Close ${item.title}`); close.addEventListener('click', event => { event.stopPropagation(); run!.dumps.splice(run!.dumps.indexOf(entry), 1); draw(); }); tab.append(close); }
			const open = () => { turnTo(run!, item.id); focusView(); }; tab.addEventListener('mousedown', event => { if (event.button === 0 && !(event.target as HTMLElement).closest('button')) { event.preventDefault(); open(); } });
			tab.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
			tab.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); const step = (by: number) => () => { const index = list.findIndex(each => each.id === run!.view); turnTo(run!, list[(index + by + list.length) % list.length].id); }; showMenu(tab, 'Tabs', [{ title: 'Show List of Tabs', key: 'Alt+Down', run: () => showMenu(tab, 'Tabs', list.map(each => ({ title: each.title, checked: each.id === run!.view, run: () => turnTo(run!, each.id) }))) }, '-',
				...debugging ? [{ title: 'Layout', rows: layoutRows() }, '-' as const] : [], { title: 'Select Next Tab', run: step(1) }, { title: 'Select Previous Tab', run: step(-1) }]); }); return tab;
		}));
	};
	const updateTools = () => {
		placeTools();
		const run = active, live = !!run && !run.ended, thread = run && stoppedThread(run), name = run ? ` '${run.name}'` : '';
		rerun.disabled = !run || !!run.isTold; halt.disabled = exit.disabled = !live; shot.disabled = !live || !java(); rerun.title = `Rerun${name} Ctrl+F5`; halt.title = `Stop${name} Ctrl+F2`; resume.disabled = over.disabled = into.disabled = out.disabled = !thread; pause.disabled = !live || !!thread || !threadsOf(run!).length; more.disabled = !run;
		const muted = !model.areBreakpointsActivated(); mute.setAttribute('aria-pressed', String(muted)); mute.title = 'Mute Breakpoints';
		if (starts) for (const other of ['run', 'debug'] as const) { const same = live && other === way, button = starts[other]; button.disabled = !run || other === 'debug' && !!run.httpRun; button.className = button.className.replace(/codicon-[\w-]+/u, `codicon-${same ? 'debug-rerun' : other === 'run' ? 'play' : 'debug-alt'}`); button.title = `${same ? 'Rerun' : other === 'run' ? 'Run' : 'Debug'}${name}`; button.setAttribute('aria-label', button.title); }
	};
	const draw = () => {
		if (disposed) return; if (active?.turns) active.view = active.ended ? 'console' : stoppedThread(active) ? 'frames' : active.view;
		drawViews(); updateTools(); const run = active;
		if (!run) { content.replaceChildren(gitPart(document, 'div', 'rb-dbg-empty rb-dbg-nothing', kind === 'run' ? 'Nothing has run yet' : kind === 'cover' ? 'Nothing has run with coverage yet' : service ? '' : 'Nothing has been debugged yet')); return; }
		const entry = run.dumps.find(item => item.id === run.view), part = run.view === 'console' ? run.tests?.node ?? consoleOf(run).node : run.view === 'actuator' ? (run.actuator ??= createDebugActuator(document, run.session, host)).node : entry ? dumpNode(run, entry) : (parts ??= createParts()).node;
		if (content.firstElementChild !== part || content.childElementCount !== 1) { content.replaceChildren(part); if (run.view === 'console') (run.tests ?? run.console!).shown(); }
		if (part === parts?.node) { parts!.frames(); fail(parts!.values()); } else if (debugging) (parts ??= createParts()), fail(parts.values());
	};
	const focusView = () => { if (!active) return; if (active.view === 'console') (active.tests ?? active.console)?.focus(); else if (active.view === 'frames') parts?.variables.node.focus(); };
	// Several events tell the same change, so the page is drawn once for them.
	const refresh = (values = false) => { if (!values) due = true; frame ||= window.setTimeout(() => { frame = 0; if (disposed) return; const threads = due; due = false; draw(); if (threads && active && !active.ended && debugging) void readThreads(active); }, 20); };

	const take = (run: DebugRun) => { run.kind = kind; run.touch = () => { drawTabs(); updateTools(); host.changed(); }; };
	const opened = (run: DebugRun) => { const { session } = run; take(run); run.drop.push((() => { const item = session.onDidChangeName(name => { run.name = name; drawTabs(); }); return () => item.dispose(); })()); };
	return {
		node, runs, tools: updateTools, refresh, choose: (run: DebugRun) => select(run, true),
		// Services shows the run of the row chosen in its tree.
		pick: (run: DebugRun) => { if (run !== active) select(run, false, false, false); }, start: go, remove: drop, shown: () => { if (active?.view === 'console') (active.tests ?? active.console)?.shown(); },
		clear: (run: DebugRun) => { if (run.tests) return; consoleOf(run); run.session.removeReplExpressions(); },
		// A program started the other way takes the place of the one that ended here.
		forget(session: IDebugSession) { for (const run of [...runs]) if (run.ended && sameProgram(run.session, session)) drop(run); },
		release(run: DebugRun) { const index = runs.indexOf(run); if (index < 0) return; runs.splice(index, 1); if (active === run) select(runs[Math.min(index, runs.length - 1)], false, false, false); else drawTabs(); },
		adopt(run: DebugRun) { runs.push(run); take(run); if (!views(run).some(item => item.id === run.view)) run.view = 'console'; select(run, false, false, false); },
		// A text from elsewhere has a tab beside the programs. With threads it shows their list.
		tell(session: IDebugSession, rows: DebugDumpRow[]) {
			const name = session.getLabel(), dumps = rows.length ? [{ id: 'told', title: name, rows }] : [], run: DebugRun = { session, kind, name, order: ++debugRunCount, ended: true, started: true, isTold: true, view: dumps[0]?.id ?? 'console', message: '', dumps, threads: [], frames: new Map(), info: new Map(), ticket: 0, drop: [] };
			runs.push(run); opened(run); select(run, true, true);
		},
		add(session: IDebugSession, quiet = false) {
			const name = session.getLabel(), old = runs.find(run => run.ended && !run.isTold && sameProgram(run.session, session)) ?? (service ? undefined : runs.find(run => run.ended && !run.isTold)), run: DebugRun = { session, kind, name, order: ++debugRunCount, ended: false, started: false, view: !debugging || old?.view === 'console' && !old.turns ? 'console' : 'frames', message: '', dumps: [], threads: [], frames: new Map(), info: new Map(), ticket: 0, drop: [] };
			if (runs.some(item => item.session === session)) return;
			// A run takes the tab of one that has ended.
			if (old) { for (const item of old.drop) item(); runs.splice(runs.indexOf(old), 1, run); } else runs.push(run);
			// A run configuration may keep its tool window closed, or move the focus there.
			const place = (session.configuration as { rocketbrainRunWindow?: { activate?: boolean; focus?: boolean; stdout?: boolean; stderr?: boolean } }).rocketbrainRunWindow;
			const testRun = ownRunOf(session, 'testRun'), httpRun = !debugging && host.viewer ? ownRunOf(session, 'httpRun') : undefined;
			if (httpRun) { run.httpRun = httpRun; const made = createHttpResponses(httpHost(run), httpRun, () => !run.ended); run.tests = made; run.drop.push(() => made.dispose()); }
			if (testRun) { run.testRun = testRun; run.tests = createTestRunner(testHost(run), testRun, () => !run.ended, debugging); if (debugging) { run.view = 'console'; run.turns = true; } const tests = run.tests; run.drop.push(() => tests.dispose()); }
			opened(run); select(run, !quiet && place?.activate !== false, place?.focus === true);
			// The console comes to the front with what the program writes, where the configuration or the external tool asks for it.
			if (!quiet && (place?.stdout || place?.stderr)) {
				let last: unknown;
				const listener = session.onDidChangeReplElements(() => {
					const all = session.getReplElements() as readonly { severity?: number }[], from = all.lastIndexOf(last as { severity?: number }), said = from < 0 ? all.slice(-1) : all.slice(from + 1); last = all.at(-1);
					if (!said.some(item => item.severity === 1 && place.stdout || item.severity === 3 && place.stderr) || active === run && run.view === 'console' && node.getClientRects().length) return;
					run.view = 'console'; select(run, true);
				});
				run.drop.push(() => listener.dispose());
			}
		},
		started(session: IDebugSession) {
			const run = runs.find(item => item.session === session); if (!run) { refresh(); return; } run.started = true; run.ended = session.state === 0;
			// The debugger says once where it is connected. Of what was written the end is looked at: this is asked for every piece of a program that writes much.
			if (debugging) { const listener = run.session.onDidChangeReplElements(() => { const said = run.session.getReplElements().slice(-4).map(item => String(item)).join('').match(/Connected to the target VM, [^\n]+/u)?.[0]; if (!said) return; listener.dispose(); if (!run.message) { run.message = said; refresh(true); } }); run.drop.push(() => listener.dispose()); }
			drawTabs(); refresh();
		},
		viewed: () => reread(active && !active.ended ? active : undefined),
		ended(session: IDebugSession) {
			const run = runs.find(item => item.session === session); if (!run) return; run.ended = true; run.result = undefined; run.info.clear(); run.frames.clear(); run.threads = []; run.ticket++; run.console?.ended(); if (debugging && options.unmute && !model.areBreakpointsActivated()) fail(debug.setBreakpointsActivated(true)); if (active === run) host.inline(undefined, []); drawTabs(); refresh(true); host.changed();
			// Settings > Debugger: the window goes with the last program in it.
			if (kind === 'debug' && telling.setting(debugHideSetting) === true && runs.every(item => item.ended)) host.hide?.(kind);
		},
		focused(session: IDebugSession) { const run = runs.find(item => inRun(item).includes(session)); if (run && run !== active) select(run); else refresh(); },
		// A program that goes on has no frames, and its last result is gone.
		resumed() { if (active) { if (active.paused) active.message = 'The application is running'; active.paused = false; active.result = undefined; active.info.clear(); active.frames.clear(); active.all = false; } },
		// The same commands stand in the main menu.
		act(name: 'resetFrame' | 'forceReturn' | 'throwException' | 'threadDump') { const run = active; if (!run || run.ended) return; if (name === 'threadDump') fail(dump(run)); else if (name === 'forceReturn') fail(forceReturn(run)); else if (name === 'throwException') fail(throwing(run)); else if (canReset(run)) reset(frameOf(run)); },
		tab: tabCommand, get active() { return active; }, stop: () => active ? stop(active) : undefined, rerun: () => active && !active.isTold ? again(active) : undefined,
		testChanged(id: string) { for (const run of runs) if (run.testRun === id || run.httpRun === id) run.tests?.refresh(); }, stopRun: stop,
		attach(body: HTMLElement | undefined) { if (!body || node.parentElement === body) return; body.classList.add('rb-dbg-body'); body.append(node); draw(); },
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (holder === button) { strip?.remove(); strip = holder = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-dbg-run-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', label); }
			holder = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		focus: focusView, dispose() { disposed = true; window.clearTimeout(frame); for (const run of runs) for (const item of run.drop) item(); strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN DEBUG WINDOW
