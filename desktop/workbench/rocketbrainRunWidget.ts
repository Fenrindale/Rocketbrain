import { gitChoice, gitDialog } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN RUN WIDGET
// The run widget of the title bar: the chosen run configuration with its popup, the menu of the More Actions button and
// the Run… and Debug… popups. The configurations are kept by the Java extension (src/java/run-widget-vscode.js), which
// sends their state here.

export interface RunWidgetConfiguration { id: string; name: string; type: string; folder?: string; temporary?: boolean }
export interface RunWidgetState {
	configurations: RunWidgetConfiguration[]; selected: string | null; recent: string[]; pinned: string[]; expanded: boolean;
	file: { name: string; runnable: boolean } | null; context: { id?: string; name: string; tests?: readonly { name: string; from: number; to: number }[] } | null;
}
export interface RunWidgetProgram { name: string; kind: 'run' | 'debug' | 'cover'; configuration: string; main?: string; stop(): void }
export interface RunWidgetHost {
	readonly root: HTMLElement;
	dialogs: { closeDialog: (() => void) | undefined };
	readonly widget: HTMLButtonElement;
	buttons(): { run?: HTMLButtonElement; debug?: HTMLButtonElement; stop?: HTMLButtonElement };
	run<T>(command: string, argument?: unknown): Promise<T | undefined>;
	say(error: unknown): void;
	programs(): RunWidgetProgram[];
	// The path of the file in front.
	file(): string;
	/** The line of the caret in the editor in front, counted from 0. */
	caret?(): number | undefined;
	// A trusted project is open in the IntelliJ mode.
	ready(): boolean;
	// The name of the SQL file in front, in the Database mode.
	script(): string | undefined;
	edit(id?: string): void;
	// Shows the program in the Run or Debug window.
	show(program: RunWidgetProgram): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	named(names: RunNames | undefined): void;
}
// The names of the main menu's rows; off means that there is nothing to run.
// tests: what the file in the editor runs is tests, which run without a configuration.
export interface RunNames { run: string; debug: string; coverage: string; stop: string; off: boolean; context?: string; tests?: boolean }
export const runWidgetAskStorageKey = 'rocketbrain.workbench.runWidget.delete.v1';
export const runNothing = 'The file in the editor is not runnable';
const runTypeNames: Record<string, string> = { application: 'Application', 'spring-boot': 'Spring Boot', junit: 'JUnit', testng: 'TestNG', maven: 'Maven', gradle: 'Gradle', 'database-script': 'Database Script' };
const runTypeIcons: Record<string, string> = { application: 'window', 'spring-boot': 'rocket', junit: 'beaker', testng: 'beaker', maven: 'package', gradle: 'package', 'database-script': 'database', http: 'globe' };

export interface RunPopupButton { label: string; icon: string; tone?: 'go' | 'halt'; run(beside: () => { x: number; y: number }): void }
export interface RunPopupRow {
	title: string; icon?: string; faint?: boolean; live?: boolean; number?: string; count?: number; group?: boolean;
	// What stays open when the row is pressed: this popup too, or only the one that opened it.
	stay?: 'all' | 'owner'; run?(shift: boolean): void; buttons?: RunPopupButton[];
}
export type RunPopupEntry = '-' | { caption: string } | RunPopupRow;
export interface RunPopupOptions {
	label: string; at?: { x: number; y: number }; width?: number; title?: string; footer?: string; chosen?: number;
	// The popup this one belongs to, or the button that opened it.
	owner?: RunPopup; opener?: HTMLElement;
	// The rows again, for a list that changes while it is open.
	entries(): RunPopupEntry[];
	shift?(held: boolean): string;
	// Ctrl+Click and Space take more than one row; the titles of all of them are told.
	many?(titles: string[]): void;
	closed?(): void;
}
export interface RunPopup { readonly node: HTMLElement; redraw(): void; close(): void; closeAll(): void; holds(target: Node): boolean; child(popup: RunPopup | undefined): void }

// One popup of the run widget. The arrow keys walk through the rows and the buttons of the chosen row, letters choose the
// first row that starts with them, Enter presses and Escape closes.
export function openRunPopup(root: HTMLElement, options: RunPopupOptions): RunPopup {
	const document = root.ownerDocument, view = document.defaultView!;
	const part = (tag: string, look: string, text?: string) => { const node = document.createElement(tag); node.className = look; if (text !== undefined) node.textContent = text; return node; };
	const before = document.activeElement as HTMLElement | null;
	const node = part('div', 'rb-run-popup'), list = part('div', 'rb-run-popup-list');
	node.setAttribute('role', 'menu'); node.setAttribute('aria-label', options.label); node.tabIndex = -1;
	node.style.width = `${options.width ?? 310}px`;
	const title = options.title === undefined ? undefined : part('div', 'rb-run-popup-title', options.title);
	if (title) node.append(title);
	node.append(list);
	if (options.footer) node.append(part('div', 'rb-run-popup-footer', options.footer));
	interface Shown { row: RunPopupRow; node: HTMLElement; buttons: HTMLElement[] }
	const taken = new Set<string>();
	let shown: Shown[] = [], chosen = -1, button = -1, typed = '', typedAt = 0, gone = false, child: RunPopup | undefined;
	const usable = (item: Shown | undefined) => !!item && (!!item.row.run || !!item.row.buttons?.length);
	const mark = (index: number, inner = -1) => {
		chosen = index; button = inner;
		shown.forEach((item, at) => {
			item.node.classList.toggle('rb-chosen', at === index);
			item.buttons.forEach((each, inside) => each.classList.toggle('rb-chosen', at === index && inside === inner));
		});
		const item = shown[index]; if (!item) return;
		item.node.scrollIntoView?.({ block: 'nearest' });
		node.setAttribute('aria-activedescendant', (inner < 0 ? item.node : item.buttons[inner]).id);
	};
	const close = () => {
		if (gone) return; gone = true;
		child?.close(); options.owner?.child(undefined);
		for (const [name, handler] of heard) document.removeEventListener(name, handler as EventListener, true);
		const held = node.contains(document.activeElement);
		node.remove();
		if (held && before?.isConnected) before.focus({ preventScroll: true });
		options.closed?.();
	};
	const popup: RunPopup = { node, close, redraw, closeAll: () => { close(); options.owner?.closeAll(); }, child: next => { child = next; },
		holds: target => node.contains(target) || !!child?.holds(target) };
	const beside = (item: Shown) => () => {
		const box = node.getBoundingClientRect(), row = item.node.getBoundingClientRect();
		return { x: box.right - 2, y: row.top - 8 };
	};
	const press = (item: Shown | undefined, inner = -1, shift = false) => {
		if (!item) return;
		if (inner >= 0) { item.row.buttons![inner].run(beside(item)); return; }
		if (!item.row.run) return;
		if (options.many) { popup.closeAll(); options.many([...new Set([...taken, item.row.title])]); return; }
		if (!item.row.stay) popup.closeAll(); else if (item.row.stay === 'owner') close();
		item.row.run(shift);
	};
	const take = (item: Shown | undefined) => { if (!item?.row.run) return; const { title } = item.row; if (!taken.delete(title)) taken.add(title); item.node.setAttribute('aria-checked', String(taken.has(title))); };
	function redraw() {
		const wanted = shown[chosen]?.row.title;
		shown = [];
		list.replaceChildren(...options.entries().map(entry => {
			if (entry === '-') { const line = part('div', 'rb-run-popup-line'); line.setAttribute('role', 'separator'); return line; }
			if ('caption' in entry) return part('div', 'rb-run-popup-caption', entry.caption);
			const row = part('div', 'rb-run-popup-row'), item: Shown = { row: entry, node: row, buttons: [] }, at = shown.length;
			row.id = `rb-run-popup-${options.label.replace(/\W+/gu, '-')}-${at}`; row.setAttribute('role', 'menuitem');
			if (entry.group !== undefined) { row.setAttribute('aria-expanded', String(entry.group)); row.append(part('span', `codicon codicon-chevron-${entry.group ? 'down' : 'right'}`)); }
			if (entry.number !== undefined) row.append(part('span', 'rb-run-popup-number', entry.number));
			if (entry.group === undefined) {
				const icon = part('span', `rb-run-popup-icon${entry.icon ? ` codicon codicon-${entry.icon}` : ''}`); icon.setAttribute('aria-hidden', 'true');
				icon.classList.toggle('rb-faint', entry.faint === true); icon.classList.toggle('rb-live', entry.live === true); row.append(icon);
			}
			row.append(part('span', 'rb-run-popup-name', entry.title));
			if (entry.count !== undefined) row.append(part('span', 'rb-run-popup-count', String(entry.count)));
			if (!entry.run && !entry.buttons?.length) row.setAttribute('aria-disabled', 'true');
			if (entry.buttons?.length) {
				const inline = part('span', 'rb-run-popup-buttons');
				entry.buttons.forEach((each, inner) => {
					const key = part('span', `rb-run-popup-button codicon codicon-${each.icon}${each.tone ? ` rb-run-${each.tone}` : ''}`);
					key.id = `${row.id}-${inner}`; key.setAttribute('role', 'button'); key.setAttribute('aria-label', each.label); key.title = each.label;
					key.addEventListener('mousemove', event => { event.stopPropagation(); if (chosen !== at || button !== inner) mark(at, inner); });
					key.addEventListener('click', event => { event.stopPropagation(); press(item, inner); });
					item.buttons.push(key); inline.append(key);
				});
				row.append(inline);
			}
			row.addEventListener('mousemove', () => { if (usable(item) && (chosen !== at || button >= 0)) mark(at); });
			row.addEventListener('click', event => { if (options.many && (event.ctrlKey || event.shiftKey)) take(item); else press(item, -1, event.shiftKey); });
			if (options.many) row.setAttribute('aria-checked', String(taken.has(entry.title)));
			shown.push(item);
			return row;
		}));
		const same = wanted === undefined ? -1 : shown.findIndex(item => item.row.title === wanted && usable(item));
		mark(same >= 0 ? same : options.chosen !== undefined && usable(shown[options.chosen]) ? options.chosen : shown.findIndex(usable));
	}
	const step = (way: number) => {
		for (let turns = 1; turns <= shown.length; turns++) {
			const next = (chosen + way * turns + shown.length * 2) % shown.length;
			if (usable(shown[next])) { mark(next); return; }
		}
	};
	const keydown = (event: KeyboardEvent) => {
		if (child) return;
		const item = shown[chosen], last = (item?.buttons.length ?? 0) - 1;
		if (event.key === 'Shift') { if (title && options.shift) title.textContent = options.shift(true); return; }
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		if (event.key === 'Escape') close();
		else if (event.key === 'ArrowDown') step(1);
		else if (event.key === 'ArrowUp') step(-1);
		else if (event.key === 'ArrowRight') {
			if (item?.row.group === false) press(item);
			else if (last === 0) press(item, 0);
			else if (button < last) mark(chosen, button + 1);
		} else if (event.key === 'ArrowLeft') {
			if (item?.row.group === true) press(item);
			else if (button >= 0) mark(chosen, button - 1);
			else if (options.owner) close();
		} else if (event.key === 'Enter') press(item, button, event.shiftKey);
		else if (event.key === ' ' && options.many) take(item);
		else if (event.key.length === 1) {
			const numbered = shown.find(each => each.row.number === event.key);
			if (event.key !== ' ' && numbered) press(numbered);
			else {
				const now = Date.now(); typed = now - typedAt > 1000 ? event.key : typed + event.key; typedAt = now;
				const found = shown.findIndex(each => usable(each) && each.row.title.toLowerCase().startsWith(typed.toLowerCase()));
				if (found >= 0) mark(found);
			}
		} else if (event.key !== 'Tab' && event.key !== 'Home' && event.key !== 'End') return;
		event.preventDefault(); event.stopPropagation();
	};
	const keyup = (event: KeyboardEvent) => { if (event.key === 'Shift' && title && options.shift) title.textContent = options.shift(false); };
	const outside = (event: Event) => {
		const target = event.target as Node;
		if (!popup.holds(target) && !options.opener?.contains(target)) close();
	};
	const heard: [string, (event: never) => void][] = [['keydown', keydown], ['keyup', keyup], ['pointerdown', outside]];
	// A list of one of its rows belongs to it. When a key leads out of that one, all of them go.
	endWithFocus(node, () => popup.closeAll(), () => before?.focus({ preventScroll: true }), place => popup.holds(place));
	for (const [name, handler] of heard) document.addEventListener(name, handler as EventListener, true);
	redraw(); root.append(node);
	const box = node.getBoundingClientRect();
	const at = options.at ?? { x: (view.innerWidth - box.width) / 2, y: (view.innerHeight - box.height) / 2 };
	node.style.left = `${Math.max(0, Math.min(at.x, view.innerWidth - box.width - 4))}px`;
	node.style.top = `${Math.max(0, Math.min(at.y, view.innerHeight - box.height - 4))}px`;
	options.owner?.child(popup);
	node.focus({ preventScroll: true });
	return popup;
}

// Asks before a configuration is deleted. Undefined means no.
export function showRunDelete(host: GitDialogHost, name: string): Promise<{ again: boolean } | undefined> {
	return gitDialog(host, { title: 'Confirmation', width: 370, ok: 'Yes', cancel: 'No', mark: 'question', text: `Are you sure you want to delete ${name}?` }, body => {
		const box = gitChoice(host.root.ownerDocument, 'checkbox', "Don't ask again", false); body.append(box.row);
		return { read: () => ({ again: !box.input.checked }) };
	});
}

type RunWay = boolean | 'coverage';
// The kinds of configurations whose coverage can be measured (src/java/run-configuration-runner.js).
const runCovered = new Set(['application', 'spring-boot', 'junit', 'testng']);
const runNoState: RunWidgetState = { configurations: [], selected: null, recent: [], pinned: [], expanded: false, file: null, context: null };
export function createRunWidget(host: RunWidgetHost) {
	const dialogs: GitDialogHost = { root: host.root, get closeDialog() { return host.dialogs.closeDialog; }, set closeDialog(value) { host.dialogs.closeDialog = value; },
		menu: () => undefined, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) };
	let state = runNoState, popup: RunPopup | undefined, closeList: (() => void) | undefined, told = '', gone = false;
	const fail = (task: Promise<unknown>) => { void task.catch(error => { const text = error instanceof Error ? error.message : String(error); if (text && text !== 'Canceled') host.say(error); }); };
	const by = (id: string | null) => state.configurations.find(item => item.id === id), chosen = () => by(state.selected);
	const program = (item: { name: string }) => host.programs().find(each => each.configuration === item.name);
	// The program of the file in the editor, when that file is what runs.
	const fileProgram = () => { const path = host.file(); return host.programs().find(each => !!each.main && path.endsWith(`/${each.main.replace(/\$.*$/u, '').replaceAll('.', '/')}.java`)); };
	// `way` is true for the debugger and 'coverage' to see which lines run.
	const request = (way: RunWay) => ({ debug: way === true, ...way === 'coverage' && { coverage: true } });
	const launch = (way: RunWay, id: string | null = state.selected) => fail(host.run('rocketbrain.java.runWidget.run', { id, ...request(way) }));
	const launchContext = (way: RunWay) => fail(host.run('rocketbrain.java.runWidget.run', { id: null, ...request(way), context: true }));
	const cover = (item: RunWidgetConfiguration) => ({ title: `Run '${item.name}' with Coverage`, icon: 'shield', ...runCovered.has(item.type) ? { run: () => launch('coverage', item.id) } : {} });
	const select = (id: string | null) => fail(host.run('rocketbrain.java.runWidget.select', id));
	const remove = (item: RunWidgetConfiguration) => fail((async () => {
		if (host.read(runWidgetAskStorageKey) !== 'never') {
			const answer = await showRunDelete(dialogs, item.name); if (!answer) return;
			if (!answer.again) host.write(runWidgetAskStorageKey, 'never');
		}
		await host.run('rocketbrain.java.runWidget.remove', item.id);
	})());
	const save = (id: string) => fail(host.run('rocketbrain.java.runWidget.save', id));

	// The rows of an editor's menu name the test at the caret, else its class.
	const subjectHere = (): string => {
		const own = state.context!, line = own.tests && host.caret?.(); if (!own.tests) return own.id ? own.name : `${own.name}.main()`;
		return own.tests.filter(item => line !== undefined && item.from <= line && line <= item.to).sort((a, b) => a.to - a.from - b.to + b.from)[0]?.name ?? own.name;
	};
	const names = (): RunNames | undefined => {
		if (!host.ready()) { const script = host.script(); return script === undefined ? undefined : { off: false, run: `Run '${script}'`, debug: `Debug '${script}'`, coverage: `Run '${script}' with Coverage`, stop: 'Stop', context: script }; }
		const item = chosen(), running = host.programs(), subject = item?.name ?? (state.file?.runnable ? state.file.name : undefined), again = item && program(item);
		const last = running.at(-1), whole = `Rerun '${runTypeNames[item?.type ?? ''] ?? 'Application'}: ${subject}'`;
		const all = { off: subject === undefined,
			run: subject === undefined ? runNothing : again?.kind === 'run' ? whole : `Run '${subject}'`,
			debug: subject === undefined ? runNothing : again?.kind === 'debug' ? whole : `Debug '${subject}'`,
			coverage: subject === undefined ? runNothing : `Run '${subject}' with Coverage`,
			stop: running.length > 1 ? 'Stop…' : last ? `Stop '${last.name}'` : 'Stop' };
		// Read when a menu opens: the caret has moved by then.
		return state.context ? { ...all, ...state.context.tests && { tests: true }, get context() { return subjectHere(); } } : all;
	};

	const draw = () => {
		const item = chosen(), { run, debug } = host.buttons(), now = names();
		const icon = host.widget.querySelector<HTMLElement>('.codicon'), label = item?.name ?? 'Current File';
		if (icon) { icon.className = `codicon codicon-${runTypeIcons[item?.type ?? ''] ?? 'window'}`; icon.hidden = !item; icon.classList.toggle('rb-faint', item?.temporary === true); }
		host.widget.querySelector('.rb-workbench-label')!.textContent = label;
		host.widget.title = 'Run / Debug Configurations'; host.widget.setAttribute('aria-label', `${label}, Run / Debug Configurations`); host.widget.setAttribute('aria-haspopup', 'menu');
		if (now && host.ready()) for (const [button, name, key] of [[run, now.run, 'Shift+F10'], [debug, now.debug, 'Shift+F9']] as const) if (button) {
			button.disabled = now.off; button.setAttribute('aria-label', name); button.title = now.off ? name : `${name} ${key}`;
		}
		const text = JSON.stringify(now) ?? ''; if (text !== told) { told = text; host.named(now); }
	};

	const menuFor = (item: RunWidgetConfiguration, at: { x: number; y: number }, owner?: RunPopup) => {
		openRunPopup(host.root, { label: `${item.name} actions`, at, owner, entries: () => [
			cover(item), { title: 'Edit…', run: () => host.edit(item.id) },
			...item.temporary ? [{ title: 'Save Configuration', run: () => save(item.id) }] : [], { title: 'Delete', run: () => remove(item) },
			{ title: state.pinned.includes(item.id) ? 'Unpin' : 'Pin', stay: 'owner', run: () => fail(host.run('rocketbrain.java.runWidget.pin', { id: item.id, pinned: !state.pinned.includes(item.id) })) },
		] });
	};
	const row = (item: RunWidgetConfiguration): RunPopupRow => {
		const live = program(item), over = (run: () => void) => () => { popup?.close(); run(); };
		return { title: item.name, icon: runTypeIcons[item.type] ?? 'window', faint: item.temporary, live: !!live, run: () => select(item.id), buttons: [
			...live ? [{ label: `Rerun '${item.name}'`, icon: 'debug-rerun', tone: 'go' as const, run: over(() => launch(live.kind === 'cover' ? 'coverage' : live.kind === 'debug', item.id)) }, { label: `Stop '${item.name}'`, icon: 'debug-stop', tone: 'halt' as const, run: over(() => live.stop()) }]
				: [{ label: `Run '${item.name}'`, icon: 'play', tone: 'go' as const, run: over(() => launch(false, item.id)) }, { label: `Debug '${item.name}'`, icon: 'debug-alt', tone: 'go' as const, run: over(() => launch(true, item.id)) }],
			{ label: 'More Actions', icon: 'kebab-vertical', run: beside => menuFor(item, beside(), popup) }] };
	};
	// Up to four configurations stand in one list. More of them are grouped: the pinned ones, the ones that ran last, and all.
	const entries = (): RunPopupEntry[] => {
		const all = state.configurations, some = (ids: string[]) => ids.flatMap(id => by(id) ?? []), pinned = some(state.pinned);
		const result: RunPopupEntry[] = [];
		if (pinned.length) result.push({ caption: 'Pinned' }, ...pinned.map(row), '-');
		if (all.length < 5) { const rest = all.length > 2 ? all : all.filter(item => !pinned.includes(item)); result.push(...rest.map(row), ...rest.length ? ['-' as const] : []); }
		else {
			const recent = some(state.recent).filter(item => !pinned.includes(item)).slice(0, 5);
			if (recent.length) result.push({ caption: 'Recent Configurations' }, ...recent.map(row), '-');
			result.push({ title: 'All Configurations', count: all.length, group: state.expanded, stay: 'all', run: () => {
				state = { ...state, expanded: !state.expanded }; fail(host.run('rocketbrain.java.runWidget.expand', state.expanded)); popup?.redraw();
			} }, ...state.expanded ? all.map(row) : [], '-');
		}
		const file: RunPopupRow = { title: 'Current File', run: () => select(null) };
		if (state.file?.runnable) file.buttons = [{ label: `Run '${state.file.name}'`, icon: 'play', tone: 'go', run: () => { popup?.close(); select(null); launch(false, null); } },
			{ label: `Debug '${state.file.name}'`, icon: 'debug-alt', tone: 'go', run: () => { popup?.close(); select(null); launch(true, null); } },
			{ label: 'More Actions', icon: 'kebab-vertical', run: beside => { openRunPopup(host.root, { label: 'Current File actions', at: beside(), owner: popup, entries: fileRows }); } }];
		return [...result, file, '-', { title: 'Edit Configurations…', run: () => host.edit(state.selected ?? undefined) }];
	};
	const fileRows = (): RunPopupEntry[] => [{ title: `Run '${state.file!.name}' with Coverage`, icon: 'shield', run: () => { popup?.close(); select(null); launch('coverage', null); } }, { title: 'Run with Parameters…', icon: 'edit' }];
	// At the lower edge of the title bar.
	const below = (button: HTMLElement) => { const bar = button.closest('.rb-workbench-header') ?? button; return { x: button.getBoundingClientRect().left + 2, y: bar.getBoundingClientRect().bottom }; };
	const open = (label: string, button: HTMLElement, rows: () => RunPopupEntry[]) => {
		const again = popup?.node.getAttribute('aria-label') === label; popup?.close(); if (again) return;
		button.setAttribute('aria-expanded', 'true');
		popup = openRunPopup(host.root, { label, at: below(button), opener: button, entries: rows, closed: () => { popup = undefined; button.setAttribute('aria-expanded', 'false'); } });
	};

	const more = (button: HTMLElement) => open('More Actions', button, () => {
		const item = chosen();
		if (item) return [cover(item), '-', { caption: 'Configuration' }, { title: 'Edit…', run: () => host.edit(item.id) },
			...item.temporary ? [{ title: 'Save Configuration', run: () => save(item.id) }] : [], { title: 'Delete', run: () => remove(item) }];
		if (!state.file?.runnable) return [{ title: 'Nothing here' }];
		const [coverage, parameters] = fileRows(); return [coverage, '-', parameters];
	});

	// Run… and Debug…: every configuration, and the one that the file in the editor would get. 1 is the chosen one, 2 the file's.
	const pick = (debug: boolean) => {
		if (!host.ready()) return;
		popup?.close();
		const start = (id: string | null | undefined, way: RunWay) => id === undefined ? launchContext(way) : launch(way, id), own = state.context, extra = own && !own.id ? own : undefined;
		const menu = (name: string, id: string | undefined, temporary: boolean) => (beside: () => { x: number; y: number }) => {
			openRunPopup(host.root, { label: `${name} actions`, at: beside(), width: 161, owner: popup, entries: () => [
				{ title: 'Run', icon: 'play', run: () => start(id, false) }, { title: 'Debug', icon: 'debug-alt', run: () => start(id, true) }, { title: 'Cover', icon: 'shield', ...!id || runCovered.has(by(id)?.type ?? '') ? { run: () => start(id, 'coverage') } : {} }, '-',
				{ title: 'Edit…', icon: 'edit', ...id ? { run: () => host.edit(id) } : {} }, ...temporary ? [{ title: 'Save Configuration', icon: 'save', ...id ? { run: () => save(id) } : {} }] : [],
				{ title: 'Delete', icon: 'close', ...id ? { run: () => remove(by(id)!) } : {} }] });
		};
		const line = (name: string, id: string | undefined, number: string | undefined, look: Partial<RunPopupRow>, temporary: boolean): RunPopupRow => ({ title: name, number: number ?? '', ...look,
			run: shift => start(id, debug !== shift), buttons: [{ label: 'More Actions', icon: 'kebab-vertical', run: menu(name, id, temporary) }] });
		const rows = state.configurations.map(item => line(item.name, item.id, item.id === state.selected ? '1' : item.id === own?.id ? '2' : undefined,
			{ icon: runTypeIcons[item.type] ?? 'window', faint: item.temporary }, item.temporary === true));
		const selected = state.configurations.findIndex(item => item.id === state.selected);
		popup = openRunPopup(host.root, { label: debug ? 'Debug' : 'Run', title: debug ? 'Debug' : 'Run', width: 194, footer: debug ? 'Hold Shift to Run' : 'Hold Shift to Debug',
			shift: held => held !== debug ? 'Debug' : 'Run', chosen: selected >= 0 ? selected + 1 : extra ? rows.length + 1 : 0, closed: () => { popup = undefined; },
			entries: () => [{ title: 'Edit Configurations…', number: '0', icon: 'edit', run: () => host.edit(state.selected ?? undefined) }, '-', ...rows,
				...extra ? ['-' as const, line(extra.name, undefined, '2', { icon: 'window' }, true)] : []] });
	};

	// Show Running List: a small box at the top right with the programs that run now.
	const list = () => {
		closeList?.(); const running = host.programs(); if (!running.length) return;
		const document = host.root.ownerDocument, box = document.createElement('div');
		const leave = () => { closeList = undefined; box.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true); };
		const outside = (event: Event) => { if (!box.contains(event.target as Node)) leave(); }, escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); leave(); } };
		closeList = leave; box.className = 'rb-running-list'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Running List');
		const head = document.createElement('div'), foot = document.createElement('div'); head.className = 'rb-running-list-head'; head.textContent = 'Running List'; foot.className = 'rb-running-list-foot'; foot.textContent = 'Click to navigate';
		box.append(head, ...running.map(item => {
			const link = document.createElement('button'), icon = document.createElement('span'); link.type = 'button'; link.className = 'rb-running-list-row'; icon.className = `codicon codicon-${item.kind === 'debug' ? 'debug-alt' : 'play'}`;
			link.append(icon, item.name); link.addEventListener('click', () => { leave(); host.show(item); }); return link;
		}), foot);
		host.root.append(box); document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape, true);
	};

	return {
		get state() { return state; },
		update(next: RunWidgetState) { if (gone || !next || !Array.isArray(next.configurations)) return; state = next; draw(); },
		// Asks the extension, which may still be starting.
		async refresh() {
			if (!host.ready()) return;
			try { const next = await host.run<RunWidgetState>('rocketbrain.java.runWidget.state'); if (next) this.update(next); } catch { /* It sends its state when it has started. */ }
		},
		draw, pick, more, list, launch, fileProgram,
		running: () => { const item = chosen(); return item ? program(item) : state.file?.runnable ? fileProgram() : undefined; },
		open: () => open('Run / Debug Configurations', host.widget, entries),
		edit: () => host.edit(state.selected ?? undefined),
		context: launchContext,
		dispose() { gone = true; popup?.close(); closeList?.(); },
	};
}
// END ROCKETBRAIN RUN WIDGET
