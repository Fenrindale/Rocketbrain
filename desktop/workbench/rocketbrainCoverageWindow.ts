import { createGitTree, gitBrowse, gitButton, gitChoice, gitDialog, gitField, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN COVERAGE WINDOW
// The Coverage tool window and its dialogs as IntelliJ IDEA 2026.3 shows them (docs/desktop-03280-coverage.md): the packages and classes
// of the project with the part of them that ran. src/java/coverage-vscode.js measures, keeps the suites and tells what to show.

// The eight numbers: covered and all classes, methods, lines and branches.
export interface CoverageClass { name: string; uri?: string; counts: readonly number[]; modified?: boolean }
export interface CoverageSuite { id: string; name: string; time: number; runner: string }
// A line of a file: its number, 0 for not run, 1 for in part, 2 for in full, and its covered and all branches.
export type CoverageLine = readonly [line: number, state: 0 | 1 | 2, covered: number, branches: number];
export interface CoverageState {
	suites: CoverageSuite[]; active: string[]; title?: string; base?: string; classes?: CoverageClass[]; files?: Record<string, CoverageLine[]>; activate?: boolean;
}
export interface CoverageWorkbench {
	readonly root: HTMLElement; readonly dialogs: Omit<GitDialogHost, 'menu'>;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	pane(): HTMLElement | undefined;
	say(error: unknown): void; show(): Promise<unknown>; hide(): void; editor(): void;
	// The file in the editor, as a uri.
	file(): string | undefined;
	open(uri: string, focus: boolean): void;
	read(key: string): string | null; write(key: string, value: string): void;
}

const coverageAct = 'rocketbrain.java.coverage.act', coverageStorageKey = 'rocketbrain.workbench.coverageWindow.v1';
const coverageColumns = ['Element', 'Class, %', 'Method, %', 'Line, %', 'Branch, %'] as const, coverageWidths = [54, 65, 73, 79] as const;
const coveragePercent = (covered: number, all: number) => all ? Math.floor(covered * 100 / all) : 100;
export const coverageCell = (covered: number, all: number) => `${coveragePercent(covered, all)}% (${covered}/${all})`;

interface CoveragePack { name: string; full: string; packs: Map<string, CoveragePack>; classes: CoverageClass[] }
export interface CoverageRowOptions { flat: boolean; changed: boolean; unfinished: boolean; sort?: { column: number; down: boolean } }
interface CoverageNode { key: string; text: string; counts: number[]; item?: CoverageClass; rows?: CoverageNode[] }
/** The table as rows of a tree: packages with what stands in them, or every package with classes in one list. The numbers of a package are those of the rows below it. */
export function coverageRows(classes: readonly CoverageClass[], options: CoverageRowOptions): GitTreeRow[] {
	const packOf = (name: string) => name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : '', top: CoveragePack = { name: '', full: '', packs: new Map(), classes: [] };
	for (const item of classes) {
		if (options.changed && !item.modified || options.unfinished && item.counts[4] === item.counts[5] && item.counts[6] === item.counts[7]) continue;
		const full = packOf(item.name); let pack = top;
		for (const part of !full ? [] : options.flat ? [full] : full.split('.')) { let next = pack.packs.get(part); if (!next) pack.packs.set(part, next = { name: part, full: pack.full ? `${pack.full}.${part}` : part, packs: new Map(), classes: [] }); pack = next; }
		pack.classes.push(item);
	}
	const column = options.sort?.column ?? 0, value = (node: CoverageNode) => coveragePercent(node.counts[column * 2 - 2], node.counts[column * 2 - 1]);
	const order = (nodes: CoverageNode[]) => { if (options.sort) nodes.sort((a, b) => (column ? value(a) - value(b) : a.text.localeCompare(b.text)) * (options.sort!.down ? -1 : 1)); return nodes; };
	const nodesOf = (pack: CoveragePack): CoverageNode[] => order([...[...pack.packs.values()].sort((a, b) => a.name.localeCompare(b.name)).map((found): CoverageNode => {
		// A package that holds nothing but another one stands in one row with it.
		let own = found, text = found.name;
		while (!own.classes.length && own.packs.size === 1) { own = [...own.packs.values()][0]; text += `.${own.name}`; }
		const rows = nodesOf(own); return { key: `p:${own.full}`, text, rows, counts: rows.reduce((sum, row) => sum.map((each, index) => each + row.counts[index]), [0, 0, 0, 0, 0, 0, 0, 0]) };
	}), ...pack.classes.map((item): CoverageNode => ({ key: `c:${item.name}`, text: item.name.slice(item.name.lastIndexOf('.') + 1), counts: [...item.counts], item }))]);
	const draw = (node: CoverageNode): GitTreeRow => ({ key: node.key, text: node.text, data: node.item, className: 'rb-cov-row', ...node.rows ? { icon: 'folder', rows: node.rows.map(draw) } : { icon: 'symbol-class', color: 'var(--vscode-symbolIcon-classForeground)' },
		pieces: [{ text: node.text, className: 'rb-cov-name' }, ...[0, 2, 4, 6].map(at => ({ text: coverageCell(node.counts[at], node.counts[at + 1]), className: 'rb-cov-cell' }))] });
	return nodesOf(top).map(draw);
}

/** New data while other data is shown. Nothing when it is left aside. */
export function showCoverageQuestion(host: GitDialogHost, name: string): Promise<{ how: 'replace' | 'add' | 'ignore'; again: boolean } | undefined> {
	return gitDialog(host, { title: 'Code Coverage', width: 658, ok: 'Replace Active Suites', cancel: 'Do Not Apply Collected Coverage', mark: 'question', text: `Show the new coverage data of '${name}'?` }, (body, frame) => {
		const document = host.root.ownerDocument, box = gitChoice(document, 'checkbox', "Don't ask again", false), add = gitPart(document, 'button', 'rb-dialog-button', 'Add to Active Suites');
		add.type = 'button'; add.addEventListener('click', () => frame.finish({ how: 'add', again: !box.input.checked })); body.append(box.row); frame.accept.after(add);
		const leave = add.nextElementSibling; leave?.addEventListener('click', () => frame.finish({ how: 'ignore', again: !box.input.checked }));
		return { read: () => ({ how: 'replace' as const, again: !box.input.checked }) };
	});
}

const coverageAge = (time: number, now: number) => {
	const minutes = Math.max(0, Math.floor((now - time) / 60_000)), say = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'} ago`;
	return minutes < 1 ? 'moments ago' : minutes < 60 ? say(minutes, 'minute') : minutes < 1440 ? say(Math.floor(minutes / 60), 'hour') : say(Math.floor(minutes / 1440), 'day');
};
export interface CoverageChooser { suites: CoverageSuite[]; active: readonly string[]; now: number; add(): Promise<CoverageSuite[] | undefined>; remove(id: string, files: boolean): Promise<CoverageSuite[] | undefined>; say(error: unknown): void }
/** The recorded suites. An empty list of ids hides the coverage. */
export function showCoverageSuites(host: GitDialogHost, request: CoverageChooser): Promise<string[] | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<string[]>(host, { title: 'Choose Coverage Suite to Display', width: 347, height: 642, ok: 'Show Selected' }, (body, frame) => {
		let suites = request.suites;
		const picked = () => { const key = tree.picked()[0]?.key; return suites.find(item => item.id === key); };
		const press = () => { const own = picked(); remove.disabled = erase.disabled = !own; };
		const tree = createGitTree(document, { label: 'Coverage suites', checks: true, select: press, open: row => { if (!row.rows) frame.finish([row.key]); } });
		const draw = () => {
			const runners = [...new Set(suites.map(item => item.runner))];
			tree.show(runners.map((name): GitTreeRow => ({ key: `runner:${name}`, text: `${name} Coverage`, className: 'rb-cov-runner', check: false, rows: suites.filter(item => item.runner === name).map((item): GitTreeRow => ({ key: item.id, text: `${item.name} (${coverageAge(item.time, request.now)})`, className: 'rb-cov-suite',
				pieces: [{ text: item.name }, { text: ` (${coverageAge(item.time, request.now)})`, className: 'rb-hw-place' }] })) }))); press();
		};
		const change = (work: Promise<CoverageSuite[] | undefined>) => void work.then(list => { if (list) { suites = list; draw(); } }).catch(error => frame.say(String((error as Error)?.message ?? error)));
		const add = gitButton(document, 'add', 'Add', () => change(request.add())), remove = gitButton(document, 'remove', 'Remove', () => { const own = picked(); if (own) change(request.remove(own.id, false)); }), erase = gitButton(document, 'trash', 'Delete', () => { const own = picked(); if (own) change(request.remove(own.id, true)); });
		const bar = gitPart(document, 'div', 'rb-cov-choose-bar'), none = gitPart(document, 'button', 'rb-dialog-button', 'No Coverage'); bar.append(add, remove, erase);
		none.type = 'button'; none.addEventListener('click', () => frame.finish([])); frame.accept.after(none);
		for (const id of request.active) tree.checked.add(id);
		body.classList.add('rb-cov-choose'); body.append(bar, tree.node); draw();
		return { focus: tree.node, read: () => suites.filter(item => tree.checked.has(item.id)).map(item => item.id) };
	});
}

/** Where the pages of a report go. */
export function showCoverageReport(host: GitDialogHost, request: { name: string; folder: string; open: boolean }): Promise<{ folder: string; open: boolean } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: `Generate Coverage Report for: '${request.name}'`, width: 678, ok: 'Save', help: true }, (body, frame) => {
		const folder = gitInput(document, request.folder, 'Output directory'), open = gitChoice(document, 'checkbox', 'Open generated HTML in browser', request.open), check = () => { frame.accept.disabled = !folder.value.trim(); };
		folder.addEventListener('input', check); body.classList.add('rb-cov-report'); body.append(gitField(document, 'Output directory:', gitBrowse(document, folder, value => host.pickFolder(value), check)), open.row); check();
		return { read: () => ({ folder: folder.value.trim(), open: open.input.checked }) };
	});
}

export function createCoverageWindow(host: CoverageWorkbench) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-cov'), blank = gitPart(document, 'div', 'rb-cov-blank');
	const { dialogs: own } = host, dialogs: GitDialogHost = { root: own.root, get closeDialog() { return own.closeDialog; }, set closeDialog(value) { own.closeDialog = value; }, focusBack: own.focusBack && (previous => own.focusBack!(previous)), menu: () => undefined, pickFile: file => own.pickFile(file), pickFolder: folder => own.pickFolder(folder) };
	const saved = (() => { try { const value = JSON.parse(host.read(coverageStorageKey) ?? '{}'); return value && typeof value === 'object' ? value as Record<string, unknown> : {}; } catch { return {}; } })();
	const options = { flat: saved.flat === true, single: saved.single === true, follow: saved.follow === true, changed: saved.changed !== false, unfinished: saved.unfinished === true, told: saved.told === true, open: saved.open === true, folder: typeof saved.folder === 'string' ? saved.folder : '',
		widths: Array.isArray(saved.widths) && saved.widths.length === 4 && saved.widths.every(value => typeof value === 'number' && value >= 30 && value <= 400) ? saved.widths as number[] : [...coverageWidths] };
	const save = () => host.write(coverageStorageKey, JSON.stringify(options)), act = <T>(action: string, more: object = {}) => host.run<T>(coverageAct, { action, ...more }), fail = (work: Promise<unknown>) => { void work.catch(host.say); };
	let state: CoverageState = { suites: [], active: [] }, sort: { column: number; down: boolean } | undefined, header: HTMLButtonElement | undefined, strip: HTMLElement | undefined, balloon: HTMLElement | undefined, wantsFocus = false, seen = '';
	const shown = () => state.active.length > 0 && !!state.classes, closed = new Set<string>(), known = new Set<string>();

	const jump = (focus = true) => { const item = tree.picked()[0]?.data as CoverageClass | undefined; if (item?.uri) host.open(item.uri, focus); };
	const tree = createGitTree(document, { label: 'Coverage', closed, open: () => jump(), key: event => { if (event.key === 'Escape') host.editor(); else if (event.key === 'F4') jump(); else return false; return true; },
		menu: ([row], point) => { const item = row?.data as CoverageClass | undefined; host.menu(point, 'Coverage', [{ title: 'Jump to Source', key: 'F4', ...item?.uri ? { run: () => jump() } : {} }]); },
		select: ([row], user) => { if (user && options.single && row?.data) jump(false); } });

	const head = gitPart(document, 'div', 'rb-cov-head'); head.setAttribute('role', 'row');
	const heads = coverageColumns.map((name, index) => {
		const cell = gitPart(document, 'div', index ? 'rb-cov-cell' : 'rb-cov-name'); cell.append(gitPart(document, 'span', 'rb-cov-title', name)); cell.setAttribute('role', 'columnheader'); cell.title = name;
		// Smallest first, and the other way round with the next press.
		cell.addEventListener('click', () => { sort = { column: index, down: sort?.column === index && !sort.down }; draw(); });
		if (index) {
			const grip = gitPart(document, 'span', 'rb-cov-grip'); cell.prepend(grip); grip.addEventListener('click', event => event.stopPropagation());
			grip.addEventListener('pointerdown', event => {
				if (event.button !== 0) return; event.preventDefault(); grip.setPointerCapture?.(event.pointerId); const start = event.clientX, was = options.widths[index - 1];
				const move = (next: PointerEvent) => { options.widths[index - 1] = Math.max(30, Math.min(400, was + (start - next.clientX) / scale)); measure(); }, end = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); save(); };
				grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end);
			});
		}
		return cell;
	});
	head.append(...heads);
	// In a narrow window the columns get narrower together, so that the names keep the share the original gives them.
	let scale = 1;
	const measure = () => { const room = node.clientWidth * .605; scale = room ? Math.min(1, room / options.widths.reduce((sum, width) => sum + width, 0)) : 1; options.widths.forEach((width, index) => node.style.setProperty(`--rb-cov-${index + 1}`, `${Math.floor(width * scale)}px`)); };
	const Observer = (document.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver, watcher = Observer ? new Observer(measure) : undefined; watcher?.observe(node);

	const toggle = (name: 'flat' | 'single' | 'follow' | 'changed' | 'unfinished') => { options[name] = !options[name]; save(); press(); draw(); if (name === 'follow') follow(true); };
	const bar = gitPart(document, 'div', 'rb-hw-bar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Coverage');
	bar.addEventListener('mousedown', event => { event.preventDefault(); if (shown()) tree.node.focus({ preventScroll: true }); });
	const flat = gitButton(document, 'list-flat', 'Flatten Packages', () => toggle('flat')), single = gitButton(document, 'go-to-file', 'Navigate with Single Click', () => toggle('single')), following = gitButton(document, 'target', 'Always Select Opened Element', () => toggle('follow'));
	const make = gitButton(document, 'link-external', 'Generate Coverage Report…', () => fail(generate())), take = gitButton(document, 'desktop-download', 'Import External Coverage Report…', () => fail(bring()));
	const filters = gitButton(document, 'filter', 'Filter', button => {
		dropBalloon(true); const at = button.getBoundingClientRect();
		host.menu({ x: at.left, y: at.bottom + 2 }, 'Filter', [{ title: `Show Only Modified Classes${state.base ? ` (Relative to ${state.base} Branch)` : ''}`, checked: options.changed && !!state.base, ...state.base ? { run: () => toggle('changed') } : {} }, { title: 'Hide Fully Covered Classes', checked: options.unfinished, run: () => toggle('unfinished') }]);
	});
	filters.setAttribute('aria-haspopup', 'menu'); bar.append(flat, single, following, make, take, filters);
	const link = gitPart(document, 'button', 'rb-cov-link', 'Open a coverage report from disk'); link.type = 'button'; link.addEventListener('click', () => fail(bring())); blank.append(link);

	// The first time the list is not whole, a balloon at the button says why.
	const dropBalloon = (done = false) => { if (!balloon) return; balloon.remove(); balloon = undefined; if (done) { options.told = true; save(); } };
	const hint = () => {
		if (options.told || balloon || !shown() || !options.changed || !state.base || !state.classes!.some(item => !item.modified)) return;
		balloon = gitPart(document, 'div', 'rb-cov-balloon'); const done = gitPart(document, 'button', 'rb-dialog-button', 'Got It'); done.type = 'button'; done.addEventListener('click', () => dropBalloon(true));
		balloon.setAttribute('role', 'status'); balloon.append(gitPart(document, 'p', '', 'The list holds only the classes that this branch changed. The filter shows the others, too.'), done); node.append(balloon);
	};

	const press = () => {
		flat.setAttribute('aria-pressed', String(options.flat)); single.setAttribute('aria-pressed', String(options.single)); following.setAttribute('aria-pressed', String(options.follow));
		// Several suites together have no report.
		make.hidden = state.active.length !== 1; filters.classList.toggle('rb-cov-filtered', options.unfinished || options.changed && !!state.base);
	};
	const draw = () => {
		if (!shown()) return;
		const rows = coverageRows(state.classes!, { flat: options.flat, changed: options.changed && !!state.base, unfinished: options.unfinished, sort });
		// The first package is open at first, the ones in it are not.
		const meet = (list: readonly GitTreeRow[], level: number) => { for (const row of list) if (row.rows) { if (!known.has(row.key)) { known.add(row.key); if (level > 0 || list.length > 1 && options.flat) closed.add(row.key); } meet(row.rows, level + 1); } }; meet(rows, 0);
		tree.show(rows); empty.hidden = rows.length > 0;
		heads.forEach((cell, index) => cell.setAttribute('aria-sort', sort?.column === index ? sort.down ? 'descending' : 'ascending' : 'none'));
	};
	const empty = gitPart(document, 'div', 'rb-cov-empty', 'No class passes the filter.');
	const table = gitPart(document, 'div', 'rb-cov-table'); table.append(head, tree.node, empty);

	/** Chooses the class of the file in the editor. */
	function follow(again = false) {
		const uri = host.file(); if (!options.follow || !shown() || !uri || uri === seen && !again) return; seen = uri;
		const open = (rows: readonly GitTreeRow[]): string | undefined => { for (const row of rows) { if ((row.data as CoverageClass | undefined)?.uri === uri) return row.key; const at = row.rows && open(row.rows); if (at) { closed.delete(row.key); return at; } } return undefined; };
		const rows = coverageRows(state.classes!, { flat: options.flat, changed: options.changed && !!state.base, unfinished: options.unfinished, sort }), key = open(rows); if (key) { tree.show(rows); tree.select(key); }
	}

	const hide = () => act('hide');
	async function generate() {
		const suite = state.suites.find(item => item.id === state.active[0]); if (!suite) return;
		const answer = await showCoverageReport(dialogs, { name: suite.name, folder: options.folder || await act<string>('folder') || '', open: options.open }); if (!answer) return;
		options.folder = answer.folder; options.open = answer.open; save(); await act('generate', answer);
	}
	const browse = async () => { const file = await dialogs.pickFile(''); return file ? act<string[]>('import', { files: [file] }) : undefined; };
	async function bring() { const made = await browse(); if (made?.length) await act('show', { ids: made }); }
	async function manage() {
		state = await act<CoverageState>('state') ?? state; const list = async () => state.suites;
		const ids = await showCoverageSuites(dialogs, { suites: state.suites, active: state.active, now: Date.now(), say: host.say, add: async () => { await browse(); return list(); }, remove: async (id, files) => { await act('remove', { ids: [id], files }); return list(); } });
		if (ids) await act('show', { ids });
	}

	const drawTabs = () => {
		if (!strip) return; if (!shown()) { strip.replaceChildren(); return; }
		const item = gitPart(document, 'div', 'rb-terminal-tab rb-selected'), text = state.title ?? '', shut = gitPart(document, 'button', 'rb-terminal-tab-close codicon codicon-close'); shut.type = 'button'; shut.title = 'Close Tab'; shut.setAttribute('aria-label', `Close ${text}`);
		item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', 'true'); item.title = text; item.append(gitPart(document, 'span', '', text), shut); shut.addEventListener('click', event => { event.stopPropagation(); close(); }); item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(); } });
		strip.replaceChildren(item);
	};
	// Closing the tab takes the colors out of the editor, too.
	const close = () => { host.hide(); fail(hide()); };
	const render = () => { dropBalloon(); node.replaceChildren(...shown() ? [bar, table] : [blank]); press(); draw(); drawTabs(); hint(); };
	const focus = () => { if (node.isConnected) { wantsFocus = false; (shown() ? tree.node : link).focus(); } else wantsFocus = true; };
	measure(); render();
	return {
		get state() { return state; }, get shown() { return shown(); }, generate, manage, hide, close, follow, focus,
		update(next: CoverageState) {
			const { activate, ...rest } = next, other = rest.active.join() !== state.active.join(); state = { ...rest }; if (other) { closed.clear(); known.clear(); seen = ''; }
			render(); follow(true); if (activate && shown()) fail(host.show());
		},
		attach(box: HTMLElement | undefined) { if (!box || node.parentElement === box) return; box.classList.add('rb-gitw-body'); box.append(node); draw(); hint(); if (wantsFocus) focus(); },
		header(button: HTMLButtonElement, shownHere: boolean) {
			const title = button.parentElement; if (!shownHere || !title) { if (header === button) { strip?.remove(); strip = header = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Coverage'); }
			header = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		dispose() { watcher?.disconnect(); dropBalloon(); strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN COVERAGE WINDOW
