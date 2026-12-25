import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN INSPECTION OPTIONS
// The options of an inspection as the originals lay them out, on the Inspections page and in the window that runs an inspection by name.
// src/inspections/options.json names the controls. An option no check reads shows its value and cannot be changed.

export type InspectionValue = boolean | number | string | string[];
// The options that don't have their usual value.
export type InspectionValues = Record<string, InspectionValue>;
interface OptionColumn { readonly label: string; readonly name: string; readonly usual: string[] }
// A check box when it names no kind. wide: a text with its label above; boxes: check boxes in a list, with what belongs to the chosen one beside it.
export interface InspectionOption {
	readonly kind?: 'number' | 'text' | 'wide' | 'choice' | 'list' | 'table' | 'group' | 'tabs' | 'tab' | 'boxes' | 'row' | 'link' | 'line';
	readonly label?: string; readonly name?: string; readonly usual?: InspectionValue; readonly choices?: readonly (readonly [key: string, label: string])[];
	readonly min?: number; readonly max?: number; readonly width?: number; readonly columns?: readonly OptionColumn[]; readonly page?: string; readonly children?: readonly InspectionOption[];
}
// usable: the names of the options that change what is reported.
export interface InspectionPanel { readonly controls: readonly InspectionOption[]; readonly usable: readonly string[] }
interface Drawn { readonly node: HTMLElement; turn(on: boolean): void }

const usualValues = (controls: readonly InspectionOption[]): [string, InspectionValue][] => controls.flatMap(item => [
	...item.name && item.usual !== undefined ? [[item.name, item.usual] as [string, InspectionValue]] : [],
	...(item.columns ?? []).map((column): [string, InspectionValue] => [column.name, column.usual]), ...usualValues(item.children ?? [])]);

/** The rows of the options. change gets the values that aren't usual after each step; openPage shows another page of the settings, where the place can do that. */
export function inspectionOptionRows(document: Document, panel: InspectionPanel, values: InspectionValues, { enabled, change, openPage }: { enabled: boolean; change(values: InspectionValues): void; openPage?: (path: string) => void }): HTMLElement[] {
	const usual = new Map(usualValues(panel.controls)), now: InspectionValues = { ...values }, usable = new Set(panel.usable);
	const value = <T extends InspectionValue>(name = '') => (now[name] ?? usual.get(name)) as T, can = (name = '') => usable.has(name);
	const set = (next: InspectionValues) => {
		Object.assign(now, next);
		change(Object.fromEntries([...usual].filter(([name, plain]) => Object.hasOwn(now, name) && JSON.stringify(now[name]) !== JSON.stringify(plain)).map(([name]) => [name, now[name]])));
	};
	const drawAll = (items: readonly InspectionOption[] = []) => { const parts = items.map(draw); return { nodes: parts.map(part => part.node), turn: (on: boolean) => { for (const part of parts) part.turn(on); } }; };
	// The control stands where the label has a bar, else behind it.
	const labelled = (label: string, control: HTMLElement) => {
		const [before, after = ''] = label.split('|'), line = gitPart(document, 'label', 'rb-insp-option');
		line.append(...before ? [gitPart(document, 'span', '', before)] : [], control, ...after ? [gitPart(document, 'span', '', after)] : []); return line;
	};
	const above = (label: string | undefined, control: HTMLElement) => { const box = gitPart(document, 'div', 'rb-insp-option-block'); if (label) box.append(gitPart(document, 'div', 'rb-insp-option-label', label)); box.append(control); return box; };
	const select = ({ name = '', label, choices = [] }: InspectionOption) => {
		const list = gitPart(document, 'select', 'rb-clone-select rb-insp-option-choice'); if (label) list.setAttribute('aria-label', label.replace('|', ' '));
		for (const [key, text] of choices) { const option = gitPart(document, 'option', '', text); option.value = key; list.append(option); }
		list.value = value<string>(name); list.addEventListener('change', () => set({ [name]: list.value })); return list;
	};
	const field = ({ kind, name = '', label, width = 30 }: InspectionOption) => {
		const input = gitPart(document, 'input', `rb-settings-input${kind === 'wide' ? ' rb-insp-option-field' : ''}`); input.type = 'text'; input.spellcheck = false; input.value = value<string>(name); if (label) input.setAttribute('aria-label', label);
		if (kind === 'text') input.style.width = `${width}ch`; input.addEventListener('input', () => set({ [name]: input.value })); return input;
	};
	const number = ({ name = '', label = '', min = 0, max = Number.MAX_SAFE_INTEGER }: InspectionOption) => {
		const input = gitPart(document, 'input', 'rb-settings-input'); input.type = 'number'; input.min = String(min); input.max = String(max); input.value = String(value(name)); input.setAttribute('aria-label', label.replace('|', ' '));
		input.addEventListener('input', () => { const next = Number(input.value); if (input.value && Number.isInteger(next) && next >= min && next <= max) set({ [name]: next }); });
		input.addEventListener('change', () => { input.value = String(value(name)); }); return input;
	};
	// The items of a list, or the rows of a table with a column for each option.
	const grid = ({ label, columns, name = '' }: InspectionOption): Drawn => {
		const heads = columns ?? [{ label: label ?? '', name }], names = heads.map(column => column.name), isUsable = names.every(can);
		const rows = value<string[]>(names[0]).map((_, index) => names.map(own => value<string[]>(own)[index] ?? '')); let at = -1, on = true;
		const box = gitPart(document, 'div', 'rb-insp-option-list'), strip = gitPart(document, 'div', 'rb-insp-scope-strip'), table = gitPart(document, 'div', 'rb-insp-option-rows');
		const tool = (icon: string, title: string, run: () => void) => { const button = gitPart(document, 'button', `rb-insp-tool codicon codicon-${icon}`); button.type = 'button'; button.title = title; button.setAttribute('aria-label', title); button.addEventListener('click', run); strip.append(button); return button; };
		const store = () => set(Object.fromEntries(names.map((own, column) => [own, rows.map(row => row[column])])));
		const edit = (column: number) => {
			const cell = table.querySelectorAll('[role="option"]')[at]?.children[column]; if (!cell || !on || !isUsable) return;
			const input = gitPart(document, 'input', 'rb-settings-input'), row = rows[at]; input.value = row[column]; input.setAttribute('aria-label', heads[column].label); cell.replaceChildren(input); let done = false;
			// A row without a word in it is none.
			const finish = (keep: boolean) => { if (done) return; done = true; if (keep) row[column] = input.value.trim(); if (!row.some(Boolean)) { const gone = rows.indexOf(row); rows.splice(gone, 1); at = at === gone ? -1 : at > gone ? at - 1 : at; } if (keep) store(); show(); };
			input.addEventListener('blur', () => finish(true)); input.addEventListener('dblclick', event => event.stopPropagation());
			input.addEventListener('keydown', event => {
				const isLast = column === names.length - 1; if (event.key !== 'Enter' && event.key !== 'Escape' && (event.key !== 'Tab' || event.shiftKey || isLast)) { event.stopPropagation(); return; }
				event.preventDefault(); event.stopPropagation(); if (event.key === 'Tab') { row[column] = input.value.trim(); done = true; show(); edit(column + 1); } else { finish(event.key === 'Enter'); table.focus(); }
			});
			input.focus(); input.select();
		};
		const add = tool('add', 'Add', () => { rows.push(names.map(() => '')); at = rows.length - 1; show(); edit(0); }), remove = tool('remove', 'Remove', () => { rows.splice(at, 1); at = Math.min(at, rows.length - 1); store(); show(); table.focus(); });
		const mark = () => { table.querySelectorAll('[role="option"]').forEach((row, index) => row.setAttribute('aria-selected', String(index === at))); add.disabled = !on || !isUsable; remove.disabled = add.disabled || at < 0; };
		const show = () => {
			const line = (cells: string[], className: string) => { const row = gitPart(document, 'div', className); row.style.gridTemplateColumns = `repeat(${names.length}, minmax(0, 1fr))`; row.append(...cells.map(text => { const cell = gitPart(document, 'span', '', text); cell.title = text; return cell; })); return row; };
			table.replaceChildren(...columns ? [line(heads.map(column => column.label), 'rb-insp-option-row rb-insp-option-head')] : [], ...rows.map((cells, index) => {
				const row = line(cells, 'rb-insp-option-row'); row.setAttribute('role', 'option'); row.addEventListener('mousedown', event => { if (!on || row.contains(document.activeElement)) return; at = index; mark(); if (event.detail > 1) event.preventDefault(); });
				row.addEventListener('dblclick', event => { const cell = (event.target as Element).closest('span'); edit(Math.max(0, cell ? [...row.children].indexOf(cell) : 0)); }); return row;
			})); mark();
		};
		table.tabIndex = 0; table.setAttribute('role', 'listbox'); table.setAttribute('aria-label', label ?? heads[0].label); box.append(strip, table);
		box.addEventListener('keydown', event => {
			if (!on) return; const step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key];
			if (step && rows.length) { at = Math.max(0, Math.min(rows.length - 1, at + step)); mark(); table.querySelectorAll('[role="option"]')[at].scrollIntoView({ block: 'nearest' }); } else if (event.key === 'F2') edit(0); else if (event.altKey && event.key === 'Insert') { if (!add.disabled) add.click(); } else if (event.altKey && event.key === 'Delete') { if (!remove.disabled) remove.click(); } else return;
			event.preventDefault(); event.stopPropagation();
		});
		show(); return { node: above(label, box), turn: next => { on = next; box.setAttribute('aria-disabled', String(!on || !isUsable)); mark(); } };
	};
	const tick = (item: InspectionOption, turned: () => void) => {
		const box = gitPart(document, 'input', 'rb-postfix-box'); box.type = 'checkbox'; box.checked = value<boolean>(item.name);
		box.addEventListener('change', () => { set({ [item.name!]: box.checked }); turned(); }); return box;
	};
	const check = (item: InspectionOption): Drawn => {
		const node = gitPart(document, 'div', 'rb-insp-option-check'), box = tick(item, () => turn(true)), head = gitPart(document, 'label', 'rb-insp-option'); head.append(box, gitPart(document, 'span', '', item.label));
		// A choice without a label of its own belongs into the line of the check box.
		const beside = item.children?.filter(child => child.kind === 'choice' && !child.label) ?? [], line = drawAll(beside), inner = drawAll(item.children?.filter(child => !beside.includes(child)));
		const turn = (on: boolean) => { box.disabled = !on || !can(item.name); line.turn(on && box.checked); inner.turn(on && box.checked); };
		if (beside.length) { const row = gitPart(document, 'div', 'rb-insp-option-line'); row.append(head, ...line.nodes); node.append(row); } else node.append(head);
		if (inner.nodes.length) { const below = gitPart(document, 'div', 'rb-insp-option-inner'); below.append(...inner.nodes); node.append(below); } return { node, turn };
	};
	const tabs = (item: InspectionOption): Drawn => {
		const node = gitPart(document, 'div', 'rb-insp-option-block'), head = gitPart(document, 'div', 'rb-insp-option-tabs'), pages = (item.children ?? []).map(tab => ({ ...drawAll(tab.children), body: gitPart(document, 'div', 'rb-insp-option-tab') })); head.setAttribute('role', 'tablist');
		const show = (at: number) => { [...head.children].forEach((tab, index) => tab.setAttribute('aria-selected', String(index === at))); pages.forEach((page, index) => { page.body.hidden = index !== at; }); };
		pages.forEach((page, index) => { const tab = gitPart(document, 'button', '', item.children![index].label); tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.addEventListener('click', () => show(index)); head.append(tab); page.body.setAttribute('role', 'tabpanel'); page.body.append(...page.nodes); });
		node.append(head, ...pages.map(page => page.body)); show(0); return { node, turn: on => { for (const page of pages) page.turn(on); } };
	};
	const boxes = (item: InspectionOption): Drawn => {
		const node = gitPart(document, 'div', 'rb-insp-option-block rb-insp-option-boxes'), list = gitPart(document, 'div', 'rb-insp-option-names'); let chosen = 0;
		const parts = (item.children ?? []).map((child, index) => {
			const page = drawAll(child.children), body = gitPart(document, 'div', 'rb-insp-option-page'), row = gitPart(document, 'div', 'rb-insp-option-name'), box = tick(child, () => turn(true)); box.setAttribute('aria-label', child.label ?? '');
			row.setAttribute('role', 'option'); row.append(box, gitPart(document, 'span', '', child.label)); row.addEventListener('mousedown', () => { chosen = index; show(); }); body.append(...page.nodes); return { row, body, box, page, name: child.name };
		});
		const show = () => parts.forEach((part, index) => { part.row.setAttribute('aria-selected', String(index === chosen)); part.body.hidden = index !== chosen; });
		const turn = (on: boolean) => { for (const part of parts) { part.box.disabled = !on || !can(part.name); part.page.turn(on && part.box.checked); } };
		list.setAttribute('role', 'listbox'); list.tabIndex = 0; list.addEventListener('keydown', event => { const step = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[event.key]; if (!step) return; event.preventDefault(); event.stopPropagation(); chosen = Math.max(0, Math.min(parts.length - 1, chosen + step)); show(); });
		list.append(...parts.map(part => part.row)); node.append(list, ...parts.map(part => part.body)); show(); return { node, turn };
	};
	const draw = (item: InspectionOption): Drawn => {
		const single = (control: HTMLInputElement | HTMLSelectElement, node: HTMLElement): Drawn => ({ node, turn: on => { control.disabled = !on || !can(item.name); } });
		switch (item.kind) {
			case 'number': { const input = number(item); return single(input, labelled(item.label ?? '', input)); }
			case 'text': { const input = field(item); return single(input, labelled(item.label ?? '', input)); }
			case 'wide': { const input = field(item); return single(input, above(item.label, input)); }
			case 'choice': { const list = select(item); return single(list, item.label ? labelled(item.label, list) : list); }
			case 'list': case 'table': return grid(item);
			case 'tabs': return tabs(item);
			case 'boxes': return boxes(item);
			case 'line': return { node: gitPart(document, 'div', 'rb-insp-option-rule'), turn: () => { } };
			case 'link': {
				const { label, page = '' } = item, link = gitPart(document, 'button', 'rb-ir-link', label); link.type = 'button'; link.disabled = !openPage; link.addEventListener('click', () => openPage?.(page));
				const line = gitPart(document, 'div', 'rb-insp-option'); line.append(link); return { node: line, turn: () => { } };
			}
			case 'row': { const node = gitPart(document, 'div', 'rb-insp-option-line'), inner = drawAll(item.children); node.append(...inner.nodes); return { node, turn: inner.turn }; }
			case 'group': {
				const node = gitPart(document, 'div', 'rb-insp-option-group'), body = gitPart(document, 'div', 'rb-insp-option-inner'), inner = drawAll(item.children); node.setAttribute('role', 'group'); node.setAttribute('aria-label', item.label ?? '');
				body.append(...inner.nodes); node.append(gitPart(document, 'div', 'rb-insp-options-title', item.label), body); return { node, turn: inner.turn };
			}
			default: return check(item);
		}
	};
	const { nodes, turn } = drawAll(panel.controls); turn(enabled); return nodes;
}
// END ROCKETBRAIN INSPECTION OPTIONS
