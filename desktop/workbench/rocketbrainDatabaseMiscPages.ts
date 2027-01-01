import { gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN DATABASE MISC PAGES
// Database > Database Explorer, AI Tools, SQL Dialects, SQL Resolution Scopes and Other as recorded in DataGrip 2026.3
// (orig-dg/settings-db-explorer-0258.png and .json, orig-dg/settings-{ai-tools,sql-dialects,sql-resolution-scopes,other}-0271.png
// and .json, the lower half of Other read from the same .json). Rocketbrain's Database Explorer has no filter, and its data source
// colors are never painted over the editor itself, so those two boxes keep their values (docs/desktop-03510-data-source-colors.md);
// its database agents only run reviewed read-only tasks, and its consoles, schema dialogs and
// code generation have none of the Other page's options, so every row keeps the value DataGrip showed and is disabled, but the rules of Virtual Foreign Keys. The SQL
// Resolution Scopes table lists Rocketbrain's own rules (rocketbrain.sql.analysis.resolutionScopes), which tie a SQL file or folder
// to a database in a local DDL file; they are edited in settings.json.
// A Rocketbrain setting behind a box: true or false (or the reverse), or one value against the rest, read from one property of an
// object setting when prop is given (the sound of a signal). A list or object setting gives its own test and change instead
// (Emmet's languages and filters): test says whether the box is ticked, change returns the setting with the box ticked or cleared.
// A box that changes what other rows show draws the page again (redraws). also: settings that go with the box's own (Markdown's
// scrolling in both directions).
export type MiscSetting = { key: string; invert?: boolean; prop?: string; on?: unknown; off?: unknown; redraws?: boolean; also?: readonly string[];
	test?: (value: unknown) => boolean; change?: (value: unknown, checked: boolean) => unknown };
export type MiscGridLook = { family?: string; size?: number; lineHeight?: number; alternate: boolean; checkboxes: boolean };
export type MiscRow =
	// folded: a group the original shows closed, with its arrow.
	| { kind: 'heading'; text: string; top: number; width?: number; left?: number; folded?: boolean }
	// enabledBy: the box of a setting that this one goes with.
	| { kind: 'box'; text: string; top: number; left: number; checked: boolean; badge?: string; aria?: string; room?: number; setting?: MiscSetting; enabledBy?: string }
	// A box over the boxes of its members (by setting key): checked when all of them are, mixed when some are; a click sets them all.
	| { kind: 'group'; text: string; top: number; left: number; members: string[] }
	// One with a setting stands for one of its values.
	| { kind: 'radio'; text: string; top: number; left: number; checked: boolean; title?: string; room?: number; setting?: { key: string; on: string } }
	| { kind: 'comment'; text: string; top: number; left: number; width?: number; lines?: number; open?: string }
	| { kind: 'combo'; text: string; top: number; value: string; at: number; width: number; nameLeft?: number; height?: number; bare?: boolean; aria?: string;
		setting?: { key: string; choices: string[]; read: (value: unknown) => string; write: (choice: string) => unknown; unavailable?: string[] }; enabledBy?: string }
	| { kind: 'button'; text: string; top: number; left: number; width: number; run?: () => void }
	// A control that the page itself makes (the import tables of Code Style > Java).
	| { kind: 'own'; top: number; left: number; width?: number; height?: number; make: () => HTMLElement }
	// A slider over named marks. One with a setting behind it moves between them, up to the last mark Rocketbrain has a value for.
	| { kind: 'slider'; text: string; top: number; at: number; width: number; ticks: string[]; value: number; aria?: string;
		setting?: { key: string; last: number; read: (value: unknown) => number; write: (step: number) => unknown } }
	// Fixed-width text in a frame, such as the copyright preview.
	// area: a text field of several lines in the dialog's own font.
	| { kind: 'code'; top: number; left: number; width: number; height: number; lines: string[]; area?: boolean }
	| { kind: 'field'; text: string; top: number; at: number; width: number; value?: string; nameLeft?: number; nameDy?: number; aria?: string;
		icons?: string[]; placeholder?: string; setting?: { key: string; read: (value: unknown) => string; write: (text: string, current: unknown) => unknown }; enabledBy?: string | (() => boolean);
		// The value as a color the field is filled with, and the arrows of a number field.
		color?: boolean; spinner?: boolean;
		// A search field with its magnifier at the left.
		search?: boolean; height?: number }
	// A grid of sample rows with a Select All corner, column names and row numbers; look() reads the staged values it shows them with.
	| { kind: 'grid'; top: number; left: number; width: number; height: number; columns: { name: string; width: number; numeric?: boolean }[];
		rows: (string | number | boolean)[][]; look?: (value: (key: string) => unknown) => MiscGridLook }
	// open: the path of another Settings page the line leads to. room: the space up to the next control on the line.
	// run: what a link on the page itself does (TypeScript's Add 1024 MB).
	| { kind: 'text'; text: string; top: number; left: number; link?: boolean; open?: string; room?: number; run?: () => void }
	| { kind: 'note'; text: string; top: number; left: number; width: number; lines?: number; lineHeight?: number; center?: boolean; icon?: string; end?: boolean; open?: string }
	// A row of tabs over the page (Grammar and Style); choosing one calls select and draws the page again.
	| { kind: 'tabs'; top: number; left: number; width: number; tabs: { name: string; left: number }[]; selected: string; select?: (name: string) => void }
	| { kind: 'tool'; icon: string; label: string; top: number; left: number; size?: number; run?: () => void }
	// A row is a name with the cells after it; a list of names only (Duplicates) is one column wide.
	| { kind: 'table'; top: number; columns: string[]; rows: string[][]; tools: string[]; left?: number; width?: number;
		height?: number; split?: number; empty?: string; emptyTop?: number;
		// A box before each row (TextMate Bundles), the second cell at the right end, the tool row under the list (Languages),
		// a row height other than 24 px and a list that scrolls.
		checks?: boolean[]; trailing?: boolean; toolsBelow?: boolean; rowHeight?: number; scroll?: boolean;
		// Space above the first row (Duplicates' language list) and the row shown selected.
		inset?: number; selected?: number;
		// Column widths before a last column that takes the rest, the boxes in a column of their own (Language Injections), boxes
		// shown partly checked, an unfolding arrow and bold names (Grammar and Style rules), and a line down the frame at a left.
		widths?: number[]; checkColumn?: boolean; mixed?: boolean[]; twisty?: boolean; bold?: boolean; divider?: number;
		// An icon name as the first cell (TODO patterns), and the boxes in a column of their own at this place among the cells.
		iconColumn?: boolean; boxColumn?: number;
		// Column tracks as CSS writes them, the space before a plain list's names, a list that fills the page's left side with a line
		// at its right only (Docker), and the depth of each row of an unfolded tree (Diagrams).
		grid?: string; gap?: number; side?: boolean; levels?: number[];
		// The cell after the name in small letters right behind it (the options of JSHint).
		aside?: boolean;
		// The same, on a line of its own under the name (Kotlin Scripting).
		under?: boolean;
		// Cells with [x] or [ ] are boxes, and names of imports show their keyword in its color (the Imports tabs of Code Style).
		marks?: boolean;
		// A table Rocketbrain edits (TODO patterns and filters): clicking a row selects it, a double click or Enter opens it, the boxes
		// change their rows, and the tools with an action are enabled. Up and Down move the selection, Alt+Insert adds and Alt+Delete
		// removes. Each change draws the page again.
		live?: MiscLiveTable };
export type MiscLiveTable = { label: string; select: (index: number) => void; open: (index: number) => void;
	first?: (index: number) => HTMLElement; cell?: (index: number, column: number) => HTMLElement | undefined; accept?: () => void; editCell?: (index: number) => void;
	// A tool that opens a menu gets its own button to open it under.
	tools: Record<string, ((tool?: HTMLElement) => void) | undefined>; check?: (index: number, checked: boolean) => void };

// Tops and lefts from the top left of the page area under its title (y 85 and the page's left edge in the recordings), as the
// originals place each control's box.
export const databaseExplorerRows: MiscRow[] = [
	{ kind: 'heading', text: 'Filter', top: 2 },
	{ kind: 'box', text: 'Remember whether the filter is ON', top: 27, left: 20, checked: true },
	{ kind: 'heading', text: 'Colors', top: 80 },
	{ kind: 'box', text: 'Show database colors', top: 105, left: 20, checked: true, setting: { key: 'rocketbrain.database.colors.show' } },
	{ kind: 'comment', text: 'Where the colors of data sources and their objects appear', top: 132, left: 48 },
	{ kind: 'box', text: 'Database Explorer', top: 157, left: 44, checked: true, setting: { key: 'rocketbrain.database.colors.databaseExplorer' } },
	{ kind: 'box', text: 'Editor tab headers', top: 186, left: 44, checked: true, setting: { key: 'rocketbrain.database.colors.editorTabs' } },
	{ kind: 'box', text: 'Editor backgrounds', top: 215, left: 44, checked: false },
	{ kind: 'box', text: 'Editor toolbars', top: 244, left: 44, checked: true, setting: { key: 'rocketbrain.database.colors.editorToolbars' } },
];
export const databaseOtherRows: MiscRow[] = [
	{ kind: 'heading', text: 'Modify Object', top: 0 },
	{ kind: 'box', text: 'Confirm cancellation for dialogs that modify schema', top: 25, left: 20, checked: true },
	{ kind: 'box', text: 'Open Modify, DDL, and Data in a single editor tab', top: 54, left: 20, checked: false, badge: 'Beta' },
	{ kind: 'heading', text: 'Refactoring', top: 107 },
	{ kind: 'box', text: 'Show preview of valid script when updating source text', top: 132, left: 20, checked: true },
	{ kind: 'heading', text: 'DDL Mappings', top: 185 },
	{ kind: 'box', text: 'Suggest dumping DDL for new mappings', top: 210, left: 20, checked: true },
	{ kind: 'heading', text: 'Code Generation', top: 263 },
	{ kind: 'combo', text: 'Generate context templates:', top: 289, value: 'Append to existing console', at: 177, width: 199 },
	{ kind: 'heading', text: 'Virtual Foreign Keys', top: 352 },
	{ kind: 'table', top: 389, columns: ['Column pattern', 'Target column pattern'], rows: [['(.*)_(?i)id', '$1\\\\.(?i)id']],
		tools: ['Add rule', 'Remove rule', 'Check...'] },
	{ kind: 'heading', text: 'SQL Resolution', top: 579 },
	{ kind: 'combo', text: 'Default resolve mode for consoles:', top: 605, value: 'Playground', at: 214, width: 113 },
	{ kind: 'heading', text: 'Editor', top: 668 },
	{ kind: 'field', text: 'Statement delimiter:', top: 694, at: 136, width: 204 },
];

// Virtual Foreign Keys of Database > Other: a column whose whole name fits the first pattern leads to the column that the second one becomes with its groups. The patterns are those of
// Java, so the extension tells what they find (src/db/virtual-objects.js, docs/desktop-05920-virtual-objects.md).
export const virtualRulesKey = 'rocketbrain.database.virtualForeignKeys';
export type VirtualRule = { column: string; target: string };
type RuleSteps = { column?: string; target?: string; source?: string; generated: string; aim?: string };
export function virtualRuleRows(host: () => Pick<GitDialogHost, 'root' | 'layer' | 'closeDialog' | 'focusBack'>, ctx: { content: HTMLElement; value: (key: string) => unknown; stage: (key: string, value: unknown) => void; redraw: () => void;
	check: (rule: VirtualRule, example: { source: string; aim: string }) => Promise<unknown> }): () => MiscRow[] {
	const label = 'Virtual Foreign Keys'; let selected = 0;
	const document = ctx.content.ownerDocument, rules = () => { const value = ctx.value(virtualRulesKey); return (Array.isArray(value) ? value : []).filter((rule): rule is VirtualRule => typeof rule?.column === 'string' && typeof rule.target === 'string').map(({ column, target }) => ({ column, target })); };
	const table = () => ctx.content.querySelector<HTMLElement>(`.rb-dbmisc-table[aria-label="${label}"]`), focus = () => { table()?.focus(); table()?.querySelector<HTMLElement>('.rb-dbmisc-selected')?.scrollIntoView?.({ block: 'nearest' }); };
	const store = (next: VirtualRule[], at = selected) => { selected = Math.max(0, Math.min(at, next.length - 1)); ctx.stage(virtualRulesKey, next); ctx.redraw(); focus(); };
	const edit = (index: number, column = 0) => { const field = table()?.querySelectorAll<HTMLInputElement>('.rb-dbmisc-row')[index]?.querySelectorAll<HTMLInputElement>('input')[column]; field?.focus(); field?.select(); };
	const cell = (index: number, part: keyof VirtualRule, name: string) => {
		const field = gitInput(document, rules()[index]?.[part], `${name} ${index + 1}`);
		field.className = 'rb-dbmisc-cell'; field.style.cssText = 'min-width:0;height:100%;box-sizing:border-box;border:0;outline-offset:-1px;background:transparent;color:inherit;font:inherit'; field.maxLength = 500; field.tabIndex = index === selected ? 0 : -1;
		field.addEventListener('input', () => { const next = rules(); next[index] = { ...next[index], [part]: field.value }; ctx.stage(virtualRulesKey, next); });
		field.addEventListener('dblclick', event => event.stopPropagation());
		field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); focus(); } else if (event.key !== 'Escape' && event.key !== 'Tab' && !event.altKey) event.stopPropagation(); });
		return field;
	};
	const debug = async (index: number) => {
		const rule = rules()[index]; if (!rule) return;
		const changed = await gitDialog<VirtualRule>(host(), { title: 'Rule debugger', width: 560 }, (body, frame) => {
			const marks = new Map<string, HTMLElement>(), fields = new Map<string, HTMLInputElement>(); let turn = 0;
			const group = (name: string) => { const part = gitPart(document, 'div', '', name); part.style.cssText = 'margin:8px 0 2px;font-weight:600'; body.append(part); };
			const line = (key: string, caption: string, value: string) => {
				const row = gitPart(document, 'label'), mark = gitPart(document, 'span', 'codicon'), input = gitInput(document, value, caption); row.style.cssText = 'display:grid;grid-template-columns:16px 160px 1fr;align-items:center;gap:8px;min-height:32px';
				input.maxLength = 500; mark.setAttribute('role', 'img'); row.append(mark, gitPart(document, 'span', '', caption), input); body.append(row); marks.set(key, mark); fields.set(key, input); input.addEventListener('input', () => void test());
			};
			const text = (key: string) => fields.get(key)!.value, read = () => ({ column: text('column'), target: text('target') });
			const test = async () => {
				const now = ++turn, steps = await ctx.check(read(), { source: text('source'), aim: text('aim') }).catch(() => undefined) as RuleSteps | undefined; if (now !== turn) return;
				if (!steps || typeof steps !== 'object') { frame.accept.disabled = true; frame.say('The rule could not be checked. Open a trusted local project first.'); return; }
				fields.get('generated')!.value = steps.generated;
				for (const [key, problem] of [['column', steps.column], ['target', steps.target], ['source', steps.source], ['generated', steps.target ?? steps.source], ['aim', steps.aim]] as const) {
					const mark = marks.get(key)!; mark.className = `codicon codicon-${problem ? 'error' : 'pass'}`; mark.style.color = `var(--vscode-${problem ? 'errorForeground' : 'testing-iconPassed'})`; mark.setAttribute('aria-label', problem ?? 'Fits'); mark.title = problem ?? '';
				}
				frame.accept.disabled = Boolean(steps.column ?? steps.target); frame.say(steps.column ?? steps.target);
			};
			group('Rule'); line('column', 'Column pattern:', rule.column); line('target', 'Target column pattern:', rule.target);
			group('Example'); line('source', 'Source column:', 'table_column'); line('generated', 'Generated pattern:', ''); line('aim', 'Target table.column:', 'table.column'); fields.get('generated')!.readOnly = true;
			void test();
			return { focus: fields.get('column'), read };
		});
		if (changed && JSON.stringify(changed) !== JSON.stringify(rule)) { const next = rules(); next[index] = changed; store(next, index); } else focus();
	};
	return () => databaseOtherRows.map((row): MiscRow => {
		if (row.kind !== 'table') return row;
		const list = rules(); selected = Math.max(0, Math.min(selected, list.length - 1));
		const add = list.length < 50 ? () => { store([...list, { column: '', target: '' }], list.length); edit(selected); } : undefined, remove = list.length ? () => store(list.filter((_, index) => index !== selected)) : undefined;
		return { ...row, rows: list.map(rule => [rule.column || ' ', rule.target || ' ']), selected: list.length ? selected : undefined, scroll: true, live: { label, select: index => { selected = index; }, open: index => edit(index), editCell: index => edit(index),
			first: index => cell(index, 'column', 'Column pattern'), cell: index => cell(index, 'target', 'Target column pattern'), tools: { 'Add rule': add, 'Remove rule': remove, 'Check...': list.length ? () => void debug(selected) : undefined, Add: add, Remove: remove } } };
	});
}

// AI Tools: the five permissions, each with DataGrip's Ask every time and a line of Rocketbrain's own about what it covers.
export const databaseAiToolsRows: MiscRow[] = [
	{ kind: 'heading', text: 'Permissions', top: 0, width: 665 },
	{ kind: 'comment', text: 'Whether AI tools have to ask before they read or change schemas and data in any database', top: 29, left: 24, width: 641, lines: 1 },
	...([
		['Read database schemas', 53, 'Generated queries get more context, which also uses more of the quota', 2],
		['Introspect unselected database schemas', 129, 'Metadata of schemas outside the data source\'s selection can be loaded too', 1],
		['Modify database schemas', 190, 'Covers CREATE, ALTER and DROP statements', 1],
		['Read database data', 251, 'Covers SELECT queries', 1],
		['Modify database data', 312, 'Covers INSERT, UPDATE and DELETE statements and calls to routines', 2],
	] as const).flatMap(([text, top, note, lines]): MiscRow[] => [
		{ kind: 'combo', text, top, value: 'Ask every time', at: 242, width: 131 },
		{ kind: 'comment', text: note, top: top + 37, left: 245, width: 420, lines },
	]),
];
// The empty state also serves as the read-only layout while the extension loads.
export const databaseDialectRows: MiscRow[] = [
	{ kind: 'combo', text: 'Global SQL Dialect:', top: -2, value: '<None>', at: 116, width: 80, nameLeft: 0, height: 24 },
	{ kind: 'combo', text: 'Project SQL Dialect:', top: 27, value: '<None>', at: 116, width: 80, nameLeft: 0, height: 24 },
	{ kind: 'table', top: 60, left: 0, width: 625, height: 427, split: 286, columns: ['Path', 'SQL Dialect'], rows: [],
		tools: ['Add', 'Remove', 'Edit'], empty: 'New Mapping Alt+Insert', emptyTop: 232 },
	{ kind: 'comment', text: 'Pick the SQL dialect for a file, a folder or the whole project, adding its path first if it is not listed. Generic SQL gets less help in the editor than a named dialect.', top: 493, left: 0, width: 420, lines: 3 },
];
// SQL Resolution Scopes: the project choice at <Default> and the Path | Resolution Scope table with Rocketbrain's rules.
// Appearance & Behavior > Presentation Assistant as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-presentation-assistant-0274
// .png and .json, page at 251; orig-idea at 265): Rocketbrain shows no popup with action names, so every row keeps the recorded value, disabled.
export const presentationAssistantRows = (java: boolean): MiscRow[] => [
	{ kind: 'box', text: 'Show action names and shortcuts in popup', top: -4, left: -4, checked: false },
	{ kind: 'combo', text: 'Popup size:', top: 26, value: 'Medium', at: 89, width: 97 },
	{ kind: 'field', text: 'Display for:', top: 66, at: 89, width: 72, value: '4', nameDy: 8 },
	{ kind: 'text', text: 'seconds', top: 74, left: 164 },
	{ kind: 'combo', text: 'Position:', top: 106, value: 'Bottom Center', at: 89, width: 131 },
	{ kind: 'heading', text: 'Keymaps', top: 169, left: 24, width: java ? 587 : 601 },
	{ kind: 'combo', text: 'Main:', top: 195, value: 'Windows', at: 81, width: 122, nameLeft: 48 },
	{ kind: 'field', text: 'Label:', top: 196, at: 250, width: 204, value: 'Win/Linux', nameLeft: 216, nameDy: 8, aria: 'Main keymap label' },
	{ kind: 'box', text: 'Additional:', top: 241, left: 44, checked: false },
	{ kind: 'combo', text: 'Additional:', top: 236, value: 'macOS', at: 133, width: 122, bare: true, aria: 'Additional keymap' },
	{ kind: 'field', text: 'Label:', top: 237, at: 302, width: 204, value: 'macOS', nameLeft: 268, nameDy: 8, aria: 'Additional keymap label' },
];

export function databaseScopeRows(rules: unknown): MiscRow[] {
	const rows = (Array.isArray(rules) ? rules : []).slice(0, 32).flatMap((rule: any): [string, string][] =>
		typeof rule?.source === 'string' && typeof rule?.database === 'string' && typeof rule?.ddl === 'string'
			? [[rule.source, `${rule.database} · ${rule.ddl}`]] : []);
	return [
		{ kind: 'combo', text: 'Project mapping:', top: -2, value: '<Default>', at: 101, width: 89, nameLeft: 0, height: 24 },
		{ kind: 'table', top: 31, left: 0, width: 625, height: 456, split: 256, columns: ['Path', 'Resolution Scope'], rows,
			tools: ['Add', 'Remove', 'Edit'], empty: 'New Mapping Alt+Insert', emptyTop: 212 },
		{ kind: 'comment', text: 'Choose the data sources, databases and schemas that unqualified names in SQL resolve to for a file, a folder or the whole project, adding its path first if it is not listed.', top: 493, left: 0, width: 420, lines: 3 },
	];
}

// A live table that had the focus keeps it across a redraw of its page, as the originals' tables do: Remove, Alt+Delete and a closed
// pattern dialog redraw the page, and the Settings dialog empties it first (the installed 0.283.0 lost the focus there).
export function keepTableFocus(content: HTMLElement, redraw: () => void): void {
	const label = (content.ownerDocument?.activeElement as HTMLElement | null | undefined)?.closest?.('.rb-dbmisc-table[aria-disabled="false"]')?.getAttribute('aria-label');
	redraw();
	if (label) (content.querySelector(`.rb-dbmisc-table[aria-label="${label}"]`) as HTMLElement | null)?.focus();
}
export function createDatabaseMiscPage(host: any, ctx: { content: HTMLElement; title: string; rows: MiscRow[] | (() => MiscRow[]); className: string; height: number;
	value?: (key: string) => unknown; stage?: (key: string, value: unknown) => void; saved?: (key: string) => unknown; openPage?: (path: string) => void }) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const place = <T extends HTMLElement>(item: T, top: number, left?: number, width?: number): T => {
		item.style.top = `${top}px`;
		if (left !== undefined) item.style.left = `${left}px`;
		if (width !== undefined) item.style.width = `${width}px`;
		return item;
	};
	const text = (className: string, value: string) => { const item = element('span', className); item.textContent = value; return item; };
	const page = { controls: new Map<string, HTMLElement>(), render: () => keepTableFocus(ctx.content, draw) };
	const render = page.render;
	const draw = () => {
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = ctx.title;
		const root = element('div', `rb-dbmisc-page ${ctx.className}`); root.style.height = `${ctx.height}px`;
		const toggles = new Map<string, { box: HTMLInputElement; set: (checked: boolean) => void }>();
		// Controls a box turns on (Font, Size and Line height under Use custom font:) and previews drawn from the staged values.
		const dependents: { control: HTMLInputElement | HTMLSelectElement; name?: HTMLElement; on: () => boolean }[] = []; // name: what is dim while the control is off
		const previews: (() => void)[] = [];
		const changed = () => {
			for (const item of dependents) {
				const on = item.on();
				item.control.disabled = !on; item.name?.classList.toggle('rb-dbmisc-live', on);
			}
			for (const preview of previews) preview();
		};
		const tight: { item: HTMLElement; room: number }[] = [];
		const enabler = (by: string | (() => boolean)) => typeof by === 'function' ? by : () => Boolean(ctx.value?.(by));
		// A line that leads to another Settings page is a link the keyboard reaches too.
		const leads = (item: HTMLElement, path: string | undefined) => {
			const open = ctx.openPage;
			if (!path || !open) return item;
			item.classList.add('rb-dbmisc-live', 'rb-dbmisc-link', 'rb-dbmisc-open'); item.tabIndex = 0; item.setAttribute('role', 'link');
			item.addEventListener('click', () => open(path));
			item.addEventListener('keydown', (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); open(path); } });
			return item;
		};
		const stageAndRefresh = (key: string, value: unknown) => { ctx.stage?.(key, value); changed(); };
		const groups: { box: HTMLInputElement; members: string[] }[] = [];
		const updateGroups = () => {
			for (const group of groups) {
				const members = group.members.flatMap(key => toggles.get(key) ?? []);
				const on = members.filter(member => member.box.checked).length;
				group.box.disabled = !members.length;
				group.box.checked = members.length > 0 && on === members.length; group.box.indeterminate = on > 0 && on < members.length;
			}
		};
		for (const row of typeof ctx.rows === 'function' ? ctx.rows() : ctx.rows) {
			if (row.kind === 'heading') {
				const line = place(element('div', 'rb-dbmisc-heading'), row.top, row.left, row.width);
				if (row.folded !== undefined) { const arrow = element('span', `rb-dbmisc-fold codicon codicon-chevron-${row.folded ? 'right' : 'down'}`); arrow.setAttribute('aria-hidden', 'true'); line.append(arrow); }
				if (row.text) line.append(text('rb-dbmisc-heading-text', row.text));
				line.append(element('span', 'rb-dbmisc-rule'));
				root.append(line);
			} else if (row.kind === 'box') {
				const label = place(element('label', 'rb-dbmisc-box'), row.top, row.left);
				const box = element('input', 'rb-dbmisc-check'); box.type = 'checkbox'; box.checked = row.checked; box.disabled = true;
				// A box with a Rocketbrain setting behind it shows the setting (the staged value when there is one) and stages its change for Apply.
				const setting = row.setting;
				if (setting && ctx.value && ctx.stage) {
					const stage = stageAndRefresh, current = ctx.value, saved = ctx.saved;
					const read = (value: unknown) => setting.prop ? (value as Record<string, unknown> | undefined)?.[setting.prop] : value;
					const value = read(current(setting.key));
					box.checked = setting.test ? setting.test(value) : setting.on !== undefined ? value === setting.on : setting.invert ? value === false : value === true;
					box.disabled = false; label.classList.add('rb-dbmisc-live'); if (row.enabledBy) dependents.push({ control: box, name: label, on: enabler(row.enabledBy) });
					// Clearing a box puts back the saved value when that was not the box's own value, so a box clicked twice leaves nothing to apply.
					const commit = () => {
						if (setting.change) { stage(setting.key, setting.change(current(setting.key), box.checked)); return; }
						const before = read(saved?.(setting.key));
						let next: unknown = setting.on === undefined ? setting.invert ? !box.checked : box.checked
							: box.checked ? setting.on : before !== undefined && before !== setting.on ? before : setting.off;
						if (setting.prop) {
							const whole = current(setting.key);
							next = { ...(whole && typeof whole === 'object' ? whole : {}), [setting.prop]: next };
						}
						stage(setting.key, next);
						for (const key of setting.also ?? []) stage(key, next);
					};
					box.addEventListener('change', () => {
						commit(); updateGroups();
						if (!setting.redraws) return;
						const at = Array.from(root.querySelectorAll('.rb-dbmisc-box > .rb-dbmisc-check')).indexOf(box);
						render(); (ctx.content.querySelectorAll('.rb-dbmisc-box > .rb-dbmisc-check')[at] as HTMLElement | undefined)?.focus();
					});
					toggles.set(setting.key, { box, set: checked => { box.checked = checked; commit(); } });
					page.controls.set(setting.key, box);
				}
				if (row.aria) box.setAttribute('aria-label', row.aria);
				const caption = text('rb-dbmisc-label', row.text);
				if (row.room) tight.push({ item: caption, room: row.room - 28 });
				label.append(box, caption);
				if (row.badge) label.append(text('rb-dbmisc-badge', row.badge));
				root.append(label);
			} else if (row.kind === 'tabs') {
				const tabs = row.tabs, select = row.select, selected = row.selected;
				const strip = place(element('div', 'rb-dbmisc-tabs'), row.top, row.left, row.width); strip.setAttribute('role', 'tablist');
				const choose = (name: string) => {
					if (name === selected || !select) return;
					select(name); render();
					(ctx.content.querySelector('.rb-dbmisc-tab-selected') as HTMLElement | null)?.focus();
				};
				for (const tab of tabs) {
					const on = tab.name === selected;
					const button = element('button', on ? 'rb-dbmisc-tab rb-dbmisc-tab-selected' : 'rb-dbmisc-tab');
					button.type = 'button'; button.textContent = tab.name; button.style.left = `${tab.left}px`; button.tabIndex = on ? 0 : -1;
					button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(on));
					button.addEventListener('click', () => choose(tab.name));
					strip.append(button);
				}
				// Left and Right move between the tabs, as in the originals.
				strip.addEventListener('keydown', (event: KeyboardEvent) => {
					const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
					if (!step) return;
					event.preventDefault();
					const at = tabs.findIndex(tab => tab.name === selected);
					choose(tabs[(at + step + tabs.length) % tabs.length].name);
				});
				root.append(strip);
			} else if (row.kind === 'button') {
				const button = element('button', row.text === '...' ? 'rb-clone-button rb-dbmisc-button rb-dbmisc-dots' : 'rb-clone-button rb-dbmisc-button'); place(button, row.top, row.left, row.width);
				button.type = 'button'; button.textContent = row.text; button.disabled = !row.run;
				if (row.run) button.addEventListener('click', row.run);
				root.append(button);
			} else if (row.kind === 'own') {
				const own = place(row.make(), row.top, row.left, row.width); if (row.height) own.style.height = `${row.height}px`;
				root.append(own);
			} else if (row.kind === 'slider') {
				// The marks stand 19 px inside the slider's ends, as the originals draw them.
				const holder = place(element('div', 'rb-dbmisc-slider'), row.top, row.at, row.width), setting = row.setting;
				const range = element('input', 'rb-dbmisc-range'); range.type = 'range'; range.min = '0'; range.max = String(row.ticks.length - 1); range.step = '1';
				range.setAttribute('aria-label', row.aria ?? row.text); range.disabled = true;
				const show = (step: number) => { range.value = String(step); range.setAttribute('aria-valuetext', row.ticks[step]); };
				show(row.value);
				if (setting && ctx.value && ctx.stage) {
					const stage = stageAndRefresh;
					show(setting.read(ctx.value(setting.key))); range.disabled = false; holder.classList.add('rb-dbmisc-live');
					range.addEventListener('input', () => { const step = Math.min(Number(range.value), setting.last); show(step); stage(setting.key, setting.write(step)); });
					page.controls.set(setting.key, range);
				}
				holder.append(range, ...row.ticks.map((tick, index) => {
					const mark = text('rb-dbmisc-tick', tick); mark.setAttribute('aria-hidden', 'true'); mark.style.left = `${19 + index * (row.width - 38) / (row.ticks.length - 1)}px`;
					return mark;
				}));
				root.append(holder);
			} else if (row.kind === 'code') {
				const frame = place(element('div', row.area ? 'rb-dbmisc-code rb-dbmisc-area' : 'rb-dbmisc-code'), row.top, row.left, row.width);
				frame.style.height = `${row.height}px`; frame.setAttribute('aria-disabled', 'true');
				for (const line of row.lines) frame.append(text('rb-dbmisc-code-line', line));
				root.append(frame);
			} else if (row.kind === 'grid') {
				const frame = place(element('div', 'rb-dbmisc-grid'), row.top, row.left, row.width);
				frame.style.height = `${row.height}px`; frame.setAttribute('role', 'table'); frame.setAttribute('aria-label', 'Preview');
				const draw = () => {
					const look = row.look?.(key => ctx.value?.(key)) ?? { alternate: false, checkboxes: false };
					frame.replaceChildren();
					frame.style.fontFamily = look.family ?? ''; frame.style.fontSize = look.size ? `${look.size}px` : '';
					// A row is the line height of the font plus the cell padding: 27 px at 13 px and 1.2, as the originals draw it.
					const height = look.size ? Math.round(look.size * (look.lineHeight ?? 1.2)) + 11 : 27;
					const head = element('div', 'rb-dbmisc-grid-head'); head.setAttribute('role', 'row');
					const corner = element('button', 'rb-dbmisc-grid-corner'); corner.type = 'button'; corner.disabled = true;
					corner.title = 'Select All'; corner.setAttribute('aria-label', 'Select All');
					head.append(corner);
					for (const column of row.columns) {
						const name = text('rb-dbmisc-grid-column', column.name); name.style.width = `${column.width}px`; name.setAttribute('role', 'columnheader');
						head.append(name);
					}
					const body = element('div', 'rb-dbmisc-grid-body');
					row.rows.forEach((values, index) => {
						const line = element('div', look.alternate && index % 2 === 1 ? 'rb-dbmisc-grid-row rb-dbmisc-grid-alternate' : 'rb-dbmisc-grid-row');
						line.setAttribute('role', 'row'); line.style.height = `${height}px`;
						line.append(text('rb-dbmisc-grid-number', String(index + 1)));
						values.forEach((value, column) => {
							const cell = element('span', row.columns[column].numeric ? 'rb-dbmisc-grid-cell rb-dbmisc-grid-numeric' : 'rb-dbmisc-grid-cell');
							cell.setAttribute('role', 'cell'); cell.style.width = `${row.columns[column].width}px`;
							if (typeof value === 'boolean' && look.checkboxes) {
								const box = element('span', 'rb-dbmisc-grid-box'); box.dataset.checked = String(value); box.title = String(value);
								cell.append(box);
							} else cell.textContent = String(value);
							line.append(cell);
						});
						body.append(line);
					});
					frame.append(head, body);
				};
				draw(); previews.push(draw);
				root.append(frame);
			} else if (row.kind === 'group') {
				const label = place(element('label', 'rb-dbmisc-box rb-dbmisc-group'), row.top, row.left);
				const box = element('input', 'rb-dbmisc-check'); box.type = 'checkbox';
				const group = { box, members: row.members };
				box.addEventListener('change', () => {
					const members = group.members.flatMap(key => toggles.get(key) ?? []);
					const target = !members.every(member => member.box.checked);
					for (const member of members) member.set(target);
					updateGroups();
				});
				groups.push(group);
				label.classList.add('rb-dbmisc-live'); label.append(box, text('rb-dbmisc-label', row.text));
				root.append(label);
			} else if (row.kind === 'radio') {
				const label = place(element('label', 'rb-dbmisc-box rb-dbmisc-radio'), row.top, row.left);
				const radio = element('input', 'rb-dbmisc-check'); radio.type = 'radio'; radio.checked = row.checked; radio.disabled = true;
				const setting = row.setting;
				if (setting && ctx.value && ctx.stage) {
					const stage = stageAndRefresh; radio.name = setting.key; radio.checked = ctx.value(setting.key) === setting.on; radio.disabled = false; label.classList.add('rb-dbmisc-live');
					radio.addEventListener('change', () => { if (radio.checked) stage(setting.key, setting.on); }); if (radio.checked) page.controls.set(setting.key, radio);
				}
				if (row.title) label.title = row.title;
				const caption = text('rb-dbmisc-label', row.text);
				if (row.room) tight.push({ item: caption, room: row.room - 28 });
				label.append(radio, caption);
				root.append(label);
			} else if (row.kind === 'text') {
				// A link with nothing behind it in Rocketbrain is drawn as the original draws it and does nothing.
				const item = place(text(row.link ? 'rb-dbmisc-text rb-dbmisc-link' : 'rb-dbmisc-text', row.text), row.top, row.left);
				if (row.room) tight.push({ item, room: row.room });
				const run = row.run;
				if (run) {
					item.classList.add('rb-dbmisc-live', 'rb-dbmisc-open'); item.tabIndex = 0; item.setAttribute('role', 'button');
					item.addEventListener('click', run);
					item.addEventListener('keydown', (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); run(); } });
				} else if (row.link && !row.open) item.setAttribute('aria-disabled', 'true');
				root.append(leads(item, row.open));
			} else if (row.kind === 'note') {
				// A paragraph in the dialog font; one that wraps keeps the recorded height, so the rows under it stay where they are.
				const note = place(element('div', ['rb-dbmisc-note', row.center ? 'rb-dbmisc-center' : '', row.end ? 'rb-dbmisc-end' : ''].filter(Boolean).join(' ')), row.top, row.left, row.width);
				if (row.icon) note.append(element('span', `rb-dbmisc-note-icon codicon codicon-${row.icon}`));
				note.append(text('rb-dbmisc-note-text', row.text));
				const lineHeight = row.lineHeight ?? 17;
				note.style.lineHeight = `${lineHeight}px`; note.style.height = `${(row.lines ?? 1) * lineHeight}px`;
				root.append(leads(note, row.open));
			} else if (row.kind === 'tool') {
				const size = row.size ?? 22;
				const tool = place(element('button', `rb-dbmisc-icon-button codicon codicon-${row.icon}`), row.top, row.left, size);
				tool.type = 'button'; tool.disabled = !row.run; tool.title = row.label; tool.setAttribute('aria-label', row.label); tool.style.height = `${size}px`;
				if (row.run) tool.addEventListener('click', row.run);
				root.append(tool);
			} else if (row.kind === 'comment') {
				const comment = place(text('rb-dbmisc-comment', row.text), row.top, row.left, row.width);
				// A comment that may wrap keeps the height of DataGrip's lines, so the rows under it stay where they are.
				if (row.lines) { comment.classList.add('rb-dbmisc-wrap'); comment.style.height = `${row.lines * 15}px`; }
				root.append(leads(comment, row.open));
			} else if (row.kind === 'combo' || row.kind === 'field') {
				// A name wider than the space before its control ends in an ellipsis, with the whole name as its tooltip.
				const height = row.kind === 'combo' ? row.height ?? 34 : 34, nameLeft = row.nameLeft ?? 24;
				const nameTop = row.top + (row.kind === 'field' && row.nameDy !== undefined ? row.nameDy : Math.ceil((height - 17) / 2));
				// A choice whose name is the box before it (Additional: on Presentation Assistant) has no name of its own.
				let nameElement: HTMLElement | undefined;
				if (!(row.kind === 'combo' && row.bare) && row.text) {
					// A name may run up to 1 px before its control, so a name a little wider in Rocketbrain's font is not cut.
					const name = nameElement = place(text('rb-dbmisc-name', row.text), nameTop, nameLeft, row.at - nameLeft - 1);
					name.title = row.text;
					if (row.setting && !row.enabledBy) name.classList.add('rb-dbmisc-live');
					root.append(name);
				}
				if (row.kind === 'combo') {
					const select = place(element('select', 'rb-clone-select rb-dbmisc-combo'), row.top, row.at, row.width);
					const combo = row.setting;
					if (combo && ctx.value && ctx.stage) {
						// A choice tied to a setting lists the original's choices, with the present value among them when it is not one of them.
						const stage = stageAndRefresh, value = combo.read(ctx.value(combo.key));
						// A number goes to its place among numbers (Zoom); any other value leads the list.
						const choices = combo.choices.includes(value) ? combo.choices : combo.choices.every(choice => !Number.isNaN(parseFloat(choice)))
							? [...combo.choices, value].sort((a, b) => parseFloat(a) - parseFloat(b)) : [value, ...combo.choices];
						// Choices Rocketbrain has nothing behind (Emmet's Space and Custom…) are listed and cannot be picked.
						for (const choice of choices) {
							const option = element('option', ''); option.value = choice; option.textContent = choice;
							if (combo.unavailable?.includes(choice)) option.disabled = true;
							select.append(option);
						}
						select.value = value; select.disabled = false;
						select.addEventListener('change', () => stage(combo.key, combo.write(select.value)));
						page.controls.set(combo.key, select);
						if (row.enabledBy) dependents.push({ control: select, name: nameElement, on: enabler(row.enabledBy) });
					} else {
						const option = element('option', ''); option.value = row.value; option.textContent = row.value;
						select.append(option); select.disabled = true;
					}
					select.setAttribute('aria-label', row.aria ?? row.text); select.style.height = `${height}px`;
					if (height < 34) select.classList.add('rb-dbmisc-combo-small');
					root.append(select);
				} else {
					const input = place(element('input', row.search ? 'rb-settings-input rb-dbmisc-field rb-dbmisc-search' : 'rb-settings-input rb-dbmisc-field'), row.top, row.at, row.width);
					input.type = 'text'; input.disabled = true; input.setAttribute('aria-label', row.aria ?? row.text); input.value = row.value ?? '';
					if (row.height) input.style.height = `${row.height}px`;
					if (row.placeholder) input.placeholder = row.placeholder;
					if (row.color) { input.classList.add('rb-dbmisc-color'); input.style.backgroundColor = `#${row.value}`; }
					const live = row.setting;
					if (live && ctx.value && ctx.stage) {
						const current = ctx.value;
						input.value = live.read(current(live.key)); input.disabled = false;
						// The write sees the setting as staged, so two fields can share one object setting (Emmet's BEM separators).
						input.addEventListener('input', () => stageAndRefresh(live.key, live.write(input.value, current(live.key))));
						page.controls.set(live.key, input);
						if (row.enabledBy) dependents.push({ control: input, name: nameElement, on: enabler(row.enabledBy) });
					}
					root.append(input);
					if (row.search) {
						const glass = place(element('span', 'rb-dbmisc-field-icon rb-dbmisc-search-icon codicon codicon-search'), row.top + 7, row.at + 8, 20);
						glass.setAttribute('aria-hidden', 'true'); root.append(glass);
					}
					if (row.spinner) {
						const arrows = place(element('span', 'rb-dbmisc-spinner codicon codicon-unfold'), row.top + 7, row.at + row.width - 24, 20);
						arrows.setAttribute('aria-hidden', 'true'); root.append(arrows);
					}
					// The icons inside the field's right end (Browse…, Edit), 23 px apart with the last 29 px from the end, as the originals draw them.
					const icons = row.icons ?? [];
					icons.forEach((icon, index) => {
						const item = place(element('span', `rb-dbmisc-field-icon codicon codicon-${icon}`), row.top + 7, row.at + row.width - 29 - 23 * (icons.length - 1 - index), 20);
						item.setAttribute('aria-hidden', 'true'); root.append(item);
					});
				}
			} else {
				const frame = place(element('div', row.side ? 'rb-dbmisc-frame rb-dbmisc-side' : 'rb-dbmisc-frame'), row.top, row.left ?? 24, row.width);
				if (row.height) frame.style.height = `${row.height}px`;
				// A list of single names (Duplicates) is one column wide.
				const columns = row.grid ? row.grid : row.aside || row.under ? '1fr' : row.widths ? [...row.widths.map(width => `${width}px`), '1fr'].join(' ') : row.trailing ? '1fr auto' : row.split ? `${row.split}px 1fr` : row.rows.every(cells => cells.length === 1) && row.rows.length ? '1fr' : '';
				const tools = element('div', row.toolsBelow ? 'rb-dbmisc-tools rb-dbmisc-tools-below' : 'rb-dbmisc-tools'); tools.setAttribute('role', 'toolbar');
				const icons: Record<string, string> = { 'Add rule': 'add', 'Remove rule': 'remove', 'Check...': 'play', Add: 'add', Remove: 'remove', Edit: 'edit',
					'Add Custom Dictionaries': 'add', 'Remove custom dictionaries': 'remove', 'Edit Custom Dictionary': 'edit', Up: 'arrow-up', Down: 'arrow-down',
					Duplicate: 'copy', 'Enable Selected Injections': 'pass', 'Disable Selected Injections': 'circle-slash', 'Move to Project Scope': 'arrow-small-down', 'Move to': 'arrow-swap',
					Import: 'cloud-download', Export: 'export', 'Set as Default': 'check', Folder: 'folder', Refresh: 'refresh' };
				const live = row.live, label = live?.label;
				const focusTable = () => {
					const target = ctx.content.querySelector<HTMLElement>(`.rb-dbmisc-table[aria-label="${label}"]`);
					target?.focus();
					if (live?.cell) target?.querySelector<HTMLElement>('.rb-dbmisc-selected')?.scrollIntoView?.({ block: 'nearest' });
				};
				let added: HTMLElement | undefined;
				for (const name of row.tools) {
					const tool = element('button', `rb-dbmisc-tool codicon codicon-${icons[name] ?? 'circle'}`);
					tool.type = 'button'; tool.disabled = true; tool.title = name; tool.setAttribute('aria-label', name);
					const action = live?.tools[name];
					if (action) {
						tool.disabled = false; tool.addEventListener('click', () => action(tool));
						tool.addEventListener('mousedown', event => event.preventDefault());
					}
					if (name === 'Add') added = tool;
					tools.append(tool);
				}
				// A list without column names (Accepted certificates) has no header row.
				const header = element('div', 'rb-dbmisc-header');
				header.append(...row.columns.map(name => text('rb-dbmisc-column', name))); header.style.gridTemplateColumns = columns;
				// A plain list starts a little below its edge, as the originals draw theirs: 5 px for TextMate bundles, 7 for Languages.
				const table = element('div', ['rb-dbmisc-table', row.scroll ? 'rb-dbmisc-scroll' : '', row.checks || row.toolsBelow ? 'rb-dbmisc-inset' : '', row.aside ? 'rb-dbmisc-options' : ''].filter(Boolean).join(' ')); table.setAttribute('role', 'table'); table.setAttribute('aria-disabled', 'true');
				if (row.inset !== undefined) table.style.paddingTop = `${row.inset}px`;
				const choose = (line: HTMLElement, index: number, box: HTMLElement | undefined) => {
					if (!live) return;
					line.setAttribute('aria-selected', String(index === row.selected));
					line.addEventListener('click', event => { if (event?.target !== box && index !== row.selected) { live.select(index); render(); focusTable(); } });
					line.addEventListener('dblclick', () => live.open(index));
				};
				for (const [index, cells] of row.rows.entries()) {
					const line = element('div', index === row.selected ? 'rb-dbmisc-row rb-dbmisc-selected' : 'rb-dbmisc-row'); line.setAttribute('role', 'row'); line.style.gridTemplateColumns = columns;
					if (row.grid) line.classList.add('rb-dbmisc-tight');
					if (row.gap) line.style.paddingLeft = `${row.gap}px`;
					const level = row.levels?.[index];
					if (level !== undefined) { line.classList.add(level || !row.levels?.[index + 1] ? 'rb-dbmisc-leaf' : 'rb-dbmisc-branch'); line.setAttribute('aria-level', String(level + 1)); }
					if (row.rowHeight) { line.style.height = `${row.rowHeight}px`; line.style.lineHeight = `${row.rowHeight}px`; }
					const check = row.checks?.[index];
					const box = check === undefined ? undefined : element('input', 'rb-dbmisc-check');
					if (box) {
						box.type = 'checkbox'; box.checked = Boolean(check); box.indeterminate = row.mixed?.[index] === true; box.disabled = true;
						box.setAttribute('aria-label', row.boxColumn !== undefined ? `${row.columns[row.boxColumn]}: ${cells.at(-1)}` : cells[0]);
						const onCheck = live?.check;
						if (onCheck) {
							box.disabled = false;
							box.addEventListener('change', () => { if (index !== row.selected) live?.select(index); onCheck(index, box.checked); render(); focusTable(); });
						}
					}
					const twisty = row.twisty ? element('span', 'rb-dbmisc-twisty codicon codicon-chevron-right') : level === 0 && row.levels?.[index + 1] && !row.aside ? element('span', 'rb-dbmisc-twisty codicon codicon-chevron-down') : undefined;
					twisty?.setAttribute('aria-hidden', 'true');
					if (row.marks) {
						line.append(...cells.map((cell, at) => {
							const holder = element('span', 'rb-dbmisc-cell');
							if (/^\[[x ]\]$/.test(cell)) {
								const mark = element('input', 'rb-dbmisc-check'); mark.type = 'checkbox'; mark.checked = cell === '[x]'; mark.disabled = true;
								mark.setAttribute('aria-label', `${row.columns[at]}: ${cells.find(other => !/^(\[.\])?$/.test(other)) ?? ''}`); holder.append(mark); return holder;
							}
							const keyword = /^import( static| module)?(?= )/.exec(cell)?.[0] ?? '';
							if (keyword) holder.append(text('rb-dbmisc-keyword', keyword));
							holder.append(text(/^<.*>$/.test(cell) ? 'rb-dbmisc-faint' : '', cell.slice(keyword.length)));
							return holder;
						}));
						table.append(line); choose(line, index, undefined);
						continue;
					}
					const first: HTMLElement[] = [];
					if (row.iconColumn || row.boxColumn !== undefined) {
						const parts = cells.map((cell, at) => {
							if (at > 0 || !row.iconColumn) return text('rb-dbmisc-cell', cell);
							const holder = element('span', 'rb-dbmisc-cell rb-dbmisc-icon-cell');
							const glyph = element('span', `codicon codicon-${cell}`); glyph.setAttribute('aria-label', cell); holder.append(glyph);
							return holder;
						});
						if (box && row.boxColumn !== undefined) { const cell = element('span', 'rb-dbmisc-cell rb-dbmisc-check-cell rb-dbmisc-box-column'); cell.append(box); parts.splice(row.boxColumn, 0, cell); }
						line.append(...parts); table.append(line); choose(line, index, box);
						continue;
					}
					if (box && row.checkColumn) {
						const cell = element('span', 'rb-dbmisc-cell rb-dbmisc-check-cell'); cell.append(box);
						first.push(cell, text('rb-dbmisc-cell', cells[0]));
					} else if (box || twisty) {
						const cell = element('span', 'rb-dbmisc-cell');
						if (twisty) cell.append(twisty);
						if (box) cell.append(box);
						cell.append(text(row.bold ? 'rb-dbmisc-cell-name rb-dbmisc-bold' : 'rb-dbmisc-cell-name', cells[0]));
						if (row.aside && cells[1]) cell.append(text('rb-dbmisc-aside', cells[1]));
						first.push(cell);
					} else if (row.under) {
						const cell = element('span', 'rb-dbmisc-cell');
						cell.append(text('rb-dbmisc-cell-name', cells[0]), text('rb-dbmisc-under', cells[1] ?? ''));
						line.classList.add('rb-dbmisc-two-lines'); first.push(cell);
					} else first.push(live?.first?.(index) ?? text('rb-dbmisc-cell', cells[0]));
					line.append(...first, ...cells.slice(row.aside || row.under ? 2 : 1).filter(Boolean).map((cell, at) =>
						live?.cell?.(index, at + 1) ?? text(row.trailing ? 'rb-dbmisc-cell rb-dbmisc-trailing' : 'rb-dbmisc-cell', cell)));
					table.append(line); choose(line, index, box);
				}
				if (live && label) {
					table.setAttribute('aria-label', label); table.setAttribute('aria-disabled', 'false'); table.tabIndex = 0;
					table.addEventListener('keydown', event => {
						const at = row.selected ?? -1, last = row.rows.length - 1;
						const move = (next: number) => { event.preventDefault(); if (next !== at && next >= 0 && next <= last) { live.select(next); render(); focusTable(); } };
						if (event.altKey && event.key === 'Insert') { event.preventDefault(); live.tools.Add?.(added); }
						else if (event.altKey && event.key === 'Delete') { event.preventDefault(); live.tools.Remove?.(); }
						else if (event.key === 'ArrowDown') move(at < 0 ? 0 : at + 1);
						else if (event.key === 'ArrowUp') move(at < 0 ? 0 : at - 1);
						else if ((event.key === 'F2' || event.key === ' ') && at >= 0 && live.editCell) { event.preventDefault(); live.editCell(at); }
						else if (event.key === 'Enter' && at >= 0) { event.preventDefault(); if (live.accept) { event.stopPropagation(); live.accept(); } else live.open(at); }
					});
				}
				// A list without tools (Duplicates) has no tool row.
				frame.append(...(row.columns.length ? row.tools.length ? [tools, header, table] : [header, table] : row.toolsBelow ? [table, tools] : row.tools.length ? [tools, table] : [table]));
				if (row.divider !== undefined) { const divider = element('span', 'rb-dbmisc-divider'); divider.style.left = `${row.divider}px`; frame.append(divider); }
				root.append(frame);
				// DataGrip's line for an empty table, centered across the frame; inert, as the tool buttons are.
				// An empty text of two lines (Grammar and Style exceptions) keeps both lines.
				if (!row.rows.length && row.empty) root.append(place(text(row.empty.includes('\n') ? 'rb-dbmisc-empty rb-dbmisc-empty-lines' : 'rb-dbmisc-empty', row.empty), row.emptyTop ?? 0, row.left ?? 24, row.width));
			}
		}
		updateGroups(); changed();
		if (ctx.title) content.append(heading);
		content.append(root);
		// Rocketbrain's font sets these names about 7 % wider than DataGrip's (the installed 0.271.0 cut all three names on Other), so a
		// name that does not fit before its control gets a smaller font instead of losing its end; the ellipsis stays for anything narrower.
		// The width of the whole text, also of one that is cut now, to a fraction of a pixel.
		const fit = (item: HTMLElement, room: number) => {
			const range = item.ownerDocument.createRange?.();
			if (!range) return;
			range.selectNodeContents(item);
			const needed = range.getBoundingClientRect().width;
			if (needed > room && room > 0) item.style.fontSize = `${Math.max(11, Math.floor(130 * (room - .5) / needed) / 10)}px`;
		};
		for (const name of root.querySelectorAll<HTMLElement>('.rb-dbmisc-name')) {
			fit(name, name.clientWidth);
		}
		for (const { item, room } of tight) fit(item, room);
	};
	return page;
}

export interface SqlDialectDraft {
	token: string;
	global: string;
	project: string;
	dialects: string[];
	rows: { name: string; dialect: string; temporary?: boolean }[];
}
export type SqlDialectRun = (command: string, request: object) => Promise<unknown>;
type DialectHost = Pick<GitDialogHost, 'root' | 'closeDialog'>;
const dialectSettingsCommand = 'rocketbrain.db.sqlDialects.settings';
export const validDialectDraft = (value: unknown): value is SqlDialectDraft => {
	const data = value as SqlDialectDraft;
	if (!data || typeof data.token !== 'string' || !/^[\da-f-]{36}$/i.test(data.token) || !Array.isArray(data.dialects) ||
		!data.dialects.length || data.dialects.length > 200 || !data.dialects.every(item => typeof item === 'string' && item.length <= 100)) return false;
	return [data.global, data.project].every(name => name === '<None>' || data.dialects.includes(name)) &&
		Array.isArray(data.rows) && data.rows.length <= 2000 && data.rows.every(row => row && typeof row.name === 'string' && row.name.length > 0 &&
			row.name.length <= 4096 && data.dialects.includes(row.dialect));
};
const dialectPathKey = (name: string) => name.toLowerCase();
function selectDialectPath(host: DialectHost, run: SqlDialectRun, draft: SqlDialectDraft, current?: string) {
	return gitDialog<string>(host, { title: 'Select Path', width: 520 }, (body, frame) => {
		const doc = body.ownerDocument;
		const path = gitPart(doc, 'input', 'rb-settings-input'), buttons = gitPart(doc, 'div', 'rb-dialog-actions');
		path.value = current?.replaceAll('/', '\\') ?? ''; path.placeholder = 'Project-relative file or folder'; path.maxLength = 4096;
		path.setAttribute('aria-label', 'Path');
		const check = async (browse?: 'file' | 'folder') => {
			if (path.disabled) return;
			path.disabled = frame.accept.disabled = true;
			try {
				const item = await run(dialectSettingsCommand, { action: 'path', token: draft.token, name: path.value, browse }) as { name?: string } | undefined;
				if (!frame.dialog.isConnected || !item?.name) return;
				if (current && draft.rows.some(row => row.name !== current && dialectPathKey(row.name) === dialectPathKey(item.name!))) {
					frame.say('That path already has a mapping.'); return;
				}
				frame.finish(item.name);
			} catch { frame.say('Choose an existing path inside this project. If the project changed, reopen SQL Dialects.'); }
			finally { path.disabled = frame.accept.disabled = false; if (frame.dialog.isConnected) path.focus(); }
		};
		for (const choice of ['file', 'folder'] as const) {
			const button = gitPart(doc, 'button', 'rb-dialog-button', choice === 'file' ? 'File…' : 'Folder…');
			button.type = 'button'; button.addEventListener('click', () => void check(choice)); buttons.append(button);
		}
		body.append(path, buttons);
		return { focus: path, read: () => { void check(); return undefined; } };
	});
}

// The Settings page and the smaller editor dialog have the same draft. Only Apply/OK sends it back.
export function createDialectPage(host: DialectHost, ctx: { content: HTMLElement; run: SqlDialectRun; active: () => boolean;
	update: (message?: string) => void; accept: () => void; initial?: SqlDialectDraft }) {
	const compact = !!ctx.initial, none = '<None>';
	let draft: SqlDialectDraft | undefined, saved: SqlDialectDraft | undefined;
	let selected = -1, loading = false, generation = 0;
	const own = (data: SqlDialectDraft) => data.rows.filter(row => !row.temporary);
	const signature = (data: SqlDialectDraft) => JSON.stringify([data.global, data.project, own(data).map(row => [row.name, row.dialect])]);
	const changed = () => !!saved && !!draft && signature(draft) !== signature(saved);
	const reset = () => {
		selected = -1;
		draft = saved && { ...saved, rows: saved.rows.map(row => ({ ...row })) };
	};
	const receive = (value: unknown) => {
		if (!validDialectDraft(value)) throw new Error('Open a trusted local project to edit SQL dialects.');
		saved = value; reset();
	};
	if (ctx.initial) receive(ctx.initial);
	const drop = (value: SqlDialectDraft | undefined) => {
		if (value) void ctx.run(dialectSettingsCommand, { action: 'close', token: value.token }).catch(() => {});
	};
	const close = () => { generation++; drop(saved); saved = draft = undefined; loading = false; };
	const invalidate = () => {
		if (!saved && !loading && !ctx.active()) return;
		close();
		if (ctx.active()) page.render();
		ctx.update('The project or its trust changed. Reopen SQL Dialects to load the current settings.');
	};
	const read = () => draft && { token: draft.token, global: draft.global, project: draft.project, rows: own(draft) };
	const apply = async () => {
		const turn = generation;
		const result = await ctx.run(dialectSettingsCommand, { ...read(), action: 'apply' });
		if (turn !== generation) { if (validDialectDraft(result)) drop(result); throw new Error('The project changed.'); }
		receive(result);
	};
	const table = () => ctx.content.querySelector<HTMLElement>('.rb-dbmisc-table');
	const inherited = (data: SqlDialectDraft, name: string) => {
		const key = dialectPathKey(name);
		const folder = data.rows.filter(row => !row.temporary && key.startsWith(dialectPathKey(row.name) + '/'))
			.sort((a, b) => b.name.length - a.name.length)[0];
		return folder?.dialect ?? [data.project, data.global].find(choice => choice !== none) ?? 'Generic SQL';
	};
	const refresh = (focus = false) => {
		if (draft) for (const row of draft.rows) if (row.temporary) row.dialect = inherited(draft, row.name);
		if (ctx.active()) {
			page.render();
			if (focus) {
				table()?.focus(); table()?.querySelector<HTMLElement>('.rb-dbmisc-selected')?.scrollIntoView?.({ block: 'nearest' });
			}
		}
		ctx.update('');
	};
	const pick = async (data: SqlDialectDraft, index: number) => {
		const item = data.rows[index];
		const name = await selectDialectPath(host, ctx.run, data, item?.name);
		if (!name || data !== draft || !ctx.active()) return;
		const key = dialectPathKey(name), existing = data.rows.find(row => dialectPathKey(row.name) === key);
		if (!existing) {
			if (item) data.rows.splice(index, 1);
			data.rows.push({ name, dialect: item?.dialect ?? inherited(data, name) });
			data.rows.sort((a, b) => Number(!!b.temporary) - Number(!!a.temporary) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		} else if (!item) delete existing.temporary;
		selected = data.rows.findIndex(row => dialectPathKey(row.name) === key);
		refresh(true);
	};
	const setDialect = async (data: SqlDialectDraft, index: number, choice: string) => {
		const item = data.rows[index];
		if (item.dialect === choice || !data.dialects.includes(choice)) return;
		const children = data.rows.filter(row => !row.temporary && dialectPathKey(row.name).startsWith(dialectPathKey(item.name) + '/'));
		selected = index;
		if (children.length) {
			const answer = await gitDialog<boolean>(host, { title: 'SQL Dialects', width: 440, mark: 'question',
				text: 'Override SQL dialects recursively?', ok: 'Override' }, (body, frame) => {
				const keep = gitPart(body.ownerDocument, 'button', 'rb-dialog-button', 'Do Not Override');
				keep.type = 'button'; keep.addEventListener('click', () => frame.finish(false));
				frame.footer.insertBefore(keep, frame.accept.nextSibling);
				return { read: () => true };
			});
			if (data !== draft || !ctx.active()) return;
			if (answer === undefined) { refresh(true); return; }
			if (answer) data.rows = data.rows.filter(row => !children.includes(row));
		}
		item.dialect = choice; delete item.temporary;
		selected = data.rows.indexOf(item); refresh(true);
	};
	const rows = (): MiscRow[] => {
		const data = draft;
		if (!data) return databaseDialectRows;
		return databaseDialectRows.map((row, at): MiscRow => {
			if (row.kind === 'combo') {
				const key = at === 0 ? 'global' : 'project';
				return { ...row, width: Math.max(80, data[key].length * 8 + 30), setting: { key, choices: [none, ...data.dialects],
					read: () => data[key], write: (choice: string) => choice } };
			}
			if (row.kind !== 'table') return compact && row.kind === 'comment' ? { ...row, top: 223, width: 420 } : row;
			const ready = selected >= 0 && !!data.rows[selected];
			const live: MiscLiveTable = {
				label: 'SQL Dialects', select: index => { selected = index; }, open: index => void pick(data, index), accept: ctx.accept,
				editCell: compact ? index => {
					const field = table()?.querySelectorAll<HTMLSelectElement>('.rb-sqld-combo')[index];
					field?.focus();
					try { field?.showPicker?.(); } catch { /* Arrow keys also work with the cell focused. */ }
				} : undefined,
				tools: {
					Add: data.rows.length < 2000 ? () => void pick(data, -1) : undefined,
					Remove: ready ? () => { data.rows.splice(selected, 1); selected = -1; refresh(true); } : undefined,
					Edit: ready ? () => void pick(data, selected) : undefined
				},
				cell: index => {
					const item = data.rows[index], doc = ctx.content.ownerDocument;
					const field = gitPart(doc, 'select', 'rb-sqld-combo');
					field.setAttribute('aria-label', `SQL Dialect: ${item.name}`);
					field.style.cssText = 'width:100%;padding-left:8px;border:0;background-color:transparent';
					const add = (name: string) => {
						const option = gitPart(doc, 'option', '', name); option.value = name; field.append(option);
					};
					// Populate large tables on demand. Only the current dialect is visible while a cell is idle.
					const fill = () => {
						if (field.children.length === data.dialects.length) return;
						field.replaceChildren(); data.dialects.forEach(add); field.value = item.dialect;
					};
					if (data.rows.length <= 100) fill();
					else { add(item.dialect); field.addEventListener('focus', fill); field.addEventListener('pointerdown', fill); }
					for (const type of ['click', 'dblclick', 'keydown']) field.addEventListener(type, event => event.stopPropagation());
					field.addEventListener('change', () => void setDialect(data, index, field.value));
					return field;
				}
			};
			return { ...row, ...(compact ? { width: 426, height: 152, split: 210, emptyTop: 147 } : {}), live, selected, scroll: true,
				rows: data.rows.map(item => ['...\\' + item.name.replaceAll('/', '\\'), item.dialect]) };
		});
	};
	const page = createDatabaseMiscPage({ element: (tag: keyof HTMLElementTagNameMap, name: string) => gitPart(ctx.content.ownerDocument, tag, name) },
		{ content: ctx.content, title: compact ? '' : 'Database › SQL Dialects', rows, className: 'rb-dbmisc-dialects', height: compact ? 280 : 550,
			value: () => undefined, stage: (key, value) => {
				if (!draft || (key !== 'global' && key !== 'project') || typeof value !== 'string') return;
				draft[key] = value; selected = -1; refresh();
			} });
	const render = () => {
		page.render();
		if (draft || loading || compact) return;
		loading = true;
		const turn = ++generation;
		void ctx.run(dialectSettingsCommand, { action: 'read' }).then(value => {
			if (turn !== generation) { if (validDialectDraft(value)) drop(value); return; }
			receive(value);
			if (ctx.active()) page.render();
		}).catch(() => {
			if (turn === generation && ctx.active()) ctx.update('Check workspace trust and .idea/sqldialects.xml, then reopen SQL Dialects.');
		}).finally(() => { if (turn === generation) loading = false; });
	};
	return { render, read, reset, changed, close, invalidate, apply };
}
// The rows that the preview of CSV Formats shows (rocketbrainCsvFormats.ts).
export const csvSample = [
	['order_id', 'customer', 'paid', 'placed_on'], ['1', 'Aster Hale', 'true', '2026-03-02'], ['2', 'Bram Oake', 'false', '2026-03-02'],
	['3', 'Cora Lind', 'true', '2026-03-03'], ['4', 'Dov Marsh', 'true', '2026-03-04'], ['5', 'Edda Voss', 'false', '2026-03-05'],
	['6', 'Fenn Ruiz', 'true', '2026-03-05'], ['7', 'Gale Imre', 'true', '2026-03-06'], ['8', 'Hugo Pelt', 'false', '2026-03-07'],
	['9', 'Ines Calder', 'true', '2026-03-08'], ['10', 'Jory Banks', 'true', '2026-03-09'], ['11', 'Kit Moreau', 'false', '2026-03-10'],
];
// END ROCKETBRAIN DATABASE MISC PAGES
