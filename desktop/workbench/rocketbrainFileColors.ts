import { NotificationText } from '../../platform/notification/common/notificationMessage.js';
import { copyFileColors, fileColorBuiltInScopes, fileColorNames } from './rocketbrainSettingsCatalog.js';
import type { FileColorsState } from './rocketbrainSettingsCatalog.js';
// BEGIN ROCKETBRAIN FILE COLORS
// Appearance & Behavior > File Colors and the colors it gives to editor tabs and Project rows, as recorded in IntelliJ IDEA and
// DataGrip 2026.3: orig-idea/settings-file-colors-0286.png, -add-0286.png, -add-colors-0286.png, -color-popup-0286.png,
// -off-0287.png, -custom-0287.png, project-view-colors-tests-0286.png, project-view-library-rows-0287.png, editor-tab-colors-0287.png.

// The name the patched Code OSS tree and tab renderers call with a row or tab (desktop/file-color-rows.cjs). The element holds what
// it shows: data-rocketbrain-item is a tree item's handle, data-rocketbrain-resource an editor's address.
export const fileColorHook = 'rocketbrainFileColors';

interface FileColorPainterContext {
	// The saved state of the current mode; undefined without an open project.
	state(): FileColorsState | undefined;
	// The first scope of each item, in the order of the scopes, or null (src/file-colors.js).
	match(request: { scopeIds: string[]; items: string[] }): Promise<{ matches?: unknown } | undefined>;
	later(run: () => void): void;
}

export const fileColorValue = (color: string): string => color.startsWith('#') ? color : `var(--rb-file-color-${color})`;

export function createFileColorPainter(ctx: FileColorPainterContext) {
	// A hidden view takes its rows out of the page and puts the same ones back, so a row is kept until it is gone for good.
	const drawn = new WeakSet<HTMLElement>(), elements = new Set<WeakRef<HTMLElement>>();
	const each = (run: (element: HTMLElement) => void) => {
		for (const held of elements) { const element = held.deref(); if (element) run(element); else elements.delete(held); }
	};
	const known = new Map<string, string | null>(), waiting = new Set<string>();
	let generation = 0, scheduled = false, disposed = false;
	const itemOf = (element: HTMLElement) => element.dataset.rocketbrainResource || element.dataset.rocketbrainItem?.replace(/^1\//u, '') || '';
	const clear = (element: HTMLElement) => {
		if (element.dataset.rbFileColor === undefined) return;
		delete element.dataset.rbFileColor; element.style.removeProperty('--rb-file-color');
	};
	const paint = (element: HTMLElement, state: FileColorsState | undefined) => {
		const item = itemOf(element), tab = element.dataset.rocketbrainResource !== undefined;
		if (!item || !state?.enabled || !(tab ? state.editorTabs : state.projectView) || !state.associations.length) { clear(element); return; }
		const scope = known.get(item);
		if (scope === undefined) {
			// A row taken over by another item drops the color; a row that still shows the same item keeps it until the answer comes.
			if (element.dataset.rbFileColor !== item) clear(element);
			waiting.add(item); schedule();
			return;
		}
		const color = state.associations.find(association => association.scopeId === scope)?.color;
		if (!color) { clear(element); return; }
		element.dataset.rbFileColor = item; element.style.setProperty('--rb-file-color', fileColorValue(color));
	};
	const schedule = () => {
		if (scheduled || disposed) return;
		scheduled = true;
		ctx.later(() => { scheduled = false; void ask(); });
	};
	const ask = async () => {
		const state = ctx.state(), asked = generation, items = [...waiting].slice(0, 500);
		if (disposed || !items.length || !state) { waiting.clear(); return; }
		for (const item of items) waiting.delete(item);
		const scopeIds = [...new Set(state.associations.map(association => association.scopeId))];
		let matches: unknown;
		// The extension may not be running yet; it announces itself through its context key, and refresh asks again.
		try { matches = (await ctx.match({ scopeIds, items }))?.matches; } catch { return; }
		if (disposed || asked !== generation || !Array.isArray(matches) || matches.length !== items.length) return;
		const answers: unknown[] = matches;
		items.forEach((item, index) => { const scope = answers[index]; known.set(item, typeof scope === 'string' ? scope : null); });
		const answered = new Set(items);
		each(element => { if (answered.has(itemOf(element))) paint(element, state); });
		if (waiting.size) schedule();
	};
	return {
		show(element: HTMLElement): void {
			if (disposed) return;
			if (!drawn.has(element)) { drawn.add(element); elements.add(new WeakRef(element)); }
			paint(element, ctx.state());
		},
		// The state, the mode, the scopes or the files changed: ask again for what is on screen.
		refresh(): void {
			if (disposed) return;
			generation++; known.clear(); waiting.clear();
			const state = ctx.state();
			each(element => paint(element, state));
		},
		dispose(): void { disposed = true; each(clear); elements.clear(); known.clear(); waiting.clear(); },
	};
}

interface FileColorsPageContext {
	content: HTMLElement;
	mode(): 'java' | 'database';
	saved(): FileColorsState;
	available(): boolean;
	scopes(): { id: string; name: string }[];
	changed(): void; rerender(): void;
	canManageScopes: boolean; manageScopes(): void;
}

export function createFileColorsPage(host: any, ctx: FileColorsPageContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => host.element(tag, className);
	const page = {
		draft: undefined as FileColorsState | undefined,
		selected: -1,
		// The scope whose colors are open under Add: undefined without the list, null with the list alone.
		adding: undefined as string | null | undefined,
		reset(): void { page.draft = undefined; page.selected = -1; page.adding = undefined; },
		render: (): void => render(),
	};
	const stage = (change: (next: FileColorsState) => void) => {
		const next = copyFileColors(page.draft ?? ctx.saved());
		change(next); page.draft = next; ctx.changed();
	};
	// Custom opens the color picker; a picker closed without a color changes nothing.
	const chooseCustom = (parent: HTMLElement, current: string, run: (color: string) => void) => {
		const picker = element('input', 'rb-file-color-picker'); picker.type = 'color'; picker.tabIndex = -1;
		picker.setAttribute('aria-label', 'Choose scope color'); picker.value = /^#[0-9a-f]{6}$/u.test(current) ? current : '#ffffff';
		picker.addEventListener('change', () => { if (/^#[0-9a-fA-F]{6}$/u.test(picker.value)) run(picker.value.toLowerCase()); });
		parent.append(picker); picker.click();
	};
	const scopeRows = () => [
		...fileColorBuiltInScopes.filter(scope => !scope.mode || scope.mode === ctx.mode()),
		...ctx.scopes().map(scope => ({ id: scope.id, label: scope.name, icon: 'target', indent: false })),
	];
	const scopeName = (id: string) => fileColorBuiltInScopes.find(scope => scope.id === id)?.label ?? ctx.scopes().find(scope => scope.id === id)?.name ?? id;
	const render = (): void => {
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Appearance & Behavior › File Colors';
		ctx.content.append(heading);
		const available = ctx.available(), state = page.draft ?? ctx.saved();
		const line = element('div', 'rb-settings-line');
		for (const [key, label] of [['enabled', 'Enable file colors'], ['editorTabs', 'Use in editor tabs'], ['projectView', 'Use in project view']] as const) {
			const row = element('label', 'rb-settings-field'); row.dataset.kind = 'checkbox';
			const name = element('span', 'rb-settings-field-name'); name.textContent = label;
			const input = element('input', 'rb-settings-input'); input.type = 'checkbox'; input.setAttribute('aria-label', label);
			input.checked = state[key]; input.disabled = !available || key !== 'enabled' && !state.enabled;
			input.addEventListener('change', () => stage(next => { next[key] = input.checked; }));
			row.append(name, input); line.append(row);
		}
		ctx.content.append(line);
		const selected = page.selected < state.associations.length ? page.selected : -1;
		const table = element('div', 'rb-file-colors-table');
		const toolbar = element('div', 'rb-file-colors-toolbar'); toolbar.setAttribute('role', 'toolbar');
		const tool = (label: string, icon: string, enabled: boolean, run: () => void) => {
			const button = element('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button';
			button.title = label; button.setAttribute('aria-label', label); button.disabled = !enabled;
			button.addEventListener('click', run); toolbar.append(button);
			return button;
		};
		const add = tool('Add', 'add', available && state.associations.length < 64, () => {
			page.adding = page.adding === undefined ? null : undefined; ctx.rerender();
		});
		add.setAttribute('aria-haspopup', 'menu');
		tool('Remove', 'remove', available && selected >= 0, () => stage(next => {
			next.associations.splice(selected, 1); page.selected = Math.min(selected, next.associations.length - 1);
		}));
		const move = (from: number, to: number) => stage(next => {
			[next.associations[to], next.associations[from]] = [next.associations[from], next.associations[to]]; page.selected = to;
		});
		tool('Up', 'arrow-up', available && selected > 0, () => move(selected, selected - 1));
		tool('Down', 'arrow-down', available && selected >= 0 && selected < state.associations.length - 1, () => move(selected, selected + 1));
		table.append(toolbar);
		let focusTarget: HTMLElement | undefined;
		if (page.adding !== undefined && !add.disabled) focusTarget = renderAdd(table, add);
		else page.adding = undefined;
		const grid = element('div', 'rb-file-colors-grid'); grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', 'File colors');
		const header = element('div', 'rb-file-colors-header'); header.setAttribute('role', 'row');
		for (const label of ['Scope', 'Color', 'Share through VCS']) {
			const cell = element('span', ''); cell.setAttribute('role', 'columnheader'); cell.textContent = label;
			if (label === 'Share through VCS') {
				const help = element('span', 'rb-settings-help codicon codicon-question'); help.setAttribute('aria-hidden', 'true'); cell.append(help);
			}
			header.append(cell);
		}
		const list = element('div', 'rb-file-colors-list');
		for (const [index, association] of state.associations.entries()) {
			const row = element('div', 'rb-file-color-row'); row.setAttribute('role', 'row');
			row.setAttribute('aria-selected', String(index === selected)); row.classList.toggle('rb-file-color-row-selected', index === selected);
			const name = element('span', 'rb-settings-field-name'); name.setAttribute('role', 'gridcell');
			name.textContent = scopeName(association.scopeId); row.setAttribute('aria-label', name.textContent);
			const colorCell = element('span', 'rb-file-color-cell'); colorCell.setAttribute('role', 'gridcell');
			const color = element('select', 'rb-file-color-select'); color.setAttribute('aria-label', `Color for ${name.textContent}`);
			for (const choice of [...fileColorNames, { id: 'custom', label: 'Custom' }]) {
				const option = element('option', ''); option.value = choice.id; option.textContent = choice.label;
				if (choice.id !== 'custom') option.style.backgroundColor = fileColorValue(choice.id);
				color.append(option);
			}
			const shown = association.color.startsWith('#') ? 'custom' : association.color;
			color.value = shown; color.disabled = !available; color.style.backgroundColor = fileColorValue(association.color);
			const setColor = (value: string) => { page.selected = index; stage(next => { next.associations[index].color = value; }); };
			color.addEventListener('change', () => {
				if (color.value !== 'custom') { setColor(color.value); return; }
				color.value = shown; chooseCustom(colorCell, association.color, setColor);
			});
			colorCell.append(color);
			const share = element('input', 'rb-settings-input'); share.type = 'checkbox'; share.disabled = true;
			share.setAttribute('aria-label', `Share ${name.textContent} through VCS`);
			const shareCell = element('span', ''); shareCell.append(share);
			row.append(name, colorCell, shareCell);
			// A row is selected by its scope cell; the color box keeps its own click.
			name.addEventListener('click', () => { if (page.selected !== index) { page.selected = index; ctx.rerender(); } });
			list.append(row);
		}
		grid.append(header, list); table.append(grid); ctx.content.append(table);
		focusTarget?.focus();
		const order = element('p', 'rb-file-colors-hint');
		order.textContent = 'A file can be in more than one scope. When two scopes give it a color, the scope higher in the list decides.';
		const manage = element('button', 'rb-clone-link rb-file-colors-manage'); manage.type = 'button'; manage.textContent = 'Manage scopes…';
		manage.disabled = !ctx.canManageScopes; manage.addEventListener('click', () => ctx.manageScopes());
		ctx.content.append(order, manage);
	};
	// Add lists the scopes, each with its colors beside it; choosing a color adds the row. A scope can be added more than once.
	const renderAdd = (table: HTMLElement, add: HTMLElement): HTMLElement | undefined => {
		add.setAttribute('aria-expanded', 'true');
		const rows = scopeRows(), open = page.adding ?? undefined;
		const close = () => { page.adding = undefined; ctx.rerender(); };
		const keys = (menu: HTMLElement, items: HTMLButtonElement[], left: () => void, right?: (index: number) => void) =>
			menu.addEventListener('keydown', event => {
				const at = items.indexOf(event.target as HTMLButtonElement);
				const to = event.key === 'ArrowDown' ? (at + 1) % items.length : event.key === 'ArrowUp' ? (at - 1 + items.length) % items.length
					: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : -1;
				if (to >= 0) items[to].focus();
				else if (event.key === 'Escape' || event.key === 'ArrowLeft' && !right) left();
				else if (event.key === 'ArrowRight' && right && at >= 0) right(at);
				else return;
				event.preventDefault(); event.stopPropagation();
			});
		const menu = element('div', 'rb-file-colors-add-menu'); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Scopes');
		const items = rows.map(scope => {
			const item = element('button', 'rb-file-colors-add-item'); item.type = 'button'; item.setAttribute('role', 'menuitem');
			item.setAttribute('aria-haspopup', 'menu'); item.setAttribute('aria-expanded', String(scope.id === open)); item.setAttribute('aria-label', scope.label);
			if (scope.indent) item.classList.add('rb-file-colors-add-indent');
			const icon = element('span', `codicon codicon-${scope.icon}`); icon.setAttribute('aria-hidden', 'true');
			const name = element('span', 'rb-file-colors-add-name'); name.textContent = scope.label;
			const arrow = element('span', 'codicon codicon-chevron-right'); arrow.setAttribute('aria-hidden', 'true');
			item.append(icon, name, arrow);
			item.addEventListener('click', () => { page.adding = scope.id; ctx.rerender(); });
			menu.append(item);
			return item;
		});
		keys(menu, items, close, index => { page.adding = rows[index].id; ctx.rerender(); });
		table.append(menu);
		const at = rows.findIndex(scope => scope.id === open);
		if (at < 0) return items[0];
		const colors = element('div', 'rb-file-colors-add-menu rb-file-colors-add-colors'); colors.setAttribute('role', 'menu');
		colors.setAttribute('aria-label', 'Colors'); colors.style.top = `${28 + at * 24}px`;
		const addRow = (color: string) => {
			page.adding = undefined;
			stage(next => { next.associations.push({ scopeId: rows[at].id, color }); page.selected = next.associations.length - 1; });
		};
		const choices = [...fileColorNames, { id: 'custom', label: 'Custom' }].map(choice => {
			const item = element('button', 'rb-file-colors-add-item'); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.textContent = choice.label;
			item.addEventListener('click', () => { if (choice.id === 'custom') chooseCustom(colors, '', addRow); else addRow(choice.id); });
			colors.append(item);
			return item;
		});
		keys(colors, choices, () => { page.adding = null; ctx.rerender(); });
		table.append(colors);
		return choices[0];
	};
	return page;
}

// The colors Set Color gives a data source, as recorded in DataGrip 2026.3 (_local/qa-0351/observed.md;
// docs/desktop-03510-data-source-colors.md): the row of the data source and every row below it in Database Explorer, the tabs of its
// consoles and the toolbar of a console. Database › Database Explorer › Colors says where they are shown. The extension sends which
// row and which console belongs to which data source (src/db/connection-profiles-vscode.js); the patched tree and tab renderers hand
// over their elements (desktop/file-color-rows.cjs).

export const dataSourceColorsCommand = 'rocketbrain.desktop.dataSourceColors';
// The state of the data source rows (docs/desktop-04980-data-sources.md): { '1/<row id>': 'busy' | 'connected' | 'open' }. 'busy': a turning mark in
// place of the icon. 'connected': the green dot of a console or a data tab that holds a connection. 'open': only Database Explorer itself is
// connected, which shows no mark. A row without a word has no connection. ' locked' behind it, or 'locked' alone: the options of the source say read-only.
export const dataSourceStatesCommand = 'rocketbrain.desktop.dataSourceStates';
export const dataSourceColorsView = 'rocketbrain.databases';
export const attachedFileColorsView = 'rocketbrain.dbFiles';
export const dataSourceColorNames = ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'purple', 'gray'] as const;
// The boxes of Database › Database Explorer › Colors.
export const dataSourceColorSettings = {
	show: 'rocketbrain.database.colors.show',
	explorer: 'rocketbrain.database.colors.databaseExplorer',
	tabs: 'rocketbrain.database.colors.editorTabs',
	toolbars: 'rocketbrain.database.colors.editorToolbars',
} as const;

export interface DataSourceColorsMessage {
	// The color of each data source that has one: a name or 'hue:<degrees>'.
	colors: Record<string, string>;
	// The tree handle of each data source row, and the address of each open console, with the data source they belong to.
	rows: Record<string, string>;
	resources: Record<string, string>;
	// The tree handle of each folder row with its color, 'none' when it has none. A folder shows its color in its icon only.
	folders?: Record<string, string>;
	// The tree handle of each row below a data source with a color of its own ('none' for No Color). The rows below it take it too.
	objects?: Record<string, string>;
	// The handle of the Files window row of each SQL file attached to a data source, with that data source.
	files?: Record<string, string>;
	// The tree handle of each data source row with what Move offers there: u (Up), d (Down) and f (To Top Level, in a folder).
	moves?: Record<string, string>;
}

interface DataSourceColorContext {
	setting(key: string): unknown;
}

// A named color is a variable of the theme; a hue is mixed with the theme's own lightness.
// The color of a folder icon: the same names and hues, stronger, as the icon of a colored folder is in the original.
export const dataSourceFolderColorValue = (color: string): string | undefined => {
	if ((dataSourceColorNames as readonly string[]).includes(color)) return `var(--rb-folder-color-${color})`;
	const hue = /^hue:(\d{1,3})$/u.exec(color);
	return hue && Number(hue[1]) <= 360 ? `hsl(${Number(hue[1])} 60% 62%)` : undefined;
};
export const dataSourceColorValue = (color: string): string | undefined => {
	if ((dataSourceColorNames as readonly string[]).includes(color)) return `var(--rb-source-color-${color})`;
	const hue = /^hue:(\d{1,3})$/u.exec(color);
	return hue && Number(hue[1]) <= 360 ? `hsl(${Number(hue[1])} var(--rb-source-hue-saturation) var(--rb-source-hue-lightness))` : undefined;
};

const readMessage = (value: unknown): DataSourceColorsMessage | undefined => {
	if (!value || typeof value !== 'object') return undefined;
	const record = (part: unknown): Record<string, string> => {
		const out: Record<string, string> = {};
		if (part && typeof part === 'object') for (const [key, item] of Object.entries(part).slice(0, 5000)) if (typeof item === 'string') out[key] = item;
		return out;
	};
	const message = value as Record<string, unknown>;
	return { colors: record(message.colors), rows: record(message.rows), resources: record(message.resources), folders: record(message.folders), moves: record(message.moves),
		objects: record(message.objects), files: record(message.files) };
};

// The balloon of a data source that could not be connected or read: its name in bold and below it what the driver said. A notification of Code OSS
// has no title, so the name is a link of its own, which rocketbrainWorkbench.css shows as one and which cannot be pressed.
export const sourceBalloonCommand = 'rocketbrain.desktop.sourceBalloon', balloonTitleLink = 'command:rocketbrain.desktop.balloonTitle';
export const sourceBalloon = (value: unknown): NotificationText | undefined => {
	const { title, text } = (value ?? {}) as { title?: unknown; text?: unknown };
	return typeof title === 'string' && title && typeof text === 'string' && text
		? NotificationText.concat(NotificationText.link(title.slice(0, 200), balloonTitleLink, title.slice(0, 200)), ` ${text.slice(0, 1000)}`) : undefined;
};

export function createDataSourceColorPainter(ctx: DataSourceColorContext) {
	let message: DataSourceColorsMessage = { colors: {}, rows: {}, resources: {} }, states: Record<string, string> = {};
	// The parent of each row the tree has drawn: a row below a data source finds its data source through them.
	const parents = new Map<string, string>();
	const rows = new Set<WeakRef<HTMLElement>>(), seen = new WeakSet<HTMLElement>();
	let toolbar: { row: HTMLElement; resource: string | undefined } | undefined;
	const on = (key: string) => ctx.setting(dataSourceColorSettings.show) !== false && ctx.setting(key) !== false;
	const keep = (element: HTMLElement) => { if (!seen.has(element)) { seen.add(element); rows.add(new WeakRef(element)); } };
	const each = (run: (element: HTMLElement) => void) => {
		// A hidden view takes its rows out of the page and puts the same ones back, so a row is kept until it is gone for good.
		for (const held of rows) { const element = held.deref(); if (element) run(element); else rows.delete(held); }
	};
	// `owner` is the data source the color is of, or 'row' for the color of a row below one.
	const paintColor = (element: HTMLElement, owner: string | undefined, color: string | undefined, shown: boolean) => {
		const value = shown && owner && color ? dataSourceColorValue(color) : undefined;
		if (value) { element.dataset.rbSourceColor = owner; element.style.setProperty('--rb-source-color', value); }
		else if (element.dataset.rbSourceColor !== undefined) { delete element.dataset.rbSourceColor; element.style.removeProperty('--rb-source-color'); }
	};
	const paint = (element: HTMLElement, source: string | undefined, shown: boolean) => paintColor(element, source, source ? message.colors[source] ?? '' : undefined, shown);
	// The data source a tree row belongs to: its own, or the one of the nearest row above it that is a data source.
	const sourceOfHandle = (handle: string | undefined): string | undefined => {
		for (let step = 0, at = handle; at && step < 64; step++, at = parents.get(at)) if (message.rows[at]) return message.rows[at];
		return undefined;
	};
	// The color a tree row shows: the one of the nearest row, itself first, that has one of its own, up to its data source
	// (docs/desktop-04230-row-colors.md).
	const colorOfHandle = (handle: string | undefined): { owner: string; color: string } | undefined => {
		for (let step = 0, at = handle; at && step < 64; step++, at = parents.get(at)) {
			const own = message.objects?.[at];
			if (own !== undefined) return sourceOfHandle(at) !== undefined ? { owner: 'row', color: own } : undefined;
			if (message.rows[at]) return { owner: message.rows[at], color: message.colors[message.rows[at]] ?? '' };
		}
		return undefined;
	};
	const paintFolder = (element: HTMLElement) => {
		const color = on(dataSourceColorSettings.explorer) ? dataSourceFolderColorValue(message.folders?.[element.dataset.rocketbrainItem ?? ''] ?? '') : undefined;
		if (color) { element.dataset.rbFolderColor = ''; element.style.setProperty('--rb-folder-color', color); }
		else if (element.dataset.rbFolderColor !== undefined) { delete element.dataset.rbFolderColor; element.style.removeProperty('--rb-folder-color'); }
	};
	const paintState = (element: HTMLElement) => {
		const words = (states[element.dataset.rocketbrainItem ?? ''] ?? '').split(' '), state = words[0] === 'locked' ? '' : words[0];
		if (state) element.dataset.rbSourceState = state; else delete element.dataset.rbSourceState;
		if (words.includes('locked')) element.dataset.rbSourceLocked = ''; else delete element.dataset.rbSourceLocked;
	};
	const paintRow = (element: HTMLElement) => {
		const found = colorOfHandle(element.dataset.rocketbrainItem);
		paintColor(element, found?.owner, found?.color, on(dataSourceColorSettings.explorer)); paintFolder(element); paintState(element);
	};
	const paintTab = (element: HTMLElement) => paint(element, message.resources[element.dataset.rocketbrainResource ?? ''], on(dataSourceColorSettings.tabs));
	// A row of the Files window of an SQL file attached to a data source: its color, where its tab shows it
	// (docs/desktop-04240-attached-file-colors.md).
	const paintFileRow = (element: HTMLElement) => paint(element, message.files?.[element.dataset.rocketbrainItem ?? ''], on(dataSourceColorSettings.tabs));
	const isFileRow = (element: HTMLElement) => element.dataset.rocketbrainView === attachedFileColorsView;
	const paintToolbar = () => { if (toolbar) paint(toolbar.row, message.resources[toolbar.resource ?? ''], on(dataSourceColorSettings.toolbars)); };
	return {
		// A Database Explorer row or an editor tab the renderers drew.
		row(element: HTMLElement): void {
			if (isFileRow(element)) { keep(element); paintFileRow(element); return; }
			const handle = element.dataset.rocketbrainItem, parent = element.dataset.rocketbrainParent;
			if (handle) { if (parent) parents.set(handle, parent); else parents.delete(handle); }
			keep(element); paintRow(element);
		},
		tab(element: HTMLElement): void { keep(element); paintTab(element); },
		// The row the console toolbar stands in, or none when the editor has no console toolbar.
		toolbar(row: HTMLElement | undefined, resource: string | undefined): void {
			if (toolbar && toolbar.row !== row) paint(toolbar.row, undefined, false);
			toolbar = row ? { row, resource } : undefined;
			paintToolbar();
		},
		update(value: unknown): void {
			const next = readMessage(value); if (!next) return;
			message = next; this.refresh();
		},
		states(value: unknown): void {
			if (!value || typeof value !== 'object') return;
			states = Object.fromEntries(Object.entries(value).filter(([, state]) => /^(?:(?:busy|connected|open)(?: locked)?|locked)$/u.test(String(state))));
			each(element => { if (element.dataset.rocketbrainView === dataSourceColorsView) paintState(element); });
		},
		refresh(): void {
			each(element => element.dataset.rocketbrainResource !== undefined ? paintTab(element) : isFileRow(element) ? paintFileRow(element) : paintRow(element));
			paintToolbar();
		},
		// The color of the data source of a tree row, for the (Current) mark of Set Color.
		colorOfRow(handle: string | undefined): string {
			if (handle && message.folders?.[handle]) return message.folders[handle];
			const source = sourceOfHandle(handle); return source && message.colors[source] || 'none';
		},
		// A data source row or a folder row: the rows with Set Color.
		isSourceRow(handle: string | undefined): boolean { return Boolean(handle && (message.rows[handle] || message.folders?.[handle])); },
		// The color a row below a data source has of its own, 'auto' when it has none; undefined for another row.
		ownColorOfRow(handle: string | undefined): string | undefined {
			if (!handle || message.rows[handle] || message.folders?.[handle] || sourceOfHandle(parents.get(handle)) === undefined) return undefined;
			return message.objects?.[handle] ?? 'auto';
		},
		// What Move offers on a data source row, and whether Deactivate has something to end there; undefined for another row.
		movesOfRow(handle: string | undefined): { up: boolean; down: boolean; inFolder: boolean; connected: boolean } | undefined {
			const flags = handle !== undefined ? message.moves?.[handle] : undefined;
			return flags === undefined ? undefined : { up: flags.includes('u'), down: flags.includes('d'), inFolder: flags.includes('f'), connected: handle! in states };
		},
		dispose(): void {
			each(element => { paint(element, undefined, false); delete element.dataset.rbSourceState; delete element.dataset.rbSourceLocked; delete element.dataset.rbFolderColor; element.style.removeProperty('--rb-folder-color'); }); rows.clear(); parents.clear();
			if (toolbar) paint(toolbar.row, undefined, false); toolbar = undefined;
		},
	};
}
// END ROCKETBRAIN FILE COLORS
