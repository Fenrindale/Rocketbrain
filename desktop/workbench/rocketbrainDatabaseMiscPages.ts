// BEGIN ROCKETBRAIN DATABASE MISC PAGES
// Database > Database Explorer, AI Tools, SQL Dialects, SQL Resolution Scopes and Other as recorded in DataGrip 2026.3
// (orig-dg/settings-db-explorer-0258.png and .json, orig-dg/settings-{ai-tools,sql-dialects,sql-resolution-scopes,other}-0271.png
// and .json, the lower half of Other read from the same .json). Rocketbrain's Database Explorer has no filter or data source colors,
// its database agents only run reviewed read-only tasks, its SQL editor has no per-path dialects, and its consoles, schema dialogs and
// code generation have none of the Other page's options, so every row keeps the value DataGrip showed and is disabled. The SQL
// Resolution Scopes table lists Rocketbrain's own rules (rocketbrain.sql.analysis.resolutionScopes), which tie a SQL file or folder
// to a database in a local DDL file; they are edited in settings.json.
type MiscRow =
	| { kind: 'heading'; text: string; top: number; width?: number }
	| { kind: 'box'; text: string; top: number; left: number; checked: boolean; badge?: string }
	| { kind: 'comment'; text: string; top: number; left: number; width?: number; lines?: number }
	| { kind: 'combo'; text: string; top: number; value: string; at: number; width: number; nameLeft?: number; height?: number }
	| { kind: 'field'; text: string; top: number; at: number; width: number }
	| { kind: 'table'; top: number; columns: [string, string]; rows: [string, string][]; tools: string[]; left?: number; width?: number;
		height?: number; split?: number; empty?: string; emptyTop?: number };

// Tops and lefts from the top left of the page area under its title (y 85 and the page's left edge in the recordings), as the
// originals place each control's box.
export const databaseExplorerRows: MiscRow[] = [
	{ kind: 'heading', text: 'Filter', top: 2 },
	{ kind: 'box', text: 'Remember whether the filter is ON', top: 27, left: 20, checked: true },
	{ kind: 'heading', text: 'Colors', top: 80 },
	{ kind: 'box', text: 'Show database colors', top: 105, left: 20, checked: true },
	{ kind: 'comment', text: 'Where the colors of data sources and their objects appear', top: 132, left: 48 },
	{ kind: 'box', text: 'Database Explorer', top: 157, left: 44, checked: true },
	{ kind: 'box', text: 'Editor tab headers', top: 186, left: 44, checked: true },
	{ kind: 'box', text: 'Editor backgrounds', top: 215, left: 44, checked: false },
	{ kind: 'box', text: 'Editor toolbars', top: 244, left: 44, checked: true },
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
	{ kind: 'table', top: 389, columns: ['Column pattern', 'Target column pattern'], rows: [['(.*)_(?i)id', '$1##.(?i)id']],
		tools: ['Add rule', 'Remove rule', 'Check...'] },
	{ kind: 'heading', text: 'SQL Resolution', top: 579 },
	{ kind: 'combo', text: 'Default resolve mode for consoles:', top: 605, value: 'Playground', at: 214, width: 113 },
	{ kind: 'heading', text: 'Editor', top: 668 },
	{ kind: 'field', text: 'Statement delimiter:', top: 694, at: 136, width: 204 },
];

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
// SQL Dialects: the two dialect choices at <None> and the empty Path | SQL Dialect table.
export const databaseDialectRows: MiscRow[] = [
	{ kind: 'combo', text: 'Global SQL Dialect:', top: -2, value: '<None>', at: 116, width: 80, nameLeft: 0, height: 24 },
	{ kind: 'combo', text: 'Project SQL Dialect:', top: 27, value: '<None>', at: 116, width: 80, nameLeft: 0, height: 24 },
	{ kind: 'table', top: 60, left: 0, width: 625, height: 427, split: 286, columns: ['Path', 'SQL Dialect'], rows: [],
		tools: ['Add', 'Remove', 'Edit'], empty: 'New Mapping Alt+Insert', emptyTop: 232 },
	{ kind: 'comment', text: 'Pick the SQL dialect for a file, a folder or the whole project, adding its path first if it is not listed. Generic SQL gets less help in the editor than a named dialect.', top: 493, left: 0, width: 420, lines: 3 },
];
// SQL Resolution Scopes: the project choice at <Default> and the Path | Resolution Scope table with Rocketbrain's rules.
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

export function createDatabaseMiscPage(host: any, ctx: { content: HTMLElement; title: string; rows: MiscRow[] | (() => MiscRow[]); className: string; height: number }) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const place = (item: HTMLElement, top: number, left?: number, width?: number) => {
		item.style.top = `${top}px`;
		if (left !== undefined) item.style.left = `${left}px`;
		if (width !== undefined) item.style.width = `${width}px`;
		return item;
	};
	const text = (className: string, value: string) => { const item = element('span', className); item.textContent = value; return item; };
	const page = { controls: new Map<string, HTMLElement>(), render: () => render() };
	const render = () => {
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = ctx.title;
		const root = element('div', `rb-dbmisc-page ${ctx.className}`); root.style.height = `${ctx.height}px`;
		for (const row of typeof ctx.rows === 'function' ? ctx.rows() : ctx.rows) {
			if (row.kind === 'heading') {
				const line = place(element('div', 'rb-dbmisc-heading'), row.top, undefined, row.width);
				line.append(text('rb-dbmisc-heading-text', row.text), element('span', 'rb-dbmisc-rule'));
				root.append(line);
			} else if (row.kind === 'box') {
				const label = place(element('label', 'rb-dbmisc-box'), row.top, row.left);
				const box = element('input', 'rb-dbmisc-check'); box.type = 'checkbox'; box.checked = row.checked; box.disabled = true;
				label.append(box, text('rb-dbmisc-label', row.text));
				if (row.badge) label.append(text('rb-dbmisc-badge', row.badge));
				root.append(label);
			} else if (row.kind === 'comment') {
				const comment = place(text('rb-dbmisc-comment', row.text), row.top, row.left, row.width);
				// A comment that may wrap keeps the height of DataGrip's lines, so the rows under it stay where they are.
				if (row.lines) { comment.classList.add('rb-dbmisc-wrap'); comment.style.height = `${row.lines * 15}px`; }
				root.append(comment);
			} else if (row.kind === 'combo' || row.kind === 'field') {
				// A name wider than the space before its control ends in an ellipsis, with the whole name as its tooltip.
				const height = row.kind === 'combo' ? row.height ?? 34 : 34, nameLeft = row.kind === 'combo' ? row.nameLeft ?? 24 : 24;
				const name = place(text('rb-dbmisc-name', row.text), row.top + Math.ceil((height - 17) / 2), nameLeft, row.at - nameLeft - 3);
				name.title = row.text;
				root.append(name);
				if (row.kind === 'combo') {
					const select = place(element('select', 'rb-clone-select rb-dbmisc-combo'), row.top, row.at, row.width);
					const option = element('option', ''); option.value = row.value; option.textContent = row.value;
					select.append(option); select.disabled = true; select.setAttribute('aria-label', row.text); select.style.height = `${height}px`;
					if (height < 34) select.classList.add('rb-dbmisc-combo-small');
					root.append(select);
				} else {
					const input = place(element('input', 'rb-settings-input rb-dbmisc-field'), row.top, row.at, row.width);
					input.type = 'text'; input.disabled = true; input.setAttribute('aria-label', row.text);
					root.append(input);
				}
			} else {
				const frame = place(element('div', 'rb-dbmisc-frame'), row.top, row.left ?? 24, row.width);
				if (row.height) frame.style.height = `${row.height}px`;
				const columns = row.split ? `${row.split}px 1fr` : '';
				const tools = element('div', 'rb-dbmisc-tools'); tools.setAttribute('role', 'toolbar');
				const icons: Record<string, string> = { 'Add rule': 'add', 'Remove rule': 'remove', 'Check...': 'play', Add: 'add', Remove: 'remove', Edit: 'edit' };
				for (const name of row.tools) {
					const tool = element('button', `rb-dbmisc-tool codicon codicon-${icons[name] ?? 'circle'}`);
					tool.type = 'button'; tool.disabled = true; tool.title = name; tool.setAttribute('aria-label', name);
					tools.append(tool);
				}
				const header = element('div', 'rb-dbmisc-header');
				header.append(...row.columns.map(name => text('rb-dbmisc-column', name))); header.style.gridTemplateColumns = columns;
				const table = element('div', 'rb-dbmisc-table'); table.setAttribute('role', 'table'); table.setAttribute('aria-disabled', 'true');
				for (const cells of row.rows) {
					const line = element('div', 'rb-dbmisc-row'); line.setAttribute('role', 'row'); line.style.gridTemplateColumns = columns;
					line.append(...cells.map(cell => text('rb-dbmisc-cell', cell)));
					table.append(line);
				}
				frame.append(tools, header, table);
				root.append(frame);
				// DataGrip's line for an empty table, centered across the frame; inert, as the tool buttons are.
				if (!row.rows.length && row.empty) root.append(place(text('rb-dbmisc-empty', row.empty), row.emptyTop ?? 0, row.left ?? 24, row.width));
			}
		}
		content.append(heading, root);
		// Rocketbrain's font sets these names about 7 % wider than DataGrip's (the installed 0.271.0 cut all three names on Other), so a
		// name that does not fit before its control gets a smaller font instead of losing its end; the ellipsis stays for anything narrower.
		for (const name of root.querySelectorAll<HTMLElement>('.rb-dbmisc-name')) {
			const needed = name.scrollWidth, room = name.clientWidth;
			if (needed > room && room > 0) name.style.fontSize = `${Math.max(11, Math.floor(13 * room / needed * 10) / 10)}px`;
		}
	};
	return page;
}
// END ROCKETBRAIN DATABASE MISC PAGES
