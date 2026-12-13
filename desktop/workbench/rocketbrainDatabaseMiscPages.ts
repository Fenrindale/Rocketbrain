// BEGIN ROCKETBRAIN DATABASE MISC PAGES
// Database > Database Explorer and Database > Other as recorded in DataGrip 2026.3 (orig-dg/settings-db-explorer-0258.png and .json,
// orig-dg/settings-other-0271.png and .json, the lower half of Other read from the same .json). Rocketbrain's Database Explorer has no
// filter or data source colors, and its consoles, schema dialogs and code generation have none of the Other page's options, so every
// row keeps the value DataGrip showed and is disabled.
type MiscRow =
	| { kind: 'heading'; text: string; top: number }
	| { kind: 'box'; text: string; top: number; left: number; checked: boolean; badge?: string }
	| { kind: 'comment'; text: string; top: number; left: number }
	| { kind: 'combo'; text: string; top: number; value: string; at: number; width: number }
	| { kind: 'field'; text: string; top: number; at: number; width: number }
	| { kind: 'table'; top: number; columns: [string, string]; rows: [string, string][]; tools: string[] };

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

export function createDatabaseMiscPage(host: any, ctx: { content: HTMLElement; title: string; rows: MiscRow[]; className: string }) {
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
		const root = element('div', `rb-dbmisc-page ${ctx.className}`);
		for (const row of ctx.rows) {
			if (row.kind === 'heading') {
				const line = place(element('div', 'rb-dbmisc-heading'), row.top);
				line.append(text('rb-dbmisc-heading-text', row.text), element('span', 'rb-dbmisc-rule'));
				root.append(line);
			} else if (row.kind === 'box') {
				const label = place(element('label', 'rb-dbmisc-box'), row.top, row.left);
				const box = element('input', 'rb-dbmisc-check'); box.type = 'checkbox'; box.checked = row.checked; box.disabled = true;
				label.append(box, text('rb-dbmisc-label', row.text));
				if (row.badge) label.append(text('rb-dbmisc-badge', row.badge));
				root.append(label);
			} else if (row.kind === 'comment') {
				root.append(place(text('rb-dbmisc-comment', row.text), row.top, row.left));
			} else if (row.kind === 'combo' || row.kind === 'field') {
				// A name wider than the space before its control ends in an ellipsis, with the whole name as its tooltip.
				const name = place(text('rb-dbmisc-name', row.text), row.top + 9, 24, row.at - 30); name.title = row.text;
				root.append(name);
				if (row.kind === 'combo') {
					const select = place(element('select', 'rb-settings-select rb-dbmisc-combo'), row.top, row.at, row.width);
					const option = element('option', ''); option.value = row.value; option.textContent = row.value;
					select.append(option); select.disabled = true; select.setAttribute('aria-label', row.text);
					root.append(select);
				} else {
					const input = place(element('input', 'rb-settings-input rb-dbmisc-field'), row.top, row.at, row.width);
					input.type = 'text'; input.disabled = true; input.setAttribute('aria-label', row.text);
					root.append(input);
				}
			} else {
				const frame = place(element('div', 'rb-dbmisc-frame'), row.top, 24);
				const tools = element('div', 'rb-dbmisc-tools'); tools.setAttribute('role', 'toolbar');
				const icons: Record<string, string> = { 'Add rule': 'add', 'Remove rule': 'remove', 'Check...': 'play' };
				for (const name of row.tools) {
					const tool = element('button', `rb-dbmisc-tool codicon codicon-${icons[name] ?? 'circle'}`);
					tool.type = 'button'; tool.disabled = true; tool.title = name; tool.setAttribute('aria-label', name);
					tools.append(tool);
				}
				const header = element('div', 'rb-dbmisc-header');
				header.append(...row.columns.map(name => text('rb-dbmisc-column', name)));
				const table = element('div', 'rb-dbmisc-table'); table.setAttribute('role', 'table'); table.setAttribute('aria-disabled', 'true');
				for (const cells of row.rows) {
					const line = element('div', 'rb-dbmisc-row'); line.setAttribute('role', 'row');
					line.append(...cells.map(cell => text('rb-dbmisc-cell', cell)));
					table.append(line);
				}
				frame.append(tools, header, table);
				root.append(frame);
			}
		}
		content.append(heading, root);
	};
	return page;
}
// END ROCKETBRAIN DATABASE MISC PAGES
