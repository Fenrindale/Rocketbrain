import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import type { DataSourcePage } from './rocketbrainDataSourceFields.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN SCHEMA SCOPE
// Which schemas of a data source are read (docs/desktop-05740-schemas-to-read.md, _local/qa-0574/observed.md): all of them, the default one, some by
// name and some by a regular expression. The same list stands at the count of a data source in Database Explorer and on the page Schemas of Data Sources.

export interface SchemaScope { all: boolean; standard: boolean; names: string[]; patterns: string[] }
/** schemas: what the server listed last; without it the source was not read yet. current: the default schema. system: those the server keeps for itself. */
export interface SchemaScopeState { id: string; name: string; scope: SchemaScope; current?: string; schemas?: string[]; truncated?: boolean; system?: string[]; isConnected?: boolean; problem?: string }
export type SchemaScopeMark = 'chosen' | 'found' | 'none';
interface SchemaScopeRow { kind: 'all' | 'standard' | 'name' | 'pattern'; label: string; mark: SchemaScopeMark; name?: string; at?: number }

const scopePart = <K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className = '', text?: string) => { const made = document.createElement(tag); if (className) made.className = className; if (text !== undefined) made.textContent = text; return made; };
const scopeExpression = (pattern: string) => { try { return new RegExp(`^(?:${pattern})$`, 'u'); } catch { return undefined; } };
export const sameSchemaScope = (one: SchemaScope, other: SchemaScope) => one.all === other.all && one.standard === other.standard &&
	[...one.names].sort().join('\0') === [...other.names].sort().join('\0') && one.patterns.join('\0') === other.patterns.join('\0');

/** The rows of the list. A schema that a rule finds is marked otherwise than one that was chosen itself. */
export function schemaScopeRows({ schemas, current }: SchemaScopeState, scope: SchemaScope): SchemaScopeRow[] {
	const found = scope.patterns.map(scopeExpression), own = new Set(scope.names), listed = new Set(schemas ?? []);
	const names = [...new Set([...listed, ...scope.names, ...current ? [current] : []])].sort((one, other) => one.localeCompare(other, 'en', { sensitivity: 'base' }) || (one < other ? -1 : 1));
	const mark = (isChosen: boolean, isFound: boolean): SchemaScopeMark => isChosen ? 'chosen' : isFound ? 'found' : 'none';
	return [{ kind: 'all', label: 'All schemas', mark: mark(scope.all, false) }, ...scope.patterns.map((pattern, at): SchemaScopeRow => ({ kind: 'pattern', label: pattern, mark: 'chosen', at })),
		{ kind: 'standard', label: current ? `Default schema (${current})` : 'Default schema', mark: mark(scope.standard, scope.all) },
		...names.map((name): SchemaScopeRow => ({ kind: 'name', label: name, name, mark: mark(own.has(name), scope.all || scope.standard && name === current || found.some(pattern => pattern?.test(name))) }))];
}

export interface SchemaScopeList { readonly element: HTMLElement; scope(): SchemaScope; focus(): void; /** What is typed as an expression and not entered yet counts. */ settle(): void }
interface SchemaScopeOptions { isDisabled?: boolean; changed?(scope: SchemaScope): void; refresh?(): Promise<SchemaScopeState | undefined> }

/** The buttons, the list and what is said below it. */
export function schemaScopeList(document: Document, given: SchemaScopeState, { isDisabled = false, changed, refresh }: SchemaScopeOptions = {}): SchemaScopeList {
	let state = given, scope: SchemaScope = { ...given.scope, names: [...given.scope.names], patterns: [...given.scope.patterns] }, rows: SchemaScopeRow[] = [], chosen = 0, isTyping = false, isReading = false, searched = '', searchedAt = 0;
	const element = scopePart(document, 'div', 'rb-schema-scope'), tools = scopePart(document, 'div', 'rb-schema-scope-tools'), list = scopePart(document, 'div', 'rb-schema-scope-list'), note = scopePart(document, 'p', 'rb-schema-scope-note');
	list.tabIndex = 0; list.setAttribute('role', 'group'); list.setAttribute('aria-label', `Schemas of ${given.name}`); note.setAttribute('role', 'status');
	const tool = (icon: string, label: string, run: () => void) => { const made = scopePart(document, 'button', `rb-schema-scope-tool codicon codicon-${icon}`); made.type = 'button'; made.title = label; made.setAttribute('aria-label', label); made.addEventListener('click', run); tools.append(made); return made; };
	const again = tool('refresh', 'Refresh', () => void read()), remove = tool('remove', 'Remove Pattern', () => drop());
	const row = () => rows[chosen], put = (next: Partial<SchemaScope>) => { scope = { ...scope, ...next }; draw(); changed?.(scope); };
	async function read() {
		if (!refresh || isReading) return; isReading = true; draw();
		let problem: string | undefined;
		try { state = await refresh() ?? state; } catch (error) { problem = (error as Error)?.message || 'The schemas could not be read.'; }
		isReading = false; if (problem) state = { ...state, problem }; draw();
	}
	function drop() {
		const { kind, at } = row() ?? {}; if (isDisabled || kind !== 'pattern') return;
		put({ patterns: scope.patterns.filter((_, index) => index !== at) }); list.focus();
	}
	function toggle(index: number) {
		choose(index); const { kind, name } = rows[index] ?? {}; if (isDisabled) return;
		if (kind === 'all') put({ all: !scope.all }); else if (kind === 'standard') put({ standard: !scope.standard }); else if (kind === 'pattern') drop();
		else if (name !== undefined) put({ names: scope.names.includes(name) ? scope.names.filter(other => other !== name) : [...scope.names, name] });
	}
	const cells = () => [...list.querySelectorAll<HTMLElement>('.rb-schema-scope-row')];
	function choose(index: number, isMoved = true) {
		chosen = Math.max(0, Math.min(rows.length - 1, index)); remove.disabled = isDisabled || row()?.kind !== 'pattern';
		cells().forEach((cell, at) => { cell.classList.toggle('rb-schema-scope-current', at === chosen); if (at === chosen) { list.setAttribute('aria-activedescendant', cell.id); if (isMoved) cell.scrollIntoView?.({ block: 'nearest' }); } });
	}
	/** A field for a new expression below the first row. */
	let entered: (() => void) | undefined;
	function type() {
		if (isDisabled || isTyping) return; isTyping = true;
		const line = scopePart(document, 'div', 'rb-schema-scope-typing'), field = scopePart(document, 'input', 'rb-schema-scope-field'); field.type = 'text'; field.placeholder = 'sales_.*'; field.spellcheck = false; field.maxLength = 200; field.setAttribute('aria-label', 'Regular expression for schemas');
		const wrong = () => field.value !== '' && !scopeExpression(field.value);
		const end = (isKept: boolean) => { if (!isTyping) return; const text = field.value; isTyping = false; entered = undefined; line.remove(); if (isKept && text && !scope.patterns.includes(text)) put({ patterns: [...scope.patterns, text] }); };
		entered = () => end(!wrong());
		field.addEventListener('input', () => { field.classList.toggle('rb-schema-scope-wrong', wrong()); field.title = wrong() ? 'This is not a regular expression.' : ''; });
		field.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Enter') { event.preventDefault(); if (!wrong()) { end(true); list.focus(); } } else if (event.key === 'Escape') { event.preventDefault(); end(false); list.focus(); } });
		field.addEventListener('blur', () => entered?.());
		line.append(field, scopePart(document, 'span', 'rb-schema-scope-hint', 'regular expression')); cells()[0]?.after(line); field.focus();
	}
	function draw() {
		const top = list.scrollTop, system = new Set(state.system ?? []); rows = schemaScopeRows(state, scope);
		const made: HTMLElement[] = [];
		rows.forEach((item, index) => {
			const cell = scopePart(document, 'div', `rb-schema-scope-row rb-schema-scope-${item.kind}`), box = scopePart(document, 'span', `rb-schema-scope-box rb-schema-scope-${item.mark}`), isKnown = item.name === undefined || !state.schemas || state.schemas.includes(item.name) || Boolean(state.truncated);
			cell.id = `rb-schema-scope-${state.id}-${index}`; cell.setAttribute('role', 'checkbox'); cell.setAttribute('aria-checked', item.mark === 'chosen' ? 'true' : item.mark === 'found' ? 'mixed' : 'false'); cell.setAttribute('aria-disabled', String(isDisabled));
			box.setAttribute('aria-hidden', 'true'); if (item.kind === 'name') cell.append(box, scopePart(document, 'span', 'codicon codicon-symbol-namespace rb-schema-scope-icon')); else cell.append(box);
			cell.append(scopePart(document, 'span', 'rb-schema-scope-label', item.label)); cell.classList.toggle('rb-schema-scope-dim', scope.all && item.kind !== 'all' || !isKnown);
			if (!isKnown) cell.title = 'The server does not list this schema.';
			if (item.kind === 'pattern') { cell.append(scopePart(document, 'span', 'rb-schema-scope-hint', 'regular expression')); cell.setAttribute('aria-label', `${item.label}, regular expression`); }
			if (item.kind === 'name' && item.name === state.current) cell.append(scopePart(document, 'span', 'rb-schema-scope-hint', '(Default schema)'));
			if (item.name !== undefined && system.has(item.name)) { const mark = scopePart(document, 'span', 'codicon codicon-zap rb-schema-scope-system'); mark.title = 'Belongs to the server'; cell.append(mark); }
			if (item.kind === 'all') { const add = scopePart(document, 'button', 'rb-schema-scope-add', 'add pattern'); add.type = 'button'; add.tabIndex = -1; add.disabled = isDisabled; add.addEventListener('click', event => { event.stopPropagation(); type(); }); cell.append(add); }
			cell.addEventListener('mousedown', event => { if (event.button === 0 && !(event.target as Element).closest('button')) { event.preventDefault(); list.focus({ preventScroll: true }); } });
			// A click on the box changes it, and one on the name goes to the row, as in the original. The second click there changes it as well.
			cell.addEventListener('click', event => { if ((event.target as Element).closest('.rb-schema-scope-box')) toggle(index); else choose(index); });
			cell.addEventListener('dblclick', event => { if (!(event.target as Element).closest('.rb-schema-scope-box, button')) toggle(index); });
			if (item.kind === 'standard') made.push(scopePart(document, 'div', 'rb-schema-scope-line')); made.push(cell);
		});
		list.replaceChildren(...made); list.scrollTop = top; choose(chosen, false);
		again.disabled = !refresh || isReading || state.isConnected === false; again.classList.toggle('codicon-modifier-spin', isReading);
		note.textContent = state.problem ?? (!state.schemas ? 'The schemas are listed once this data source is connected.' : state.truncated ? `Only the first ${state.schemas.length} schemas are listed.` : ''); note.hidden = !note.textContent; note.classList.toggle('rb-schema-scope-problem', Boolean(state.problem));
	}
	list.addEventListener('keydown', event => {
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		const page = Math.max(1, Math.floor(list.clientHeight / 24) - 1), step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page } as Record<string, number>)[event.key];
		if (step) choose(chosen + step); else if (event.key === 'Home') choose(0); else if (event.key === 'End') choose(rows.length - 1);
		else if (event.key === ' ' && (!searched || event.timeStamp - searchedAt > 1000)) toggle(chosen); else if (event.key === 'Delete') drop();
		else if (event.key.length === 1) {
			// The next row whose name begins with what is typed, or has it somewhere.
			searched = event.timeStamp - searchedAt > 1000 ? event.key : searched + event.key; searchedAt = event.timeStamp;
			const word = searched.toLowerCase(), from = searched.length > 1 ? chosen : chosen + 1, at = rows.map((_, index) => (from + index) % rows.length), has = (test: (label: string) => boolean) => at.find(index => rows[index].kind === 'name' && test(rows[index].label.toLowerCase()));
			const next = has(label => label.startsWith(word)) ?? has(label => label.includes(word)); if (next !== undefined) choose(next);
		} else return;
		event.preventDefault(); event.stopPropagation();
	});
	element.append(tools, list, note); draw();
	return { element, scope: () => scope, focus: () => list.focus(), settle: () => entered?.() };
}

/** The page Schemas of Data Sources: what is chosen there waits for Apply. */
export function dataSourceScopePage(page: DataSourcePage, refresh: (id: string) => Promise<SchemaScopeState | undefined>): HTMLElement[] {
	const state = page.state.schemaScope!, waiting = page.pending.schemaScope as SchemaScope | undefined;
	const list = schemaScopeList(page.document, waiting ? { ...state, scope: waiting } : state, { isDisabled: page.state.restricted || page.state.busy, changed: scope => { page.pending.schemaScope = scope; page.touched(); }, refresh: () => refresh(state.id) });
	list.element.classList.add('rb-schema-scope-page'); return [list.element];
}

/** The list at a place of the window. Enter and a press outside answer with the scope, Escape with nothing. */
export function showSchemaScope(root: HTMLElement, at: { left: number; bottom: number }, state: SchemaScopeState, refresh?: SchemaScopeOptions['refresh']): { answer: Promise<SchemaScope | undefined>; close(): void } {
	const document = root.ownerDocument, view = document.defaultView!, back = document.activeElement as HTMLElement | null, box = scopePart(document, 'div', 'rb-schema-scope-popup');
	const list = schemaScopeList(document, state, { refresh }); let isClosed = false, done!: (scope: SchemaScope | undefined) => void; const answer = new Promise<SchemaScope | undefined>(resolve => { done = resolve; });
	const close = (isKept: boolean, isBack = true) => { if (isClosed) return; if (isKept) list.settle(); isClosed = true; document.removeEventListener('pointerdown', outside, true); box.remove(); if (isBack) back?.focus?.(); done(isKept && !sameSchemaScope(list.scope(), state.scope) ? list.scope() : undefined); };
	const outside = (event: Event) => { if (!box.contains(event.target as Node)) close(true, false); };
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', `Schemas to read of ${state.name}`);
	box.addEventListener('keydown', event => { if (event.key === 'Escape') close(false); else if (event.key === 'Enter' && !(event.target as Element).closest('button')) close(true); else return; event.preventDefault(); event.stopPropagation(); });
	box.append(list.element, scopePart(document, 'div', 'rb-schema-scope-foot', 'Enter or a click elsewhere applies this')); root.append(box);
	const { offsetWidth: width, offsetHeight: height } = box; box.style.left = `${Math.max(4, Math.min(at.left, view.innerWidth - width - 4))}px`; box.style.top = `${Math.max(4, Math.min(at.bottom, view.innerHeight - height - 4))}px`;
	document.addEventListener('pointerdown', outside, true); endWithFocus(box, () => close(true, false), () => back?.focus?.()); list.focus();
	return { answer, close: () => close(false) };
}

const isScopeState = (state: unknown): state is SchemaScopeState => { const { id, name, scope } = (state ?? {}) as SchemaScopeState; return typeof id === 'string' && typeof name === 'string' && Array.isArray(scope?.names) && Array.isArray(scope?.patterns); };
export function connectSchemaScope(workbench: { root: HTMLElement; run<T>(command: string, ...args: unknown[]): Promise<T | undefined> }): { dispose(): void } {
	let open: { close(): void } | undefined;
	const command = CommandsRegistry.registerCommand('rocketbrain.desktop.schemaScope', async (_accessor: ServicesAccessor, state?: unknown) => {
		if (!isScopeState(state)) return undefined; open?.close();
		// The count behind the name of the source in Database Explorer, if its row is there.
		const row = [...workbench.root.querySelectorAll<HTMLElement>('.customview-tree .rb-schema-count-row')].find(item => item.querySelector('.label-name')?.textContent === state.name), count = row?.querySelector<HTMLElement>('.rb-schema-count-action:not([hidden])') ?? row, place = count?.getBoundingClientRect();
		const shown = showSchemaScope(workbench.root, place?.height ? { left: place.left, bottom: place.bottom + 2 } : { left: workbench.root.clientWidth / 2 - 153, bottom: workbench.root.clientHeight / 5 }, state,
			() => workbench.run<SchemaScopeState>('rocketbrain.connections.schemaScope', { id: state.id, operation: 'refresh' }));
		open = shown; const scope = await shown.answer; if (open === shown) open = undefined; return scope;
	});
	return { dispose() { open?.close(); command.dispose(); } };
}
// END ROCKETBRAIN SCHEMA SCOPE