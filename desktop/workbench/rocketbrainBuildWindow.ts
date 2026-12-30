import { createGitTree, createTabAim, gitButton, gitCount, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { findSplitter } from './rocketbrainFindWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN BUILD WINDOW
// The Build tool window as IntelliJ IDEA 2026.3 shows it (docs/desktop-03170-build-window.md): the problems of a build by their
// files at the left, the text of the chosen row at the right. src/java/build-window.js runs the builds and tells them here.

export interface BuildProblem { severity: 'error' | 'warning'; text: string; line: number; column: number }
export interface BuildFile { uri: string; name: string; folder: string; problems: BuildProblem[] }
interface BuildLine { text: string; bold?: boolean }
type BuildState = 'running' | 'succeeded' | 'errors' | 'failed' | 'cancelled';
export type BuildEvent =
	{ type: 'start'; id: number; title: string; kind: 'build' | 'rebuild'; started: number } |
	{ type: 'write'; id: number; lines: BuildLine[] } |
	{ type: 'end'; id: number; state: Exclude<BuildState, 'running'>; ended: number; files: BuildFile[]; failure?: string; log?: boolean; upToDate?: boolean; showError?: boolean; notify?: boolean; quiet?: boolean };
interface Build { id: number; title: string; kind: 'build' | 'rebuild'; state: BuildState; started: number; ended: number; lines: BuildLine[]; files: BuildFile[]; failure?: string; log?: boolean; upToDate: boolean }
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
export function buildCounts(files: readonly BuildFile[], join = ', '): string {
	const all = files.flatMap(file => file.problems), errors = all.filter(problem => problem.severity === 'error').length, warnings = all.length - errors;
	return [errors ? gitCount(errors, 'error') : '', warnings ? gitCount(warnings, 'warning') : ''].filter(Boolean).join(join);
}
// The sentence that ends the log, and stands in Notifications.
export function buildSummary(build: Pick<Build, 'state' | 'files' | 'started' | 'ended' | 'failure'>): string {
	const counts = buildCounts(build.files, ' and '), time = buildTime(build.ended - build.started);
	if (build.state === 'cancelled') return `Build cancelled after ${time}`;
	if (build.state === 'succeeded') return `Build completed successfully${counts ? ` with ${counts}` : ''} in ${time}`;
	return counts ? `Build completed with ${counts} in ${time}` : `Build failed in ${time}`;
}
const firstLine = (text: string) => text.split('\n', 1)[0];
const problemKey = (file: BuildFile, index: number) => `file\0${file.uri}\0${index}`;

export function buildRows(build: Build, view: { warnings: boolean }, now: number, locale?: string): GitTreeRow[] {
	const { state } = build, work = build.kind === 'rebuild' ? 'rebuild' : 'build', counts = buildCounts(build.files), warned = state === 'succeeded' && build.files.length > 0;
	const word = { running: 'running…', succeeded: `${work} finished`, errors: `${work} failed`, failed: `${work} failed`, cancelled: `${work} cancelled` }[state];
	const [icon, color] = state === 'running' ? ['loading codicon-modifier-spin', undefined] : state === 'cancelled' ? ['circle-slash', undefined] : state !== 'succeeded' ? ['error', 'var(--vscode-editorError-foreground)']
		: warned ? ['warning', 'var(--vscode-editorWarning-foreground)'] : ['check', 'var(--vscode-testing-iconPassed, #5fad65)'];
	const files: GitTreeRow[] = build.files.flatMap(file => {
		const rows = file.problems.map((problem, index): GitTreeRow => ({ key: problemKey(file, index), text: firstLine(problem.text), detail: `:${problem.line}`, data: { file, problem },
			...problem.severity === 'error' ? { icon: 'error', color: 'var(--vscode-editorError-foreground)' } : { icon: 'warning', color: 'var(--vscode-editorWarning-foreground)' } }))
			.filter((_, index) => view.warnings || file.problems[index].severity === 'error');
		return rows.length ? [{ key: `file\0${file.uri}`, text: file.name, file: file.name, detail: [file.folder, buildCounts([{ ...file, problems: file.problems.filter(problem => view.warnings || problem.severity === 'error') }])].filter(Boolean).join(' '), rows, data: { file } }] : [];
	});
	if (build.failure) files.unshift({ key: 'failure', text: firstLine(build.failure), icon: 'error', color: 'var(--vscode-editorError-foreground)', data: { failure: build.failure, log: build.log === true } });
	return [{ key: 'root', text: build.title, pieces: [{ text: `${build.title}:`, className: 'rb-bw-title' }, { text: ` ${word}` }], icon, color, rows: files.length ? files : undefined,
		detail: state === 'running' ? undefined : `${build.upToDate ? 'UP-TO-DATE at' : 'At'} ${buildMoment(build.ended, locale)}${counts ? ` with ${counts}` : ''}`,
		right: state === 'running' ? runningTime(now - build.started) : buildTime(build.ended - build.started) }];
}

export function createBuildWindow(host: BuildWorkbench) {
	const document = host.root.ownerDocument, view = document.defaultView!, node = gitPart(document, 'div', 'rb-gitw rb-bw show-file-icons'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'The builds of the project appear here.');
	const saved = (() => { try { const value = JSON.parse(host.read(storageKey) ?? '{}'); return value && typeof value === 'object' ? value as Record<string, unknown> : {}; } catch { return {}; } })();
	const options = { warnings: saved.warnings !== false, steps: saved.steps === true, wrap: saved.wrap === true, end: saved.end !== false, share: typeof saved.share === 'number' && saved.share > .1 && saved.share < .9 ? saved.share : .33 };
	const save = () => host.write(storageKey, JSON.stringify(options)), aim = createTabAim<Tab>(document);
	interface Tab { build: Build; pinned: boolean; closed: Set<string>; picked: string }
	let tabs: Tab[] = [], active: Tab | undefined, rows: GitTreeRow[] = [], strip: HTMLElement | undefined, header: HTMLButtonElement | undefined, clock = 0, shownText = '';
	const running = () => tabs.some(tab => tab.build.state === 'running');

	const problems = () => (rows[0]?.rows ?? []).flatMap(row => row.rows ?? []);
	const place = (row: GitTreeRow | undefined) => { const data = row?.data as { file?: BuildFile; problem?: BuildProblem } | undefined, problem = data?.problem ?? data?.file?.problems[0]; return data?.file && problem ? { uri: data.file.uri, line: problem.line, column: problem.column } : undefined; };
	// The reason of a build that the engine could not finish stands in the log of the Java part.
	const openLog = () => void host.run('rocketbrain.java.build.log').catch(host.say), hasLog = (row: GitTreeRow | undefined) => (row?.data as { log?: boolean } | undefined)?.log === true;
	const jump = (keep = false) => { const [row] = tree.picked(), at = place(row); if (at) void host.open(at, keep).catch(host.say); else if (hasLog(row)) openLog(); };
	const pick = (key: string) => { const parent = rows[0]?.rows?.find(row => row.rows?.some(item => item.key === key)); if (parent) { active?.closed.delete(parent.key); closed.delete(parent.key); } closed.delete('root'); tree.show(rows); tree.select(key); };
	const step = (by: 1 | -1) => {
		const all = problems(); if (!all.length) return; const [row] = tree.picked(), at = all.findIndex(item => item.key === row?.key), inside = row?.rows && row.key !== 'root' ? all.findIndex(item => item.key === row.rows![0].key) : -1;
		const to = at >= 0 ? all[at + by] : inside >= 0 ? all[by > 0 ? inside : inside - 1] : all[by > 0 ? 0 : all.length - 1]; if (to) { pick(to.key); jump(true); }
	};
	const rerun = () => void host.run('rocketbrain.java.build.rerun').catch(host.say), stop = () => void host.run('rocketbrain.java.build.stop').catch(host.say);
	const toggle = (name: 'warnings' | 'steps') => { options[name] = !options[name]; save(); draw(); };
	const filters = (): RecordedMenuEntry[] => [{ title: 'Show Warnings', checked: options.warnings, run: () => toggle('warnings') }, { title: 'Show Successful Steps', checked: options.steps, run: () => toggle('steps') }];
	const entries = (row: GitTreeRow | undefined): RecordedMenuEntry[] => {
		const busy = running(), many = problems().length > 0;
		return [{ title: 'Rerun \'Build\'', ...busy ? {} : { run: rerun } }, { title: 'Stop', ...busy ? { run: stop } : {} }, '-', { title: 'Jump to Source', key: 'F4', ...place(row) ? { run: () => jump() } : {} }, '-', { title: 'Exclude from Compile' }, { title: 'Exclude from Validation' }, '-', ...filters(), '-',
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
	const wipe = () => { if (active) { active.build.lines = []; shownText = ''; text.replaceChildren(); } };
	tools.append(wrap, end, gitButton(document, 'trash', 'Clear All', wipe));
	const line = findSplitter(document, true, () => body, share => { options.share = share; save(); arrange(); });
	const arrange = () => { left.style.flex = `0 0 ${Math.round(options.share * 100)}%`; };
	text.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); host.menu({ x: event.clientX, y: event.clientY }, 'Build output', [{ title: 'Compare with Clipboard' }, { title: 'Fold Lines Like This' }, '-', { title: 'Clear All', run: wipe }]); });
	node.addEventListener('keydown', event => { if (event.key === 'Escape') return; if (event.ctrlKey && event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); event.stopPropagation(); step(event.key === 'ArrowDown' ? 1 : -1); } });
	right.append(bar, text, tools); left.append(tree.node); body.append(left, line, right); content.append(side, body); arrange();

	const press = () => {
		const busy = running(); again.disabled = busy; halt.disabled = !busy; pin.setAttribute('aria-pressed', String(!!active?.pinned)); wrap.setAttribute('aria-pressed', String(options.wrap)); end.setAttribute('aria-pressed', String(options.end));
		text.classList.toggle('rb-bw-wrap', options.wrap); bar.hidden = active?.build.state !== 'running';
	};
	const row = (item: BuildLine, error = false) => gitPart(document, 'div', `rb-bw-line${item.bold ? ' rb-bw-bold' : ''}${error ? ' rb-bw-error' : ''}`, item.text || '​');
	const drawText = () => {
		if (!active) return; const { build } = active, data = tree.picked()[0]?.data as { file?: BuildFile; problem?: BuildProblem; failure?: string; log?: boolean } | undefined;
		const own = data?.failure ?? (data?.problem ? `java: ${data.problem.text}` : data?.file?.problems.filter(problem => options.warnings || problem.severity === 'error').map(problem => `java: ${problem.text}`).join('\n'));
		const key = own === undefined ? `log ${build.id}` : own;
		if (own !== undefined) { if (key !== shownText) { text.replaceChildren(...own.split('\n').map(item => row({ text: item }, true))); if (data?.log) { const link = gitPart(document, 'button', 'rb-se-link', 'Open Log'); link.type = 'button'; link.addEventListener('click', openLog); text.append(link); } text.scrollTop = 0; } }
		else { const from = key === shownText ? text.childElementCount : 0; if (!from) text.replaceChildren(); text.append(...build.lines.slice(from).map(item => row(item))); if (options.end) text.scrollTop = text.scrollHeight; }
		shownText = key;
	};
	const draw = () => {
		if (!active) return; rows = buildRows(active.build, options, Date.now()); const before = active.picked; tree.show(rows);
		const key = [rows[0], ...rows[0].rows ?? [], ...problems()].some(item => item.key === before) ? before : 'root'; if (tree.picked()[0]?.key !== key) tree.select(key); else drawText(); press();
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
			const build: Build = { id: event.id, title: event.title, kind: event.kind, state: 'running', started: event.started, ended: event.started, lines: [], files: [], upToDate: false };
			// A build takes the tab of the last one, unless that is pinned.
			const free = tabs.find(tab => !tab.pinned); if (free) { free.build = build; free.closed.clear(); free.picked = 'root'; if (free === active) { closed.clear(); shownText = ''; active = undefined; } select(free); } else { const tab: Tab = { build, pinned: false, closed: new Set(), picked: 'root' }; tabs.push(tab); select(tab); }
			host.used(); host.changed(); tick(); return;
		}
		const tab = tabs.find(item => item.build.id === event.id), build = tab?.build;
		if (event.type === 'write') { if (!build) return; build.lines.push(...event.lines); if (build.lines.length > mostLines) { build.lines.splice(0, build.lines.length - mostLines); shownText = ''; } if (tab === active) drawText(); return; }
		const over = build ?? { id: event.id, title: '', kind: 'build' as const, started: event.ended, lines: [], upToDate: false, files: [], state: event.state, ended: event.ended };
		Object.assign(over, { state: event.state, ended: event.ended, files: event.files, failure: event.failure, log: event.log, upToDate: event.upToDate === true });
		const summary = buildSummary(over); if (event.failure) over.lines.push({ text: event.failure }); over.lines.push({ text: `${buildMoment(event.ended)} - ${summary}`, bold: true });
		const errors = event.files.flatMap(file => file.problems.map((problem, index) => ({ file, problem, key: problemKey(file, index) }))).filter(item => item.problem.severity === 'error'), [first] = errors;
		if (tab) {
			// Every file but the first is closed at the start.
			const shut = event.files.slice(first ? 0 : 1).filter(file => file !== first?.file).map(file => `file\0${file.uri}`); if (tab === active) { closed.clear(); for (const key of shut) closed.add(key); } else tab.closed = new Set(shut);
			tab.picked = first ? first.key : event.failure ? 'failure' : 'root'; if (tab === active) draw();
		}
		drawTabs(); tick(); host.changed();
		if (event.notify !== false && event.state !== 'cancelled') host.note(event.state === 'succeeded' ? event.files.length ? 2 : 1 : 3, summary);
		if (!event.quiet && (event.state === 'errors' || event.state === 'failed')) void host.show(false).then(() => first && event.showError !== false ? host.open({ uri: first.file.uri, line: first.problem.line, column: first.problem.column }, false) : undefined).catch(host.say);
	};
	select(undefined);
	return {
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
