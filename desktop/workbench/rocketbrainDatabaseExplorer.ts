import { endWithFocus, showRecordedMenu } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DATABASE EXPLORER
// The eye button of Database Explorer as recorded in DataGrip 2026.3 (orig-dg/pages-0311): one list with captions and marks, and
// Filter above it, which opens the kinds of objects in the same place.
interface ExplorerOption { label: string; id?: string | null; value: boolean }
interface ExplorerKind { kind: string; label: string; shown: boolean }
export interface ExplorerOptions { groups: { title: string; rows: (ExplorerOption | null)[] }[]; kinds: ExplorerKind[] }
export interface ExplorerOptionsHost {
	/** Where the popup goes: the window of the button, also when Database Explorer has a window of its own. */
	container(): HTMLElement;
	options(): Promise<ExplorerOptions | undefined>;
	set(id: string, value: unknown): Promise<unknown>;
	opened(close: () => void): void;
	failed(error: unknown): void;
}

/** Filter, then the options by group. `filter` opens the check boxes of the kinds. */
export function databaseViewOptionRows(options: ExplorerOptions, set: (id: string, value: unknown) => void, filter: () => void): RecordedMenuEntry[] {
	return [{ title: 'Filter', run: filter }, ...options.groups.flatMap((group): RecordedMenuEntry[] => ['-', { caption: group.title },
		...group.rows.map((row): RecordedMenuEntry => row ? { title: row.label, checked: row.value, run: row.id ? () => set(row.id!, !row.value) : undefined } : '-')])];
}
export async function showDatabaseViewOptions(button: HTMLElement, host: ExplorerOptionsHost): Promise<void> {
	const options = await host.options();
	if (!options || button.isConnected === false) return;
	const { left, bottom } = button.getBoundingClientRect(), point = { x: left, y: bottom };
	const set = (id: string, value: unknown) => { host.set(id, value).catch(error => host.failed(error)); };
	const rows = databaseViewOptionRows(options, set, () => host.opened(showKindFilter(host.container(), point, options.kinds, hidden => set('hiddenKinds', hidden))));
	host.opened(showRecordedMenu(host.container(), point, 'Database Explorer View Options', rows));
}

/** The icons the tree gives the kinds (src/db/source-tree.js). */
const KIND_ICONS: Record<string, string> = { column: 'symbol-field', key: 'key', 'foreign key': 'references', index: 'list-ordered', check: 'checklist', trigger: 'zap', collation: 'sort-precedence', module: 'package',
	routine: 'symbol-function', table: 'table', 'virtual table': 'table', view: 'eye', 'materialized view': 'eye' };
/** The kinds with a check box each, and All, None and Invert below them. Every change shows in the tree at once. */
export function showKindFilter(root: HTMLElement, point: { x: number; y: number }, kinds: ExplorerKind[], changed: (hidden: string[]) => void): () => void {
	const document = root.ownerDocument, view = document.defaultView!, maker = (view.opener as Window | null | undefined)?.document ?? document;
	const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => { const element = maker.createElement(tag); element.className = className; return element; };
	const popup = create('div', 'rb-db-filter'), list = create('div', 'rb-db-filter-list'), buttons = create('div', 'rb-db-filter-buttons');
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Filter');
	const boxes = kinds.map(({ kind, label, shown }) => {
		const row = create('label', 'rb-db-filter-row'), box = create('input', ''), icon = create('span', `rb-db-filter-icon codicon codicon-${KIND_ICONS[kind] ?? 'table'}`), name = create('span', '');
		box.type = 'checkbox'; box.checked = shown; name.textContent = label; icon.setAttribute('aria-hidden', 'true');
		box.addEventListener('change', tell);
		row.append(box, icon, name); list.append(row);
		return { kind, box };
	});
	function tell(): void { changed(boxes.filter(({ box }) => !box.checked).map(({ kind }) => kind)); }
	for (const [title, next] of [['All', () => true], ['None', () => false], ['Invert', (now: boolean) => !now]] as [string, (now: boolean) => boolean][]) {
		const button = create('button', 'rb-db-filter-button');
		button.type = 'button'; button.textContent = title;
		button.addEventListener('click', () => { for (const { box } of boxes) box.checked = next(box.checked); tell(); });
		buttons.append(button);
	}
	popup.append(list, buttons); root.append(popup);
	popup.style.left = `${Math.max(8, Math.min(point.x, view.innerWidth - 262))}px`;
	popup.style.top = `${Math.max(8, Math.min(point.y, view.innerHeight - 208))}px`;
	const close = () => { popup.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keydown, true); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const keydown = (event: KeyboardEvent) => {
		const at = boxes.findIndex(({ box }) => box === document.activeElement);
		if (event.key === 'Escape') close();
		else if (at >= 0 && event.key === 'ArrowDown') boxes[(at + 1) % boxes.length].box.focus();
		else if (at >= 0 && event.key === 'ArrowUp') boxes[(at - 1 + boxes.length) % boxes.length].box.focus();
		else return;
		event.preventDefault(); event.stopPropagation();
	};
	const previous = document.activeElement as HTMLElement | null; endWithFocus(popup, close, () => previous?.focus?.());
	document.addEventListener('pointerdown', outside, true);
	document.addEventListener('keydown', keydown, true);
	boxes[0]?.box.focus();
	return close;
}
// END ROCKETBRAIN DATABASE EXPLORER
