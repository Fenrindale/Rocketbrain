import type { MiscRow, MiscSetting } from './rocketbrainDatabaseMiscPages.js';
// BEGIN ROCKETBRAIN RECORDED PAGES
// Settings pages drawn from the recordings of IntelliJ IDEA 2026.3 and DataGrip 2026.3 (orig-idea and orig-dg/sweep-0287, every page of
// both Settings trees; pages-0289 for the parts below the fold). The rows stand where the originals place them in a page as wide as their
// own (w), and say the same except for explanations, which are Rocketbrain's words. A row with a Rocketbrain or Code OSS setting behind
// it shows and changes that setting; the others keep the value the original showed and are disabled.
export interface RecordedPageContext {
	content: HTMLElement; layer(): HTMLElement;
	// The setting as it would be after Apply, with the parts of an object setting nobody changed from its default.
	value(key: string): unknown; stage(key: string, value: unknown): void;
	redraw(): void;
	state: { classRow: number; customBrowser: boolean; listRow?: number };
	// The name of the open folder, or nothing.
	project?: string;
	// The setting as the open project keeps it, for pages that list what belongs to the project.
	projectValue?(key: string): unknown;
}
export interface RecordedPage {
	path: string; mode?: 'java' | 'database'; height: number; rows: (width: number, page: RecordedPageContext) => MiscRow[];
}
// Diagrams and Features Trainer differ between the originals, so a DataGrip page has an id of its own.
export const recordedPageId = (page: RecordedPage): string => `recorded:${page.mode === 'database' ? 'database:' : ''}${page.path}`;
export const mergeSetting = (base: unknown, own: unknown): unknown => {
	const plain = (value: unknown) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
	return plain(base) && plain(own) ? { ...base as object, ...own as object } : own;
};

const showFirstError: MiscSetting = { key: 'rocketbrain.java.build.showFirstError', test: value => value !== false, change: (_, checked) => checked }, notifyBuild: MiscSetting = { key: 'rocketbrain.java.build.notifyOnCompletion', test: value => value !== false, change: (_, checked) => checked };
const showDebugWindow: MiscSetting = { key: 'debug.openDebug', test: value => value !== 'neverOpen', change: (_, checked) => checked ? 'openOnDebugBreak' : 'neverOpen' };
const coverageGathered = (on: string) => ({ key: 'rocketbrain.java.coverage.whenGathered', on });
// Build Tools: when changed build files are loaded without a press of their button (src/java/sync-changes-vscode.js).
const syncsAfter = (on: string) => ({ key: 'rocketbrain.java.build.syncAfterChanges', on });
const syncsAlone: MiscSetting = { key: 'rocketbrain.java.build.syncAfterChanges', redraws: true, test: value => value !== 'never', change: (_, checked) => checked ? 'external' : 'never' };
const focusOnBreakpoint: MiscSetting = { key: 'debug.focusWindowOnBreak' };
// Debugger: what the Debug window and the editor do (rocketbrainDebugConnect.ts, desktop/debug-value-tooltip.cjs), and how the values of a
// Java program are shown (rocketbrainDebugViews.ts).
const debugging = (name: string): MiscSetting => ({ key: `rocketbrain.debug.${name}` });
// Remove breakpoint: with a click, or with the middle button and by dragging it out, when a click only turns it off and on.
const removesBreakpoint = (on: string) => ({ key: 'rocketbrain.debug.removeBreakpoint', on });
// Debugger > HotSwap (src/java/hot-swap.js, rocketbrainDebugEditor.ts).
const hotSwap = (name: string): MiscSetting => ({ key: `rocketbrain.java.hotSwap.${name}` }), swapsAfterBuild = (on: string) => ({ key: 'rocketbrain.java.hotSwap.afterBuild', on });
const tooltipDelay = { key: 'rocketbrain.debug.valueTooltipDelay', read: (value: unknown) => String(value ?? ''), write: (text: string, current: unknown) => /^\d{1,5}$/u.test(text.trim()) && Number(text) <= 10000 ? Number(text) : current };
const dataViewsKey = 'rocketbrain.java.debugger.dataViews', toStringForKey = 'rocketbrain.java.debugger.toStringFor';
const dataViewsOf = (page: RecordedPageContext) => { const value = page.value(dataViewsKey); return (value && typeof value === 'object' ? value : {}) as Record<string, unknown>; };
const dataView = (prop: string, redraws = false): MiscSetting => ({ key: dataViewsKey, prop, redraws });
const inlineValues: MiscSetting = { key: 'debug.inlineValues', test: value => value !== 'off', change: (_, checked) => checked ? 'auto' : 'off' };
// Context lines: how many unchanged lines a comparison keeps around a change when it folds the rest. The last mark, Disable, turns the
// folding off, which Code OSS does with a button of the comparison itself, so the handle stops before it.
export const contextLineSteps = [1, 2, 4, 8];
const contextLines = { key: 'diffEditor.hideUnchangedRegions.contextLineCount', last: 3,
	read: (value: unknown) => { const lines = Number(value) || 0; const at = contextLineSteps.findIndex(step => lines <= step); return at < 0 ? 3 : at; },
	write: (step: number) => contextLineSteps[step] };

// Tools > HTTP Client: the methods a request may have besides the usual ones.
const httpMethods = { key: 'rocketbrain.http.customMethods', read: (value: unknown) => Array.isArray(value) ? value.join(', ') : '',
	write: (text: string) => [...new Set(text.toUpperCase().split(/[\s,;]+/u).filter(name => /^[A-Z][A-Z0-9_-]*$/u.test(name)))] };

// The browser links open in: Code OSS takes a browser's name or path, or nothing for the system's own.
export const externalBrowserKey = 'workbench.externalBrowser';
const firstBrowser = 'chrome';
const browserPathOf = (value: unknown) => typeof value === 'string' && value && value !== firstBrowser ? value : '';
const browserIsCustom = (page: RecordedPageContext) => page.state.customBrowser || Boolean(browserPathOf(page.value(externalBrowserKey)));
const defaultBrowser = (page: RecordedPageContext) => ({ key: externalBrowserKey, choices: ['System default', 'First listed', 'Custom path'],
	read: (value: unknown) => browserIsCustom(page) ? 'Custom path' : value === firstBrowser ? 'First listed' : 'System default',
	write: (choice: string) => {
		page.state.customBrowser = choice === 'Custom path';
		return choice === 'First listed' ? firstBrowser : choice === 'Custom path' ? browserPathOf(page.value(externalBrowserKey)) : '';
	} });
const browserPath = { key: externalBrowserKey, read: browserPathOf, write: (text: string) => text.trim() };

// Debugger > Stepping: the classes and methods Step Into passes over (rocketbrain.java.stepFilters, src/java/debug-step.js).
export const stepFiltersKey = 'rocketbrain.java.stepFilters';
interface StepFilters { skipClasses?: string[]; inactiveClasses?: string[]; useSkipClasses?: boolean }
const stepFiltersOf = (value: unknown): StepFilters => value && typeof value === 'object' && !Array.isArray(value) ? value as StepFilters : {};
const classList = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const stepFilter = (prop: 'skipSynthetics' | 'skipConstructors' | 'skipClassLoaders' | 'skipSimpleGetters' | 'alwaysSmart' | 'hideFrames'): MiscSetting => ({ key: stepFiltersKey, prop });
const skipListedClasses: MiscSetting = { key: stepFiltersKey, redraws: true, test: value => stepFiltersOf(value).useSkipClasses !== false,
	change: (value, checked) => {
		const { useSkipClasses: _, ...rest } = stepFiltersOf(value);
		return checked ? rest : { ...rest, useSkipClasses: false };
	} };
// A class name, or one with a wildcard at its start or end: what src/java/debug-exceptions.js classFilter takes.
export function isClassPattern(text: string): boolean {
	const name = /^[\p{L}_$][\p{L}\p{N}_$]*(\.[\p{L}_$][\p{L}\p{N}_$]*)*$/u;
	if (text.length > 240) return false;
	return name.test(text) || text.startsWith('*') && name.test(text.slice(1).replace(/^\./, '')) || text.endsWith('*') && name.test(text.slice(0, -1).replace(/\.$/, ''));
}
type PatternBox = { top: number; left: number; width: number; height: number };
const stepFilterTable = (page: RecordedPageContext, box: PatternBox) => patternTable(page, { ...box, emptyTop: box.top + 95 }, { key: stepFiltersKey, list: 'skipClasses', off: 'inactiveClasses', on: stepFiltersOf(page.value(stepFiltersKey)).useSkipClasses !== false, label: 'Classes not stepped into' });
// A list of classes and patterns in an object setting, with those that are not ticked in a list of their own.
function patternTable(page: RecordedPageContext, box: PatternBox & { emptyTop: number }, { key, list, off: offList, on, label }: { key: string; list: string; off: string; on: boolean; label: string }): MiscRow {
	const filters = stepFiltersOf(page.value(key)) as Record<string, unknown>, patterns = classList(filters[list]), inactive = new Set(classList(filters[offList]));
	const selected = Math.min(page.state.classRow, patterns.length - 1);
	const save = (next: string[], off: Iterable<string>) => {
		const { [offList]: _, ...rest } = filters, listed = [...off].filter(pattern => next.includes(pattern));
		page.stage(key, { ...rest, [list]: next, ...listed.length ? { [offList]: listed } : {} });
		page.redraw();
	};
	return { kind: 'table', ...box, columns: [], rows: patterns.map(pattern => [pattern]), checks: patterns.map(pattern => !inactive.has(pattern)),
		tools: ['Remove', 'Add'], rowHeight: 28, inset: 0, scroll: true, selected: on ? selected : undefined, empty: 'No class patterns configured',
		live: on ? {
			label, select: index => { page.state.classRow = index; }, open: () => undefined,
			check: (index, checked) => {
				const off = new Set(inactive); if (checked) off.delete(patterns[index]); else off.add(patterns[index]);
				save(patterns, off);
			},
			tools: {
				Remove: selected >= 0 ? () => save(patterns.filter((_, index) => index !== selected), inactive) : undefined,
				Add: tool => openClassFilterMenu(page, tool, pattern => {
					if (!patterns.includes(pattern)) { page.state.classRow = patterns.length; save([...patterns, pattern], inactive); }
				}),
			},
		} : undefined };
}
// Debugger > Data Views > Java Type Renderers: own texts and rows for the objects of a class. What is written here rocketbrainDebugViews.ts
// readDebugRenderers reads; the first renderer that fits an object is used, and class level watches are kept in the same list.
export const renderersKey = 'rocketbrain.java.debugger.typeRenderers';
interface RendererRow { name?: string; expression?: string }
interface RendererDraft { name?: string; type?: string; enabled?: boolean; showType?: boolean; label?: string; children?: string | RendererRow[]; appendDefault?: boolean }
const renderersOf = (value: unknown): RendererDraft[] => (Array.isArray(value) ? value : []).filter(item => item && typeof item === 'object');
function rendererRows(page: RecordedPageContext): MiscRow[] {
	// The fields write without drawing the page again, so what changes the list reads it anew.
	const now = () => renderersOf(page.value(renderersKey)), list = now(), at = Math.min(Math.max(page.state.classRow, 0), list.length - 1), chosen = list[at];
	// What says nothing is left out, so that a change that is taken back is none.
	const tidy = (next: RendererDraft[]) => JSON.parse(JSON.stringify(next)) as RendererDraft[];
	const put = (value: unknown, part: RendererDraft, row = at) => tidy(renderersOf(value).map((item, index) => index === row ? { ...item, ...part } : item));
	const save = (next: RendererDraft[], row = at) => { page.state.classRow = row; page.state.listRow = -1; page.stage(renderersKey, tidy(next)); page.redraw(); };
	const swapped = (to: number) => { const next = now(); [next[at], next[to]] = [next[to], next[at]]; return next; };
	const table: MiscRow = { kind: 'table', top: 0, left: 0, width: chosen ? 180 : 169, height: 540, columns: [], rows: list.map(item => [item.name || item.type || 'unnamed']), checks: list.map(item => item.enabled !== false), rowHeight: 25, inset: 0, scroll: true,
		tools: ['Add', 'Remove', 'Up', 'Down', 'Duplicate'], empty: 'No renderers', emptyTop: 192, selected: chosen ? at : undefined, live: {
			label: 'Java Type Renderers', select: index => { page.state.classRow = index; page.state.listRow = -1; }, open: () => undefined,
			check: (index, checked) => page.stage(renderersKey, put(now(), { enabled: checked ? undefined : false }, index)),
			tools: {
				Add: () => save([...now(), { name: 'unnamed', type: 'java.lang.Object' }], list.length), Remove: chosen ? () => save(now().filter((_, index) => index !== at), Math.min(at, list.length - 2)) : undefined,
				Up: at > 0 ? () => save(swapped(at - 1), at - 1) : undefined, Down: chosen && at < list.length - 1 ? () => save(swapped(at + 1), at + 1) : undefined, Duplicate: chosen ? () => save([...now(), now()[at]], list.length) : undefined,
			} } };
	if (!chosen) return [table];
	const document = page.content.ownerDocument, make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => { const item = document.createElement(tag); item.className = className; if (text) item.textContent = text; return item; };
	const said = (text: string, top: number): MiscRow => ({ kind: 'own', top, left: 188, make: () => make('span', 'rb-dbmisc-text rb-dbmisc-live', text) });
	const box = (text: string, top: number, left: number, checked: boolean, part: (checked: boolean) => RendererDraft): MiscRow => ({ kind: 'box', text, top, left, checked, setting: { key: renderersKey, test: () => checked, change: (value, on) => put(value, part(on)) } });
	const field = (aria: string, top: number, text: string | undefined, part: (text: string) => RendererDraft): MiscRow => ({ kind: 'field', text: '', aria, top, at: 215, width: 399, icons: ['screen-full'], value: '',
		...text !== undefined && { setting: { key: renderersKey, read: () => text, write: (next: string, value: unknown) => put(value, part(next)) } } });
	// Choosing one of the ways draws its controls anew, and an expression can be typed at once.
	const way = (group: string, text: string, top: number, checked: boolean, part: RendererDraft, focus?: string): MiscRow => ({ kind: 'own', top, left: 198, make: () => {
		const label = make('label', 'rb-dbmisc-box rb-dbmisc-radio rb-dbmisc-live'), radio = make('input', 'rb-dbmisc-check'); radio.type = 'radio'; radio.name = `${renderersKey}:${group}`; radio.checked = checked; radio.setAttribute('aria-label', `${group}: ${text}`);
		radio.addEventListener('change', () => { if (!radio.checked) return; save(put(now(), part)); if (focus) (page.content.querySelector(`input[aria-label="${focus}"]`) as HTMLElement | null)?.focus(); });
		label.append(radio, make('span', 'rb-dbmisc-label', text)); return label;
	} });
	const { label, children } = chosen, listed = Array.isArray(children), node = 'When rendering a node', below = 'When expanding a node', own = 'Expression for the text of the node', parts = 'Expression for the children of the node';
	return [table,
		{ kind: 'field', text: 'Renderer name:', nameLeft: 188, top: 0, nameDy: 11, at: 272, width: 339, setting: { key: renderersKey, read: () => chosen.name ?? '', write: (text, value) => {
			const shown = page.content.querySelector('.rb-dbmisc-selected')?.querySelector('.rb-dbmisc-cell-name'); if (shown) shown.textContent = text || now()[at]?.type || 'unnamed';
			return put(value, { name: text });
		} } },
		said('Apply renderer to objects of type (fully qualified name):', 39),
		{ kind: 'field', text: '', aria: 'Apply renderer to objects of type', top: 59, at: 188, width: 389, height: 29, setting: { key: renderersKey, read: () => chosen.type ?? '', write: (text, value) => put(value, { type: text.trim() }) } },
		{ kind: 'button', text: '...', top: 59, left: 577, width: 28 },
		said(node, 109), box('Show type and object id', 124, 195, chosen.showType !== false, on => ({ showType: on ? undefined : false })),
		way(node, 'Use default renderer', 149, label === undefined, { label: undefined }), way(node, 'Use following expression:', 174, label !== undefined, { label: label ?? '' }, own),
		field(own, 197, label, text => ({ label: text })), { kind: 'box', text: 'On-demand', top: 228, left: 218, checked: false },
		said(below, 275), way(below, 'Use default renderer', 290, children === undefined, { children: undefined, appendDefault: undefined }),
		way(below, 'Use following expression:', 315, typeof children === 'string', { children: typeof children === 'string' ? children : '', appendDefault: undefined }, parts), field(parts, 338, typeof children === 'string' ? children : undefined, text => ({ children: text })),
		{ kind: 'text', text: 'Test if a node can be expanded (optional):', top: 375, left: 218 }, { kind: 'field', text: '', aria: 'Test if a node can be expanded', top: 388, at: 215, width: 399, icons: ['screen-full'], value: '' },
		way(below, 'Use list of expressions:', 419, listed, { children: listed ? children : [] }),
		{ kind: 'own', top: 449, left: 218, width: 393, height: 116, make: () => rendererExpressions(page, make, listed ? children : undefined, next => page.stage(renderersKey, put(page.value(renderersKey), { children: next }))) },
		listed ? box('Append default children', 567, 213, chosen.appendDefault === true, on => ({ appendDefault: on || undefined })) : { kind: 'box', text: 'Append default children', top: 567, left: 213, checked: false },
	];
}
// The expressions of a renderer, each with the name of its row. Their fields are always open, so a click writes in them.
function rendererExpressions(page: RecordedPageContext, make: <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => HTMLElementTagNameMap[K], given: RendererRow[] | undefined, stage: (rows: RendererRow[]) => void): HTMLElement {
	const rows = (given ?? []).map(row => ({ ...row })), columns = '126px 126px 1fr', at = () => Math.min(page.state.listRow ?? -1, rows.length - 1);
	const frame = make('div', 'rb-dbmisc-frame'), tools = make('div', 'rb-dbmisc-tools'), header = make('div', 'rb-dbmisc-header'), table = make('div', 'rb-dbmisc-table rb-dbmisc-scroll'), lines: HTMLElement[] = [];
	tools.setAttribute('role', 'toolbar'); table.setAttribute('role', 'table'); table.setAttribute('aria-label', 'Expressions below the node'); table.setAttribute('aria-disabled', String(!given)); header.style.gridTemplateColumns = columns;
	const redraw = (row: number) => { page.state.listRow = row; stage(rows); page.redraw(); (page.content.querySelectorAll('.rb-dbmisc-table[aria-label="Expressions below the node"] .rb-jcp-cell')[row * 2 + 1] as HTMLElement | undefined)?.focus(); };
	const swap = (to: number) => { const from = at(); [rows[from], rows[to]] = [rows[to], rows[from]]; redraw(to); };
	const add = () => { rows.push({ expression: '' }); redraw(rows.length - 1); }, remove = () => { rows.splice(at(), 1); redraw(Math.min(at(), rows.length - 1)); };
	const buttons = ([['Add', 'add', add, () => true], ['Remove', 'remove', remove, () => at() >= 0], ['Up', 'arrow-up', () => swap(at() - 1), () => at() > 0], ['Down', 'arrow-down', () => swap(at() + 1), () => at() >= 0 && at() < rows.length - 1]] as [string, string, () => void, () => boolean][]).map(([name, icon, run, can]) => {
		const tool = make('button', `rb-dbmisc-tool codicon codicon-${icon}`); tool.type = 'button'; tool.title = name; tool.setAttribute('aria-label', `${name} expression`); tool.addEventListener('mousedown', event => event.preventDefault()); tool.addEventListener('click', run); tools.append(tool); return { tool, can };
	});
	const mark = () => { lines.forEach((line, index) => { line.classList.toggle('rb-dbmisc-selected', index === at()); }); for (const { tool, can } of buttons) tool.disabled = !given || !can(); };
	header.append(...['Name', 'Expression', 'On-demand'].map(name => make('span', 'rb-dbmisc-column', name)));
	rows.forEach((row, index) => {
		const line = make('div', 'rb-dbmisc-row'), demand = make('span', 'rb-dbmisc-cell rb-dbmisc-box-column'), check = make('input', 'rb-dbmisc-check'); line.style.gridTemplateColumns = columns; line.setAttribute('role', 'row'); check.type = 'checkbox'; check.disabled = true; check.setAttribute('aria-label', 'On-demand'); demand.style.display = 'grid'; demand.style.placeItems = 'center'; demand.append(check);
		for (const part of ['name', 'expression'] as const) {
			const cell = make('input', 'rb-jcp-cell'); cell.type = 'text'; cell.value = row[part] ?? ''; cell.setAttribute('aria-label', part === 'name' ? 'Name of the row' : 'Expression of the row');
			cell.addEventListener('focus', () => { page.state.listRow = index; mark(); });
			cell.addEventListener('input', () => { if (part === 'name' && !cell.value) delete row.name; else row[part] = cell.value; stage(rows); });
			line.append(cell);
		}
		line.append(demand); lines.push(line); table.append(line);
	});
	// Enter ends the cell and not the window.
	frame.addEventListener('keydown', event => {
		if (event.altKey && event.key === 'Insert' && given) { event.preventDefault(); event.stopPropagation(); add(); }
		else if (event.altKey && event.key === 'Delete' && at() >= 0) { event.preventDefault(); event.stopPropagation(); remove(); }
		else if (event.key === 'Enter' && (event.target as HTMLElement).classList.contains('rb-jcp-cell')) { event.preventDefault(); event.stopPropagation(); (event.target as HTMLElement).blur(); }
	});
	frame.append(tools, header, table); mark();
	return frame;
}
// Add… opens the originals' two choices. Add Class… needs a class chooser inside Settings, which Rocketbrain does not have yet.
function openClassFilterMenu(page: RecordedPageContext, button: HTMLElement | undefined, add: (pattern: string) => void): void {
	if (!button) return;
	const document = page.content.ownerDocument;
	const layer = page.layer(), area = layer.getBoundingClientRect(), at = button.getBoundingClientRect();
	const shade = document.createElement('div'); shade.className = 'rb-recorded-menu-shade';
	const menu = document.createElement('div'); menu.className = 'rb-recorded-menu'; menu.setAttribute('role', 'menu');
	menu.style.left = `${at.left - area.left}px`; menu.style.top = `${at.bottom - area.top}px`;
	const close = () => { shade.remove(); button.focus(); };
	for (const [label, icon, run] of [['Add Class…', 'symbol-class', undefined], ['Add Pattern…', 'regex', () => openClassFilterDialog(page, add)]] as const) {
		const item = document.createElement('button'); item.type = 'button'; item.className = 'rb-recorded-menu-item'; item.disabled = !run; item.setAttribute('role', 'menuitem');
		const glyph = document.createElement('span'); glyph.className = `codicon codicon-${icon}`; glyph.setAttribute('aria-hidden', 'true');
		const text = document.createElement('span'); text.textContent = label; item.append(glyph, text);
		if (run) item.addEventListener('click', () => { close(); run(); });
		menu.append(item);
	}
	shade.append(menu); layer.append(shade);
	shade.addEventListener('mousedown', event => { if (event.target === shade) close(); });
	shade.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
	(menu.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus();
}
// The originals' New Filter dialog (pages-0289/step-new-filter.png): one field for the pattern.
function openClassFilterDialog(page: RecordedPageContext, add: (pattern: string) => void): void {
	const document = page.content.ownerDocument, layer = page.layer();
	const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] => {
		const item = document.createElement(tag); item.className = className; if (text) item.textContent = text; return item;
	};
	const shade = make('div', 'rb-clone-backdrop rb-todo-child-backdrop'), dialog = make('div', 'rb-clone-dialog rb-recorded-filter-dialog');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'New Filter');
	const name = make('label', 'rb-recorded-filter-name', 'Enter the filter pattern:'), input = make('input', 'rb-settings-input'); input.type = 'text';
	name.append(input);
	const status = make('div', 'rb-settings-status'); status.setAttribute('role', 'status');
	const actions = make('div', 'rb-clone-actions'), ok = make('button', 'rb-clone-button rb-clone-primary', 'OK'), cancel = make('button', 'rb-clone-button', 'Cancel');
	ok.type = cancel.type = 'button';
	const close = () => { shade.remove(); (page.content.querySelector('.rb-dbmisc-table[aria-disabled="false"]') as HTMLElement | null)?.focus(); };
	ok.addEventListener('click', () => {
		const pattern = input.value.trim();
		if (!isClassPattern(pattern)) { status.textContent = 'Enter a class name, or one that starts or ends with *.'; input.focus(); return; }
		close(); add(pattern);
	});
	cancel.addEventListener('click', close);
	shade.addEventListener('keydown', event => {
		if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
		else if (event.key === 'Enter' && document.activeElement !== cancel) { event.preventDefault(); event.stopPropagation(); ok.click(); }
	});
	actions.append(ok, cancel); dialog.append(make('h3', 'rb-settings-heading', 'New Filter'), name, status, actions); shade.append(dialog); layer.append(shade);
	input.focus();
}

// Markdown: the preview's font size, and the two directions its scrolling can follow the editor's.
const previewFontSizes = ['8', '9', '10', '11', '12', '13', '14', '16', '18', '20', '22', '24', '26', '28', '36', '48', '72'];
const previewFontSize = { key: 'markdown.preview.fontSize', choices: previewFontSizes,
	read: (value: unknown) => String(value ?? ''), write: (choice: string) => Number(choice) };
const previewScroll: MiscSetting = { key: 'markdown.preview.scrollPreviewWithEditor', also: ['markdown.preview.scrollEditorWithPreview'] };
const markdownDrop: MiscSetting = { key: 'markdown.editor.drop.enabled', test: value => value !== 'never', change: (_, checked) => checked ? 'smart' : 'never' };
// TypeScript: the memory of the language service, in MB.
const scriptMemoryKey = 'js/ts.tsserver.maxMemory';
const scriptMemory = { key: scriptMemoryKey, read: (value: unknown) => String(value ?? ''), write: (text: string, current: unknown) => {
	const size = Number(text.trim());
	return Number.isInteger(size) && size >= 128 && size <= 1048576 ? size : current;
} };
const addScriptMemory = (page: RecordedPageContext) => { page.stage(scriptMemoryKey, (Number(page.value(scriptMemoryKey)) || 3072) + 1024); page.redraw(); };
// XSLT File Associations: the project the files are looked for in.
const projectFolder = (page: RecordedPageContext): string[][] => page.project ? [['folder', page.project]] : [];
// JSON Schema Mappings lists the mappings of json.schemas, the project's before the user's, by the name the JSON Schema widget gives
// their schema (src/json-schema-widget-vscode.js has the same names). A file left without a schema is "No JSON schema", as in the original.
export const jsonSchemasKey = 'json.schemas';
const jsonSchemaKnownNames: [RegExp, string][] = [[/^https?:\/\/json-schema\.org\/draft-07\/schema#?$/u, 'JSON Schema 7'],
	[/(?:^|\/)tsconfig(?:\.schema\.json)?$/u, 'TSConfig'], [/(?:^|\/)jsconfig(?:\.schema\.json)?$/u, 'JSConfig'], [/(?:^|\/)babelrc$/u, 'Babelrc'], [/(?:^|\/)typings$/u, 'Typings']];
export const jsonSchemaName = (schema: { url?: unknown; schema?: unknown; fileMatch?: unknown } | undefined): string => {
	if (typeof schema?.url === 'string') return jsonSchemaKnownNames.find(([pattern]) => pattern.test(schema.url as string))?.[1] ?? schema.url.split('/').filter(Boolean).pop() ?? '';
	const inline = schema?.schema;
	if (inline && typeof inline === 'object' && !Array.isArray(inline) && !Object.keys(inline).length) return 'No JSON schema';
	return Array.isArray(schema?.fileMatch) ? schema.fileMatch.filter((item: unknown) => typeof item === 'string').join(', ') : '';
};
const jsonSchemaNames = (page: RecordedPageContext): string[][] => {
	const list = (value: unknown) => Array.isArray(value) ? value : [];
	return [...list(page.projectValue?.(jsonSchemasKey)), ...list(page.value(jsonSchemasKey))].slice(0, 64).flatMap(schema => {
		const name = jsonSchemaName(schema);
		return name ? [[name]] : [];
	});
};

export const recordedSettingsPages: readonly RecordedPage[] = [
	{ path: 'Version Control > GitLab', mode: 'java', height: 535, rows: w => [
		{ kind: 'table', top: 2, left: 0, width: w, height: 411, columns: [], rows: [], tools: ['Add', 'Remove', 'Set as Default'], empty: 'No accounts added\nAdd account… (Alt+Insert)', emptyTop: 151 },
		{ kind: 'box', text: 'Automatically mark opened files as viewed', top: 421, left: -4, checked: false },
		{ kind: 'box', text: 'Clone using SSH', top: 450, left: -4, checked: false },
		{ kind: 'heading', text: 'Custom Server OAuth Applications', top: 502, left: -3, width: w + 3, folded: true },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Sync project after changes in the build scripts:', top: -2, left: -4, checked: true, setting: syncsAlone },
		{ kind: 'radio', text: 'Any changes', top: 27, left: 20, checked: false, setting: syncsAfter('any') },
		{ kind: 'radio', text: 'External changes', top: 56, left: 20, checked: true, setting: syncsAfter('external') },
		{ kind: 'comment', text: 'Edits made by version control or by another program.', top: 83, left: 48, width: w - 48 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Archetype Catalogs', mode: 'java', height: 549, rows: w => [
		{ kind: 'text', text: 'Add, remove, and edit your archetype catalogs', top: 2, left: 0 },
		{ kind: 'table', top: 31, left: 0, width: w, height: 509, columns: ['Name', 'Type', 'Location'], rows: [['Internal', 'System'], ['Default Local', 'System', '~/.m2/repository'], ['Maven Central', 'System', 'https://repo.maven.apache.org/maven2']], tools: ['Add', 'Remove', 'Edit'], grid: '141px 72px 1fr', rowHeight: 25 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Ignored Files', mode: 'java', height: 550, rows: w => [
		{ kind: 'note', text: 'Paths to leave out, separated by commas (* and ? allowed):', top: 2, left: 0, width: w },
		{ kind: 'code', top: 25, left: 0, width: w, height: 42, lines: [] },
		{ kind: 'text', text: 'Ignored files:', top: 79, left: 0 },
		{ kind: 'table', top: 102, left: 0, width: w, height: 439, columns: [], rows: [], tools: [], empty: 'Nothing to show', emptyTop: 244 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Repositories', mode: 'java', height: 550, rows: w => [
		{ kind: 'text', text: 'Indexed Maven Repositories:', top: 11, left: 0 },
		{ kind: 'table', top: 30, left: 0, width: w - 88, height: 511, columns: ['URL', 'Type', 'Updated', ''], rows: [['~/.m2/repository', 'Local'], ['https://repo.maven.apache.org/maven2', 'Remote']], tools: [], grid: '1fr 49px 47px 20px', rowHeight: 21 },
		{ kind: 'button', text: 'Update', top: 30, left: w - 78, width: 78 },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Maven > Running Tests', mode: 'java', height: 200, rows: w => [
		{ kind: 'note', text: 'Settings of the surefire and failsafe plugins that tests run with:', top: 9, left: 0, width: w },
		{ kind: 'box', text: 'argLine', top: 36, left: 0, checked: true },
		{ kind: 'box', text: 'systemPropertyVariables', top: 66, left: 0, checked: true },
		{ kind: 'box', text: 'environmentVariables', top: 96, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Build Tools > Gant', mode: 'java', height: 200, rows: w => [
		{ kind: 'field', text: 'Gant home:', nameLeft: 0, top: 2, at: 67, width: w - 67, icons: ['folder'] },
	] },
	{ path: 'Build, Execution, Deployment > Compiler', mode: 'java', height: 595, rows: w => [
		{ kind: 'field', text: 'Resource patterns:', nameLeft: 0, top: -1, at: 101, width: w - 134, nameDy: 8, value: '!?*.java;!?*.form;!?*.class;!?*.groovy;!?*.scala;!?*.flex;!?*.kt;!?*.clj;!?*.aj', icons: ['screen-full'] },
		{ kind: 'comment', text: 'Put ; between patterns and ! before one to exclude it.', top: 36, left: 104, width: w - 104 },
		{ kind: 'box', text: 'Clear output directory on rebuild', top: 67, left: -4, checked: true },
		{ kind: 'comment', text: 'A rebuild then also deletes everything in the folders that hold generated sources.', top: 94, left: 24, width: 420, lines: 2 },
		{ kind: 'box', text: 'Add runtime assertions for notnull-annotated methods and parameters', top: 134, left: -4, checked: true, room: 424 },
		{ kind: 'text', text: 'Configure annotations…', top: 138, left: 422, link: true },
		{ kind: 'box', text: 'Automatically show first error in editor', top: 163, left: -4, checked: true, setting: showFirstError },
		{ kind: 'box', text: 'Display notification on build completion', top: 192, left: -4, checked: true, setting: notifyBuild },
		{ kind: 'box', text: 'Build project automatically', top: 221, left: -4, checked: false },
		{ kind: 'comment', text: 'Compiles after each save, also while a program is running', top: 248, left: 24, width: w - 24 },
		{ kind: 'box', text: 'Rebuild module on dependency change', top: 273, left: -4, checked: true },
		{ kind: 'combo', text: 'Compile independent modules in parallel:', nameLeft: 0, top: 303, at: 238, width: 105, value: 'Automatic' },
		{ kind: 'heading', text: 'Build Process', top: 366, width: w - 14 },
		{ kind: 'field', text: 'Shared heap size:', nameLeft: 24, top: 392, at: 150, width: 72, nameDy: 8, value: '700' },
		{ kind: 'text', text: 'Mbytes', top: 400, left: 225 },
		{ kind: 'field', text: 'Shared VM options:', nameLeft: 24, top: 432, at: 150, width: w - 161, nameDy: 7, icons: ['screen-full'] },
		{ kind: 'field', text: 'User-local heap size:', nameLeft: 24, top: 472, at: 150, width: 72, nameDy: 8 },
		{ kind: 'text', text: 'Mbytes', top: 480, left: 225 },
		{ kind: 'comment', text: 'Used instead of the shared size', top: 509, left: 153, width: w - 153 },
		{ kind: 'field', text: 'User-local VM options:', nameLeft: 24, top: 533, at: 150, width: w - 161, nameDy: 7, icons: ['screen-full'] },
		{ kind: 'comment', text: 'Used instead of the shared options', top: 570, left: 153, width: w - 153 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 7, left: w - 23, size: 16 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 312, left: 353, size: 16 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Annotation Processors', mode: 'java', height: 676, rows: w => [
		{ kind: 'box', text: 'Enable annotation processing', top: 2, left: 183, checked: false },
		{ kind: 'table', top: 2, left: 0, width: 170, height: 665, columns: [], rows: [['Default']], tools: ['Add', 'Remove', 'Move to'], selected: 0 },
		{ kind: 'radio', text: 'Obtain processors from project classpath', top: 37, left: 183, checked: true },
		{ kind: 'radio', text: 'Processor path:', top: 67, left: 183, checked: false },
		{ kind: 'field', text: '', aria: 'Processor path', top: 97, at: 188, width: w - 188, icons: ['folder'] },
		{ kind: 'box', text: 'Use --processor-module-path compiler option (for Java 9 and later)', top: 133, left: 188, checked: false, room: 392 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 137, left: 582, size: 16 },
		{ kind: 'radio', text: 'Module output directory', top: 202, left: 205, checked: true, room: 201 },
		{ kind: 'radio', text: 'Module content root', top: 202, left: 408, checked: false },
		{ kind: 'text', text: 'Store generated sources relative to:', top: 177, left: 188 },
		{ kind: 'field', text: 'Production sources directory:', nameLeft: 188, top: 237, at: 382, width: w - 382, nameDy: 8, value: 'generated' },
		{ kind: 'field', text: 'Test sources directory:', nameLeft: 188, top: 281, at: 382, width: w - 382, nameDy: 8, value: 'generated_tests' },
		{ kind: 'box', text: 'Run processors in a separate step before compiling java (-proc:only mode)', top: 325, left: 188, checked: false, room: w - 188 },
		{ kind: 'text', text: 'Annotation processors:', top: 359, left: 183 },
		{ kind: 'table', top: 378, left: 183, width: w - 183, height: 128, columns: ['Processor FQ Name'], rows: [], tools: ['Add', 'Remove'], empty: 'Every processor found on the path runs', emptyTop: 457 },
		{ kind: 'text', text: 'Annotation processor options:', top: 520, left: 183 },
		{ kind: 'table', top: 539, left: 183, width: w - 183, height: 128, columns: ['Option Name', 'Value'], rows: [], tools: ['Add', 'Remove'], split: 194, empty: 'No processor has options', emptyTop: 618 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Excludes', mode: 'java', height: 549, rows: w => [
		{ kind: 'table', top: 2, left: 0, width: w, height: 538, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 210 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Groovy Compiler', mode: 'java', height: 549, rows: w => [
		{ kind: 'note', text: 'Groovy-Eclipse can be chosen on the Java Compiler page instead', top: 2, left: 0, width: w, open: 'Build, Execution, Deployment > Compiler > Java Compiler' },
		{ kind: 'field', text: 'Path to configscript:', nameLeft: 0, top: 28, at: 112, width: w - 112, nameDy: 8, icons: ['folder'] },
		{ kind: 'box', text: 'Invoke dynamic support', top: 67, left: -4, checked: false },
		{ kind: 'text', text: 'Exclude from stub generation:', top: 100, left: 0 },
		{ kind: 'table', top: 123, left: 0, width: w, height: 417, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 291 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Java Compiler', mode: 'java', height: 739, rows: w => [
		{ kind: 'combo', text: 'Use compiler:', nameLeft: 0, top: -1, at: 76, width: 131, value: 'Javac' },
		{ kind: 'box', text: 'Use \'--release\' option for cross-compilation (Java 9 and later)', top: 38, left: -4, checked: true },
		{ kind: 'combo', text: 'Project bytecode version:', nameLeft: 0, top: 71, at: 161, width: 178, value: 'Same as language level' },
		{ kind: 'text', text: 'Per-module bytecode version:', top: 111, left: 0 },
		{ kind: 'table', top: 134, left: 0, width: w - 14, height: 150, columns: ['Module', 'Target bytecode version'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 138px', empty: 'Nothing to show', emptyTop: 213 },
		{ kind: 'heading', text: 'Javac Options', top: 310, width: w - 14 },
		{ kind: 'box', text: 'Use compiler from module target JDK when possible', top: 335, left: 20, checked: true },
		{ kind: 'box', text: 'Generate debugging info', top: 364, left: 20, checked: true },
		{ kind: 'box', text: 'Report use of deprecated features', top: 393, left: 20, checked: true },
		{ kind: 'box', text: 'Generate no warnings', top: 422, left: 20, checked: false },
		{ kind: 'text', text: 'Additional command line parameters:', top: 463, left: 24 },
		{ kind: 'field', text: '', aria: 'Additional command line parameters', top: 483, at: 21, width: w - 32, icons: ['screen-full'] },
		{ kind: 'comment', text: 'Write paths with / so they work on every system', top: 520, left: 24, width: w - 24 },
		{ kind: 'text', text: 'Override compiler parameters per-module:', top: 557, left: 24 },
		{ kind: 'table', top: 580, left: 24, width: w - 38, height: 150, columns: ['Module', 'Compilation options'], rows: [], tools: ['Add', 'Remove'], split: 243, empty: 'Every module is compiled with the options above', emptyTop: 659 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Kotlin Compiler', mode: 'java', height: 635, rows: () => [
		{ kind: 'box', text: 'Report compiler warnings', top: -2, left: -4, checked: true },
		{ kind: 'combo', text: 'Kotlin compiler version', nameLeft: 0, top: 28, at: 206, width: 447, value: 'Bundled' },
		{ kind: 'combo', text: 'Language version', nameLeft: 0, top: 68, at: 206, width: 447, value: '2.4' },
		{ kind: 'combo', text: '', aria: 'API version', top: 108, at: 206, width: 447, value: '2.4' },
		{ kind: 'text', text: 'API version', top: 117, left: 0 },
		{ kind: 'field', text: 'Additional command line parameters:', nameLeft: 0, top: 148, at: 206, width: 447, nameDy: 8, icons: ['screen-full'] },
		{ kind: 'box', text: 'Keep compiler process alive between invocations', top: 187, left: -4, checked: true },
		{ kind: 'heading', text: 'Kotlin to JVM', top: 240, width: 650 },
		{ kind: 'box', text: 'Enable incremental compilation', top: 265, left: 20, checked: true },
		{ kind: 'combo', text: 'Target JVM version', nameLeft: 24, top: 295, at: 129, width: 524, value: '1.8' },
		{ kind: 'heading', text: 'Kotlin to JavaScript', top: 358, width: 650 },
		{ kind: 'box', text: 'Enable incremental compilation', top: 383, left: 20, checked: true },
		{ kind: 'box', text: 'Generate source maps', top: 412, left: 20, checked: false },
		{ kind: 'field', text: '', aria: 'Source map prefix', top: 442, at: 228, width: 425 },
		{ kind: 'combo', text: 'Embed source code into source map:', nameLeft: 24, top: 482, at: 228, width: 425, value: 'When inlining a function from other module with embedded sources' },
		{ kind: 'box', text: 'Copy library runtime files', top: 521, left: 20, checked: true },
		{ kind: 'field', text: 'Destination directory', nameLeft: 48, top: 551, at: 228, width: 425, nameDy: 8, value: 'lib', icons: ['folder'] },
		{ kind: 'combo', text: '', aria: 'Module kind', top: 591, at: 228, width: 425, value: 'Plain (put to global scope)' },
		{ kind: 'text', text: 'Module kind:', top: 600, left: 24 },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > RMI Compiler', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Enable RMI stubs generation', top: -2, left: -4, checked: false },
		{ kind: 'box', text: 'Generate IIOP stubs', top: 27, left: -4, checked: false },
		{ kind: 'box', text: 'Generate debugging info', top: 56, left: -4, checked: true },
		{ kind: 'box', text: 'Generate no warnings', top: 85, left: -4, checked: false },
		{ kind: 'field', text: 'Additional command line parameters:', nameLeft: 0, top: 115, at: 206, width: w - 206, nameDy: 8, icons: ['screen-full'] },
	] },
	{ path: 'Build, Execution, Deployment > Compiler > Validation', mode: 'java', height: 549, rows: w => [
		{ kind: 'box', text: 'Validate on build', top: -2, left: -4, checked: false },
		{ kind: 'text', text: 'Validators:', top: 39, left: 0 },
		{ kind: 'table', top: 62, left: 0, width: w, height: 219, columns: [], rows: [], tools: [], empty: 'No validators available', emptyTop: 131 },
		{ kind: 'text', text: 'Exclude from validation:', top: 299, left: 0 },
		{ kind: 'table', top: 322, left: 0, width: w, height: 218, columns: ['Path', 'Recursively'], rows: [], tools: ['Add', 'Remove'], grid: '1fr 74px', empty: 'No excludes', emptyTop: 424 },
	] },
	{ path: 'Build, Execution, Deployment > Coverage', mode: 'java', height: 325, rows: w => [
		{ kind: 'heading', text: 'When New Coverage Is Gathered', top: 2, width: w },
		{ kind: 'radio', text: 'Show options before applying coverage to the editor', top: 27, left: 20, checked: true, setting: coverageGathered('ask') },
		{ kind: 'radio', text: 'Do not apply collected coverage', top: 56, left: 20, checked: false, setting: coverageGathered('ignore') },
		{ kind: 'radio', text: 'Replace active suites with the new one', top: 85, left: 20, checked: false, setting: coverageGathered('replace') },
		{ kind: 'radio', text: 'Add to the active suites', top: 114, left: 20, checked: false, setting: coverageGathered('add') },
		{ kind: 'box', text: 'Activate Coverage View', top: 143, left: 20, checked: true, setting: { key: 'rocketbrain.java.coverage.activateView' } },
		{ kind: 'box', text: 'Show coverage in the project view', top: 172, left: 20, checked: true, setting: { key: 'rocketbrain.java.coverage.showInProject' } },
		{ kind: 'heading', text: 'Java Coverage', top: 225, width: w },
		{ kind: 'combo', text: 'Choose coverage runner:', nameLeft: 24, top: 251, at: 161, width: 115, value: 'JaCoCo' },
		{ kind: 'box', text: 'Collect coverage in test folders', top: 290, left: 20, checked: false, setting: { key: 'rocketbrain.java.coverage.collectTests' } },
	] },
	{ path: 'Build, Execution, Deployment > Debugger', mode: 'java', height: 550, rows: w => [
		{ kind: 'box', text: 'Show debug window on breakpoint', top: 2, left: 0, checked: true, setting: showDebugWindow },
		{ kind: 'box', text: 'Focus application on breakpoint', top: 31, left: 24, checked: true, setting: focusOnBreakpoint },
		{ kind: 'box', text: 'Hide debug window on process termination', top: 60, left: 0, checked: false, setting: debugging('hideWindowOnEnd') },
		{ kind: 'box', text: 'Scroll execution point to center', top: 89, left: 0, checked: false, setting: debugging('centerExecutionPoint') },
		{ kind: 'box', text: 'Click line number to perform run to cursor', top: 118, left: 0, checked: true, setting: debugging('runToCursorByNumber') },
		{ kind: 'text', text: 'Remove breakpoint:', top: 151, left: 4 },
		{ kind: 'radio', text: 'Click with left mouse button', top: 172, left: 24, checked: true, setting: removesBreakpoint('click') },
		{ kind: 'radio', text: 'Drag to the editor or click with middle mouse button', top: 201, left: 24, checked: false, setting: removesBreakpoint('drag') },
		{ kind: 'box', text: 'Confirm removal of conditional or logging breakpoints', top: 230, left: 24, checked: false, setting: debugging('confirmRemoval') },
		{ kind: 'heading', text: 'Java', top: 274, width: w },
		{ kind: 'text', text: 'Transport:', top: 304, left: 0 },
		{ kind: 'radio', text: 'Socket', top: 300, left: 63, checked: true },
		{ kind: 'radio', text: 'Shared memory', top: 300, left: 137, checked: false },
		{ kind: 'box', text: 'Show alternative source switcher', top: 325, left: 0, checked: true },
		{ kind: 'box', text: 'Kill the debug process immediately', top: 350, left: 0, checked: false, setting: { key: 'rocketbrain.java.debugger.killImmediately' } },
		{ kind: 'box', text: 'Attach memory agent', top: 375, left: 0, checked: false },
		{ kind: 'heading', text: 'Kotlin', top: 417, width: w },
		{ kind: 'box', text: 'Attach coroutine agent', top: 443, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Async Stack Traces', mode: 'java', height: 200, rows: () => [
		{ kind: 'button', text: 'Configure Annotations…', top: 2, left: 293, width: 165 },
		{ kind: 'box', text: 'Instrumenting agent (requires debugger restart)', top: 6, left: 0, checked: true, room: 291 },
		{ kind: 'box', text: 'Throttle async stack traces on significant overhead', top: 41, left: 10, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views', mode: 'java', height: 230, rows: w => [
		{ kind: 'box', text: 'Sort values alphabetically', top: -4, left: -4, checked: false, setting: debugging('sortValues') },
		{ kind: 'box', text: 'Enable auto expressions in Variables view', top: 25, left: -4, checked: true, setting: debugging('autoExpressions') },
		{ kind: 'heading', text: 'Editor', top: 78, width: w },
		{ kind: 'box', text: 'Show values inline', top: 103, left: 20, checked: true, setting: inlineValues },
		{ kind: 'field', text: 'Value tooltip delay (ms):', nameLeft: 158, top: 133, at: 293, width: 50, nameDy: 8, value: '700', setting: tooltipDelay, enabledBy: 'rocketbrain.debug.valueTooltip' },
		{ kind: 'box', text: 'Show value tooltip.', top: 137, left: 20, checked: true, room: 136, setting: debugging('valueTooltip') },
		{ kind: 'comment', text: 'Hold Alt to show or hide a value when this is off', top: 170, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show value tooltip on code selection', top: 195, left: 20, checked: false, setting: debugging('valueTooltipOnSelection') },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > Java', mode: 'java', height: 594, rows: (_width, page) => { const views = dataViewsOf(page), on = (name: string) => views[name] === true; return [
		{ kind: 'box', text: 'Autoscroll to new local variables', top: 4, left: 0, checked: true, setting: dataView('scrollToNewLocals') },
		{ kind: 'box', text: 'Predict condition values and exceptions based on data flow analysis', top: 33, left: 0, checked: true },
		{ kind: 'box', text: 'Gray out blocks of code that are predicted to be unreachable', top: 62, left: 0, checked: true },
		{ kind: 'heading', text: 'Show', top: 98, width: 580 },
		{ kind: 'box', text: 'Declared type', top: 124, left: 20, checked: false, room: 110, setting: dataView('declaredType') },
		{ kind: 'box', text: 'Synthetic fields', top: 124, left: 132, checked: true, room: 118, setting: dataView('syntheticFields', true) },
		// These two go with another box, and say nothing without it.
		{ kind: 'box', text: '$val fields as local variables', top: 124, left: 252, checked: on('syntheticFields') && on('valFieldsAsLocals'), room: 184, ...on('syntheticFields') && { setting: dataView('valFieldsAsLocals') } },
		{ kind: 'box', text: 'Fully qualified names', top: 124, left: 438, checked: false, setting: dataView('qualifiedNames') },
		{ kind: 'box', text: 'Object id', top: 153, left: 20, checked: true, setting: dataView('objectIds') },
		{ kind: 'box', text: 'Static fields', top: 153, left: 132, checked: false, setting: dataView('staticFields', true) },
		{ kind: 'box', text: 'Static final fields', top: 153, left: 252, checked: on('staticFinalFields'), ...on('staticFields') && { setting: dataView('staticFinalFields') } },
		{ kind: 'box', text: 'Show type for strings', top: 188, left: 0, checked: false, setting: dataView('typeOfStrings') },
		{ kind: 'box', text: 'Show hex value for primitives', top: 217, left: 0, checked: false, setting: dataView('hexValues') },
		{ kind: 'box', text: 'Hide null elements in arrays and collections', top: 246, left: 0, checked: true, setting: dataView('hideNulls') },
		{ kind: 'box', text: 'Auto populate Throwable object\'s stack trace', top: 275, left: 0, checked: true },
		{ kind: 'box', text: 'Enable alternative view for Collections classes', top: 304, left: 0, checked: true, setting: dataView('collectionView') },
		{ kind: 'box', text: 'Enable \'toString()\' object view:', top: 333, left: 0, checked: true, setting: dataView('toStringView', true) },
		{ kind: 'radio', text: 'For all classes that override \'toString()\' method', top: 358, left: 12, checked: page.value(toStringForKey) !== 'listed', ...on('toStringView') && { setting: { key: toStringForKey, on: 'all' } } },
		{ kind: 'radio', text: 'For classes from the list:', top: 383, left: 12, checked: page.value(toStringForKey) === 'listed', ...on('toStringView') && { setting: { key: toStringForKey, on: 'listed' } } },
		patternTable(page, { top: 408, left: 12, width: 568, height: 177, emptyTop: 479 }, { key: dataViewsKey, list: 'toStringClasses', off: 'inactiveToStringClasses', on: on('toStringView'), label: 'Classes shown by toString()' }),
	]; } },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > Java Type Renderers', mode: 'java', height: 549, rows: (_width, page) => rendererRows(page) },
	{ path: 'Build, Execution, Deployment > Debugger > Data Views > JavaScript', mode: 'java', height: 265, rows: w => [
		{ kind: 'box', text: 'Show the following properties for an object node:', top: -4, left: -4, checked: false },
		{ kind: 'table', top: 29, left: 0, width: w, height: 227, columns: [], rows: [['id'], ['name']], tools: ['Add', 'Remove'] },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > HotSwap', mode: 'java', height: 550, rows: w => [
		{ kind: 'heading', text: 'Java', top: 2, width: w },
		{ kind: 'box', text: 'Build project before reloading classes', top: 28, left: 0, checked: true, setting: hotSwap('buildFirst') },
		{ kind: 'box', text: 'Enable \'JVM will hang\' warning', top: 57, left: 0, checked: false },
		{ kind: 'box', text: 'Suggest HotSwap in the editor when code is modified', top: 86, left: 0, checked: true, setting: hotSwap('suggest') },
		{ kind: 'radio', text: 'Always', top: 115, left: 191, checked: false, setting: swapsAfterBuild('always') },
		{ kind: 'radio', text: 'Never', top: 115, left: 268, checked: false, setting: swapsAfterBuild('never') },
		{ kind: 'radio', text: 'Ask', top: 115, left: 339, checked: true, setting: swapsAfterBuild('ask') },
		{ kind: 'text', text: 'Reload classes after compilation:', top: 119, left: 4, room: 185 },
		{ kind: 'heading', text: 'Groovy', top: 161, width: w },
		{ kind: 'box', text: 'Enable hot-swap agent for Groovy code', top: 187, left: 0, checked: true },
		{ kind: 'comment', text: 'The program being debugged may then have trouble with serialized objects', top: 214, left: 28, width: w - 28 },
	] },
	{ path: 'Build, Execution, Deployment > Debugger > Stepping', mode: 'java', height: 702, rows: (w, page) => [
		{ kind: 'heading', text: 'Java', top: 0, width: w - 14 },
		{ kind: 'box', text: 'Always do smart step into', top: 26, left: 0, checked: true, setting: stepFilter('alwaysSmart') },
		{ kind: 'box', text: 'Skip synthetic methods', top: 59, left: 0, checked: true, setting: stepFilter('skipSynthetics') },
		{ kind: 'box', text: 'Skip constructors', top: 84, left: 0, checked: false, setting: stepFilter('skipConstructors') },
		{ kind: 'box', text: 'Skip class loaders', top: 109, left: 0, checked: true, setting: stepFilter('skipClassLoaders') },
		{ kind: 'box', text: 'Skip simple getters', top: 134, left: 0, checked: false, setting: stepFilter('skipSimpleGetters') },
		{ kind: 'box', text: 'Do not step into the classes', top: 167, left: 0, checked: true, setting: skipListedClasses },
		stepFilterTable(page, { top: 192, left: 5, width: w - 19, height: 237 }),
		{ kind: 'box', text: 'Hide stack frames using stepping filters', top: 437, left: 0, checked: true, setting: stepFilter('hideFrames') },
		{ kind: 'text', text: 'Evaluate finally blocks on pop frame and early return:', top: 470, left: 4, room: 296 },
		{ kind: 'radio', text: 'Always', top: 466, left: 302, checked: false },
		{ kind: 'radio', text: 'Never', top: 466, left: 377, checked: false },
		{ kind: 'radio', text: 'Ask', top: 466, left: 446, checked: true },
		{ kind: 'box', text: 'Resume only the current thread', top: 491, left: 0, checked: false },
		{ kind: 'heading', text: 'Kotlin', top: 533, width: w - 14 },
		{ kind: 'box', text: 'Do not step into Kotlin runtime library implementation classes', top: 559, left: 0, checked: true },
		{ kind: 'box', text: 'Always do smart step into', top: 589, left: 0, checked: true },
		{ kind: 'heading', text: 'Groovy', top: 631, width: w - 14 },
		{ kind: 'box', text: 'Do not step into specific Groovy classes', top: 657, left: 0, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -10, left: -16, width: 120, height: 567, columns: [], rows: [], tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'note', text: 'Press + to set up a Docker connection', top: 265, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Console', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Fold previous sessions in the Log console', top: -4, left: -4, checked: true },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Docker Compose', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Detect Docker Compose files by content', top: -4, left: -4, checked: true },
		{ kind: 'comment', text: 'When off, only files with a usual name such as compose.yaml or docker-compose.yml are treated as Docker Compose files.', top: 23, left: 24, width: 420, lines: 2 },
		{ kind: 'box', text: 'Enable Docker Compose service completion', top: 76, left: -4, checked: true },
		{ kind: 'box', text: 'Show popup on basic completion invocation', top: 105, left: 20, checked: true },
		{ kind: 'box', text: 'Show inline service completion hint', top: 134, left: 20, checked: true },
		{ kind: 'heading', text: '', top: 58, width: w },
	] },
	{ path: 'Build, Execution, Deployment > Docker > Docker Registry', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -12, left: -16, width: 120, height: 569, columns: [], rows: [], tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 190 },
		{ kind: 'note', text: 'Press + to set up a registry', top: 264, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Build, Execution, Deployment > Remote Jar Repositories', mode: 'java', height: 553, rows: w => [
		{ kind: 'text', text: 'Maven Jar Repositories:', top: 2, left: 0 },
		{ kind: 'button', text: 'Add', top: 28, left: w - 113, width: 116 },
		{ kind: 'table', top: 31, left: 0, width: w - 126, height: 269, columns: [], rows: [['https://repo.maven.apache.org/maven2'], ['https://repo1.maven.org/maven2'], ['https://repository.jboss.org/nexus/content/repositories/public/']], tools: [], inset: 6, rowHeight: 24, gap: 17 },
		{ kind: 'button', text: 'Edit', top: 68, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Remove', top: 108, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Reset Defaults', top: 268, left: w - 113, width: 116 },
		{ kind: 'text', text: 'Artifactory or Nexus Service URLs:', top: 311, left: 0 },
		{ kind: 'button', text: 'Add', top: 337, left: w - 113, width: 116 },
		{ kind: 'table', top: 340, left: 0, width: w - 126, height: 201, columns: [], rows: [['https://oss.sonatype.org/service/local/'], ['https://repository.jboss.org/nexus/service/local/']], tools: [], inset: 6, rowHeight: 24, gap: 17 },
		{ kind: 'button', text: 'Edit', top: 377, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Remove', top: 417, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Test', top: 457, left: w - 113, width: 116 },
		{ kind: 'button', text: 'Reset Defaults', top: 509, left: w - 113, width: 116 },
	] },
	{ path: 'Tools > Build Tools', mode: 'database', height: 200, rows: w => [
		{ kind: 'box', text: 'Sync project after changes in the build scripts:', top: -2, left: -4, checked: true },
		{ kind: 'radio', text: 'Any changes', top: 27, left: 20, checked: false },
		{ kind: 'radio', text: 'External changes', top: 56, left: 20, checked: true },
		{ kind: 'comment', text: 'Edits made by version control or by another program.', top: 83, left: 48, width: w - 48 },
	] },
	{ path: 'Tools > Compose Resources', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Emmet-Like Templates', top: 0, width: w },
		{ kind: 'combo', text: 'Expand the Compose resources abbreviation with:', nameLeft: 24, top: 26, at: 296, width: 103, value: 'Tab' },
	] },
	{ path: 'Tools > Coverage', mode: 'database', height: 207, rows: w => [
		{ kind: 'heading', text: 'When New Coverage Is Gathered', top: 2, width: w },
		{ kind: 'radio', text: 'Show options before applying coverage to the editor', top: 27, left: 20, checked: true },
		{ kind: 'radio', text: 'Do not apply collected coverage', top: 56, left: 20, checked: false },
		{ kind: 'radio', text: 'Replace active suites with the new one', top: 85, left: 20, checked: false },
		{ kind: 'radio', text: 'Add to the active suites', top: 114, left: 20, checked: false },
		{ kind: 'box', text: 'Activate Coverage View', top: 143, left: 20, checked: true },
		{ kind: 'box', text: 'Show coverage in the project view', top: 172, left: 20, checked: true },
	] },
	{ path: 'Tools > Debugger', mode: 'database', height: 265, rows: () => [
		{ kind: 'box', text: 'Show debug window on breakpoint', top: 2, left: 0, checked: true, setting: showDebugWindow },
		{ kind: 'box', text: 'Focus application on breakpoint', top: 31, left: 24, checked: true, setting: focusOnBreakpoint },
		{ kind: 'box', text: 'Hide debug window on process termination', top: 60, left: 0, checked: false, setting: debugging('hideWindowOnEnd') },
		{ kind: 'box', text: 'Scroll execution point to center', top: 89, left: 0, checked: false, setting: debugging('centerExecutionPoint') },
		{ kind: 'box', text: 'Click line number to perform run to cursor', top: 118, left: 0, checked: true, setting: debugging('runToCursorByNumber') },
		{ kind: 'text', text: 'Remove breakpoint:', top: 151, left: 4 },
		{ kind: 'radio', text: 'Click with left mouse button', top: 172, left: 24, checked: true, setting: removesBreakpoint('click') },
		{ kind: 'radio', text: 'Drag to the editor or click with middle mouse button', top: 201, left: 24, checked: false, setting: removesBreakpoint('drag') },
		{ kind: 'box', text: 'Confirm removal of conditional or logging breakpoints', top: 230, left: 24, checked: false, setting: debugging('confirmRemoval') },
	] },
	{ path: 'Tools > Debugger > Data Views', mode: 'database', height: 230, rows: w => [
		{ kind: 'box', text: 'Sort values alphabetically', top: -4, left: -4, checked: false, setting: debugging('sortValues') },
		{ kind: 'box', text: 'Enable auto expressions in Variables view', top: 25, left: -4, checked: true, setting: debugging('autoExpressions') },
		{ kind: 'heading', text: 'Editor', top: 78, width: w },
		{ kind: 'box', text: 'Show values inline', top: 103, left: 20, checked: true, setting: inlineValues },
		{ kind: 'field', text: 'Value tooltip delay (ms):', nameLeft: 158, top: 133, at: 293, width: 50, nameDy: 8, value: '700', setting: tooltipDelay, enabledBy: 'rocketbrain.debug.valueTooltip' },
		{ kind: 'box', text: 'Show value tooltip.', top: 137, left: 20, checked: true, room: 136, setting: debugging('valueTooltip') },
		{ kind: 'comment', text: 'Hold Alt to show or hide a value when this is off', top: 170, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show value tooltip on code selection', top: 195, left: 20, checked: false, setting: debugging('valueTooltipOnSelection') },
	] },
	{ path: 'Tools > Debugger > Stepping', mode: 'database', height: 200, rows: w => [
		{ kind: 'combo', text: 'Stepping mode:', nameLeft: 5, top: 31, at: 91, width: 93, value: 'Graceful' },
		{ kind: 'box', text: '', aria: 'Pause at begin', top: 65, left: 91, checked: false },
		{ kind: 'text', text: 'Pause at begin:', top: 68, left: 5, room: 84 },
		{ kind: 'heading', text: 'Oracle', top: 0, width: w },
	] },
	{ path: 'Tools > Diagrams', mode: 'java', height: 556, rows: () => [
		{ kind: 'text', text: 'Select categories that will be enabled on showing the diagram', top: 0, left: 0 },
		{ kind: 'table', top: 23, left: 0, width: 261, height: 524, columns: [], rows: [], tools: [], empty: 'Nothing to show', emptyTop: 193 },
		{ kind: 'combo', text: 'Default scope:', nameLeft: 271, top: 26, at: 351, width: 220, value: 'All' },
		{ kind: 'heading', text: 'Appearance', top: 77, left: 271, width: 297 },
		{ kind: 'combo', text: 'Node item style:', nameLeft: 295, top: 103, at: 463, width: 108, value: 'With types aligned' },
		{ kind: 'field', text: 'Shorten node items on length:', nameLeft: 295, top: 143, at: 463, width: 108, nameDy: 8, value: '60' },
		{ kind: 'box', text: 'Show grid by default', top: 182, left: 291, checked: true },
		{ kind: 'box', text: 'Enable animations', top: 211, left: 291, checked: true },
		{ kind: 'box', text: 'Enable node items syntax highlighting', top: 240, left: 291, checked: true },
		{ kind: 'heading', text: 'Layout', top: 293, left: 271, width: 297 },
		{ kind: 'combo', text: 'Default layout:', nameLeft: 295, top: 319, at: 444, width: 127, value: 'Hierarchic Compact' },
		{ kind: 'combo', text: 'Layout on category switch:', nameLeft: 295, top: 359, at: 444, width: 127, value: 'With light layouter' },
		{ kind: 'field', text: 'Layout animation duration:', nameLeft: 295, top: 399, at: 444, width: 127, nameDy: 8, value: '1500' },
		{ kind: 'box', text: 'Fit content after layout', top: 438, left: 291, checked: true },
		{ kind: 'box', text: 'Do relayout when new elements were added', top: 467, left: 291, checked: true },
	] },
	{ path: 'Tools > Diagrams', mode: 'database', height: 556, rows: () => [
		{ kind: 'text', text: 'Select categories that will be enabled on showing the diagram', top: 0, left: 0 },
		{ kind: 'table', top: 23, left: 0, width: 242, height: 524, columns: [], rows: [['Show Difference'], ['Details'], ['Database Schema Diagram'], ['Key columns'], ['Columns'], ['Virtual foreign keys'], ['Comments'], ['Graphical Explain Plan'], ['Attributes']], tools: [], checks: [true, true, true, true, true, true, true, true, true], levels: [0, 1, 0, 1, 1, 1, 1, 0, 1], inset: 4 },
		{ kind: 'combo', text: 'Default scope:', nameLeft: 252, top: 26, at: 332, width: 220, value: 'All' },
		{ kind: 'heading', text: 'Appearance', top: 77, left: 252, width: 297 },
		{ kind: 'combo', text: 'Node item style:', nameLeft: 276, top: 103, at: 444, width: 108, value: 'With types aligned' },
		{ kind: 'field', text: 'Shorten node items on length:', nameLeft: 276, top: 143, at: 444, width: 108, nameDy: 8, value: '60' },
		{ kind: 'box', text: 'Show grid by default', top: 182, left: 272, checked: true },
		{ kind: 'box', text: 'Enable animations', top: 211, left: 272, checked: true },
		{ kind: 'box', text: 'Enable node items syntax highlighting', top: 240, left: 272, checked: true },
		{ kind: 'heading', text: 'Layout', top: 293, left: 252, width: 297 },
		{ kind: 'combo', text: 'Default layout:', nameLeft: 276, top: 319, at: 425, width: 127, value: 'Hierarchic Compact' },
		{ kind: 'combo', text: 'Layout on category switch:', nameLeft: 276, top: 359, at: 425, width: 127, value: 'With light layouter' },
		{ kind: 'field', text: 'Layout animation duration:', nameLeft: 276, top: 399, at: 425, width: 127, nameDy: 8, value: '1500' },
		{ kind: 'box', text: 'Fit content after layout', top: 438, left: 272, checked: true },
		{ kind: 'box', text: 'Do relayout when new elements were added', top: 467, left: 272, checked: true },
	] },
	{ path: 'Tools > Diff & Merge', height: 296, rows: w => [
		{ kind: 'heading', text: 'Diff', top: 0, width: w },
		{ kind: 'slider', text: '', aria: 'Context lines', top: 29, at: 103, width: 200, ticks: ['1', '2', '4', '8', 'Disable'], value: 2, setting: contextLines },
		{ kind: 'text', text: 'Context lines:', top: 32, left: 24 },
		{ kind: 'box', text: 'Go to the next file after reaching last change', top: 85, left: 20, checked: true },
		{ kind: 'combo', text: 'Include diffs in navigation history:', nameLeft: 24, top: 115, at: 220, width: 170, value: 'Until the diff is closed' },
		{ kind: 'heading', text: 'Merge', top: 178, width: w },
		{ kind: 'box', text: 'Automatically apply non-conflicting changes', top: 203, left: 20, checked: false, setting: { key: 'rocketbrain.merge.applyNonConflicting' } },
		{ kind: 'box', text: 'Automatically resolve conflicts in import statements', top: 232, left: 20, checked: false, setting: { key: 'rocketbrain.merge.resolveImports' } },
		{ kind: 'box', text: 'Highlight modified lines in gutter', top: 261, left: 20, checked: true },
	] },
	{ path: 'Tools > Diff & Merge > External Diff Tools', height: 575, rows: w => [
		{ kind: 'box', text: 'Enable external tools', top: -4, left: -4, checked: false, setting: { key: 'rocketbrain.externalDiff.enabled', redraws: true } },
		{ kind: 'text', text: 'Configure external tools:', top: 29, left: 24 },
		{ kind: 'table', top: 52, left: 24, width: w - 38, height: 239, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit'], empty: 'Nothing to show', emptyTop: 144 },
		{ kind: 'note', text: 'Configure external diff/merge tools associated with a file type:', top: 323, left: 24, width: w - 24 },
		{ kind: 'table', top: 346, left: 24, width: w - 38, height: 220, columns: ['File Type', 'Diff Tool', 'Merge Tool'], rows: [['Default', 'Built-in', 'Built-in']], tools: ['Add', 'Remove'], grid: '1fr 1fr 1fr', rowHeight: 21 },
	] },
	{ path: 'Tools > Features Suggester', height: 425, rows: w => [
		{ kind: 'note', text: 'The actions below are pointed out when one of them would be quicker than the steps just taken.', top: 0, left: 0, width: w, lines: 2 },
		{ kind: 'box', text: 'Show suggestions for the following actions:', top: 42, left: -4, checked: false },
		{ kind: 'box', text: 'Comment with line comments', top: 71, left: 20, checked: false },
		{ kind: 'box', text: 'Introduce variables', top: 100, left: 20, checked: false },
		{ kind: 'box', text: 'Paste from history', top: 129, left: 20, checked: false },
		{ kind: 'box', text: 'Quick Evaluate', top: 158, left: 20, checked: false },
		{ kind: 'box', text: 'Surround with', top: 187, left: 20, checked: false },
		{ kind: 'box', text: 'Unwrap', top: 216, left: 20, checked: false },
		{ kind: 'box', text: 'File structure', top: 245, left: 20, checked: false },
		{ kind: 'box', text: 'Show the completion popup', top: 274, left: 20, checked: false },
		{ kind: 'box', text: 'Choose a lookup item and replace', top: 303, left: 20, checked: false },
		{ kind: 'box', text: 'Run to cursor', top: 332, left: 20, checked: false },
		{ kind: 'box', text: 'Edit a breakpoint', top: 361, left: 20, checked: false },
		{ kind: 'box', text: 'Mute breakpoints', top: 390, left: 20, checked: false },
	] },
	{ path: 'Tools > Features Trainer', mode: 'java', height: 200, rows: () => [
		{ kind: 'combo', text: 'Learning main programming language', nameLeft: 0, top: -3, at: 211, width: 92, value: 'Java' },
		{ kind: 'button', text: 'Reset Lessons Progress', top: 37, left: -3, width: 156 },
		{ kind: 'box', text: 'Show notifications on new lessons', top: 76, left: -4, checked: true },
	] },
	{ path: 'Tools > Features Trainer', mode: 'database', height: 200, rows: () => [
		{ kind: 'combo', text: 'Learning main programming language', nameLeft: 0, top: -3, at: 211, width: 92, value: 'SQL' },
		{ kind: 'button', text: 'Reset Lessons Progress', top: 37, left: -3, width: 156 },
		{ kind: 'box', text: 'Show notifications on new lessons', top: 76, left: -4, checked: true },
	] },
	{ path: 'Tools > HTTP Client', mode: 'java', height: 200, rows: w => [
		{ kind: 'field', text: 'Custom HTTP methods:', nameLeft: 0, top: -1, at: 131, width: w - 131, nameDy: 8, icons: ['screen-full'], setting: httpMethods },
		{ kind: 'comment', text: 'More methods, separated by commas', top: 36, left: 134, width: w - 134 },
	] },
	{ path: 'Tools > Qodana', mode: 'java', height: 589, rows: w => [
		{ kind: 'text', text: 'Log in to Qodana', top: 4, left: 0 },
		{ kind: 'button', text: 'Log In', top: 35, left: 0, width: 78 },
		{ kind: 'field', text: 'Qodana URL:', nameLeft: 0, top: 78, at: 73, width: 336, nameDy: 8, value: 'qodana.cloud' },
		{ kind: 'note', text: 'Qodana runs code inspections on a CI server and reports what they find.', top: 202, left: 0, width: w, lines: 3 },
		{ kind: 'text', text: 'Explore Qodana', top: 265, left: 0, link: true },
		{ kind: 'heading', text: '', top: 113, width: w },
	] },
	{ path: 'Tools > Rsync', mode: 'database', height: 244, rows: w => [
		{ kind: 'field', text: 'Rsync executable path:', nameLeft: 0, top: -3, at: 126, width: w - 126, nameDy: 8, value: 'rsync', icons: ['folder'] },
		{ kind: 'field', text: 'Rsync options:', nameLeft: 0, top: 37, at: 126, width: w - 218, nameDy: 8, value: '-zar', icons: ['screen-full'] },
		{ kind: 'text', text: 'Restore Defaults', top: 45, left: w - 89, link: true, room: 89 },
		{ kind: 'text', text: 'Rsync Options List', top: 74, left: 129, link: true },
		{ kind: 'field', text: 'Shell executable path:', nameLeft: 0, top: 100, at: 126, width: w - 126, nameDy: 8, value: 'ssh', icons: ['folder'] },
		{ kind: 'comment', text: 'The program rsync connects over SSH with', top: 137, left: 129, width: w - 129 },
		{ kind: 'button', text: 'Test Connection', top: 161, left: -3, width: 121 },
		{ kind: 'tool', icon: 'info', label: 'Note', top: 204, left: 0, size: 16 },
		{ kind: 'comment', text: 'On Windows, use the rsync and OpenSSH of Cygwin.\nGive their full paths.', top: 204, left: 22, width: 530, lines: 2 },
	] },
	// Drawn by rocketbrainSshConfigurations.ts. These are its names for the search of Settings.
	{ path: 'Tools > SSH Configurations', mode: 'database', height: 550, rows: () => ['Host', 'Port', 'Username', 'Authentication type', 'Private key file', 'Passphrase', 'Visible only for this project', 'Test Connection'].map((text, at) => ({ kind: 'text' as const, text, top: at * 24, left: 0 })) },
	{ path: 'Tools > Shared Indexes', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Project Shared Indexes', top: 0, width: w },
		{ kind: 'note', text: 'No shared indexes are set up for this project.', top: 29, left: 24, width: w - 24 },
	] },
	{ path: 'Tools > Startup Tasks', mode: 'java', height: 549, rows: w => [
		{ kind: 'text', text: 'To be started on project opening:', top: 2, left: 0 },
		{ kind: 'note', text: 'Run tasks and tools via run configurations', top: 2, left: 0, width: w, end: true },
		{ kind: 'table', top: 23, left: 0, width: w, height: 517, columns: ['Run Configuration', 'Shared'], rows: [], tools: ['Add', 'Remove', 'Edit'], grid: '1fr 56px', empty: 'Nothing runs when the project opens', emptyTop: 224 },
	] },
	{ path: 'Tools > Web Browsers and Preview', height: 665, rows: (w, page) => [
		{ kind: 'table', top: 0, left: 0, width: w - 14, height: 248, columns: ['', 'Name', 'Family', 'Path'], rows: [['Chrome', 'Chrome', 'chrome'], ['Firefox', 'Firefox', 'firefox'], ['Safari', 'Safari', 'safari'], ['Opera', 'Chrome', 'opera'], ['Internet Explorer', 'Internet Explorer', 'iexplore'], ['Edge', 'Chrome', 'msedge']], checks: [true, true, false, false, false, true], tools: ['Add', 'Remove', 'Edit', 'Up', 'Down', 'Duplicate'], grid: '29px 1fr 1fr 1fr', checkColumn: true, rowHeight: 28, inset: 1 },
		{ kind: 'combo', text: 'Default Browser:', nameLeft: 0, top: 257, at: 91, width: 132, value: 'System default', setting: defaultBrowser(page) },
		{ kind: 'field', text: '', aria: 'Path to the default browser', top: 257, at: 233, width: w - 244, icons: ['folder'], setting: browserPath, enabledBy: () => browserIsCustom(page) },
		{ kind: 'heading', text: 'Show browser popup in the editor', top: 320, width: w - 14 },
		{ kind: 'box', text: 'For HTML files', top: 345, left: 20, checked: true },
		{ kind: 'box', text: 'For XML files', top: 374, left: 20, checked: false },
		{ kind: 'heading', text: 'Reload behavior', top: 427, width: w - 14 },
		{ kind: 'combo', text: 'Reload page in browser:', nameLeft: 24, top: 453, at: 198, width: 113, value: 'On Save' },
		{ kind: 'combo', text: 'Reload page in built-in preview:', nameLeft: 24, top: 493, at: 198, width: 113, value: 'On Save' },
		{ kind: 'heading', text: 'Built-in Server', top: 536, width: w - 14 },
		{ kind: 'field', text: 'Port:', nameLeft: 24, top: 563, at: 55, width: 93, nameDy: 7, value: '63342', spinner: true },
		{ kind: 'box', text: 'Can accept external connections', top: 601, left: 20, checked: false },
		{ kind: 'box', text: 'Allow unsigned requests', top: 630, left: 20, checked: false },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 572, left: 162, size: 16 },
	] },
	{ path: 'Tools > XPath Viewer', height: 275, rows: w => [
		{ kind: 'heading', text: 'Settings', top: 0, width: w },
		{ kind: 'box', text: 'Scroll first hit into visible area', top: 25, left: 20, checked: true },
		{ kind: 'box', text: 'Use node at cursor as context node', top: 54, left: 20, checked: true },
		{ kind: 'box', text: 'Highlight only start tag instead of whole tag content', top: 83, left: 20, checked: true },
		{ kind: 'box', text: 'Add error stripe markers for each result', top: 112, left: 20, checked: true },
		{ kind: 'heading', text: 'Colors', top: 165, width: w },
		{ kind: 'field', text: 'Highlight color:', nameLeft: 24, top: 191, at: 134, width: 69, nameDy: 8, value: 'FFD578', color: true },
		{ kind: 'field', text: 'Context node color:', nameLeft: 24, top: 231, at: 134, width: 69, nameDy: 8, value: 'C2FFD4', color: true },
	] },
	{ path: 'Backup and Sync', height: 200, rows: w => [
		{ kind: 'note', text: 'Keep settings, keymaps, plugins and tools the same on every computer.', top: 0, left: 0, width: w },
		{ kind: 'button', text: 'Log in with JetBrains Account…', top: 26, left: -3, width: 203 },
	] },
	{ path: 'Languages & Frameworks > JavaFX', mode: 'java', height: 200, rows: () => [
		{ kind: 'field', text: 'Path to SceneBuilder:', nameLeft: 0, top: -3, at: 118, width: 402, nameDy: 8, icons: ['folder'] },
	] },
	{ path: 'Languages & Frameworks > JavaScript', mode: 'java', height: 200, rows: w => [
		{ kind: 'combo', text: 'JavaScript language version', nameLeft: 0, top: 5, at: 158, width: 134, value: 'ECMAScript 6+' },
		{ kind: 'button', text: '...', top: 5, left: 292, width: 34 },
		{ kind: 'text', text: 'Configure code completion settings', top: 60, left: 0, link: true, open: 'Editor > General > Code Completion' },
		{ kind: 'note', text: 'ES2015 and later, JSX and some\nproposed syntax', top: 6, left: 339, width: w - 339, lines: 2 },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Code Quality Tools', mode: 'java', height: 200, rows: () => [
		{ kind: 'text', text: 'ESLint', top: 2, left: 24, link: true, open: 'Languages & Frameworks > JavaScript > Code Quality Tools > ESLint' },
		{ kind: 'text', text: 'JSHint', top: 23, left: 24, link: true, open: 'Languages & Frameworks > JavaScript > Code Quality Tools > JSHint' },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Code Quality Tools > ESLint', mode: 'java', height: 200, rows: w => [
		{ kind: 'radio', text: 'Disable ESLint', top: 2, left: 0, checked: true },
		{ kind: 'radio', text: 'Automatic ESLint configuration', top: 31, left: 0, checked: false, room: 195 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 35, left: 197, size: 16 },
		{ kind: 'radio', text: 'Manual ESLint configuration', top: 60, left: 0, checked: false },
		{ kind: 'field', text: 'Run for files:', nameLeft: 4, top: 92, at: 75, width: w - 75, nameDy: 8, value: '**/*.{js,ts,jsx,tsx,cjs,cts,mjs,mts,html,vue}' },
		{ kind: 'text', text: 'Use a glob pattern, for example, **/*.{js,ts}', top: 129, left: 78 },
		{ kind: 'box', text: 'Run eslint --fix on save', top: 154, left: 0, checked: false, room: 167 },
		{ kind: 'text', text: 'All actions on save…', top: 158, left: 169, link: true, open: 'Tools > Actions on Save' },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Code Quality Tools > JSHint', mode: 'java', height: 550, rows: w => [
		{ kind: 'box', text: 'Enable', top: 2, left: 0, checked: false },
		{ kind: 'combo', text: 'JSHint package:', nameLeft: 24, top: 30, at: 112, width: w - 146, value: '' },
		{ kind: 'button', text: '...', top: 30, left: w - 34, width: 34 },
		{ kind: 'box', text: 'Use config files', top: 69, left: 20, checked: false },
		{ kind: 'table', top: 104, left: 24, width: 367, height: 437, columns: [], rows: [['Enforcing options'], ['Bitwise operators', 'bitwise'], ['Names that are neither camelCase nor UPPER_CASE', 'camelcase'], ['Blocks without {}', 'curly'], ['Everything the strictest settings report', 'enforceall'], ['== and != in place of === and !==', 'eqeqeq'], ['Code that ES3 does not allow', 'es3'], ['Code that ES5 does not allow', 'es5'], ['for..in without a check of the property\'s owner', 'forin'], ['Changes to the prototypes of built-in objects', 'freeze'], ['Functions called at once without parentheses around them', 'immed'], ['Constructors whose names do not start with a capital', 'newcap'], ['arguments.caller and arguments.callee', 'noarg'], ['The comma operator', 'nocomma'], ['Empty blocks', 'noempty'], ['Non-breaking spaces', 'nonbsp'], ['new used only for its side effects', 'nonew'], ['Variables that are not declared', 'undef'], ['var statements', 'varstmt'], ['ECMAScript version: any', 'esversion'], ['Use before the definition: false', 'latedef'], ['Variables that are never used: false', 'unused'], ['Indentation: any', 'indent'], ['Quotation marks: false', 'quotmark'], ['Most parameters of a function: any', 'maxparams'], ['Deepest nesting of blocks: any', 'maxdepth'], ['Most statements in a function: any', 'maxstatements'], ['Highest cyclomatic complexity: any', 'maxcomplexity'], ['Longest line: any', 'maxlen'], ['Allow a variable outside the block it is declared in', 'funcscope'], ['Names that later versions of JavaScript define', 'futurehostile'], ['Allow strict mode for a whole file', 'globalstrict'], ['Allow the __iterator__ property', 'iterator'], ['Allow unknown results of typeof', 'notypeof'], ['Allow a variable to hide another one', 'shadow'], ['Parentheses that are not needed', 'singleGroups'], ['Most errors: 50', 'maxerr'], ['Names known beforehand, separated by commas', 'predef (globals)'], ['Relaxing options'], ['++ and --', 'plusplus'], ['Code outside strict mode', 'strict'], ['Allow missing semicolons', 'asi'], ['Allow assignments inside conditions', 'boss'], ['Allow debugger statements', 'debug'], ['Allow gaps in arrays, as ES3 has them', 'elision'], ['Allow == null', 'eqnull'], ['EcmaScript.next', 'esnext'], ['Allow eval', 'evil'], ['Allow expressions as statements', 'expr'], ['Allow a one-line block to end without a semicolon', 'lastsemic'], ['Allow line breaks in unsafe places', 'laxbreak'], ['Allow lines that start with a comma', 'laxcomma'], ['Allow functions inside loops', 'loopfunc'], ['Expect Mozilla\'s JavaScript extensions', 'moz'], ['Allow strings over several lines', 'multistr'], ['Allow the __proto__ property', 'proto'], ['Allow addresses that start with javascript:', 'scripturl'], ['Allow [] where a dot would do', 'sub'], ['Allow unusual uses of new', 'supernew'], ['Allow this in places strict mode warns about', 'validthis'], ['Allow the with statement', 'withstmt'], ['Allow generators without yield', 'noyield'], ['Environments'], ['Browser', 'browser'], ['Browserify', 'browserify'], ['CouchDB', 'couch'], ['Development', 'devel'], ['Dojo Toolkit', 'dojo'], ['Jasmine', 'jasmine'], ['jQuery', 'jquery'], ['Mocha', 'mocha'], ['ECMAScript 6 module', 'module'], ['MooTools', 'mootools'], ['Node.js', 'node'], ['Escape and unescape', 'nonstandard'], ['PhantomJS', 'phantom'], ['Prototype', 'prototypejs'], ['QUnit', 'qunit'], ['Rhino', 'rhino'], ['ShellJS', 'shelljs'], ['Typed arrays', 'typed'], ['Web Worker', 'worker'], ['Windows Script Host', 'wsh'], ['YUI', 'yui'], ['Spaces at the end of a line', 'trailing'], ['Work with Google Closure Compiler', 'gcl'], ['Allow tabs and spaces together for alignment', 'smarttabs'], ['_ at the start or end of a name', 'nomen'], ['More than one var statement in a function', 'onevar'], ['Stop at the first error', 'passfail'], ['Untidy spaces', 'white']], tools: [], checks: [false, true, false, true, false, true, false, false, true, false, false, false, true, false, true, false, true, true, false, true, true, true, true, true, true, true, true, true, true, false, false, false, false, false, false, false, true, true, false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], mixed: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false], levels: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], aside: true, inset: 1, rowHeight: 24, scroll: true },
		{ kind: 'note', text: 'Each of these makes JSHint\nstricter when it is on.', top: 105, left: 411, width: w - 411, lines: 2 },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Libraries', mode: 'java', height: 550, rows: w => [
		{ kind: 'text', text: 'Libraries:', top: 11, left: 0 },
		{ kind: 'table', top: 30, left: 0, width: 433, height: 511, columns: ['Enabled', 'Name', 'Type'], rows: [['HTML', 'Predefined'], ['HTTP Pre-Request and Response Handler', 'Predefined']], checks: [true, false], tools: [], grid: '59px 1fr 67px', checkColumn: true },
		{ kind: 'button', text: 'Add…', top: 30, left: w - 128, width: 128 },
		{ kind: 'button', text: 'Edit…', top: 69, left: w - 128, width: 128 },
		{ kind: 'button', text: 'Remove', top: 108, left: w - 128, width: 128 },
		{ kind: 'button', text: 'Download…', top: 147, left: w - 128, width: 128 },
		{ kind: 'button', text: 'Manage Scopes…', top: 196, left: w - 128, width: 128 },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Prettier', mode: 'java', height: 241, rows: w => [
		{ kind: 'radio', text: 'Disable Prettier', top: -2, left: -4, checked: true },
		{ kind: 'radio', text: 'Automatic Prettier configuration', top: 27, left: -4, checked: false, room: 206 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 31, left: 204, size: 16 },
		{ kind: 'radio', text: 'Manual Prettier configuration', top: 56, left: -4, checked: false },
		{ kind: 'field', text: 'Run for files:', nameLeft: 0, top: 86, at: 71, width: w - 71, nameDy: 8, value: '**/*.{js,ts,jsx,tsx,cjs,cts,mjs,mts,json,vue,astro}' },
		{ kind: 'text', text: 'Use a glob pattern, for example, **/*.{js,ts}', top: 123, left: 74 },
		{ kind: 'box', text: 'Run on save', top: 148, left: -4, checked: false },
		{ kind: 'box', text: 'Run on paste', top: 177, left: -4, checked: true },
		{ kind: 'box', text: 'Prefer Prettier configuration to IDE code style', top: 206, left: -4, checked: true },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Storybook', mode: 'java', height: 200, rows: w => [
		{ kind: 'button', text: 'Reset Dismissed Suggestions', top: -1, left: -3, width: 189 },
		{ kind: 'comment', text: 'The plugin for Storybook is offered once more in this project.', top: 36, left: 0, width: w },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Vite', mode: 'java', height: 200, rows: () => [
		{ kind: 'text', text: 'Detect Vite configuration files for module resolution:', top: 2, left: 0 },
		{ kind: 'radio', text: 'Disabled', top: 23, left: 0, checked: false },
		{ kind: 'radio', text: 'Automatically', top: 52, left: 0, checked: true, room: 100 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 56, left: 102, size: 16 },
		{ kind: 'radio', text: 'Manually', top: 81, left: 0, checked: false },
	] },
	{ path: 'Languages & Frameworks > JavaScript > Webpack', mode: 'java', height: 200, rows: () => [
		{ kind: 'text', text: 'Detect Webpack configuration files for module resolution:', top: 2, left: 0 },
		{ kind: 'radio', text: 'Disabled', top: 23, left: 0, checked: false },
		{ kind: 'radio', text: 'Automatically', top: 52, left: 0, checked: true, room: 100 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 56, left: 102, size: 16 },
		{ kind: 'radio', text: 'Manually', top: 81, left: 0, checked: false },
	] },
	{ path: 'Languages & Frameworks > JavaScript Runtime', mode: 'java', height: 200, rows: w => [
		{ kind: 'combo', text: 'Preferred runtime:', nameLeft: 0, top: -1, at: 101, width: w - 120, value: 'Node.js' },
		{ kind: 'combo', text: 'Package manager:', nameLeft: 0, top: 39, at: 101, width: w - 132, value: 'npm' },
		{ kind: 'button', text: '...', top: 39, left: w - 31, width: 34 },
		{ kind: 'heading', text: 'Node.js', top: 102, width: w },
		{ kind: 'combo', text: 'Node runtime:', nameLeft: 24, top: 128, at: 105, width: w - 136, value: 'node' },
		{ kind: 'button', text: '...', top: 128, left: w - 31, width: 34 },
		{ kind: 'box', text: 'Coding assistance for Node.js', top: 165, left: 24, checked: false },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 8, left: w - 15, size: 16 },
	] },
	{ path: 'Languages & Frameworks > JVM Logging', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Java', top: 2, width: w },
		{ kind: 'field', text: 'Variable name:', nameLeft: 24, top: 28, at: 107, width: 245, nameDy: 8, value: 'log' },
		{ kind: 'combo', text: 'Logger:', nameLeft: 24, top: 68, at: 107, width: 245, value: 'Unspecified' },
	] },
	{ path: 'Languages & Frameworks > Kotlin', mode: 'java', height: 200, rows: () => [
		{ kind: 'text', text: 'Kotlin Scripting', top: 0, left: -2, link: true, open: 'Languages & Frameworks > Kotlin > Kotlin Scripting' },
	] },
	{ path: 'Languages & Frameworks > Kotlin > Kotlin Scripting', mode: 'java', height: 497, rows: w => [
		{ kind: 'note', text: 'Script definitions come from plugins, from marker files on the\nclasspath and from the classes named below.', top: 4, left: 0, width: w, lines: 2 },
		{ kind: 'button', text: 'Reload definitions', top: 4, left: w - 150, width: 150 },
		{ kind: 'table', top: 50, left: 0, width: w, height: 159, columns: [], rows: [['MainKtsScript', '.main.kts · Plugin · Kotlin'], ['Kotlin Scratch', '.kts · Plugin · Kotlin'], ['Kotlin Script', '.kts · Plugin · Kotlin']], tools: ['Up', 'Down'], under: true, rowHeight: 44, inset: 0 },
		{ kind: 'comment', text: 'A script takes the first enabled definition that fits it.', top: 217, left: 0, width: w },
		{ kind: 'heading', text: 'Manual Definition Loading', top: 255, width: w },
		{ kind: 'text', text: 'Definition classes', top: 288, left: 0, room: 99 },
		{ kind: 'comment', text: 'For definitions that come without a marker file.', top: 291, left: 107, width: w - 107 },
		{ kind: 'table', top: 309, left: 0, width: w, height: 71, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit'], empty: 'No classes added', emptyTop: 345 },
		{ kind: 'text', text: 'Definition classpath', top: 396, left: 0, room: 112 },
		{ kind: 'comment', text: 'The folders and JARs these classes are in.', top: 399, left: 120, width: w - 120 },
		{ kind: 'table', top: 417, left: 0, width: w, height: 71, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit', 'Folder'], empty: 'No folders or JARs added', emptyTop: 453 },
	] },
	{ path: 'Languages & Frameworks > Ktor', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Create run configuration automatically', top: -2, left: -4, checked: false },
	] },
	{ path: 'Languages & Frameworks > Language Servers', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -10, left: -16, width: 121, height: 534, columns: [], rows: [], tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 180 },
		{ kind: 'note', text: 'Choose a language server on the left to edit it', top: 265, left: 106, width: w - 106, center: true },
		{ kind: 'text', text: 'More via plugins…', top: 531, left: 4, link: true },
	] },
	{ path: 'Languages & Frameworks > Lombok', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Automatically add \'-Djps.track.ap.dependencies=false\' compile option for old (<1.18.16) lombok version', top: 2, left: 0, checked: true },
	] },
	{ path: 'Languages & Frameworks > Markdown', mode: 'java', height: 559, rows: w => [
		{ kind: 'combo', text: 'Preview layout:', nameLeft: 0, top: -3, at: 121, width: 218, value: 'Split vertically' },
		{ kind: 'combo', text: 'Preview font size:', nameLeft: 0, top: 45, at: 121, width: 92, value: '13', setting: previewFontSize },
		{ kind: 'box', text: 'Sync scroll in the editor and preview', top: 84, left: -4, checked: true, setting: previewScroll },
		{ kind: 'box', text: 'Align table cells visually', top: 113, left: -4, checked: true },
		{ kind: 'comment', text: 'Wide characters do not move the columns', top: 140, left: 24, width: w - 24 },
		{ kind: 'box', text: 'Inject languages in code fences', top: 165, left: -4, checked: true },
		{ kind: 'box', text: 'Show errors in code fences', top: 194, left: -4, checked: false },
		{ kind: 'box', text: 'Strip trailing spaces in Markdown files on save', top: 223, left: -4, checked: false },
		{ kind: 'box', text: 'Group documents with the same name, but different extensions (.md, .html, .docx, .pdf)', top: 252, left: -4, checked: false },
		{ kind: 'box', text: 'Detect commands that can be run right from Markdown files', top: 281, left: -4, checked: true },
		{ kind: 'combo', text: 'Run commands from:', nameLeft: 0, top: 311, at: 121, width: 218, value: '' },
		{ kind: 'text', text: 'Markdown Extensions:', top: 362, left: 0 },
		{ kind: 'box', text: 'PlantUML', top: 383, left: 20, checked: false },
		{ kind: 'text', text: 'Install', top: 387, left: 128, link: true },
		{ kind: 'heading', text: 'Custom CSS', top: 435, left: -3, width: w - 11, folded: true },
		{ kind: 'heading', text: 'Pandoc Settings', top: 484, left: -3, width: w - 11, folded: true },
		{ kind: 'comment', text: 'What the editor does while you type is set on the Smart Keys page', top: 534, left: 0, width: w, open: 'Editor > General > Smart Keys > Markdown' },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 388, left: 106, size: 16 },
	] },
	{ path: 'Languages > Markdown', mode: 'database', height: 559, rows: w => [
		{ kind: 'combo', text: 'Preview layout:', nameLeft: 0, top: -3, at: 121, width: 218, value: 'Split vertically' },
		{ kind: 'combo', text: 'Preview font size:', nameLeft: 0, top: 45, at: 121, width: 92, value: '13', setting: previewFontSize },
		{ kind: 'box', text: 'Sync scroll in the editor and preview', top: 84, left: -4, checked: true, setting: previewScroll },
		{ kind: 'box', text: 'Align table cells visually', top: 113, left: -4, checked: true },
		{ kind: 'comment', text: 'Wide characters do not move the columns', top: 140, left: 24, width: w - 24 },
		{ kind: 'box', text: 'Inject languages in code fences', top: 165, left: -4, checked: true },
		{ kind: 'box', text: 'Show errors in code fences', top: 194, left: -4, checked: false },
		{ kind: 'box', text: 'Strip trailing spaces in Markdown files on save', top: 223, left: -4, checked: false },
		{ kind: 'box', text: 'Group documents with the same name, but different extensions (.md, .html, .docx, .pdf)', top: 252, left: -4, checked: false },
		{ kind: 'box', text: 'Detect commands that can be run right from Markdown files', top: 281, left: -4, checked: true },
		{ kind: 'combo', text: 'Run commands from:', nameLeft: 0, top: 311, at: 121, width: 218, value: '' },
		{ kind: 'text', text: 'Markdown Extensions:', top: 362, left: 0 },
		{ kind: 'box', text: 'PlantUML', top: 383, left: 20, checked: false },
		{ kind: 'text', text: 'Install', top: 387, left: 128, link: true },
		{ kind: 'heading', text: 'Custom CSS', top: 435, left: -3, width: w - 11, folded: true },
		{ kind: 'heading', text: 'Pandoc Settings', top: 484, left: -3, width: w - 11, folded: true },
		{ kind: 'comment', text: 'What the editor does while you type is set on the Smart Keys page', top: 534, left: 0, width: w, open: 'Editor > General > Smart Keys > Markdown' },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 388, left: 106, size: 16 },
	] },
	{ path: 'Languages & Frameworks > Mermaid', mode: 'java', height: 200, rows: () => [
		{ kind: 'combo', text: 'Theme:', nameLeft: 0, top: -3, at: 42, width: 109, value: 'Follow IDE' },
	] },
	{ path: 'Languages > Mermaid', mode: 'database', height: 200, rows: () => [
		{ kind: 'combo', text: 'Theme:', nameLeft: 0, top: -3, at: 42, width: 109, value: 'Follow IDE' },
	] },
	{ path: 'Languages & Frameworks > OpenAPI Specifications', mode: 'java', height: 534, rows: w => [
		{ kind: 'heading', text: 'Editor Features', top: 2, width: w },
		{ kind: 'box', text: 'Gutter icons for quick specification edits', top: 27, left: 20, checked: false },
		{ kind: 'heading', text: 'Swagger Hub', top: 80, width: w },
		{ kind: 'field', text: 'On-Premise Installation Address:', nameLeft: 24, top: 106, at: 201, width: w - 201, nameDy: 8, placeholder: 'api.swaggerhub.com' },
		{ kind: 'text', text: 'More details', top: 143, left: 204, link: true },
		{ kind: 'field', text: 'SwaggerHub API key:', nameLeft: 24, top: 166, at: 204, width: w - 204, nameDy: 8 },
		{ kind: 'comment', text: 'With a key, private specifications can be found too', top: 200, left: 204, width: w - 204 },
		{ kind: 'heading', text: 'Remote Specifications', top: 247, width: w },
		{ kind: 'table', top: 276, left: 24, width: w - 24, height: 212, columns: ['Specification URLs'], rows: [], tools: ['Add', 'Remove', 'Refresh'], empty: 'No remote specifications added', emptyTop: 376 },
		{ kind: 'comment', text: 'Requests and code completion can use the addresses\nin these specifications.', top: 494, left: 24, width: 420, lines: 2 },
	] },
	{ path: 'Languages & Frameworks > Schemas and DTDs', mode: 'java', height: 549, rows: w => [
		{ kind: 'table', top: 30, left: 0, width: w, height: 239, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit'], empty: 'No external resources', emptyTop: 122 },
		{ kind: 'table', top: 297, left: 0, width: w, height: 243, columns: [], rows: [['http://exslt.org/common'], ['http://exslt.org/dates-and-times'], ['http://exslt.org/dynamic'], ['http://exslt.org/math'], ['http://exslt.org/sets'], ['http://exslt.org/strings'], ['http://relaxng.org/ns/compatibility/annotations/1.0'], ['urn:idea:xslt-plugin#extensions']], tools: ['Add', 'Remove', 'Edit'], inset: 1, rowHeight: 21 },
		{ kind: 'text', text: 'External schemas and DTDs:', top: 9, left: 0 },
		{ kind: 'text', text: 'Ignored schemas and DTDs:', top: 276, left: 0 },
	] },
	{ path: 'Languages > Schemas and DTDs', mode: 'database', height: 549, rows: w => [
		{ kind: 'table', top: 30, left: 0, width: w, height: 239, columns: [], rows: [], tools: ['Add', 'Remove', 'Edit'], empty: 'No external resources', emptyTop: 122 },
		{ kind: 'table', top: 297, left: 0, width: w, height: 243, columns: [], rows: [['http://exslt.org/common'], ['http://exslt.org/dates-and-times'], ['http://exslt.org/dynamic'], ['http://exslt.org/math'], ['http://exslt.org/sets'], ['http://exslt.org/strings'], ['http://relaxng.org/ns/compatibility/annotations/1.0'], ['urn:idea:xslt-plugin#extensions']], tools: ['Add', 'Remove', 'Edit'], inset: 1, rowHeight: 21 },
		{ kind: 'text', text: 'External schemas and DTDs:', top: 9, left: 0 },
		{ kind: 'text', text: 'Ignored schemas and DTDs:', top: 276, left: 0 },
	] },
	{ path: 'Languages & Frameworks > Schemas and DTDs > Default XML Schemas', mode: 'java', height: 205, rows: () => [
		{ kind: 'text', text: 'Default HTML language level:', top: 2, left: 0 },
		{ kind: 'radio', text: 'HTML 4 ("http://www.w3.org/TR/html4/loose.dtd")', top: 23, left: 20, checked: false },
		{ kind: 'radio', text: 'HTML 5', top: 52, left: 20, checked: true },
		{ kind: 'radio', text: 'Other doctype:', top: 84, left: 20, checked: false },
		{ kind: 'text', text: 'XML Schema version:', top: 120, left: 0 },
		{ kind: 'radio', text: 'XML Schema 1.0', top: 141, left: 20, checked: true },
		{ kind: 'radio', text: 'XML Schema 1.1', top: 170, left: 20, checked: false },
	] },
	{ path: 'Languages > Schemas and DTDs > Default XML Schemas', mode: 'database', height: 205, rows: () => [
		{ kind: 'text', text: 'Default HTML language level:', top: 2, left: 0 },
		{ kind: 'radio', text: 'HTML 4 ("http://www.w3.org/TR/html4/loose.dtd")', top: 23, left: 20, checked: false },
		{ kind: 'radio', text: 'HTML 5', top: 52, left: 20, checked: true },
		{ kind: 'radio', text: 'Other doctype:', top: 84, left: 20, checked: false },
		{ kind: 'text', text: 'XML Schema version:', top: 120, left: 0 },
		{ kind: 'radio', text: 'XML Schema 1.0', top: 141, left: 20, checked: true },
		{ kind: 'radio', text: 'XML Schema 1.1', top: 170, left: 20, checked: false },
	] },
	{ path: 'Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings', mode: 'java', height: 566, rows: (w, page) => [
		{ kind: 'table', top: -10, left: -16, width: 120, height: 567, columns: [], rows: jsonSchemaNames(page), tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'note', text: 'Press + to add a JSON Schema and the files it is for', top: 265, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Languages > Schemas and DTDs > JSON Schema Mappings', mode: 'database', height: 566, rows: (w, page) => [
		{ kind: 'table', top: -10, left: -16, width: 117, height: 567, columns: [], rows: jsonSchemaNames(page), tools: ['Add', 'Remove'], side: true, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'note', text: 'Press + to add a JSON Schema and the files it is for', top: 265, left: 102, width: w - 102, center: true },
	] },
	{ path: 'Languages & Frameworks > Schemas and DTDs > Remote JSON Schemas', mode: 'java', height: 200, rows: w => [
		{ kind: 'box', text: 'Allow downloading JSON Schemas from remote sources', top: -2, left: -4, checked: true, setting: { key: 'json.schemaDownload.enable' } },
		{ kind: 'box', text: 'Use schemastore.org JSON Schema catalog', top: 27, left: 20, checked: true },
		{ kind: 'comment', text: 'The catalog says which file each schema is for', top: 54, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Automatically apply schemas for known file names', top: 81, left: 20, checked: true },
		{ kind: 'comment', text: 'Files such as package.json get their schema without a mapping', top: 108, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Always download the most recent version of schemas', top: 133, left: 20, checked: false },
		{ kind: 'comment', text: 'Use the downloaded schema also when one comes\nwith the program', top: 160, left: 48, width: 420, lines: 2 },
	] },
	{ path: 'Languages > Schemas and DTDs > Remote JSON Schemas', mode: 'database', height: 200, rows: w => [
		{ kind: 'box', text: 'Allow downloading JSON Schemas from remote sources', top: -2, left: -4, checked: true, setting: { key: 'json.schemaDownload.enable' } },
		{ kind: 'box', text: 'Use schemastore.org JSON Schema catalog', top: 27, left: 20, checked: true },
		{ kind: 'comment', text: 'The catalog says which file each schema is for', top: 54, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Automatically apply schemas for known file names', top: 81, left: 20, checked: true },
		{ kind: 'comment', text: 'Files such as package.json get their schema without a mapping', top: 108, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Always download the most recent version of schemas', top: 133, left: 20, checked: false },
		{ kind: 'comment', text: 'Use the downloaded schema also when one comes\nwith the program', top: 160, left: 48, width: 420, lines: 2 },
	] },
	{ path: 'Languages & Frameworks > Schemas and DTDs > XML Catalog', mode: 'java', height: 200, rows: w => [
		{ kind: 'field', text: 'Catalog property file:', nameLeft: 0, top: -1, at: 116, width: w - 116, nameDy: 8, icons: ['folder'] },
	] },
	{ path: 'Languages > Schemas and DTDs > XML Catalog', mode: 'database', height: 200, rows: w => [
		{ kind: 'field', text: 'Catalog property file:', nameLeft: 0, top: -1, at: 116, width: w - 116, nameDy: 8, icons: ['folder'] },
	] },
	{ path: 'Languages & Frameworks > Style Sheets', mode: 'java', height: 200, rows: () => [
		{ kind: 'text', text: 'Stylelint', top: 2, left: 24, link: true, open: 'Languages & Frameworks > Style Sheets > Stylelint' },
	] },
	{ path: 'Languages & Frameworks > Style Sheets > Stylelint', mode: 'java', height: 207, rows: w => [
		{ kind: 'box', text: 'Enable', top: 2, left: 0, checked: false },
		{ kind: 'combo', text: 'Stylelint package:', nameLeft: 24, top: 30, at: 124, width: w - 158, value: '' },
		{ kind: 'button', text: '...', top: 30, left: w - 34, width: 34 },
		{ kind: 'field', text: 'Configuration file:', nameLeft: 24, top: 70, at: 124, width: w - 124, nameDy: 8, icons: ['folder'], placeholder: 'Auto-detect' },
		{ kind: 'field', text: 'Run for files:', nameLeft: 24, top: 110, at: 124, width: w - 124, nameDy: 8, value: '**/*.{css}' },
		{ kind: 'text', text: 'Use a glob pattern, for example, **/*.{css,html}', top: 147, left: 127 },
		{ kind: 'box', text: 'Run stylelint --fix on save', top: 172, left: 20, checked: false },
	] },
	{ path: 'Languages & Frameworks > Template Data Languages', mode: 'java', height: 548, rows: w => [
		{ kind: 'text', text: 'Project Language:', top: 2, left: 0 },
		{ kind: 'table', top: 31, left: 0, width: w, height: 441, columns: ['Path', 'Language'], rows: [], tools: ['Add', 'Remove', 'Edit'], split: 236, empty: 'No mappings', emptyTop: 207 },
		{ kind: 'comment', text: 'FreeMarker and Velocity templates hold text in another language, such as HTML.\nAdd a file or folder here and choose the language of that text.\nThe language above is used for the rest of the project.', top: 478, left: 0, width: 520, lines: 4 },
		{ kind: 'combo', text: '', aria: 'Project Language', top: -2, at: 105, width: 80, height: 24, value: '<None>' },
	] },
	{ path: 'Languages & Frameworks > TypeScript', mode: 'java', height: 469, rows: (w, page) => [
		{ kind: 'combo', text: 'Node runtime:', nameLeft: 0, top: -1, at: 81, width: w - 112, value: 'Project' },
		{ kind: 'button', text: '...', top: -1, left: w - 31, width: 34 },
		{ kind: 'combo', text: 'TypeScript:', nameLeft: 0, top: 39, at: 81, width: w - 112, value: 'Bundled' },
		{ kind: 'button', text: '...', top: 39, left: w - 31, width: 34 },
		{ kind: 'box', text: 'TypeScript language service', top: 78, left: -4, checked: true },
		{ kind: 'box', text: 'Show project errors', top: 107, left: 20, checked: true, setting: { key: 'js/ts.tsserver.experimental.enableProjectDiagnostics' } },
		{ kind: 'box', text: 'Show suggestions', top: 136, left: 20, checked: true, setting: { key: 'js/ts.suggestionActions.enabled' } },
		{ kind: 'box', text: 'Enable service-powered type engine', top: 165, left: 20, checked: true },
		{ kind: 'box', text: 'Recompile on changes', top: 194, left: 20, checked: false },
		{ kind: 'field', text: 'Options:', nameLeft: 24, top: 224, at: 72, width: w - 72, nameDy: 8 },
		{ kind: 'heading', text: 'Language Services Memory', top: 287, width: w },
		{ kind: 'radio', text: 'Automatically increase memory, if available', top: 312, left: 20, checked: false },
		{ kind: 'comment', text: 'The service restarts with 1024 MB more when it runs out,\nas far as the computer has memory', top: 339, left: 48, width: 420, lines: 2 },
		{ kind: 'field', text: '', aria: 'Memory limit in MB', top: 380, at: 148, width: 72, value: '3072', setting: scriptMemory },
		{ kind: 'radio', text: 'Set memory limit:', top: 384, left: 20, checked: true, room: 126 },
		{ kind: 'text', text: 'MB', top: 388, left: 223 },
		{ kind: 'text', text: 'Add 1024 MB', top: 388, left: 257, link: true, run: () => addScriptMemory(page) },
		{ kind: 'note', text: 'Every TypeScript service that runs on Node.js has this limit.', top: 423, left: 24, width: w - 24, lines: 2 },
	] },
	{ path: 'Languages & Frameworks > TypeScript > TSLint', mode: 'java', height: 200, rows: () => [
		{ kind: 'radio', text: 'Disable TSLint', top: 2, left: 0, checked: true },
		{ kind: 'radio', text: 'Automatic TSLint configuration', top: 31, left: 0, checked: false, room: 195 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 35, left: 197, size: 16 },
		{ kind: 'radio', text: 'Manual TSLint configuration', top: 60, left: 0, checked: false },
	] },
	{ path: 'Languages & Frameworks > XSLT', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Show associated files in project view', top: 0, left: 0, checked: true },
	] },
	{ path: 'Languages > XSLT', mode: 'database', height: 200, rows: () => [
		{ kind: 'box', text: 'Show associated files in project view', top: 0, left: 0, checked: true },
	] },
	{ path: 'Languages & Frameworks > XSLT File Associations', mode: 'java', height: 550, rows: (w, page) => [
		{ kind: 'text', text: 'Project XSLT Files:', top: 3, left: 0 },
		{ kind: 'table', top: 22, left: 0, width: 169, height: 519, columns: [], rows: projectFolder(page), tools: [], iconColumn: true, grid: '24px 1fr', inset: 6, gap: 12, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'table', top: 22, left: 176, width: w - 176, height: 518, columns: [], rows: [], tools: ['Add', 'Remove'], empty: 'No associated files', emptyTop: 207 },
		{ kind: 'text', text: 'Associated Files:', top: 3, left: 176 },
	] },
	{ path: 'Languages > XSLT File Associations', mode: 'database', height: 550, rows: (w, page) => [
		{ kind: 'text', text: 'Project XSLT Files:', top: 3, left: 0 },
		{ kind: 'table', top: 22, left: 0, width: 164, height: 519, columns: [], rows: projectFolder(page), tools: [], iconColumn: true, grid: '24px 1fr', inset: 6, gap: 12, empty: 'Nothing to show', emptyTop: 191 },
		{ kind: 'table', top: 22, left: 171, width: w - 171, height: 518, columns: [], rows: [], tools: ['Add', 'Remove'], empty: 'No associated files', emptyTop: 207 },
		{ kind: 'text', text: 'Associated Files:', top: 3, left: 171 },
	] },
	{ path: 'AI > Air', mode: 'java', height: 417, rows: w => [
		{ kind: 'heading', text: 'Agents', top: 0, width: w },
		{ kind: 'box', text: 'Automatically update agents', top: 25, left: 20, checked: true },
		{ kind: 'comment', text: 'New versions come in the background, except for agents whose terms have not been accepted.\nA session that is running stays on its version.', top: 52, left: 48, width: 523, lines: 2 },
		{ kind: 'heading', text: 'Presets', top: 116, width: w },
		{ kind: 'text', text: 'Start a new session with:', top: 145, left: 24 },
		{ kind: 'radio', text: 'Last used agent or preset', top: 166, left: 44, checked: true, room: 173 },
		{ kind: 'radio', text: 'Default agent or preset', top: 166, left: 219, checked: false },
		{ kind: 'heading', text: 'Sounds', top: 219, width: w },
		{ kind: 'box', text: 'Play Air sounds when:', top: 244, left: 20, checked: true },
		{ kind: 'comment', text: 'Only while the chat of the session is out of sight', top: 271, left: 24, width: w - 24 },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent finishes its work', top: 292, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent finishes its work', top: 294, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent stops with an error', top: 321, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent stops with an error', top: 323, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent needs your input', top: 350, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent needs your input', top: 352, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: Starting or stopping dictation', top: 379, left: 244, size: 28 },
		{ kind: 'box', text: 'Starting or stopping dictation', top: 381, left: 44, checked: true },
	] },
	{ path: 'AI > Air', mode: 'database', height: 417, rows: w => [
		{ kind: 'heading', text: 'Agents', top: 0, width: w },
		{ kind: 'box', text: 'Automatically update agents', top: 25, left: 20, checked: true },
		{ kind: 'comment', text: 'New versions come in the background, except for agents whose terms have not been accepted.\nA session that is running stays on its version.', top: 52, left: 48, width: 504, lines: 2 },
		{ kind: 'heading', text: 'Presets', top: 116, width: w },
		{ kind: 'text', text: 'Start a new session with:', top: 145, left: 24 },
		{ kind: 'radio', text: 'Last used agent or preset', top: 166, left: 44, checked: true, room: 173 },
		{ kind: 'radio', text: 'Default agent or preset', top: 166, left: 219, checked: false },
		{ kind: 'heading', text: 'Sounds', top: 219, width: w },
		{ kind: 'box', text: 'Play Air sounds when:', top: 244, left: 20, checked: true },
		{ kind: 'comment', text: 'Only while the chat of the session is out of sight', top: 271, left: 24, width: w - 24 },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent finishes its work', top: 292, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent finishes its work', top: 294, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent stops with an error', top: 321, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent stops with an error', top: 323, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: An agent needs your input', top: 350, left: 244, size: 28 },
		{ kind: 'box', text: 'An agent needs your input', top: 352, left: 44, checked: true },
		{ kind: 'tool', icon: 'unmute', label: 'Preview Sound: Starting or stopping dictation', top: 379, left: 244, size: 28 },
		{ kind: 'box', text: 'Starting or stopping dictation', top: 381, left: 44, checked: true },
	] },
	{ path: 'AI > Air > Accounts', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'AI Providers', top: 0, width: w },
		{ kind: 'tool', icon: 'account', label: 'Note', top: 31, left: 12, size: 16 },
		{ kind: 'text', text: 'JetBrains account', top: 31, left: 38 },
		{ kind: 'button', text: 'Log in', top: 31, left: w - 100, width: 88 },
		{ kind: 'text', text: 'Compatible with Claude, Codex, Junie and more', top: 48, left: 38, room: 431 },
		{ kind: 'button', text: 'More Providers…', top: 84, left: -3, width: 144 },
	] },
	{ path: 'AI > Air > Accounts', mode: 'database', height: 200, rows: w => [
		{ kind: 'heading', text: 'AI Providers', top: 0, width: w },
		{ kind: 'tool', icon: 'account', label: 'Note', top: 31, left: 12, size: 16 },
		{ kind: 'text', text: 'JetBrains account', top: 31, left: 38 },
		{ kind: 'button', text: 'Log in', top: 31, left: w - 100, width: 88 },
		{ kind: 'text', text: 'Compatible with Claude, Codex, Junie and more', top: 48, left: 38, room: 412 },
		{ kind: 'button', text: 'More Providers…', top: 84, left: -3, width: 144 },
	] },
	{ path: 'AI > Air > Sessions', mode: 'java', height: 829, rows: w => [
		{ kind: 'heading', text: 'Session List', top: 0, width: w - 14 },
		{ kind: 'box', text: 'Show only sessions from the current project', top: 25, left: 20, checked: true },
		{ kind: 'comment', text: 'When off, the sessions of every project are listed. It starts out on unless sessions\nopen in a window of their own.', top: 52, left: 48, width: 509, lines: 2 },
		{ kind: 'box', text: 'Show which sessions changed each file', top: 92, left: 20, checked: false },
		{ kind: 'comment', text: 'Uncommitted files stand under the session that changed them, as its history says.\nWhen off, only sessions with a worktree have a list of files.', top: 119, left: 48, width: 509, lines: 2 },
		{ kind: 'box', text: 'Show session cost', top: 159, left: 20, checked: false },
		{ kind: 'comment', text: 'The cost is listed with the session, as an estimate when it is not known', top: 186, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Open on single click', top: 211, left: 20, checked: false },
		{ kind: 'comment', text: 'One click opens a session or a changed file and unfolds a folder', top: 238, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Always select opened session', top: 263, left: 20, checked: true },
		{ kind: 'comment', text: 'The list follows the editor tab in front', top: 290, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Prevent system sleep while agents are working', top: 315, left: 20, checked: true },
		{ kind: 'comment', text: 'The computer also stays awake until a session has been reviewed', top: 342, left: 48, width: w - 48 },
		{ kind: 'heading', text: 'Windows and Tabs', top: 391, width: w - 14 },
		{ kind: 'box', text: 'Open sessions in a separate window', top: 416, left: 20, checked: false },
		{ kind: 'comment', text: 'When off, a session opens in the window of its project', top: 443, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Use a compact New Session button in the main toolbar', top: 468, left: 20, checked: false },
		{ kind: 'comment', text: 'Only the icon of the agent, without the words New Session', top: 495, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Color session tabs by source project', top: 520, left: 20, checked: true },
		{ kind: 'comment', text: 'A tab in the Agent Sessions window has the color of its project,\nwhen projects have colors', top: 547, left: 48, width: 509, lines: 2 },
		{ kind: 'box', text: 'Edit terminal agent prompts in the IDE', top: 587, left: 20, checked: true },
		{ kind: 'comment', text: 'Ctrl+G, or the key the agent has for its external editor, opens the prompt or the plan\nin an editor tab here. When off, the program named in VISUAL or EDITOR opens.', top: 614, left: 48, width: 509, lines: 3 },
		{ kind: 'heading', text: 'Indicators', top: 693, width: w - 14 },
		{ kind: 'combo', text: 'Show agent activity:', nameLeft: 24, top: 719, at: 136, width: 177, value: 'Never' },
		{ kind: 'comment', text: 'How many sessions wait, run or have just ended.\nThe session list and the tool window button count them too.', top: 756, left: 139, width: 418, lines: 2 },
		{ kind: 'box', text: 'Show Claude usage in the status bar', top: 794, left: 20, checked: false },
	] },
	{ path: 'AI > Air > Sessions', mode: 'database', height: 829, rows: w => [
		{ kind: 'heading', text: 'Session List', top: 0, width: w - 14 },
		{ kind: 'box', text: 'Show only sessions from the current project', top: 25, left: 20, checked: true },
		{ kind: 'comment', text: 'When off, the sessions of every project are listed. It starts out on unless sessions\nopen in a window of their own.', top: 52, left: 48, width: 490, lines: 2 },
		{ kind: 'box', text: 'Show which sessions changed each file', top: 92, left: 20, checked: false },
		{ kind: 'comment', text: 'Uncommitted files stand under the session that changed them, as its history says.\nWhen off, only sessions with a worktree have a list of files.', top: 119, left: 48, width: 490, lines: 2 },
		{ kind: 'box', text: 'Show session cost', top: 159, left: 20, checked: false },
		{ kind: 'comment', text: 'The cost is listed with the session, as an estimate when it is not known', top: 186, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Open on single click', top: 211, left: 20, checked: false },
		{ kind: 'comment', text: 'One click opens a session or a changed file and unfolds a folder', top: 238, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Always select opened session', top: 263, left: 20, checked: true },
		{ kind: 'comment', text: 'The list follows the editor tab in front', top: 290, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Prevent system sleep while agents are working', top: 315, left: 20, checked: true },
		{ kind: 'comment', text: 'The computer also stays awake until a session has been reviewed', top: 342, left: 48, width: w - 48 },
		{ kind: 'heading', text: 'Windows and Tabs', top: 391, width: w - 14 },
		{ kind: 'box', text: 'Open sessions in a separate window', top: 416, left: 20, checked: false },
		{ kind: 'comment', text: 'When off, a session opens in the window of its project', top: 443, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Use a compact New Session button in the main toolbar', top: 468, left: 20, checked: false },
		{ kind: 'comment', text: 'Only the icon of the agent, without the words New Session', top: 495, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Color session tabs by source project', top: 520, left: 20, checked: true },
		{ kind: 'comment', text: 'A tab in the Agent Sessions window has the color of its project,\nwhen projects have colors', top: 547, left: 48, width: 490, lines: 2 },
		{ kind: 'box', text: 'Edit terminal agent prompts in the IDE', top: 587, left: 20, checked: true },
		{ kind: 'comment', text: 'Ctrl+G, or the key the agent has for its external editor, opens the prompt or the plan\nin an editor tab here. When off, the program named in VISUAL or EDITOR opens.', top: 614, left: 48, width: 490, lines: 3 },
		{ kind: 'heading', text: 'Indicators', top: 693, width: w - 14 },
		{ kind: 'combo', text: 'Show agent activity:', nameLeft: 24, top: 719, at: 136, width: 177, value: 'Never' },
		{ kind: 'comment', text: 'How many sessions wait, run or have just ended.\nThe session list and the tool window button count them too.', top: 756, left: 139, width: 399, lines: 2 },
		{ kind: 'box', text: 'Show Claude usage in the status bar', top: 794, left: 20, checked: false },
	] },
	{ path: 'AI > Air > Agent UI', height: 403, rows: w => [
		{ kind: 'note', text: 'An agent can answer with a form, a table, a chart or a diagram. It is turned on per session,\nwith + beside the prompt.', top: 0, left: 0, width: w, lines: 2 },
		{ kind: 'heading', text: 'Placement', top: 67, width: w },
		{ kind: 'text', text: 'When the session is in an editor tab, show its agent view:', top: 96, left: 24 },
		{ kind: 'radio', text: 'Above the session', top: 117, left: 44, checked: true },
		{ kind: 'radio', text: 'In a split beside the session', top: 146, left: 44, checked: false },
		{ kind: 'heading', text: 'Appearance', top: 199, width: w },
		{ kind: 'combo', text: 'Theme:', nameLeft: 24, top: 225, at: 66, width: 142, value: 'Modern Minimal' },
		{ kind: 'combo', text: 'Mode:', nameLeft: 24, top: 265, at: 66, width: 109, value: 'Follow IDE' },
		{ kind: 'comment', text: 'Accent, colors, corners and font are set with the Appearance\nbutton of a view.', top: 302, left: 24, width: 420, lines: 2 },
		{ kind: 'button', text: 'Reset Appearance', top: 341, left: 21, width: 129 },
		{ kind: 'comment', text: 'What was chosen with the Appearance button goes too.', top: 378, left: 24, width: w - 24 },
	] },
	{ path: 'AI > Air > Chat', mode: 'java', height: 527, rows: w => [
		{ kind: 'heading', text: 'Chat', top: 2, width: w },
		{ kind: 'combo', text: 'Open chats in:', nameLeft: 24, top: 28, at: 105, width: 160, value: 'Editor' },
		{ kind: 'box', text: 'Use a single tab in the Chat tool window', top: 67, left: 20, checked: true },
		{ kind: 'comment', text: 'From the next time the project is opened', top: 94, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Save and restore editor tabs for each chat', top: 119, left: 20, checked: false },
		{ kind: 'heading', text: 'Messages', top: 172, width: w },
		{ kind: 'combo', text: 'Font size:', nameLeft: 24, top: 198, at: 78, width: 97, value: 'Large' },
		{ kind: 'comment', text: 'One point more than the menus', top: 209, left: 184, width: w - 184 },
		{ kind: 'comment', text: 'For the prompt, your messages and the replies of the agent', top: 235, left: 81, width: w - 81 },
		{ kind: 'text', text: 'User message alignment', top: 262, left: 24 },
		{ kind: 'radio', text: 'Left', top: 283, left: 44, checked: false },
		{ kind: 'radio', text: 'Right', top: 283, left: 104, checked: true },
		{ kind: 'field', text: '', aria: 'Message width in characters', top: 313, at: 177, width: 72, value: '100' },
		{ kind: 'box', text: 'Limit message width to', top: 317, left: 20, checked: true, room: 155 },
		{ kind: 'text', text: 'characters', top: 321, left: 252 },
		{ kind: 'box', text: 'While the agent is working, put follow-up messages in the queue', top: 352, left: 20, checked: true },
		{ kind: 'comment', text: 'Enter puts a message in the queue and Ctrl+Enter sends it at once. When off, it is the\nother way round.', top: 379, left: 48, width: 523, lines: 2 },
		{ kind: 'box', text: 'Show playful status words while the agent is working', top: 419, left: 20, checked: true },
		{ kind: 'comment', text: 'Other words for Running, picked at random', top: 446, left: 48, width: w - 48 },
		{ kind: 'heading', text: 'Links', top: 494, left: -3, width: w + 3, folded: true },
	] },
	{ path: 'AI > Air > Chat', mode: 'database', height: 527, rows: w => [
		{ kind: 'heading', text: 'Chat', top: 2, width: w },
		{ kind: 'combo', text: 'Open chats in:', nameLeft: 24, top: 28, at: 105, width: 160, value: 'Editor' },
		{ kind: 'box', text: 'Use a single tab in the Chat tool window', top: 67, left: 20, checked: true },
		{ kind: 'comment', text: 'From the next time the project is opened', top: 94, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Save and restore editor tabs for each chat', top: 119, left: 20, checked: false },
		{ kind: 'heading', text: 'Messages', top: 172, width: w },
		{ kind: 'combo', text: 'Font size:', nameLeft: 24, top: 198, at: 78, width: 97, value: 'Large' },
		{ kind: 'comment', text: 'One point more than the menus', top: 209, left: 184, width: w - 184 },
		{ kind: 'comment', text: 'For the prompt, your messages and the replies of the agent', top: 235, left: 81, width: w - 81 },
		{ kind: 'text', text: 'User message alignment', top: 262, left: 24 },
		{ kind: 'radio', text: 'Left', top: 283, left: 44, checked: false },
		{ kind: 'radio', text: 'Right', top: 283, left: 104, checked: true },
		{ kind: 'field', text: '', aria: 'Message width in characters', top: 313, at: 177, width: 72, value: '100' },
		{ kind: 'box', text: 'Limit message width to', top: 317, left: 20, checked: true, room: 155 },
		{ kind: 'text', text: 'characters', top: 321, left: 252 },
		{ kind: 'box', text: 'While the agent is working, put follow-up messages in the queue', top: 352, left: 20, checked: true },
		{ kind: 'comment', text: 'Enter puts a message in the queue and Ctrl+Enter sends it at once. When off, it is the\nother way round.', top: 379, left: 48, width: 504, lines: 2 },
		{ kind: 'box', text: 'Show playful status words while the agent is working', top: 419, left: 20, checked: true },
		{ kind: 'comment', text: 'Other words for Running, picked at random', top: 446, left: 48, width: w - 48 },
		{ kind: 'heading', text: 'Links', top: 494, left: -3, width: w + 3, folded: true },
	] },
	{ path: 'AI > Air > MCP Servers', mode: 'java', height: 200, rows: w => [
		{ kind: 'note', text: 'A new session gets the servers that are on. Sessions that are open keep theirs.', top: -6, left: 0, width: w },
		{ kind: 'field', text: '', aria: 'Search servers', top: 24, at: 0, width: 446, placeholder: 'Search servers', search: true },
		{ kind: 'tool', icon: 'refresh', label: 'Reload', top: 30, left: 549, size: 22 },
		{ kind: 'text', text: 'Edit MCPs', top: 32, left: 459, link: true },
		{ kind: 'heading', text: 'Your servers (0)', top: 71, left: 0, width: w, folded: false },
		{ kind: 'text', text: 'No servers yet', top: 100, left: 20 },
	] },
	{ path: 'AI > Air > MCP Servers', mode: 'database', height: 200, rows: w => [
		{ kind: 'note', text: 'A new session gets the servers that are on. Sessions that are open keep theirs.', top: -6, left: 0, width: w },
		{ kind: 'field', text: '', aria: 'Search servers', top: 24, at: 0, width: 427, placeholder: 'Search servers', search: true },
		{ kind: 'tool', icon: 'refresh', label: 'Reload', top: 30, left: 530, size: 22 },
		{ kind: 'text', text: 'Edit MCPs', top: 32, left: 440, link: true },
		{ kind: 'heading', text: 'Your servers (0)', top: 71, left: 0, width: w, folded: false },
		{ kind: 'text', text: 'No servers yet', top: 100, left: 20 },
	] },
	{ path: 'AI > Air > Code Notes', mode: 'java', height: 200, rows: w => [
		{ kind: 'heading', text: 'Code Notes icon in the gutter', top: 0, width: w },
		{ kind: 'box', text: 'Show in source files', top: 25, left: 20, checked: false },
		{ kind: 'comment', text: 'On the line under the pointer.', top: 52, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show in diffs', top: 77, left: 20, checked: true },
		{ kind: 'comment', text: 'On the line of a comparison under the pointer.', top: 104, left: 48, width: w - 48 },
		{ kind: 'comment', text: 'Without the icon, notes are shown in the text only.\nThe review of a session always has it.', top: 133, left: 24, width: 547, lines: 2 },
	] },
	{ path: 'AI > Air > Code Notes', mode: 'database', height: 200, rows: w => [
		{ kind: 'heading', text: 'Code Notes icon in the gutter', top: 0, width: w },
		{ kind: 'box', text: 'Show in source files', top: 25, left: 20, checked: false },
		{ kind: 'comment', text: 'On the line under the pointer.', top: 52, left: 48, width: w - 48 },
		{ kind: 'box', text: 'Show in diffs', top: 77, left: 20, checked: true },
		{ kind: 'comment', text: 'On the line of a comparison under the pointer.', top: 104, left: 48, width: w - 48 },
		{ kind: 'comment', text: 'Without the icon, notes are shown in the text only.\nThe review of a session always has it.', top: 133, left: 24, width: 528, lines: 2 },
	] },
	{ path: 'AI > Air > Commit Message', height: 200, rows: w => [
		{ kind: 'text', text: 'Prompt for generation:', top: 2, left: 0 },
		{ kind: 'code', area: true, top: 25, left: 0, width: w, height: 76, lines: ['Keep it short and leave out what the diff shows.'] },
		{ kind: 'text', text: 'Insert $GIT_BRANCH_NAME', top: 113, left: 0, link: true },
		{ kind: 'text', text: 'Restore default prompt', top: 142, left: 0, link: true },
	] },
	{ path: 'AI > Air > Worktree', height: 200, rows: w => [
		{ kind: 'field', text: 'Worktrees root directory', nameLeft: 0, top: -3, at: 133, width: w - 133, nameDy: 8, value: '~/.air/worktrees/temporary', icons: ['folder'] },
		{ kind: 'field', text: '', aria: 'Worktrees per project', top: 38, at: 97, width: 88, value: '15', spinner: true },
		{ kind: 'box', text: 'Set a limit of', top: 41, left: -4, checked: false, room: 99 },
		{ kind: 'text', text: 'worktrees per project', top: 45, left: 188, room: 117 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 46, left: 307, size: 16 },
		{ kind: 'field', text: '', aria: 'Days of inactivity', top: 77, at: 239, width: 49, value: '30' },
		{ kind: 'box', text: 'Automatically delete Air worktrees after', top: 81, left: -4, checked: false, room: 241 },
		{ kind: 'text', text: 'days of inactivity', top: 85, left: 291, room: 95 },
		{ kind: 'tool', icon: 'question', label: 'Help', top: 86, left: 388, size: 16 },
	] },
	{ path: 'AI > MCP Server', height: 350, rows: w => [
		{ kind: 'box', text: 'Enable MCP Server', top: -4, left: -4, checked: false },
		{ kind: 'comment', text: 'AI programs outside the IDE can use its functions through the MCP server.\n\nOnce it is on, these programs can be connected to it with one click:\n• Claude Code\n• Codex\n• GitHub Copilot CLI', top: 37, left: 0, width: 560, lines: 8 },
		{ kind: 'heading', text: 'Terminal Sessions', top: 191, width: w },
		{ kind: 'box', text: 'Show setup suggestions for Codex and Claude terminal sessions', top: 216, left: -4, checked: true },
		{ kind: 'comment', text: 'A line above the terminal when Codex or Claude is started\nwithout a connection to this program.', top: 243, left: 24, width: 560, lines: 2 },
		{ kind: 'box', text: 'Show code highlighting and text styling in terminal elicitation forms', top: 283, left: -4, checked: false },
		{ kind: 'comment', text: 'Questions an agent asks in the terminal have colored code.\nFor terminals that know ANSI colors.', top: 310, left: 24, width: 560, lines: 2 },
	] },
	{ path: 'AI > MCP Server > Exposed Tools', height: 300, rows: w => [
		{ kind: 'combo', text: 'Enable router-only mode for:', nameLeft: 3, top: 3, at: 162, width: 141, value: 'ACP agents only' },
		{ kind: 'comment', text: 'A tool marked Router-only is left out of the list an AI program gets, which keeps\nthat list short. The program can still reach it through one tool that passes calls on.\nSkills and other notes for agents should say which tools there are.', top: 40, left: 3, width: 560, lines: 5 },
		{ kind: 'field', text: '', aria: 'Search tools', top: 124, at: 0, width: w - 14, placeholder: 'Search tools', search: true },
		{ kind: 'comment', text: '0 enabled, 0 router-only', top: 169, left: w - 158, width: 158 },
		{ kind: 'note', text: 'Rocketbrain offers no tools to AI programs', top: 250, left: 0, width: w, center: true },
	] },
	{ path: 'AI > Skills', mode: 'java', height: 200, rows: w => [
		{ kind: 'note', text: 'An agent uses a skill when a task calls for it, or when you ask for it by name.', top: 0, left: 0, width: w, lines: 2 },
		{ kind: 'field', text: '', aria: 'Search skills', top: 39, at: 0, width: 534, placeholder: 'Search skills', search: true },
		{ kind: 'tool', icon: 'settings-gear', label: 'Skills Settings', top: 44, left: 537, size: 26 },
		{ kind: 'heading', text: 'Installed', top: 92, left: 4, width: w - 4, folded: false },
		{ kind: 'text', text: 'No skills installed', top: 125, left: 24 },
	] },
	{ path: 'AI > Skills', mode: 'database', height: 200, rows: w => [
		{ kind: 'note', text: 'An agent uses a skill when a task calls for it, or when you ask for it by name.', top: 0, left: 0, width: w, lines: 2 },
		{ kind: 'field', text: '', aria: 'Search skills', top: 39, at: 0, width: 515, placeholder: 'Search skills', search: true },
		{ kind: 'tool', icon: 'settings-gear', label: 'Skills Settings', top: 44, left: 518, size: 26 },
		{ kind: 'heading', text: 'Installed', top: 92, left: 4, width: w - 4, folded: false },
		{ kind: 'text', text: 'No skills installed', top: 125, left: 24 },
	] },
	{ path: 'Editor > General > Smart Keys > YAML', height: 200, rows: () => [
		{ kind: 'box', text: 'Auto expand key sequences upon paste', top: -4, left: -4, checked: true },
	] },
	{ path: 'Editor > General > Smart Keys > JSON', height: 234, rows: () => [
		{ kind: 'box', text: 'Insert missing comma on Enter', top: -4, left: -4, checked: true },
		{ kind: 'box', text: 'Insert missing comma after matching braces and quotes', top: 25, left: -4, checked: true },
		{ kind: 'box', text: 'Automatically manage commas when pasting JSON fragments', top: 54, left: -4, checked: true },
		{ kind: 'box', text: 'Escape text on paste in string literals', top: 83, left: -4, checked: true },
		{ kind: 'box', text: 'Automatically add quotes to property names when typing \':\'', top: 112, left: -4, checked: true },
		{ kind: 'box', text: 'Automatically add whitespace when typing \':\' after property names', top: 141, left: -4, checked: true },
		{ kind: 'box', text: 'Automatically move \':\' after the property name if typed inside quotes', top: 170, left: -4, checked: false },
		{ kind: 'box', text: 'Automatically move comma after the property value or array element if inside quotes', top: 199, left: -4, checked: false },
	] },
	{ path: 'Editor > General > Smart Keys > Markdown', height: 484, rows: w => [
		{ kind: 'heading', text: 'Tables', top: 0, width: w },
		{ kind: 'box', text: 'Reformat table when typing', top: 25, left: 20, checked: false },
		{ kind: 'box', text: 'Insert HTML line break (\'<br/>\') instead of new line inside table cells', top: 54, left: 20, checked: true },
		{ kind: 'box', text: 'Use Shift+Enter to insert new table row', top: 83, left: 20, checked: true },
		{ kind: 'box', text: 'Use Tab/Shift+Tab to navigate table cells', top: 112, left: 20, checked: true },
		{ kind: 'heading', text: 'Lists', top: 165, width: w },
		{ kind: 'box', text: 'Adjust indentation on type', top: 190, left: 20, checked: true },
		{ kind: 'box', text: 'Use smart Enter and Backspace', top: 219, left: 20, checked: true },
		{ kind: 'box', text: 'Renumber list when typing', top: 248, left: 20, checked: false },
		{ kind: 'combo', text: 'List numerating:', nameLeft: 24, top: 278, at: 114, width: 169, value: 'Sequentially' },
		{ kind: 'heading', text: 'Other', top: 341, width: w },
		{ kind: 'box', text: 'Insert links to images or files on drag-and-drop', top: 366, left: 20, checked: true, setting: markdownDrop },
		{ kind: 'text', text: 'Emphasis style', top: 399, left: 24 },
		{ kind: 'radio', text: 'Asterisks: *italic*, **bold**', top: 420, left: 44, checked: true },
		{ kind: 'radio', text: 'Underscores: _italic_, __bold__', top: 449, left: 44, checked: false },
	] },
	{ path: 'Editor > General > Smart Keys > HTML/CSS', height: 312, rows: w => [
		{ kind: 'heading', text: 'XML/HTML', top: 0, width: w },
		{ kind: 'box', text: 'Insert closing tag on tag completion', top: 25, left: 20, checked: true },
		{ kind: 'box', text: 'Insert required attributes on tag completion', top: 54, left: 20, checked: true },
		{ kind: 'box', text: 'Insert required subtags on tag completion', top: 83, left: 20, checked: true },
		{ kind: 'box', text: 'Start attribute on tag completion', top: 112, left: 20, checked: true },
		{ kind: 'box', text: 'Add quotes for attribute value on typing \'=\' and attribute completion', top: 141, left: 20, checked: true, setting: { key: 'html.autoCreateQuotes' } },
		{ kind: 'box', text: 'Auto-close tag on typing \'</\'', top: 170, left: 20, checked: true, setting: { key: 'html.autoClosingTags' } },
		{ kind: 'box', text: 'Simultaneous \'<tag></tag>\' editing', top: 199, left: 20, checked: true, setting: { key: 'editor.linkedEditing' } },
		{ kind: 'heading', text: 'CSS', top: 252, width: w },
		{ kind: 'box', text: 'Select whole CSS identifiers on double click', top: 277, left: 20, checked: true },
	] },
	{ path: 'Editor > General > Smart Keys > JavaScript', mode: 'java', height: 200, rows: () => [
		{ kind: 'box', text: 'Automatically replace string literal with template string on typing \'${\'', top: -4, left: -4, checked: true },
		{ kind: 'box', text: 'Start template string interpolation on typing \'$\'', top: 25, left: -4, checked: false },
		{ kind: 'box', text: 'Escape text on paste in string literals', top: 54, left: -4, checked: true },
		{ kind: 'box', text: 'Close HTML single tags when pasting code into JSX files', top: 83, left: -4, checked: true },
		{ kind: 'box', text: 'Escape JSDoc leading asterisks on copy and paste', top: 112, left: -4, checked: true },
	] },
	{ path: 'Editor > General > Smart Keys > SQL', mode: 'database', height: 200, rows: () => [
		{ kind: 'box', text: 'Insert string concatenation on Enter', top: -4, left: -4, checked: true, setting: { key: 'rocketbrain.editor.smartKeys.sqlConcatenation' } },
		{ kind: 'box', text: 'Close code blocks on Enter', top: 25, left: -4, checked: true, setting: { key: 'rocketbrain.editor.smartKeys.sqlCloseBlocks' } },
	] },
	{ path: 'Editor > Copyright > Copyright Profiles', mode: 'java', height: 566, rows: w => [
		{ kind: 'table', top: -10, left: -16, width: 120, height: 567, columns: [], rows: [], tools: ['Add', 'Remove', 'Duplicate', 'Import'], side: true, empty: 'No profiles', emptyTop: 191 },
		{ kind: 'note', text: 'Choose a profile on the left to edit it', top: 265, left: 105, width: w - 105, center: true },
	] },
	{ path: 'Editor > Copyright > Formatting > CSS', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > DTD', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: false },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['<!--', '  ~ Copyright (c) 2026. The notice of the chosen profile stands here,', '  ~ in the kind of comment this language has.', '  -->'] },
	] },
	{ path: 'Editor > Copyright > Formatting > Groovy', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > HTML', mode: 'java', height: 624, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 203 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 263, width: w - 277 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 115, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 283, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: false },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 155, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 283, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 287, top: 195, at: 344, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 203 },
		{ kind: 'box', text: 'Box', top: 234, left: 283, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 283, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 283, checked: true },
		{ kind: 'heading', text: 'Location in File', top: 345, width: w - 14 },
		{ kind: 'radio', text: 'Before doctype', top: 370, left: 20, checked: true },
		{ kind: 'radio', text: 'Before root tag', top: 399, left: 20, checked: false },
		{ kind: 'code', top: 452, left: 0, width: w - 12, height: 162, lines: ['<!--', '  ~ Copyright (c) 2026. The notice of the chosen profile stands here,', '  ~ in the kind of comment this language has.', '  -->'] },
	] },
	{ path: 'Editor > Copyright > Formatting > Java', mode: 'java', height: 653, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 203 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 263, width: w - 277 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 115, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 283, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 155, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 283, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 287, top: 195, at: 344, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 203 },
		{ kind: 'box', text: 'Box', top: 234, left: 283, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 283, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 283, checked: true },
		{ kind: 'heading', text: 'Location in File', top: 345, width: w - 14 },
		{ kind: 'radio', text: 'Before package', top: 370, left: 20, checked: true },
		{ kind: 'radio', text: 'Before imports', top: 399, left: 20, checked: false },
		{ kind: 'radio', text: 'Before class', top: 428, left: 20, checked: false },
		{ kind: 'code', top: 481, left: 0, width: w - 12, height: 162, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > JavaScript', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > Kotlin', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > Properties', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['#', '# Copyright (c) 2026. The notice of the chosen profile stands here,', '# in the kind of comment this language has.', '#'] },
	] },
	{ path: 'Editor > Copyright > Formatting > Shell Script', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['#', '# Copyright (c) 2026. The notice of the chosen profile stands here,', '# in the kind of comment this language has.', '#'] },
	] },
	{ path: 'Editor > Copyright > Formatting > SPI', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['#', '# Copyright (c) 2026. The notice of the chosen profile stands here,', '# in the kind of comment this language has.', '#'] },
	] },
	{ path: 'Editor > Copyright > Formatting > SVG', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['<!--', '  ~ Copyright (c) 2026. The notice of the chosen profile stands here,', '  ~ in the kind of comment this language has.', '  -->'] },
	] },
	{ path: 'Editor > Copyright > Formatting > TypeScript', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['/*', ' * Copyright (c) 2026. The notice of the chosen profile stands here,', ' * in the kind of comment this language has.', ' */'] },
	] },
	{ path: 'Editor > Copyright > Formatting > XHTML', mode: 'java', height: 550, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 210 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 270, width: w - 270 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 115, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 290, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: false },
		{ kind: 'field', text: 'Length:', nameLeft: 423, top: 155, at: 466, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 290, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 294, top: 195, at: 351, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 210 },
		{ kind: 'box', text: 'Box', top: 234, left: 290, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 290, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 290, checked: true },
		{ kind: 'code', top: 325, left: 0, width: w, height: 215, lines: ['<!--', '  ~ Copyright (c) 2026. The notice of the chosen profile stands here,', '  ~ in the kind of comment this language has.', '  -->'] },
	] },
	{ path: 'Editor > Copyright > Formatting > XML', mode: 'java', height: 624, rows: w => [
		{ kind: 'radio', text: 'No copyright', top: -2, left: -4, checked: false },
		{ kind: 'radio', text: 'Use default settings', top: 27, left: -4, checked: true },
		{ kind: 'radio', text: 'Use custom formatting options', top: 56, left: -4, checked: false },
		{ kind: 'heading', text: 'Comment Type', top: 89, width: 203 },
		{ kind: 'heading', text: 'Borders', top: 89, left: 263, width: w - 277 },
		{ kind: 'radio', text: 'Use block comment', top: 114, left: 20, checked: true },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 115, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator before', top: 119, left: 283, checked: false },
		{ kind: 'box', text: 'Prefix each line', top: 143, left: 44, checked: false },
		{ kind: 'field', text: 'Length:', nameLeft: 416, top: 155, at: 459, width: 72, nameDy: 8, value: '80' },
		{ kind: 'box', text: 'Separator after', top: 159, left: 283, checked: false },
		{ kind: 'radio', text: 'Use line comment', top: 172, left: 20, checked: false },
		{ kind: 'field', text: 'Separator:', nameLeft: 287, top: 195, at: 344, width: 50, nameDy: 8 },
		{ kind: 'heading', text: 'Relative Location', top: 225, width: 203 },
		{ kind: 'box', text: 'Box', top: 234, left: 283, checked: false },
		{ kind: 'radio', text: 'Before other comments', top: 250, left: 20, checked: true },
		{ kind: 'box', text: 'Add blank line before', top: 263, left: 283, checked: false },
		{ kind: 'radio', text: 'After other comments', top: 279, left: 20, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 292, left: 283, checked: true },
		{ kind: 'heading', text: 'Location in File', top: 345, width: w - 14 },
		{ kind: 'radio', text: 'Before doctype', top: 370, left: 20, checked: true },
		{ kind: 'radio', text: 'Before root tag', top: 399, left: 20, checked: false },
		{ kind: 'code', top: 452, left: 0, width: w - 12, height: 162, lines: ['<!--', '  ~ Copyright (c) 2026. The notice of the chosen profile stands here,', '  ~ in the kind of comment this language has.', '  -->'] },
	] },
	{ path: 'Editor > Language Injections > Advanced', mode: 'java', height: 604, rows: w => [
		{ kind: 'heading', text: 'Annotation Classes', top: 2, width: w - 14 },
		{ kind: 'text', text: 'Language annotation class', top: 31, left: 24 },
		{ kind: 'field', text: '', aria: 'Language annotation class', top: 54, at: 22, width: w - 70, height: 29, value: 'org.intellij.lang.annotations.Language' },
		{ kind: 'button', text: '...', top: 54, left: w - 48, width: 34 },
		{ kind: 'text', text: 'Pattern annotation class', top: 95, left: 24 },
		{ kind: 'field', text: '', aria: 'Pattern annotation class', top: 118, at: 22, width: w - 70, height: 29, value: 'org.intellij.lang.annotations.Pattern' },
		{ kind: 'button', text: '...', top: 118, left: w - 48, width: 34 },
		{ kind: 'text', text: 'Substitution annotation class', top: 159, left: 24 },
		{ kind: 'field', text: '', aria: 'Substitution annotation class', top: 182, at: 22, width: w - 70, height: 29, value: 'org.intellij.lang.annotations.Subst' },
		{ kind: 'button', text: '...', top: 182, left: w - 48, width: 34 },
		{ kind: 'heading', text: 'Runtime Pattern Validation', top: 243, width: w - 14 },
		{ kind: 'radio', text: 'No runtime instrumentation', top: 268, left: 20, checked: false },
		{ kind: 'radio', text: 'Instrument with assertions', top: 297, left: 20, checked: true },
		{ kind: 'radio', text: 'Instrument with IllegalArgumentException', top: 326, left: 20, checked: false },
		{ kind: 'heading', text: 'Performance', top: 379, width: w - 14 },
		{ kind: 'radio', text: 'Do not analyze anything (fast)', top: 404, left: 20, checked: false },
		{ kind: 'radio', text: 'Analyze references', top: 433, left: 20, checked: true },
		{ kind: 'radio', text: 'Look for variable assignments', top: 462, left: 20, checked: false },
		{ kind: 'radio', text: 'Use dataflow analysis (slow)', top: 491, left: 20, checked: false },
		{ kind: 'box', text: 'Convert undefined operands to text in concatenations', top: 540, left: -4, checked: false },
		{ kind: 'box', text: 'Add @Language annotation or comment if needed', top: 569, left: -4, checked: false },
	] },
];
// The names of a page's rows, for the search field of Settings.
export function recordedPageText(page: RecordedPage): string {
	const nothing = { value: () => undefined, state: { classRow: -1, customBrowser: false } } as unknown as RecordedPageContext;
	return page.rows(600, nothing).flatMap(row => 'text' in row && row.kind !== 'comment' && row.kind !== 'note' ? [row.text] : row.kind === 'table' ? row.columns : []).join('\n');
}
const markdownSettings = [{ key: 'markdown.preview.fontSize', label: 'Preview font size' }, { key: 'markdown.preview.scrollPreviewWithEditor', label: 'Sync scroll in the editor and preview' }, { key: 'markdown.preview.scrollEditorWithPreview', label: 'Sync scroll in the editor and preview' }];
const schemaSettings = [{ key: 'json.schemaDownload.enable', label: 'Allow downloading JSON Schemas from remote sources' }];
const debuggerSettings = [['debug.openDebug', 'Show debug window on breakpoint'], ['debug.focusWindowOnBreak', 'Focus application on breakpoint'], ['rocketbrain.debug.hideWindowOnEnd', 'Hide debug window on process termination'], ['rocketbrain.debug.centerExecutionPoint', 'Scroll execution point to center'],
	['rocketbrain.debug.runToCursorByNumber', 'Click line number to perform run to cursor'], ['rocketbrain.debug.removeBreakpoint', 'Remove breakpoint'], ['rocketbrain.debug.confirmRemoval', 'Confirm removal of conditional or logging breakpoints']].map(([key, label]) => ({ key, label }));
const valueSettings = [['rocketbrain.debug.sortValues', 'Sort values alphabetically'], ['rocketbrain.debug.autoExpressions', 'Enable auto expressions in Variables view'], ['debug.inlineValues', 'Show values inline'], ['rocketbrain.debug.valueTooltip', 'Show value tooltip'], ['rocketbrain.debug.valueTooltipDelay', 'Value tooltip delay'], ['rocketbrain.debug.valueTooltipOnSelection', 'Show value tooltip on code selection']].map(([key, label]) => ({ key, label }));
// The settings behind a page's rows, for its own Apply and Revert changes.
export const recordedPageSettings: Readonly<Record<string, readonly { key: string; label: string }[]>> = {
	'Build, Execution, Deployment > Compiler': [{ key: showFirstError.key, label: 'Automatically show first error in editor' }, { key: notifyBuild.key, label: 'Display notification on build completion' }],
	'Build, Execution, Deployment > Coverage': [['whenGathered', 'When New Coverage Is Gathered'], ['activateView', 'Activate Coverage View'], ['showInProject', 'Show coverage in the project view'], ['collectTests', 'Collect coverage in test folders']].map(([name, label]) => ({ key: `rocketbrain.java.coverage.${name}`, label })),
	'Build, Execution, Deployment > Debugger': [...debuggerSettings, { key: 'rocketbrain.java.debugger.killImmediately', label: 'Kill the debug process immediately' }], 'Build, Execution, Deployment > Debugger > HotSwap': [['buildFirst', 'Build project before reloading classes'], ['suggest', 'Suggest HotSwap in the editor when code is modified'], ['afterBuild', 'Reload classes after compilation']].map(([name, label]) => ({ key: `rocketbrain.java.hotSwap.${name}`, label })),
	'Tools > Debugger': debuggerSettings,
	'Build, Execution, Deployment > Debugger > Data Views': valueSettings, 'Tools > Debugger > Data Views': valueSettings,
	'Build, Execution, Deployment > Debugger > Data Views > Java': [{ key: dataViewsKey, label: 'Data Views of Java' }, { key: toStringForKey, label: 'Enable \'toString()\' object view' }],
	'Build, Execution, Deployment > Debugger > Data Views > Java Type Renderers': [{ key: renderersKey, label: 'Java Type Renderers' }],
	'Build, Execution, Deployment > Debugger > Stepping': [{ key: stepFiltersKey, label: 'Stepping' }],
	'Tools > HTTP Client': [{ key: httpMethods.key, label: 'Custom HTTP methods' }],
	'Tools > Diff & Merge': [{ key: contextLines.key, label: 'Context lines' }, { key: 'rocketbrain.merge.applyNonConflicting', label: 'Automatically apply non-conflicting changes' }, { key: 'rocketbrain.merge.resolveImports', label: 'Automatically resolve conflicts in import statements' }],
	'Tools > Diff & Merge > External Diff Tools': [['enabled', 'Enable external tools'], ['tools', 'Configure external tools'], ['associations', 'Tools of file types']].map(([name, label]) => ({ key: `rocketbrain.externalDiff.${name}`, label })),
	'Tools > Web Browsers and Preview': [{ key: externalBrowserKey, label: 'Default Browser' }],
	'Languages & Frameworks > Markdown': markdownSettings, 'Languages > Markdown': markdownSettings,
	'Languages & Frameworks > Schemas and DTDs > Remote JSON Schemas': schemaSettings, 'Languages > Schemas and DTDs > Remote JSON Schemas': schemaSettings,
	'Languages & Frameworks > TypeScript': [{ key: 'js/ts.tsserver.experimental.enableProjectDiagnostics', label: 'Show project errors' }, { key: 'js/ts.suggestionActions.enabled', label: 'Show suggestions' }, { key: scriptMemoryKey, label: 'Set memory limit' }],
	'Editor > General > Smart Keys > SQL': [{ key: 'rocketbrain.editor.smartKeys.sqlConcatenation', label: 'Insert string concatenation on Enter' }, { key: 'rocketbrain.editor.smartKeys.sqlCloseBlocks', label: 'Close code blocks on Enter' }],
	'Editor > General > Smart Keys > HTML/CSS': [{ key: 'html.autoCreateQuotes', label: 'Add quotes for attribute value' }, { key: 'html.autoClosingTags', label: 'Auto-close tag' }, { key: 'editor.linkedEditing', label: 'Simultaneous tag editing' }],
	'Editor > General > Smart Keys > Markdown': [{ key: 'markdown.editor.drop.enabled', label: 'Insert links to images or files on drag-and-drop' }],
};
// END ROCKETBRAIN RECORDED PAGES
