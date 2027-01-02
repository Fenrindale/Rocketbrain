import { colorSchemeEffects } from './rocketbrainColorSchemeData.js';
import { findSplitter } from './rocketbrainFindWindow.js';
import type { FindHost, FindPreviewPlace } from './rocketbrainFindWindow.js';
import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN TODO PATTERN
// Add and Edit Pattern and Add and Edit Filter of Editor > TODO, over the Settings dialog, and what may stand in rocketbrain.database.todoPatterns
// and .todoFilters. Edit Pattern is that of IntelliJ IDEA and DataGrip 2026.3 (290 wide): under Use color scheme TODO default colors a pattern
// has a look of its own, which the editor and the TODO window draw (src/db/todo-model.js lookStyle).
export interface TodoLook { bold: boolean; italic: boolean; foreground?: string; background?: string; mark?: string; effect?: string; effectType: string }
export interface TodoPatternSetting { id: string; pattern: string; icon: string; caseSensitive: boolean; look?: TodoLook }
export interface TodoFilterSetting { name: string; patterns: string[] }
export interface TodoSettingsDraft { patterns: TodoPatternSetting[]; filters: TodoFilterSetting[] }
const todoIcons = ['tasklist', 'warning', 'info', 'question', 'star'], todoHex = /^#[0-9a-f]{6}$/iu;
const todoLookColors = [['foreground', 'Foreground'], ['background', 'Background'], ['mark', 'Error stripe mark'], ['effect', 'Effects']] as const;
function readTodoLook(value: unknown): TodoLook | undefined {
	const look = value as Partial<TodoLook> | undefined; if (!look || typeof look !== 'object') return undefined;
	const colors = todoLookColors.flatMap(([name]) => { const color = look[name]; return typeof color === 'string' && todoHex.test(color) ? [[name, color]] : []; });
	return { bold: look.bold === true, italic: look.italic === true, ...Object.fromEntries(colors), effectType: colorSchemeEffects.includes(look.effectType ?? '') ? look.effectType! : 'Bordered' };
}
export function readTodoSettings(read: (key: string) => unknown): TodoSettingsDraft {
	const patterns = read('rocketbrain.database.todoPatterns') as TodoPatternSetting[], filters = read('rocketbrain.database.todoFilters') as TodoFilterSetting[];
	return {
		patterns: Array.isArray(patterns) ? patterns.filter(row => row && typeof row.id === 'string' && typeof row.pattern === 'string' && typeof row.caseSensitive === 'boolean' && typeof row.icon === 'string')
			.map(row => { const look = readTodoLook(row.look); return { id: row.id, pattern: row.pattern, icon: row.icon, caseSensitive: row.caseSensitive, ...look ? { look } : {} }; })
			: [{ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false }, { id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false }],
		filters: Array.isArray(filters) ? filters.filter(row => row && typeof row.name === 'string' && Array.isArray(row.patterns)).map(row => ({ name: row.name, patterns: [...row.patterns] })) : [],
	};
}
// The bounded part of regular expressions that src/db/todo-model.js reads.
function validTodoPattern(value: string): boolean {
	if (!value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/u.test(value) || /[()|{}]/u.test(value) || /\\[1-9]/u.test(value)) return false;
	const leading = value.endsWith('.*') ? value.slice(0, -2) : value;
	if ((leading.match(/[+*?]/gu) || []).length > 1) return false;
	try { new RegExp(value); return true; } catch { return false; }
}
export function todoProblem(state: TodoSettingsDraft): string | undefined {
	if (state.patterns.length > 64 || state.filters.length > 32) return 'Too many TODO patterns or filters.';
	const ids = new Set<string>();
	for (const row of state.patterns) {
		if (!/^[A-Za-z0-9_-]{1,64}$/u.test(row.id) || ids.has(row.id) || !validTodoPattern(row.pattern) || !todoIcons.includes(row.icon)) return 'A TODO pattern is invalid.';
		ids.add(row.id);
	}
	const names = new Set<string>();
	for (const row of state.filters) {
		const name = row.name.trim().toLocaleLowerCase();
		if (!name || row.name.length > 80 || names.has(name) || !row.patterns.length || new Set(row.patterns).size !== row.patterns.length || row.patterns.some(id => !ids.has(id))) return 'A TODO filter is invalid or names an unavailable pattern.';
		names.add(name);
	}
	return undefined;
}

interface TodoEditorHost { root: HTMLElement; element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] }
/** Opens the window for a row, or for a new one with -1. `save` gets the row; `closed` is called however the window ends. Returns what closes it. */
export function showTodoEditor(host: TodoEditorHost, state: TodoSettingsDraft, asked: { kind: 'pattern' | 'filter'; index: number }, save: (row: { pattern?: TodoPatternSetting; filter?: TodoFilterSetting }) => void, closed: () => void): () => void {
	const { kind, index } = asked, isEdit = index >= 0, backdrop = host.element('div', 'rb-clone-backdrop rb-todo-child-backdrop'), child = host.element('div', `rb-clone-dialog rb-todo-child-dialog${kind === 'pattern' ? ' rb-todo-pattern-dialog' : ''}`);
	const title = host.element('h3', 'rb-settings-heading'); title.textContent = `${isEdit ? 'Edit' : 'Add'} ${kind === 'pattern' ? 'Pattern' : 'Filter'}`;
	child.setAttribute('role', 'dialog'); child.setAttribute('aria-modal', 'true'); child.setAttribute('aria-label', title.textContent); child.append(title);
	const named = <T extends HTMLElement>(control: T, label: string): T => { control.setAttribute('aria-label', label); return control; };
	const field = <T extends HTMLElement>(label: string, control: T): T => { const row = host.element('label', 'rb-settings-field'), caption = host.element('span', 'rb-settings-field-name'); caption.textContent = `${label}:`; row.append(caption, named(control, label)); child.append(row); return control; };
	const written = (value: string) => { const input = host.element('input', 'rb-settings-input'); input.type = 'text'; input.value = value; return input; };
	const choice = (label: string, isChecked: boolean, className = '') => { const row = host.element('label', `rb-todo-choice${className}`), box = host.element('input', ''), caption = host.element('span', ''); box.type = 'checkbox'; box.checked = isChecked; caption.textContent = label; row.append(named(box, label), caption); return { row, box }; };
	const list = (className: string, values: readonly string[], value: string) => { const select = host.element('select', className); for (const item of values) { const option = host.element('option', ''); option.value = item; option.textContent = item; select.append(option); } select.value = value; return select; };
	let first: HTMLInputElement, read: () => Parameters<typeof save>[0] | string;
	if (kind === 'pattern') {
		const row = isEdit ? state.patterns[index] : undefined, pattern = first = field('Pattern', written(row?.pattern ?? '')), icon = field('Icon', list('rb-clone-select', todoIcons, row?.icon ?? 'tasklist'));
		const cased = choice('Case sensitive', row?.caseSensitive === true), usual = choice('Use color scheme TODO default colors', !row?.look);
		// A look of its own begins with that of the color scheme.
		const theme = host.root.ownerDocument?.defaultView?.getComputedStyle?.(host.root), ofTheme = (name: string, other: string) => { const color = theme?.getPropertyValue?.(`--vscode-rocketbrain-${name}`)?.trim() ?? ''; return todoHex.test(color) ? color : other; };
		const look: TodoLook = row?.look ?? { bold: false, italic: true, foreground: ofTheme('todoForeground', '#8bb33d'), mark: ofTheme('todoMark', '#73ad2b'), effectType: 'Bordered' };
		const bold = choice('Bold', look.bold), italic = choice('Italic', look.italic), fonts = host.element('div', 'rb-todo-fonts'); fonts.append(bold.row, italic.row);
		const colors = todoLookColors.map(([name, label]) => {
			const line = host.element('div', 'rb-todo-color'), { row: caption, box } = choice(label, !!look[name]), color = named(host.element('input', 'rb-todo-swatch'), `${label} color`); color.type = 'color'; color.value = look[name] ?? '#808080';
			line.append(caption, color); return { name, line, box, color };
		});
		const effect = named(list('rb-clone-select rb-todo-effect', colorSchemeEffects, look.effectType), 'Effect type');
		child.append(cased.row, usual.row, fonts, ...colors.map(item => item.line), effect);
		const refresh = () => {
			const isUsual = usual.box.checked; for (const box of [bold.box, italic.box, ...colors.map(item => item.box)]) box.disabled = isUsual;
			for (const item of colors) item.color.disabled = isUsual || !item.box.checked; effect.disabled = isUsual || !colors[3].box.checked;
		};
		for (const box of [usual.box, ...colors.map(item => item.box)]) box.addEventListener('change', refresh); refresh();
		read = () => {
			const expression = pattern.value.trim(); if (!validTodoPattern(expression)) return 'Enter a valid bounded regular expression.';
			const own = usual.box.checked ? undefined : { bold: bold.box.checked, italic: italic.box.checked, ...Object.fromEntries(colors.filter(item => item.box.checked).map(item => [item.name, item.color.value])), effectType: effect.value };
			return { pattern: { id: row?.id ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, pattern: expression, icon: icon.value, caseSensitive: cased.box.checked, ...own ? { look: own } : {} } };
		};
	} else {
		const row = isEdit ? state.filters[index] : undefined, name = first = field('Name', written(row?.name ?? '')), chosen = new Set(row?.patterns), choices = named(host.element('div', 'rb-todo-pattern-choices'), 'Patterns');
		for (const pattern of state.patterns) { const item = choice(pattern.pattern, chosen.has(pattern.id)); item.box.addEventListener('change', () => { if (item.box.checked) chosen.add(pattern.id); else chosen.delete(pattern.id); }); choices.append(item.row); }
		child.append(choices);
		read = () => {
			const text = name.value.trim(), isTaken = state.filters.some((other, at) => at !== index && other.name.toLocaleLowerCase() === text.toLocaleLowerCase());
			return !text || text.length > 80 || !chosen.size || isTaken ? 'Enter a unique name and select at least one pattern.' : { filter: { name: text, patterns: [...chosen] } };
		};
	}
	const status = host.element('div', 'rb-settings-status'), actions = host.element('div', 'rb-clone-actions'); status.setAttribute('role', 'status');
	const press = (label: string, className: string, run: () => void) => { const button = host.element('button', className); button.type = 'button'; button.textContent = label; button.addEventListener('click', run); return button; };
	const close = () => { backdrop.remove(); closed(); };
	const cancel = press('Cancel', 'rb-clone-button', close), accept = press('OK', 'rb-clone-button rb-clone-primary', () => { const told = read(); if (typeof told === 'string') { status.textContent = told; return; } close(); save(told); });
	actions.append(accept, cancel); child.append(status, actions); backdrop.append(child); host.root.append(backdrop);
	backdrop.addEventListener('keydown', event => {
		if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
		else if (event.key === 'Enter' && event.target !== cancel && (event.target as HTMLElement | null)?.tagName !== 'SELECT') { event.preventDefault(); event.stopPropagation(); accept.click(); }
	});
	first.focus(); return close;
}

// Preview Source of the TODO window: an editor with the file of the chosen item (docs/desktop-06020-tool-windows-apart.md). The list is a page of the
// extension, which Code OSS lays over an element of the window (webviewViewPane.ts). That element gives a part of its width to the editor.
export interface TodoPane { element?: HTMLElement; _container?: HTMLElement; layoutWebview?(): void }
export interface TodoPreviewHost {
	view(): TodoPane | undefined;
	command(id: string, run: (request?: unknown) => unknown): { dispose(): void };
	read(key: string): string | null;
	write(key: string, value: string): void;
	preview(box: HTMLElement): ReturnType<FindHost['preview']>;
}
const todoShareKey = 'rocketbrain.todo.previewShare.v1';
/** The command takes the place of an item, null when nothing with a place is chosen, and false without the preview. It tells whether the editor is there. */
export function connectTodoPreview(host: TodoPreviewHost): { dispose(): void } {
	const kept = Number(host.read(todoShareKey)); let share = kept >= 0.12 && kept <= 0.88 ? kept : 0.5, shown = '';
	let at: { pane: TodoPane; body: HTMLElement; list: HTMLElement; line: HTMLElement; box: HTMLElement; none: HTMLElement; editor: ReturnType<FindHost['preview']> } | undefined;
	const size = () => { if (at) { at.list.style.flexBasis = `${share * 100}%`; at.box.style.flexBasis = `${(1 - share) * 100}%`; at.pane.layoutWebview?.(); } };
	const close = () => {
		if (!at) return; const { pane, body, list, line, box, editor } = at; at = undefined; shown = ''; editor.dispose();
		for (const part of [list, line, box]) part.remove(); body.classList.remove('rb-todo-beside'); if (pane._container === list) { pane._container = body; pane.layoutWebview?.(); }
	};
	const open = (pane: TodoPane, body: HTMLElement) => {
		const document = body.ownerDocument, list = gitPart(document, 'div', 'rb-todo-list'), box = gitPart(document, 'div', 'rb-todo-preview'), none = gitPart(document, 'div', 'rb-todo-none', 'Select a TODO item to see its source here.');
		box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Preview Source'); const line = findSplitter(document, true, () => body, next => { share = next; size(); host.write(todoShareKey, String(Math.round(share * 1000) / 1000)); });
		body.classList.add('rb-todo-beside'); body.append(list, line, box); box.append(none); pane._container = list; at = { pane, body, list, line, box, none, editor: host.preview(box) }; size();
	};
	const command = host.command('rocketbrain.desktop.todoPreview', request => {
		if (request === false) { close(); return true; }
		const pane = host.view(), body = at && at.pane === pane ? at.body : pane?._container; if (!pane || !body) return false;
		if (at?.pane !== pane || !at.list.isConnected) { close(); open(pane, body); }
		const { uri, line, column, length } = (request ?? {}) as { uri?: unknown; line?: unknown; column?: unknown; length?: unknown };
		const place: FindPreviewPlace | undefined = typeof uri === 'string' && typeof line === 'number' && typeof column === 'number' ? { uri, line, column, endLine: line, endColumn: column + (typeof length === 'number' ? length : 0) } : undefined;
		// What is typed in the editor moves the items. It keeps its caret meanwhile.
		const key = JSON.stringify(place ?? null), own = at!; if (key === shown || own.box.contains(own.box.ownerDocument.activeElement)) return true;
		shown = key; own.none.hidden = !!place; own.editor.show(place, place ? [place] : []); return true;
	});
	return { dispose() { command.dispose(); close(); } };
}
// END ROCKETBRAIN TODO PATTERN
