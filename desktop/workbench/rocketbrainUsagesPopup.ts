import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN USAGES POPUP
// Show Usages of DataGrip 2026.3 (Ctrl+Alt+F7, docs/desktop-04580-sql-find-usages.md): a window at the caret with what was looked for and
// the number of usages, a row of toggles, and one row for each usage: the file, the line, read or write, and the line with the name in bold.
// The usage at the caret is marked Current. And the red words above the caret where there is nothing to look for.

export interface UsagesPopupPlace { uri: string; line: number; column: number; endLine: number; endColumn: number; type?: string; access?: 'read' | 'write'; nonCode?: boolean }
export interface UsagesPopupRequest { caption: string; name: string; detail?: string; where: string; access?: boolean; places: UsagesPopupPlace[]; from?: { uri: string; line: number; column: number } }
export interface UsagesPopupAnswer { action: 'open' | 'window' | 'settings' | 'scope'; index?: number; scope?: string }
export interface UsagesPopupRow { place: UsagesPopupPlace; index: number; file: string; path: string; text: string; from: number; to: number; current: boolean; console: boolean }

const usagePart = <K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className = '', text?: string) => { const made = document.createElement(tag); if (className) made.className = className; if (text !== undefined) made.textContent = text; return made; };
const usageIcon = (document: Document, name: string, className = '') => usagePart(document, 'span', `codicon codicon-${name}${className ? ' ' + className : ''}`);

/** The rows of the popup: one for each usage, or each line with Merge Usages from the Same Line. */
export function usagesPopupRows(request: UsagesPopupRequest, lines: (uri: string, line: number) => string | undefined, options: { merge: boolean; read: boolean; write: boolean; comments: boolean }): UsagesPopupRow[] {
	const rows: UsagesPopupRow[] = [], seen = new Set<string>();
	request.places.forEach((place, index) => {
		if (place.access === 'read' && !options.read || place.access === 'write' && !options.write || place.nonCode && !options.comments) return;
		const key = `${place.uri}:${place.line}`; if (options.merge && seen.has(key)) return; seen.add(key);
		const whole = lines(place.uri, place.line) ?? '', indent = whole.length - whole.trimStart().length, text = whole.trim(), parts = place.uri.split('/'), file = decodeURIComponent(parts.at(-1) ?? '');
		const from = request.from, current = !!from && from.uri === place.uri && from.line >= place.line && from.line <= place.endLine && (from.line !== place.line || from.column >= place.column) && (from.line !== place.endLine || from.column <= place.endColumn);
		rows.push({ place, index, file, path: decodeURIComponent(parts.slice(0, -1).join('/').replace(/^file:\/\/\/?/u, '')), text, from: Math.max(0, place.column - 1 - indent), to: Math.max(0, (place.endLine === place.line ? place.endColumn : whole.length + 1) - 1 - indent), current, console: place.type === 'Usage in Database Consoles' });
	});
	return rows;
}

interface UsagesPopupHost { root: HTMLElement; menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void; scopes(): Promise<{ id: string; label: string; off?: boolean }[]> }
/** The window at a place of the screen. Answers what was chosen, or undefined. back: gives the focus to where it was when nothing was chosen. */
export function showUsagesPopup(host: UsagesPopupHost, request: UsagesPopupRequest, lines: (uri: string, line: number) => string | undefined, at: { x: number; y: number }, back: () => void = () => undefined): { answer: Promise<UsagesPopupAnswer | undefined>; close(): void; readonly element: HTMLElement } {
	const document = host.root.ownerDocument, page = document.defaultView!, box = usagePart(document, 'div', 'rb-up'), head = usagePart(document, 'div', 'rb-up-head'), tools = usagePart(document, 'div', 'rb-up-tools'), list = usagePart(document, 'div', 'rb-up-list'), foot = usagePart(document, 'div', 'rb-up-foot');
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Show Usages'); box.tabIndex = -1; list.setAttribute('role', 'listbox');
	const options = { merge: true, read: true, write: true, comments: true }; let rows: UsagesPopupRow[] = [], chosen = 0, isClosed = false, done: (value: UsagesPopupAnswer | undefined) => void = () => undefined;
	const answer = new Promise<UsagesPopupAnswer | undefined>(resolve => { done = resolve; });
	const close = (value?: UsagesPopupAnswer, isBack = !value) => { if (isClosed) return; isClosed = true; document.removeEventListener('pointerdown', outside, true); box.remove(); if (isBack) back(); done(value); };
	const outside = (event: Event) => { if (!box.contains(event.target as Node) && !(event.target as HTMLElement).closest?.('.rb-tool-window-context-menu')) close(); };
	const title = usagePart(document, 'span', 'rb-up-title'), count = usagePart(document, 'span', 'rb-up-count'), toFind = usagePart(document, 'button', 'rb-up-button codicon codicon-link-external');
	title.append(`${request.caption} `, usagePart(document, 'b', '', request.name), ...request.detail ? [' ', usagePart(document, 'span', 'rb-up-detail', request.detail)] : []);
	toFind.type = 'button'; toFind.title = 'Open in Find Tool Window Ctrl+Alt+F7'; toFind.setAttribute('aria-label', 'Open in Find Tool Window'); toFind.addEventListener('click', () => close({ action: 'window' }));
	head.append(title, count, toFind);
	const toggle = (icon: string, label: string, name: keyof typeof options, shown = true) => {
		const made = usagePart(document, 'button', `rb-up-button rb-up-toggle codicon codicon-${icon}`); made.type = 'button'; made.title = label; made.setAttribute('aria-label', label); made.hidden = !shown;
		const tint = () => made.setAttribute('aria-pressed', String(options[name])); tint(); made.addEventListener('click', () => { options[name] = !options[name]; tint(); draw(); }); return made;
	};
	// Show Options and Preview Source of the original have no part here yet: they stand there without an action.
	const still = (icon: string, label: string) => { const made = usagePart(document, 'button', `rb-up-button codicon codicon-${icon}`); made.type = 'button'; made.title = label; made.setAttribute('aria-label', label); made.disabled = true; return made; };
	const scope = usagePart(document, 'button', 'rb-up-scope'); scope.type = 'button'; scope.append(request.where, usageIcon(document, 'chevron-down'));
	scope.addEventListener('click', () => void host.scopes().then(list => { const at = scope.getBoundingClientRect(); host.menu({ x: at.left, y: at.bottom }, 'Scope', list.map(item => ({ title: item.label, checked: item.label === request.where, ...item.off ? {} : { run: () => close({ action: 'scope', scope: item.id }) } }))); }));
	const gear = usagePart(document, 'button', 'rb-up-button codicon codicon-gear'); gear.type = 'button'; gear.title = 'Usages Settings… Ctrl+Alt+Shift+F7'; gear.setAttribute('aria-label', 'Usages Settings…'); gear.addEventListener('click', () => close({ action: 'settings' }));
	tools.append(toggle('list-flat', 'Merge Usages from the Same Line', 'merge'), toggle('arrow-left', 'Show Read Access', 'read', request.access === true), toggle('arrow-right', 'Show Write Access', 'write', request.access === true), toggle('comment', 'Show Usages in Comments', 'comments'), still('eye', 'Show Options'), usagePart(document, 'span', 'rb-up-gap'), still('layout-sidebar-right', 'Preview Source'), scope, usagePart(document, 'span', 'rb-up-word', 'Usages'), gear);
	const pick = (index: number) => { chosen = Math.max(0, Math.min(rows.length - 1, index)); list.querySelectorAll('.rb-up-row').forEach((row, at) => row.setAttribute('aria-selected', String(at === chosen))); (list.children[chosen] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); foot.textContent = rows[chosen]?.path ?? ''; };
	const draw = () => {
		rows = usagesPopupRows(request, lines, options); const shown = rows.length; count.textContent = `${shown} ${shown === 1 ? 'usage' : 'usages'}`;
		list.replaceChildren(...rows.map((row, index) => {
			const item = usagePart(document, 'div', 'rb-up-row'), text = usagePart(document, 'span', 'rb-up-text'); item.setAttribute('role', 'option');
			text.append(row.text.slice(0, row.from), usagePart(document, 'b', '', row.text.slice(row.from, row.to)), row.text.slice(row.to));
			item.append(usageIcon(document, row.console ? 'terminal' : 'file', 'rb-up-file-icon'), usagePart(document, 'span', 'rb-up-file', row.file), usagePart(document, 'span', 'rb-up-line', String(row.place.line)),
				...row.place.access ? [usageIcon(document, row.place.access === 'write' ? 'arrow-right' : 'arrow-left', `rb-up-access rb-up-${row.place.access}`)] : [], text, ...row.current ? [usagePart(document, 'span', 'rb-up-current', 'Current')] : []);
			item.addEventListener('click', () => pick(index)); item.addEventListener('dblclick', () => close({ action: 'open', index: row.index })); return item;
		}));
		pick(Math.max(0, rows.findIndex(row => !row.current)));
	};
	box.addEventListener('keydown', event => {
		if (event.key === 'Escape') close(); else if (event.key === 'ArrowDown') pick(chosen + 1); else if (event.key === 'ArrowUp') pick(chosen - 1); else if (event.key === 'Home') pick(0); else if (event.key === 'End') pick(rows.length - 1);
		else if (event.key === 'Enter' || event.key === 'F4') { if (rows[chosen]) close({ action: 'open', index: rows[chosen].index }); } else if (event.key === 'F7' && event.ctrlKey && event.altKey && !event.shiftKey) close({ action: 'window' });
		else if (event.key === 'F7' && event.ctrlKey && event.altKey && event.shiftKey) close({ action: 'settings' }); else return;
		event.preventDefault(); event.stopPropagation();
	});
	box.append(head, tools, list, foot); host.root.append(box); draw();
	const size = box.getBoundingClientRect(); box.style.left = `${Math.max(4, Math.min(at.x, page.innerWidth - size.width - 4))}px`; box.style.top = `${Math.max(4, at.y + size.height > page.innerHeight - 4 ? at.y - size.height - 22 : at.y)}px`;
	// The list of the scopes is a menu of the window.
	document.addEventListener('pointerdown', outside, true); endWithFocus(box, () => close(undefined, false), back, place => !!place.closest('.rb-tool-window-context-menu')); box.focus(); return { answer, close: () => close(), element: box };
}

/**
 * Red words above the caret, gone with the next key, a click or after a while. The type of an expression is no error and stays until then.
 * A note tells what was done and stands under the line of the caret, whose height is at.height; its last line is fainter.
 */
export function showEditorHint(root: HTMLElement, lines: readonly string[], at: { x: number; y: number; height?: number }, isType = false, isNote = false): () => void {
	const document = root.ownerDocument, page = document.defaultView!, box = usagePart(document, 'div', isType ? 'rb-up-hint rb-up-type' : isNote ? 'rb-up-hint rb-up-note' : 'rb-up-hint'); box.setAttribute('role', isType || isNote ? 'status' : 'alert');
	lines.forEach((line, index) => box.append(usagePart(document, 'div', isNote && index && index === lines.length - 1 ? 'rb-up-faint' : '', line)));
	root.append(box); const size = box.getBoundingClientRect(), under = at.y + (at.height ?? 18) + 4, above = at.y - size.height - (isType ? 9 : 4);
	box.style.left = `${Math.max(4, Math.min(at.x - 8, page.innerWidth - size.width - 4))}px`; box.style.top = `${Math.max(4, isNote && under + size.height < page.innerHeight - 4 ? under : above)}px`;
	if (isType) box.style.setProperty('--rb-up-arrow', `${Math.max(8, Math.min(size.width - 16, at.x - box.getBoundingClientRect().left - 6))}px`);
	const close = () => { page.clearTimeout(timer); document.removeEventListener('keydown', close, true); document.removeEventListener('pointerdown', close, true); document.removeEventListener('wheel', close, true); box.remove(); };
	const timer = isType ? 0 : page.setTimeout(close, 6000); if (isType) document.addEventListener('wheel', close, true); document.addEventListener('keydown', close, true); document.addEventListener('pointerdown', close, true); return close;
}

interface UsagesPopupWorkbench { root: HTMLElement; run<T>(command: string, ...args: unknown[]): Promise<T | undefined>; menu: UsagesPopupHost['menu'] }
export function connectUsagesPopup(workbench: UsagesPopupWorkbench): { dispose(): void } {
	let open: { close(): void } | undefined, hint: (() => void) | undefined;
	const caret = (accessor: ServicesAccessor, asked?: { lineNumber: number; column: number }) => {
		const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), position = asked ?? editor?.getPosition(), node = editor?.getDomNode();
		if (!editor || !position || !node) return undefined; editor.revealPosition(position); const box = node.getBoundingClientRect(), place = editor.getScrolledVisiblePosition(position);
		return place ? { editor, x: box.left + place.left, y: box.top + place.top, height: place.height } : undefined;
	};
	const popup = CommandsRegistry.registerCommand('rocketbrain.desktop.usagesPopup', async (accessor: ServicesAccessor, request?: UsagesPopupRequest) => {
		if (!request || typeof request.name !== 'string' || !Array.isArray(request.places) || request.places.some(place => typeof place?.uri !== 'string' || !(place.line >= 1))) return undefined;
		open?.close(); const at = caret(accessor), texts = new Map<string, string[]>();
		// The lines come from the extension's view of the files, once for each file.
		for (const uri of new Set(request.places.map(place => place.uri))) { const text = await workbench.run<string>('rocketbrain.desktop.usagesPopup.text', uri).catch(() => undefined); texts.set(uri, (text ?? '').split(/\r\n|\n|\r/u)); }
		const shown = showUsagesPopup({ root: workbench.root, menu: workbench.menu, scopes: async () => await workbench.run<{ id: string; label: string; off?: boolean }[]>('rocketbrain.project.findScopes', { usages: true }) ?? [{ id: 'project', label: 'Project Files' }] },
			request, (uri, line) => texts.get(uri)?.[line - 1], at ? { x: at.x, y: at.y + at.height + 2 } : { x: workbench.root.clientWidth / 2 - 195, y: workbench.root.clientHeight / 3 }, () => at?.editor.focus());
		open = shown; const answer = await shown.answer; if (open === shown) open = undefined; return answer;
	});
	const words = CommandsRegistry.registerCommand('rocketbrain.desktop.editorHint', (accessor: ServicesAccessor, request?: { lines?: string[]; isNote?: boolean }) => {
		const lines = Array.isArray(request?.lines) ? request.lines.filter(line => typeof line === 'string').slice(0, 4) : []; if (!lines.length) return;
		hint?.(); const at = caret(accessor); hint = showEditorHint(workbench.root, lines, at ? { x: at.x, y: at.y, height: at.height } : { x: workbench.root.clientWidth / 2, y: workbench.root.clientHeight / 2 }, false, request?.isNote === true);
	});
	// The type of an expression above the caret, for Type Info.
	const type = CommandsRegistry.registerCommand('rocketbrain.desktop.typeHint', (accessor: ServicesAccessor, request?: { text?: string; line?: number; column?: number }) => {
		if (typeof request?.text !== 'string') return;
		hint?.(); const at = caret(accessor, request.line && request.column ? { lineNumber: request.line, column: request.column } : undefined); if (at) hint = showEditorHint(workbench.root, [request.text], { x: at.x, y: at.y }, true);
	});
	return { dispose() { open?.close(); hint?.(); popup.dispose(); words.dispose(); type.dispose(); } };
}
// END ROCKETBRAIN USAGES POPUP
