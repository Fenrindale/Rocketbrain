import type { ProblemsExtra } from './rocketbrainFilesHeader.js';
import { findOwnerLook, findSplitter } from './rocketbrainFindWindow.js';
import type { FindPreview, FindRange } from './rocketbrainFindWindow.js';
import { createGitTree, gitButton, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { inspectionSeverities } from './rocketbrainInspectionsPage.js';
import type { MarkupHost } from './rocketbrainMessagesWindow.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN INSPECTION RESULTS
// The tabs of Inspect Code… in the Problems tool window, as IntelliJ IDEA 2026.3 shows them (docs/desktop-03330-inspect-code.md): the found
// problems as a tree, and beside it the description of an inspection or the code of the chosen problems. The extension keeps the results
// and their places (src/inspections/inspect-code.js); which rows are excluded is known only here. The texts are our own.

type InspectedRange = Omit<FindRange, 'uri'>;
export interface InspectedOwner extends InspectedRange { up?: number; kind: string; access: string; isStatic?: boolean; label: string }
// isMember: the declaration itself is the problem. quiet: what @SuppressWarnings can be put on, from the inside out, or "file" and "statement" for the comments of SQL.
export interface InspectedProblem extends InspectedRange { number: number; id: string; level: string; message: string; owner?: number; fixes?: string[]; isMember?: boolean; quiet?: string[] }
export interface InspectedFile { uri: string; name: string; path: string; module: string; folder: string; package?: string; owners: InspectedOwner[]; problems: InspectedProblem[] }
export interface InspectedReport {
	id: string; title: string; project: string; profile: string; only?: string; isOffline?: boolean; more?: boolean;
	inspections: Record<string, { name: string; group: string; help: string }>; words: Record<string, [one: string, many: string]>; files: InspectedFile[];
}
export interface InspectedLook { directory: boolean; severity: boolean; filter: boolean; width: number }
export interface InspectionHost extends MarkupHost {
	show(): Promise<unknown>; act<T>(request: { do: string; id: string } & Record<string, unknown>): Promise<T | undefined>;
	preview(box: HTMLElement): FindPreview; open(place: FindRange, stay: boolean): Promise<unknown>; usages(uri: string): Promise<unknown>;
	// The settings of the inspections, with one of them chosen.
	settings(inspection?: string): void; changed(): void;
}

interface InspectedRow { kind: 'root' | 'level' | 'group' | 'inspection' | 'place' | 'problem'; id?: string; problems: number[]; order?: number }
const inspectedLookKey = 'rocketbrain.workbench.inspectionResults.v1';
export function readInspectedLook(text: string | null): InspectedLook {
	const look: InspectedLook = { directory: false, severity: false, filter: true, width: .5 }; let saved: Partial<Record<keyof InspectedLook, unknown>> | null; try { saved = JSON.parse(text ?? '{}'); } catch { return look; }
	for (const name of ['directory', 'severity', 'filter'] as const) if (typeof saved?.[name] === 'boolean') look[name] = saved[name] as boolean;
	if (typeof saved?.width === 'number' && saved.width > .1 && saved.width < .9) look.width = saved.width; return look;
}
const inspectedLook = (kind: string): Pick<GitTreeRow, 'icon' | 'color'> => { const [icon, color] = kind === 'field' ? ['symbol-field', 'field'] : kind === 'constant' ? ['symbol-enum-member', 'enumeratorMember'] : findOwnerLook(kind); return { icon, color: `var(--vscode-symbolIcon-${color}Foreground)` }; };
const inspectedOwners = (file: InspectedFile, owner?: number): number[] => { const chain: number[] = []; for (let at = owner; at !== undefined && file.owners[at] && chain.length < 100; at = file.owners[at].up) chain.unshift(at); return chain; };

/** The rows of the results. gone: fixed or kept quiet; excluded: left out by hand. Both leave the tree unless it shows them struck through. */
export function inspectedRows(report: InspectedReport, look: InspectedLook, gone: ReadonlySet<number> = new Set(), excluded: ReadonlySet<number> = new Set()): GitTreeRow[] {
	const isOut = (number: number) => gone.has(number) || excluded.has(number), levels = Object.keys(report.words), problems = new Map<number, InspectedProblem>(), made = new Map<string, GitTreeRow>();
	const about = (row: GitTreeRow) => row.data as InspectedRow, root: GitTreeRow = { key: 'root', text: report.only ? `'${report.profile}' profile` : 'Inspection Results', rows: [], data: { kind: 'root', problems: [] } satisfies InspectedRow };
	const under = (parent: GitTreeRow, key: string, row: Omit<GitTreeRow, 'key'>, data: Omit<InspectedRow, 'problems'>) => { const full = `${parent.key}\0${key}`; let own = made.get(full); if (!own) { own = { key: full, ...row, data: { ...data, problems: [] } satisfies InspectedRow }; made.set(full, own); (parent.rows ??= []).push(own); } return own; };
	for (const file of report.files) for (const problem of file.problems) {
		if (look.filter && isOut(problem.number)) continue; problems.set(problem.number, problem);
		const inspection = report.inspections[problem.id] ?? { name: problem.id, group: 'General', help: '' }, path = [root], step = (...row: [key: string, row: Omit<GitTreeRow, 'key'>, data: Omit<InspectedRow, 'problems'>]) => { path.push(under(path.at(-1)!, ...row)); };
		if (look.severity) { const order = levels.indexOf(problem.level), [, text, icon] = inspectionSeverities.find(([level]) => level === problem.level) ?? ['', problem.level, 'info']; step(`level:${problem.level}`, { text, icon, className: `rb-ir-level rb-ir-${problem.level.toLowerCase().replace(/\W/gu, '-')}` }, { kind: 'level', order: order < 0 ? levels.length : order }); }
		if (!report.only) { for (const name of inspection.group.split(' > ')) step(`group:${name}`, { text: name, className: 'rb-ir-strong' }, { kind: 'group' }); step(`inspection:${problem.id}`, { text: inspection.name }, { kind: 'inspection', id: problem.id }); }
		if (look.directory) { const where = file.package === undefined ? file.folder : file.package || '<default>'; step(`module:${file.module}`, { text: file.module, icon: 'folder-library' }, { kind: 'place' }); if (where) step(`folder:${where}`, { text: where, icon: file.package === undefined ? 'folder' : 'package' }, { kind: 'place' }); }
		// A class holds its problems. What nothing uses is a row of its own, below the classes and the methods it stands in.
		const chain = inspectedOwners(file, problem.owner), isUnused = problem.id === 'unused', shown = file.package === undefined ? [] : isUnused ? chain : chain.slice(0, 1);
		if (!shown.length) step(`file:${file.uri}`, { text: file.name, file: file.name }, { kind: 'place' });
		for (const number of shown) { const owner = file.owners[number]; step(`owner:${file.uri}:${number}`, { text: owner.label, badge: owner.access || undefined, ...inspectedLook(owner.kind) }, { kind: 'place' }); }
		if (!problem.isMember || !shown.length) step(`problem:${problem.number}`, { text: problem.message }, { kind: 'problem', order: problem.number });
		for (const row of path) about(row).problems.push(problem.number);
	}
	for (const row of [root, ...made.values()]) {
		const { kind, problems: own } = about(row), left = own.filter(number => !isOut(number)); if (own.length && !left.length) row.className = `${row.className ?? ''} rb-ir-out`.trim();
		row.rows?.sort((a, b) => (about(a).order ?? -1) - (about(b).order ?? -1) || a.text.localeCompare(b.text));
		// A problem says nothing more. Errors are counted in red.
		if (kind === 'problem' || !row.rows) continue;
		if (kind === 'root' && !report.only) { row.className = 'rb-ir-strong'; row.detail = `'${report.profile}' profile`; row.parts = [{ text: `(${left.length} ${left.length === 1 ? 'item' : 'items'})`, color: 'inherit' }]; continue; }
		const counts = new Map<string, number>(); for (const number of left) { const { level } = problems.get(number)!; counts.set(level, (counts.get(level) ?? 0) + 1); }
		row.parts = [...counts].sort(([a], [b]) => levels.indexOf(a) - levels.indexOf(b)).map(([level, count]) => ({ text: `${count} ${(report.words[level] ?? [level.toLowerCase(), level.toLowerCase()])[count === 1 ? 0 : 1]}`, color: level === 'ERROR' ? 'var(--vscode-editorError-foreground)' : 'var(--vscode-descriptionForeground)' }));
	}
	return [root];
}

const inspectedMenu = (...parts: RecordedMenuEntry[][]): RecordedMenuEntry[] => parts.filter(part => part.length).flatMap((part, index) => index ? ['-' as const, ...part] : part);
interface InspectedTab { report: InspectedReport; readonly gone: Set<number>; readonly excluded: Set<number>; readonly closed: Set<string>; readonly seen: Set<string>; picked: string }
export function createInspectionResults(host: InspectionHost) {
	const document = host.root.ownerDocument, look = readInspectedLook(host.read(inspectedLookKey)), keep = () => host.write(inspectedLookKey, JSON.stringify(look)), listeners = new Set<() => void>();
	let tabs: InspectedTab[] = [], active: InspectedTab | undefined, wantsFocus = false, turn = 0, whole: GitTreeRow[] = [], preview: FindPreview | undefined, panel: HTMLElement | undefined;
	const node = gitPart(document, 'div', 'rb-gitw rb-ir'), bar = gitPart(document, 'div', 'rb-problems-toolbar rb-ir-bar'), main = gitPart(document, 'div', 'rb-ir-main'), side = gitPart(document, 'div', 'rb-ir-side'), head = gitPart(document, 'div', 'rb-ir-head'), words = gitPart(document, 'div', 'rb-ir-words'), code = gitPart(document, 'div', 'rb-ir-code');
	bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-orientation', 'vertical'); bar.setAttribute('aria-label', 'Inspection Results'); side.setAttribute('role', 'region'); side.setAttribute('aria-label', 'Details');

	const closed = new Set<string>(), about = (row?: GitTreeRow) => row?.data as InspectedRow | undefined, report = () => active!.report, isOut = (number: number) => active!.gone.has(number) || active!.excluded.has(number);
	const known = () => new Map(report().files.flatMap(file => file.problems.map(problem => [problem.number, { file, problem }] as const)));
	const picked = () => [...new Set(tree.picked().flatMap(row => about(row)!.problems))], chosen = () => { const all = known(); return picked().map(number => all.get(number)!).filter(Boolean); };
	const act = <T>(what: string, more: Record<string, unknown> = {}) => host.act<T>({ do: what, id: report().id, ...more });
	const fail = (work: Promise<unknown>) => void work.catch(host.say);

	const rowsNow = () => {
		const rows = inspectedRows(report(), look, active!.gone, active!.excluded);
		// At first only the root is open.
		const walk = (list: readonly GitTreeRow[]) => { for (const row of list) if (row.rows) { if (!active!.seen.has(row.key)) { active!.seen.add(row.key); if (row.key !== 'root') closed.add(row.key); } walk(row.rows); } }; walk(rows); return rows;
	};
	const visible = () => { const all: GitTreeRow[] = [], walk = (list: readonly GitTreeRow[]) => { for (const row of list) { all.push(row); if (row.rows && !closed.has(row.key)) walk(row.rows); } }; walk(whole); return all; };
	/** Draws the tree. A chosen row that went away gives its place to the next one. */
	const draw = () => {
		if (!active) return; const before = visible().map(row => row.key), at = before.indexOf(tree.picked()[0]?.key ?? active.picked), rows = rowsNow(); whole = rows; tree.show(rows);
		if (!tree.picked().length) { const now = new Set(visible().map(row => row.key)), next = before.slice(Math.max(0, at)).find(key => now.has(key)) ?? before.slice(0, Math.max(0, at)).reverse().find(key => now.has(key)) ?? (now.has(active.picked) ? active.picked : 'root'); tree.select(next); } else showSide();
	};
	const resolve = (numbers: readonly number[] = []) => { for (const number of numbers) active?.gone.add(number); draw(); };
	const tell = async (work: Promise<{ done: number[] } | undefined>) => { const tab = active, answer = await work; if (!answer) return; for (const number of answer.done) tab?.gone.add(number); if (tab === active) draw(); };

	const place = async (number: number) => { const own = known().get(number); if (!own) return undefined; const now = await act<Record<number, InspectedRange>>('places', { problems: [number] }).catch(() => undefined); return { uri: own.file.uri, ...now?.[number] ?? own.problem }; };
	const openRow = (stay = false) => { const [number] = picked(); if (tree.picked().length && number !== undefined) fail(place(number).then(at => at && host.open(at, stay))); };
	const single = () => { const rows = tree.picked(); return rows.length === 1 && about(rows[0])!.problems.length >= 1 && (about(rows[0])!.kind === 'problem' || !rows[0].rows) ? about(rows[0])!.problems[0] : undefined; };
	const usages = () => { const number = single(); if (number !== undefined) fail(place(number).then(async at => { if (!at) return; await host.open(at, false); await host.usages(at.uri); })); };
	const exclude = (isExcluded = true) => { for (const number of picked()) if (isExcluded) active!.excluded.add(number); else active!.excluded.delete(number); draw(); };
	/** Goes to another problem, in the order of the tree, also into rows that are closed. */
	const go = (step: 1 | -1) => {
		const list: { row: GitTreeRow; above: string[] }[] = [], all: GitTreeRow[] = [], walk = (rows: readonly GitTreeRow[], above: string[]) => { for (const row of rows) { all.push(row); if (!row.rows) list.push({ row, above }); else walk(row.rows, [...above, row.key]); } }; walk(whole, []); if (!list.length) return;
		const at = all.indexOf(all.find(row => row.key === tree.picked()[0]?.key)!), next = step > 0 ? list.find(item => all.indexOf(item.row) > at) : list.findLast(item => all.indexOf(item.row) < at); if (!next) return;
		for (const key of next.above) closed.delete(key); tree.show(whole); tree.select(next.row.key);
	};

	// What can be done with the chosen problems: their fixes by title, and where they can be kept quiet.
	// Rows that hold several inspections.
	const isWide = (row: GitTreeRow) => /root|group|level/u.test(about(row)!.kind);
	const fixes = (): RecordedMenuEntry[] => { if (tree.picked().some(row => isWide(row))) return []; const list = chosen().filter(item => !isOut(item.problem.number)), titles = new Map<string, number[]>(); for (const { problem } of list) for (const title of new Set(problem.fixes)) titles.set(title, [...titles.get(title) ?? [], problem.number]); return [...titles].map(([title, numbers]) => ({ title: numbers.length === list.length ? title : `${title} (${numbers.length} ${numbers.length === 1 ? 'problem' : 'problems'})`, run: () => fail(tell(act('fix', { problems: numbers, title }))) })); };
	const quiets = (): [RecordedMenuEntry[], RecordedMenuEntry[]] => {
		const list = chosen().filter(item => item.problem.quiet?.length && !isOut(item.problem.number)); if (!list.length || tree.picked().some(row => isWide(row))) return [[], []]; const quiet = (where: string, of: typeof list) => () => fail(tell(act('suppress', { problems: of.map(item => item.problem.number), where })));
		// Problems of Java and of SQL can be chosen together: each row is about those that can be kept quiet that way.
		const allows = (where: string) => list.filter(item => item.problem.quiet!.includes(where)), java = list.filter(item => !item.problem.quiet!.includes('file'));
		const members = new Set(java.flatMap(({ problem }) => problem.quiet!.filter(kind => kind !== 'class')).map(kind => kind === 'constructor' ? 'method' : kind === 'constant' ? 'field' : kind)), hasClass = allows('class').length > 0;
		return [[...members.size ? [{ title: `Suppress for ${members.size === 1 ? [...members][0] : 'member'}`, run: quiet('member', java) }] : [], ...hasClass ? [{ title: 'Suppress for class', run: quiet('class', java) }] : [],
			...['file', 'statement'].filter(where => allows(where).length).map(where => ({ title: `Suppress for ${where}`, run: quiet(where, allows(where)) }))], hasClass ? [{ title: 'Suppress all inspections for class', run: quiet('all', java) }] : []];
	};
	const inspection = () => { const ids = new Set(chosen().map(item => item.problem.id)); return ids.size === 1 ? [...ids][0] : undefined; };
	const hasCheck = (id?: string): id is string => id !== undefined && id !== 'Annotator' && !report().isOffline;
	const settingRows = (): RecordedMenuEntry[] => { const id = inspection(), isOne = !tree.picked().some(row => isWide(row)) && hasCheck(id); return [{ title: 'Settings…', run: () => host.settings(isOne ? id : undefined) }, ...isOne ? [{ title: 'Disable inspection', run: () => fail(tell(act('disable', { inspection: id }))) }, { title: 'Run inspection on…', run: () => runOn(id) }] : []]; };
	const runOn = (id: string) => fail(act('runOn', { inspection: id, problems: picked().slice(0, 1) }));
	const entries = (): RecordedMenuEntry[] => {
		const numbers = picked(), isExcluded = numbers.length > 0 && numbers.every(number => active!.excluded.has(number)), isSingle = single() !== undefined, [own, all] = quiets(), first: RecordedMenuEntry[] = [...isSingle ? [{ title: 'Jump to Source', key: 'F4', run: () => openRow() }, { title: 'Find Usages', key: 'Alt+F7', run: usages }] : [], isExcluded ? { title: 'Include', key: 'Insert', run: () => exclude(false) } : { title: 'Exclude', key: 'Delete', ...numbers.some(number => !isOut(number)) ? { run: () => exclude() } : {} }];
		return inspectedMenu(first, fixes(), own, all, settingRows());
	};
	const below = (button: HTMLElement) => { const at = button.getBoundingClientRect(); return { x: at.left, y: at.bottom + 2 }; };
	const showFixes = (point: { x: number; y: number }) => { const list = fixes(); host.menu(point, 'Quick Fixes', list.length ? list : [{ title: 'No quick fixes' }]); };

	const keys = (event: KeyboardEvent) => {
		const name = `${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`;
		if (name === 'escape') host.editor(); else if (name === 'f4') openRow(); else if (name === 'delete') exclude(); else if (name === 'insert') exclude(false); else if (name === 'alt+f7') usages(); else if (name === 'ctrl+f5') rerun.click(); else if (name === 'ctrl+alt+arrowdown') go(1); else if (name === 'ctrl+alt+arrowup') go(-1);
		else if (name === 'alt+enter') { const line = tree.node.querySelector<HTMLElement>('[aria-selected="true"]'); if (line) showFixes(below(line)); } else return false; return true;
	};
	const tree = createGitTree(document, { label: 'Found problems', many: true, closed, openAny: false, open: () => openRow(), key: keys, select: rows => { if (active) active.picked = rows[0]?.key ?? active.picked; showSide(); }, menu: (_rows, point) => host.menu(point, 'Found problems', entries()) });

	// Two lines of code on each side of a problem stay when a row stands for several of them.
	const showCode = (numbers: readonly number[], isWhole: boolean) => {
		const own = ++turn, all = known(), [first] = numbers.map(number => all.get(number)!), file = first.file, list = numbers.map(number => all.get(number)!).filter(item => item.file === file).slice(0, 1000); preview ??= host.preview(code); code.hidden = false; words.hidden = true;
		const show = (now: Record<number, InspectedRange> = {}) => { const places = list.map(({ problem }) => ({ uri: file.uri, ...now[problem.number] ?? problem })); preview?.show(places[0], places, isWhole ? undefined : 2); };
		void act<Record<number, InspectedRange>>('places', { problems: list.map(item => item.problem.number) }).then(now => { if (own === turn) show(now); }, () => { if (own === turn) show(); });
	};
	const showWords = (...parts: HTMLElement[]) => { turn++; code.hidden = true; words.hidden = false; preview?.show(undefined, []); words.replaceChildren(...parts); words.scrollTop = 0; };
	const button = (text: string, icon: string, run: (button: HTMLButtonElement) => void) => { const item = gitPart(document, 'button', 'rb-dialog-button rb-ir-button'); item.type = 'button'; if (icon) item.append(gitPart(document, 'span', `codicon codicon-${icon}`)); item.append(gitPart(document, 'span', '', text)); item.addEventListener('click', () => run(item)); return item; };
	function showSide(): void {
		if (!active) return; const rows = tree.picked(), kinds = new Set(rows.map(row => about(row)!.kind)), numbers = picked().filter(number => !isOut(number)), all = known(), id = inspection(); fix.disabled = !fixes().length;
		const tell = (count = numbers.length) => {
			const list = fixes(), [own, whole] = quiets(), quiet = button('Suppress', '', item => host.menu(below(item), 'Suppress', inspectedMenu(own, whole))); quiet.append(gitPart(document, 'span', 'codicon codicon-chevron-down')); quiet.setAttribute('aria-haspopup', 'menu');
			head.replaceChildren(...count === 1 && !kinds.has('inspection') ? [] : [gitPart(document, 'span', 'rb-ir-count', `${count} ${count === 1 ? 'problem' : 'problems'}:`)], ...list.map(entry => button((entry as { title: string }).title, 'lightbulb', () => (entry as { run(): void }).run())), ...own.length || whole.length ? [quiet] : []); head.hidden = !head.childElementCount;
		};
		const describe = (found: string) => { const item = report().inspections[found]; return [gitPart(document, 'h3', 'rb-ir-title', `${item?.name ?? found} inspection`), gitPart(document, 'p', 'rb-ir-help', item?.help || 'There is no description of this inspection.')]; };
		const again = (found: string) => hasCheck(found) ? [button('Run inspection on…', '', () => runOn(found))] : [];
		head.hidden = true; head.replaceChildren(); const only = report().only;
		if (!report().files.length) { showWords(gitPart(document, 'p', 'rb-ir-help', 'No problems found.')); return; }
		if (!numbers.length && rows.length && !kinds.has('root')) { const number = picked()[0]; if (number === undefined) showWords(); else showCode([number], true); return; }
		if (only && kinds.has('root') && rows.length === 1 || kinds.has('inspection') && id !== undefined && kinds.size === 1) { tell(); showWords(...describe(only ?? id!), ...again(only ?? id!)); return; }
		if (rows.length && ![...kinds].some(kind => /root|level|group|inspection/u.test(kind)) && new Set(numbers.map(number => all.get(number)!.file)).size === 1) { tell(); showCode(numbers, rows.length === 1 && !rows[0].rows); return; }
		if (rows.length && !kinds.has('root') && !kinds.has('group') && !kinds.has('level')) { tell(); showWords(gitPart(document, 'p', 'rb-ir-help', 'The chosen problems stand in several files.')); return; }
		// The inspections of a group can be chosen here as well.
		const inner = rows.length === 1 && !kinds.has('root') ? (rows[0].rows ?? []).filter(row => about(row)!.kind === 'inspection') : [], links = inner.map(row => { const link = gitPart(document, 'button', 'rb-ir-link', row.text); link.type = 'button'; link.addEventListener('click', () => { closed.delete(rows[0].key); tree.show(whole); tree.select(row.key); tree.node.focus(); }); return link; });
		showWords(gitPart(document, 'p', 'rb-ir-help', `Choose an inspection to see what it found${links.length ? ':' : '.'}`), ...links, ...report().more ? [gitPart(document, 'p', 'rb-ir-help', 'Only the first 20,000 problems are listed.')] : []);
	}

	const tool = (icon: string, label: string, run: (button: HTMLButtonElement) => void, isLast = false) => { const item = gitButton(document, icon, label, run, 'rb-problems-toolbar-button'); item.classList.remove('rb-gitw-tool'); bar.append(item); if (isLast) bar.append(gitPart(document, 'div', 'rb-ir-line')); return item; };
	const rerun = tool('refresh', 'Rerun Ctrl+F5', () => fail(act('rerun'))); tool('arrow-up', 'Previous Problem Ctrl+Alt+Up', () => go(-1)); tool('arrow-down', 'Next Problem Ctrl+Alt+Down', () => go(1)); const fix = tool('lightbulb', 'Show Quick Fixes Alt+Enter', item => showFixes(below(item)), true);
	tool('gear', 'Settings…', () => host.settings(tree.picked().length && !isWide(tree.picked()[0]) && hasCheck(inspection()) ? inspection() : undefined));
	const change = (name: 'directory' | 'severity' | 'filter') => ({ checked: look[name], run: () => { look[name] = !look[name]; keep(); draw(); } });
	const options = tool('eye', 'View Options', item => host.menu(below(item), 'View Options', [{ caption: 'Group By' }, { title: 'Directory', ...change('directory') }, { title: 'Severity', ...change('severity') }, '-', { title: 'Filter resolved items', ...change('filter') }]), true); options.setAttribute('aria-haspopup', 'menu');
	tool('expand-all', 'Expand All', () => tree.setAll(true)); tool('collapse-all', 'Collapse All', () => { tree.setAll(false); closed.delete('root'); tree.show(whole); }, true);
	const exported = (format: string) => () => fail(act('export', { format, problems: report().files.flatMap(file => file.problems.map(item => item.number)).filter(number => !isOut(number)) }));
	const save = tool('export', 'Export', item => host.menu(below(item), 'Export', [{ title: 'HTML', run: exported('html') }, { title: 'XML', run: exported('xml') }, { title: 'Sarif', run: exported('sarif') }])); save.setAttribute('aria-haspopup', 'menu');

	const size = () => { tree.node.style.flex = `${look.width} 1 0`; side.style.flex = `${1 - look.width} 1 0`; }, split = findSplitter(document, true, () => main, share => { look.width = share; size(); keep(); }); size();
	side.append(head, words, code); main.append(tree.node, split, side); node.append(bar, main);

	const focus = () => { if (!node.isConnected || !active) { wantsFocus = true; return; } wantsFocus = false; tree.node.focus({ preventScroll: true }); };
	const seat = () => { if (!panel) return; panel.classList.toggle('rb-ir-shown', active !== undefined); panel.querySelector('.markers-panel')?.setAttribute('aria-hidden', String(active !== undefined)); if (active && node.parentElement !== panel) panel.append(node); else if (!active) node.remove(); };
	const select = (tab?: InspectedTab) => {
		if (active) { active.closed.clear(); for (const key of closed) active.closed.add(key); } active = tab; closed.clear(); tree.clear(); seat(); if (tab) { for (const key of tab.closed) closed.add(key); rerun.disabled = tab.report.isOffline === true; draw(); } else { turn++; preview?.show(undefined, []); }
		for (const listener of listeners) listener();
	};
	const close = (tab: InspectedTab) => { const index = tabs.indexOf(tab); if (index < 0) return; tabs.splice(index, 1); void host.act({ do: 'close', id: tab.report.id }).catch(() => undefined); if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else for (const listener of listeners) listener(); };
	// The tree of Code OSS stays below ours, so that it can still get the focus of the tool window, which goes on to ours.
	const passed = (event: FocusEvent) => { if (active && !node.contains(event.target as Node)) focus(); };

	const extra: ProblemsExtra = {
		list: () => tabs.map(({ report: { id, title } }) => ({ id, title })), active: () => active?.report.id, select: id => { select(tabs.find(tab => tab.report.id === id)); if (active) focus(); }, close: id => { const tab = tabs.find(item => item.report.id === id); if (tab) close(tab); },
		onDidChange: listener => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
		attach(element) { const own = element?.querySelector<HTMLElement>('.markers-panel')?.parentElement ?? undefined; if (own === panel) return; panel?.removeEventListener('focusin', passed); panel?.classList.remove('rb-ir-shown'); node.remove(); panel = own; panel?.addEventListener('focusin', passed); seat(); if (active) draw(); if (wantsFocus) focus(); },
	};
	return {
		extra, focus,
		/** Every run has its own tab. One that ran again keeps it. */
		async take(next: InspectedReport) {
			let tab = tabs.find(item => item.report.id === next.id); if (tab) { tab.report = next; tab.gone.clear(); tab.excluded.clear(); } else tabs.push(tab = { report: next, gone: new Set(), excluded: new Set(), closed: new Set(), seen: new Set(), picked: 'root' });
			if (tab === active) { tree.clear(); draw(); } else select(tab); await host.show(); host.changed(); focus();
		},
		resolve, closeAll: () => { for (const tab of [...tabs]) close(tab); },
		dispose() { extra.attach(undefined); tabs = []; active = undefined; listeners.clear(); preview?.dispose(); node.remove(); },
	};
}
// END ROCKETBRAIN INSPECTION RESULTS
