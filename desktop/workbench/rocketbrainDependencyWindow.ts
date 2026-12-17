import { findOwnerLook, findSplitter } from './rocketbrainFindWindow.js';
import type { FindUsages } from './rocketbrainFindWindow.js';
import { createGitTree, gitButton, gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { createHeaderTabs } from './rocketbrainMessagesWindow.js';
import type { MarkupHost } from './rocketbrainMessagesWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DEPENDENCY WINDOW
// The tool windows Dependency Viewer and Module Dependencies and the windows that belong to them, as IntelliJ IDEA 2026.3 shows them
// (docs/desktop-03320-dependencies.md). The extension reads the sources (src/java/dependency-analysis.js). The texts are our own.

export type DependencyKind = 'forward' | 'backward' | 'cyclic' | 'modules';
// A file of the project (with a uri) or a class of a library (with its library). root: the source folder, or the module of the JDK.
export interface DependencyNode { name: string; kind?: string; access?: string; package?: string; module?: string; content?: string; root?: string; folder?: string; uri?: string; test?: boolean; library?: string; type?: string }
interface DependencyStep { name: string; files: number[] }
// links lead from a file to what it uses. depth: how many more steps the analysis went.
export interface DependencyReport { id: string; kind: 'forward' | 'backward' | 'cyclic'; title: string; project: string; depth: number; nodes: (DependencyNode | null)[]; left: number[]; links: [number, number][]; illegal: [number, number][]; packages?: { name: string; cycles: DependencyStep[][] }[] }
export interface DependencyModule { name: string; folder: string; uses: { name: string; test?: boolean }[]; cycles: string[][]; testCycles: string[][] }
export interface DependencyModules { project: string; title: string; only?: string; modules: DependencyModule[] }
export interface DependencyRule { deny: boolean; of: string; in: string }
export interface DependencyRules { rules: DependencyRule[]; skipImports: boolean; scopes: { id: string; label: string }[] }
export type DependencyScope = { kind: 'project' | 'changes' } | { kind: 'module'; name: string } | { kind: 'file' | 'directory'; path: string; label: string } | { kind: 'scope'; id: string; label: string };
export interface DependencyAsked { kind: DependencyKind; project: string; module?: string; place?: { kind: 'file' | 'directory'; path: string; label: string }; changes?: boolean; scopes?: { id: string; label: string; off?: boolean }[] }
export interface DependencyChoice { scope: DependencyScope; tests?: boolean; depth?: number; within?: DependencyScope }
interface DependencyPart { readonly node: HTMLElement; same(query: undefined, usages: FindUsages, stay?: boolean): void; show(): void; next(step: 1 | -1): void; dispose(): void }
export interface DependencyHost extends MarkupHost {
	show(): Promise<unknown>; hide(): void;
	act<T>(request: { do: string; id?: string } & Record<string, unknown>): Promise<T | undefined>;
	// The usages below the trees: the same part that the Find window shows.
	part(usages: FindUsages): DependencyPart | undefined;
	// The rows that other windows have for a file as well: Local History, Git and Analyze.
	rows(title: 'Local History' | 'Git' | 'Analyze', uri?: string): RecordedMenuEntry[];
	editRules(): Promise<unknown>; exportText(text: string): Promise<unknown>;
}

export interface DependencyLook { flatten: boolean; files: boolean; modules: boolean; flatModules: boolean; types: boolean; illegal: boolean; cyclic: boolean; view: 'packages' | 'project'; width: number; height: number }
const dependencyLookKey = 'rocketbrain.workbench.dependencyViewer.v1', firstDependencyLook: DependencyLook = { flatten: true, files: true, modules: true, flatModules: false, types: true, illegal: false, cyclic: true, view: 'packages', width: .5, height: .5 };
export function readDependencyLook(text: string | null): DependencyLook {
	const look = { ...firstDependencyLook }; let saved: Partial<Record<keyof DependencyLook, unknown>> | null; try { saved = JSON.parse(text ?? '{}'); } catch { return look; }
	for (const name of ['flatten', 'files', 'modules', 'flatModules', 'types', 'illegal', 'cyclic'] as const) if (typeof saved?.[name] === 'boolean') look[name] = saved[name] as boolean;
	for (const name of ['width', 'height'] as const) { const value = saved?.[name]; if (typeof value === 'number' && value > .1 && value < .9) look[name] = value; }
	if (saved?.view === 'project') look.view = 'project'; return look;
}

const dependencyTypes = [['library', 'Library Classes', 'library'], ['production', 'Production Classes', 'folder'], ['tests', 'Test Classes', 'beaker']] as const;
const dependencyEntries = (count: number) => `(${count} ${count === 1 ? 'entry' : 'entries'})`;
const dependencyFiles = (rows: readonly GitTreeRow[]) => [...new Set(rows.flatMap(row => (row.data as number[] | undefined) ?? []))];
/** The rows of a file: where it stands, from the top down. */
function dependencyPath(node: DependencyNode, look: DependencyLook, groups: ReadonlySet<string>): [key: string, row: Omit<GitTreeRow, 'key'>][] {
	const path: [string, Omit<GitTreeRow, 'key'>][] = [], own = node.library === undefined, split = (text: string, mark: string) => text ? text.split(mark) : [];
	const folders = (text: string) => { if (look.flatten && text) path.push([`folder:${text}`, { text, icon: 'folder' }]); else for (const name of split(text, '/')) path.push([`folder:${name}`, { text: name, icon: 'folder' }]); };
	const module = () => {
		// Modules with names such as app.core and app.web stand together below app, unless they are flattened.
		let name = node.module ?? ''; if (!look.flatModules) { const parts = name.split('.'); for (let at = 1; at < parts.length; at++) { const group = parts.slice(0, at).join('.'); if (groups.has(group)) { path.push([`group:${group}`, { text: parts[at - 1], icon: 'folder' }]); name = parts.slice(at).join('.'); } } }
		path.push([`module:${node.module ?? ''}`, { text: name, icon: 'folder-library' }]);
	};
	if (look.view === 'project') {
		if (!own) { path.push(['external', { text: 'External Dependencies', icon: 'library' }]); if (node.root) path.push([`root:${node.root}`, { text: node.root, icon: 'folder' }]); folders((node.package ?? '').replaceAll('.', '/')); return path; }
		module(); path.push(['content', { text: node.content ?? node.module ?? '', icon: 'folder' }]);
		const folder = node.folder ?? '', root = node.root ?? '', inside = root && (folder === root || folder.startsWith(`${root}/`)); if (inside) folders(root); folders(inside ? folder.slice(root.length + 1) : folder); return path;
	}
	if (look.types) { const [key, text, icon] = dependencyTypes[own ? node.test ? 2 : 1 : 0]; path.push([`type:${key}`, { text, icon }]); }
	if (look.modules) { if (own) module(); else path.push([`library:${node.library}`, { text: node.library!, icon: 'library' }]); }
	if (node.package === undefined) return path;
	if (look.flatten) path.push([`package:${node.package}`, { text: node.package || '<default package>', icon: 'package' }]);
	else { const parts = split(node.package, '.'); if (own || !parts.length) path.push(['package:', { text: '<default package>', icon: 'package' }]); parts.forEach((name, at) => path.push([`package:${parts.slice(0, at + 1).join('.')}`, { text: name, icon: 'package' }])); }
	return path;
}
/** The trees of the Dependency Viewer. files: the right one can leave out the files and their number. */
export function dependencyRows(nodes: readonly (DependencyNode | null)[], files: readonly number[], look: DependencyLook, options: { files: boolean; illegal?: ReadonlySet<number> }): GitTreeRow[] {
	const top: GitTreeRow = { key: '', text: '', rows: [] }, made = new Map<string, GitTreeRow>(), under = (parent: GitTreeRow, key: string, row: Omit<GitTreeRow, 'key'>) => { const full = parent.key ? `${parent.key}\0${key}` : key; let own = made.get(full); if (!own) { own = { key: full, ...row, rows: [], data: [] }; made.set(full, own); parent.rows!.push(own); } return own; };
	const shared = new Map<string, Set<string>>(); for (const node of nodes) { const parts = node?.module?.split('.') ?? []; for (let at = 1; at < parts.length; at++) { const group = parts.slice(0, at).join('.'); if (!shared.has(group)) shared.set(group, new Set()); shared.get(group)!.add(node!.module!); } }
	const groups = new Set([...shared].filter(([, names]) => names.size > 1).map(([group]) => group)), hasTypes = look.view === 'packages' && look.types; if (hasTypes) for (const [key, text, icon] of dependencyTypes) under(top, `type:${key}`, { text, icon });
	for (const file of files) {
		const node = nodes[file]; if (!node) continue; let at = top; const path: GitTreeRow[] = []; for (const [key, row] of dependencyPath(node, look, groups)) { at = under(at, key, row); path.push(at); }
		if (options.files) {
			const [icon, color] = node.kind ? findOwnerLook(node.kind) : []; const row: GitTreeRow = { key: `${at.key}\0file:${file}`, text: node.name, ...icon ? { icon, color: `var(--vscode-symbolIcon-${color}Foreground)`, badge: node.access } : { file: node.name }, detail: dependencyEntries(1), data: [file] };
			at.rows!.push(row); path.push(row);
		}
		for (const row of path) { if (row.rows) (row.data as number[]).push(file); if (options.illegal?.has(file)) row.className = 'rb-dv-illegal'; }
	}
	// Folders and packages stand before files, each in the order of their names.
	const order = (a: GitTreeRow, b: GitTreeRow) => Number(!a.rows) - Number(!b.rows) || Number(a.key === 'external') - Number(b.key === 'external') || a.text.localeCompare(b.text);
	for (const row of made.values()) { const count = (row.data as number[]).length; if (options.files && count) row.detail = dependencyEntries(count); if (row.rows!.length) row.rows!.sort(order); else delete row.rows; }
	if (!hasTypes) top.rows!.sort(order); return top.rows!;
}
/** The packages of an analysis of cycles. */
export function packageRows(report: DependencyReport, look: DependencyLook): GitTreeRow[] {
	const top: GitTreeRow = { key: '', text: '', rows: [] }, made = new Map<string, GitTreeRow>(), under = (parent: GitTreeRow, key: string, row: Omit<GitTreeRow, 'key'>) => { const full = parent.key ? `${parent.key}\0${key}` : key; let own = made.get(full); if (!own) { own = { key: full, ...row, rows: [] }; made.set(full, own); parent.rows!.push(own); } return own; };
	const kinds = new Map<string, Set<string>>(); for (const file of report.left) { const node = report.nodes[file]; if (node?.package === undefined) continue; if (!kinds.has(node.package)) kinds.set(node.package, new Set()); kinds.get(node.package)!.add(node.test ? 'tests' : 'production'); }
	if (look.types) for (const [key, text, icon] of dependencyTypes) under(top, `type:${key}`, { text, icon });
	for (const { name, cycles } of report.packages ?? []) {
		if (look.cyclic && !cycles.length) continue;
		for (const kind of look.types ? kinds.get(name) ?? ['production'] : ['']) {
			let at = look.types ? made.get(`type:${kind}`)! : top;
			if (look.cyclic) at = under(at, `package:${name}`, { text: name || '<default package>', icon: 'package' });
			else { at = under(at, 'package:', { text: '<default package>', icon: 'package' }); const parts = name ? name.split('.') : []; parts.forEach((part, index) => { at = under(at, `package:${parts.slice(0, index + 1).join('.')}`, { text: part, icon: 'package' }); }); }
			at.data = name;
		}
	}
	for (const row of made.values()) if (!row.rows!.length) delete row.rows; return top.rows!;
}
/** The cycles of a package: its packages in order, and below each the files that use the next one. */
export function cycleRows(report: DependencyReport, name: string, showFiles: boolean): GitTreeRow[] {
	return (report.packages?.find(item => item.name === name)?.cycles ?? []).map((cycle, index) => ({ key: `cycle:${index}`, text: 'cycle', rows: cycle.map((step, at) => {
		const data = { from: step, to: cycle[(at + 1) % cycle.length].name, files: step.files };
		return { key: `cycle:${index}\0package:${step.name}`, text: step.name || '<default package>', icon: 'package', data, ...showFiles ? { rows: step.files.map(file => { const node = report.nodes[file]!, [icon, color] = findOwnerLook(node.kind); return { key: `cycle:${index}\0package:${step.name}\0file:${file}`, text: node.name, icon, color: `var(--vscode-symbolIcon-${color}Foreground)`, badge: node.access, data: { ...data, files: [file] } }; }) } : {} };
	}) }));
}
/** What the chosen files use, step by step, or who uses them. The chosen files themselves are left out. */
export function dependenciesOf(report: DependencyReport, chosen: readonly number[]): number[] {
	const next = new Map<number, number[]>(), isBackward = report.kind === 'backward'; for (const [from, to] of report.links) { const [start, end] = isBackward ? [to, from] : [from, to]; if (next.has(start)) next.get(start)!.push(end); else next.set(start, [end]); }
	const seen = new Set(chosen), found: number[] = []; let level: readonly number[] = chosen;
	for (let step = 0; step <= report.depth && level.length; step++) { const after: number[] = []; for (const item of level) for (const end of next.get(item) ?? []) if (!seen.has(end)) { seen.add(end); found.push(end); after.push(end); } level = after; }
	return found;
}

interface DependencyTab { title: string; readonly id: string; readonly node: HTMLElement; take(report: DependencyReport): void; wrong(illegal: [number, number][]): void; draw(): void; focus(): void; dispose(): void }
export function createDependencyViewer(host: DependencyHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-fw rb-dv'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'What an analysis of dependencies finds appears here.'), look = readDependencyLook(host.read(dependencyLookKey));
	const keep = () => host.write(dependencyLookKey, JSON.stringify(look)); let tabs: DependencyTab[] = [], active: DependencyTab | undefined, wantsFocus = false;

	const make = (first: DependencyReport): DependencyTab => {
		let report = first, part: DependencyPart | undefined, turn = 0, timer = 0, empty = false; const isCyclic = first.kind === 'cyclic', isBackward = first.kind === 'backward', view = document.defaultView!;
		const own = gitPart(document, 'div', 'rb-dv-tab'), bar = gitPart(document, 'div', 'rb-hw-bar rb-dv-bar'), body = gitPart(document, 'div', 'rb-dv-body'), top = gitPart(document, 'div', 'rb-dv-top'), below = gitPart(document, 'div', 'rb-dv-below');
		const illegal = () => new Set(report.illegal.map(([from, to]) => `${from}:${to}`)), leftFiles = () => isCyclic ? [] : dependencyFiles(left.picked()), rightFiles = () => isCyclic ? [] : dependencyFiles(right.picked());
		const openRow = (row: GitTreeRow | undefined, stay = false) => { const files = isCyclic ? (row?.data as { files?: number[] } | undefined)?.files : row?.data as number[] | undefined; if (row && !row.rows && files?.length === 1) void host.act({ do: 'open', id: report.id, node: files[0], preserveFocus: stay }).catch(host.say); };
		const keys = (side: () => GitTreeRow[]) => (event: KeyboardEvent) => { const name = `${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`; if (name === 'escape') host.editor(); else if (name === 'f4') openRow(side()[0]); else if (name === 'ctrl+f5') rerun(); else if (name === 'ctrl+alt+arrowdown') part?.next(1); else if (name === 'ctrl+alt+arrowup') part?.next(-1); else return false; return true; };
		const rerun = () => void host.act({ do: 'rerun', id: report.id }).catch(host.say);

		// The rows above the packages are open at the start, and a path that offers no choice is open to its end.
		const opener = (closed: Set<string>) => { const seen = new Set<string>(); return (rows: readonly GitTreeRow[]) => { const walk = (list: readonly GitTreeRow[], isOnly: boolean) => { const one = isOnly && list.filter(row => row.rows || row.data !== undefined && (row.data as number[]).length).length <= 1; for (const row of list) if (row.rows) { if (!seen.has(row.key)) { seen.add(row.key); if (!one && /(?:^|\0)(?:package|folder):[^\0]*$/u.test(row.key)) closed.add(row.key); } walk(row.rows, one); } }; walk(rows, true); return rows as GitTreeRow[]; }; };
		const leftClosed = new Set<string>(), rightClosed = new Set<string>(), openLeft = opener(leftClosed), openRight = opener(rightClosed);
		const inner = (row: GitTreeRow | undefined) => { const files = (row?.data as number[] | undefined) ?? [], one = row && !row.rows && files.length === 1 ? report.nodes[files[0]] : undefined; return { files, one, jump: one ? [{ title: 'Jump to Source', key: 'F4', run: () => openRow(row) }] : [] as RecordedMenuEntry[], uri: one?.uri ?? files.map(file => report.nodes[file]?.uri).find(Boolean) }; };
		const history = (uri?: string): RecordedMenuEntry[] => [{ title: 'Local History', rows: host.rows('Local History', uri) }, { title: 'Git', rows: host.rows('Git', uri) }];
		const left = createGitTree(document, { label: isCyclic ? 'Packages' : 'Analyzed files', many: !isCyclic, closed: leftClosed, open: row => openRow(row), key: keys(() => left.picked()), select: () => { right.clear(); drawRight(); ask(); },
			menu: ([row], point) => { if (isCyclic) return; const { files, jump, uri } = inner(row), chosen = leftFiles(); host.menu(point, 'Analyzed files', [...jump, ...history(uri), { title: 'Remove from scope', ...files.length && chosen.length < report.left.length ? { run: () => void host.act({ do: 'scope', id: report.id, remove: chosen }).catch(host.say) } : {} }]); } });
		const right = createGitTree(document, { label: isCyclic ? 'Cycles' : isBackward ? 'Files that use them' : 'Dependencies', many: !isCyclic, closed: rightClosed, empty: 'Nothing to show', open: row => openRow(row), key: keys(() => right.picked()), select: () => ask(),
			menu: ([row], point) => {
				if (isCyclic) return; const { files, jump, uri } = inner(row), known = new Set(report.left), more = files.filter(file => report.nodes[file]?.uri && !known.has(file)), there = files.filter(file => known.has(file)), from = leftFiles();
				host.menu(point, 'Dependencies', [...jump, ...uri ? history(uri) : [], { title: 'Analyze', rows: host.rows('Analyze', uri) }, { title: 'Add to scope', ...more.length ? { run: () => void host.act({ do: 'scope', id: report.id, add: more }).catch(host.say) } : {} },
					{ title: 'Select in Left Tree', ...there.length ? { run: () => { pickLeft(there); left.node.focus(); } } : {} }, { title: 'Show indirect dependencies', ...empty && files.length === 1 && !isBackward ? { run: () => void host.act<string>({ do: 'chain', id: report.id, from, to: files[0] }).then(text => { if (text) host.menu(point, 'Dependencies', [{ caption: 'Dependencies' }, { title: text, run: () => right.node.focus() }]); }).catch(host.say) } : {} }]);
			} });

		const pickLeft = (files: readonly number[]) => {
			const found: GitTreeRow[] = [], wanted = new Set(files), walk = (rows: readonly GitTreeRow[], above: string[]) => { for (const row of rows) { if (!row.rows) { if (((row.data as number[] | undefined) ?? []).some(file => wanted.has(file))) { found.push(row); for (const key of above) leftClosed.delete(key); } } else walk(row.rows, [...above, row.key]); } };
			const rows = leftRows(); walk(rows, []); left.show(rows); left.choose(found.map(row => row.key));
		};
		const leftRows = () => { if (isCyclic) return openLeft(packageRows(report, look)); const ends = new Set(report.illegal.map(pair => pair[isBackward ? 1 : 0])); return openLeft(dependencyRows(report.nodes, look.illegal ? report.left.filter(file => ends.has(file)) : report.left, look, { files: true })); };
		const drawRight = () => {
			if (isCyclic) { const [row] = left.picked(); right.show(openRight(typeof row?.data === 'string' ? cycleRows(report, row.data, look.files) : [])); return; }
			const chosen = leftFiles(), broken = illegal(), isWrong = (file: number) => chosen.some(item => broken.has(isBackward ? `${file}:${item}` : `${item}:${file}`)), files = chosen.length ? dependenciesOf(report, chosen) : [], wrong = new Set(report.illegal.length ? files.filter(isWrong) : []);
			const list = look.illegal ? files.filter(file => wrong.has(file)) : files; right.show(list.length ? openRight(dependencyRows(report.nodes, list, look, { files: look.files, illegal: wrong })) : []);
		};
		// Drawn again, the trees keep the choice. Where its row is gone, a single file is chosen again.
		const draw = () => {
			const files = leftFiles(), keysBefore = left.picked().map(row => row.key), rightBefore = right.picked().map(row => row.key), rows = leftRows(); left.show(rows); const kept = left.picked().map(row => row.key); tint();
			if (kept.length < keysBefore.length) { if (files.length === 1) pickLeft(files); else left.clear(); }
			drawRight(); if (right.picked().length < rightBefore.length || left.picked().length !== keysBefore.length) ask();
		};

		const tell = (text: string, isBoth = false) => { part?.node.remove(); below.replaceChildren(...(isBoth ? [text, text] : [text]).map(word => { const half = gitPart(document, 'div', 'rb-dv-half'); half.append(gitPart(document, 'div', 'rb-gitw-blank', word)); return half; })); };
		const hint = isCyclic ? 'Choose a package on the left to see its cycles, then a package of a cycle.' : isBackward ? 'Choose what is used on the left, and where to look for its usages on the right.' : 'Choose where to look on the left, and what to look for on the right.';
		const wanted = (): { from: number[]; to: number[]; heading: string } | undefined => {
			if (isCyclic) { const step = right.picked()[0]?.data as { from: DependencyStep; to: string; files: number[] } | undefined; if (!step) return undefined; const name = (text: string) => text || '<default>'; return { from: step.files, to: report.nodes.flatMap((item, at) => item?.uri && item.package === step.to ? [at] : []), heading: `Usages of package '${name(step.to)}' in package '${name(step.from.name)}'` }; }
			const [a, b] = [leftFiles(), rightFiles()]; if (!a.length || !b.length) return undefined;
			return isBackward ? { from: b, to: a, heading: 'Usages of the left tree scope selection in the right tree scope selection' } : { from: a, to: b, heading: 'Usages of the right tree scope selection in the left tree scope selection' };
		};
		const ask = () => {
			const request = ++turn; empty = false; mark.disabled = isCyclic || look.view !== 'packages' || !left.picked().length || !right.picked().length; view.clearTimeout(timer); const asked = wanted(); if (!asked) { tell(hint); return; }
			timer = view.setTimeout(() => void host.act<FindUsages>({ do: 'usages', id: report.id, ...asked }).then(usages => {
				if (request !== turn || !usages) return; if (!usages.places.length) { empty = true; tell('Nothing to show', true); return; }
				if (part) part.same(undefined, usages, true); else part = host.part(usages); if (part) { below.replaceChildren(part.node); part.show(); }
			}).catch(host.say), 120);
		};

		const marks: [HTMLButtonElement, () => boolean][] = [], toggle = (icon: string, label: string, name: 'flatten' | 'files' | 'modules' | 'flatModules' | 'types' | 'illegal' | 'cyclic') => { const made = gitButton(document, icon, label, () => { look[name] = !look[name]; keep(); draw(); }); marks.push([made, () => look[name]]); return made; };
		const combo = gitPart(document, 'button', 'rb-hw-scope'), chosen = gitPart(document, 'span'); combo.type = 'button'; combo.setAttribute('aria-haspopup', 'menu'); combo.append(gitPart(document, 'span', 'codicon codicon-folder'), chosen, gitPart(document, 'span', 'codicon codicon-chevron-down'));
		combo.addEventListener('click', () => { const at = combo.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom + 2 }, 'View', ([['Packages', 'packages'], ['Project', 'project']] as const).map(([title, value]) => ({ title, checked: look.view === value, run: () => { look.view = value; keep(); draw(); ask(); } }))); });
		const mark = gitButton(document, 'zap', 'Mark Illegal', () => { const named = (row: GitTreeRow | undefined) => { const [kind, ...rest] = row?.key.split('\0').at(-1)?.split(':') ?? [], value = rest.join(':'); return kind === 'type' ? value === 'library' ? 'outside' : value : kind === 'file' ? `file:#${value}` : kind === 'group' ? `module:${value}` : `${kind}:${value}`; }, pair = [right.picked()[0], left.picked()[0]].map(named), [of, where] = isBackward ? [pair[1], pair[0]] : pair; void host.act({ do: 'markIllegal', id: report.id, of, in: where }).catch(host.say); }); mark.disabled = true;
		const tint = () => { for (const [button, isOn] of marks) button.setAttribute('aria-pressed', String(isOn())); chosen.textContent = look.view === 'project' ? 'Project' : 'Packages'; };
		const shut = gitButton(document, 'close', 'Close', () => close(tab)), again = gitButton(document, 'refresh', 'Rerun Ctrl+F5', rerun); again.setAttribute('aria-label', 'Rerun'); bar.append(shut, again);
		if (isCyclic) bar.append(toggle('file-code', 'Show Files', 'files'), toggle('filter', 'Hide Packages Without Cyclic Dependencies', 'cyclic'), toggle('list-tree', 'Group by Scope Type', 'types'));
		else bar.append(toggle('package', 'Flatten Packages', 'flatten'), toggle('file-code', 'Show Files', 'files'), toggle('folder-library', 'Show Modules', 'modules'), toggle('list-flat', 'Flatten Modules', 'flatModules'), toggle('list-tree', 'Group by Scope Type', 'types'), toggle('filter', 'Show Illegals Only', 'illegal'), mark, combo,
			gitButton(document, 'gear', 'Edit Rules', () => void host.editRules().catch(host.say)), gitButton(document, 'export', 'Export to Text File', () => void host.act<{ text: string }>({ do: 'export', id: report.id }).then(answer => answer && host.exportText(answer.text)).catch(host.say)));
		const size = () => { left.node.style.flex = `0 0 ${Math.round(look.width * 100)}%`; top.style.flex = `0 0 ${Math.round(look.height * 100)}%`; };
		top.append(left.node, findSplitter(document, true, () => top, share => { look.width = share; keep(); size(); }), right.node); body.append(top, findSplitter(document, false, () => body, share => { look.height = share; keep(); size(); }), below); own.append(bar, body); size(); tell(hint);
		const tab: DependencyTab = { wrong: illegal => { report = { ...report, illegal }; draw(); }, id: first.id, title: first.title, node: own, draw: () => { size(); draw(); for (const tree of [left, right]) tree.node.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, focus: () => left.node.focus({ preventScroll: true }), dispose: () => { view.clearTimeout(timer); turn++; part?.dispose(); },
			take(next) { report = next; tab.title = next.title; const had = left.picked().length > 0; draw(); if (!had && !isCyclic && next.left.length === 1) { pickLeft(next.left); drawRight(); } ask(); } };
		tab.take(first); return tab;
	};

	const strip = createHeaderTabs<DependencyTab>(document, 'Dependency Viewer', { untitled: true, list: () => tabs, active: () => active, select: tab => { select(tab); focus(); }, close: tab => close(tab) });
	const select = (tab?: DependencyTab) => { active = tab; node.replaceChildren(tab?.node ?? blank); tab?.draw(); strip.draw(); };
	const close = (tab: DependencyTab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); tab.dispose(); void host.act({ do: 'close', id: tab.id }).catch(host.say); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else strip.draw(); if (!tabs.length) host.hide(); };
	const focus = () => { if (!node.isConnected || !active) { wantsFocus = true; return; } wantsFocus = false; active.focus(); };
	node.append(blank);
	return {
		/** A new analysis opens a tab. The same one run again stays in its tab. */
		async take(report: DependencyReport) { let tab = tabs.find(item => item.id === report.id); if (tab) tab.take(report); else tabs.push(tab = make(report)); select(tab); await host.show(); focus(); },
		/** The rules were changed. */
		illegal(id: string, illegal: [number, number][]) { tabs.find(item => item.id === id)?.wrong(illegal); },
		get filled() { return tabs.length > 0; }, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		update(button: HTMLButtonElement, shown: boolean, pane: () => HTMLElement | undefined) { strip.header(button, shown); const place = shown ? pane() : undefined; if (place && node.parentElement !== place) { place.classList.add('rb-gitw-body'); place.append(node); active?.draw(); if (wantsFocus) focus(); } },
		dispose() { for (const tab of tabs) tab.dispose(); tabs = []; strip.dispose(); node.remove(); },
	};
}
/** The modules and what they use, or who uses them. A module that stands above a row already has no rows there. */
export function moduleRows(modules: readonly DependencyModule[], options: { isBackward: boolean; hasTests: boolean; only?: string }): GitTreeRow[] {
	const byName = new Map(modules.map(item => [item.name, item])), uses = (item: DependencyModule) => item.uses.filter(use => options.hasTests || !use.test).map(use => use.name);
	const next = (name: string) => options.isBackward ? modules.filter(item => uses(item).includes(name)).map(item => item.name) : uses(byName.get(name)!);
	const row = (name: string, above: readonly string[]): GitTreeRow => { const below = above.includes(name) ? [] : next(name).sort((a, b) => a.localeCompare(b)), path = [...above, name]; return { key: path.join('\0'), text: name, icon: 'folder-library', data: name, ...below.length ? { rows: below.map(item => row(item, path)) } : {} }; };
	return modules.filter(item => options.only === undefined || item.name === options.only).map(item => item.name).sort((a, b) => a.localeCompare(b)).map(name => row(name, []));
}
const rowKeys = (rows: readonly GitTreeRow[]): string[] => rows.flatMap(row => row.rows ? [row.key, ...rowKeys(row.rows)] : []);
export interface ModuleWindowHost extends MarkupHost {
	show(): Promise<unknown>; hide(): void;
	analyze(kind: DependencyKind, folder: string | undefined): Promise<unknown>;
	settings(): void;
}
const moduleLookKey = 'rocketbrain.workbench.moduleDependencies.v1';
export function createModuleWindow(host: ModuleWindowHost) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-dv rb-dv-modules'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'The modules of the project and what they depend on appear here.'), look = { isBackward: false, hasTests: false, width: .75 };
	try { const saved = JSON.parse(host.read(moduleLookKey) ?? '{}'); look.isBackward = saved?.isBackward === true; look.hasTests = saved?.hasTests === true; if (typeof saved?.width === 'number' && saved.width > .1 && saved.width < .9) look.width = saved.width; } catch { /* The first look stays. */ }
	const keep = () => host.write(moduleLookKey, JSON.stringify(look)); interface Tab { title: string; told: DependencyModules; closed: Set<string>; picked: string } let tabs: Tab[] = [], active: Tab | undefined, wantsFocus = false;
	const whole = gitPart(document, 'div', 'rb-dv-tab'), bar = gitPart(document, 'div', 'rb-hw-bar rb-dv-bar'), top = gitPart(document, 'div', 'rb-dv-top rb-dv-whole'), field = gitPart(document, 'input', 'rb-dv-field'), closed = new Set<string>();
	const chosen = () => left.picked()[0]?.data as string | undefined, folder = () => active?.told.modules.find(item => item.name === chosen())?.folder, analyze = (kind: DependencyKind) => void host.analyze(kind, folder()).catch(host.say);
	const all = (isOpen: boolean) => left.setAll(isOpen), entries = (): RecordedMenuEntry[] => [{ title: 'Expand All', key: 'Ctrl+NumPad +', run: () => all(true) }, { title: 'Collapse All', key: 'Ctrl+NumPad -', run: () => all(false) }, { title: 'Open Module Settings', key: 'F4', run: () => host.settings() }, '-',
		...([['Analyze Dependencies…', 'forward'], ['Analyze Backward Dependencies…', 'backward'], ['Analyze Cyclic Dependencies…', 'cyclic'], ['Analyze Module Dependencies…', 'modules']] as const).map(([title, kind]) => ({ title, run: () => analyze(kind) }))];
	const keys = (event: KeyboardEvent) => { const { key, ctrlKey, altKey, shiftKey } = event; if (key === 'Escape') host.editor(); else if (key === 'F4' && !ctrlKey && !altKey && !shiftKey) host.settings(); else if (ctrlKey && (key === '+' || key === '=')) all(true); else if (ctrlKey && key === '-') all(false); else return false; return true; };
	const left = createGitTree(document, { label: 'Modules', closed, menu: (_rows, point) => host.menu(point, 'Modules', entries()), key: keys, select: ([row]) => { if (active && row) active.picked = row.key; field.value = chosen() ?? ''; drawCycles(); } });
	const right = createGitTree(document, { label: 'Cycles', empty: 'Nothing to show', key: keys });
	const drawCycles = () => { const own = active?.told.modules.find(item => item.name === chosen()); right.show((own?.[look.hasTests ? 'testCycles' : 'cycles'] ?? []).map((cycle, index) => ({ key: `cycle:${index}`, text: 'cycle', rows: cycle.map(name => ({ key: `cycle:${index}\0${name}`, text: name, icon: 'folder-library' })) }))); };
	const draw = () => {
		users.setAttribute('aria-pressed', String(look.isBackward)); tests.setAttribute('aria-pressed', String(look.hasTests)); const told = active?.told; node.replaceChildren(told ? whole : blank); if (!told) return;
		const rows = moduleRows(told.modules, { ...look, only: told.only }); left.show(rows); if (!left.picked().length && rows.length) left.select(rows.some(row => row.key === active!.picked) ? active!.picked : rows[0].key); drawCycles();
	};
	const toggle = (name: 'isBackward' | 'hasTests') => () => { look[name] = !look[name]; keep(); closed.clear(); for (const key of active ? rowKeys(moduleRows(active.told.modules, { ...look, only: active.told.only })) : []) closed.add(key); draw(); }, users = gitButton(document, 'type-hierarchy-super', 'Backward Dependencies (Usages)', toggle('isBackward')), tests = gitButton(document, 'beaker', 'Include Test Dependencies', toggle('hasTests'));
	field.type = 'text'; field.readOnly = true; field.setAttribute('aria-label', 'Chosen module'); bar.append(gitButton(document, 'close', 'Close', () => { if (active) close(active); }), gitButton(document, 'type-hierarchy', 'Analyze Dependencies…', () => analyze('forward')), users, tests, field);
	const size = () => { left.node.style.flex = `0 0 ${Math.round(look.width * 100)}%`; }; top.append(left.node, findSplitter(document, true, () => top, share => { look.width = share; keep(); size(); }), right.node); whole.append(bar, top); size();
	const strip = createHeaderTabs<Tab>(document, 'Module Dependencies', { list: () => tabs, active: () => active, select: tab => { select(tab); focus(); }, close: tab => close(tab) });
	const select = (tab?: Tab) => { if (active) active.closed = new Set(closed); active = tab; closed.clear(); for (const key of tab?.closed ?? []) closed.add(key); left.clear(); draw(); strip.draw(); };
	const close = (tab: Tab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else strip.draw(); if (!tabs.length) host.hide(); };
	const focus = () => { if (!node.isConnected || !active) { wantsFocus = true; return; } wantsFocus = false; left.node.focus({ preventScroll: true }); };
	node.append(blank);
	return {
		async take(told: DependencyModules) { const tab: Tab = { title: told.title, told, closed: new Set(rowKeys(moduleRows(told.modules, { ...look, only: told.only }))), picked: '' }; tabs.push(tab); select(tab); await host.show(); focus(); },
		get filled() { return tabs.length > 0; }, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		update(button: HTMLButtonElement, shown: boolean, pane: () => HTMLElement | undefined) { strip.header(button, shown); const place = shown ? pane() : undefined; if (place && node.parentElement !== place) { place.classList.add('rb-gitw-body'); place.append(node); draw(); if (wantsFocus) focus(); } },
		dispose() { tabs = []; strip.dispose(); node.remove(); },
	};
}

export const dependencyGroup = (document: Document, title: string, ...rows: HTMLElement[]) => { const group = gitPart(document, 'div', 'rb-mk-group'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', title); group.append(gitPart(document, 'div', 'rb-mk-head', title), ...rows); return group; };
export const dependencyList = (document: Document, label: string, rows: readonly { id: string; label: string; off?: boolean }[], chosen = 'project') => { const list = gitPart(document, 'select', 'rb-dialog-input'); list.setAttribute('aria-label', label); for (const { id, label: text, off } of rows) { const option = gitPart(document, 'option', '', text); option.value = id; option.disabled = off === true; list.append(option); } const first = rows.find(row => row.id === chosen) ?? rows.find(row => row.id === 'project'); if (first) list.value = first.id; return list; };
export const dependencyMore = (document: Document, label: string, run: () => void) => { const more = gitPart(document, 'button', 'rb-dialog-button rb-mk-more', '...'); more.type = 'button'; more.setAttribute('aria-label', label); more.addEventListener('click', run); return more; };
/** Asks what to analyze. Without a module the windows with only two choices have nothing to ask. */
export function showDependencyScope(host: GitDialogHost, asked: DependencyAsked, editScopes: () => void): Promise<DependencyChoice | undefined> {
	const document = host.root.ownerDocument, { kind, module, place } = asked; if ((kind === 'cyclic' || kind === 'modules') && module === undefined) return Promise.resolve({ scope: { kind: 'project' } });
	const radio = (text: string, isOn: boolean) => gitChoice(document, 'radio', text, isOn, 'rb-dependency-scope');
	if (kind === 'modules') return gitDialog<DependencyChoice>(host, { title: 'Specify Analysis Scope', width: 219 }, body => { const whole = radio('Inspect the whole project', true), one = radio(`Inspect module '${module}'`, false); body.classList.add('rb-dv-ask'); body.append(whole.row, one.row); return { read: () => ({ scope: one.input.checked ? { kind: 'module', name: module! } : { kind: 'project' } }) }; });
	if (kind === 'cyclic') return gitDialog<DependencyChoice>(host, { title: 'Specify Cyclic Dependency Analysis Scope', width: 243 }, body => {
		const whole = radio('Analyze the whole project', false), one = radio(`Analyze module '${module}'`, true), tests = gitChoice(document, 'checkbox', 'Include test sources', false); body.classList.add('rb-dv-ask'); body.append(dependencyGroup(document, 'Analysis Scope', whole.row, one.row), tests.row);
		return { read: () => ({ scope: one.input.checked ? { kind: 'module', name: module! } : { kind: 'project' }, tests: tests.input.checked }) };
	});
	const isBackward = kind === 'backward', scopes = asked.scopes ?? [{ id: 'project', label: 'Project Files' }];
	return gitDialog<DependencyChoice>(host, { title: isBackward ? 'Specify Backward Dependency Analysis Scope' : 'Specify Dependency Analysis Scope', width: 513, ok: 'Analyze', help: true }, (body, frame) => {
		const choices: { row: HTMLElement; input: HTMLInputElement; scope: () => DependencyScope }[] = [], add = (text: string, scope: () => DependencyScope, isOn = false) => { const made = { ...radio(text, isOn), scope }; choices.push(made); return made; };
		const first = !isBackward && place ? 'place' : 'project'; add('Whole project', () => ({ kind: 'project' }), first === 'project'); if (module !== undefined) add(`Module '${module}'`, () => ({ kind: 'module', name: module })); if (asked.changes) add('Uncommitted files', () => ({ kind: 'changes' }));
		if (place) add(`${place.kind === 'file' ? 'File' : 'Directory'} '${place.label}'`, () => place, first === 'place');
		const edit = () => { frame.finish(); editScopes(); }, scopeOf = (list: HTMLSelectElement): DependencyScope => ({ kind: 'scope', id: list.value, label: list.selectedOptions[0]?.textContent ?? '' }), list = dependencyList(document, 'Custom scope', scopes), more = dependencyMore(document, 'Edit Scopes', edit), custom = add('Custom scope:', () => scopeOf(list));
		const line = gitPart(document, 'div', 'rb-mk-line'); line.append(custom.row, list, more); const tests = gitChoice(document, 'checkbox', 'Include test sources', true);
		const ready = () => { list.disabled = more.disabled = !custom.input.checked; }; for (const { input } of choices) input.addEventListener('change', ready); ready();
		body.classList.add('rb-dv-ask'); body.append(dependencyGroup(document, 'Analysis Scope', ...choices.slice(0, -1).map(item => item.row), line, tests.row));
		const scope = () => choices.find(item => item.input.checked)!.scope(), focus = choices.find(item => item.input.checked)!.input;
		if (isBackward) { const within = dependencyList(document, 'Analyze usages in', scopes, 'all'), place = gitPart(document, 'div', 'rb-mk-line rb-dv-within'); place.append(gitPart(document, 'span', 'rb-gitd-label', 'Analyze usages in:'), within, dependencyMore(document, 'Edit Scopes', edit)); body.append(place); return { focus, read: () => ({ scope: scope(), tests: tests.input.checked, within: scopeOf(within) }) }; }
		const deep = gitChoice(document, 'checkbox', 'Show transitive dependencies', false), depth = gitInput(document, '0', 'Do not travel deeper than'), below = gitPart(document, 'div', 'rb-mk-line rb-dv-depth'); depth.type = 'number'; depth.min = '0'; depth.max = '100'; depth.disabled = true;
		below.append(gitPart(document, 'span', '', 'Do not travel deeper than:'), depth); deep.input.addEventListener('change', () => { depth.disabled = !deep.input.checked; }); body.append(dependencyGroup(document, 'Analysis Options', deep.row, below));
		return { focus, read: () => ({ scope: scope(), tests: tests.input.checked, depth: deep.input.checked ? Math.max(0, Math.min(100, Math.trunc(Number(depth.value)) || 0)) : 0 }) };
	});
}

/** Edit Rules: which scopes must not use which others. */
export function showDependencyRules(host: GitDialogHost, known: DependencyRules, editScopes: () => void): Promise<{ rules: DependencyRule[]; skipImports: boolean } | undefined> {
	const document = host.root.ownerDocument, scopes = known.scopes, nameOf = (id: string) => scopes.find(item => item.id === id)?.label ?? id;
	return gitDialog(host, { title: 'Dependency Validation', width: 416, height: 572, help: true }, (body, frame) => {
		const table = (caption: string, second: string, start: { of: string; in: string }[]) => {
			const rows = start.map(row => ({ ...row })), box = gitPart(document, 'div', 'rb-dv-rules'), tools = gitPart(document, 'div', 'rb-dv-rule-tools'), head = gitPart(document, 'div', 'rb-dv-rule rb-dv-rule-head'), list = gitPart(document, 'div', 'rb-dv-rule-list'); let chosen = -1, editing: 'of' | 'in' | undefined;
			list.setAttribute('role', 'grid'); list.setAttribute('aria-label', caption); list.tabIndex = 0; head.append(gitPart(document, 'span', '', caption), gitPart(document, 'span', '', second));
			const move = (by: 1 | -1) => { const to = chosen + by; if (chosen < 0 || to < 0 || to >= rows.length) return; [rows[chosen], rows[to]] = [rows[to], rows[chosen]]; chosen = to; editing = undefined; draw(); };
			const add = gitButton(document, 'add', 'Add', () => { rows.splice(chosen + 1 || rows.length, 0, { of: 'all', in: 'all' }); chosen = chosen < 0 ? rows.length - 1 : chosen + 1; editing = 'of'; draw(); }), remove = gitButton(document, 'remove', 'Remove', () => { if (chosen < 0) return; rows.splice(chosen, 1); chosen = Math.min(chosen, rows.length - 1); editing = undefined; draw(); list.focus(); }), up = gitButton(document, 'arrow-up', 'Move Up', () => move(-1)), down = gitButton(document, 'arrow-down', 'Move Down', () => move(1)); tools.append(add, remove, up, down);
			const draw = () => {
				remove.disabled = chosen < 0; up.disabled = chosen <= 0; down.disabled = chosen < 0 || chosen >= rows.length - 1;
				list.replaceChildren(...rows.length ? rows.map((row, index) => {
					const line = gitPart(document, 'div', 'rb-dv-rule'); line.setAttribute('role', 'row'); line.setAttribute('aria-selected', String(index === chosen));
					line.append(...(['of', 'in'] as const).map(name => {
						const cell = gitPart(document, 'span', '', index === chosen && editing === name ? '' : nameOf(row[name])); cell.setAttribute('role', 'gridcell');
						if (index === chosen && editing === name) { const select = dependencyList(document, name === 'of' ? caption : second, scopes, row[name]); select.addEventListener('change', () => { row[name] = select.value; }); select.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); editing = undefined; draw(); list.focus(); } }); cell.append(select, dependencyMore(document, 'Edit Scopes', () => { frame.finish(read()); editScopes(); })); }
						cell.addEventListener('mousedown', event => { if ((event.target as HTMLElement).closest('select, button')) return; event.preventDefault(); const again = chosen === index; chosen = index; editing = again ? name : undefined; draw(); if (!again) list.focus(); }); return cell;
					})); return line;
				}) : [gitPart(document, 'div', 'rb-gitw-empty', 'Nothing to show')]); list.querySelector<HTMLElement>('select')?.focus();
			};
			list.addEventListener('keydown', event => { if ((event.target as HTMLElement).closest('select, button')) return; const step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key]; if (step && rows.length) { chosen = Math.max(0, Math.min(rows.length - 1, chosen + step)); editing = undefined; draw(); } else if ((event.key === 'F2' || event.key === 'Enter') && chosen >= 0) { editing = 'of'; draw(); } else if (event.key === 'Delete' && chosen >= 0) remove.click(); else return; event.preventDefault(); event.stopPropagation(); });
			box.append(tools, head, list); draw(); return { box, rows };
		};
		const deny = table('Deny usages of', 'in', known.rules.filter(rule => rule.deny)), allow = table('Allow usages of', 'only in', known.rules.filter(rule => !rule.deny)), skip = gitChoice(document, 'checkbox', 'Skip import statements', known.skipImports), read = () => ({ rules: [...deny.rows.map(row => ({ deny: true, of: row.of, in: row.in })), ...allow.rows.map(row => ({ deny: false, of: row.of, in: row.in }))], skipImports: skip.input.checked });
		body.append(deny.box, allow.box, skip.row); return { read };
	});
}
// END ROCKETBRAIN DEPENDENCY WINDOW
