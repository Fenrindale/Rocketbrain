import { debugExit, debugOwner } from './rocketbrainDebugWindow.js';
import type { createDebugWindows, DebugRun } from './rocketbrainDebugWindow.js';
import { createGitTree, gitButton, gitChoice, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { gitSash } from './rocketbrainGitWindow.js';
import { runcKindOf, runcKinds } from './rocketbrainRunConfigurations.js';
import { openRunPopup, showRunDelete } from './rocketbrainRunWidget.js';
import type { RunWidgetConfiguration, RunWidgetState } from './rocketbrainRunWidget.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN SERVICES WINDOW
// The Services tool window as IntelliJ IDEA 2026.3 shows it (docs/desktop-03290-services.md): the run configurations of the
// types that were added to it as a tree at the left, and at the right what the chosen one wrote. The programs themselves run
// in the Run and Debug code (rocketbrainDebugWindow.ts).

export type ServiceState = 'running' | 'failed' | 'finished';
/** One run of a configuration: `order` tells several of them apart. */
export interface ServiceRun {
	readonly id: string; readonly order: number; readonly state: ServiceState; readonly detail?: string;
	show(box: HTMLElement): void; focus(): void; stop(): void; start(debug: boolean): void; clear(): void; drop(): void;
}
export interface ServicesHost extends GitDialogHost {
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	state(): RunWidgetState;
	runs(): ServiceRun[];
	// The types that are shown here changed, so the programs that run now may move.
	sorted(): void;
	say(error: unknown): void;
	read(): string | null; write(value: string): void; workspace(): string;
}
const servicesFlags = ['byService', 'byType', 'byStatus', 'running', 'failed', 'finished', 'idle', 'single', 'opened', 'active', 'tree', 'twice', 'fresh'] as const;
type ServicesFlag = typeof servicesFlags[number];
export interface ServicesStore extends Record<ServicesFlag, boolean> { types: string[]; hidden: string[]; known: Record<string, string[]>; left: number }
export const servicesStorageKey = 'rocketbrain.workbench.services.v1';
const servicesStored = (raw: string | null): Record<string, Partial<ServicesStore>> => { try { const value = JSON.parse(raw ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; } };
const servicesNames = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 500) : [];
// Kept for each project. The types of the empty name are those a new project starts with.
export function readServices(raw: string | null, workspace: string): ServicesStore {
	const all = servicesStored(raw), saved = all[workspace] ?? {}, flag = (name: ServicesFlag) => typeof saved[name] === 'boolean' ? saved[name] as boolean : !['byService', 'byStatus', 'single', 'opened', 'fresh'].includes(name);
	const known = saved.known && typeof saved.known === 'object' ? saved.known : {};
	return { ...Object.fromEntries(servicesFlags.map(name => [name, flag(name)])) as Record<ServicesFlag, boolean>, types: servicesNames(saved.types ?? all['']?.types ?? ['http']), hidden: servicesNames(saved.hidden),
		known: Object.fromEntries(Object.entries(known).slice(0, 50).map(([type, ids]) => [type, servicesNames(ids)])), left: typeof saved.left === 'number' && saved.left >= 120 && saved.left <= 1600 ? saved.left : 390 };
}
export function writeServices(raw: string | null, workspace: string, store: Partial<ServicesStore>): string {
	const { [workspace]: before, ...rest } = servicesStored(raw), usual = rest['']; delete rest['']; void before;
	return JSON.stringify({ ...usual && workspace !== '' ? { '': usual } : {}, ...Object.fromEntries(Object.entries(rest).slice(-40)), [workspace]: store });
}

/** What a row of the tree stands for: the configurations below it, and for one of them its run. */
export interface ServiceNode { type?: string; items: RunWidgetConfiguration[]; item?: RunWidgetConfiguration; run?: ServiceRun }
const serviceStates = [['running', 'Running', 'play', 'var(--vscode-debugIcon-startForeground, #57965c)'], ['failed', 'Failed', 'error', 'var(--vscode-editorError-foreground)'], ['finished', 'Finished', 'refresh', undefined], ['idle', 'Not Started', 'gear', undefined]] as const;
const serviceGreen = 'var(--vscode-debugIcon-startForeground, #57965c)', serviceDebugs = new Set(['application', 'spring-boot', 'junit', 'testng', 'jar', 'remote', 'compound']);
const serviceIcon = (type: string) => runcKindOf(type)?.icon ?? 'gear', serviceLabel = (type: string) => runcKindOf(type)?.label ?? type;
const serviceShown = (item: RunWidgetConfiguration, store: ServicesStore) => !store.hidden.includes(item.id) && (!store.known[item.type] || store.known[item.type].includes(item.id));
// Those of the project that have a configuration, in the order of the Add New Configuration list.
export const serviceTypes = (state: RunWidgetState, store: ServicesStore): string[] => { const used = new Set(state.configurations.map(item => item.type)), order = runcKinds.map(kind => kind.id);
	return store.types.filter(type => used.has(type)).sort((a, b) => order.indexOf(a) - order.indexOf(b)); };
export function serviceRows(state: RunWidgetState, runs: readonly ServiceRun[], store: ServicesStore): GitTreeRow[] {
	interface Entry { item: RunWidgetConfiguration; run?: ServiceRun; state: ServiceState | 'idle'; key: string }
	const entries = (type: string): Entry[] => state.configurations.filter(item => item.type === type && serviceShown(item, store)).flatMap((item): Entry[] => {
		const own = runs.filter(run => run.id === item.id).sort((a, b) => a.order - b.order); if (!own.length) return [{ item, state: 'idle', key: `item:${item.id}` }];
		return own.map((run, index) => ({ item, run, state: run.state, key: index ? `item:${item.id}:${run.order}` : `item:${item.id}` }));
	}).filter(entry => store[entry.state]);
	const items = (list: readonly Entry[]) => [...new Set(list.map(entry => entry.item))], data = (node: ServiceNode) => node;
	const leaf = ({ item, run, key }: Entry): GitTreeRow => ({ key, text: item.name, icon: `${serviceIcon(item.type)}${run?.state === 'running' ? ' rb-dbg-live' : ''}${item.temporary ? ' rb-faint' : ''}`, className: run ? 'rb-svc-ran' : '', detail: run?.detail || undefined, data: data({ items: [item], item, run }) });
	const folders = (list: Entry[], at: string): GitTreeRow[] => {
		const names = [...new Set(list.flatMap(entry => entry.item.folder || []))];
		return [...names.map((name): GitTreeRow => { const inside = list.filter(entry => entry.item.folder === name); return { key: `folder:${at}:${name}`, text: name, icon: 'folder', rows: inside.map(leaf), data: data({ items: items(inside) }) }; }), ...list.filter(entry => !entry.item.folder).map(leaf)];
	};
	const states = (list: Entry[], at: string) => !store.byStatus ? folders(list, at) : serviceStates.flatMap(([id, text, icon, color]): GitTreeRow[] => {
		const inside = list.filter(entry => entry.state === id); return inside.length ? [{ key: `state:${at}:${id}`, text, icon, color, rows: folders(inside, `${at}:${id}`), data: data({ items: items(inside) }) }] : []; });
	const types = serviceTypes(state, store), all = types.flatMap(entries);
	const rows = !store.byType ? states(all, '') : types.map((type): GitTreeRow => { const inside = entries(type), below = states(inside, type); return { key: `type:${type}`, text: serviceLabel(type), icon: serviceIcon(type), rows: below.length ? below : undefined, data: data({ type, items: items(inside) }) }; });
	return store.byService && rows.length ? [{ key: 'service', text: 'Run Dashboard', icon: 'play', color: serviceGreen, rows, data: data({ items: items(all) }) }] : rows;
}
const serviceRow = (rows: readonly GitTreeRow[], key: string): GitTreeRow | undefined => { for (const row of rows) { const found = row.key === key ? row : row.rows && serviceRow(row.rows, key); if (found) return found; } return undefined; };

/** Configure Services Tool Window: which types run in Services, and which in Run and Debug. */
export function showServicesConfigure(host: GitDialogHost, types: readonly string[], options: { title: string; more?(): void }): Promise<string[] | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<string[]>(host, { title: options.title, width: 609, height: 677 }, body => {
		body.classList.add('rb-svc-configure'); let chosen = new Set(types);
		const rows = (inside: boolean): GitTreeRow[] => runcKinds.filter(kind => chosen.has(kind.id) === inside).map(kind => ({ key: kind.id, text: kind.label, icon: kind.icon }));
		const here = createGitTree(document, { label: 'Services tool window', many: true, select: () => press() }), there = createGitTree(document, { label: 'Separate tool windows', many: true, closed: new Set(['all']), select: () => press() });
		// Docker and language servers are services of the original that Rocketbrain doesn't have.
		const missing = [['docker', 'Docker', 'package'], ['registries', 'Docker Registries', 'server'], ['lsp', 'Language Servers (LSP)', 'server-process']].map(([key, text, icon]): GitTreeRow => ({ key: `-${key}`, text, icon, className: 'rb-svc-missing' }));
		const draw = () => { here.show([...missing, { key: 'all', text: 'Run/Debug Configuration Types', icon: 'play', color: serviceGreen, rows: rows(true) }]); there.show([{ key: 'all', text: 'Run/Debug', icon: 'play', color: serviceGreen, rows: rows(false) }]); press(); };
		const taken = (tree: typeof here, inside: boolean) => { const keys = tree.picked().map(row => row.key); return keys.includes('all') ? rows(inside).map(row => row.key) : keys.filter(key => !key.startsWith('-')); };
		const move = (tree: typeof here, inside: boolean) => { for (const type of taken(tree, inside)) if (inside) chosen.delete(type); else chosen.add(type); draw(); };
		const button = (text: string, run: () => void) => { const item = gitPart(document, 'button', 'rb-dialog-button', text); item.type = 'button'; item.addEventListener('click', run); return item; };
		const out = button('Exclude >', () => move(here, true)), back = button('< Include', () => move(there, false));
		const press = () => { out.disabled = !taken(here, true).length; back.disabled = !taken(there, false).length; };
		const side = (caption: string, tree: HTMLElement) => { const part = gitPart(document, 'div', 'rb-svc-configure-side'); part.append(gitPart(document, 'div', '', caption), tree); return part; };
		const middle = gitPart(document, 'div', 'rb-svc-configure-middle'), both = gitPart(document, 'div', 'rb-svc-configure-both'); middle.append(out, back); both.append(side('Services tool window:', here.node), middle, side('Separate tool windows:', there.node));
		body.append(both, gitPart(document, 'div', 'rb-svc-configure-note', 'What is excluded has a tool window of its own; the output of an excluded type goes to Run or Debug.'));
		if (options.more) { const link = gitPart(document, 'button', 'rb-cov-link', 'Configure for new projects…'); link.type = 'button'; link.addEventListener('click', options.more); body.append(link); }
		draw(); return { focus: here.node, read: () => [...chosen] };
	});
}

interface ServiceTab { title: string; icon: string; keys: string[] }
export function createServicesWindow(host: ServicesHost) {
	const document = host.root.ownerDocument, view = document.defaultView!, node = gitPart(document, 'div', 'rb-gitw rb-svc'), store = readServices(host.read(), host.workspace());
	let place = host.workspace(), all: GitTreeRow[] = [], tabs: ServiceTab[] = [], active: ServiceTab | undefined, wanted = '', strip: HTMLElement | undefined, aim: HTMLButtonElement | undefined, header: HTMLButtonElement | undefined, opened = '', alone = false;
	const save = () => host.write(writeServices(host.read(), place, store)), fail = (task: Promise<unknown>) => { void task.catch(host.say); };
	const button = (icon: string, label: string, run: (button: HTMLButtonElement) => void, look = '') => gitButton(document, icon, label, run, `rb-dbg-button${look ? ` ${look}` : ''}`);
	const nodes = () => tree.picked().map(row => row.data as ServiceNode), items = (list = nodes()) => [...new Set(list.flatMap(each => each.items))];
	const runs = (list: readonly RunWidgetConfiguration[]) => { const ids = new Set(list.map(item => item.id)); return host.runs().filter(run => ids.has(run.id)); };
	const of = (list: readonly ServiceNode[]) => list.length === 1 && list[0].run ? [list[0].run] : runs(items([...list]));
	const toggle = (name: ServicesFlag) => { store[name] = !store[name]; save(); draw(); if (name === 'tree' && node.isConnected) (left.hidden ? node : tree.node).focus(); };

	// What can be done with the chosen rows.
	const start = (list: readonly RunWidgetConfiguration[], debug: boolean) => { for (const item of list) if (!debug || serviceDebugs.has(item.type)) fail(host.run('rocketbrain.java.runWidget.run', { id: item.id, debug })); };
	const stop = (list: readonly ServiceNode[]) => { for (const run of of(list)) if (run.state === 'running') run.stop(); };
	const source = (item: RunWidgetConfiguration | undefined) => { if (item) fail(host.run('rocketbrain.java.runWidget.source', item.id)); };
	const edit = (item: RunWidgetConfiguration | undefined, copy = false) => { if (item) fail(host.run('rocketbrain.desktop.runConfigurationsDialog', { selectedId: item.id, edit: true, ...copy && { copy: true } })); };
	const setTypes = (types: readonly string[]) => { store.types = [...new Set(types)]; save(); host.sorted(); draw(); };
	const remove = (list: readonly ServiceNode[]) => fail((async () => {
		const types = list.flatMap(each => each.type ?? []);
		if (types.length) { if (await showGitConfirm(host, { title: 'Remove', text: `Remove ${types.map(serviceLabel).join(', ')} from Services?`, ok: 'Remove', cancel: 'No', mark: 'warning' })) setTypes(store.types.filter(type => !types.includes(type))); return; }
		const own = items([...list]); if (!own.length) return;
		const yes = own.length === 1 ? await showRunDelete(host, own[0].name) : await showGitConfirm(host, { title: 'Confirmation', text: `Are you sure you want to delete ${own.length} configurations?`, ok: 'Yes', cancel: 'No' });
		if (yes) for (const item of own) await host.run('rocketbrain.java.runWidget.remove', item.id);
	})());
	const group = (list: readonly RunWidgetConfiguration[]) => fail((async () => {
		const name = await gitDialog<string>(host, { title: 'Group Configurations', width: 362 }, (body, frame) => {
			const input = gitInput(document, '', 'Group name'), caption = gitPart(document, 'div', 'rb-gitd-caption', 'Group name:'), check = () => { frame.accept.disabled = !input.value.trim(); }; input.addEventListener('input', check); check(); body.append(caption, input);
			return { focus: input, read: () => input.value.trim() || undefined };
		});
		if (name) await host.run('rocketbrain.java.runWidget.group', { ids: list.map(item => item.id), folder: name });
	})());
	const openTab = (rows: readonly GitTreeRow[]) => { if (!rows.length) return; const tab: ServiceTab = { title: rows.map(row => row.text).join(', '), icon: rows[0].icon ?? 'gear', keys: rows.map(row => row.key) }; tabs.push(tab); choose(tab); };
	const leaves = (row: GitTreeRow): GitTreeRow[] => (row.data as ServiceNode).item ? [row] : (row.rows ?? []).flatMap(leaves);
	const openEach = (rows: readonly GitTreeRow[]) => { for (const row of rows.flatMap(leaves)) openTab([row]); };
	const openTypes = (rows: readonly GitTreeRow[]) => { for (const type of new Set(rows.flatMap(row => (row.data as ServiceNode).items.map(item => item.type)))) { const row = serviceRow(all, `type:${type}`); if (row) openTab([row]); } };
	const close = (tab: ServiceTab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); if (active === tab) { active = undefined; wanted = tab.keys[0]; } draw(); };
	const choose = (tab: ServiceTab | undefined) => { active = tab; tree.clear(); draw(); };
	const tabRows = (rows: readonly GitTreeRow[]) => [{ title: 'Open in New Tab', run: () => openTab(rows) }, { title: 'Open Each in New Tab', run: () => openEach(rows) }, { title: 'Open Each Type in New Tab', ...store.byType ? { run: () => openTypes(rows) } : {} }];
	const menu = (rows: readonly GitTreeRow[]): RecordedMenuEntry[] => {
		const list = rows.map(row => row.data as ServiceNode), own = items([...list]), one = list.length === 1 ? list[0].item : undefined, kinds = [...new Set(own.map(item => item.type))], plain = list.every(each => each.item), content = of(list);
		const way: RecordedMenuEntry[] = [{ title: 'Run', key: 'Ctrl+Shift+F10', ...own.length ? { run: () => start(own, false) } : {} }, { title: 'Debug', ...own.some(item => serviceDebugs.has(item.type)) ? { run: () => start(own, true) } : {} }, '-'];
		const fresh: RecordedMenuEntry = { title: 'Open Running Configuration in New Tab', ...store.fresh ? { checked: true } : {}, run: () => toggle('fresh') }, last: RecordedMenuEntry[] = [...tabRows(rows), '-', { title: 'Delete…', key: 'Delete', run: () => remove(list) }];
		if (!plain) return [...way, fresh, '-', ...last];
		const when = (run: (() => void) | false | undefined) => run ? { run } : {}, over = content.filter(run => run.state !== 'running');
		return [...way, { title: 'Edit Configuration…', key: 'Shift+F4', ...when(one && (() => edit(one))) }, { title: 'Copy Configuration…', key: 'Ctrl+D', ...when(one && (() => edit(one, true))) }, '-',
			{ title: 'Hide Configuration', run: () => { store.hidden.push(...own.map(item => item.id)); save(); draw(); } }, { title: 'Remove Configuration Type from Services', run: () => setTypes(store.types.filter(type => !kinds.includes(type))) }, fresh, '-',
			...content.length ? [{ title: 'Clear Console', run: () => { for (const run of content) run.clear(); } }, { title: 'Clear Content', ...when(over.length > 0 && (() => { for (const run of over) run.drop(); })) }, '-' as const] : [],
			{ title: 'Group Configurations…', run: () => group(own) }, '-', ...last, '-', { title: 'Jump to Source', key: 'F4', ...when(one && (() => source(one))) }];
	};
	const add = () => {
		const at = plus.getBoundingClientRect(), titles = new Map(runcKinds.map(kind => [kind.label, kind.id]));
		openRunPopup(host.root, { label: 'Add Configuration', title: 'Add Configuration', width: 234, at: { x: at.left, y: at.bottom + 2 }, opener: plus, footer: 'Ctrl+Click takes several types', many: names => setTypes([...store.types, ...names.map(name => titles.get(name)!)]),
			entries: () => runcKinds.map(kind => ({ title: kind.label, icon: kind.icon, ...kind.live ? { run: () => undefined } : {} })) });
	};
	const configure = () => fail((async () => {
		const types = await showServicesConfigure(host, store.types, { title: 'Configure Services Tool Window', more: () => fail((async () => {
			const next = await showServicesConfigure(host, readServices(host.read(), '').types, { title: 'Configure Services Tool Window for New Projects' }); if (next) host.write(writeServices(host.read(), '', { types: next }));
		})()) });
		if (types) setTypes(types);
	})());

	// The tree with its buttons.
	const left = gitPart(document, 'div', 'rb-svc-left'), bar = gitPart(document, 'div', 'rb-dbg-bar rb-svc-bar'), right = gitPart(document, 'div', 'rb-svc-right'), blank = gitPart(document, 'div', 'rb-svc-blank'), closed = new Set<string>();
	const below = (made: HTMLButtonElement) => { const box = made.getBoundingClientRect(); return { x: box.left, y: box.bottom + 2 }; };
	const plus = button('add', 'Add Service', made => host.menu(below(made), 'Add Service', [{ title: 'Run Configuration…', run: add }, { title: 'Docker Registry…' }, { title: 'Docker', rows: [{ title: 'Docker Connection…' }] }])); plus.title = 'Add Service Alt+Insert';
	const flag = (title: string, name: ServicesFlag): RecordedMenuEntry => ({ title, checked: store[name], run: () => toggle(name) });
	const eye = button('eye', 'View Options', made => host.menu(below(made), 'View Options', [{ title: 'Group Services by Type', key: 'Ctrl+Alt+T', ...store.byService ? { checked: true } : {}, run: () => toggle('byService') },
		...serviceTypes(host.state(), store).length ? ['-' as const, { title: 'Run Configurations', rows: [{ caption: 'Group' }, flag('Type', 'byType'), flag('Status', 'byStatus'), { caption: 'Show' }, flag('Running', 'running'), flag('Failed', 'failed'), flag('Finished', 'finished'), flag('Not Started', 'idle')] }] : []]));
	const fresh = button('empty-window', 'Open in New Tab', made => { const rows = tree.picked(), at = below(made); openRunPopup(host.root, { label: 'Open in New Tab', at, opener: made, width: rows.length ? 234 : 314, footer: 'A row can be dragged to the header too', entries: () => rows.length ? tabRows(rows).map(row => ({ title: row.title, run: row.run })) : [{ title: 'Nothing here' }] }); });
	bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Services');
	const keys = (event: KeyboardEvent): boolean => {
		const list = nodes(), own = items(list), one = list.length === 1 ? list[0].item : undefined, combination = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code.replace(/^Key/u, '')}`;
		const run: (() => void) | undefined = { 'Ctrl+Shift+F10': () => start(own, false), 'Shift+F4': () => edit(one), 'Ctrl+D': () => edit(one, true), Delete: () => { if (list.length) remove(list); }, F4: () => source(one), 'Alt+Insert': () => plus.click(), 'Ctrl+Alt+T': () => toggle('byService'), 'Ctrl+Shift+T': () => toggle('tree') }[combination];
		run?.(); return !!run;
	};
	const tree = createGitTree(document, { label: 'Services', many: true, closed, openAny: false, select: () => { if (!drawing) content(); }, key: keys, menu: (rows, point) => host.menu(point, 'Services', menu(rows)),
		open: row => { const { item } = row.data as ServiceNode; if (item) if (store.twice) start([item], false); else source(item); } });
	let drawing = false;
	// The keys of the window itself also work beside the tree, and while it is hidden.
	node.tabIndex = -1; node.addEventListener('keydown', event => { if (!event.defaultPrevented && ['KeyT', 'Insert'].includes(event.code) && (event.altKey || event.shiftKey) && keys(event)) { event.preventDefault(); event.stopPropagation(); } });
	tree.node.addEventListener('click', event => { if (store.single && event.button === 0 && !event.ctrlKey && !event.shiftKey) source(nodes()[0]?.item); });
	// A row that is dropped on the title opens in a tab.
	tree.node.addEventListener('pointerdown', from => {
		if (from.button || !(from.target as HTMLElement).closest('.rb-gitw-row')) return;
		const end = (event: PointerEvent) => { view.removeEventListener('pointerup', end, true); const title = header?.parentElement, over = document.elementFromPoint(event.clientX, event.clientY); if (title && over && title.contains(over) && Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > 6) openTab(tree.picked()); };
		view.addEventListener('pointerup', end, true);
	});
	bar.append(plus, eye, fresh, gitPart(document, 'span', 'rb-dbg-line-between'), button('expand-all', 'Expand All', () => tree.setAll(true)), button('collapse-all', 'Collapse All', () => tree.setAll(false)));
	const link = (text: string, run?: () => void) => { const item = gitPart(document, 'button', 'rb-cov-link', text); item.type = 'button'; item.disabled = !run; if (run) item.addEventListener('click', run); return item; }, first = gitPart(document, 'div', 'rb-svc-blank-row');
	first.append(link('Add service', () => plus.click()), gitPart(document, 'span', 'rb-svc-key', 'Alt+Insert')); blank.append(gitPart(document, 'div', '', 'No services configured.'), link('Connect to Docker or Podman'), first);
	const sash = gitSash(document, true, () => left.offsetWidth, size => { store.left = Math.max(120, Math.round(size)); left.style.width = `${store.left}px`; }, save);
	left.style.width = `${store.left}px`; left.append(bar, blank, tree.node); node.append(left, sash, right);

	// What stands at the right of the tree.
	const put = (...parts: HTMLElement[]) => right.replaceChildren(...parts), message = (text: string) => gitPart(document, 'div', 'rb-dbg-empty rb-dbg-nothing', text);
	const tools = (list: readonly ServiceNode[]) => {
		const own = items([...list]), all = of(list), live = all.some(run => run.state === 'running'), box = gitPart(document, 'div', 'rb-dbg-bar'); box.setAttribute('role', 'toolbar'); box.setAttribute('aria-label', 'Run configurations');
		const go = button('play', 'Run', () => start(own, false), 'rb-dbg-rerun-run'), bug = button('debug-alt', 'Debug', () => start(own, true), 'rb-dbg-rerun-debug'), halt = button('debug-stop', 'Stop', () => stop(list), 'rb-dbg-stop');
		go.disabled = !own.length; bug.disabled = !own.some(item => serviceDebugs.has(item.type)); halt.disabled = !live; box.append(go, bug, halt); return box;
	};
	// All configurations of a type, with boxes for those the tree shows.
	const typePage = (type: string) => {
		const page = gitPart(document, 'div', 'rb-svc-type'), list = gitPart(document, 'div', 'rb-svc-type-list'), side = gitPart(document, 'div', 'rb-svc-type-side'), own = host.state().configurations.filter(item => item.type === type);
		const follow = (of: string) => { const now = host.state().configurations.filter(item => item.type === of); if (store.known[of]) { store.hidden.push(...now.filter(item => !store.known[of].includes(item.id)).map(item => item.id)); delete store.known[of]; } else store.known[of] = now.map(item => item.id); };
		for (const item of own) {
			const { row, input } = gitChoice(document, 'checkbox', item.name, serviceShown(item, store)); row.classList.add('rb-svc-type-row'); input.after(gitPart(document, 'span', `codicon codicon-${serviceIcon(type)}${item.temporary ? ' rb-faint' : ''}`));
			input.addEventListener('change', () => { store.hidden = store.hidden.filter(id => id !== item.id); if (!input.checked) store.hidden.push(item.id); else if (store.known[type] && !store.known[type].includes(item.id)) store.known[type].push(item.id); save(); draw(); }); list.append(row);
		}
		const fresh = gitChoice(document, 'checkbox', 'Show new configurations', !store.known[type]), others = store.types.filter(other => other !== type && !store.known[other] !== !store.known[type]);
		fresh.input.addEventListener('change', () => { follow(type); save(); draw(); }); const every = link('Apply to all types', others.length ? () => { for (const other of others) follow(other); save(); draw(); } : undefined);
		side.append(fresh.row, every); page.append(list, side); return page;
	};
	const content = () => {
		const list = nodes(), run = list.length === 1 ? list[0].run : undefined;
		if (run) { run.show(right); return; }
		if (!list.length) put(message('Choose a service to see its details'));
		else if (list.length === 1 && list[0].type) { const top = right.querySelector('.rb-svc-type-list')?.scrollTop ?? 0; put(tools(list), typePage(list[0].type)); right.querySelector('.rb-svc-type-list')!.scrollTop = top; }
		else put(tools(list), message('Run or stop the selected configurations'));
	};
	// The configuration of the file in the editor.
	const openedItem = () => { const id = host.state().context?.id; return id && serviceTypes(host.state(), store).includes(host.state().configurations.find(item => item.id === id)?.type ?? '') ? id : undefined; };
	const without = (rows: readonly GitTreeRow[], keys: ReadonlySet<string>): GitTreeRow[] => rows.flatMap(row => { if (keys.has(row.key)) return []; const below = row.rows && without(row.rows, keys); return below && !below.length && !(row.data as ServiceNode).type ? [] : [below ? { ...row, rows: below.length ? below : undefined } : row]; });
	const draw = () => {
		if (host.workspace() !== place) { place = host.workspace(); Object.assign(store, readServices(host.read(), place)); tabs = []; active = undefined; }
		all = serviceRows(host.state(), host.runs(), store); tabs = tabs.filter(tab => tab.keys.some(key => serviceRow(all, key))); if (active && !tabs.includes(active)) active = undefined;
		const taken = new Set(tabs.flatMap(tab => tab.keys)), rows = active ? active.keys.flatMap(key => serviceRow(all, key) ?? []) : without(all, taken), empty = !active && !all.length;
		if (wanted && serviceRow(rows, wanted)) { for (let up = parent(rows, wanted); up; up = parent(rows, up.key)) closed.delete(up.key); }
		alone = !!active && rows.length === 1 && !rows[0].rows; drawing = true; tree.show(rows); if (wanted && serviceRow(rows, wanted)) { tree.select(wanted); wanted = ''; } else if (alone) tree.select(rows[0].key); drawing = false;
		blank.hidden = !empty; tree.node.hidden = empty; left.hidden = sash.hidden = alone || !store.tree; content(); drawTabs(); if (aim) aim.disabled = !openedItem();
	};
	const parent = (rows: readonly GitTreeRow[], key: string): GitTreeRow | undefined => { for (const row of rows) { if (row.rows?.some(item => item.key === key)) return row; const found = row.rows && parent(row.rows, key); if (found) return found; } return undefined; };
	const drawTabs = () => {
		if (!strip) return; strip.hidden = !tabs.length;
		const one = (title: string, icon: string | undefined, tab: ServiceTab | undefined) => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`); item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', title);
			item.append(...icon ? [gitPart(document, 'span', `rb-dbg-tab-icon codicon codicon-${icon}`)] : [], gitPart(document, 'span', 'rb-terminal-tab-label', title)); item.addEventListener('click', () => { if (tab !== active) choose(tab); });
			if (tab) { const shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${title}`); shut.addEventListener('click', event => { event.stopPropagation(); close(tab); }); item.append(shut); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } }); }
			return item;
		};
		strip.replaceChildren(...tabs.length ? [one('All Services', undefined, undefined), ...tabs.map(tab => one(tab.title, tab.icon, tab))] : []);
	};
	const reveal = (id: string, order?: number) => {
		const key = order !== undefined && serviceRow(all, `item:${id}:${order}`) ? `item:${id}:${order}` : `item:${id}`, tab = tabs.find(item => item.keys.some(each => { const row = serviceRow(all, each); return row && (row.key === key || !!row.rows && !!serviceRow(row.rows, key)); }));
		if (tab !== active) { active = tab; tree.clear(); } wanted = key; draw();
	};
	draw();
	return {
		node, draw, reveal, add, configure, toggle, option: (name: string) => store[name as ServicesFlag] === true, has: (type: string) => store.types.includes(type), tab: () => active && tabs.indexOf(active),
		// A program started. Its row is chosen, or it gets a tab, as the options say.
		started(id: string, order: number) { all = serviceRows(host.state(), host.runs(), store); if (store.fresh && !tabs.some(tab => tab.keys.includes(`item:${id}`))) { const row = serviceRow(all, `item:${id}`); if (row) { openTab([row]); return; } } if (store.active) reveal(id, order); else draw(); },
		refresh() { draw(); const now = openedItem() ?? ''; if (store.opened && now && now !== opened) reveal(now); opened = now; },
		focus() { const run = nodes()[0]?.run; if (left.hidden && run) run.focus(); else tree.node.focus(); },
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); draw(); },
		header(made: HTMLButtonElement, shown: boolean) {
			const title = made.parentElement; if (!shown || !title) { if (header === made) { strip?.remove(); aim?.remove(); strip = aim = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs rb-dbg-run-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Services'); }
			if (!aim) { aim = gitPart(document, 'button', 'rb-tool-header-options rb-svc-aim codicon codicon-target'); aim.type = 'button'; aim.title = 'Select Opened File'; aim.setAttribute('aria-label', aim.title); aim.disabled = !openedItem(); aim.addEventListener('click', () => { const id = openedItem(); if (id) reveal(id); }); }
			header = made; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); title.insertBefore(aim, made); drawTabs(); }
		},
		dispose() { strip?.remove(); aim?.remove(); node.remove(); },
	};
}

export interface ServicesWorkbench extends Omit<ServicesHost, 'runs' | 'sorted'> {
	// The Run and Debug code, once it has started.
	windows(): ReturnType<typeof createDebugWindows> | undefined;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	pane(): HTMLElement | undefined;
	show(focus: boolean): Promise<unknown>;
}
export function connectServices(workbench: ServicesWorkbench) {
	const kinds = ['services', 'servicesDebug'] as const, made = new WeakMap<DebugRun, ServiceRun>(), codes = new WeakMap<DebugRun, number | undefined>(), drops: { dispose(): void }[] = [];
	// A configuration that was kept after its run has another id; its name tells it.
	const idOf = (run: DebugRun) => { const { configurations } = workbench.state(), owner = debugOwner(run.session); return configurations.some(item => item.id === owner) ? owner! : configurations.find(item => item.name === run.session.configuration.name)?.id ?? owner ?? ''; };
	const side = (run: DebugRun) => workbench.windows()!.side(run.kind);
	const runOf = (run: DebugRun): ServiceRun => {
		let item = made.get(run);
		if (!item) made.set(run, item = {
			get id() { return idOf(run); }, order: run.order,
			get state() { if (!run.ended) return 'running'; if (codes.get(run) === undefined) codes.set(run, debugExit(run.session)); return codes.get(run) && !run.stopping ? 'failed' : 'finished'; },
			get detail() { return run.tests?.detail; },
			show(box) { const own = side(run); own.pick(run); if (own.node.parentElement !== box || box.childElementCount !== 1) { box.replaceChildren(own.node); own.shown(); } },
			focus: () => side(run).focus(), stop: () => void side(run).stopRun(run).catch(workbench.say), start: debug => { side(run).pick(run); side(run).start(debug ? 'debug' : 'run')(); },
			clear: () => side(run).clear(run), drop: () => side(run).remove(run),
		});
		return item;
	};
	const window = createServicesWindow(Object.create(workbench, {
		runs: { value: () => { const windows = workbench.windows(); return windows ? kinds.flatMap(kind => windows.side(kind).runs).map(runOf) : []; } }, sorted: { value: () => workbench.windows()?.sort() },
	}) as ServicesHost);
	const commands: Record<string, () => unknown> = { ...Object.fromEntries((['single', 'opened', 'active', 'tree', 'twice'] as const).map(name => [name, () => window.toggle(name)])), configure: window.configure };
	for (const [name, action] of Object.entries(commands)) drops.push(workbench.command(`rocketbrain.desktop.services.${name}`, action));
	let shows = false;
	return {
		// Whether a configuration runs here, by its type. One that is not stored yet tells the type itself.
		service(program: { id?: string; type?: string; name: string }) {
			const { configurations } = workbench.state(), type = program.type ?? (configurations.find(item => item.id === program.id) ?? configurations.find(item => item.name === program.name))?.type; return !!type && window.has(type);
		},
		picked(run: DebugRun) { if (run.kind !== 'services' && run.kind !== 'servicesDebug') return; if (run.started) window.reveal(idOf(run), run.order); else window.started(idOf(run), run.order); },
		option: window.option, focus: () => window.focus(), show: (focus: boolean) => workbench.show(focus).then(() => { if (focus) window.focus(); }),
		refresh() { if (shows) window.refresh(); },
		// Runs whenever the tool window headers are drawn.
		update(button: HTMLButtonElement, shown: boolean) { window.header(button, shown); if (!shown) { if (window.node.isConnected === false) shows = false; return; } shows = true; window.attach(workbench.pane()?.querySelector<HTMLElement>(':scope > .pane-body') ?? undefined); window.refresh(); },
		dispose() { for (const drop of drops.splice(0)) drop.dispose(); window.dispose(); },
	};
}
// END ROCKETBRAIN SERVICES WINDOW
