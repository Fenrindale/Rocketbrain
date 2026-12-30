import { autoTestDelays, autoTestsNow, onAutoTests } from './rocketbrainAutoTests.js';
import { createDebugConsole } from './rocketbrainDebugConsole.js';
import type { DebugConsole, DebugConsoleElement, DebugConsoleHost } from './rocketbrainDebugConsole.js';
import { gitBrowse, gitButton, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import { openRunPopup } from './rocketbrainRunWidget.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN TEST RUNNER
// The test runner of the Run tool window as IntelliJ IDEA 2026.3 shows it (orig-idea/pages-0302): its buttons stand in the row of the
// Run window, the tree of the run is on the left with the time of each node, and on the right a status line, a thin progress bar and
// the console of the chosen node. The extension keeps the results; this part asks for them and draws them. A run that is debugged has
// the same in the Console tab of the Debug window, where most of the buttons stand in a bar over the tree (docs/desktop-04980-debugged-tests.md).

export interface TestRunnerFailure { message: string; stack?: string | null; expected?: string | null; actual?: string | null }
export interface TestRunnerNode {
	id: string; parentId: string | null; kind: 'project' | 'suite' | 'test'; label: string; status: string; durationMs: number | null;
	output: string; failure: TestRunnerFailure | null; order: number; className?: string | null; methodName?: string | null;
	// The id the test engine gives; why an ignored test did not run.
	testId?: string; reason?: string | null;
}
/** `restored` is a run read from a file: Test History, or Import Tests from File…. */
export interface TestRunnerRun { id: string; title: string; restored?: boolean; state: string; startedAt: number; endedAt: number | null; runningNodeId: string | null; nodes: TestRunnerNode[]; output: string }
export interface TestRunnerPast { id: string; title: string; startedAt: number }
export interface TestRunnerOptions {
	passed: boolean; ignored: boolean; suitesFirst: boolean; sort: 'declaration' | 'alphabet' | 'duration';
	track: boolean; statistics: boolean; scrollTo: 'top' | 'bottom'; sourceAtException: boolean; singleClick: boolean; firstFailed: boolean; wallTime: boolean; nonStarted: boolean;
	left: number;
}
export const testRunnerUsual: TestRunnerOptions = { passed: true, ignored: true, suitesFirst: true, sort: 'declaration', track: true, statistics: true, scrollTo: 'top', sourceAtException: true,
	singleClick: false, firstFailed: false, wallTime: true, nonStarted: true, left: 260 };
export const testRunnerOptionsKey = 'rocketbrain.testRunner.options.v1';
export function readTestRunnerOptions(raw: string | null): TestRunnerOptions {
	let saved: Partial<Record<keyof TestRunnerOptions, unknown>> = {};
	try { saved = JSON.parse(raw ?? '{}') ?? {}; } catch { saved = {}; }
	const value = { ...testRunnerUsual };
	for (const key of Object.keys(testRunnerUsual) as (keyof TestRunnerOptions)[]) if (typeof saved[key] === typeof testRunnerUsual[key]) (value as Record<string, unknown>)[key] = saved[key];
	if (!['declaration', 'alphabet', 'duration'].includes(value.sort)) value.sort = 'declaration';
	if (!['top', 'bottom'].includes(value.scrollTo)) value.scrollTo = 'top';
	value.left = Math.min(800, Math.max(120, value.left));
	return value;
}

export interface TestRunnerHost extends Omit<DebugConsoleHost, 'running' | 'clear' | 'input' | 'endInput'> {
	// What the extension knows about a run and the earlier runs; undefined when the run is gone.
	state(id: string): Promise<{ run: TestRunnerRun | null; history: TestRunnerPast[] } | undefined>;
	act(id: string, action: 'rerunFailed' | 'run' | 'debug' | 'coverage' | 'jump' | 'difference' | 'show' | 'import' | 'export' | 'auto' | 'closed', nodeId?: string,
		settings?: { nonStarted?: boolean; sourceAtException?: boolean; on?: boolean; delay?: number; status?: boolean }): Promise<unknown>;
	// Whether the tests can run again by themselves; then the extension hears of a tab that is closed.
	readonly repeats?: boolean;
	modify(): void;
	// The run changed: its tab may get another icon.
	changed?(): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	say(error: unknown): void;
}

const testRunnerFailed = (status: string) => status === 'failed' || status === 'errored';
const testRunnerIgnored = (status: string) => status === 'skipped';
const testRunnerIcon = (status: string) => testRunnerFailed(status) ? 'error' : status === 'passed' ? 'pass' : testRunnerIgnored(status) ? 'circle-slash'
	: status === 'running' ? 'loading' : status === 'terminated' ? 'debug-stop' : 'circle-large-outline';
export const testRunnerTime = (ms: number) => ms < 1000 ? `${Math.round(ms)} ms` : ms < 60000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0).replace(/\.0$/u, '')} sec` : `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} sec`;
// The tree shows a test by its method; the menus name it as a call, as IntelliJ IDEA does (orig-idea/pages-0302/run-calc.png). A test with
// @DisplayName and each case of one with parameters or repetitions have a name of their own, which may look like a call, too: `add(1, 2)` is a
// case of `add(int, int)`.
const testRunnerTypes = /^\((?:[\p{ID_Start}_$][^\s,()'"]*(?:, ?[\p{ID_Start}_$][^\s,()'"]*)*)?\)$/u, testRunnerCase = /\[(?:test-template-invocation|dynamic-test|dynamic-container):[^\]]*\]$/u;
const testRunnerMethod = ({ kind, label, methodName, testId }: TestRunnerNode) => kind === 'test' && methodName && (label === methodName || label.startsWith(`${methodName}(`) && testRunnerTypes.test(label.slice(methodName.length)) && !testRunnerCase.test(testId ?? '')) ? methodName : undefined;
export const testRunnerRow = (node: TestRunnerNode) => testRunnerMethod(node) ?? node.label;
export const testRunnerName = (node: TestRunnerNode) => { const method = testRunnerMethod(node); return method ? `${method}()` : node.label; };
// The lines a failed test shows: the error, the expected and actual values with the link to their comparison, then the rest of its stack.
export function testRunnerFailureText(failure: TestRunnerFailure): string {
	const stack = (failure.stack ?? '').replace(/\r\n?/gu, '\n').trimEnd(), [head = failure.message, ...rest] = stack ? stack.split('\n') : [failure.message];
	if (failure.expected == null || failure.actual == null) return `${stack || failure.message}\n`;
	const name = /^([\w$.]+(?:Error|Exception|Failure|Throwable))(?::|$)/u.exec(head)?.[1] ?? 'java.lang.AssertionError';
	return `${name}: \nExpected :${failure.expected}\nActual   :${failure.actual}\n<Click to see difference>\n\n${rest.join('\n')}${rest.length ? '\n' : ''}`;
}
// Counts of what has ended, for the status line; a test that never started does not count as one that ran.
export function testRunnerCounts(nodes: readonly TestRunnerNode[]) {
	const tests = nodes.filter(node => node.kind === 'test');
	return { total: tests.length, failed: tests.filter(node => testRunnerFailed(node.status)).length, passed: tests.filter(node => node.status === 'passed').length,
		ignored: tests.filter(node => testRunnerIgnored(node.status)).length, done: tests.filter(node => !['pending', 'running'].includes(node.status)).length };
}

/** The time of an earlier run, as its row in Test History has it: the day, then hours and minutes. */
export const testHistoryTitle = (row: TestRunnerPast): string => { const at = new Date(row.startedAt), two = (value: number) => String(value).padStart(2, '0'); return `${row.title} (${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`; };

/** Export Test Results: the form, the name and the folder of the file. */
export interface TestExport { format: 'html' | 'xml' | 'custom'; template: string; file: string; folder: string; open: boolean }
export function showTestExport(host: GitDialogHost, asked: Partial<TestExport> & { name: string; folder: string }, pick: (options: { open?: string; folder?: string; title: string }) => Promise<string | undefined>): Promise<TestExport | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<TestExport>(host, { title: 'Export Test Results', width: 584, help: true }, (body, frame) => {
		const choice = (format: TestExport['format'], label: string) => { const made = gitChoice(document, 'radio', label, (asked.format ?? 'html') === format, 'rb-test-export'); made.input.addEventListener('change', () => turned()); return made; };
		const html = choice('html', 'HTML'), xml = choice('xml', 'XML'), custom = choice('custom', 'Custom, apply XSL template:');
		const template = gitInput(document, asked.template ?? '', 'XSL template'), name = gitInput(document, asked.file ?? `${asked.name}.html`, 'File name:'), folder = gitInput(document, asked.folder, 'Folder:');
		const from = gitBrowse(document, template, value => pick({ open: value, title: 'XSL Template' }), () => state()), to = gitBrowse(document, folder, value => pick({ folder: value, title: 'Folder for the Test Results' }), () => state());
		const open = gitChoice(document, 'checkbox', '', asked.open === true), words = open.row.querySelector('span')!, format = () => html.input.checked ? 'html' : xml.input.checked ? 'xml' : 'custom';
		const state = () => {
			const own = format() === 'custom', wrong = own && !template.value.trim() ? 'The path of the template is empty' : !name.value.trim() ? 'The file has no name' : /[\\/:*?"<>|]/u.test(name.value.trim()) ? 'The name of the file has a character that files can\'t have' : !folder.value.trim() ? 'The folder is empty' : undefined;
			template.disabled = !own; from.querySelector('button')!.disabled = !own; frame.accept.disabled = !!wrong; frame.say(wrong);
		};
		const turned = () => { name.value = name.value.replace(/\.(?:html|xml)$/iu, '') + (format() === 'xml' ? '.xml' : '.html'); words.textContent = format() === 'xml' ? 'Open exported file in editor' : 'Open exported file in browser'; state(); if (format() === 'custom') template.focus(); };
		const line = (...parts: HTMLElement[]) => { const made = gitPart(document, 'div', 'rb-mk-line'); made.append(...parts); return made; }, group = (title: string, ...rows: HTMLElement[]) => { const made = gitPart(document, 'div', 'rb-mk-group'); made.setAttribute('role', 'group'); made.setAttribute('aria-label', title); made.append(gitPart(document, 'div', 'rb-mk-head', title), ...rows); return made; };
		const named = (text: string, field: HTMLElement) => line(gitPart(document, 'span', 'rb-test-export-label', text), field);
		for (const field of [template, name, folder]) field.addEventListener('input', state);
		body.classList.add('rb-dv-ask', 'rb-test-export'); body.append(group('Export format', line(html.row), line(xml.row), line(custom.row, from)), group('Output', named('File name:', name), named('Folder:', to)), open.row); turned();
		return { focus: name, read: () => ({ format: format(), template: template.value.trim(), file: name.value.trim(), folder: folder.value.trim(), open: open.input.checked }) };
	});
}

/** A row of Run Recent Tests: a test that failed when it ran last, or a run with all of its tests. */
export interface RecentTest { title: string; state: 'failed' | 'passed' | 'stopped' }
export interface RecentTestAnswer { at: number; how: 'run' | 'debug' | 'jump' }
/** Run Recent Tests (orig-idea/pages-0458): Enter runs the chosen one again, with Shift it is debugged, and F4 goes to its source. */
export function showRecentTests(root: HTMLElement, rows: readonly RecentTest[]): Promise<RecentTestAnswer | undefined> {
	return new Promise(resolve => {
		const document = root.ownerDocument, name = 'Run Recent Tests';
		const jump = (event: KeyboardEvent) => {
			if (event.key !== 'F4' || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
			event.preventDefault(); event.stopPropagation();
			const at = [...popup.node.querySelectorAll('.rb-run-popup-row')].findIndex(row => row.classList.contains('rb-chosen')); if (at < 0) return;
			resolve({ at, how: 'jump' }); popup.close();
		};
		document.addEventListener('keydown', jump, true);
		const popup = openRunPopup(root, { label: name, title: name, width: 256, footer: 'Debug with Shift, navigate with F4', shift: held => held ? 'Debug Recent Tests' : name,
			entries: () => rows.length ? rows.map((row, at) => ({ title: row.title, icon: row.state === 'failed' ? 'error' : row.state === 'passed' ? 'pass' : 'circle-slash', run: shift => resolve({ at, how: shift ? 'debug' : 'run' }) })) : [{ title: 'Nothing to show' }],
			// A pressed row closes the list before it answers.
			closed: () => { document.removeEventListener('keydown', jump, true); queueMicrotask(() => resolve(undefined)); } });
	});
}

/** `debugged` is the runner of the Debug window: its row has the buttons of the debugger, so only the first ones go there. */
export function createTestRunner(host: TestRunnerHost, runId: string, live: () => boolean, debugged = false) {
	const { document } = host, options = readTestRunnerOptions(host.read(testRunnerOptionsKey)), save = () => host.write(testRunnerOptionsKey, JSON.stringify(options));
	const node = gitPart(document, 'div', 'rb-tr'), left = gitPart(document, 'div', 'rb-tr-left'), tree = gitPart(document, 'div', 'rb-tr-tree'), right = gitPart(document, 'div', 'rb-tr-right');
	const status = gitPart(document, 'div', 'rb-tr-status'), progress = gitPart(document, 'div', 'rb-tr-progress'), bar = gitPart(document, 'div', 'rb-tr-progress-done');
	tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Test Results'); tree.tabIndex = 0; status.setAttribute('role', 'status');
	progress.append(bar); left.append(tree); left.style.width = `${options.left}px`;
	let run: TestRunnerRun | null = null, history: TestRunnerPast[] = [], chosen = '', shown = '', asking = false, again = false, disposed = false, finished = false;
	// The program of a debugged run can end before its last result is told, and a run over several projects has one after the other.
	const busy = () => live() || run?.state === 'running';
	const closed = new Set<string>(), fail = (task: Promise<unknown> | void) => { void Promise.resolve(task).catch(error => host.say(error)); };
	// The console of a suite shows the failures of all its tests, so a link to a comparison belongs to the test whose text it stands in.
	let compared: string[] = [];
	const says: DebugConsole = createDebugConsole({ ...host, running: () => false, clear: () => says.sync([]), open: (link, after = 0) => {
		if (link.kind !== 'difference') { host.open(link); return; }
		const id = compared.at(-1 - after); if (id) fail(host.act(runId, 'difference', id));
	} }, { fold: false, label: 'Test Output' });
	right.append(status, progress, says.node);
	node.append(left, gitSash(document, true, () => left.offsetWidth, size => { options.left = Math.max(120, size); left.style.width = `${options.left}px`; }, save), right);

	const byId = () => new Map((run?.nodes ?? []).map(item => [item.id, item]));
	// The rows of the test engines (JUnit Jupiter, JUnit Vintage) are not shown; what they hold stands under the project.
	const engine = (item: TestRunnerNode | undefined) => !!item && item.kind === 'suite' && /^\[engine:[^\]/]+\]$/u.test(item.testId ?? '');
	const projects = () => (run?.nodes ?? []).filter(item => item.kind === 'project');
	// One project is shown by what ran, as IntelliJ IDEA names the root: the package, the class of a class or a method, or
	// <default package> for all the tests of a project.
	// A nested class stands in its outer one, which is the root then.
	const rootName = () => { const title = run?.title ?? ''; return /^All in [^\s]/u.test(title) ? '<default package>' : /^(.+) in [^\s].*$/u.exec(title)?.[1] ?? /^([\p{L}\p{N}_]+)(?:\$[\p{L}\p{N}_$]+)?(?:\.[\p{L}\p{N}_$]+)?$/u.exec(title)?.[1] ?? title; };
	const rowName = (item: TestRunnerNode) => item.kind === 'project' && projects().length === 1 && run?.title ? rootName() : testRunnerRow(item);
	const childrenOf = () => {
		const map = new Map<string, TestRunnerNode[]>(), known = byId();
		for (const item of run?.nodes ?? []) {
			if (engine(item)) continue;
			let parent = item.parentId;
			while (parent && engine(known.get(parent))) parent = known.get(parent)!.parentId;
			if (parent && known.has(parent)) { const list = map.get(parent) ?? []; list.push(item); map.set(parent, list); }
		}
		// TestNG runs each test as cases of it; a test with one case is one row.
		const alone = (item: TestRunnerNode) => { const below = item.methodName ? map.get(item.id) ?? [] : [], [one] = below; return below.length === 1 && /^ \[case \d+\]$/u.test(one.label.slice(item.label.length)) && one.label.startsWith(item.label) ? { ...one, label: item.label, order: item.order } : item; };
		for (const [id, list] of map) map.set(id, list.map(alone));
		// A run of one class or one of its tests shows the class as the root, not again under it.
		const [root] = projects(), under = root && projects().length === 1 ? map.get(root.id) ?? [] : [];
		if (under.length === 1 && under[0].kind === 'suite' && under[0].label === rowName(root)) { map.set(root.id, map.get(under[0].id) ?? []); map.delete(under[0].id); }
		return map;
	};
	// A suite takes the time of its tests, or the time from its first start to its last end with wall time.
	const duration = (item: TestRunnerNode, children: Map<string, TestRunnerNode[]>): number | null => {
		const below = children.get(item.id) ?? [];
		if (!below.length) return item.durationMs;
		const times = below.map(child => duration(child, children)).filter((value): value is number => value !== null);
		if (!times.length) return item.durationMs;
		return options.wallTime && item.kind === 'project' && run?.endedAt ? Math.max(times.reduce((sum, value) => sum + value, 0), run.endedAt - run.startedAt) : times.reduce((sum, value) => sum + value, 0);
	};
	const visible = (item: TestRunnerNode, children: Map<string, TestRunnerNode[]>): boolean => {
		const below = children.get(item.id) ?? [];
		if (below.length) return item.kind === 'project' || below.some(child => visible(child, children));
		return !(item.status === 'passed' && !options.passed) && !(testRunnerIgnored(item.status) && !options.ignored);
	};
	const ordered = (list: TestRunnerNode[], children: Map<string, TestRunnerNode[]>) => [...list].sort((a, b) => {
		if (options.suitesFirst) { const suite = (item: TestRunnerNode) => (children.get(item.id)?.length ?? 0) > 0 ? 0 : 1; if (suite(a) !== suite(b)) return suite(a) - suite(b); }
		if (options.sort === 'alphabet') return rowName(a).localeCompare(rowName(b));
		if (options.sort === 'duration') return (duration(b, children) ?? -1) - (duration(a, children) ?? -1);
		return a.order - b.order;
	});
	// The rows in the order they stand, with their depth.
	const rows = () => {
		const children = childrenOf(), out: { item: TestRunnerNode; depth: number; open: boolean; leaf: boolean }[] = [];
		const known = byId(), roots = (run?.nodes ?? []).filter(item => !engine(item) && (!item.parentId || !known.has(item.parentId)));
		// One project shows as the root; several stand under a root of the run.
		const walk = (item: TestRunnerNode, depth: number) => {
			if (!visible(item, children)) return;
			const below = ordered((children.get(item.id) ?? []).filter(child => visible(child, children)), children), open = !closed.has(item.id);
			out.push({ item, depth, open, leaf: !below.length });
			if (open) for (const child of below) walk(child, depth + 1);
		};
		for (const root of ordered(roots, children)) walk(root, 0);
		return { out, children };
	};
	const select = (id: string, reveal = true) => { chosen = id; draw(); if (reveal) tree.querySelector<HTMLElement>('.rb-tr-row.rb-selected')?.scrollIntoView?.({ block: 'nearest' }); };
	// What the console shows for a node: its own output, reason and failure, and then those of everything under it. Nothing chosen is the run.
	const piece = (id: string, value: string, severity = 0): DebugConsoleElement => ({ getId: () => `${id}:${value.length}`, value, severity, toString: () => value });
	const textOf = (item: TestRunnerNode | undefined, children: Map<string, TestRunnerNode[]>): DebugConsoleElement[] => {
		if (!run) return [];
		if (!item) { const all = run.nodes.filter(each => each.kind === 'project').flatMap(each => textOf(each, children)); return all.length || !run.output ? all : [piece('run', run.output)]; }
		const own = [...item.output ? [piece(`${item.id}:out`, item.output)] : [], ...item.reason ? [piece(`${item.id}:reason`, `${item.reason}\n`)] : [],
			...item.failure ? [piece(`${item.id}:failure`, testRunnerFailureText(item.failure), 3)] : []];
		return item.kind === 'test' ? own : [...own, ...(children.get(item.id) ?? []).flatMap(child => textOf(child, children))];
	};
	const show = (item: TestRunnerNode | undefined, children: Map<string, TestRunnerNode[]>) => {
		const elements = textOf(item, children), key = `${item?.id ?? ''}\u0000${elements.map(each => each.getId()).join('|')}`;
		if (key === shown) return; const moved = !shown.startsWith(`${item?.id ?? ''}\u0000`); shown = key;
		if (moved) says.sync([]);
		says.sync(elements);
		compared = elements.flatMap(each => (each.value ?? '').match(/^<Click to see difference>$/gmu)?.map(() => each.getId().replace(/:(?:out|reason|failure):\d+$/u, '')) ?? []);
		if (moved) { const box = says.node.querySelector<HTMLElement>('.rb-dbg-scroll'); if (box) box.scrollTop = options.scrollTo === 'bottom' ? box.scrollHeight : 0; }
	};
	const drawStatus = () => {
		const counts = testRunnerCounts(run?.nodes ?? []), time = run ? (run.endedAt ?? Date.now()) - run.startedAt : 0, red = counts.failed > 0, part = (text: string, className = '') => gitPart(document, 'span', className, text);
		const parts: HTMLElement[] = [gitPart(document, 'span', `rb-tr-status-icon codicon codicon-${!run ? 'circle-large-outline' : red ? 'error' : run.state === 'running' ? 'loading' : counts.total && counts.passed + counts.ignored === counts.total ? 'pass' : 'circle-slash'}`)];
		if (!run) parts.push(part('Nothing has run yet'));
		else if (red) { parts.push(part(`${counts.failed} ${counts.failed === 1 ? 'test' : 'tests'} failed`, 'rb-tr-red')); if (counts.passed) parts.push(part(`, ${counts.passed} passed`)); if (counts.ignored) parts.push(part(', '), part(`${counts.ignored} ignored`, 'rb-tr-yellow')); }
		else if (counts.passed || counts.ignored) { parts.push(part(`${counts.passed} ${counts.passed === 1 ? 'test' : 'tests'} passed`)); if (counts.ignored) parts.push(part(', '), part(`${counts.ignored} ignored`, 'rb-tr-yellow')); }
		else parts.push(part(run.state === 'running' ? 'Running tests…' : 'No tests were run'));
		if (run && !run.restored) parts.push(part(`${counts.total} ${counts.total === 1 ? 'test' : 'tests'} total, ${testRunnerTime(time)}`, 'rb-tr-gray'));
		status.replaceChildren(...parts);
		bar.style.width = `${counts.total ? Math.round(counts.done * 100 / counts.total) : run && run.state !== 'running' ? 100 : 0}%`;
		progress.classList.toggle('rb-tr-progress-red', red); progress.hidden = !run;
	};
	const draw = () => {
		if (disposed) return;
		const { out, children } = rows();
		if (run && !out.some(row => row.item.id === chosen)) chosen = out[0]?.item.id ?? '';
		tree.replaceChildren(...out.map(({ item, depth, open, leaf }) => {
			const row = gitPart(document, 'div', `rb-tr-row${item.id === chosen ? ' rb-selected' : ''}`), time = duration(item, children);
			row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1)); row.setAttribute('aria-selected', String(item.id === chosen)); if (!leaf) row.setAttribute('aria-expanded', String(open));
			row.style.paddingLeft = `${4 + depth * 18}px`; row.dataset.id = item.id;
			const twist = gitPart(document, 'span', `rb-tr-twist codicon ${leaf ? '' : open ? 'codicon-chevron-down' : 'codicon-chevron-right'}`);
			twist.addEventListener('mousedown', event => { if (leaf) return; event.preventDefault(); event.stopPropagation(); if (open) closed.add(item.id); else closed.delete(item.id); draw(); });
			row.append(twist, gitPart(document, 'span', `rb-tr-icon codicon codicon-${testRunnerIcon(item.status)} rb-tr-${item.status}`), gitPart(document, 'span', 'rb-tr-name', rowName(item)));
			if (options.statistics && time !== null && !['pending', 'running'].includes(item.status)) row.append(gitPart(document, 'span', 'rb-tr-time', testRunnerTime(time)));
			row.addEventListener('mousedown', event => { if (event.button > 2) return; tree.focus(); select(item.id, false); if (event.button === 0 && options.singleClick && item.kind === 'test') fail(host.act(runId, 'jump', item.id, { sourceAtException: options.sourceAtException })); });
			row.addEventListener('dblclick', () => { if (leaf) fail(host.act(runId, 'jump', item.id, { sourceAtException: options.sourceAtException })); else { if (open) closed.add(item.id); else closed.delete(item.id); draw(); } });
			row.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); select(item.id, false); host.menu({ x: event.clientX, y: event.clientY }, 'Test', rowMenu(item)); });
			return row;
		}));
		drawStatus(); show(byId().get(chosen), children);
	};
	const chosenNode = () => byId().get(chosen);
	const differs = (item: TestRunnerNode | undefined) => !!item?.failure && item.failure.expected != null && item.failure.actual != null;
	const rowMenu = (item: TestRunnerNode): RecordedMenuEntry[] => {
		const name = testRunnerName(item), idle = !busy();
		return [{ title: 'View assertEquals Difference', key: 'Ctrl+D', ...differs(item) ? { run: () => fail(host.act(runId, 'difference', item.id)) } : {} }, '-',
			{ title: `Run '${name}'`, key: 'Ctrl+Shift+F10', ...idle ? { run: () => fail(host.act(runId, 'run', item.id)) } : {} },
			{ title: `Debug '${name}'`, ...idle ? { run: () => fail(host.act(runId, 'debug', item.id)) } : {} },
			{ title: 'More Run/Debug', rows: [{ title: `Run '${name}' with Coverage`, ...idle ? { run: () => fail(host.act(runId, 'coverage', item.id)) } : {} }, { title: 'Modify Run Configuration…' }] }, '-',
			{ title: 'Jump to Source', key: 'F4', run: () => fail(host.act(runId, 'jump', item.id, { sourceAtException: options.sourceAtException })) }];
	};
	// The failed tests in the order of the tree, for Previous and Next Failed Test.
	const failedRows = () => rows().out.filter(row => row.item.kind === 'test' && testRunnerFailed(row.item.status)).map(row => row.item.id);
	const stepFailed = (by: number) => { const list = failedRows(); if (!list.length) return; const at = list.indexOf(chosen); select(list[at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length]); };
	const expandAll = (open: boolean) => { closed.clear(); if (!open) for (const item of run?.nodes ?? []) if (item.kind !== 'test') closed.add(item.id); draw(); };
	tree.addEventListener('keydown', event => {
		const { out } = rows(), at = out.findIndex(row => row.item.id === chosen), row = out[at];
		const go = (index: number) => { if (out[index]) select(out[index].item.id); };
		if (event.ctrlKey && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); stepFailed(event.key === 'ArrowUp' ? -1 : 1); return; }
		if (event.ctrlKey && (event.key === '+' || event.key === '-') && event.code.startsWith('Numpad')) { event.preventDefault(); expandAll(event.key === '+'); return; }
		if (event.ctrlKey && event.key.toLowerCase() === 'd') { event.preventDefault(); if (differs(row?.item)) fail(host.act(runId, 'difference', row!.item.id)); return; }
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		if (event.key === 'ArrowDown') { event.preventDefault(); go(at + 1); }
		else if (event.key === 'ArrowUp') { event.preventDefault(); go(Math.max(0, at - 1)); }
		else if (event.key === 'Home') { event.preventDefault(); go(0); }
		else if (event.key === 'End') { event.preventDefault(); go(out.length - 1); }
		else if (event.key === 'ArrowRight' && row && !row.leaf) { event.preventDefault(); if (!row.open) { closed.delete(row.item.id); draw(); } else go(at + 1); }
		else if (event.key === 'ArrowLeft' && row) { event.preventDefault(); if (!row.leaf && row.open) { closed.add(row.item.id); draw(); } else { const parent = out.findLastIndex((each, index) => index < at && each.depth < row.depth); if (parent >= 0) go(parent); } }
		else if (event.key === 'F4' || event.key === 'Enter') { event.preventDefault(); if (row) fail(host.act(runId, 'jump', row.item.id, { sourceAtException: options.sourceAtException })); }
	});

	// The extension tells of a change; the state is asked for again, one request at a time.
	const refresh = () => {
		if (disposed) return; if (asking) { again = true; return; } asking = true;
		void host.state(runId).then(answer => {
			if (disposed || !answer) return;
			const before = run?.state; run = answer.run; history = answer.history;
			if (run && options.track && run.state === 'running' && run.runningNodeId) chosen = run.runningNodeId;
			if (run && before === 'running' && run.state !== 'running' && !finished) { finished = true; if (options.firstFailed) { const list = failedRows(); if (list.length) chosen = list[0]; } }
			if (run && run.state !== 'running') finished = true;
			draw(); tools(); host.changed?.();
		}).catch(error => host.say(error)).finally(() => { asking = false; if (again) { again = false; refresh(); } });
	};

	// The buttons the runner adds to the row of the Run window, in the IntelliJ IDEA order.
	const button = (icon: string, title: string, run: (button: HTMLButtonElement) => void) => { const made = gitButton(document, icon, title, run, 'rb-dbg-button rb-tr-tool'); return made; };
	const check = (made: HTMLButtonElement, on: boolean) => { made.setAttribute('aria-pressed', String(on)); made.classList.toggle('rb-pressed', on); };
	const flip = (name: 'passed' | 'ignored') => () => { options[name] = !options[name]; save(); tools(); draw(); };
	const showMenu = (at: HTMLElement, name: string, entries: RecordedMenuEntry[]) => { const box = at.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, name, entries); };
	const setting = (name: 'track' | 'statistics' | 'sourceAtException' | 'singleClick' | 'firstFailed' | 'wallTime' | 'nonStarted') => ({ checked: options[name], run: () => { options[name] = !options[name]; save(); draw(); } });
	const isAuto = () => autoTestsNow().runs.includes(runId);
	const rerunFailed = button('debug-rerun', 'Rerun Failed Tests', () => fail(host.act(runId, 'rerunFailed', undefined, { nonStarted: options.nonStarted }))), auto = button('sync', 'Rerun Automatically', () => fail(host.act(runId, 'auto', undefined, { on: !isAuto() })));
	const passed = button('check', 'Show Passed', flip('passed')), ignored = button('circle-slash', 'Show Ignored', flip('ignored'));
	const sorting = button('list-ordered', 'Sorting Options', made => showMenu(made, 'Sorting Options', [
		{ title: 'Suites Always on Top', checked: options.suitesFirst, run: () => { options.suitesFirst = !options.suitesFirst; save(); draw(); } },
		...([['alphabet', 'Sort Alphabetically'], ['declaration', 'Sort By Declaration Order'], ['duration', 'Sort By Duration']] as const).map(([value, title]) => ({ title, checked: options.sort === value, run: () => { options.sort = value; save(); draw(); } }))]));
	const scroll = button('target', 'Scroll to Running Test', () => { if (run?.runningNodeId) select(run.runningNodeId); });
	const importing = button('arrow-down', 'Import Tests from File…', () => fail(host.act(runId, 'import'))), past = button('history', 'Test History', made => showMenu(made, 'Test History',
		history.filter(item => item.id !== runId).length ? history.filter(item => item.id !== runId).map(item => ({ title: testHistoryTitle(item), run: () => fail(host.act(item.id, 'show')) })) : [{ title: 'Nothing here' }]));
	auto.disabled = !host.repeats;
	const line = () => gitPart(document, 'span', 'rb-dbg-line-between');
	const before = [rerunFailed, auto], others = [passed, ignored, line(), sorting, scroll, line(), importing, past], after = debugged ? [] : [line(), ...others, line()];
	if (debugged) { const head = gitPart(document, 'div', 'rb-dbg-head rb-tr-head'); head.setAttribute('role', 'toolbar'); head.setAttribute('aria-label', 'Test Results'); head.append(...others); left.prepend(head); }
	const tools = () => {
		const counts = testRunnerCounts(run?.nodes ?? []);
		auto.hidden = !!run?.restored; rerunFailed.disabled = busy() || !counts.failed; scroll.disabled = !busy() || !run?.runningNodeId; check(passed, options.passed); check(ignored, options.ignored); check(auto, isAuto());
	};
	// The More menu of the Run window for a test run.
	const moreRows = (modify: RecordedMenuEntry): RecordedMenuEntry[] => [{ title: 'Expand All', key: 'Ctrl+NumPad +', run: () => expandAll(true) }, { title: 'Collapse All', key: 'Ctrl+NumPad -', run: () => expandAll(false) }, '-',
		{ title: 'Previous Failed Test', key: 'Ctrl+Alt+Up', run: () => stepFailed(-1) }, { title: 'Next Failed Test', key: 'Ctrl+Alt+Down', run: () => stepFailed(1) }, { title: 'Export Test Results…', ...run && run.state !== 'running' ? { run: () => fail(host.act(runId, 'export')) } : {} }, '-',
		{ title: 'Test Runner Settings', rows: [{ title: 'Track Running Test', ...setting('track') }, { title: 'Show Inline Statistics', ...setting('statistics') }, '-',
			{ title: 'Scroll To', rows: [{ title: 'Stack Trace', checked: false }, '-', ...(['top', 'bottom'] as const).map(value => ({ title: value === 'top' ? 'Top' : 'Bottom', checked: options.scrollTo === value, run: () => { options.scrollTo = value; save(); } }))] },
			{ title: 'Open Source at Exception', ...setting('sourceAtException') }, { title: 'Navigate with Single Click', ...setting('singleClick') },
			{ title: 'Set Auto-Test Delay', rows: autoTestDelays.map(value => ({ title: `${value}s`, checked: value === autoTestsNow().delay, run: () => fail(host.act(runId, 'auto', undefined, { delay: value })) })) },
			{ title: 'Show Auto-Test Status in the Editor', checked: autoTestsNow().status, run: () => fail(host.act(runId, 'auto', undefined, { status: !autoTestsNow().status })) }, '-',
			{ title: 'Select First Failed Test When Finished', ...setting('firstFailed') }, '-', { title: 'Use Wall Time', ...setting('wallTime') }, '-',
			{ title: 'Include Non-Started Tests in Rerun Failed', ...setting('nonStarted') }] }, ...run?.restored ? [] : [modify]];
	const drop = onAutoTests(() => { if (!disposed) tools(); });
	refresh(); tools();
	return {
		node, before, after, moreRows, refresh, tools, options,
		get chosen() { return chosenNode(); },
		/** A run read from a file has no program: no threads to look at, nothing to leave. */
		get restored() { return !!run?.restored; },
		// The icon of the tab once the run has ended: passed, or failed.
		get result() { return !run || run.state === 'running' ? undefined : testRunnerCounts(run.nodes).failed || run.state === 'errored' ? 'error' : 'pass'; },
		focus() { tree.focus(); },
		shown() { says.shown(); },
		dispose() { disposed = true; drop(); if (host.repeats) void Promise.resolve(host.act(runId, 'closed')).catch(() => undefined); node.remove(); for (const item of [...before, ...after]) item.remove(); },
	};
}
export type TestRunner = ReturnType<typeof createTestRunner>;
// END ROCKETBRAIN TEST RUNNER
