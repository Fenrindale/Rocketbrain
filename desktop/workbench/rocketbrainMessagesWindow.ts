import { findSplitter } from './rocketbrainFindWindow.js';
import { createGitTree, createTabAim, gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { hierarchyExport } from './rocketbrainHierarchyWindow.js';
import type { HttpViewer, HttpViewerOptions } from './rocketbrainHttpResponses.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN MESSAGES WINDOW
// Two tool windows as IntelliJ IDEA 2026.3 shows them (docs/desktop-03310-json-and-xml.md): Messages, with what a check says about the
// lines of a file, and Evaluate JSONPath. The texts are our own.

export interface MarkupHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void;
	copy(text: string): void;
	read(key: string): string | null; write(key: string, value: string): void;
	// Back to the editor.
	editor(): void;
}
interface ToolPlace { show(): Promise<unknown>; hide(): void }

/**
 * The tabs of a tool window in its title, after the name and before Options and Hide. With `menu` the tabs keep their width, and those without room
 * are listed by Show Hidden Tabs after the last one; with `aim` the menu of a tab is about the tab it was opened on. `keepsActions`: the view has buttons of its
 * own there.
 */
export function createHeaderTabs<T extends { title: string; icon?: string; color?: string }>(document: Document, label: string, options: { list(): readonly T[]; active(): T | undefined; select(tab: T): void; close(tab: T): void; add?: { label: string; run(): void }; untitled?: boolean; menu?(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void; aim?: ReturnType<typeof createTabAim<T>>; keepsActions?: boolean }) {
	const strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', label); let header: HTMLButtonElement | undefined;
	const add = options.add && gitButton(document, 'add', options.add.label, options.add.run, 'rb-ms-add');
	// The Dependency Viewer has no name in front of its tabs.
	const name = () => header?.parentElement?.classList.toggle('rb-untitled', options.untitled === true && options.list().length > 0);
	const more = options.menu && gitButton(document, 'chevron-down', 'Show Hidden Tabs', () => {
		const box = more!.getBoundingClientRect(), tabs = options.list(); options.menu!({ x: box.left, y: box.bottom + 2 }, 'Hidden Tabs', items().flatMap((item, at) => item.hidden ? [{ title: tabs[at].title, run: () => options.select(tabs[at]) }] : []));
	}, 'rb-header-tabs-more');
	const items = () => Array.from(strip.querySelectorAll<HTMLElement>(':scope > .rb-terminal-tab'));
	// From the last one on the tabs give way to the chosen one.
	const fit = () => {
		if (!more || !strip.isConnected) return; const all = items(); for (const item of all) item.hidden = false; more.hidden = true; if (strip.scrollWidth <= strip.clientWidth) return;
		more.hidden = false; for (const item of all.toReversed()) { if (strip.scrollWidth <= strip.clientWidth) break; if (!item.classList.contains('rb-selected')) item.hidden = true; }
	};
	const Observer = more && (document.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver, watching = Observer && new Observer(fit); if (more) strip.classList.add('rb-header-tabs');
	const draw = () => { name(); strip.replaceChildren(...options.list().map(tab => {
		const chosen = tab === options.active(), item = gitPart(document, 'div', `rb-terminal-tab${chosen ? ' rb-selected' : ''}`), shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${tab.title}`);
		item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(chosen)); item.setAttribute('aria-label', tab.title); item.title = tab.title; options.aim?.watch(item, tab); item.append(gitPart(document, 'span', 'rb-terminal-tab-label', tab.title), shut);
		if (tab.icon) { const icon = gitPart(document, 'span', `rb-dbg-tab-icon codicon codicon-${tab.icon}`); if (tab.color) icon.style.color = tab.color; item.prepend(icon); }
		shut.addEventListener('click', event => { event.stopPropagation(); options.close(tab); }); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); options.close(tab); } }); item.addEventListener('click', () => { if (tab !== options.active()) options.select(tab); });
		return item;
	}), ...add ? [add] : []); fit(); };
	return {
		draw,
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (header === button) { strip.remove(); more?.remove(); watching?.disconnect(); header = undefined; title?.classList.remove('rb-untitled'); title?.parentElement?.classList.remove('rb-header-actions');
				// Another window may stand there already, with tabs of its own.
				if (!title?.querySelector(':scope > .rb-terminal-tabs')) title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (options.keepsActions) title.parentElement?.classList.add('rb-header-actions'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); if (more) title.insertBefore(more, strip.nextSibling); watching?.disconnect(); watching?.observe(title); draw(); } else name();
		},
		dispose() { strip.remove(); more?.remove(); watching?.disconnect(); },
	};
}

export type MessageWeight = 'error' | 'warning' | 'info';
export interface FileMessage { weight: MessageWeight; line: number; column: number; message: string; uri: string; path: string }
interface MessageCall { command: string; args?: unknown[] }
// quiet: what stands in the middle when there is nothing to list.
export interface MessagesTold { id: string; title: string; state: 'running' | 'done' | 'stopped'; messages: FileMessage[]; quiet?: string; again?: MessageCall; halt?: MessageCall }
export interface MessagesHost extends MarkupHost, ToolPlace { open(place: { uri: string; line: number; column: number }, keep: boolean): Promise<unknown>; save(text: string): Promise<unknown> }

const messageLooks: Record<MessageWeight, [word: string, icon: string, color: string]> = { error: ['Error', 'error', 'var(--vscode-editorError-foreground)'], warning: ['Warning', 'warning', 'var(--vscode-editorWarning-foreground)'], info: ['Information', 'info', 'var(--vscode-editorInfo-foreground)'] };
/** The files in the order they were named, and the messages below them. */
export function messageRows(messages: readonly FileMessage[], show: { info: boolean; warnings: boolean }): GitTreeRow[] {
	const files = new Map<string, GitTreeRow>();
	for (const [index, item] of messages.entries()) {
		if (item.weight === 'warning' && !show.warnings || item.weight === 'info' && !show.info) continue; const [word, icon, color] = messageLooks[item.weight];
		let file = files.get(item.uri); if (!file) { file = { key: `file\0${item.uri}`, text: item.path, file: item.path.split(/[\\/]/u).at(-1), className: 'rb-ms-file', rows: [] }; files.set(item.uri, file); }
		file.rows!.push({ key: `${file.key}\0${index}`, text: `${word}:(${item.line}, ${item.column})  ${item.message}`, icon, color, data: item });
	}
	return [...files.values()];
}

const messagesKey = 'rocketbrain.workbench.messagesWindow.v1';
const savedObject = (text: string | null): Record<string, unknown> => { try { const value = JSON.parse(text ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; } catch { return {}; } };
export function createMessagesWindow(host: MessagesHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-ms show-file-icons'), whole = gitPart(document, 'div', 'rb-ms-tab'), side = gitPart(document, 'div', 'rb-gitw-side'), box = gitPart(document, 'div', 'rb-ms-box'), blank = gitPart(document, 'div', 'rb-gitw-blank');
	const saved = savedObject(host.read(messagesKey)), options = { info: saved.info !== false, warnings: saved.warnings !== false, single: saved.single === true }, keep = () => host.write(messagesKey, JSON.stringify(options));
	interface Tab { title: string; told: MessagesTold; closed: Set<string>; picked: string }
	let tabs: Tab[] = [], active: Tab | undefined, wantsFocus = false; const closed = new Set<string>(), call = (wanted?: MessageCall) => { if (wanted) void host.run(wanted.command, ...wanted.args ?? []).catch(host.say); };
	const place = () => tree.picked()[0]?.data as FileMessage | undefined, jump = (stay = false) => { const at = place(); if (at) void host.open(at, stay).catch(host.say); };
	const all = (shut: boolean) => { closed.clear(); if (shut) for (const row of rows()) closed.add(row.key); tree.show(rows()); };
	const copy = () => { const row = tree.picked()[0]; if (row) host.copy(row.text); }, save = () => { const list = rows(); if (list.length) void host.save(hierarchyExport([{ key: '', text: '', rows: list }], closed)).catch(host.say); };
	const entries = (row?: GitTreeRow): RecordedMenuEntry[] => [{ title: 'Copy', key: 'Ctrl+C', ...row ? { run: copy } : {} }, { title: 'Navigate with Single Click', checked: options.single, run: () => { options.single = !options.single; keep(); } }, '-', { title: 'Expand All', key: 'Ctrl+NumPad +', run: () => all(false) }, { title: 'Collapse All', key: 'Ctrl+NumPad -', run: () => all(true) }, '-', { title: 'Export to Text File', key: 'Alt+O', run: save }];
	const tree = createGitTree(document, { label: 'Messages', closed, menu: ([row], point) => host.menu(point, 'Messages', entries(row)), open: () => jump(), select: ([row], user) => { if (active && row) active.picked = row.key; if (user && options.single) jump(true); },
		key: event => {
			const { key, ctrlKey, altKey, shiftKey } = event;
			if (key === 'Escape') host.editor(); else if (key === 'F4' && !ctrlKey && !altKey && !shiftKey) jump(); else if (key.toLowerCase() === 'c' && ctrlKey && !altKey && !shiftKey) copy(); else if (key.toLowerCase() === 'o' && altKey && !ctrlKey) save();
			else if (ctrlKey && (key === '+' || key === '=')) all(false); else if (ctrlKey && key === '-') all(true); else if (ctrlKey && key === 'F5') { if (!again.disabled) call(active?.told.again); } else return false;
			return true;
		} });
	const again = gitButton(document, 'refresh', 'Rerun', () => call(active?.told.again)), halt = gitButton(document, 'debug-stop', 'Stop', () => call(active?.told.halt), 'rb-bw-stop');
	const toggle = (name: 'info' | 'warnings') => { options[name] = !options[name]; keep(); draw(); }, info = gitButton(document, 'info', 'Show Information', () => toggle('info')), warnings = gitButton(document, 'warning', 'Show Warnings', () => toggle('warnings'));
	side.append(again, halt, gitPart(document, 'hr'), info, warnings); whole.append(side, box); node.append(whole); blank.tabIndex = -1; blank.addEventListener('keydown', event => { if (event.key === 'Escape') host.editor(); });
	const rows = () => active ? messageRows(active.told.messages, options) : [];
	const draw = () => {
		const told = active?.told, list = rows(), busy = told?.state === 'running'; again.disabled = busy || !told?.again; halt.disabled = !busy || !told?.halt; info.setAttribute('aria-pressed', String(options.info)); warnings.setAttribute('aria-pressed', String(options.warnings));
		blank.textContent = !told ? 'What a check says about a file appears here.' : busy ? 'Checking…' : told.quiet ?? 'Nothing to show with these filters'; box.replaceChildren(list.length ? tree.node : blank); if (!list.length) return;
		tree.show(list); const keys = list.flatMap(row => [row, ...row.rows ?? []]).map(row => row.key); if (tree.picked()[0]?.key !== active!.picked) tree.select(keys.includes(active!.picked) ? active!.picked : keys[0]);
	};
	const strip = createHeaderTabs<Tab>(document, 'Messages', { list: () => tabs, active: () => active, select: tab => { select(tab); focus(); }, close: tab => close(tab) });
	const select = (tab?: Tab) => { if (active) active.closed = new Set(closed); active = tab; closed.clear(); for (const key of tab?.closed ?? []) closed.add(key); tree.clear(); draw(); strip.draw(); };
	const close = (tab: Tab) => { const index = tabs.indexOf(tab); if (index < 0) return; if (tab.told.state === 'running') call(tab.told.halt); tabs.splice(index, 1); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else strip.draw(); if (!tabs.length) host.hide(); };
	const focus = () => { if (!node.isConnected) { wantsFocus = true; return; } wantsFocus = false; (tree.node.isConnected ? tree.node : blank).focus({ preventScroll: true }); };
	draw();
	return {
		/** The beginning of a check opens its tab; the end fills it. */
		async told(event: MessagesTold) {
			let tab = tabs.find(item => item.told.id === event.id); if (!tab && event.state !== 'running') return;
			if (tab) { tab.told = event; if (event.state === 'running') { tab.picked = ''; (tab === active ? closed : tab.closed).clear(); } } else tabs.push(tab = { title: event.title, told: event, closed: new Set(), picked: '' });
			if (event.state === 'running') { select(tab); await host.show(); focus(); } else if (tab === active) { const inside = node.contains(document.activeElement); draw(); if (inside) focus(); }
		},
		focus, get filled() { return tabs.length > 0; }, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		update(button: HTMLButtonElement, shown: boolean, pane: () => HTMLElement | undefined) { strip.header(button, shown); const own = shown ? pane() : undefined; if (own && node.parentElement !== own) { own.classList.add('rb-gitw-body'); own.append(node); draw(); if (wantsFocus) focus(); } },
		dispose() { tabs = []; strip.dispose(); node.remove(); },
	};
}

export interface JsonPathHost extends MarkupHost, ToolPlace {
	viewer(options: HttpViewerOptions): HttpViewer;
	// The JSON file in front, and the text of one.
	file(): { uri: string; name: string } | undefined;
	text(uri: string): Promise<string>;
}
const jsonPathKey = 'rocketbrain.workbench.jsonPath.v1', jsonPathFirst = '$..*', jsonPathOptions = [['quiet', 'Suppress Exceptions During Evaluate'], ['list', 'Always Return Result List'], ['leaf', 'Return Null for Missing Leaf'], ['strict', 'Require All Properties']] as const;
export function createJsonPathWindow(host: JsonPathHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-jp'), saved = savedObject(host.read(jsonPathKey));
	const options: Record<string, boolean> = Object.fromEntries(jsonPathOptions.map(([name]) => [name, saved[name] === true])); let history = (Array.isArray(saved.history) ? saved.history : []).filter((item): item is string => typeof item === 'string').slice(0, 30), places = saved.places === true, share = typeof saved.share === 'number' && saved.share > .1 && saved.share < .9 ? saved.share : .5;
	const keep = () => host.write(jsonPathKey, JSON.stringify({ ...options, history, places, share }));
	interface Tab { title: string; uri?: string; node: HTMLElement; field: HTMLInputElement; evaluate(): Promise<void>; press(): void; dispose(): void }
	let tabs: Tab[] = [], active: Tab | undefined, wantsFocus = false, leaving = false;

	const make = (file?: { uri: string; name: string }): Tab => {
		const box = gitPart(document, 'div', 'rb-jp-tab'), bar = gitPart(document, 'div', 'rb-hw-bar rb-jp-bar'), line = gitPart(document, 'div', 'rb-jp-line'), field = gitPart(document, 'input', 'rb-jp-field'), body = gitPart(document, 'div', 'rb-jp-body'), below = gitPart(document, 'div', 'rb-jp-part');
		const output = gitPart(document, 'button', 'rb-hw-scope'), chosen = gitPart(document, 'span'); output.type = 'button'; output.setAttribute('aria-haspopup', 'menu'); output.append(chosen, gitPart(document, 'span', 'codicon codicon-chevron-down'));
		output.addEventListener('click', () => { const at = output.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Output', [['Matching Values', false] as const, ['Path Expressions', true] as const].map(([title, value]) => ({ title, checked: places === value, run: () => { places = value; keep(); for (const tab of tabs) tab.press(); if (asked) void evaluate(); field.focus(); } }))); });
		const gear = gitButton(document, 'gear', 'Options', made => { const at = made.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'Options', jsonPathOptions.map(([name, title]) => ({ title, checked: options[name], run: () => { options[name] = !options[name]; keep(); if (asked) void evaluate(); field.focus(); } }))); }); gear.setAttribute('aria-haspopup', 'menu');
		const glass = gitPart(document, 'button', 'rb-jp-history'); glass.type = 'button'; glass.title = 'Expressions History'; glass.setAttribute('aria-label', glass.title); glass.setAttribute('aria-haspopup', 'menu'); glass.append(gitPart(document, 'span', 'codicon codicon-search'), gitPart(document, 'span', 'codicon codicon-chevron-down'));
		const past = () => { const at = line.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom }, 'Expressions History', history.length ? history.map(text => ({ title: text, run: () => { field.value = text; void evaluate(); field.focus(); } })) : [{ title: 'No expressions yet' }]); }; glass.addEventListener('click', past);
		field.type = 'text'; field.value = jsonPathFirst; field.spellcheck = false; field.setAttribute('aria-label', 'JSONPath expression');
		field.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.altKey) { event.preventDefault(); event.stopPropagation(); void evaluate(); } else if (event.key === 'Escape') { event.preventDefault(); host.editor(); } else if (event.key === 'ArrowDown' && event.altKey) { event.preventDefault(); past(); } });
		bar.append(gitPart(document, 'span', 'rb-jp-label', 'Output:'), output, gear); line.append(glass, field);
		const first = gitPart(document, 'div', 'rb-gitw-blank', 'Press Enter to see what the path finds'), head = gitPart(document, 'div', 'rb-jp-head', 'Result:'), answer = gitPart(document, 'div', 'rb-jp-text'), problem = gitPart(document, 'div', 'rb-jp-problem'); problem.setAttribute('role', 'alert'); below.append(first);
		let input: HttpViewer | undefined, result: HttpViewer | undefined, asked = false, turn = 0; const shown = (text: string) => ({ text, language: 'json', marks: [], chips: [], folds: [] });
		if (file) body.append(below); else {
			const above = gitPart(document, 'div', 'rb-jp-part'), area = gitPart(document, 'div', 'rb-jp-text'), split = findSplitter(document, false, () => body, next => { share = next; keep(); for (const tab of tabs) tab.press(); });
			above.append(gitPart(document, 'div', 'rb-jp-head', 'JSON input:'), area); body.append(above, split, below); input = host.viewer({ box: area, label: 'JSON input', write: true, act: () => undefined }); input.show(shown('{\n\n}'), false);
		}
		const evaluate = async () => {
			const path = field.value.trim(), own = ++turn; if (!path) return; asked = true; history = [path, ...history.filter(item => item !== path)].slice(0, 30); keep();
			const found = await Promise.resolve(file ? host.text(file.uri) : input!.text()).then(text => host.run<{ text?: string; problem?: string }>('rocketbrain.markup.jsonPath', { text, path, places, ...options }), error => ({ text: undefined, problem: String(error?.message ?? error) })).catch(error => ({ text: undefined, problem: String(error?.message ?? error) }));
			if (own !== turn) return; if (found?.text === undefined) { problem.textContent = found?.problem ?? 'The path could not be followed.'; below.replaceChildren(head, problem); return; }
			below.replaceChildren(head, answer); result ??= host.viewer({ box: answer, label: 'Result', act: () => undefined }); result.show(shown(found.text), false); result.layout();
		};
		box.append(bar, line, body);
		return { title: file ? `File ${file.name}` : 'Snippet', uri: file?.uri, node: box, field, evaluate, press() { chosen.textContent = places ? 'Path Expressions' : 'Matching Values'; output.setAttribute('aria-label', `Output: ${chosen.textContent}`); if (!file) (body.firstElementChild as HTMLElement).style.flexBasis = `${Math.round(share * 100)}%`; input?.layout(); result?.layout(); }, dispose() { turn++; input?.dispose(); result?.dispose(); box.remove(); } };
	};
	const strip = createHeaderTabs<Tab>(document, 'Evaluate JSONPath', { list: () => tabs, active: () => active, select: tab => { select(tab); focus(); }, close: tab => close(tab), add: { label: 'New Snippet', run: () => { add(); focus(); } } });
	const select = (tab?: Tab) => { active = tab; node.replaceChildren(...tab ? [tab.node] : []); tab?.press(); strip.draw(); };
	const add = (file?: { uri: string; name: string }) => { const tab = make(file); tabs.push(tab); select(tab); return tab; };
	const close = (tab: Tab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); tab.dispose(); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else strip.draw(); if (!tabs.length) { leaving = true; host.hide(); } };
	const focus = () => { if (!node.isConnected || !active) { wantsFocus = true; return; } wantsFocus = false; active.field.focus(); active.field.select(); };
	// The tab of the JSON file in front, or a text of one's own.
	const front = () => { const file = host.file(), tab = file ? tabs.find(item => item.uri === file.uri) : tabs.find(item => !item.uri); if (tab) { if (tab !== active) select(tab); } else add(file); };
	return {
		async open() { leaving = false; front(); await host.show(); focus(); },
		focus, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		update(button: HTMLButtonElement, shown: boolean, pane: () => HTMLElement | undefined) {
			strip.header(button, shown); if (!shown) { leaving = false; return; } const own = pane(); if (!own) return; if (!tabs.length && !leaving) front();
			if (node.parentElement !== own) { own.classList.add('rb-gitw-body'); own.append(node); active?.press(); if (wantsFocus) focus(); }
		},
		dispose() { for (const tab of tabs.splice(0)) tab.dispose(); strip.dispose(); node.remove(); },
	};
}
// END ROCKETBRAIN MESSAGES WINDOW
