import { createGitTree, gitButton, gitChoice, gitDialog, gitInput, gitPart, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import type { TableEditorWorkbench } from './rocketbrainTableEditor.js';

// BEGIN ROCKETBRAIN DATA TRANSFER
// The Export Data and the Import window of Database Explorer, laid out as DataGrip 2026.3 shows them (_local/qa-0315/observed.md).
// They ask the extension for previews, tables and statements, and it does the work after they close (src/db/data-transfer-vscode.js).

export interface TransferFrom { kind: 'table' | 'file' | 'query'; sql?: string; grid?: boolean; cached?: boolean; source?: string; schema?: string; name?: string; place?: string; dataOnly?: boolean; view?: boolean; path?: string; charset?: string; format?: string; header?: boolean; rowHeader?: boolean; trim?: boolean; sheet?: string }
export interface TransferTo { source: string; schema: string; table: string; existing: boolean; columns: { name: string; type: string; from: string | null }[]; errors?: string; asNull: boolean; edits?: StructureEdit[] }
export interface ImportRequest { from: TransferFrom[]; to?: { source: string; schema: string; table?: string }; temporary: string; charsets: readonly string[]; formats?: readonly (readonly [string, string])[] }
export interface ExportRequest { sources: readonly string[]; names: readonly string[]; ddl?: boolean; directory: string; extractors: readonly { id: string; label: string; extension?: string; options?: readonly string[]; off?: boolean; on?: Record<string, boolean> }[]; extractor: string }
interface SourceColumn { name: string; type: string; kind?: string }
interface SourceRead { columns: SourceColumn[]; rows: (string | null)[][]; note: string; dialect?: string; format?: string; header?: boolean; trim?: boolean; rowHeader?: boolean; detected?: string; keys?: boolean; cached?: boolean; sheets?: { id: string; name: string }[]; sheet?: string }
interface TargetRead { tables: string[]; table: string; existing: boolean; columns: { name: string; type: string; generated?: boolean; counts?: boolean; from?: string }[] }
export interface TransferAsk { <T = Record<string, unknown>>(action: string, request?: Record<string, unknown>): Promise<T & { error?: string }> }

const optionNames: Record<string, string> = { transpose: 'Transpose', columnHeader: 'Add column header', rowHeader: 'Add row header', separateSheet: 'Output query to separate sheet' };
const formatNames: readonly [string, string][] = [['csv', 'CSV'], ['tsv', 'TSV'], ['pipe', 'Pipe-separated'], ['semicolon', 'Semicolon-separated']];
const joined = (folder: string, name: string) => `${folder.replace(/[\\/]+$/u, '')}${folder.includes('/') && !folder.includes('\\') ? '/' : '\\'}${name}`;
// What the export preview shows in colours. Every kind of text has one pattern: a comment, a text, a number, a word of the language, a name.
const SQL_WORDS = 'insert|into|values|update|set|where|and|or|is|not|null|create|table|primary|key|foreign|references|constraint|unique|check|default|generated|always|by|as|identity|stored|virtual|on|delete|cascade|overriding|system|value|like|true|false|from|select|date|time|timestamp|cast|index|if|exists';
const previewPatterns: Record<string, RegExp> = {
	sql: new RegExp(`(?<comment>--[^\\n]*|/\\*[^]*?\\*/)|(?<string>'(?:[^'\\\\]|''|\\\\[^])*')|(?<name>"(?:[^"]|"")*"|\`[^\`]*\`)|(?<number>\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b)|(?<word>\\b(?:${SQL_WORDS})\\b)`, 'giu'),
	json: /(?<name>"(?:\\.|[^"\\])*"(?=:))|(?<string>"(?:\\.|[^"\\])*")|(?<number>-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|(?<word>\b(?:true|false|null)\b)/giu,
	xml: /(?<comment><!--[^]*?-->|<[?!][^>]*>)|(?<name><\/?[\p{L}_][\p{L}\p{N}_.:-]*|\/?>)|(?<string>(?<==)"[^"]*")/gu,
	py: /(?<string>'(?:\\.|[^'\\])*')|(?<number>-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)|(?<word>\b(?:import|as|None|True|False)\b)/giu
};
previewPatterns.html = previewPatterns.xml;
export function colouredText(document: Document, text: string, extension = ''): Node[] {
	const pattern = Object.hasOwn(previewPatterns, extension) ? previewPatterns[extension] : undefined, parts: Node[] = [];
	if (!pattern || text.length > 200000) return [document.createTextNode(text)];
	let at = 0;
	for (const match of text.matchAll(pattern)) {
		if (match.index > at) parts.push(document.createTextNode(text.slice(at, match.index)));
		const kind = Object.entries(match.groups ?? {}).find(([, found]) => found !== undefined)![0];
		parts.push(gitPart(document, 'span', `rb-dt-${kind}`, match[0])); at = match.index + match[0].length;
	}
	if (at < text.length) parts.push(document.createTextNode(text.slice(at)));
	return parts;
}
const fileName = (name: string) => name.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_');
const stem = (file: string) => (file.split(/[\\/]/u).at(-1) ?? '').replace(/\.[^.]+$/u, '');
const option = (document: Document, value: string, text: string, off = false) => { const item = gitPart(document, 'option', '', text); item.value = value; item.disabled = off; return item; };
const browsing = (document: Document, input: HTMLInputElement, label: string, pick: (at: string) => Promise<string | undefined>) => {
	const box = gitPart(document, 'span', 'rb-dt-path'), open = async () => { const found = await pick(input.value); if (found) { input.value = found; input.dispatchEvent(new Event('input', { bubbles: true })); } input.focus(); };
	const button = gitButton(document, 'folder', label, () => void open());
	input.addEventListener('keydown', event => { if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); event.stopPropagation(); void open(); } });
	box.append(input, button); return { box, button };
};

// Export Data to File, Export Data to Files.
export function showExportData(host: GitDialogHost, request: ExportRequest, ask: TransferAsk): Promise<{ state?: string } | undefined> {
	const document = host.root.ownerDocument, several = request.names.length > 1;
	return gitDialog<{ state?: string }>(host, { title: 'Export Data', width: 850, height: 653, help: true, ok: several ? 'Export to Files' : 'Export to File' }, (body, frame) => {
		const left = gitPart(document, 'div', 'rb-dt-choices'), right = gitPart(document, 'div', 'rb-dt-result'), source = gitPart(document, 'div', 'rb-dt-sources'), options = gitPart(document, 'div', 'rb-dt-options');
		const caption = (text: string, control?: HTMLElement) => { const node = gitPart(document, control ? 'label' : 'div', 'rb-dt-caption', text); if (control) node.append(control); return node; };
		source.append(...request.sources.map(name => gitPart(document, 'div', '', name))); source.setAttribute('aria-label', 'Source');
		const extractor = gitPart(document, 'select', 'rb-dialog-input'), chosen: Record<string, boolean> = { generated: true };
		extractor.append(...request.extractors.map(({ id, label, off }) => option(document, id, label, off))); extractor.value = request.extractor; extractor.setAttribute('aria-label', 'Extractor');
		const about = () => request.extractors.find(({ id }) => id === extractor.value)!;
		const place = gitInput(document, '', several ? 'Output directory' : 'Output file'); let typed = false;
		const follow = () => { if (several) { if (!place.value) place.value = request.directory; return; } const extension = about().extension ?? 'txt'; place.value = typed && place.value ? place.value.replace(/\.[A-Za-z0-9]+$/u, `.${extension}`) : joined(request.directory, `${fileName(request.names[0])}.${extension}`); };
		place.addEventListener('input', () => { typed = true; frame.say(); });
		const path = browsing(document, place, 'Browse… (Shift+Enter)', async at => (await ask<{ path?: string }>('browse', several ? { what: 'folder', title: 'Export Data', at } : { what: 'save', title: 'Export Data', at, name: about().label, extension: about().extension })).path);

		const lines = gitPart(document, 'pre', 'rb-dt-numbers'), text = gitPart(document, 'pre', 'rb-dt-text'), note = gitPart(document, 'div', 'rb-dt-note'), preview = gitPart(document, 'div', 'rb-dt-preview');
		preview.tabIndex = 0; preview.setAttribute('role', 'textbox'); preview.setAttribute('aria-readonly', 'true'); preview.setAttribute('aria-multiline', 'true'); preview.setAttribute('aria-label', 'Export preview'); preview.append(lines, text, note);
		let asked = 0;
		const show = async () => {
			const now = ++asked, answer = await ask<{ text?: string; note?: string }>('exportPreview', { extractor: extractor.value, options: { ...chosen } });
			if (now !== asked) return;
			const made = answer.text ?? ''; text.replaceChildren(...colouredText(document, made, about().extension)); lines.textContent = made ? Array.from({ length: made.split('\n').length }, (_none, at) => at + 1).join('\n') : ''; note.textContent = answer.note ?? ''; preview.scrollTop = 0;
			frame.say(answer.error);
		};
		const tick = (name: string, label: string, off = false) => { const choice = gitChoice(document, 'checkbox', label, (chosen[name] ?? about().on?.[name]) === true); choice.input.disabled = off; choice.input.addEventListener('change', () => { chosen[name] = choice.input.checked; void show(); }); return choice.row; };
		const turn = () => {
			const rows: HTMLElement[] = (about().options ?? []).map(name => tick(name, optionNames[name] ?? name));
			if (extractor.value === 'insert') { const columns = gitPart(document, 'div', 'rb-dt-columns', 'Add columns:'); columns.append(tick('computed', 'Computed'), tick('generated', 'Generated')); rows.push(columns, tick('ddl', 'Add table definition (DDL)', request.ddl === false)); }
			options.replaceChildren(...rows); copy.disabled = extractor.value === 'xlsx'; follow(); void show();
		};
		const copy = gitPart(document, 'button', 'rb-dialog-button', 'Copy to Clipboard'); copy.type = 'button';
		const work = async (action: string, more: Record<string, unknown>) => {
			frame.accept.disabled = true; frame.say();
			const answer = await ask<{ state?: string }>(action, { extractor: extractor.value, options: { ...chosen }, ...more });
			frame.accept.disabled = false;
			if (answer.error) { frame.say(answer.error); frame.accept.focus(); } else if (answer.state !== 'asked') frame.finish(answer); else frame.accept.focus();
		};
		copy.addEventListener('click', () => void work('exportText', {}));
		if (!several) frame.footer.append(copy);
		extractor.addEventListener('change', () => { void ask('remember', { extractor: extractor.value }); turn(); });
		if (request.sources.length) left.append(caption('Source:'), source);
		left.append(caption('Extractor:', extractor), options, caption(several ? 'Output directory:' : 'Output file:', path.box)); right.append(caption('Export preview:'), preview);
		body.classList.add('rb-dt-export'); body.append(left, right); frame.dialog.classList.add('rb-dt-window');
		turn();
		return { focus: extractor, read: () => { void work('exportRun', { place: place.value }); return undefined; } };
	});
}

// Import Data from File(s)… and Copy Table to….
interface From extends TransferFrom { id: string; begun?: Pick<TransferFrom, 'sql' | 'source' | 'schema' | 'place'>; read?: SourceRead; error?: string; shownError?: string }
interface Column { name: string; type: string; from?: string | null; auto: string | null; typed?: boolean; off?: boolean }
interface To { id: string; from: string; source?: string; place?: string; schema?: string; table?: string; shown: string; existing: boolean; tables: string[]; columns: Column[]; mapped?: boolean; log: boolean; file?: string; asNull: boolean; error?: string; ddlError?: string; here?: number; structure?: CopyStructure; editing?: boolean; edits?: StructureEdit[] }
interface Place { source: string; name: string; schema: string; table?: string }
type StructureKind = 'table' | 'columns' | 'keys' | 'foreignKeys' | 'indexes' | 'checks';
interface StructurePart {
	original?: string; name: string; comment?: string; engine?: string; collation?: string; type?: string; counted?: boolean;
	expression?: string; primary?: boolean; detail?: string; predicate?: string;
}
interface StructureEdit { kind: StructureKind; original: string; name?: string; comment?: string }
type CopyStructure = { table: StructurePart } & Record<Exclude<StructureKind, 'table'>, StructurePart[]>;
interface StructureRow { to: To; kind: StructureKind; part: StructurePart; icon: string }

// The pencil adds the destination trees to the existing mapping tree. A key
// refers to the source part, so typing a new name leaves the row selected.
function structureTree(tos: To[], parts: Map<string, StructureRow>): GitTreeRow[] {
	parts.clear();
	const tables: GitTreeRow[] = [];
	for (const to of tos) {
		const model = to.structure;
		if (!to.editing || !model || to.existing) continue;
		const row = (kind: StructureKind, part: StructurePart, icon: string, detail?: string, prefix = kind, index = 0): GitTreeRow => {
			const key = JSON.stringify([to.id, prefix, part.original ?? index]);
			parts.set(key, { to, kind, part, icon });
			return { key, text: part.name, icon, detail, className: kind === 'table' ? 'rb-te-new' : '' };
		};
		const folder = (text: string, rows: GitTreeRow[] = []): GitTreeRow => ({ key: `${to.id}:${text}`, text, icon: 'folder', ...(rows.length ? { detail: String(rows.length), rows } : {}) });
		const root = row('table', model.table, 'table', to.place);
		root.rows = [
			folder('columns', model.columns.map(p => row('columns', p, 'symbol-field', `${p.type}${p.counted ? ' (auto increment)' : ''}${p.expression ? ` = ${p.expression}` : ''}`))),
			folder('keys', model.keys.map(p => row('keys', p, 'key', p.detail))),
			folder('foreign keys', model.foreignKeys.map(p => row('foreignKeys', p, 'references', p.detail))),
			folder('indexes', [...model.keys.map(p => row('keys', p, 'list-ordered', `${p.detail} UNIQUE`, 'indexes')),
				...model.indexes.map(p => row('indexes', p, 'list-ordered', p.detail))]),
			folder('checks', model.checks.map((p, i) => row('checks', p, 'checklist', `(${p.predicate})`, 'checks', i))),
			folder('triggers'), folder('partitions'), folder('virtual columns'), folder('virtual foreign keys')
		];
		tables.push(root);
	}
	return tables.length ? [{ key: 'tables', text: 'tables', detail: String(tables.length), icon: 'folder', rows: tables }] : [];
}

export function showImportData(host: GitDialogHost, request: ImportRequest, ask: TransferAsk): Promise<{ list: { from: TransferFrom; to: TransferTo }[] } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog<{ list: { from: TransferFrom; to: TransferTo }[] }>(host, { title: 'Import', width: 800, height: 800, help: true, free: true }, (body, frame) => {
		const froms: From[] = [], tos: To[] = [];
		const parts = new Map<string, StructureRow>();
		let pencil: HTMLButtonElement | undefined;
		let number = 0, chosen = '', follow = true, shown = '', history: string[] = [], at = -1, lower: 'data' | 'ddl' = 'data', names = new Map<string, string>();
		const spec = (from: From): TransferFrom => ({ kind: from.kind, source: from.source, schema: from.schema, name: from.name, dataOnly: from.dataOnly, path: from.path, charset: from.charset, format: from.format, header: from.header, rowHeader: from.rowHeader, trim: from.trim, ...(from.sheet !== undefined && { sheet: from.sheet }), ...(from.kind === 'query' && { sql: from.sql, grid: from.grid, cached: from.cached }) });
		const complete = (from: From) => from.kind === 'query' ? from.grid === true || !!from.source && !!from.schema && !!from.sql?.trim() : from.kind === 'table' ? !!from.name : !!from.path?.trim(), nameOf = (from: From) => !complete(from) ? '<incomplete>' : from.kind !== 'file' ? from.name! : stem(from.path!) || from.path!;
		const iconOf = (from: From) => from.kind === 'query' ? 'search' : from.kind;
		const callOf = (from: From) => from.kind === 'file' && complete(from) ? from.path!.split(/[\\/]/u).at(-1) || from.path! : nameOf(from);
		const byId = (id: string) => ({ from: froms.find(item => item.id === id), to: tos.find(item => item.id === id) }), place = () => byId(chosen), parent = (to: To) => froms.find(item => item.id === to.from)!, children = (from: From) => tos.filter(item => item.from === from.id);
		const targetOf = () => { const { from, to } = byId(shown); return parts.get(shown)?.to ?? to ?? (from && children(from)[0]); };
		const sourceOf = () => { const to = targetOf(); return to ? parent(to) : byId(shown).from; };
		const mapped = (column: Column) => column.off ? null : column.from === undefined ? column.auto : column.from;
		const pathOf = (to: To) => to.file ?? joined(request.temporary, `${fileName(to.shown || 'import')}.txt`);
		const pair = (to: To) => ({ from: spec(parent(to)), to: { source: to.source!, schema: to.schema!, table: to.shown, existing: to.existing, columns: to.columns.map(column => ({ name: column.name, type: column.type, from: mapped(column) })), ...(to.edits?.length && { edits: to.edits }), ...(to.log && { errors: pathOf(to) }), asNull: to.asNull } });
		const loading = new Set<string>(), previews = new Map<string, ReturnType<typeof setTimeout>>();
		const busy = (to: To) => loading.has(to.id) || loading.has(to.from) || previews.has(to.id);
		const ready = (to: To) => !busy(to) && complete(parent(to)) && !parent(to).error && !!parent(to).read && !!to.schema && !!to.shown && !to.error && !to.ddlError && to.columns.some(column => mapped(column) !== null);

		// The tree: every source with the tables its rows go to.
		const tree = createGitTree(document, { label: 'Sources', select: ([row], user) => { if (row && (follow || !user)) choose(row.key, user); else if (row) { chosen = row.key; tools(); } }, menu: (_rows, point) => add(point),
			key: (event, [row]) => { if (event.key !== 'Enter' || !row || event.ctrlKey) return false; choose(row.key, true, true); return true; } });
		const rows = (): GitTreeRow[] => froms.map(from => ({ key: from.id, text: `from: ${callOf(from)}`, icon: iconOf(from), detail: from.place, className: complete(from) && !from.error ? '' : 'rb-dt-wrong',
			pieces: [{ text: 'from: ', className: 'rb-dt-word' }, { text: callOf(from), className: complete(from) ? 'rb-te-new' : '' }], ...(children(from).length ? { rows: children(from).map((to): GitTreeRow => ({ key: to.id, text: `to: ${to.shown}`, icon: 'link', detail: to.place, className: to.schema && !to.error ? '' : 'rb-dt-wrong', pieces: [{ text: 'to: ', className: 'rb-dt-word' }, { text: to.shown }] })) } : {}) }));
		const draw = () => { tree.show([...rows(), ...structureTree(tos, parts)]); if (chosen) tree.select(chosen); title(); tools(); settle(); };
		const settle = () => {
			const wrong = tos.find(to => to.error) ?? froms.find(from => from.error), to = byId(shown).to;
			if (pencil) pencil.disabled = !to || !to.structure || !ready(to);
			frame.accept.disabled = !tos.length || !tos.every(ready);
			frame.say(wrong?.error ?? tos.find(to => to.ddlError)?.ddlError); tools();
		};
		const forgetStructure = (to: To) => { delete to.structure; delete to.editing; delete to.edits; };

		// What the extension says about a source and about the place its rows go to. An answer to an older question is dropped.
		const turns = new Map<string, number>(), turn = (id: string) => { const next = (turns.get(id) ?? 0) + 1; turns.set(id, next); return () => turns.get(id) === next; };
		// Validate every mapping, including those whose page is no longer selected.
		const statements = new Map<string, string>(), leftBehind = new Map<string, string[]>();
		const clearPreview = (id: string) => { clearTimeout(previews.get(id)); previews.delete(id); statements.delete(id); leftBehind.delete(id); };
		const preview = (to: To) => {
			clearPreview(to.id);
			to.ddlError = undefined;
			if (!to.schema || !to.shown || to.existing || to.error || !parent(to).read || busy(to)) return;
			if (to.editing && to.tables.some(name => name.toLowerCase() === to.shown.toLowerCase())) {
				to.ddlError = 'Choose a new table name in Edit Structure.'; return;
			}
			const timer = setTimeout(async () => {
				if (previews.get(to.id) !== timer) return;
				const answer = await ask<{ text?: string; structure?: CopyStructure; left?: string[] }>('statement', pair(to));
				if (previews.get(to.id) !== timer) return;
				previews.delete(to.id);
				to.ddlError = answer.error;
				if (!answer.error) to.structure = answer.structure;
				statements.set(to.id, answer.text ?? ''); leftBehind.set(to.id, answer.left ?? []);
				if (targetOf() === to) { statement.value = answer.text ?? ''; tellLeft(to); }
				if (to.editing) draw(); else settle();
			}, 120);
			previews.set(to.id, timer);
		};
		const readFrom = async (from: From, again = false) => {
			if (!froms.includes(from)) return;
			const current = turn(from.id); from.error = undefined;
			for (const to of children(from)) { turn(to.id); loading.delete(to.id); clearPreview(to.id); forgetStructure(to); }
			if (!complete(from)) { loading.delete(from.id); from.read = undefined; for (const to of children(from)) { to.columns = []; to.mapped = false; } draw(); if (sourceOf() === from) show(); return; }
			loading.add(from.id); settle();
			const { error, ...read } = await ask<SourceRead>('read', { from: spec(from), again });
			if (!current()) return;
			loading.delete(from.id);
			from.error = error; from.read = error ? undefined : read as SourceRead;
			draw(); if (sourceOf() === from) { if (place().from === from && !(fields.contains(document.activeElement) && document.activeElement?.matches('input:not([type=checkbox]), textarea'))) page(); else filePart?.(); show(); }
			await Promise.all(children(from).map(to => { to.mapped = false; return readTo(to); }));
		};
		const readTo = async (to: To) => {
			if (!tos.includes(to)) return;
			const current = turn(to.id), from = parent(to);
			clearPreview(to.id);
			to.error = to.ddlError = undefined;
			if (!to.source || !to.schema || to.table === '') {
				loading.delete(to.id);
				if (to.table === undefined) to.shown = nameOf(from);
				if (!to.mapped) to.columns = (from.read?.columns ?? []).map(({ name, type }) => ({ name, type: type.toLowerCase(), auto: name }));
				draw(); if (place().to === to) refresh(); if (targetOf() === to) show(); return;
			}
			loading.add(to.id); settle();
			const answer = await ask<TargetRead>('target', { from: complete(from) ? spec(from) : undefined, to: { source: to.source, schema: to.schema, ...(to.table !== undefined && { table: to.table }) }, name: complete(from) ? nameOf(from) : 'table_name' });
			if (!current()) return;
			loading.delete(to.id);
			to.error = answer.error;
			if (!answer.error) {
				const changed = to.existing !== answer.existing; to.tables = answer.tables; to.shown = answer.table; to.existing = answer.existing;
				if (answer.existing) {
					// The columns of the same name belong together. The others take what is left in its order, without the ones that count by themselves.
					const sources = from.read?.columns ?? [], named = new Map<string, string>(), held = to.mapped && !changed ? to.columns : [];
					for (const { name } of answer.columns) { const same = sources.find(source => source.name === name) ?? sources.find(source => source.name.toLowerCase() === name.toLowerCase()); if (same) named.set(name, same.name); }
					const taken = new Set(named.values()), left = sources.filter(source => !taken.has(source.name)); let next = 0;
					to.columns = answer.columns.map(({ name, type, generated, counts }): Column => { const auto = generated ? null : named.get(name) ?? (counts ? null : left[next++]?.name ?? null), own = held.find(column => column.name === name); return { name, type, auto, off: generated, ...(own?.from !== undefined && { from: own.from }) }; });
				}
				else if (!to.mapped || changed) { to.mapped = false; to.columns = answer.columns.map(({ name, type, from: called }) => ({ name, type, auto: called ?? name })); }
			}
			preview(to); draw(); if (place().to === to) refresh(); if (targetOf() === to) show();
		};

		const choose = (key: string, user = true, again = false) => {
			if (key === shown && !again) { chosen = key; tools(); return; }
			chosen = shown = key; if (history[at] !== key) history = [...history.slice(0, at + 1), key]; at = history.length - 1;
			if (!user) tree.select(key);
			title(); page(); tools(); show();
		};
		const step = (by: number) => { let next = at + by; const there = (key: string) => parts.has(key) || !!(byId(key).from ?? byId(key).to); while (history[next] !== undefined && !there(history[next])) next += by; if (history[next] === undefined) return; at = next; chosen = shown = history[at]; tree.select(chosen); title(); page(); tools(); show(); };
		const addTo = (from: From, more: Partial<To> = {}): To => { const to: To = { id: `t${++number}`, from: from.id, shown: nameOf(from), existing: false, tables: [], columns: [], log: true, asNull: false, ...more }; const last = children(from).at(-1); tos.splice(last ? tos.indexOf(last) + 1 : tos.length, 0, to); return to; };
		const addFrom = (from: TransferFrom, more?: Partial<To>) => { const item: From = { ...from, id: `f${++number}`, ...(from.kind === 'file' && { charset: from.charset ?? 'UTF-8' }), ...(from.grid && { begun: { sql: from.sql, source: from.source, schema: from.schema, place: from.place } }) }; froms.push(item); addTo(item, more); return item; };
		const add = (point: { x: number; y: number }) => {
			const source = sourceOf(), create = (kind: TransferFrom['kind']) => () => { const from = addFrom({ kind, ...(kind === 'query' ? { name: 'query' } : { dataOnly: true }) }); draw(); choose(from.id, false); void readFrom(from); };
			const entries: RecordedMenuEntry[] = [{ title: 'Mapping', ...(source && { run: () => { const to = addTo(source, { source: tos.at(-1)?.source, schema: tos.at(-1)?.schema, place: tos.at(-1)?.place }); draw(); choose(to.id, false); void readTo(to); } }) }, '-',
				{ title: 'Table Source', run: create('table') }, { title: 'CSV Source', run: create('file') }, { title: 'Query Source', run: create('query') }, { title: 'Scripted Source' }];
			host.menu(point, 'New', entries);
		};
		const remove = () => {
			const { from, to } = place(), list = tree.rows(), index = list.findIndex(row => row.key === chosen), gone = new Set(from ? [from.id, ...children(from).map(item => item.id)] : to ? [to.id] : []), next = [...list.slice(index + 1), ...list.slice(0, index).reverse()].find(row => !gone.has(row.key) && (byId(row.key).from || byId(row.key).to));
			if (!gone.size) return;
			for (const id of gone) { turn(id); loading.delete(id); clearPreview(id); }
			for (const items of [froms, tos]) for (let place = items.length - 1; place >= 0; place--) if (gone.has(items[place].id)) items.splice(place, 1);
			chosen = shown = ''; draw(); if (next) choose(next.key, false); else { page(); show(); }
		};
		const duplicate = () => {
			const { from, to } = place();
			if (to) { const copy = structuredClone(to); copy.id = `t${++number}`; tos.splice(tos.indexOf(to) + 1, 0, copy); preview(copy); draw(); choose(copy.id, false); return; }
			if (!from) return;
			const copy: From = { ...structuredClone(from), id: `f${++number}` }; froms.splice(froms.indexOf(from) + 1, 0, copy); for (const item of children(from)) { const child = { ...structuredClone(item), id: `t${++number}`, from: copy.id }; tos.push(child); preview(child); } draw(); choose(copy.id, false);
		};
		const neighbour = (by: number) => { const { from, to } = place(), list: { id: string }[] = from ? froms : to ? children(parent(to)) : [], own = from ?? to, next = own && list[list.indexOf(own) + by]; return own && next && { own, next }; };
		const move = (by: number) => { const found = neighbour(by); if (!found) return; const list = (froms as { id: string }[]).includes(found.own) ? froms as { id: string }[] : tos, one = list.indexOf(found.own), other = list.indexOf(found.next); [list[one], list[other]] = [list[other], list[one]]; draw(); };
		const button = { add: gitButton(document, 'add', 'New', target => { const box = target.getBoundingClientRect(); add({ x: box.left, y: box.bottom + 2 }); }), remove: gitButton(document, 'remove', 'Delete', remove), copy: gitButton(document, 'copy', 'Duplicate', duplicate), up: gitButton(document, 'arrow-up', 'Up', () => move(-1)), down: gitButton(document, 'arrow-down', 'Down', () => move(1)),
			follow: gitButton(document, 'go-to-file', 'Edit On Selection', target => { follow = !follow; target.setAttribute('aria-pressed', String(follow)); if (follow && chosen) choose(chosen); }), back: gitButton(document, 'arrow-left', 'Back', () => step(-1)), forward: gitButton(document, 'arrow-right', 'Forward', () => step(1)) };
		button.follow.setAttribute('aria-pressed', 'true');
		const tools = () => { const { from, to } = place(); button.remove.disabled = !from && !to; button.copy.disabled = from ? loading.has(from.id) || children(from).some(busy) : !to || busy(to); button.up.disabled = !neighbour(-1); button.down.disabled = !neighbour(1); button.back.disabled = at <= 0; button.forward.disabled = at >= history.length - 1; };

		// A popup with the data sources, their schemas and, for a source of rows, the tables there. A double click or Enter takes one.
		const pickPlace = (anchor: HTMLElement, tables: boolean, take: (place: Place) => void) => {
			const box = gitPart(document, 'div', 'rb-dt-popup'), from = anchor.getBoundingClientRect(), around = frame.dialog.getBoundingClientRect(), data = (row: GitTreeRow) => row.data as Place;
			const list = createGitTree(document, { label: 'Choose', empty: 'Loading…', open: row => { shut(); take(data(row)); }, load: async row => { const { source, name, schema } = data(row), answer = await ask<{ tables?: string[] }>('target', { to: { source, schema }, name: 'x' });
				return (answer.tables ?? []).map(table => ({ key: JSON.stringify([source, schema, table]), text: table, icon: 'table', data: { source, name, schema, table } })); } });
			const shut = (isBack = true) => { document.removeEventListener('pointerdown', outside, true); box.remove(); if (isBack) anchor.focus(); }, outside = (event: Event) => { if (!box.contains(event.target as Node)) shut(); };
			box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Choose'); box.append(list.node); box.style.right = `${Math.max(8, around.right - from.right)}px`; box.style.top = `${from.bottom - around.top + 2}px`;
			box.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); shut(); } });
			frame.dialog.append(box); document.addEventListener('pointerdown', outside, true); endWithFocus(box, () => shut(false), () => anchor.focus()); list.show([]); list.node.focus();
			void ask<{ sources?: { id: string; name: string; catalog?: string; schemas: string[] }[] }>('places').then(answer => {
				const sources = answer.sources ?? []; names = new Map(sources.map(({ id, name }) => [id, name]));
				const all = sources.filter(source => source.schemas.length).map(({ id, name, catalog, schemas }): GitTreeRow => {
					const rows = schemas.map((schema): GitTreeRow => ({ key: JSON.stringify([id, schema]), text: schema, icon: 'symbol-namespace', data: { source: id, name, schema }, ...(tables && { rows: [] }) }));
					if (tables) for (const row of rows) list.closed.add(row.key);
					return { key: id, text: name, icon: 'database', rows: catalog ? [{ key: JSON.stringify([id, catalog, 'catalog']), text: catalog, icon: 'database', rows }] : rows };
				});
				if (all.length > 1) for (const row of all) list.closed.add(row.key);
				list.show(all); if (all.length) list.select(all[0].key);
			});
		};

		const left = gitPart(document, 'div', 'rb-te-left'), right = gitPart(document, 'div', 'rb-te-right'), tab = gitPart(document, 'div', 'rb-te-tab'), fields = gitPart(document, 'div', 'rb-te-page'), bar = gitPart(document, 'div', 'rb-te-bar');
		bar.append(button.add, button.remove, button.copy, button.up, button.down, button.follow, gitPart(document, 'span', 'rb-te-gap'), button.back, button.forward); left.append(bar, tree.node); right.append(tab, fields);
		const title = () => {
			const { from, to } = byId(shown), selected = parts.get(shown);
			const chip = gitPart(document, 'span', 'rb-te-chip');
			if (selected) chip.append(gitPart(document, 'span', `codicon codicon-${selected.icon}`), gitPart(document, 'span', selected.kind === 'table' ? 'rb-te-new' : '', selected.part.name));
			else if (from || to) chip.append(gitPart(document, 'span', `codicon codicon-${to ? 'link' : iconOf(from!)}`), gitPart(document, 'span', 'rb-dt-word', to ? 'to: ' : 'from: '), gitPart(document, 'span', from && complete(from) ? 'rb-te-new' : '', to ? to.shown : callOf(from!)));
			else { tab.replaceChildren(); return; }
			tab.replaceChildren(chip);
		};

		// The pages. `refresh` writes what came from the extension into the page that stands there, `filePart` does so for a file.
		let refresh = () => { }, filePart: (() => void) | undefined, lists = 0;
		const line = (caption: string, control: HTMLElement) => { const row = gitPart(document, 'label', 'rb-te-line'); row.append(gitPart(document, 'span', 'rb-te-label', caption), control); return row; };
		const wide = (node: HTMLElement) => { node.classList.add('rb-te-wide'); return node; };
		const placeField = (label: string, what: () => { icon: string; text?: string; detail?: string; lost: string }, choosing: (button: HTMLElement) => void) => {
			const holder = gitPart(document, 'span', 'rb-dt-place'), text = gitPart(document, 'span', 'rb-dt-place-text'), pick = gitButton(document, 'folder', 'Choose', choosing);
			const write = () => { const { icon, text: name, detail, lost } = what(); text.replaceChildren(...name ? [gitPart(document, 'span', `codicon codicon-${icon}`), gitPart(document, 'span', '', name), gitPart(document, 'span', 'rb-gitw-detail', detail)] : [gitPart(document, 'span', 'rb-dt-lost', lost)]); };
			holder.setAttribute('aria-label', label); holder.append(text, pick); write(); return { holder, write, pick };
		};
		const page = () => {
			const { from, to } = byId(shown), selected = parts.get(shown), grid = gitPart(document, 'div', 'rb-te-fields'); refresh = () => { }; filePart = undefined; pencil = undefined; fields.scrollTop = 0;
			fields.replaceChildren(grid);
			if (selected) structurePage(selected, grid); else if (to) targetPage(to, grid); else if (from?.kind === 'table') tablePage(from, grid); else if (from?.kind === 'query') queryPage(from, grid); else if (from) filePage(from, grid);
		};
		const structurePage = ({ to, kind, part }: StructureRow, grid: HTMLElement) => {
			const original = part.original, column = kind === 'columns' ? to.columns.find(c => mapped(c) === original) : undefined;
			const draft = () => to.edits?.find(e => e.kind === kind && e.original === original);
			const field = (label: string, value: string, change?: (value: string) => void) => {
				const input = gitInput(document, value, label);
				input.readOnly = !change;
				if (change) input.addEventListener('input', () => { change(input.value); preview(to); draw(); show(); });
				grid.append(line(label, input));
			};
			const update = (value: Partial<StructureEdit>) => {
				if (!original) return;
				const edit = draft();
				if (edit) Object.assign(edit, value);
				else (to.edits ??= []).push({ kind, original, ...value });
			};
			field('Name', !column && kind !== 'table' ? draft()?.name ?? part.name : column?.name ?? to.shown,
				!original || part.primary ? undefined : value => {
					if (kind === 'table') to.table = to.shown = value.trim();
					else if (column) { column.name = value; to.mapped = true; }
					else update({ name: value });
				});
			if (part.comment !== undefined) field('Comment', draft()?.comment ?? part.comment, value => update({ comment: value }));
			if (kind === 'table') { field('Engine', part.engine ?? ''); field('Collation', part.collation ?? ''); }
			if (part.type) field('Type', part.type);
			if (part.expression) field('Expression', part.expression);
			if (part.predicate !== undefined) field('Predicate', part.predicate);
			if (part.detail) field('Columns', part.detail);
		};
		const tablePage = (from: From, grid: HTMLElement) => {
			const table = placeField('Table', () => ({ icon: 'table', text: from.name, detail: from.place, lost: '<Not Specified>' }), target => pickPlace(target, true, found => { Object.assign(from, { source: found.source, schema: found.schema, name: found.table, place: `${found.schema} [${found.name}]`, view: false }); table.write(); void readFrom(from); }));
			const only = gitChoice(document, 'checkbox', 'Data Only', from.dataOnly !== false); only.input.disabled = from.view === true || from.read?.keys === false;
			only.input.addEventListener('change', () => { from.dataOnly = only.input.checked; for (const to of children(from)) { forgetStructure(to); preview(to); } draw(); show(); }); grid.append(line('Table', table.holder), wide(only.row));
		};
		// The names and the types of a source below its fields.
		const typesOf = (from: From) => {
			const columns = gitPart(document, 'table', 'rb-te-grid rb-dt-types'), none = gitPart(document, 'div', 'rb-te-none', 'No Columns'), box = gitPart(document, 'div', 'rb-dt-types-box'); box.append(columns, none);
			return { box, write: () => {
				const head = gitPart(document, 'tr'); head.append(gitPart(document, 'th', '', 'Column'), gitPart(document, 'th', '', 'Type'));
				columns.replaceChildren(head, ...(from.read?.columns ?? []).map(({ name, type }) => { const row = gitPart(document, 'tr'); row.append(gitPart(document, 'td', '', name), gitPart(document, 'td', 'rb-dt-guess', type)); return row; })); none.hidden = !!from.read?.columns.length;
			} };
		};
		// A statement. That of a grid has its rows already; another text or another place makes it a statement to be run.
		const queryPage = (from: From, grid: HTMLElement) => {
			const text = gitPart(document, 'textarea', 'rb-dialog-input rb-dt-query'), types = typesOf(from), cached = gitChoice(document, 'checkbox', 'Use cached data', from.cached !== false);
			let timer: ReturnType<typeof setTimeout> | undefined;
			const offer = () => { cached.row.hidden = !from.grid || !from.read?.cached; };
			const changed = () => {
				const { begun } = from, isBegun = !!begun && from.sql === begun.sql && from.source === begun.source && from.schema === begun.schema;
				from.grid = isBegun || undefined; if (isBegun) from.place = begun.place; from.name = isBegun ? request.from.find(item => item.grid)?.name ?? 'query' : from.name; offer();
			};
			const target = placeField('Target', () => ({ icon: 'symbol-namespace', text: from.schema ?? (from.grid ? from.place : undefined), detail: from.schema && from.place?.replace(/^.*?(?=\[)/u, ''), lost: '<Not Specified>' }), button => pickPlace(button, false, found => { Object.assign(from, { source: found.source, schema: found.schema, place: `${found.schema} [${found.name}]` }); changed(); target.write(); text.readOnly = false; void readFrom(from); }));
			text.value = from.sql ?? ''; text.spellcheck = false; text.setAttribute('aria-label', 'Query'); text.readOnly = from.grid === true && !from.source;
			text.addEventListener('input', () => { from.sql = text.value; changed(); turn(from.id); loading.add(from.id); clearTimeout(timer); draw(); timer = setTimeout(() => void readFrom(from), 400); });
			cached.input.addEventListener('change', () => { from.cached = cached.input.checked; });
			filePart = () => { offer(); types.write(); target.write(); };
			filePart(); grid.append(line('Target', target.holder), wide(gitPart(document, 'div', 'rb-te-label', 'Query')), wide(text), wide(cached.row), wide(types.box));
		};
		const filePage = (from: From, grid: HTMLElement) => {
			const path = gitInput(document, from.path ?? '', 'Path'), charset = gitPart(document, 'select', 'rb-dialog-input'), format = gitPart(document, 'select', 'rb-dialog-input'), holder = gitPart(document, 'span', 'rb-dt-path'), edit = gitButton(document, 'edit', 'Edit Format', () => undefined), types = typesOf(from);
			let timer: ReturnType<typeof setTimeout> | undefined;
			path.addEventListener('input', () => { from.path = path.value.trim(); from.header = from.trim = from.sheet = undefined; turn(from.id); loading.add(from.id); clearTimeout(timer); draw(); timer = setTimeout(() => void readFrom(from), 250); });
			const browse = browsing(document, path, 'Browse… (Shift+Enter)', async where => (await ask<{ path?: string }>('browse', { what: 'open', title: 'Import Data from File', at: where })).path);
			charset.append(...request.charsets.map(name => option(document, name, name))); charset.value = from.charset ?? 'UTF-8'; charset.addEventListener('change', () => { from.charset = charset.value; void readFrom(from); });
			format.append(option(document, '', '<Detect>'), ...(request.formats ?? formatNames).map(([id, name]) => option(document, id, name))); format.value = from.format ?? ''; format.setAttribute('aria-label', 'Format'); charset.setAttribute('aria-label', 'Charset');
			format.addEventListener('change', () => { from.format = format.value || undefined; from.header = from.trim = from.rowHeader = undefined; void readFrom(from); }); edit.disabled = true; holder.append(format, edit);
			const tick = (caption: string, name: 'header' | 'rowHeader' | 'trim') => { const choice = gitChoice(document, 'checkbox', caption, false); choice.input.addEventListener('change', () => { from[name] = choice.input.checked; void readFrom(from); }); return { row: choice.row, write: () => { choice.input.checked = (from[name] ?? (name === 'trim' ? from.read?.trim ?? true : from.read?.[name])) === true; } }; };
			const ticks = [tick('First row is header', 'header'), tick('First column is header', 'rowHeader'), tick('Trim whitespaces', 'trim')];
			// A workbook has sheets where a text has a charset and a format.
			const caption = gitPart(document, 'span', 'rb-te-label', 'Charset'), formatCaption = gitPart(document, 'span', 'rb-te-label', 'Format'), sheet = gitPart(document, 'select', 'rb-dialog-input'); sheet.setAttribute('aria-label', 'Sheet');
			sheet.addEventListener('change', () => { from.sheet = sheet.value; from.header = undefined; void readFrom(from); });
			filePart = () => {
				const isBook = /\.xlsx$/iu.test(from.path ?? ''), sheets = from.read?.sheets ?? [];
				caption.textContent = isBook ? 'Sheet' : 'Charset';
				for (const [item, shown] of [[charset, !isBook], [formatCaption, !isBook], [holder, !isBook], [sheet, isBook], [ticks[2].row, !isBook]] as const) item.style.display = shown ? '' : 'none';
				sheet.replaceChildren(...sheets.map(({ id, name }) => option(document, id, name))); sheet.value = from.sheet ?? from.read?.sheet ?? ''; sheet.disabled = sheets.length < 2;
				for (const item of ticks) item.write();
				types.write();
			};
			const kinds = gitPart(document, 'div', 'rb-dt-kinds'), marks = gitPart(document, 'div', 'rb-te-ticks'); kinds.append(charset, formatCaption, holder, sheet); marks.append(...ticks.map(item => item.row));
			filePart(); grid.append(line('Path', browse.box), caption, kinds, wide(marks), wide(types.box));
		};
		const targetPage = (to: To, grid: HTMLElement) => {
			const schema = placeField('Schema', () => ({ icon: 'symbol-namespace', text: to.schema, detail: to.source && `[${names.get(to.source) ?? to.place?.replace(/^.*\[(.*)\]$/u, '$1') ?? ''}]`, lost: '<Not Specified>' }), target => pickPlace(target, false, found => { forgetStructure(to); Object.assign(to, { source: found.source, schema: found.schema, place: `${found.schema} [${found.name}]`, mapped: false }); schema.write(); void readTo(to); draw(); }));
			const table = gitInput(document, to.shown, 'Table'), holder = gitPart(document, 'span', 'rb-dt-path'), mark = gitPart(document, 'span', 'rb-dt-mark'), auto = gitButton(document, 'sync', 'Auto', () => { forgetStructure(to); to.table = undefined; to.mapped = false; void readTo(to); draw(); }), known = gitPart(document, 'datalist');
			const edit = gitButton(document, 'edit', 'Edit Structure', () => {
				if (!to.structure || !ready(to)) return;
				to.editing = true;
				tree.closed.delete('tables');
				draw();
				choose(JSON.stringify([to.id, 'table', to.structure.table.original]), false);
				const first = fields.querySelector<HTMLInputElement>('input');
				first?.focus(); first?.select();
			});
			known.id = `rb-dt-list-${++listNumber}-${++lists}`; table.setAttribute('list', known.id); pencil = edit; edit.disabled = !to.structure || !ready(to); holder.append(table, mark, auto, edit, known);
			let timer: ReturnType<typeof setTimeout> | undefined;
			table.addEventListener('input', () => { forgetStructure(to); to.table = to.shown = table.value.trim(); const current = turn(to.id); clearPreview(to.id); loading.add(to.id); clearTimeout(timer); draw(); show(); timer = setTimeout(() => { if (current()) void readTo(to); }, 200); });
			const mapping = gitPart(document, 'div', 'rb-dt-mapping'), head = gitPart(document, 'div', 'rb-te-bar'), box = gitPart(document, 'div', 'rb-dt-mapping-rows');
			const touched = () => { to.mapped = true; preview(to); settle(); show(); };
			const plus = gitButton(document, 'add', 'Add', () => { to.columns.push({ name: 'column_name', type: 'text', auto: null, typed: true }); to.here = to.columns.length - 1; write(); touched(); const input = box.querySelector<HTMLInputElement>('tr:last-child input'); input?.focus(); input?.select(); }), minus = gitButton(document, 'remove', 'Remove', () => { to.columns.splice(to.here ?? -1, 1); to.here = Math.min(to.here ?? 0, to.columns.length - 1); write(); touched(); });
			const shift = (by: number) => { const here = to.here ?? 0, [item] = to.columns.splice(here, 1); to.here = here + by; to.columns.splice(to.here, 0, item); write(); touched(); }, up = gitButton(document, 'arrow-up', 'Up', () => shift(-1)), down = gitButton(document, 'arrow-down', 'Down', () => shift(1)); head.append(plus, minus, up, down); mapping.append(head, box);
			const buttons = () => { const here = to.here ?? -1, off = to.existing; plus.disabled = off; minus.disabled = off || !to.columns[here]; up.disabled = off || here < 1; down.disabled = off || here < 0 || here >= to.columns.length - 1; };
			const write = () => {
				const grid = gitPart(document, 'table', 'rb-te-grid rb-dt-grid'), top = gitPart(document, 'tr'), sources = parent(to).read?.columns ?? [], scroll = box.scrollTop;
				top.append(...['to: Column', 'to: Type', 'from: Column'].map(text => gitPart(document, 'th', '', text)));
				grid.append(top, ...to.columns.map((column, index) => {
					const row = gitPart(document, 'tr'), cell = (name: 'name' | 'type', label: string) => { const item = gitPart(document, 'td'), input = gitPart(document, 'input', `rb-dt-cell${name === 'type' && !column.typed ? ' rb-dt-guess' : ''}`); input.value = column[name]; input.readOnly = to.existing; input.setAttribute('aria-label', `${label} ${index + 1}`); input.spellcheck = false; input.addEventListener('input', () => { column[name] = input.value; if (name === 'type') { column.typed = true; input.classList.remove('rb-dt-guess'); } touched(); }); item.append(input); return item; };
					const last = gitPart(document, 'td'), list = gitPart(document, 'select', 'rb-dt-cell'); list.setAttribute('aria-label', `from: Column ${index + 1}`); list.disabled = column.off === true;
					list.append(option(document, 'auto', column.auto === null ? '<Auto> <Not mapped>' : `<Auto> (${column.auto})`), option(document, 'none', '<Not mapped>'), ...sources.map(({ name }) => option(document, `=${name}`, name))); list.value = column.from === undefined ? 'auto' : column.from === null ? 'none' : `=${column.from}`;
					if (mapped(column) === null) list.classList.add('rb-dt-guess');
					list.addEventListener('change', () => { if (list.value === 'auto') delete column.from; else column.from = list.value === 'none' ? null : list.value.slice(1); list.classList.toggle('rb-dt-guess', mapped(column) === null); touched(); }); last.append(list);
					row.setAttribute('aria-selected', String(to.here === index)); row.addEventListener('focusin', () => { to.here = index; for (const other of grid.querySelectorAll('tr')) other.setAttribute('aria-selected', String(other === row)); buttons(); });
					row.append(cell('name', 'to: Column'), cell('type', 'to: Type'), last); return row;
				}));
				box.replaceChildren(grid); box.scrollTop = scroll; buttons();
			};
			const file = gitInput(document, pathOf(to), 'Write errors to file'), log = gitChoice(document, 'checkbox', 'Write errors to file', to.log), errors = browsing(document, file, 'Browse… (Shift+Enter)', async where => (await ask<{ path?: string }>('browse', { what: 'save', title: 'Write Errors to File', at: where, name: 'Text', extension: 'txt' })).path), logs = gitPart(document, 'div', 'rb-dt-errors');
			file.addEventListener('input', () => { to.file = file.value.trim(); }); log.input.addEventListener('change', () => { to.log = log.input.checked; file.disabled = errors.button.disabled = !to.log; }); file.disabled = errors.button.disabled = !to.log; logs.append(log.row, errors.box);
			const nulls = gitChoice(document, 'checkbox', 'Insert inconvertible values as null', to.asNull), lock = gitChoice(document, 'checkbox', 'Disable indexes and triggers, lock table (may be faster)', false); nulls.input.addEventListener('change', () => { to.asNull = nulls.input.checked; }); lock.input.disabled = true;
			refresh = () => {
				if (document.activeElement !== table) table.value = to.shown; mark.textContent = !to.schema ? '' : to.existing ? 'Existing' : to.table === undefined ? 'New: auto' : 'New'; mark.classList.toggle('rb-te-new', !to.existing); mark.hidden = !to.schema; auto.hidden = to.table === undefined;
				known.replaceChildren(...to.tables.map(name => option(document, name, ''))); if (to.file === undefined) file.value = pathOf(to); schema.write();
				if (!box.contains(document.activeElement)) write(); else buttons();
			};
			write(); refresh(); grid.append(line('Schema', schema.holder), line('Table', holder), wide(gitPart(document, 'div', 'rb-te-label', 'Mapping')), wide(mapping), wide(logs), wide(nulls.row), wide(lock.row));
		};

		// Below: the first rows of the source, and the statement for a new table.
		const under = gitPart(document, 'div', 'rb-dt-lower'), tabs = gitPart(document, 'div', 'rb-dt-tabs'), data = gitPart(document, 'button', 'rb-dt-tab', 'Data Preview'), ddl = gitPart(document, 'button', 'rb-dt-tab', 'DDL Preview'), tool = gitPart(document, 'div', 'rb-te-bar'), about = gitPart(document, 'span', 'rb-dt-about'), table = gitPart(document, 'div', 'rb-dt-rows'), statement = gitPart(document, 'textarea', 'rb-dbd-preview rb-dt-ddl');
		// What a copy of the whole table cannot bring along.
		const behind = gitPart(document, 'div', 'rb-dt-left'); behind.setAttribute('role', 'status'); behind.setAttribute('aria-label', 'Not Copied');
		const tellLeft = (to: To | undefined) => { const list = to ? leftBehind.get(to.id) ?? [] : []; behind.hidden = statement.hidden || !list.length; behind.textContent = list.length ? `Not copied: ${list.join('; ')}` : ''; };
		tabs.setAttribute('role', 'tablist'); for (const [item, name] of [[data, 'data'], [ddl, 'ddl']] as const) { item.type = 'button'; item.setAttribute('role', 'tab'); item.addEventListener('click', () => { lower = name; show(); }); }
		statement.readOnly = true; statement.spellcheck = false; statement.setAttribute('aria-label', 'DDL Preview');
		const reload = gitButton(document, 'refresh', 'Reload Page', () => { const from = sourceOf(); if (from) void readFrom(from, true); });
		tool.append(reload, gitButton(document, 'edit', 'Modify Source', () => { const from = sourceOf(); if (from) choose(from.id, false); }), about); tabs.append(data, ddl); under.append(tabs, tool, table, statement, behind);
		const show = () => {
			const from = sourceOf(), to = targetOf(), both = !!to?.schema && !to.existing, editing = parts.has(shown), now = editing ? 'ddl' : both ? lower : 'data'; ddl.hidden = !both; data.hidden = editing;
			data.setAttribute('aria-selected', String(now === 'data')); ddl.setAttribute('aria-selected', String(now === 'ddl')); tool.hidden = table.hidden = now !== 'data'; statement.hidden = now !== 'ddl';
			about.textContent = from?.read?.note ?? ''; reload.hidden = from?.kind === 'file';
			statement.value = to && both ? statements.get(to.id) ?? '' : ''; tellLeft(to && both ? to : undefined);
			if (!from?.read) { table.replaceChildren(gitPart(document, 'div', 'rb-te-none', !from ? '' : from.error ?? (complete(from) ? 'Loading…' : 'Incomplete definition'))); return; }
			const grid = gitPart(document, 'table', 'rb-te-grid'), top = gitPart(document, 'tr'), number = from.read.columns.map(({ kind, type }) => kind ? ['integer', 'decimal', 'float'].includes(kind) : type !== 'TEXT');
			top.append(gitPart(document, 'th'), ...from.read.columns.map(({ name }) => gitPart(document, 'th', '', name)));
			grid.append(top, ...from.read.rows.map((values, index) => { const row = gitPart(document, 'tr'); row.append(gitPart(document, 'th', '', String(index + 1)), ...values.map((value, column) => gitPart(document, 'td', `${value === null ? 'rb-dt-guess' : ''}${number[column] ? ' rb-dt-number' : ''}`, value ?? '<null>'))); return row; }));
			table.replaceChildren(grid);
		};

		const upper = gitPart(document, 'div', 'rb-te-upper'); upper.append(left, right); body.classList.add('rb-te', 'rb-dt-import'); body.append(upper, under); frame.dialog.classList.add('rb-te-window', 'rb-dt-import-window');
		for (const from of request.from) addFrom(from, request.to && { source: request.to.source, schema: request.to.schema, place: request.to.schema, ...(request.to.table !== undefined && { table: request.to.table, shown: request.to.table }) });
		const first = request.from.length ? tos[0]?.id : undefined;
		draw(); if (first) choose(first, false); else page();
		void ask<{ sources?: { id: string; name: string }[] }>('places').then(answer => { names = new Map((answer.sources ?? []).map(({ id, name }) => [id, name])); for (const to of tos) if (to.source && to.schema) to.place = `${to.schema} [${names.get(to.source) ?? ''}]`; draw(); refresh(); });
		for (const from of froms) void readFrom(from);
		const state = () => JSON.stringify([froms.map(spec), tos.map(({ from, source, schema, table, columns, log, file, asNull, mapped, edits }) => [from, source, schema, table, mapped ? columns : 0, log, file, asNull, edits])]), begun = state();
		return { focus: tree.node, read: () => ({ list: tos.filter(ready).map(pair) }),
			leave: async () => state() === begun || !!await showGitConfirm(host, { title: 'Warning', text: 'The changes in this window were not applied. Close the window and lose them?', ok: 'OK', cancel: 'Cancel', mark: 'warning' }) };
	});
}
let listNumber = 0;

export function connectDataTransfer({ dialogs, run, command }: TableEditorWorkbench): void {
	const host: GitDialogHost = { root: dialogs.root, get closeDialog() { return dialogs.closeDialog; }, set closeDialog(value) { dialogs.closeDialog = value; }, focusBack: dialogs.focusBack, menu: dialogs.menu, pickFile: async () => undefined, pickFolder: async () => undefined };
	const asks = (id: unknown): TransferAsk => async <T>(action: string, request: Record<string, unknown> = {}) => {
		const answer = await run('rocketbrain.db.tree.transfer', { ...request, id, action }).catch(error => ({ error: error instanceof Error ? error.message : String(error) }));
		return (typeof answer === 'object' && answer !== null ? answer : { error: 'The database extension did not answer.' }) as T & { error?: string };
	};
	const opens = <T extends { id?: unknown }>(id: string, show: (request: T) => Promise<unknown>) => command(id, request => typeof request === 'object' && request !== null && !dialogs.closeDialog ? show(request as T) : undefined);
	opens<ExportRequest & { id?: unknown }>('rocketbrain.desktop.exportData', request => showExportData(host, request, asks(request.id)));
	opens<ImportRequest & { id?: unknown }>('rocketbrain.desktop.importData', request => showImportData(host, request, asks(request.id)));
}
// END ROCKETBRAIN DATA TRANSFER
