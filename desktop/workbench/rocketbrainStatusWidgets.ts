import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN STATUS WIDGETS
// Five widgets of the status bar: the aggregate of a grid's selected cells, the place in the grid, Power Save Mode, the
// Memory Indicator and File System Sync, which turns while the files of the project are read again. Notes of the original: docs/desktop-03170-build-window.md

// What the grid with the focus says. Rows and columns count from one.
export interface GridStatus { row: number; column: number; cells: number; rows: number; aggregator: string; value: string; all: boolean; copy: boolean }
export interface StatusWidget { name: string; text: string; ariaLabel: string; tooltip: string; command?: string }
export interface StatusWidgetsHost {
	readonly root: HTMLElement;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	add(widget: StatusWidget, id: string): { update(widget: StatusWidget): void; dispose(): void };
	visible(id: string): boolean;
	hide(id: string): void;
	saving(): boolean;
	focusBack(previous: HTMLElement | null): void;
	read(key: string): string | null;
	write(key: string, value: string): void;
	mode(): string;
	// The Notifications tool window, which the bell of the Database mode opens and hides.
	bell?: { run?(): unknown; pressed?(): boolean };
}
// A widget of the extension asks for its popup above itself: the rows it names, and the command that hears the chosen row.
export type StatusWidgetMenuRow = '-' | { caption: string } | { id: string; title: string; disabled?: boolean };
export interface StatusWidgetMenu { entry: string; label: string; answer: string; rows: StatusWidgetMenuRow[] }
export function readStatusWidgetMenu(value: unknown): StatusWidgetMenu | undefined {
	const menu = value as StatusWidgetMenu | undefined, text = (item: unknown, limit = 200) => typeof item === 'string' && item.length > 0 && item.length <= limit;
	if (!menu || typeof menu !== 'object' || !text(menu.entry) || !text(menu.label) || !text(menu.answer) || !Array.isArray(menu.rows) || menu.rows.length > 300) return undefined;
	const rows = menu.rows.filter(row => row === '-' || row && typeof row === 'object' && ('caption' in row ? text(row.caption) : text(row.id) && text(row.title)));
	return rows.length === menu.rows.length ? { entry: menu.entry, label: menu.label, answer: menu.answer, rows } : undefined;
}
export const statusWidgetIds = { aggregator: 'rocketbrain.aggregator', position: 'rocketbrain.gridPosition', power: 'rocketbrain.powerSaveMode', memory: 'rocketbrain.memoryIndicator', sync: 'rocketbrain.fileSystemSync' };
export const gridAggregators = ['AVG', 'COEFFICIENT_OF_VARIATION', 'COLS', 'COUNT', 'COUNT_NUMS', 'MAX', 'MEDIAN', 'MIN', 'ROWS', 'SUM'];
const command = 'rocketbrain.desktop.statusWidget.', firstKey = 'rocketbrain.workbench.statusWidgets', syncKey = 'rocketbrain.workbench.statusWidgets.sync';

export function gridStatusTexts(status: GridStatus): { aggregator: string; position: string } {
	const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
	return { aggregator: `${status.aggregator}: ${status.value}`, position: !status.cells ? '' : `${status.cells > 1 ? `${count(status.cells, 'cell')}, ${count(status.rows, 'row')}     ` : ''}${status.row}:${status.column}` };
}
function readGridStatus(value: unknown): GridStatus | undefined {
	const given = value as GridStatus | undefined, number = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
	return given && typeof given === 'object' && [given.row, given.column, given.cells, given.rows].every(number) && gridAggregators.includes(given.aggregator) && typeof given.value === 'string'
		? { ...given, value: given.value.slice(0, 60) } : undefined;
}

export function connectStatusWidgets(host: StatusWidgetsHost) {
	const view = host.root.ownerDocument.defaultView!, drops: { dispose(): void }[] = [], entries = new Map<string, ReturnType<StatusWidgetsHost['add']>>();
	let grid: GridStatus | undefined, frame: HTMLElement | null = null, leaving = 0;
	const show = (id: string, widget: StatusWidget | undefined) => {
		const entry = entries.get(id);
		if (!widget) { entry?.dispose(); entries.delete(id); }
		else if (entry) entry.update(widget);
		else entries.set(id, host.add(widget, id));
	};
	const element = (id: string) => host.root.querySelector<HTMLElement>(`.part.statusbar [id="${id}"]`);

	const showGrid = () => {
		const texts = grid && gridStatusTexts(grid);
		show(statusWidgetIds.aggregator, texts && { name: 'Aggregator', text: texts.aggregator, ariaLabel: texts.aggregator, tooltip: 'The aggregate of the selected cells', command: command + 'aggregator' });
		show(statusWidgetIds.position, texts?.position ? { name: 'Grid Position', text: texts.position, ariaLabel: `Grid position ${texts.position}`, tooltip: 'Go to Row', command: command + 'position' } : undefined);
	};
	// A press on a widget takes the focus out of the grid, so the widgets stay for a moment after the grid has lost it.
	drops.push(host.command('rocketbrain.desktop.gridStatus', value => {
		view.clearTimeout(leaving);
		const status = readGridStatus(value);
		if (status) { grid = status; frame = host.root.ownerDocument.activeElement as HTMLElement | null; showGrid(); }
		else leaving = view.setTimeout(() => { grid = undefined; showGrid(); }, 400);
	}));
	const act = (action: string) => { host.focusBack(frame); void host.run('rocketbrain.db.gridStatusAction', action); };
	drops.push(host.command(command + 'aggregator', () => {
		if (!grid) return;
		const { aggregator, all, copy } = grid, at = element(statusWidgetIds.aggregator)?.getBoundingClientRect();
		host.menu({ x: at?.left ?? 0, y: at?.top ?? 0 }, 'Aggregator', [{ title: `Copy Aggregation Result (${aggregator})`, key: 'Ctrl+Shift+C', run: copy ? () => act('copy') : undefined }, '-',
			...gridAggregators.map(name => ({ title: name, checked: name === aggregator, run: () => act(name) })), '-', { title: 'Show All Aggregators', run: all ? () => act('all') : undefined }]);
	}), host.command(command + 'position', () => { if (grid) act('goToRow'); }));
	drops.push(host.command(command + 'menu', value => {
		const menu = readStatusWidgetMenu(value);
		if (!menu) return false;
		const at = element(menu.entry)?.getBoundingClientRect();
		host.menu({ x: at?.left ?? 0, y: at?.top ?? 0 }, menu.label, menu.rows.map(row => row === '-' || 'caption' in row ? row
			: { title: row.title, run: row.disabled ? undefined : () => void host.run(menu.answer, row.id) }));
		return true;
	}));

	const showPower = () => {
		const on = host.saving(), text = `Power save mode: ${on ? 'on' : 'off'}`;
		show(statusWidgetIds.power, { name: 'Power Save Mode', text: '$(eye)', ariaLabel: text, tooltip: text, command: 'rocketbrain.desktop.powerSave' });
		// An eye while the code is inspected, a battery while power is saved.
		element(statusWidgetIds.power)?.classList.toggle('rb-saving', on);
	};
	// Every read that begins ends too, and several may be on their way.
	let reads = 0; const showSync = () => {
		const text = reads ? 'Synchronizing files' : 'Files are up to date'; show(statusWidgetIds.sync, { name: 'File System Sync', text: reads ? '$(sync~spin)' : '$(sync)', ariaLabel: text, tooltip: text }); element(statusWidgetIds.sync)?.classList.toggle('rb-resting', !reads);
	};
	drops.push(host.command(command + 'sync', isReading => { reads = Math.max(0, reads + (isReading === true ? 1 : -1)); showSync(); }));
	// The memory of this window's scripts, of what they may take at most.
	const heap = () => (view.performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } } | undefined)?.memory;
	const showMemory = () => {
		const memory = heap();
		if (!memory || entries.has(statusWidgetIds.memory) && !host.visible(statusWidgetIds.memory)) return;
		const [used, most] = [memory.usedJSHeapSize, memory.jsHeapSizeLimit].map(bytes => Math.round(bytes / 1048576)), text = `${used} of ${most}M`;
		show(statusWidgetIds.memory, { name: 'Memory Indicator', text, ariaLabel: `Memory: ${text}`, tooltip: `This window uses ${used} MB of at most ${most} MB` });
		element(statusWidgetIds.memory)?.style.setProperty('--rb-memory', `${Math.min(100, 100 * used / most).toFixed(1)}%`);
	};
	// DataGrip's bell opens and hides the Notifications tool window and looks pressed while it is open, where Code OSS's opens its list.
	const bellOf = (event: Event) => host.bell && host.mode() === 'database' ? (event.target as HTMLElement | null)?.closest?.('.part.statusbar [id="status.notifications"]') : null;
	const tint = () => element('status.notifications')?.classList.toggle('rb-pressed', host.mode() === 'database' && host.bell?.pressed?.() === true);
	const ring = (event: Event) => {
		const { key } = event as KeyboardEvent; if (!bellOf(event) || key !== undefined && key !== 'Enter' && key !== ' ') return;
		event.preventDefault(); event.stopImmediatePropagation(); void Promise.resolve(host.bell!.run?.()).then(tint);
	};
	for (const kind of ['click', 'keydown']) { host.root.addEventListener(kind, ring, true); drops.push({ dispose: () => host.root.removeEventListener(kind, ring, true) }); }
	// Both are off until they are chosen, as in the originals.
	if (host.read(firstKey) === null) { host.hide(statusWidgetIds.power); host.hide(statusWidgetIds.memory); host.write(firstKey, '1'); }
	if (host.read(syncKey) === null) { host.hide(statusWidgetIds.sync); host.write(syncKey, '1'); }
	showPower(); showMemory(); showSync();
	const clock = heap() ? view.setInterval(showMemory, 2000) : 0;
	return {
		get grid() { return !!grid; },
		refresh: showPower, tint,
		dispose() { if (clock) view.clearInterval(clock); view.clearTimeout(leaving); for (const drop of [...drops.splice(0), ...entries.values()]) drop.dispose(); entries.clear(); },
	};
}
// END ROCKETBRAIN STATUS WIDGETS
