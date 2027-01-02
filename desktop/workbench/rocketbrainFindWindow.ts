import { createGitTree, createTabAim, gitButton, gitCount, gitFileIcon, gitFoldBar, gitPart } from './rocketbrainGitDialogs.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';
import { createTypeMigrationTab } from './rocketbrainTypeMigration.js';
import type { TypeMigrationRequest } from './rocketbrainTypeMigration.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN FIND WINDOW
// Find in Files, Replace in Files and the Find tool window, laid out as IntelliJ IDEA and DataGrip 2026.3 show them
// (orig-idea/pages-0307). rocketbrainFindConnect.ts searches, shows and opens files and replaces text for them.

export type FindFilter = 'anywhere' | 'comments' | 'strings' | 'exceptComments' | 'exceptStrings' | 'exceptBoth';
export type FindKind = 'project' | 'module' | 'directory' | 'scope';
export interface FindQuery {
	text: string; replace?: string; matchCase: boolean; words: boolean; regex: boolean; preserveCase: boolean;
	masked: boolean; mask: string; filter: FindFilter;
	kind: FindKind; module: string; directory: string; recursive: boolean; scope: string;
	// The class of the scope Class Hierarchy, with its package.
	base?: string;
	// The settings files of the project (.idea, *.iml) too; without it they are left out, as the originals do.
	settings?: boolean;
}
// Lines and columns count from 1. text is the line without its indent, and from and to the found part in it.
export interface FindRange { uri: string; line: number; column: number; endLine: number; endColumn: number }
// note: words for a balloon below the place in the preview.
// unit: the statement of a SQL file the place stands in, as a row between its file and its line. access: the place reads or writes.
export interface FindUnit { id: string; title: string; icon?: string }
export interface FindPlace extends FindRange { text: string; from: number; to: number; note?: string; within?: FindOwner[]; table?: FindTable; unit?: FindUnit; access?: 'read' | 'write' }
// A table of a data source that holds what Full-text Search looked for: its row runs command, the preview shows its definition.
export interface FindTable { source: string; engine?: string; schema: string; name: string; kind?: string; count: string; command: string; args?: unknown[] }
// The class a place of a Java file stands in, and the method of it.
export interface FindOwner { name: string; kind: string; access?: string }
// skipped: the settings files of the project hold the text too.
export interface FindAnswer { places: FindPlace[]; more: boolean; skipped?: boolean }
export interface FindGroup { module?: string; package?: string; test?: boolean; generated?: boolean }
export interface FindScope { id: string; label: string; off?: boolean; group?: string }
export type FindPreviewPlace = FindRange & { note?: string };
// around: only this many lines on each side of the places are shown.
export interface FindPreview { show(place: FindPreviewPlace | undefined, places: readonly FindPreviewPlace[], around?: number): void; dispose(): void }
// What Find Usages found, for the same window. run: the command that searches again.
// A button below the usages. again: it asks for the usages once more, as the gear does.
// keep: the tab stays open when the button is pressed.
// `check` is a box above the buttons, whose state goes with them under that name, and `side` a button at the right of the boxes. `clears` takes the mark out of a box.
export interface FindAction { label: string; command?: string; args?: unknown[]; again?: boolean; keep?: boolean; check?: string; checked?: boolean; side?: boolean; clears?: string }
// heading: the words above the usages. Without a caption there is no row for what was looked for.
// also: more rows beside the one that was looked for. access: the usages read or write what was looked for.
// again, settings, closed: the commands that run with { id } for Rerun, Settings… and closing the tab, where they are not those of Java's Find Usages.
export interface FindUsages { also?: { name: string; detail?: string }[]; heading?: string; actions?: FindAction[]; again?: string; settings?: string; closed?: string; id: string; title: string; caption: string; name: string; detail?: string; where: string; places: (FindRange & { type: string; nonCode?: boolean; note?: string; table?: FindTable; unit?: FindUnit; access?: 'read' | 'write' })[]; notes?: string[]; icon?: string; access?: boolean }
export interface FindHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	mode(): 'java' | 'database';
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	say(error: unknown): void;
	// The name of a file and its folder in the project.
	file(uri: string): { name: string; folder: string; path: string };
	// tell: what is found so far, where the rest takes longer.
	search(query: FindQuery, limit: number, stop: AbortSignal, tell?: (answer: FindAnswer) => void): Promise<FindAnswer>;
	fill(places: readonly FindRange[]): Promise<FindPlace[]>;
	/** plain: an editor to work in, with its folds and without marks. */
	preview(box: HTMLElement, plain?: boolean): FindPreview;
	open(place: FindPlace, how?: { split?: boolean; keep?: boolean }): Promise<unknown>;
	modules(): Promise<string[]>;
	scopes(): Promise<FindScope[]>;
	editScopes(): void;
	// Asks for the class of the scope Class Hierarchy.
	chooseClass(before?: string): Promise<string | undefined>;
	pickFolder(folder: string): Promise<string | undefined>;
	groups(files: readonly string[]): Promise<Record<string, FindGroup>>;
	owners(places: readonly FindRange[]): Promise<(FindOwner[] | undefined)[]>;
	// Returns the edits that were made, in the places' own order.
	replace(places: readonly FindPlace[], query: FindQuery): Promise<FindEdit[]>;
	confirm(request: { title: string; text: string; ok: string }): Promise<boolean>;
	save(name: string, text: string): Promise<unknown>;
	usagesAgain(usages: FindUsages, scope: boolean): Promise<unknown>;
	usagesClosed?(id: string, usages?: FindUsages): void;
	// The last tab was closed. IntelliJ IDEA 2026.3 takes the Find window away then (_local/qa-0343/observed.md).
	hideWindow?(): void;
	// left: the places that were excluded.
	act(action: FindAction, left: FindRange[], checks?: Record<string, boolean>): Promise<unknown>;
	// Brings the Find tool window to the front.
	showWindow(): Promise<unknown>;
	limit(): number;
	readState(): string | null;
	writeState(value: string): void;
}
export interface FindEdit extends FindRange { text: string }

export const findWindowStorageKey = 'rocketbrain.workbench.find.v1';
export const findWindowLimit = 5000;
export const findMasks = { java: ['*.java', '*.properties', '*.jsp', '*.xml', '*.html', '*.css'], database: ['*.sql', '*.tpb', '*.tps', '*.fnc', '*.prc', '*.trg', '*.vw', '*.pkb', '*.pck', '*.pks', '*.ddl', '*.pls'] };
const findFilters: readonly (readonly [FindFilter, string])[] = [['anywhere', 'Anywhere'], ['comments', 'In Comments'], ['strings', 'In String Literals'], ['exceptComments', 'Except Comments'], ['exceptStrings', 'Except String Literals'], ['exceptBoth', 'Except Comments and String Literals']];

export interface FindGrouping { directory: boolean; module: boolean; package: boolean; test: boolean; type: boolean; merge: boolean }
// The kinds of usages that are left out.
export interface FindHidden { read: boolean; write: boolean; generated: boolean; imports: boolean; comments: boolean }
export interface FindView { singleClick: boolean; sortMembers: boolean; usagesInNewTab: boolean; hidden: FindHidden; query: FindQuery; texts: string[]; replaces: string[]; folders: string[]; masks: string[]; pinned: boolean; newTab: boolean; split: number; preview: boolean; grouping: FindGrouping; mode?: 'java' | 'database' }
const findKinds: readonly FindQuery['kind'][] = ['project', 'module', 'directory', 'scope'];
/** `keep`: the place that was searched last counts as well, as Advanced Settings may say. */
export function readFindView(raw: string | null, keep = false): FindView {
	let saved: Record<string, unknown> = {};
	try { const value = JSON.parse(raw ?? '{}'); if (value && typeof value === 'object') saved = value as Record<string, unknown>; } catch { /* Start with the usual choices. */ }
	const list = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 2000).slice(0, 30) : [];
	const part = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>, query = part(saved.query), grouping = part(saved.grouping), hidden = part(saved.hidden);
	const on = (value: unknown, usual: boolean) => typeof value === 'boolean' ? value : usual, word = (value: unknown) => typeof value === 'string' && value.length <= 2000 ? value : '';
	return {
		singleClick: on(saved.singleClick, false), sortMembers: on(saved.sortMembers, false), usagesInNewTab: on(saved.usagesInNewTab, false),
		mode: saved.mode === 'java' || saved.mode === 'database' ? saved.mode : undefined,
		query: { text: '', matchCase: on(query.matchCase, false), words: on(query.words, false), regex: on(query.regex, false), preserveCase: on(query.preserveCase, false), masked: on(query.masked, false), mask: word(query.mask), filter: 'anywhere',
			kind: keep && findKinds.includes(query.kind as FindQuery['kind']) ? query.kind as FindQuery['kind'] : 'project', module: word(query.module), directory: word(query.directory), recursive: on(query.recursive, true), scope: query.scope === 'hierarchy' && !word(query.base) ? '' : word(query.scope), ...word(query.base) ? { base: word(query.base) } : {} },
		texts: list(saved.texts), replaces: list(saved.replaces), folders: list(saved.folders), masks: list(saved.masks), pinned: on(saved.pinned, false), newTab: on(saved.newTab, false), preview: on(saved.preview, true),
		split: typeof saved.split === 'number' && saved.split > 0.1 && saved.split < 0.9 ? saved.split : 0.36,
		grouping: { directory: on(grouping.directory, false), module: on(grouping.module, true), package: on(grouping.package, true), test: on(grouping.test, false), type: on(grouping.type, true), merge: on(grouping.merge, true) },
		hidden: { read: on(hidden.read, false), write: on(hidden.write, false), generated: on(hidden.generated, false), imports: on(hidden.imports, false), comments: on(hidden.comments, false) },
	};
}
const remember = (list: string[], value: string) => { if (value) list.splice(0, list.length, value, ...list.filter(item => item !== value).slice(0, 29)); };

// Why a pattern cannot be used, or nothing.
export function findPatternProblem(query: Pick<FindQuery, 'text' | 'regex'>): string | undefined {
	if (!query.regex || !query.text) return undefined;
	try { new RegExp(query.text, 'u'); return undefined; } catch (first) {
		// What only the strict form refuses is left to the search itself.
		try { new RegExp(query.text); return undefined; } catch { const reason = String((first as Error).message).split(': ').at(-1)!; return `"${query.text}" is not a valid pattern: ${reason[0].toLowerCase()}${reason.slice(1)}`; }
	}
}
export const findDirectoryProblem = (directory: string) => directory.trim() ? `There is no directory ${directory.trim()}.` : 'Enter the directory to search.';
export const findCount = (count: number, files: number, more: boolean) => `${count}${more ? '+' : ''} ${count === 1 && !more ? 'match' : 'matches'} in ${files}${more ? '+' : ''} ${files === 1 && !more ? 'file' : 'files'}`;

// The found places of one line stand in one row.
export interface FindLine { uri: string; line: number; text: string; marks: [number, number][]; places: FindPlace[] }
export function findLines(places: readonly FindPlace[], merge = true): FindLine[] {
	const lines: FindLine[] = [];
	for (const place of places) {
		const last = lines.at(-1);
		if (merge && last && last.uri === place.uri && last.line === place.line && last.text === place.text) { last.places.push(place); last.marks.push([place.from, place.to]); }
		else lines.push({ uri: place.uri, line: place.line, text: place.text, marks: [[place.from, place.to]], places: [place] });
	}
	return lines;
}
export function findPieces(text: string, marks: readonly (readonly [number, number])[], className: string): { text: string; className?: string }[] {
	const pieces: { text: string; className?: string }[] = []; let at = 0;
	for (const [from, to] of [...marks].sort((a, b) => a[0] - b[0])) {
		const start = Math.max(at, Math.min(from, text.length)), end = Math.max(start, Math.min(to, text.length));
		if (start > at) pieces.push({ text: text.slice(at, start) });
		if (end > start) pieces.push({ text: text.slice(start, end), className });
		at = Math.max(at, end);
	}
	if (at < text.length) pieces.push({ text: text.slice(at) });
	return pieces;
}

// Where the places stand after the edits. An edited place itself goes.
export function moveFindPlaces<T extends FindRange>(places: readonly T[], edits: readonly FindEdit[]): T[] {
	const before = (a: FindRange, line: number, column: number) => a.endLine < line || a.endLine === line && a.endColumn <= column;
	const ordered = [...edits].sort((a, b) => b.line - a.line || b.column - a.column);
	return places.flatMap(place => {
		// base: the line whose earlier edits still move the column.
		let { line, column, endLine, endColumn } = place, base = place.line;
		for (const edit of ordered) {
			if (edit.uri !== place.uri) continue;
			if (!before(edit, place.line, place.column)) { if (edit.line > place.endLine || edit.line === place.endLine && edit.column >= place.endColumn) continue; return []; }
			const rows = edit.text.split('\n'), added = rows.length - 1 - (edit.endLine - edit.line), shift = rows.length === 1 ? edit.column + rows[0].length - edit.endColumn : rows.at(-1)!.length + 1 - edit.endColumn;
			if (edit.endLine === base) { if (place.endLine === place.line) endColumn += shift; column += shift; base = rows.length === 1 ? edit.line : -1; }
			line += added; endLine += added;
		}
		return [{ ...place, line, column, endLine, endColumn }];
	});
}

export const findWhere = (query: FindQuery, scopes: readonly FindScope[] = []) => query.kind === 'project' ? 'Project' : query.kind === 'module' ? `Module '${query.module}'` : query.kind === 'directory' ? `Directory ${query.directory}` : scopes.find(scope => scope.id === query.scope)?.label ?? 'Project Files';
export const findTitle = (query: FindQuery) => query.replace === undefined ? `Occurrences of '${query.text}'` : `Replace Occurrences of '${query.text}' with '${query.replace}'`;

// What one tab of the tool window shows.
export interface FindFound { also?: { name: string; detail?: string }[]; icon?: string; title: string; caption: string; name: string; detail?: string; where: string; heading?: string; places: (FindPlace & { type?: string; nonCode?: boolean })[]; more: boolean; usages: boolean; access?: boolean }
/** The sign of a class or a method: its icon and the name of its color. */
export const findOwnerLook = (kind = ''): [icon: string, color: string] => kind === 'interface' || kind === 'annotation' ? ['symbol-interface', 'interface'] : kind === 'enum' ? ['symbol-enum', 'enumerator'] : kind === 'method' || kind === 'constructor' ? ['symbol-method', 'method'] : ['symbol-class', 'class'];
/** The row of a class or a method above its usages. */
const findOwnerRow = ({ name, kind, access }: FindOwner): Omit<GitTreeRow, 'key'> => { const [icon, color] = findOwnerLook(kind); return { text: name, icon, color: `var(--vscode-symbolIcon-${color}Foreground)`, badge: access, data: undefined }; };
export function findShown<T extends { uri: string; type?: string; access?: 'read' | 'write' }>(places: readonly T[], hidden: FindHidden, groups: Record<string, FindGroup>, access?: boolean): T[] {
	// A place that says whether it reads or writes is shown by that; the others by their kind.
	return places.filter(({ uri, type, access: own }) => !(type === 'Usage in import' && hidden.imports || type === 'Usage in comments' && hidden.comments || hidden.generated && groups[uri]?.generated || access && ((own ?? (type === 'Value write' ? 'write' : 'read')) === 'write' ? hidden.write : hidden.read)));
}
// DataGrip shows the tables Full-text Search found below their data source and schema, with the number of rows found.
export function findTableRows(found: FindFound, excluded: ReadonlySet<FindPlace>): GitTreeRow[] {
	const results = (count: number) => `${count} ${count === 1 ? 'result' : 'results'}`, root: GitTreeRow = { key: 'found', text: found.heading ?? 'Usage in Database Schema', className: 'rb-fd-root', rows: [], data: found.places };
	const under = (parent: GitTreeRow, key: string, row: Omit<GitTreeRow, 'key'>) => { let made = parent.rows!.find(item => item.key === `${parent.key}\0${key}`); if (!made) parent.rows!.push(made = { key: `${parent.key}\0${key}`, ...row, rows: [], data: [] }); (made.data as FindPlace[]).push(...(row.data as FindPlace[])); return made; };
	for (const place of found.places) {
		const table = place.table!, source = under(root, table.source, { text: table.source, icon: 'database', data: [place] }), schema = under(source, table.schema, { text: table.schema, icon: 'symbol-namespace', data: [place] });
		schema.rows!.push({ key: `${schema.key}\0${table.name}`, text: table.name, icon: table.kind === 'view' ? 'eye' : 'table', detail: `(${table.count})`, data: [place], className: excluded.has(place) ? 'rb-fd-out' : undefined });
	}
	const count = (row: GitTreeRow) => { if (!row.rows?.length) return; row.detail = results((row.data as FindPlace[]).length); for (const item of row.rows) count(item); };
	count(root);
	return [{ key: 'targets', text: found.caption || 'Targets', className: 'rb-fd-root', rows: [{ key: 'target', text: found.name, detail: found.detail, icon: found.icon ?? 'search' }] }, root];
}
export function findRows(found: FindFound, options: { mode: 'java' | 'database'; sorted?: boolean; grouping: FindGrouping; groups: Record<string, FindGroup>; excluded: ReadonlySet<FindPlace>; file(uri: string): { name: string; folder: string } }): GitTreeRow[] {
	if (found.usages && found.places.length && found.places.every(place => place.table)) return findTableRows(found, options.excluded);
	const { grouping, groups, excluded } = options, results = (count: number) => `${count}${found.more ? '+' : ''} ${count === 1 ? 'result' : 'results'}`;
	const places = new Map<GitTreeRow, FindPlace[]>(), counts = new Map<GitTreeRow, number>();
	const under = (parent: GitTreeRow, key: string, row: Omit<GitTreeRow, 'key'>) => { let next = parent.rows!.find(item => item.key === key); if (!next) { next = { key, ...row, rows: [] }; parent.rows!.push(next); } return next; };
	const grouped = (key: string, list: FindFound['places']): GitTreeRow => {
	const root: GitTreeRow = { key, text: '', rows: [] };
	// The kinds stand in the order of their names, and a line that is used in two ways stands below both.
	const kindOf = (place: object) => (place as { type?: string }).type ?? 'Unclassified', kinds = grouping.type ? [...new Set(list.map(kindOf))].sort() : [];
	for (const { uri, line, text, marks, places: own } of grouping.type ? kinds.flatMap(kind => findLines(list.filter(place => kindOf(place) === kind), grouping.merge)) : findLines(list, grouping.merge)) {
		const { name, folder } = options.file(uri), group = groups[uri] ?? {}, type = kindOf(own[0]); let at = root; const path = [root];
		const go = (key: string, row: Omit<GitTreeRow, 'key'>) => { at = under(at, `${at.key}\0${key}`, row); path.push(at); };
		if (grouping.type) go(`type:${type}`, { text: type });
		if (grouping.test && options.mode === 'java') go(`test:${group.test === true}`, { text: group.test ? 'Test' : 'Production' });
		if (grouping.module && group.module) go(`module:${group.module}`, { text: group.module, icon: 'folder-library' });
		if (grouping.package && group.package !== undefined) go(`package:${group.package}`, { text: group.package || '<default>', icon: 'package' });
		else if (folder && (grouping.directory || grouping.package)) go(`folder:${folder}`, { text: folder, icon: 'folder' });
		// The usages of a symbol stand below classes, found words below their file.
		const [owner, method] = own[0].within ?? [];
		if (found.usages && owner) go(`class:${uri}:${owner.name}`, findOwnerRow(owner)); else go(`file:${uri}`, { text: name, file: name });
		if (method) go(`method:${method.name}`, findOwnerRow(method));
		// DataGrip: the statement of a SQL file between the file and the line; a statement that makes a view or a table is called by its name.
		const { unit, access } = own[0]; if (unit) go(`unit:${unit.id}`, { text: unit.title, icon: unit.icon });
		const out = own.every(place => excluded.has(place));
		at.rows!.push({ key: `${at.key}\0${line}:${own[0].column}`, text, pieces: [{ text: `${line} `, className: 'rb-fd-number' }, ...findPieces(text, marks, 'rb-fd-bold')], className: out ? 'rb-fd-out' : undefined, data: own,
			...access ? { icon: access === 'write' ? 'arrow-right' : 'arrow-left', color: `var(--vscode-${access === 'write' ? 'errorForeground' : 'testing-iconPassed'})` } : {} });
		for (const row of path) { counts.set(row, (counts.get(row) ?? 0) + 1); const list = places.get(row); if (list) list.push(...own); else places.set(row, [...own]); }
	}
	return root;
	};
	// The words found in files that are not code have a heading of their own.
	const words = found.places.filter(place => place.nonCode), code = words.length ? found.places.filter(place => !place.nonCode) : found.places;
	const root = grouped('found', code), other = words.length ? grouped('words', words) : undefined;
	// The methods of a class stand before the lines outside of them.
	for (const row of places.keys()) if (row.rows!.some(item => item.rows) && row.rows!.some(item => !item.rows)) row.rows = [...row.rows!.filter(item => item.rows), ...row.rows!.filter(item => !item.rows)];
	// Sort Members Alphabetically: the methods of a class go by their names. Classes and lines keep their places.
	if (options.sorted) for (const row of places.keys()) {
		const members = row.rows!.filter(item => /\0method:[^\0]*$/u.test(item.key)); if (members.length < 2) continue;
		row.rows = [...members.sort((a, b) => a.text.localeCompare(b.text)), ...row.rows!.filter(item => !members.includes(item))];
	}
	for (const [row, own] of places) { row.detail = results(counts.get(row)!); row.data = own; if (own.every(place => excluded.has(place))) row.className = 'rb-fd-out'; }
	const targets: GitTreeRow = { key: 'targets', text: found.usages ? found.caption : 'Targets', className: 'rb-fd-root', rows: [{ key: 'target', text: found.name, detail: found.detail, icon: found.usages ? found.icon ?? 'symbol-class' : 'search' }, ...(found.also ?? []).map((item, index) => ({ key: `target:${index}`, text: item.name, detail: item.detail, icon: found.icon ?? 'symbol-class' }))] };
	// DataGrip puts the kinds of usages beside Targets.
	if (options.mode === 'database' && grouping.type && (!found.usages || code.some(place => place.unit))) return [targets, ...root.rows!.map(row => ({ ...row, className: `rb-fd-root${row.className ? ' ' + row.className : ''}` }))];
	return [...found.caption ? [targets] : [], ...code.length || !other ? [{ ...root, text: found.heading ?? (found.usages ? `Usages in ${found.where}` : `Found occurrences in ${found.where}`), detail: results(counts.get(root) ?? 0), data: code, className: 'rb-fd-root' }] : [],
		...other ? [{ ...other, text: `Non-code usages in ${found.where}`, detail: results(counts.get(other) ?? 0), data: words, className: 'rb-fd-root' }] : []];
}

// Dragging the line between two parts. done gets the share of the first one.
export function findSplitter(document: Document, upright: boolean, box: () => HTMLElement, move: (share: number) => void): HTMLElement {
	const line = gitPart(document, 'div', `rb-fd-split${upright ? ' rb-fd-upright' : ''}`); line.setAttribute('role', 'separator'); line.setAttribute('aria-orientation', upright ? 'vertical' : 'horizontal');
	line.addEventListener('pointerdown', event => {
		event.preventDefault(); line.setPointerCapture?.(event.pointerId); const area = box().getBoundingClientRect();
		const drag = (next: PointerEvent) => move(Math.max(0.12, Math.min(0.88, upright ? (next.clientX - area.left) / area.width : (next.clientY - area.top) / area.height)));
		const end = () => { line.removeEventListener('pointermove', drag); line.removeEventListener('pointerup', end); line.removeEventListener('pointercancel', end); };
		line.addEventListener('pointermove', drag); line.addEventListener('pointerup', end); line.addEventListener('pointercancel', end);
	});
	return line;
}

// Nothing was found: no tab, but a word beside the button of the tool window, or at the bottom of the editor in its middle when no such
// button is on screen (DataGrip 2026.3). It goes away by itself, with Escape and with a click elsewhere.
// options: where the search is made again, when it is not Find Usages; key: the link still has the key of Find Usages Settings.
export interface FindNothing { heading: string; where: string; notes?: string[]; options?: { command: string; args?: unknown[]; key?: boolean } }
export function showFindNothing(root: HTMLElement, button: HTMLElement | undefined, request: FindNothing, options: () => void): () => void {
	const document = root.ownerDocument, page = document.defaultView!, box = gitPart(document, 'div', 'rb-fd-nothing'), link = gitPart(document, 'button', 'rb-fd-nothing-link', 'Find Options…'), text = gitPart(document, 'div', 'rb-fd-nothing-text'), last = gitPart(document, 'div');
	box.setAttribute('role', 'status'); link.type = 'button'; last.append(link, ...request.options && !request.options.key ? [] : [' (Ctrl+Alt+Shift+F7)']); text.append(...[request.heading, `Nothing found in '${request.where}'`, ...request.notes ?? []].map(line => gitPart(document, 'div', '', line)), last); box.append(gitPart(document, 'span', 'codicon codicon-search'), text);
	let timer = 0; const close = () => { page.clearTimeout(timer); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keys, true); box.remove(); };
	const outside = (event: Event) => { if (!box.contains(event.target as Node)) close(); }, keys = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
	link.addEventListener('click', () => { close(); options(); }); box.addEventListener('mouseenter', () => page.clearTimeout(timer)); box.addEventListener('mouseleave', () => { timer = page.setTimeout(close, 5000); });
	root.append(box); const at = button?.getBoundingClientRect(), size = box.getBoundingClientRect(), shown = at && at.width > 0;
	const editor = shown ? undefined : root.querySelector('.part.editor')?.getBoundingClientRect(), middle = editor && editor.width > 0 ? editor.left + editor.width / 2 : page.innerWidth / 2;
	box.style.left = `${shown ? at.right + 4 : Math.max(4, Math.min(page.innerWidth - size.width - 4, middle - size.width / 2))}px`; box.style.top = `${Math.max(4, Math.min(page.innerHeight - size.height - 28, shown ? at.top + at.height / 2 - size.height / 2 : page.innerHeight))}px`;
	document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keys, true); timer = page.setTimeout(close, 10000); return close;
}

export interface FindStart { replace: boolean; text?: string; directory?: string; query?: FindQuery }
export interface FindWindowHandle { show(query: FindQuery, newTab: boolean): Promise<void> }
export function showFindPopup(host: FindHost, view: FindView, start: FindStart, window: FindWindowHandle): () => void {
	const document = host.root.ownerDocument, page = document.defaultView!, previous = document.activeElement as HTMLElement | null, database = host.mode() === 'database', name = start.replace ? 'Replace in Files' : 'Find in Files';
	const query: FindQuery = { ...view.query, ...start.query, ...start.text ? { text: start.text } : {}, ...start.directory ? { kind: 'directory', directory: start.directory } : {} };
	// The place and the mask of a search stay with the mode it was made in.
	if (view.mode && view.mode !== host.mode()) { query.mask = ''; query.masked = false; if (!start.query && !start.directory) query.kind = 'project'; }
	if (start.replace) query.replace ??= view.query.replace ?? ''; else delete query.replace;
	// DataGrip has no buttons for the project and a module.
	if (database && (query.kind === 'project' || query.kind === 'module')) query.kind = 'scope';
	if (!query.mask) query.mask = findMasks[database ? 'database' : 'java'][0];
	const save = () => { view.query = { ...query }; view.mode = host.mode(); host.writeState(JSON.stringify(view)); };

	const dialog = gitPart(document, 'div', 'rb-fd'), head = gitPart(document, 'div', 'rb-fd-head'), count = gitPart(document, 'span', 'rb-fd-count');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-label', name); count.setAttribute('role', 'status');
	const width = database ? 556 : 630, height = Math.min(page.innerHeight - 24, start.replace ? 646 : 578);
	dialog.style.width = `${width}px`; dialog.style.height = `${height}px`; dialog.style.left = `${Math.max(8, Math.round((page.innerWidth - width) / 2))}px`; dialog.style.top = `${Math.max(8, Math.round((page.innerHeight - height) / 3))}px`;

	let closed = false, isListed = false, timer = 0, stop: AbortController | undefined, places: FindPlace[] = [], lines: FindLine[] = [], chosen = 0, more = false, message = '', scopes: FindScope[] = [], modules: string[] = [];
	const toggle = (label: string, key: string, icon: string, field: 'matchCase' | 'words' | 'regex' | 'preserveCase') => {
		const button = gitButton(document, icon, `${label} ${key}`, () => { query[field] = !query[field]; button.setAttribute('aria-pressed', String(query[field])); (field === 'preserveCase' ? replacing! : searching).focus(); if (field !== 'preserveCase') schedule(); }, 'rb-fd-toggle');
		button.setAttribute('aria-label', label); button.setAttribute('aria-pressed', String(query[field])); return button;
	};
	const list = (anchor: HTMLElement, label: string, values: readonly string[], run: (value: string) => void) => { if (!values.length) return; const box = anchor.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, label, values.map(value => ({ title: value.split('\n')[0], run: () => run(value) }))); };

	// The text to find, and what replaces it.
	const field = (label: string, value: string, history: () => string[], change: (value: string) => void, tools: HTMLElement[]) => {
		const box = gitPart(document, 'div', 'rb-fd-field'), area = gitPart(document, 'textarea', 'rb-fd-text'); area.rows = 1; area.value = value; area.spellcheck = false; area.placeholder = label === 'Search' ? '' : label; area.setAttribute('aria-label', label); area.wrap = 'off';
		const fit = () => { area.rows = Math.max(1, Math.min(8, area.value.split('\n').length)); clear.hidden = !area.value; };
		const set = (text: string) => { area.value = text; fit(); change(text); area.focus(); };
		const clear = gitButton(document, 'close', 'Clear', () => set(''), 'rb-fd-clear'); fit();
		const past = gitButton(document, 'search', `${label} History Alt+Down`, () => list(past, `${label} History`, history(), set), 'rb-fd-past'); past.setAttribute('aria-label', `${label} History`);
		const line = gitButton(document, 'newline', 'New Line Ctrl+Shift+Enter', () => { area.setRangeText('\n', area.selectionStart, area.selectionEnd, 'end'); fit(); change(area.value); area.focus(); }); line.setAttribute('aria-label', 'New Line');
		area.addEventListener('input', () => { fit(); change(area.value); });
		box.append(past, area, ...label === 'Search' ? [clear] : [], line, ...tools); return { box, area, past, line };
	};
	const look = field('Search', query.text, () => view.texts, value => { query.text = value; schedule(); }, [toggle('Match case', 'Alt+C', 'case-sensitive', 'matchCase'), toggle('Words', 'Alt+W', 'whole-word', 'words'), toggle('Regex', 'Alt+X', 'regex', 'regex')]), searching = look.area;
	const swap = start.replace ? field('Replace', query.replace ?? '', () => view.replaces, value => { query.replace = value; }, [toggle('Preserve case', 'Alt+E', 'preserve-case', 'preserveCase')]) : undefined, replacing = swap?.area;

	// File mask, the filter and the pin.
	const masked = gitPart(document, 'input', ''), maskName = gitPart(document, 'label', 'rb-fd-mask-name'), mask = gitPart(document, 'input', 'rb-fd-mask'), maskList = gitButton(document, 'chevron-down', 'File masks', () => list(maskBox, 'File mask', [...new Set([...view.masks, ...findMasks[database ? 'database' : 'java']])], value => { mask.value = query.mask = value; schedule(); })), maskBox = gitPart(document, 'span', 'rb-fd-combo rb-fd-mask-box');
	masked.type = 'checkbox'; masked.checked = query.masked; masked.setAttribute('aria-label', 'File mask'); maskName.append(masked, 'File mask:'); mask.type = 'text'; mask.value = query.mask; mask.spellcheck = false; mask.setAttribute('aria-label', 'File mask pattern'); maskBox.append(mask, maskList);
	const masking = () => { mask.disabled = maskList.disabled = !masked.checked; maskBox.classList.toggle('rb-fd-off', !masked.checked); }; masking();
	masked.addEventListener('change', () => { query.masked = masked.checked; masking(); if (masked.checked) { mask.focus(); mask.select(); } schedule(); }); mask.addEventListener('input', () => { query.mask = mask.value; schedule(); });
	const funnel = gitButton(document, 'filter', 'Filter Search Results Ctrl+Alt+F', () => { const box = funnel.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Filter Search Results', findFilters.map(([id, title]) => ({ title, checked: query.filter === id, run: () => { query.filter = id; funnel.setAttribute('aria-pressed', String(id !== 'anywhere')); schedule(); } }))); });
	funnel.setAttribute('aria-label', 'Filter Search Results'); funnel.setAttribute('aria-pressed', String(query.filter !== 'anywhere'));
	const pin = gitButton(document, 'pin', 'Pin Window', () => { view.pinned = !view.pinned; pin.setAttribute('aria-pressed', String(view.pinned)); hold(); save(); }); pin.setAttribute('aria-pressed', String(view.pinned));
	head.append(gitPart(document, 'strong', '', name), count, gitPart(document, 'span', 'rb-fd-fill'), maskName, maskBox, funnel, pin);
	head.addEventListener('pointerdown', event => {
		if ((event.target as HTMLElement).closest('button, input, label, .rb-fd-combo')) return; event.preventDefault(); head.setPointerCapture?.(event.pointerId); const left = dialog.offsetLeft - event.clientX, top = dialog.offsetTop - event.clientY;
		const drag = (next: PointerEvent) => { dialog.style.left = `${Math.max(40 - dialog.offsetWidth, Math.min(page.innerWidth - 40, left + next.clientX))}px`; dialog.style.top = `${Math.max(0, Math.min(page.innerHeight - 40, top + next.clientY))}px`; };
		const end = () => { head.removeEventListener('pointermove', drag); head.removeEventListener('pointerup', end); head.removeEventListener('pointercancel', end); }; head.addEventListener('pointermove', drag); head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
	});

	// Where to search.
	const bar = gitPart(document, 'div', 'rb-fd-scopes'), kinds = gitPart(document, 'div', 'rb-fd-kinds'), detail = gitPart(document, 'div', 'rb-fd-where'); kinds.setAttribute('role', 'toolbar'); kinds.setAttribute('aria-label', 'Where to search');
	const choices: readonly (readonly [FindKind, string, string])[] = database ? [['scope', 'Scope', 's'], ['directory', 'Directory', 'd']] : [['project', 'In Project', 'p'], ['module', 'Module', 'm'], ['directory', 'Directory', 'd'], ['scope', 'Scope', 's']];
	const chooseKind = (kind: FindKind) => { query.kind = kind; drawWhere(); schedule(); };
	const kindButtons = choices.map(([kind, label, key]) => {
		const button = gitPart(document, 'button', 'rb-fd-kind'), at = label.toLowerCase().indexOf(key); button.type = 'button'; button.setAttribute('aria-label', label); button.append(label.slice(0, at), gitPart(document, 'u', '', label[at]), label.slice(at + 1));
		button.addEventListener('click', () => chooseKind(kind)); return { kind, key, button };
	});
	kinds.append(...kindButtons.map(item => item.button)); bar.append(kinds, detail);
	const combo = (label: string, value: string, open: (anchor: HTMLElement) => void) => { const button = gitPart(document, 'button', 'rb-fd-combo rb-fd-choice'); button.type = 'button'; button.setAttribute('aria-label', label); button.setAttribute('aria-haspopup', 'menu'); button.append(gitPart(document, 'span', '', value), gitPart(document, 'span', 'codicon codicon-chevron-down')); button.addEventListener('click', () => open(button)); return button; };
	const dots = (label: string, run: () => void) => { const button = gitPart(document, 'button', 'rb-fd-dots', '…'); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); button.addEventListener('click', run); return button; };
	const scopeEntries = (): RecordedMenuEntry[] => { const entries: RecordedMenuEntry[] = []; let group: string | undefined; for (const scope of scopes) { if (scope.group !== group) { if (entries.length) entries.push('-'); if (scope.group) entries.push({ caption: scope.group }); group = scope.group; } entries.push({ title: scope.label, checked: scope.id === query.scope, ...scope.off ? {} : { run: () => { if (scope.id === 'hierarchy') void chooseBase().catch(host.say); else { query.scope = scope.id; chosenPlace(); } } } }); } return entries; };
	// The box that had the focus is drawn anew. The keys go on in the field of the text.
	const chosenPlace = () => { drawWhere(); if (!dialog.contains(document.activeElement)) searching.focus(); schedule(); };
	// Class Hierarchy asks for the class each time it is chosen. Without one the scope stays as it was.
	const chooseBase = async () => { asking = true; try { const base = await host.chooseClass(query.base); if (closed) return; if (base) { query.scope = 'hierarchy'; query.base = base; drawWhere(); schedule(); } searching.focus(); } finally { asking = false; } };
	const drawWhere = () => {
		for (const { kind, button } of kindButtons) button.setAttribute('aria-pressed', String(kind === query.kind));
		// Until the lists are there what was chosen before stays as it is.
		if (query.kind === 'module') { if (isListed && !modules.includes(query.module)) query.module = modules[0] ?? ''; detail.replaceChildren(combo('Module', query.module, anchor => list(anchor, 'Module', modules, value => { query.module = value; chosenPlace(); }))); }
		else if (query.kind === 'scope') { if (isListed && !scopes.some(scope => scope.id === query.scope && !scope.off)) query.scope = scopes.find(scope => scope.id === 'project')?.id ?? ''; detail.replaceChildren(combo('Scope', scopes.find(scope => scope.id === query.scope)?.label ?? (isListed || !query.scope || query.scope === 'project' ? 'Project Files' : ''), anchor => { const box = anchor.getBoundingClientRect(); host.menu({ x: box.left, y: box.bottom + 2 }, 'Scope', scopeEntries()); }), dots('Edit Scopes', () => { shut(false); host.editScopes(); })); }
		else if (query.kind === 'directory') {
			const box = gitPart(document, 'span', 'rb-fd-combo rb-fd-folder'), input = gitPart(document, 'input', ''), set = (value: string) => { input.value = query.directory = value; schedule(); }; input.type = 'text'; input.value = query.directory; input.spellcheck = false; input.setAttribute('aria-label', 'Directory'); input.addEventListener('input', () => { query.directory = input.value; schedule(); });
			const past = gitButton(document, 'chevron-down', 'Recent directories', () => list(box, 'Directory', view.folders, set)), browse = () => void host.pickFolder(query.directory).then(folder => { if (folder && !closed) set(folder); if (!closed) input.focus(); }, host.say);
			const deep = gitButton(document, 'list-tree', 'Search recursively in subdirectories Alt+Y', () => { query.recursive = !query.recursive; deep.setAttribute('aria-pressed', String(query.recursive)); schedule(); }, 'rb-fd-deep'); deep.setAttribute('aria-label', 'Search recursively in subdirectories'); deep.setAttribute('aria-pressed', String(query.recursive));
			input.addEventListener('keydown', event => { if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); browse(); } }); box.append(input, past); detail.replaceChildren(box, dots('Select Directory Shift+Enter', browse), deep);
		} else detail.replaceChildren();
	};

	// The results, and the file of the chosen one below them.
	const main = gitPart(document, 'div', 'rb-fd-main'), results = gitPart(document, 'div', 'rb-fd-results'), lower = gitPart(document, 'div', 'rb-fd-lower'), file = gitPart(document, 'div', 'rb-fd-file'), box = gitPart(document, 'div', 'rb-fd-preview'), empty = gitPart(document, 'div', 'rb-fd-empty');
	results.setAttribute('role', 'listbox'); results.setAttribute('aria-label', 'Results'); let preview: FindPreview | undefined;
	const share = (value: number) => { view.split = value; results.style.flex = `0 0 ${Math.round(value * 100)}%`; }, line = findSplitter(document, false, () => main, share); share(view.split); lower.append(file, box); main.append(results, line, lower, empty);
	const select = (index: number) => {
		chosen = Math.max(0, Math.min(lines.length - 1, index)); for (const [at, row] of [...results.children].entries()) row.setAttribute('aria-selected', String(at === chosen)); results.children[chosen]?.scrollIntoView({ block: 'nearest' });
		const row = lines[chosen]; if (!row) { file.replaceChildren(); return; }
		const { name: title, folder } = host.file(row.uri); file.replaceChildren(gitPart(document, 'span', `rb-fd-file-name show-file-icons ${gitFileIcon(title)}`, title), gitPart(document, 'span', 'rb-fd-file-folder', folder));
		preview ??= host.preview(box); preview.show(row.places[0], places.filter(place => place.uri === row.uri));
	};
	const used = () => [query.matchCase && 'Match case', query.words && 'Words', query.regex && 'Regex'].filter((item): item is string => !!item);
	const clearOptions = () => { query.matchCase = query.words = query.regex = false; for (const button of look.box.querySelectorAll('.rb-fd-toggle')) button.setAttribute('aria-pressed', 'false'); searching.focus(); schedule(); };
	const draw = (searched: boolean, at = 0) => {
		detail.querySelector('.rb-fd-folder')?.classList.toggle('rb-fd-bad', message.length > 0 && message === findDirectoryProblem(query.directory));
		lines = findLines(places); const files = new Set(places.map(place => place.uri)).size; count.textContent = places.length ? findCount(places.length, files, more) : '';
		results.replaceChildren(...lines.map((row, index) => {
			const item = gitPart(document, 'div', 'rb-fd-row'), text = gitPart(document, 'span', 'rb-fd-code'), { name: title } = host.file(row.uri); item.setAttribute('role', 'option'); item.classList.toggle('rb-fd-library', row.uri.startsWith('rocketbrain-library:'));
			text.append(...findPieces(row.text, row.marks, 'rb-fd-mark').map(piece => gitPart(document, 'span', piece.className, piece.text)));
			const at = gitPart(document, 'span', 'rb-fd-at'); at.append(gitPart(document, 'span', lines[index - 1]?.uri === row.uri ? 'rb-fd-again' : '', title), ` ${row.line}`); item.append(text, at);
			item.addEventListener('mousedown', event => { if (event.button !== 0) return; event.preventDefault(); select(index); if (document.activeElement?.matches('button')) searching.focus(); }); item.addEventListener('dblclick', () => go()); return item;
		}));
		main.classList.toggle('rb-fd-none', !lines.length); empty.replaceChildren(); openButton.disabled = !query.text || !!message; for (const button of changing) button.disabled = !lines.length;
		if (lines.length) { select(at); return; }
		preview?.show(undefined, []); if (!searched && !message) { empty.append(gitPart(document, 'div', '', query.text ? 'Searching…' : 'Type the text to look for.')); return; }
		empty.append(gitPart(document, 'div', '', message || 'Nothing found')); const options = used();
		if (options.length) { const clear = gitPart(document, 'button', 'rb-fd-link', options.length === 1 ? 'Clear option' : 'Clear options'), row = gitPart(document, 'div', ''); clear.type = 'button'; clear.addEventListener('click', clearOptions); row.append(clear, gitPart(document, 'span', 'rb-fd-key', 'Alt+Shift+Backspace')); empty.append(gitPart(document, 'div', 'rb-fd-used', `Search ${options.length === 1 ? 'option' : 'options'} used: ${options.join(', ')}`), row); }
	};
	const schedule = () => {
		page.clearTimeout(timer); stop?.abort(); stop = undefined; message = findPatternProblem(query) ?? '';
		if (!query.text || message) { places = []; more = false; draw(true && !!message); return; }
		openButton.disabled = false;
		timer = page.setTimeout(() => {
			const own = stop = new AbortController();
			let shown = false;
			// What is found first is shown while the search goes on; the row that was chosen meanwhile stays chosen.
			const show = (found: FindAnswer, isOver: boolean) => { if (closed || own.signal.aborted) return; places = found.places; more = found.more; draw(isOver, shown ? Math.max(0, chosen) : 0); shown = places.length > 0; };
			host.search({ ...query }, host.limit(), own.signal, found => show(found, false)).then(found => show(found, true), error => { if (closed || own.signal.aborted) return; places = []; more = false; message = error instanceof Error ? error.message : String(error); draw(true); });
		}, 150);
	};

	// The bottom row.
	const foot = gitPart(document, 'div', 'rb-fd-foot'), tabName = gitPart(document, 'label', 'rb-fd-check'), tab = gitPart(document, 'input', ''); tab.type = 'checkbox'; tab.checked = view.newTab; tab.addEventListener('change', () => { view.newTab = tab.checked; save(); }); tabName.append(tab, 'Open results in new tab');
	const push = (label: string, title: string, run: () => void, primary = false) => { const button = gitPart(document, 'button', `rb-dialog-button${primary ? ' rb-dialog-primary' : ''}`, label); button.type = 'button'; button.title = title; button.addEventListener('click', run); return button; };
	const keep = () => { remember(view.texts, query.text); if (query.replace !== undefined) remember(view.replaces, query.replace); if (query.masked) remember(view.masks, query.mask); if (query.kind === 'directory') remember(view.folders, query.directory); save(); };
	const toWindow = () => { if (openButton.disabled) return; keep(); const asked = { ...query }; shut(false); void window.show(asked, view.newTab).catch(host.say); };
	const go = () => { const row = lines[chosen]; if (!row) return; keep(); const pinned = view.pinned; if (!pinned) shut(false); void host.open(row.places[0], { keep: pinned }).catch(host.say); };
	const replaceOne = () => { const place = lines[chosen]?.places[0]; if (!place) return; keep(); const at = places.indexOf(place); void host.replace([place], { ...query }).then(async edits => { if (closed) return; places = await host.fill(moveFindPlaces(places.filter(item => item !== place), edits)); draw(true); const next = places[Math.min(at, places.length - 1)]; if (next) select(lines.findIndex(row => row.places.includes(next) || row.uri === next.uri && row.line === next.line)); }).catch(host.say); };
	const replaceAll = async () => {
		if (!lines.length) return; keep(); const asked = { ...query }, all = more ? await host.search(asked, findWindowLimit, new AbortController().signal) : { places, more }; const files = new Set(all.places.map(place => place.uri)).size;
		asking = true; const yes = await host.confirm({ title: 'Replace All', ok: 'Replace All', text: `Replace ${gitCount(all.places.length, 'occurrence')} of '${asked.text}' in ${gitCount(files, 'file')} with '${asked.replace}'?` }); asking = false;
		if (!yes) { if (!closed) searching.focus(); return; } await host.replace(all.places, asked); if (!closed) { if (view.pinned) schedule(); else shut(); }
	};
	let asking = false;
	const openButton = push('Open in Find Window', 'Ctrl+Enter', toWindow), changing = start.replace ? [push('Replace All', 'Alt+Shift+Enter', () => void replaceAll().catch(host.say)), push('Replace', 'Alt+Enter', replaceOne, true)] : [];
	foot.append(tabName, gitPart(document, 'span', 'rb-fd-fill'), gitPart(document, 'span', 'rb-fd-key', 'Ctrl+Enter'), openButton, ...changing);

	const outside = (event: Event) => { const target = event.target as HTMLElement; if (!view.pinned && !asking && !dialog.contains(target) && !target.closest?.('.rb-tool-window-context-menu, .rb-dialog-backdrop')) shut(false); };
	const shut = (back = true) => { if (closed) return; closed = true; save(); page.clearTimeout(timer); stop?.abort(); preview?.dispose(); document.removeEventListener('pointerdown', outside, true); dialog.remove(); if (host.closeDialog === close) host.closeDialog = undefined; if (back) previous?.focus?.(); };
	const close = () => shut();
	// A pinned window lets other dialogs open beside it.
	const hold = () => { if (!view.pinned) host.closeDialog ??= close; else if (host.closeDialog === close) host.closeDialog = undefined; };
	dialog.addEventListener('keydown', event => {
		const target = event.target as HTMLElement, area = target === searching || target === replacing, inEditor = box.contains(target), key = event.key.toLowerCase(), plain = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
		const press = (button: HTMLElement | null | undefined) => { button?.click(); return !!button; }, toggles = look.box.querySelectorAll<HTMLElement>('.rb-fd-toggle');
		const done = event.key === 'Escape' ? (shut(), true)
			: inEditor ? false
			: event.key === 'Enter' && event.ctrlKey && event.shiftKey ? press((target === replacing ? swap : look)!.line)
			: event.key === 'Enter' && event.ctrlKey ? (toWindow(), true)
			: event.key === 'Enter' && event.altKey && changing.length ? press(changing[event.shiftKey ? 0 : 1])
			: event.key === 'Enter' && plain && !target.matches('button') ? (go(), true)
			: event.key === 'Backspace' && event.altKey && event.shiftKey ? (clearOptions(), true)
			: event.key === 'ArrowDown' && event.altKey && area ? press((target === replacing ? swap : look)!.past)
			: (event.key === 'ArrowDown' || event.key === 'ArrowUp') && plain && !(area && (target as HTMLTextAreaElement).value.includes('\n')) && !target.matches('button') ? (select(chosen + (event.key === 'ArrowDown' ? 1 : -1)), true)
			: (event.key === 'PageDown' || event.key === 'PageUp') && plain ? (select(chosen + (event.key === 'PageDown' ? 1 : -1) * Math.max(1, Math.floor(results.clientHeight / 24) - 1)), true)
			: event.altKey && event.ctrlKey && key === 'f' ? press(funnel)
			: event.altKey && !event.ctrlKey && !event.shiftKey ? key === 'c' ? press(toggles[0]) : key === 'w' ? press(toggles[1]) : key === 'x' ? press(toggles[2]) : key === 'e' ? press(swap?.box.querySelector<HTMLElement>('.rb-fd-toggle')) : key === 'y' ? press(detail.querySelector<HTMLElement>('.rb-fd-deep')) : press(kindButtons.find(item => item.key === key)?.button)
			: false;
		if (event.key === 'Tab' && !inEditor) {
			const stops = [...dialog.querySelectorAll<HTMLElement>('button, input, textarea')].filter(item => !(item as HTMLButtonElement).disabled && item.tabIndex >= 0 && item.getClientRects().length), edge = event.shiftKey ? stops[0] : stops.at(-1);
			if (document.activeElement === edge) { (event.shiftKey ? stops.at(-1) : stops[0])?.focus(); event.preventDefault(); }
		}
		if (done) event.preventDefault();
		// The keys of the workbench stay out; those of the editor below go on.
		if (done || !inEditor) event.stopPropagation();
	});
	dialog.append(head, look.box, ...swap ? [swap.box] : [], bar, main, foot); host.root.append(dialog); hold(); document.addEventListener('pointerdown', outside, true);
	// Only the keys of the editor below lead out of the window. A pinned one stays, as it does at a press beside it.
	endWithFocus(dialog, () => shut(false), () => previous?.focus?.(), place => view.pinned || asking || !!place.closest('.rb-tool-window-context-menu, .rb-dialog-backdrop'));
	drawWhere(); draw(false); searching.focus(); searching.select();
	void Promise.all([host.scopes(), database ? [] : host.modules()]).then(([foundScopes, foundModules]) => { if (closed) return; scopes = foundScopes; modules = foundModules; isListed = true; if (query.kind === 'scope' || query.kind === 'module') { const before = query.kind === 'module' ? query.module : query.scope; drawWhere(); if (before !== (query.kind === 'module' ? query.module : query.scope)) schedule(); } }).catch(host.say);
	if (query.text) schedule();
	return close;
}

// pieces: the title with parts in bold. owner: a tab that another window made, which no search takes over.
interface FindTab { id: number; pinned?: boolean; node: HTMLElement; owner?: string; pieces?(): readonly { text: string; isStrong?: boolean }[]; title(): string; show(): void; focus(): void; same(query: FindQuery | undefined, usages: FindUsages | undefined, stay?: boolean): void; next(step: 1 | -1): void; rerun(): Promise<void>; settings(): void; dispose(): void }

// The Find tool window: one tab for each search.
export function createFindWindow(host: FindHost, view: FindView, popup: (start: FindStart) => void) {
	const document = host.root.ownerDocument, node = gitPart(document, 'div', 'rb-gitw rb-fw'), blank = gitPart(document, 'div', 'rb-gitw-blank', 'Results of Find in Files and Find Usages appear here.');
	let tabs: FindTab[] = [], active: FindTab | undefined, strip: HTMLElement | undefined, options: HTMLButtonElement | undefined, number = 0;
	const save = () => host.writeState(JSON.stringify(view)), aim = createTabAim<FindTab>(document);

	// opening: every row is open at the start, or only those above the first place.
	const create = (first: FindQuery | undefined, firstUsages: FindUsages | undefined, opening?: 'all' | 'first'): FindTab => {
		let query = first, usages = firstUsages, found: FindFound | undefined, groups: Record<string, FindGroup> = {}, preview: FindPreview | undefined, stop: AbortController | undefined, rows: GitTreeRow[] = [];
		const closed = new Set<string>(), excluded = new Set<FindPlace>(), own = gitPart(document, 'div', 'rb-fw-tab'), side = gitPart(document, 'div', 'rb-gitw-side'), body = gitPart(document, 'div', 'rb-fw-body'), left = gitPart(document, 'div', 'rb-fw-left'), right = gitPart(document, 'div', 'rb-fw-right'), foot = gitPart(document, 'div', 'rb-fw-foot');
		const note = gitPart(document, 'div', 'rb-fw-note'), include = gitPart(document, 'button', 'rb-fw-link', 'Include them'); let noteTimer = 0;
		include.type = 'button'; include.addEventListener('click', () => { if (query) { query = { ...query, settings: true }; void load().then(() => tree.node.focus()).catch(host.say); } });
		const message = gitPart(document, 'span', '');
		note.append(gitPart(document, 'span', 'codicon codicon-search'), message, include); note.hidden = true; note.setAttribute('role', 'status');
		// A note goes after a while, except beside the buttons of a preview, where it belongs to the question.
		const tell = (skipped: boolean, details?: string) => {
			const view = document.defaultView!; view.clearTimeout(noteTimer); note.hidden = !skipped && !details;
			message.textContent = details || 'The settings files of the project were left out.'; include.hidden = !skipped;
			if (skipped || details && !usages?.actions) noteTimer = view.setTimeout(() => { note.hidden = true; }, 10000);
		};
		const placesOf = (row: GitTreeRow | undefined) => (row?.data as FindPlace[] | undefined) ?? [], leaf = (row: GitTreeRow | undefined) => row && !row.rows && placesOf(row).length > 0 ? row : undefined;
		const picked = () => [...new Set(tree.picked().flatMap(placesOf))];
		const open = (how?: { split?: boolean; keep?: boolean }) => { const [place] = picked(); if (place) void host.open(place, how).catch(host.say); };
		const leaves = () => { const all: GitTreeRow[] = []; const walk = (list: GitTreeRow[]) => { for (const row of list) if (row.rows) walk(row.rows); else if (leaf(row)) all.push(row); }; walk(rows); return all; };
		const rowsOf = () => findRows(found!.usages ? { ...found!, places: findShown(found!.places, view.hidden, groups, found!.access) } : found!, { mode: host.mode(), sorted: view.sortMembers, grouping: view.grouping, groups, excluded, file: host.file });
		const draw = (keepKey?: string) => {
			if (!found) return; rows = rowsOf(); tree.show(rows);
			const all = leaves(), want = all.find(row => row.key === keepKey) ?? all[0]; if (want) { reveal(want.key); tree.select(want.key); } else preview?.show(undefined, []); press();
		};
		const reveal = (key: string) => { let part = ''; for (const piece of key.split('\0')) { part = part ? `${part}\0${piece}` : piece; closed.delete(part); } tree.show(rows); };
		// Every file but the first is closed at the start. All usages of a symbol can be seen.
		const fold = () => {
			closed.clear(); rows = rowsOf();
			// DataGrip opens only the way to the first usage of SQL: the other groups and statements are closed.
			if (!opening && found?.places.some(place => place.unit)) { const walk = (list: GitTreeRow[]) => { for (const row of list) if (row.rows) { if (row.key !== 'targets') closed.add(row.key); walk(row.rows); } }; walk(rows); return; }
			if (opening === 'all' || !opening && usages && !usages.actions) return; let first = true;
			const walk = (list: GitTreeRow[], isTop: boolean) => { for (const row of list) if (row.rows) { if (opening === 'first' ? !isTop : row.file !== undefined) { if (!first || opening === 'first') closed.add(row.key); first = false; } walk(row.rows, false); } }; walk(rows, true);
		};
		const exclude = () => { const list = picked(), out = list.every(place => excluded.has(place)); for (const place of list) if (out) excluded.delete(place); else excluded.add(place); draw(tree.picked()[0]?.key); };
		const remove = (list = picked()) => {
			if (!found || !list.length) return;
			// Removing a usage from a refactoring preview also leaves it out of the edit.
			if (usages?.actions) for (const place of list) excluded.add(place);
			const gone = new Set(list), all = leaves(), at = all.findIndex(row => placesOf(row).some(place => gone.has(place)));
			found.places = found.places.filter(place => !gone.has(place));
			const next = all.slice(at + 1).find(row => placesOf(row).some(place => !gone.has(place))) ?? all.slice(0, Math.max(0, at)).at(-1); draw(next?.key);
		};
		const next = (step: 1 | -1) => { const all = leaves(), [row] = tree.picked(), at = all.findIndex(item => item === row || item.key === row?.key), to = at < 0 ? all[step > 0 ? 0 : all.length - 1] : all[at + step]; if (!to) return; reveal(to.key); tree.select(to.key); open({ keep: true }); };
		const text = () => { const out: string[] = []; const walk = (list: GitTreeRow[], level: number) => { for (const row of list) { out.push(`${'    '.repeat(level)}${row.pieces ? row.pieces.map(piece => piece.text).join('') : row.text}${row.detail ? `  (${row.detail})` : ''}`); if (row.rows) walk(row.rows, level + 1); } }; walk(rows, 0); return out.join('\n') + '\n'; };
		const group = (name: keyof FindGrouping) => { const value = !view.grouping[name]; view.grouping[name] = value; if (value && name === 'directory') view.grouping.package = false; if (value && name === 'package') view.grouping.directory = false; save(); for (const tab of tabs) tab.show(); };
		const grouping = (): RecordedMenuEntry[] => { const row = (title: string, name: keyof FindGrouping, key?: string) => ({ title, key, checked: view.grouping[name], run: () => group(name) });
			return [{ caption: 'Group By' }, row('Directory Structure', 'directory', 'Ctrl+Alt+D'), { title: 'File Structure', key: 'Ctrl+Alt+F', checked: true }, ...host.mode() === 'java' ? [row('Module', 'module', 'Ctrl+Alt+M'), { title: 'Flatten Modules', key: 'Ctrl+Alt+O', checked: true }, row('Package', 'package', 'Ctrl+Alt+P'), row('Production/Test', 'test')] : [row('Group by Directory', 'package', 'Ctrl+Alt+P')], row('Usage Type', 'type', 'Ctrl+Alt+T'), '-', row('Merge Usages from the Same Line', 'merge', 'Ctrl+L')]; };
		const entries = (): RecordedMenuEntry[] => { const list = picked(), has = list.length > 0, out = has && list.every(place => excluded.has(place)), run = (action: () => void) => has ? { run: action } : {};
			return [{ title: 'Rerun', key: 'Ctrl+F5', ...usages?.actions ? {} : { run: () => void rerun().catch(host.say) } }, '-', { title: 'Jump to Source', key: 'F4', ...run(() => open()) }, { title: 'Open in Right Split', key: 'Shift+Enter', ...run(() => open({ split: true })) }, { title: out ? 'Include' : 'Exclude', key: 'Delete', ...run(exclude) }, { title: 'Remove', key: 'Ctrl+X', ...run(() => remove()) }, '-', { title: 'Recent Find Usages', key: 'Alt+Down' }, '-', { title: 'Export to Text File', key: 'Alt+O', run: exporting }]; };
		const exporting = () => void host.save('occurrences.txt', text()).catch(host.say);
		const keys: Record<string, () => void> = { 'ctrl+f5': () => void rerun().catch(host.say), 'f4': () => open(), 'shift+enter': () => open({ split: true }), 'delete': exclude, 'ctrl+x': () => remove(), 'alt+o': exporting, 'ctrl+alt+arrowdown': () => next(1), 'ctrl+alt+arrowup': () => next(-1), 'ctrl+alt+d': () => group('directory'), 'ctrl+alt+m': () => { if (host.mode() === 'java') group('module'); }, 'ctrl+alt+p': () => group('package'), 'ctrl+alt+t': () => group('type'), 'ctrl+l': () => group('merge'), 'ctrl+alt+shift+f7': () => settings(), 'alt+enter': () => { if (query?.replace !== undefined) void replace(picked()).catch(host.say); }, 'alt+shift+enter': () => { if (query?.replace !== undefined) void replace().catch(host.say); } };
		const tree = createGitTree(document, { label: 'Usages', many: true, closed, menu: (_rows, point) => host.menu(point, 'Usage', entries()), open: () => open(),
			select: list => { const row = leaf(list[0]), [place] = placesOf(row); press(); if (!view.preview) return; if (place) preview ??= host.preview(box); preview?.show(place, place ? found!.places.filter(item => item.uri === place.uri) : []); hint.hidden = !!place; },
			key: event => { const run = keys[`${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`]; run?.(); return !!run; } });
		// Navigate with Single Click: the editor shows the pressed place, the focus stays in the tree.
		tree.node.addEventListener('click', event => { if (view.singleClick && !event.ctrlKey && !event.shiftKey && !(event.target as HTMLElement).closest('.rb-gitw-twisty, button') && leaf(tree.picked()[0])) open({ keep: true }); });
		const box = gitPart(document, 'div', 'rb-fw-preview'), hint = gitPart(document, 'div', 'rb-gitw-blank', 'Choose an occurrence to see its file here.'); right.append(box, hint);
		const button = (icon: string, label: string, key: string, run: (button: HTMLButtonElement) => void) => { const made = gitButton(document, icon, key ? `${label} ${key}` : label, run); made.setAttribute('aria-label', label); return made; };
		const up = button('arrow-up', 'Previous Occurrence', 'Ctrl+Alt+Up', () => next(-1)), down = button('arrow-down', 'Next Occurrence', 'Ctrl+Alt+Down', () => next(1)), all = (shut: boolean) => { const walk = (list: GitTreeRow[]) => { for (const row of list) if (row.rows) { if (shut && row.key !== 'found' && row.key !== 'targets') closed.add(row.key); else closed.delete(row.key); walk(row.rows); } }; walk(rows); tree.show(rows); };
		const eye = button('layout-sidebar-right', 'Preview Source', '', () => { view.preview = !view.preview; save(); arrange(); const [row] = tree.picked(); if (row) tree.select(row.key); });
		const arrange = () => { eye.setAttribute('aria-pressed', String(view.preview)); right.hidden = line.hidden = !view.preview; left.style.flex = view.preview ? '0 0 50%' : '1 1 0'; };
		const line = findSplitter(document, true, () => body, share => { left.style.flex = `0 0 ${Math.round(share * 100)}%`; });
		const press = () => { const list = leaves(), at = list.findIndex(row => row.key === tree.picked()[0]?.key); up.disabled = at <= 0 || !list.length; down.disabled = !list.length || at === list.length - 1; for (const item of changing) item.disabled = !list.length; };
		const refresh = button('refresh', 'Rerun', 'Ctrl+F5', () => void rerun().catch(host.say)), gear = button('gear', 'Settings…', 'Ctrl+Alt+Shift+F7', () => settings()), gearLine = gitPart(document, 'hr');
		const toggle = (icon: string, label: string, name: keyof FindHidden) => { const made = button(icon, label, '', () => { view.hidden[name] = !view.hidden[name]; save(); for (const tab of tabs) tab.show(); tab.show(); }); made.dataset.hides = name; return made; };
		const toggles = host.mode() === 'java' ? [toggle('arrow-left', 'Show Read Access', 'read'), toggle('arrow-right', 'Show Write Access', 'write'), toggle('folder-library', 'Show Results In Generated Code', 'generated'), toggle('symbol-namespace', 'Show Import Statements', 'imports'), toggle('comment', 'Show Usages in Comments', 'comments')]
			: [toggle('arrow-left', 'Show Read Access', 'read'), toggle('arrow-right', 'Show Write Access', 'write'), toggle('comment', 'Show Usages in Comments', 'comments')];
		const tint = () => { for (const item of toggles) item.setAttribute('aria-pressed', String(!view.hidden[item.dataset.hides as keyof FindHidden])); };
		side.append(refresh, up, down, gearLine, gear, gitPart(document, 'hr'), button('eye', 'Group By', '', made => { const at = made.getBoundingClientRect(); host.menu({ x: at.right + 2, y: at.top }, 'Group By', grouping()); }), ...toggles, button('expand-all', 'Expand All', '', () => all(false)), button('collapse-all', 'Collapse All', '', () => all(true)), gitPart(document, 'hr'), eye); const folding = gitFoldBar(document, side, host.menu);
		const change = (label: string, title: string, run: () => void) => { const made = gitPart(document, 'button', 'rb-dialog-button', label); made.type = 'button'; made.title = title; made.addEventListener('click', run); return made; };
		const changing = [change('Replace All', 'Alt+Shift+Enter', () => void replace().catch(host.say)), change('Replace', 'Alt+Enter', () => void replace(picked()).catch(host.say))], enter = gitPart(document, 'span', 'rb-fd-key', 'Alt+Enter');
		const checks = new Map<string, HTMLInputElement>(), above = gitPart(document, 'div', 'rb-fw-above');
		const choice = (action: FindAction, name: string) => {
			const row = gitPart(document, 'label', 'rb-fd-check'), box = gitPart(document, 'input', ''); box.type = 'checkbox'; box.checked = action.checked === true; checks.set(name, box);
			row.append(box, gitPart(document, 'span', '', action.label)); return row;
		};
		const act = (action: FindAction) => { const left = [...excluded].map(({ uri, line, column, endLine, endColumn }) => ({ uri, line, column, endLine, endColumn })); const marks = checks.size ? Object.fromEntries([...checks].map(([name, box]) => [name, box.checked])) : undefined; const box = action.clears ? checks.get(action.clears) : undefined; if (box) box.checked = false; if (!action.keep) close(tab, !!action.command); if (action.command) void host.act(action, left, marks).catch(host.say); };
		// The buttons below the tree: Replace, or those that came with the usages.
		const dress = () => { const own = usages?.actions; for (const item of toggles) item.hidden = !usages; folding.fit(); refresh.hidden = !!own; gear.hidden = gearLine.hidden = !!own && !own.some(action => action.again); foot.hidden = own ? !own.length : query?.replace === undefined; foot.replaceChildren(...own ? own.filter(action => !action.check && !action.side).map(action => change(action.label, '', () => act(action))) : [...changing, enter]);
			const more = own?.filter(action => action.check || action.side) ?? []; checks.clear(); above.hidden = !more.length; above.replaceChildren(...more.map(action => action.check ? choice(action, action.check) : change(action.label, '', () => act(action)))); };
		left.append(tree.node); body.append(left, line, right); const main = gitPart(document, 'div', 'rb-fw-main'); main.append(body, above, foot, note); own.append(side, main); arrange();

		const replace = async (list: readonly FindPlace[] = found?.places ?? []) => {
			if (!found || !query) return; const want = list.filter(place => !excluded.has(place)); if (!want.length) return;
			const edits = await host.replace(want, query), gone = new Set(want), rest = found.places.filter(place => !gone.has(place)); excluded.clear(); found.places = await host.fill(moveFindPlaces(rest, edits)); const at = tree.picked()[0]?.key; draw(at);
		};
		const load = async () => {
			tell(false); stop?.abort(); const asked = stop = new AbortController(), scopes = await host.scopes().catch(() => []); if (asked.signal.aborted) return;
			if (query) { const answer = await host.search(query, findWindowLimit, asked.signal), where = findWhere(query, scopes); if (asked.signal.aborted) return; found = { title: findTitle(query), caption: 'Targets', name: `${findTitle(query)} in ${where}`, where, places: answer.places, more: answer.more, usages: false }; tell(answer.skipped === true); }
			else if (usages) { const shown = usages, tables = shown.places.length > 0 && shown.places.every(place => place.table), filled = tables ? shown.places.map(place => ({ ...place, text: place.table!.name, from: 0, to: 0 })) : await host.fill(shown.places); if (asked.signal.aborted) return; const types = new Map(shown.places.map(place => [`${place.uri}:${place.line}:${place.column}`, { type: place.type, nonCode: place.nonCode, note: place.note, unit: place.unit, access: place.access }])); found = { also: shown.also, icon: shown.icon, title: shown.title, caption: shown.caption, name: shown.name, detail: shown.detail, where: shown.where, heading: shown.heading, access: shown.access, places: filled.map(place => ({ ...place, ...types.get(`${place.uri}:${place.line}:${place.column}`) })), more: false, usages: true }; }
			if (!found) return; const { places } = found; groups = places.some(place => place.table) ? {} : await host.groups([...new Set(places.map(place => place.uri))]).catch(() => ({})); if (asked.signal.aborted) return;
			const owners = host.mode() === 'java' ? await host.owners(places).catch(() => []) : []; if (asked.signal.aborted) return; places.forEach((place, index) => { place.within = owners[index]; });
			if (usages?.notes?.length) tell(false, usages.notes.join(' '));
			excluded.clear(); dress(); fold(); draw(); hint.hidden = found.places.length > 0;
		};
		const rerun = async () => { if (usages?.actions) return; if (usages) await host.usagesAgain(usages, false); else await load(); };
		const settings = () => { const again = usages?.actions?.find(action => action.again); if (again) act(again); else if (usages?.actions) return; else if (usages) void host.usagesAgain(usages, true).catch(host.say); else if (query) popup({ replace: query.replace !== undefined, query }); };
		dress();
		const tab: FindTab = { id: ++number, node: own, title: () => query ? findTitle(query) : usages?.title ?? '', show: () => { arrange(); tint(); if (found) draw(tree.picked()[0]?.key); }, focus: () => tree.node.focus(), next, rerun, settings,
			same: (nextQuery, nextUsages, stay) => { query = nextQuery; usages = nextUsages; void load().then(() => { if (!stay) tree.node.focus(); }).catch(host.say); }, dispose: () => { tell(false); folding.dispose(); stop?.abort(); preview?.dispose(); preview = undefined; } };
		void load().then(() => { if (active === tab) tree.node.focus(); }).catch(host.say); return tab;
	};

	const select = (tab: FindTab | undefined) => { active = tab; node.replaceChildren(tab ? tab.node : blank); if (tab) tab.show(); drawTabs(); };
	// The focus was in the closed tab: it goes on to the one shown in its place.
	const close = (tab: FindTab, acting = false) => {
		const index = tabs.indexOf(tab), held = tab.node.contains(document.activeElement); if (index < 0) return;
		tabs.splice(index, 1); tab.dispose();
		const own = usageTabs.get(tab);
		if (own && (!own.actions || own.closed && !acting)) host.usagesClosed?.(own.id, own);
		if (active === tab) select(tabs[Math.min(index, tabs.length - 1)]); else drawTabs();
		if (held) active?.focus(); if (!tabs.length) host.hideWindow?.();
	};
	const drawTabs = () => {
		if (!strip) return; const element = (className: string, label: string) => { const button = gitPart(document, 'button', className); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); return button; };
		strip.replaceChildren(...tabs.map(tab => {
			const item = gitPart(document, 'div', `rb-terminal-tab${tab === active ? ' rb-selected' : ''}`), shut = tab.pinned ? element('rb-terminal-tab-close rb-tab-pinned codicon codicon-pinned', 'Unpin Tab') : element('rb-terminal-tab-close codicon codicon-close', 'Close Tab'); aim.watch(item, tab); item.setAttribute('role', 'tab'); item.setAttribute('aria-selected', String(tab === active)); item.setAttribute('aria-label', tab.title()); item.title = tab.title();
			shut.addEventListener('click', event => { event.stopPropagation(); if (tab.pinned) pin(tab); else close(tab); }); const label = gitPart(document, 'span', 'rb-terminal-tab-label', tab.pieces ? '' : tab.title()); label.append(...(tab.pieces?.() ?? []).map(piece => gitPart(document, piece.isStrong ? 'b' : 'span', '', piece.text))); item.append(label, shut);
			item.addEventListener('mousedown', event => { if (event.button === 1) { event.preventDefault(); close(tab); } }); item.addEventListener('click', () => { if (tab !== active) select(tab); tab.focus(); }); return item;
		}));
	};
	// The next search leaves a pinned tab alone.
	const pin = (tab: FindTab) => { tab.pinned = !tab.pinned; drawTabs(); };
	const open = async (query: FindQuery | undefined, usages: FindUsages | undefined, newTab: boolean) => {
		const before = usages ? tabs.find(tab => usageTabs.get(tab)?.id === usages.id) : undefined, reuse = before ?? (newTab || active?.owner || active?.pinned || usages && !usages.actions && view.usagesInNewTab ? undefined : active);
		if (reuse) {
			const old = usageTabs.get(reuse);
			if (old?.actions && old.closed && old.id !== usages?.id) host.usagesClosed?.(old.id, old);
			reuse.same(query, usages); if (usages) usageTabs.set(reuse, usages); else usageTabs.delete(reuse); select(reuse);
		} else { const tab = create(query, usages); tabs.push(tab); if (usages) usageTabs.set(tab, usages); select(tab); }
		await host.showWindow();
	};
	const migration = async (request: TypeMigrationRequest) => {
		const tab: FindTab = { id: ++number, owner: request.id, ...createTypeMigrationTab(host, request, { usages: usages => create(undefined, usages, 'all'), splitter: findSplitter, close: () => close(tab) }) }, before = tabs.find(item => item.owner === request.id);
		if (before) { tabs.splice(tabs.indexOf(before), 1, tab); before.dispose(); } else tabs.push(tab); select(tab); await host.showWindow(); tab.focus();
	};
	const usageTabs = new WeakMap<FindTab, FindUsages>(); node.append(blank);
	return {
		// The usages that another window shows below its own parts.
		part: (usages: FindUsages) => create(undefined, usages, 'first'),
		show: (query: FindQuery, newTab: boolean) => open(query, undefined, newTab), usages: (usages: FindUsages, newTab: boolean) => open(undefined, usages, newTab), migration,
		attach(body: HTMLElement | undefined) { if (!body || node.parentElement === body) return; body.classList.add('rb-gitw-body'); body.append(node); },
		// The tabs stand in the title of the tool window, before Options and Hide.
		header(button: HTMLButtonElement, shown: boolean) {
			const title = button.parentElement; if (!shown || !title) { if (options === button) { strip?.remove(); strip = options = undefined; title?.parentElement?.classList.remove('rb-terminal-header'); } return; }
			if (!strip) { strip = gitPart(document, 'div', 'rb-terminal-tabs rb-gitw-tabs'); strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Find'); }
			options = button; title.parentElement?.classList.add('rb-terminal-header'); if (strip.parentElement !== title) { title.insertBefore(strip, title.querySelector(':scope > .title-label')?.nextSibling ?? title.firstChild); drawTabs(); }
		},
		// Where the next Find Usages goes: a tab of its own, or the chosen one with the usages of this id.
		target: () => ({ own: view.usagesInNewTab || active?.pinned === true || !!active?.owner, id: active && usageTabs.get(active)?.id }),
		// The choices under View Options, and what the menus of the window ask about its tabs.
		toggle(name: 'singleClick' | 'sortMembers' | 'usagesInNewTab') { view[name] = !view[name]; save(); if (name === 'sortMembers') active?.show(); },
		option(name: string): boolean {
			const tab = aim.at(tabs, active);
			return name === 'any' ? tabs.length > 0 : name === 'many' ? tabs.length > 1 : name === 'pinned' ? tab?.pinned === true : name === 'loose' ? !!tab && !tab.pinned : name === 'singleClick' || name === 'sortMembers' || name === 'usagesInNewTab' ? view[name] : false;
		},
		tab(name: 'next' | 'previous' | 'close' | 'closeAll' | 'closeOthers' | 'pin') {
			const at = aim.take(tabs, active), index = tabs.indexOf(at!); if (index < 0) return; if (name === 'pin') return pin(at!);
			if (name === 'next' || name === 'previous') { const tab = tabs[(index + (name === 'next' ? 1 : tabs.length - 1)) % tabs.length]; select(tab); tab.focus(); } else if (name === 'close') close(at!); else for (const tab of [...tabs]) if (name === 'closeAll' || tab !== at) close(tab);
		},
		// For the keys that work outside the window.
		next: (step: 1 | -1) => active?.next(step), rerun: () => active?.rerun(), settings: () => active?.settings(), get filled() { return tabs.length > 0; },
		focus: () => active?.focus(), dispose() { aim.dispose(); for (const tab of tabs) tab.dispose(); tabs = []; strip?.remove(); node.remove(); },
	};
}
// END ROCKETBRAIN FIND WINDOW
