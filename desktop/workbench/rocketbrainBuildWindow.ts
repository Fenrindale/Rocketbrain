import { createGitTree, createTabAim, gitButton, gitCount, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { findSplitter } from './rocketbrainFindWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import { consoleFoldText, consoleFolding, createConsoleFolder } from './rocketbrainConsoleFolds.js';
import type { ConsoleFold } from './rocketbrainConsoleFolds.js';

// BEGIN ROCKETBRAIN BUILD WINDOW
// The Build tool window as IntelliJ IDEA 2026.3 shows it (docs/desktop-03170-build-window.md): the problems of a build by their
// files at the left, the text of the chosen row at the right. src/java/build-window.js runs the builds and tells them here.

// details: all that the build tool wrote of it. Without them it is a sentence of the Java engine.
export interface BuildProblem { severity: 'error' | 'warning'; text: string; line: number; column: number; details?: string }
export interface BuildFile { uri: string; name: string; folder: string; problems: BuildProblem[]; step?: string }
// A task of a Gradle build (docs/desktop-05650-gradle-build-tree.md), and why one failed where no line of a file is to blame.
export interface BuildStep { id: string; path: string; state: 'done' | 'upToDate' | 'noSource' | 'skipped' | 'fromCache' | 'failed'; time?: number }
export interface BuildReason { step?: string; text: string; details: string }
interface BuildLine { text: string; bold?: boolean }
type BuildState = 'running' | 'succeeded' | 'errors' | 'failed' | 'cancelled';
export type BuildEvent =
	{ type: 'start'; id: number; title: string; kind: 'build' | 'rebuild'; started: number; steps?: boolean } |
	{ type: 'steps'; id: number; steps: BuildStep[] } |
	{ type: 'write'; id: number; lines: BuildLine[] } |
	{ type: 'end'; id: number; state: Exclude<BuildState, 'running'>; ended: number; files: BuildFile[]; steps?: BuildStep[]; reasons?: BuildReason[]; failure?: string; log?: boolean; upToDate?: boolean; showError?: boolean; notify?: boolean; quiet?: boolean };
interface Build { id: number; title: string; kind: 'build' | 'rebuild'; state: BuildState; started: number; ended: number; lines: BuildLine[]; files: BuildFile[]; steps?: BuildStep[]; reasons?: BuildReason[]; failure?: string; log?: boolean; upToDate: boolean }
export interface BuildWorkbench {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	pane(): HTMLElement | undefined;
	// The button of the window was not on the bar before its first build.
	used(): void; changed(): void;
	// Into Notifications, without a balloon.
	note(severity: 1 | 2 | 3, message: string): void;
	say(error: unknown): void;
	open(place: { uri: string; line: number; column: number }, keep: boolean): Promise<unknown>;
	// Without the focus after a build that found errors.
	show(focus: boolean): Promise<unknown>; hide(): void; settings(): void;
	read(key: string): string | null; write(key: string, value: string): void;
}

const storageKey = 'rocketbrain.workbench.buildWindow.v1', mostLines = 20000;
export const buildTime = (ms: number): string => {
	const seconds = Math.floor(ms / 1000), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
	if (hours) return `${hours} hr, ${minutes % 60} min`; if (minutes) return `${minutes} min, ${seconds % 60} sec`;
	return seconds ? `${seconds} sec, ${ms % 1000} ms` : `${ms} ms`;
};
const runningTime = (ms: number) => ms < 60000 ? `${Math.floor(ms / 1000)} sec` : buildTime(Math.floor(ms / 1000) * 1000);
export function buildMoment(time: number, locale?: string): string {
	const date = new Date(time), two = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date)}`;
}
export function buildCounts(files: readonly BuildFile[], join = ', ', reasons = 0): string {
	const all = files.flatMap(file => file.problems), found = all.filter(problem => problem.severity === 'error').length, errors = found + reasons, warnings = all.length - found;
	return [errors ? gitCount(errors, 'error') : '', warnings ? gitCount(warnings, 'warning') : ''].filter(Boolean).join(join);
}
// The sentence that ends the log, and stands in Notifications.
export function buildSummary(build: Pick<Build, 'state' | 'files' | 'started' | 'ended' | 'failure' | 'reasons'>): string {
	const counts = buildCounts(build.files, ' and ', build.reasons?.length), time = buildTime(build.ended - build.started);
	if (build.state === 'cancelled') return `Build cancelled after ${time}`;
	if (build.state === 'succeeded') return `Build completed successfully${counts ? ` with ${counts}` : ''} in ${time}`;
	return counts ? `Build completed with ${counts} in ${time}` : `Build failed in ${time}`;
}
const firstLine = (text: string) => text.split('\n', 1)[0];
const fileKey = (file: BuildFile) => `file\0${file.uri}${file.step ? `\0${file.step}` : ''}`, problemKey = (file: BuildFile, index: number) => `${fileKey(file)}\0${index}`;
const reasonKey = (index: number) => `reason\0${index}`;
/** What a task wrote, out of the text of its build. */
export function stepText(lines: readonly { text: string }[], path: string): string[] {
	const own: string[] = []; let isOwn = false;
	for (const { text } of lines) {
		const head = /^> Task (:\S+)/u.exec(text);
		if (head) isOwn = head[1] === path; else if (/^(?:FAILURE: |BUILD (?:SUCCESSFUL|FAILED)\b|\[Incubating\] |Deprecated Gradle features|\d+ actionable tasks?:|> Configure project )/u.test(text)) isOwn = false;
		if (isOwn) own.push(text);
	}
	while (own.length && !own.at(-1)!.trim()) own.pop();
	return own;
}

export function buildRows(build: Build, view: { warnings: boolean; passed?: boolean }, now: number, locale?: string): GitTreeRow[] {
	const { state, steps, reasons = [] } = build, work = build.kind === 'rebuild' ? 'rebuild' : 'build', counts = buildCounts(build.files, ', ', reasons.length), warned = state === 'succeeded' && build.files.length > 0;
	const word = steps ? { running: 'running…', succeeded: 'successful', errors: 'failed', failed: 'failed', cancelled: 'cancelled' }[state] : { running: 'running…', succeeded: `${work} finished`, errors: `${work} failed`, failed: `${work} failed`, cancelled: `${work} cancelled` }[state];
	const title = steps ? `${build.kind === 'rebuild' ? 'Rebuild' : 'Build'} ${build.title}` : build.title;
	const [icon, color] = state === 'running' ? ['loading codicon-modifier-spin', undefined] : state === 'cancelled' ? ['circle-slash', undefined] : state !== 'succeeded' ? ['error', 'var(--vscode-editorError-foreground)']
		: warned ? ['warning', 'var(--vscode-editorWarning-foreground)'] : ['check', 'var(--vscode-testing-iconPassed, #5fad65)'];
	const fileRows = (own: readonly BuildFile[]): GitTreeRow[] => own.flatMap(file => {
		const rows = file.problems.map((problem, index): GitTreeRow => ({ key: problemKey(file, index), text: firstLine(problem.text), detail: `:${problem.line}`, data: { file, problem },
			...problem.severity === 'error' ? { icon: 'error', color: 'var(--vscode-editorError-foreground)' } : { icon: 'warning', color: 'var(--vscode-editorWarning-foreground)' } }))
			.filter((_, index) => view.warnings || file.problems[index].severity === 'error');
		return rows.length ? [{ key: fileKey(file), text: file.name, file: file.name, detail: [file.folder, buildCounts([{ ...file, problems: file.problems.filter(problem => view.warnings || problem.severity === 'error') }])].filter(Boolean).join(' '), rows, data: { file } }] : [];
	});
	const reasonRows = (step?: string): GitTreeRow[] => reasons.flatMap((reason, index): GitTreeRow[] => reason.step === step ? [{ key: reasonKey(index), text: firstLine(reason.text), icon: 'error', color: 'var(--vscode-editorError-foreground)', data: { failure: reason.details } }] : []);
	// A task is a row with what was found in it below. Those without anything are the successful steps of the filter.
	const stepRows = (steps ?? []).flatMap((step): GitTreeRow[] => {
		const own = build.files.filter(file => file.step === step.id), why = reasonRows(step.id), rows = [...why, ...fileRows(own)], isBad = step.state === 'failed' || why.length > 0 || own.some(file => file.problems.some(problem => problem.severity === 'error'));
		if (!rows.length && !isBad && view.passed === false) return [];
		const [icon, color] = isBad ? ['error', 'var(--vscode-editorError-foreground)'] : rows.length ? ['warning', 'var(--vscode-editorWarning-foreground)'] : ['noSource', 'skipped'].includes(step.state) ? ['circle-slash', undefined] : ['check', 'var(--vscode-testing-iconPassed, #5fad65)'];
		return [{ key: `step\0${step.id}`, text: step.path, detail: [step.state === 'upToDate' ? 'UP-TO-DATE' : step.state === 'fromCache' ? 'FROM-CACHE' : '', rows.length ? buildCounts(own, ', ', why.length) : ''].filter(Boolean).join(' '), right: step.time ? buildTime(step.time) : undefined, icon, color, rows: rows.length ? rows : undefined, data: { step } }];
	});
	const files = [...reasonRows(), ...fileRows(build.files.filter(file => !file.step)), ...stepRows];
	if (build.failure) files.unshift({ key: 'failure', text: firstLine(build.failure), icon: 'error', color: 'var(--vscode-editorError-foreground)', data: { failure: build.failure, log: build.log === true } });
	return [{ key: 'root', text: build.title, pieces: [{ text: `${title}:`, className: 'rb-bw-title' }, { text: ` ${word}` }], icon, color, rows: files.length ? files : undefined,
		detail: state === 'running' ? undefined : `${build.upToDate ? 'UP-TO-DATE at' : 'At'} ${buildMoment(build.ended, locale)}${counts ? ` with ${counts}` : ''}`,
		right: state === 'running' ? runningTime(now - build.started) : buildTime(build.ended - build.started) }];
}

export function createBuildWindow(host: BuildWorkbench) {
	const document = host.root.ownerDocument, view = document.defaultView!, node = gitPart(document, 'div', 'rb-gitw rb-bw show-file-icons'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'The builds of the project appear here.');
	const saved = (() => { try { const value = JSON.parse(host.read(storageKey) ?? '{}'); return value && typeof value === 'object' ? value as Record<string, unknown> : {}; } catch { return {}; } })();
	const options = { warnings: saved.warnings !== false, passed: saved.passed !== false, wrap: saved.wrap === true, end: saved.end !== false, share: typeof saved.share === 'number' && saved.share > .1 && saved.share < .9 ? saved.share : .33 };
	const save = () => host.write(storageKey, JSON.stringify(options)), aim = createTabAim<Tab>(document);
	interface Tab { build: Build; pinned: boolean; closed: Set<string>; picked: string }
	let tabs: Tab[] = [], active: Tab | undefined, rows: GitTreeRow[] = [], strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, clock = 0, shownText = '';
	const running = () => tabs.some(tab => tab.build.state === 'running');

	const inner = (list: readonly GitTreeRow[]): GitTreeRow[] => list.flatMap(row => [row, ...inner(row.rows ?? [])]), isProblem = (row: GitTreeRow) => (row.data as { problem?: BuildProblem } | undefined)?.problem !== undefined, problems = () => inner(rows).filter(isProblem);
	// Nothing is asked, and the build that is shown stays as it is: the next one leaves the file out.
	const exclude = (from: 'Compile' | 'Validation', row: GitTreeRow | undefined): RecordedMenuEntry => { const uri = (row?.data as { file?: BuildFile } | undefined)?.file?.uri; return { title: `Exclude from ${from}`, ...uri?.startsWith('file:') ? { run: () => void host.run('rocketbrain.java.compiler.build', { action: 'exclude', from: from.toLowerCase(), uri }).catch(host.say) } : {} }; };
	const place = (row: GitTreeRow | undefined) => { const data = row?.data as { file?: BuildFile; problem?: BuildProblem } | undefined, problem = data?.problem ?? data?.file?.problems[0]; return data?.file && problem ? { uri: data.file.uri, line: problem.line, column: problem.column } : undefined; };
	// The reason of a build that the engine could not finish stands in the log of the Java part.
	const openLog = () => void host.run('rocketbrain.java.build.log').catch(host.say), hasLog = (row: GitTreeRow | undefined) => (row?.data as { log?: boolean } | undefined)?.log === true;
	const jump = (keep = false) => { const [row] = tree.picked(), at = place(row); if (at) void host.open(at, keep).catch(host.say); else if (hasLog(row)) openLog(); };
	const pick = (key: string) => { for (const row of inner(rows)) if (row.rows && inner(row.rows).some(item => item.key === key)) { active?.closed.delete(row.key); closed.delete(row.key); } tree.show(rows); tree.select(key); };
	const step = (by: 1 | -1) => {
		const all = inner(rows), [row] = tree.picked(), at = row?.key === 'root' ? -1 : all.findIndex(item => item.key === row?.key);
		let to = (at < 0 && by < 0 ? all.length : at) + by; while (all[to] && !isProblem(all[to])) to += by; if (all[to]) { pick(all[to].key); jump(true); }
	};
	const rerun = () => void host.run('rocketbrain.java.build.rerun').catch(host.say), stop = () => void host.run('rocketbrain.java.build.stop').catch(host.say);
	const toggle = (name: 'warnings' | 'passed') => { options[name] = !options[name]; save(); draw(); };
	const filters = (): RecordedMenuEntry[] => [{ title: 'Show Warnings', checked: options.warnings, run: () => toggle('warnings') }, { title: 'Show Successful Steps', checked: options.passed, run: () => toggle('passed') }];
	const entries = (row: GitTreeRow | undefined): RecordedMenuEntry[] => {
		const busy = running(), many = problems().length > 0;
		return [{ title: 'Rerun \'Build\'', ...busy ? {} : { run: rerun } }, { title: 'Stop', ...busy ? { run: stop } : {} }, '-', { title: 'Jump to Source', key: 'F4', ...place(row) ? { run: () => jump() } : {} }, '-', exclude('Compile', row), exclude('Validation', row), '-', ...filters(), '-',
			{ title: 'Previous Problem', key: 'Ctrl+Alt+Up', ...many ? { run: () => step(-1) } : {} }, { title: 'Next Problem', key: 'Ctrl+Alt+Down', ...many ? { run: () => step(1) } : {} }];
	};
	const closed = new Set<string>();
	const tree = createGitTree(document, { label: 'Build results', closed, menu: ([row], point) => host.menu(point, 'Build', entries(row)), open: () => jump(), select: ([row]) => { if (active && row) active.picked = row.key; drawText(); },
		key: event => { if (event.key === 'F4' && !event.ctrlKey && !event.altKey && !event.shiftKey) { jump(); return true; } return false; } });

	const content = gitPart(document, 'div', 'rb-fw-tab'), side = gitPart(document, 'div', 'rb-gitw-side'), body = gitPart(document, 'div', 'rb-fw-body'), left = gitPart(document, 'div', 'rb-fw-left'), right = gitPart(document, 'div', 'rb-fw-right rb-bw-right'), bar = gitPart(document, 'div', 'rb-bw-bar'), text = gitPart(document, 'div', 'rb-bw-text'), tools = gitPart(document, 'div', 'rb-gitw-side rb-bw-tools');
	text.tabIndex = 0; text.setAttribute('role', 'log'); text.setAttribute('aria-label', 'Build output'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Build');
	const again = gitButton(document, 'tools', 'Rerun \'Build\'', rerun), halt = gitButton(document, 'debug-stop', 'Stop', stop, 'rb-bw-stop');
	const fix = (tab: Tab | undefined) => { if (tab) { tab.pinned = !tab.pinned; press(); drawTabs(); } }, pin = gitButton(document, 'pin', 'Pin Tab', () => fix(active));
	const eye = gitButton(document, 'eye', 'Filters', made => { const at = made.getBoundingClientRect(); host.menu({ x: at.right + 2, y: at.top }, 'Filters', filters()); });
	side.append(again, halt, gitPart(document, 'hr'), gitButton(document, 'gear', 'Compiler Properties', () => host.settings()), gitPart(document, 'hr'), pin, eye);
	const wrap = gitButton(document, 'word-wrap', 'Soft-Wrap', () => { options.wrap = !options.wrap; save(); press(); });
	const end = gitButton(document, 'fold-down', 'Scroll to End', () => { options.end = !options.end; save(); press(); if (options.end) text.scrollTop = text.scrollHeight; });
	const wipe = () => { if (active) { active.build.lines = []; shownText = ''; empty(); } };
	tools.append(wrap, end, gitButton(document, 'trash', 'Clear All', wipe));
	const line = findSplitter(document, true, () => body, share => { options.share = share; save(); arrange(); });
	const arrange = () => { left.style.flex = `0 0 ${Math.round(options.share * 100)}%`; };
	/** What is chosen in the text, or all of it, and the line that lines are folded like. */
	const textEntries = (event: MouseEvent): RecordedMenuEntry[] => {
		const chosen = document.getSelection(), inside = !!chosen && !chosen.isCollapsed && text.contains(chosen.anchorNode) && text.contains(chosen.focusNode) ? chosen.toString() : '', all = inside || lines().map(item => item.text).join('\n');
		const at = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.rb-bw-line'), like = (inside.split('\n').find(item => item.trim()) ?? shownLines.get(at!)?.text ?? '').trim(), ask = consoleFolding.ask;
		return [{ title: 'Compare with Clipboard', ...all.trim() ? { run: () => void host.run('rocketbrain.java.debugWindow.compare', all).catch(host.say) } : {} }, { title: 'Fold Lines Like This', ...like && ask ? { run: () => ask(like) } : {} }, '-', { title: 'Clear All', run: wipe }];
	};
	text.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); host.menu({ x: event.clientX, y: event.clientY }, 'Build output', textEntries(event)); });
	node.addEventListener('keydown', event => { if (event.key === 'Escape') return; if (event.ctrlKey && event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); event.stopPropagation(); step(event.key === 'ArrowDown' ? 1 : -1); } });
	right.append(bar, text, tools); left.append(tree.node); body.append(left, line, right); content.append(side, body); arrange();

	const press = () => {
		const busy = running(); again.disabled = busy; halt.disabled = !busy; pin.setAttribute('aria-pressed', String(!!active?.pinned)); wrap.setAttribute('aria-pressed', String(options.wrap)); end.setAttribute('aria-pressed', String(options.end));
		text.classList.toggle('rb-bw-wrap', options.wrap); bar.hidden = active?.build.state !== 'running';
	};
	// The lines that the consoles fold are folded here, too. What stands in their place is at the end of the line before them, and a click opens and closes them.
	const shownLines = new Map<HTMLElement, BuildLine>(), lines = () => [...shownLines.values()]; let folder = createConsoleFolder<HTMLElement>({ ...consoleFolding.rules(), trace: undefined }), folds = new Map<ConsoleFold<HTMLElement>, { mark: HTMLElement; open: boolean }>();
	const empty = () => { text.replaceChildren(); shownLines.clear(); folder = createConsoleFolder<HTMLElement>({ ...consoleFolding.rules(), trace: undefined }); folds = new Map(); };
	const put = (items: readonly { line: BuildLine; error?: boolean }[]) => {
		for (const { line: item, error } of items) {
			const line = row(item, error), fold = folder(line, item.text).internal; text.append(line); shownLines.set(line, item); if (!fold) continue;
			let look = folds.get(fold);
			if (!look) {
				const mark = gitPart(document, 'span', 'rb-dbg-fold rb-dbg-folded rb-bw-fold'), own: { mark: HTMLElement; open: boolean } = look = { mark, open: false }; folds.set(fold, own); mark.setAttribute('role', 'button');
				const press = () => { mark.title = own.open ? 'Click to collapse' : 'Click to expand'; mark.setAttribute('aria-expanded', String(own.open)); for (const one of fold.lines) one.hidden = !own.open; }; mark.addEventListener('click', () => { own.open = !own.open; press(); }); press();
				if (fold.before) fold.before.append(mark); else { const place = gitPart(document, 'div', 'rb-bw-line'); place.append(mark); line.before(place); }
			}
			look.mark.textContent = consoleFoldText('internal', fold.lines.length); line.hidden = !look.open;
		}
	};
	const row = (item: BuildLine, error = false) => gitPart(document, 'div', `rb-bw-line${item.bold ? ' rb-bw-bold' : ''}${error ? ' rb-bw-error' : ''}`, item.text || '​');
	const drawText = () => {
		if (!active) return; const { build } = active, data = tree.picked()[0]?.data as { file?: BuildFile; problem?: BuildProblem; failure?: string; log?: boolean; step?: BuildStep } | undefined;
		const said = (problem: BuildProblem) => problem.details ?? `java: ${problem.text}`, saidOf = (file: BuildFile) => file.problems.filter(problem => options.warnings || problem.severity === 'error').map(said).join('\n');
		// A compiler writes beside the text of its task, so what was found in it follows where it is not there.
		const step = data?.step, wrote = step ? stepText(build.lines, step.path) : [], left = step ? [...(build.reasons ?? []).filter(reason => reason.step === step.id).map(reason => reason.details), ...build.files.filter(file => file.step === step.id).map(saidOf)].filter(item => item && !wrote.join('\n').includes(firstLine(item))) : [];
		const own = step ? [...wrote, ...left].join('\n') : data?.failure ?? (data?.problem ? said(data.problem) : data?.file ? saidOf(data.file) : undefined);
		const key = own === undefined ? `log ${build.id}` : own;
		if (own !== undefined) { if (key !== shownText) { empty(); put(own.split('\n').map((item, index) => ({ line: { text: item }, error: !step || index >= wrote.length }))); if (data?.log) { const link = gitPart(document, 'button', 'rb-se-link', 'Open Log'); link.type = 'button'; link.addEventListener('click', openLog); text.append(link); } text.scrollTop = 0; } }
		else { const from = key === shownText ? shownLines.size : 0; if (!from) empty(); put(build.lines.slice(from).map(line => ({ line }))); if (options.end) text.scrollTop = text.scrollHeight; }
		shownText = key;
	};
	const draw = () => {
		if (!active) return; rows = buildRows(active.build, options, Date.now()); const before = active.picked; tree.show(rows);
		const key = inner(rows).some(item => item.key === before) ? before : 'root'; if (tree.picked()[0]?.key !== key) tree.select(key); else drawText(); press();
	};
	const tick = () => { view.clearInterval(clock); clock = 0; if (running()) clock = view.setInterval(() => { if (active?.build.state === 'running' && node.isConnected) { rows = buildRows(active.build, options, Date.now()); tree.show(rows); } }, 1000); };
	const select = (tab: Tab | undefined) => {
		if (active) for (const key of [...closed]) active.closed.add(key); active = tab; closed.clear(); for (const key of tab?.closed ?? []) closed.add(key); tab?.closed.clear(); shownText = '';
		node.replaceChildren(tab ? content : blank); if (tab) { tree.clear(); draw(); } drawTabs();
	};
	const close = (tab: Tab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else drawTabs(); if (!tabs.length) host.hide(); };
	const drawTabs = () => {
		if (!strip) return;
		strip.replaceChildren(...tabs.map(tab => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`), shut = gitPart(document, 'button', `rb-terminal-tab-close codicon codicon-${tab.pinned ? 'pinned rb-tab-pinned' : 'close'}`); shut.type = 'button'; shut.title = tab.pinned ? 'Unpin Tab' : 'Close Tab'; aim.watch(item, tab); shut.setAttribute('aria-label', shut.title);
			item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', 'Build Output'); item.append(gitPart(document, 'span', 'rb-terminal-tab-label', 'Build Output'), ...tab.build.state === 'running' ? [gitPart(document, 'span', 'rb-bw-live')] : [], shut);
			shut.addEventListener('click', event => { event.stopPropagation(); if (tab.pinned) fix(tab); else close(tab); }); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } }); item.addEventListener('click', () => { if (tab !== active) select(tab); tree.node.focus(); }); return item;
		}));
	};
	const told = (event: BuildEvent) => {
		if (event.type === 'start') {
			const build: Build = { id: event.id, title: event.title, kind: event.kind, state: 'running', started: event.started, ended: event.started, lines: [], files: [], upToDate: false, ...event.steps ? { steps: [] } : {} };
			// A build takes the tab of the last one, unless that is pinned.
			const free = tabs.find(tab => !tab.pinned); if (free) { free.build = build; free.closed.clear(); free.picked = 'root'; if (free === active) { closed.clear(); shownText = ''; active = undefined; } select(free); } else { const tab: Tab = { build, pinned: false, closed: new Set(), picked: 'root' }; tabs.push(tab); select(tab); }
			host.used(); host.changed(); tick(); return;
		}
		const tab = tabs.find(item => item.build.id === event.id), build = tab?.build;
		if (event.type === 'write') { if (!build) return; build.lines.push(...event.lines); if (build.lines.length > mostLines) { build.lines.splice(0, build.lines.length - mostLines); shownText = ''; } if (tab === active) drawText(); return; }
		if (event.type === 'steps') {
			if (!build) return; const now = build.steps ??= []; for (const step of event.steps) { const at = now.findIndex(item => item.id === step.id); if (at < 0) now.push(step); else now[at] = step; }
			if (tab === active && node.isConnected) { rows = buildRows(build, options, Date.now()); tree.show(rows); } return;
		}
		const over = build ?? { id: event.id, title: '', kind: 'build' as const, started: event.ended, lines: [], upToDate: false, files: [], state: event.state, ended: event.ended };
		Object.assign(over, { state: event.state, ended: event.ended, files: event.files, steps: event.steps ?? build?.steps, reasons: event.reasons, failure: event.failure, log: event.log, upToDate: event.upToDate === true });
		const summary = buildSummary(over); if (event.failure) over.lines.push({ text: event.failure }); over.lines.push({ text: `${buildMoment(event.ended)} - ${summary}`, bold: true });
		const errors = event.files.flatMap(file => file.problems.map((problem, index) => ({ file, problem, key: problemKey(file, index) }))).filter(item => item.problem.severity === 'error'), [first] = errors;
		if (tab) {
			// Every file but the first is closed at the start, and so is every task without an error.
			const bad = new Set([...errors.map(item => item.file.step), ...(event.reasons ?? []).map(reason => reason.step)]);
			const shut = [...event.files.slice(first ? 0 : 1).filter(file => file !== first?.file).map(fileKey), ...(event.steps ?? []).filter(step => !bad.has(step.id)).map(step => `step\0${step.id}`)]; if (tab === active) { closed.clear(); for (const key of shut) closed.add(key); } else tab.closed = new Set(shut);
			tab.picked = first ? first.key : event.failure ? 'failure' : event.reasons?.length ? reasonKey(0) : 'root'; if (tab === active) draw();
		}
		drawTabs(); tick(); host.changed();
		if (event.notify !== false && event.state !== 'cancelled') host.note(event.state === 'succeeded' ? event.files.length ? 2 : 1 : 3, summary);
		if (!event.quiet && (event.state === 'errors' || event.state === 'failed')) void host.show(false).then(() => first && event.showError !== false ? host.open({ uri: first.file.uri, line: first.problem.line, column: first.problem.column }, false) : undefined).catch(host.say);
	};
	select(undefined);
	const made = {
		// The rules of the consoles are others now. They hold only weakly who hears them, so this is the window itself.
		refold() { shownText = ''; empty(); drawText(); },
		// What the menus of the window ask about its tabs, and what they do.
		option(name: string): boolean { const tab = aim.at(tabs, active); return name === 'any' ? tabs.length > 0 : name === 'many' ? tabs.length > 1 : name === 'pinned' ? tab?.pinned === true : name === 'loose' ? !!tab && !tab.pinned : false; },
		tab(name: 'next' | 'previous' | 'close' | 'closeAll' | 'closeOthers' | 'pin') {
			const at = aim.take(tabs, active), index = tabs.indexOf(at!); if (index < 0) return;
			if (name === 'pin') fix(at); else if (name === 'next' || name === 'previous') select(tabs[(index + (name === 'next' ? 1 : tabs.length - 1)) % tabs.length]); else if (name === 'close') close(at!); else for (const tab of [...tabs]) if (name === 'closeAll' || tab !== at) close(tab);
		},
		told, step, jump, running, get filled() { return tabs.length > 0; }, focus: () => (active ? tree.node : node).focus(),
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); if (active) draw(); },
		// The tabs stand in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Build'); }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { aim.dispose(); view.clearInterval(clock); tabs = []; strip?.remove(); node.remove(); },
	};
	consoleFolding.hear(made); return made;
}

export function connectBuild(host: BuildWorkbench) {
	const window = createBuildWindow(host), drops: { dispose(): void }[] = [];
	const commands: Record<string, (...args: unknown[]) => unknown> = {
		buildWindow: event => { if (event && typeof event === 'object' && typeof (event as BuildEvent).id === 'number') window.told(event as BuildEvent); },
		'build.show': () => host.show(true).then(() => window.focus()), 'build.next': () => window.step(1), 'build.previous': () => window.step(-1),
		...Object.fromEntries((['next', 'previous', 'close', 'closeAll', 'closeOthers', 'pin'] as const).map(name => [`buildTab.${name}`, () => window.tab(name)])),
	};
	for (const [name, action] of Object.entries(commands)) drops.push(host.command(`rocketbrain.desktop.${name}`, action));
	return {
		get running() { return window.running(); }, option: window.option,
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { window.header(button, shown); if (shown) window.attach(host.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); },
		dispose() { for (const drop of drops.splice(0)) drop.dispose(); window.dispose(); },
	};
}
// END ROCKETBRAIN BUILD WINDOW
