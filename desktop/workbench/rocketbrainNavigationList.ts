import type { ITreeItem } from '../common/views.js';
import { gitPart } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN NAVIGATION LIST
// The neighbours of a segment of the navigation bar: Alt+Home and Select In | Navigation Bar of IntelliJ IDEA 2026.3 go to the segment of
// the file and open this list above it. The focus stays on the segment, which hands its keys on to the list.

export interface NavigationNeighbour { label: string; icon?: string; isCurrent?: boolean; run(): unknown; dress?(row: HTMLElement, label: HTMLElement): void }
/** `key` answers whether the list has used the key. */
export interface NavigationList { key(name: string): boolean; close(): void }
const navigationRow = 24, navigationRows = 8;

/** The list above a segment, or below it where there is no room above. It closes when the segment loses the focus. */
export function showNavigationList(root: HTMLElement, segment: HTMLElement, name: string, rows: readonly NavigationNeighbour[]): NavigationList {
	const document = root.ownerDocument, view = document.defaultView!, popup = gitPart(document, 'div', 'rb-numbered rb-navigation-list show-file-icons'), list = gitPart(document, 'div', 'rb-numbered-list');
	let selected = -1, isOpen = true;
	list.id = 'rb-navigation-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', name);
	const states = { 'aria-haspopup': 'listbox', 'aria-expanded': 'true', 'aria-controls': list.id };
	const close = () => {
		if (!isOpen) return; isOpen = false; popup.remove(); document.removeEventListener('pointerdown', outside, true); segment.removeEventListener('blur', close);
		for (const state of [...Object.keys(states), 'aria-activedescendant']) segment.removeAttribute(state);
	};
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const run = (index: number) => { close(); rows[index]?.run(); };
	const items = rows.map((row, index) => {
		const item = gitPart(document, 'div', 'rb-numbered-row'), label = gitPart(document, 'span', 'rb-numbered-label', row.label), icon = gitPart(document, 'span', `rb-switcher-icon${row.icon ? ` codicon codicon-${row.icon}` : ''}`);
		item.id = `rb-navigation-list-${index}`; item.setAttribute('role', 'option'); item.append(icon, label); row.dress?.(item, label);
		item.style.paddingLeft = '8px'; Object.assign(icon.style, { flex: '0 0 24px', fontSize: '16px' });
		item.addEventListener('mousemove', () => { if (selected !== index) select(index); }); item.addEventListener('click', () => run(index)); list.append(item); return item;
	});
	const select = (index: number) => {
		selected = Math.max(0, Math.min(items.length - 1, index)); items.forEach((item, at) => item.setAttribute('aria-selected', String(at === selected)));
		segment.setAttribute('aria-activedescendant', items[selected].id); items[selected].scrollIntoView?.({ block: 'nearest' });
	};
	// A press on the list must not take the focus from the segment.
	popup.addEventListener('mousedown', event => event.preventDefault());
	Object.assign(popup.style, { minWidth: '0', padding: '4px' }); Object.assign(list.style, { maxHeight: `${navigationRow * navigationRows}px`, overflowX: 'hidden', overflowY: items.length > navigationRows ? 'scroll' : 'hidden' });
	popup.append(list); root.append(popup);
	const box = segment.getBoundingClientRect(), { offsetWidth: width, offsetHeight: height } = popup;
	popup.style.left = `${Math.max(4, Math.min(box.left, view.innerWidth - width - 4))}px`; popup.style.top = `${box.top - height >= 4 ? box.top - height : box.bottom}px`;
	for (const [state, value] of Object.entries(states)) segment.setAttribute(state, value);
	document.addEventListener('pointerdown', outside, true); segment.addEventListener('blur', close); select(rows.findIndex(row => row.isCurrent));
	return { close, key: name => {
		if (!isOpen) return false;
		const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: navigationRows, PageUp: -navigationRows } as Record<string, number>)[name];
		if (step) select(selected + step); else if (name === 'Home') select(0); else if (name === 'End') select(items.length - 1);
		else if (name === 'Enter') run(selected); else if (name === 'Escape') close(); else return false;
		return true;
	} };
}

export const navigationRowName = (row: ITreeItem) => { const name = row.label?.label ?? ''; return typeof name === 'string' ? name : name.value; };
/** The rows from the top of a tree down to the one with this handle, or to the one these names lead to. Folders above the first name are passed. */
export function navigationTreePath(rows: readonly ITreeItem[] | undefined, target: string | readonly string[]): ITreeItem[] | undefined {
	const isHandle = typeof target === 'string';
	for (const row of rows ?? []) {
		if (isHandle ? row.handle !== target : navigationRowName(row) !== target[0]) continue;
		if (isHandle || target.length === 1) return [row];
		const below = navigationTreePath(row.children, target.slice(1)); if (below) return [row, ...below];
	}
	for (const row of rows ?? []) { const below = row.children?.length ? navigationTreePath(row.children, target) : undefined; if (below) return [row, ...below]; }
	return undefined;
}
/** What the bar shows of a row of Database Explorer. */
export const navigationTreeNames = (path: readonly ITreeItem[]): string[] => ['Database', ...path.map(navigationRowName)];
/** The command that opens a row of Database Explorer: the data of a table or a view, or its definition while one is open. */
export function navigationRowCommand(row: ITreeItem, isDefinition: boolean): string | undefined {
	const kind = /^rocketbrain\.tree\.\w+\.(table|view|routine)\b/u.exec(row.contextValue ?? '')?.[1];
	return kind && `rocketbrain.db.tree.${isDefinition || kind === 'routine' ? 'goToDdl' : 'editData'}`;
}

/** A class as its file names it, and a member without its parameters. */
export const navigationSymbolName = (name: string): string => name.replace(/^<[^>]*>\s*/u, '').replace(/[(<].*$/su, '') || name;
/** The type a Java file is about: the only one in it, with the name of the file. */
export function navigationOnlyType<T extends { name: string; kind?: number }>(path: string, symbols: readonly T[]): T | undefined {
	const file = path.slice(path.lastIndexOf('/') + 1), types = /\.java$/iu.test(file) ? symbols.filter(symbol => navigationTypeKinds.has(symbol?.kind ?? -1)) : [];
	return types.length === 1 && navigationSymbolName(types[0].name).toLowerCase() === file.slice(0, -5).toLowerCase() ? types[0] : undefined;
}
// Class, enum, interface and record.
const navigationTypeKinds = new Set([4, 9, 10, 22]);
const navigationSymbolIcons: Record<number, string> = { 4: 'symbol-class', 5: 'symbol-method', 6: 'symbol-property', 7: 'symbol-field', 8: 'symbol-constructor', 9: 'symbol-enum', 10: 'symbol-interface', 13: 'symbol-constant', 21: 'symbol-enum-member', 22: 'symbol-struct' };
/** Names a segment, with the sign Structure or Database Explorer has for it in front: the kind of a symbol, or the icon of a row. */
export function navigationName(segment: HTMLElement, label: string, sign?: number | string): void {
	segment.textContent = label; const icon = typeof sign === 'number' ? navigationSymbolIcons[sign] : sign; if (!icon) return;
	const part = gitPart(segment.ownerDocument, 'span', `rb-navigation-icon codicon codicon-${icon}`); part.setAttribute('aria-hidden', 'true');
	Object.assign(part.style, { fontSize: '16px', marginRight: '4px', verticalAlign: 'text-bottom' }); segment.prepend(part);
}
// END ROCKETBRAIN NAVIGATION LIST
