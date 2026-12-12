// BEGIN ROCKETBRAIN SQL CODE STYLE PAGE
// Editor > Code Style > SQL > General as recorded in DataGrip 2026.3 (orig-dg/settings-sql-general-*-0242.png, the option
// tables in orig-dg/sql-general-*-0242-table.json with their choices in -choices.json, summed up in
// orig-dg/sql-general-rows-0242.txt): Scheme with its actions, Set from…, the Indents Detection warning, Disable formatting,
// Preview dialect, and eight tabs. A tab holds an option table on the left and a preview on the right; Tabs and Indents and
// Code Generation are forms. Keywords is the one row with Rocketbrain behavior (rocketbrain.sql.formatting.keywordCase);
// the other rows show the recorded value and are disabled. The preview text is Rocketbrain's own.

type SqlOptionRow = readonly [label: string, value: string, choices?: readonly string[]];
type SqlOptionGroup = readonly [name: string, rows: readonly SqlOptionRow[]];

const changeCase = ['Do not change', 'To lower', 'To upper', 'To title'];
const typeCase = ['Do not change', 'As keywords', 'As identifiers', 'To lower', 'To upper', 'To title'];
const yesNo = ['Do not change', 'Yes', 'No'];
const placeOn = ['As in common', 'Do not change', 'Same line', 'New line'];
const opening = ['Do not change', 'On the same line', 'Aligned', 'Indented'];
const placeItems = ['Do not change', 'Same line aligned', 'Wrapped unindented', 'Wrapped aligned', 'Wrapped indented'];
const closing = ['Do not change', 'At the end', 'Unindented', 'To begin', 'Under opening', 'Under elements'];
const wrap = ['Do not change', 'Chop', 'Chop if long', 'Wrap if long'];
const comma = ['Auto', 'To begin', 'To end'];
const commaCommon = ['As in common', 'Auto', 'To begin', 'To end'];
const blankLines = ['No', '1', '2', '3'];
const on = '[x]', off = '[ ]';

export const sqlCodeStyleTables: Record<string, readonly SqlOptionGroup[]> = {
	'Case': [
		['Word Case', [
			['Keywords', 'Do not change', changeCase], ['Identifiers', 'Do not change', changeCase],
			['Built-in types', 'Do not change', typeCase], ['Custom types', 'As identifiers', typeCase],
			['Aliases', 'Do not change', ['Do not change', 'As identifiers', 'To lower', 'To upper', 'To title']],
			['Built-in functions', 'As keywords', ['Do not change', 'As keywords', 'As identifiers', 'To lower', 'To upper']],
			['Quoted identifiers', 'Do not change', changeCase], ['Use original case', off],
		]],
		['Quotation', [
			['Identifier quotation', 'Do not change', ['Do not change', 'Unquote', 'Quote']],
			['Quotation character', 'Auto', ['Auto', '"Double Quotes" or another', '"Double Quotes" only',
				'[Brackets] or "Double Quotes"', '[Brackets] only', '`Grave Accents` or "Double Quotes"', '`Grave Accents` only']],
		]],
	],
	'Queries': [
		['Common', [
			['Align the first word of clause', 'To left', ['Do not change', 'To left', 'To left with indent', 'To right']],
			['Place clause elements on', 'Same line', ['Do not change', 'Same line', 'New line']],
			['Place comma', 'Auto', comma],
			['Collapse short statement', 'Subqueries only', ['Do not change', 'Never', 'Subqueries only', 'Always']],
			['Keep section elements under section header', on], ['Align section elements', on],
			['Align line comments at right of elements', on],
		]],
		['INSERT statement and VALUES clause', [
			['Place INTO on the new line', 'Do not change', yesNo], ['Place INTO clause elements on', 'As in common', placeOn],
			['Place VALUES clause elements (rows) on', 'As in common', placeOn],
			['Place the opening parenthesis', 'On the same line', opening], ['Place columns or values', 'Same line aligned', placeItems],
			['Place the closing parenthesis', 'At the end', ['Do not change', 'At the end', 'To begin', 'Under opening', 'Under elements']],
			['Wrap columns or values', 'Wrap if long', wrap], ['Place comma', 'As in common', commaCommon],
			['Spaces within parentheses', off], ['Collapse short multi-row values', off], ['Align multi-row VALUES', off],
			['Align multi-row VALUES with INSERT', off],
			['Align multi-row VALUES percentile', 'Auto', ['Auto', '90', '95', '98', 'All (don\'t break)']],
			['Align multi-row VALUES minimal increase threshold', '3', ['No', '2', '3', '4', '5', '6', '7']],
			['Align multi-row VALUES break threshold', '7', ['No', '1', '3', '7', '15', '30']],
		]],
		['UPDATE statement', [
			['Place elements on', 'As in common', placeOn], ['Wrap elements', 'Chop', wrap], ['Place comma', 'As in common', commaCommon],
			['Align `=`', on],
		]],
		['WITH clause', [
			['Place elements on', 'As in common', placeOn], ['Wrap subqueries', 'Chop', ['Do not change', 'Chop', 'Chop if long']],
			['Place comma', 'As in common', ['As in common', 'Auto', 'To begin', 'In the middle', 'To end']], ['Align AS', off],
		]],
		['SELECT clause', [
			['Place elements on', 'As in common', placeOn], ['Wrap elements', 'Chop', wrap], ['Place comma', 'As in common', commaCommon],
			['New line after ALL, DISTINCT', off],
			['Keep elements on one line if ≤', '7', ['0', '1', '2', '3', '4', '5', '6', '7']],
			['Use AS', 'Do not change', ['Do not change', 'Add always', 'Remove']], ['Align AS', on],
			['Treat asterisk as a regular element', off],
		]],
		['FROM clause', [
			['Place elements on', 'As in common', placeOn], ['Wrap elements', 'Chop', wrap], ['Place comma', 'As in common', commaCommon],
			['Wrap the first JOIN', on], ['Wrap the next JOIN', on], ['Indent JOIN', on],
			['Place JOIN in join-only queries under', 'Table (as usual)', ['Table (as usual)', 'FROM indented', 'FROM']],
			['Align joined tables', off], ['Align table aliases', off], ['Wrap ON/USING', off],
			['Place ON/USING under', 'Table', ['JOIN', 'JOIN indented', 'JOIN continuously indented', 'Table', 'Table indented']],
		]],
		['WHERE and HAVING clauses', [
			['Place elements on', 'As in common', placeOn], ['Wrap elements', 'Chop', wrap],
			['Place top-level AND/OR', 'To begin', comma],
		]],
		['GROUP BY and ORDER BY clauses', [
			['Place elements on', 'As in common', placeOn], ['Wrap elements', 'Wrap if long', wrap],
			['Place comma', 'As in common', commaCommon], ['Align ASC/DESC', off],
		]],
		['Subquery', [
			['Place the opening parenthesis', 'Do not change', opening], ['Place subquery', 'Do not change', placeItems],
			['Place the closing parenthesis', 'Do not change', closing], ['Space after keyword', 'Do not change', yesNo],
			['Spaces within parentheses', off],
		]],
	],
	'DDL': [
		['CREATE TABLE', [
			['Place the opening parenthesis', 'Aligned', opening], ['Place elements', 'Wrapped indented', placeItems],
			['Place the closing parenthesis', 'Under opening', closing], ['Collapse when short', off],
		]],
		['ALTER TABLE', [
			['Wrap altering instructions', 'Yes', yesNo], ['Indent altering instructions', on], ['Align altering instructions', on],
			['Wrap altered items', 'Do not change', yesNo], ['Indent altered items', on], ['Align altered items', on],
		]],
		['CREATE or ALTER TABLE', [['Align types', on], ['Align defaults', on], ['Align nullabilities', on]]],
		['CONSTRAINT', [
			['Wrap CONSTRAINT', on], ['Wrap KEY/CHECK', off], ['Wrap REFERENCES', off], ['Wrap cascade and deferrability', off],
		]],
		['CREATE SCHEMA', [
			['Indent content', on], ['Minimum blank lines between declaration', '1', blankLines],
			['Maximum blank lines between declaration', '1', blankLines],
		]],
		['Views', [['Wrap AS', off], ['Wrap the beginning of the query', on], ['Indent query', off]]],
		['Postfix options', [['Wrap first option', off], ['Wrap next option', on], ['Indent options', on], ['Align options', on]]],
	],
	'Code': [
		['Script', [['Wrap command-ending semicolon', 'Do not change', yesNo], ['Add blank lines after commands', 'Do not change', yesNo]]],
		['Imperative Commands', [['Wrap every statement', off], ['Keep blank lines in code', '2', blankLines]]],
		['Declared variables', [
			['Wrap section', on], ['Wrap variables', 'Do not change', wrap], ['Align types', on], ['Align assignments', on],
			['Align expressions', off],
		]],
		['Routine arguments', [
			['Place the opening parenthesis', 'On the same line', opening], ['Place elements', 'Do not change', placeItems],
			['Place the closing parenthesis', 'Do not change', closing], ['Wrap elements', 'Wrap if long', wrap],
			['Place comma', 'Auto', comma], ['Spaces within parentheses', off], ['Align types', off],
		]],
		['Routine statement', [
			['Wrap AS', off], ['Wrap opening $$', on], ['Wrap the content after opening $$', on], ['Wrap before closing $$', on],
			['Wrap options after closing $$', off],
		]],
		['IF … THEN … ELSE', [
			['Wrap THEN', off], ['Wrap ELSE', on], ['Wrap inner code', on], ['Indent THEN and ELSE', off], ['Indent END IF', off],
			['Collapse when short', on],
		]],
		['Loops', [['Wrap LOOP', on], ['Indent LOOP', on], ['Indent END LOOP', off], ['Collapse when short', off]]],
	],
	'Expressions': [
		['Cortege', [
			['Add space before `(`', on], ['Space within parentheses', off], ['Place comma to begin', off], ['Space before comma', off],
			['Space after comma', on],
		]],
		['Binary expression', [
			['Use spaces around operators', 'Yes', yesNo], ['Align operands in binary expressions', on],
			['Space within parenthesized sub-expressions', off],
		]],
		['Function or procedure call', [['Space within parentheses', off], ['Space before comma', off], ['Space after comma', on]]],
		['CASE clause', [
			['Wrap WHEN', on], ['Indent WHEN if wrapped', on], ['Wrap THEN', off], ['Align THEN', off],
			['Align ELSE under THEN when THEN aligned', off],
			['Align END', 'Do not change', ['Do not change', 'Align with CASE', 'Align with WHEN', 'To end']],
			['Keep new line after THEN, ELSE', off], ['Collapse short clause', on],
		]],
	],
	'Wrapping': [['Keep when reformatting', [['Line breaks', on], ['Comment at first column', on]]]],
};
export const sqlCodeStyleTabs = ['Case', 'Queries', 'DDL', 'Code', 'Expressions', 'Tabs and Indents', 'Wrapping', 'Code Generation'];
// Keywords: the original's choices with the values the Rocketbrain formatter takes. To title has no Rocketbrain behavior.
export const sqlKeywordCaseChoices: readonly (readonly [label: string, value: string | undefined])[] = [
	['Do not change', 'preserve'], ['To lower', 'lower'], ['To upper', 'upper'], ['To title', undefined],
];
const sqlCodeStyleTabKey = 'rocketbrain.workbench.settings.sqlCodeStyleTab.v1';
// Rocketbrain's own sample; the words marked with ^ are SQL keywords and follow the Keywords choice.
const previewSample = [
	'^CREATE ^TABLE customer_order',
	'(',
	'    id       int           ^NOT ^NULL ^PRIMARY ^KEY,',
	'    customer varchar(40)   ^NOT ^NULL,',
	'    placed   date,',
	'    total    decimal(9, 2)',
	');',
	'',
	'^select o.customer, count(*) ^as orders, sum(o.total) ^as spent',
	'^from customer_order o',
	'^where o.placed >= date \'2026-01-01\'',
	'^group ^by o.customer',
	'^having sum(o.total) > 100',
	'^order ^by spent ^desc;',
];

interface SqlCodeStyleContext {
	content: HTMLElement;
	storage(): Storage | undefined;
	keywordCase(): string; stageKeywordCase(value: string): void;
	detectIndentation(): boolean; disableDetection(): void;
	schemeModified(): boolean;
}

export function createSqlCodeStylePage(host: any, ctx: SqlCodeStyleContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let tab = 'Case';
	try { const stored = ctx.storage()?.getItem(sqlCodeStyleTabKey); if (stored && sqlCodeStyleTabs.includes(stored)) tab = stored; }
	catch { /* storage is optional */ }
	const folded = new Set<string>();
	let selectedRow = '';
	let focusRow = false, focusTab = false;
	let closeHiddenTabs: (() => void) | undefined;
	let pendingFocus: HTMLElement | undefined;
	let schemeName: HTMLElement | undefined;
	// Set before render to show the Keywords row and focus it (Settings opened at that setting).
	const page = { reveal: false, keywords: undefined as HTMLSelectElement | undefined, render: () => render(), get tab() { return tab; } };

	const caseWord = (word: string, value: string) => value === 'upper' ? word.toUpperCase() : value === 'lower' ? word.toLowerCase() : word;
	const fillPreview = (preview: HTMLElement) => {
		preview.replaceChildren();
		const value = ctx.keywordCase();
		previewSample.forEach((line, index) => {
			const row = element('div', 'rb-sql-preview-line');
			for (const part of line.split(/(\^[A-Za-z]+| +)/)) {
				if (!part) continue;
				if (part.startsWith('^')) {
					const word = element('span', 'rb-sql-preview-keyword'); word.textContent = caseWord(part.slice(1), value); row.append(word);
				} else if (part.startsWith(' ')) {
					// The original shows spaces as dots in its preview.
					const space = element('span', 'rb-sql-preview-space'); space.textContent = '·'.repeat(part.length); row.append(space);
				} else {
					const text = element('span', ''); text.textContent = part; row.append(text);
				}
			}
			if (!line) row.textContent = ' ';
			row.setAttribute('data-line', String(index + 1));
			preview.append(row);
		});
	};

	const setTab = (next: string) => {
		tab = next; closeHiddenTabs?.(); focusTab = true;
		try { ctx.storage()?.setItem(sqlCodeStyleTabKey, next); } catch { /* storage is optional */ }
		render();
	};

	const renderTable = (body: HTMLElement, preview: HTMLElement) => {
		const groups = sqlCodeStyleTables[tab];
		const table = element('div', 'rb-sql-options'); table.setAttribute('role', 'treegrid');
		table.setAttribute('aria-label', `${tab} options`);
		type Entry = { id: string; group: string; row?: SqlOptionRow; element: HTMLElement };
		const entries: Entry[] = [];
		for (const [group, rows] of groups) {
			const groupId = `${tab}/${group}`;
			const open = !folded.has(groupId);
			const head = element('div', `rb-sql-option-row rb-sql-option-group${selectedRow === groupId ? ' rb-sql-option-selected' : ''}`);
			head.setAttribute('role', 'row'); head.setAttribute('aria-level', '1'); head.setAttribute('aria-expanded', String(open));
			head.setAttribute('aria-selected', String(selectedRow === groupId));
			const twisty = element('span', `rb-sql-option-twisty codicon ${open ? 'codicon-chevron-down' : 'codicon-chevron-right'}`);
			twisty.addEventListener('click', event => {
				event.stopPropagation();
				if (open) folded.add(groupId); else folded.delete(groupId);
				selectedRow = groupId; focusRow = true; render();
			});
			const name = element('span', 'rb-sql-option-name'); name.textContent = group;
			head.append(twisty, name);
			table.append(head); entries.push({ id: groupId, group: groupId, element: head });
			if (!open) continue;
			rows.forEach((option, index) => {
				const [label, value, choices] = option;
				const id = `${groupId}/${index}`;
				const live = tab === 'Case' && group === 'Word Case' && label === 'Keywords';
				const row = element('div', `rb-sql-option-row${selectedRow === id ? ' rb-sql-option-selected' : ''}${live ? '' : ' rb-sql-option-fixed'}`);
				row.setAttribute('role', 'row'); row.setAttribute('aria-level', '2'); row.setAttribute('aria-selected', String(selectedRow === id));
				const cell = element('span', 'rb-sql-option-name'); cell.textContent = label;
				row.append(cell);
				if (live) {
					const select = element('select', 'rb-sql-option-select'); select.setAttribute('aria-label', label);
					for (const [choice, stored] of sqlKeywordCaseChoices) {
						const item = element('option', ''); item.textContent = choice; item.value = stored ?? '';
						item.disabled = stored === undefined; select.append(item);
					}
					select.value = ctx.keywordCase();
					select.addEventListener('change', () => {
						if (!select.value) return;
						ctx.stageKeywordCase(select.value); fillPreview(preview);
						if (schemeName) schemeName.className = `rb-sql-scheme-name${ctx.schemeModified() ? ' rb-sql-scheme-modified' : ''}`;
					});
					select.addEventListener('keydown', event => event.stopPropagation());
					page.keywords = select;
					if (page.reveal) { page.reveal = false; pendingFocus = select; }
					row.append(select);
				} else if (value === on || value === off) {
					const box = element('input', 'rb-sql-option-check'); box.type = 'checkbox'; box.checked = value === on;
					box.disabled = true; box.setAttribute('aria-label', label); row.append(box);
				} else {
					const text = element('span', 'rb-sql-option-value'); text.textContent = value;
					text.setAttribute('aria-disabled', 'true');
					if (choices) text.title = choices.join(', ');
					row.append(text);
				}
				table.append(row); entries.push({ id, group: groupId, row: option, element: row });
			});
		}
		const select = (id: string) => { selectedRow = id; focusRow = true; render(); };
		for (const entry of entries) {
			entry.element.tabIndex = entry.id === selectedRow || (!selectedRow && entry === entries[0]) ? 0 : -1;
			entry.element.addEventListener('click', () => select(entry.id));
		}
		table.addEventListener('keydown', event => {
			if (event.ctrlKey || event.altKey || event.metaKey) return;
			const at = Math.max(0, entries.findIndex(entry => entry.id === selectedRow));
			const current = entries[at];
			const isGroup = current && !current.row;
			let handled = true;
			switch (event.key) {
				case 'ArrowDown': select(entries[Math.min(entries.length - 1, at + 1)].id); break;
				case 'ArrowUp': select(entries[Math.max(0, at - 1)].id); break;
				case 'Home': select(entries[0].id); break;
				case 'End': select(entries[entries.length - 1].id); break;
				case 'ArrowLeft':
					if (isGroup && !folded.has(current.id)) { folded.add(current.id); select(current.id); }
					else if (!isGroup) select(current.group);
					break;
				case 'ArrowRight':
					if (isGroup && folded.has(current.id)) { folded.delete(current.id); select(current.id); }
					else if (isGroup && entries[at + 1]?.group === current.id) select(entries[at + 1].id);
					break;
				default: handled = false;
			}
			if (handled) { event.preventDefault(); event.stopPropagation(); }
		});
		body.append(table);
		if (focusRow) { focusRow = false; pendingFocus = entries.find(entry => entry.id === selectedRow)?.element; }
	};

	const field = (label: string, value: string, form: HTMLElement) => {
		const row = element('label', 'rb-sql-form-row');
		const name = element('span', 'rb-sql-form-label'); name.textContent = label;
		const input = element('input', 'rb-sql-form-input'); input.value = value; input.disabled = true;
		input.setAttribute('aria-label', label.replace(/:$/, ''));
		row.append(name, input); form.append(row);
		return input;
	};
	const check = (label: string, checked: boolean, form: HTMLElement, className = 'rb-sql-form-check') => {
		const row = element('label', className);
		const box = element('input', ''); box.type = 'checkbox'; box.checked = checked; box.disabled = true;
		const name = element('span', ''); name.textContent = label;
		row.append(box, name); form.append(row);
	};

	const render = () => {
		closeHiddenTabs?.(); closeHiddenTabs = undefined;
		page.keywords = undefined;
		if (page.reveal) { tab = 'Case'; folded.delete('Case/Word Case'); selectedRow = 'Case/Word Case/0'; }
		const content = ctx.content;
		content.replaceChildren();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › Code Style › SQL › General';
		content.append(heading);
		const root = element('div', 'rb-sql-code-style');

		const schemeRow = element('div', 'rb-sql-scheme-row');
		const schemeLabel = element('span', 'rb-sql-scheme-label'); schemeLabel.textContent = 'Scheme:';
		const scheme = element('button', 'rb-sql-scheme rb-clone-select'); scheme.type = 'button'; scheme.disabled = true;
		scheme.setAttribute('aria-label', 'Scheme:');
		schemeName = element('span', `rb-sql-scheme-name${ctx.schemeModified() ? ' rb-sql-scheme-modified' : ''}`);
		schemeName.textContent = 'Default';
		const schemeKind = element('span', 'rb-sql-scheme-kind'); schemeKind.textContent = 'IDE';
		const chevron = element('span', 'codicon codicon-chevron-down');
		scheme.append(schemeName, schemeKind, chevron);
		const actions = element('button', 'rb-sql-scheme-actions codicon codicon-gear'); actions.type = 'button'; actions.disabled = true;
		actions.title = 'Show Scheme Actions'; actions.setAttribute('aria-label', 'Show Scheme Actions');
		schemeRow.append(schemeLabel, scheme, actions);
		const setFrom = element('button', 'rb-sql-set-from rb-settings-link'); setFrom.type = 'button'; setFrom.disabled = true;
		setFrom.textContent = 'Set from…';
		root.append(schemeRow, setFrom);

		if (ctx.detectIndentation()) {
			const warning = element('div', 'rb-sql-indents-warning');
			const icon = element('span', 'codicon codicon-warning');
			const text = element('span', ''); text.textContent = 'Settings may be overridden by Indents Detection';
			const disable = element('button', 'rb-settings-link'); disable.type = 'button'; disable.textContent = 'Disable';
			// As in the original, the link turns detection off at once, without Apply.
			disable.addEventListener('click', () => ctx.disableDetection());
			warning.append(icon, text, disable); root.append(warning);
		}

		const formatRow = element('div', 'rb-sql-format-row');
		const disableFormatting = element('label', 'rb-sql-disable-formatting');
		const disableBox = element('input', ''); disableBox.type = 'checkbox'; disableBox.disabled = true;
		const disableText = element('span', ''); disableText.textContent = 'Disable formatting';
		disableFormatting.append(disableBox, disableText);
		const dialect = element('label', 'rb-sql-preview-dialect');
		const dialectText = element('span', ''); dialectText.textContent = 'Preview dialect:';
		const dialectSelect = element('select', 'rb-clone-select'); dialectSelect.disabled = true;
		dialectSelect.setAttribute('aria-label', 'Preview dialect:');
		const dialectOption = element('option', ''); dialectOption.textContent = 'SQL2016'; dialectSelect.append(dialectOption);
		dialect.append(dialectText, dialectSelect);
		formatRow.append(disableFormatting, dialect);
		root.append(formatRow);

		const strip = element('div', 'rb-sql-tab-row');
		const tabs = element('div', 'rb-sql-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'SQL code style');
		const tabButtons = new Map<string, HTMLElement>();
		for (const name of sqlCodeStyleTabs) {
			const button = element('button', `rb-sql-tab${name === tab ? ' rb-sql-tab-selected' : ''}`); button.type = 'button';
			button.textContent = name; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(name === tab));
			button.tabIndex = name === tab ? 0 : -1;
			button.addEventListener('click', () => setTab(name));
			tabButtons.set(name, button); tabs.append(button);
		}
		const hidden = element('button', 'rb-sql-hidden-tabs codicon codicon-chevron-down'); hidden.type = 'button';
		hidden.title = 'Show Hidden Tabs'; hidden.setAttribute('aria-label', 'Show Hidden Tabs');
		hidden.addEventListener('click', () => {
			if (closeHiddenTabs) { closeHiddenTabs(); return; }
			// Lists the tabs the strip cannot show, as the original does.
			const box = tabs.getBoundingClientRect?.();
			const names = sqlCodeStyleTabs.filter(name => {
				const rect = tabButtons.get(name)!.getBoundingClientRect?.();
				return box && rect && box.width > 0 && (rect.left < box.left - 1 || rect.right > box.right + 1);
			});
			if (!names.length) return;
			const menu = element('div', 'rb-sql-hidden-tabs-menu'); menu.setAttribute('role', 'menu');
			for (const name of names) {
				const item = element('button', 'rb-sql-hidden-tabs-item'); item.type = 'button'; item.textContent = name;
				item.setAttribute('role', 'menuitem'); item.addEventListener('click', () => setTab(name)); menu.append(item);
			}
			menu.addEventListener('keydown', event => {
				if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeHiddenTabs?.(); hidden.focus(); }
			});
			strip.append(menu);
			closeHiddenTabs = () => { menu.remove(); closeHiddenTabs = undefined; };
			(menu.firstElementChild as HTMLElement | null)?.focus();
		});
		strip.append(tabs, hidden);
		root.append(strip);

		const body = element('div', `rb-sql-tab-body${tab === 'Code Generation' ? ' rb-sql-tab-body-form' : ''}`);
		body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-label', tab);
		const preview = element('div', 'rb-sql-preview'); preview.setAttribute('aria-label', 'Preview'); preview.setAttribute('role', 'document');
		fillPreview(preview);
		if (tab === 'Tabs and Indents') {
			const form = element('div', 'rb-sql-form');
			check('Use tab character', false, form);
			check('Smart tabs', false, form, 'rb-sql-form-check rb-sql-form-indent');
			field('Tab size:', '4', form); field('Indent:', '4', form); field('Continuation indent:', '8', form);
			check('Keep indents on empty lines', false, form);
			body.append(form, preview);
		} else if (tab === 'Code Generation') {
			const form = element('div', 'rb-sql-form rb-sql-form-wide');
			field('Primary key:', '{table}_pk', form).title = 'Ex. name: table1_pk';
			field('Foreign key:', '{table}_{ref_table}_{ref_columns}_fk', form).title = 'Ex. name: table1_rtable2_rcol1_rcol2_fk';
			field('Index:', '{table}_{columns}_{unique?u:}index', form).title = 'Ex. name: table1_col1_col2_uindex';
			body.append(form);
		} else {
			renderTable(body, preview);
			body.append(preview);
		}
		root.append(body);
		content.append(root);
		const current = tabButtons.get(tab)!;
		current.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
		if (focusTab) { focusTab = false; pendingFocus = current; }
		const target = pendingFocus; pendingFocus = undefined;
		target?.focus();
	};

	return page;
}
// END ROCKETBRAIN SQL CODE STYLE PAGE
