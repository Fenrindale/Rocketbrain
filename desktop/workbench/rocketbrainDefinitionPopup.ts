import { URI } from '../../base/common/uri.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { findOwnerLook } from './rocketbrainFindWindow.js';
import type { FindUsages } from './rocketbrainFindWindow.js';
import { previewServices } from './rocketbrainPreviewServices.js';
import { endWithFocus, treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';
import { showTargetList } from './rocketbrainTargetList.js';
import type { TargetRequest } from './rocketbrainTargetList.js';

// BEGIN ROCKETBRAIN DEFINITION POPUP
// Quick Definition, Quick Type Definition and Show Siblings (_local/qa-0336/observed.md): a window at the caret with the lines of one
// definition. Above them its name and the module or library it is from; with several a list to choose from, and arrows to go through them.

export interface Definition {
	uri: string; line: number; endLine: number; at: { line: number; column: number };
	name: string; kind: string; owner?: string; ownerKind?: string; detail?: string; where: string; isLibrary?: boolean;
	/** An icon of its own, and the command that opens it by its uri, for an object of a data source. */
	icon?: string; opens?: string;
}
export interface DefinitionCode { show(row: Definition): void; focus(): void; dispose(): void }
interface DefinitionHost {
	root: HTMLElement;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	code(box: HTMLElement): DefinitionCode;
	open(row: Definition): unknown;
	find(rows: readonly Definition[]): unknown;
	/** The window is gone. stays: nothing else took the focus. */
	closed(stays: boolean): void;
	size?: { width: number; height: number };
}
export interface DefinitionPopup { close(stays?: boolean): void; readonly element: HTMLElement; readonly rows: readonly Definition[] }

const definitionKey = ({ uri, at }: Definition) => `${uri}#${at.line}:${at.column}`;
export const areSameDefinitions = (a: readonly Definition[], b: readonly Definition[]): boolean => a.length === b.length && a.every((row, index) => definitionKey(row) === definitionKey(b[index]));

/** at: where the line of the caret begins and ends, in the window. */
export function showDefinitionPopup(host: DefinitionHost, at: { x: number; y: number; line: number }, rows: readonly Definition[]): DefinitionPopup {
	const { root } = host, document = root.ownerDocument, window = document.defaultView!, element = (className: string, text?: string, tag = 'div') => { const item = document.createElement(tag); item.className = className; if (text !== undefined) item.textContent = text; return item; };
	const button = (icon: string, label: string, run: (item: HTMLElement) => void) => { const item = element(`rb-qd-button codicon codicon-${icon}`, undefined, 'button') as HTMLButtonElement; item.type = 'button'; item.title = label; item.setAttribute('aria-label', label); item.addEventListener('click', () => run(item)); return item; };
	const icon = (name: string, color: string) => { const item = element(`rb-qd-icon codicon codicon-${name}`, undefined, 'span'); item.style.color = color; return item; };
	const isOne = rows.length === 1, box = element(`rb-qd${isOne ? '' : ' rb-qd-several'}`), head = element('rb-qd-head'), body = element('rb-qd-code');
	let chosen = 0, isClosed = false, list: HTMLElement | undefined;

	// With several, each is named by its class; a single one has its own name.
	const named = (row: Definition) => {
		const [look, color] = row.icon ? [row.icon, 'field'] : findOwnerLook(isOne ? row.kind : row.ownerKind ?? row.kind), name = element('rb-qd-name', undefined, 'span'); name.append(icon(look, `var(--vscode-symbolIcon-${color}Foreground)`), element('rb-qd-text', isOne ? row.name : row.owner ?? row.name, 'span'));
		if (!isOne && row.detail) name.append(element('rb-qd-detail', row.detail, 'span')); return name;
	};
	const from = (row: Definition) => { const place = element('rb-qd-where', undefined, 'span'); if (row.where) place.append(element('rb-qd-text', row.where, 'span'), icon(row.isLibrary ? 'library' : 'folder', 'var(--vscode-icon-foreground)')); return place; };
	const choice = element('rb-qd-choice', undefined, 'button') as HTMLButtonElement, where = element('rb-qd-from'), count = element('rb-qd-count'); choice.type = 'button'; choice.setAttribute('aria-haspopup', 'listbox'); choice.setAttribute('aria-label', 'Definition');
	const step = (by: number) => choose((chosen + by + rows.length) % rows.length), back = button('arrow-left', 'Previous', () => step(-1)), forward = button('arrow-right', 'Next', () => step(1));
	const more = button('kebab-vertical', 'Show Options Menu', item => { const { left, bottom } = item.getBoundingClientRect(); host.menu({ x: left, y: bottom }, 'Definition', [{ title: 'Open in Find Tool Window', run: () => { close(false); host.find(rows); } }, { title: 'Edit Source', key: 'F4', run: edit }]); });
	for (const item of [back, forward]) (item as HTMLButtonElement).disabled = isOne;
	head.append(...isOne ? [] : [choice], where, back, count, forward, more); box.append(head, body); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Definition'); box.tabIndex = -1;
	if (host.size) { box.style.width = `${host.size.width}px`; box.style.height = `${host.size.height}px`; }
	root.append(box); const code = host.code(body);

	function choose(index: number): void {
		chosen = index; const row = rows[index]; count.textContent = `${index + 1}/${rows.length}`; where.replaceChildren(...isOne ? [named(row)] : [], from(row)); if (!isOne) choice.replaceChildren(named(row), element('codicon codicon-chevron-down', undefined, 'span'));
		code.show(row);
	}
	function edit(): void { const row = rows[chosen]; close(false); void host.open(row); }
	const closeList = () => { list?.remove(); list = undefined; choice.setAttribute('aria-expanded', 'false'); };
	function openList(): void {
		if (list) { closeList(); return; } const own = list = element('rb-qd-list'), base = box.getBoundingClientRect(), { left, bottom, width } = choice.getBoundingClientRect(); own.setAttribute('role', 'listbox'); own.tabIndex = -1; choice.setAttribute('aria-expanded', 'true');
		own.style.left = `${left - base.left}px`; own.style.top = `${bottom - base.top + 2}px`; own.style.width = `${width}px`; let marked = chosen;
		const items = rows.map((row, index) => { const item = element('rb-qd-row'); item.setAttribute('role', 'option'); item.append(named(row), from(row)); item.addEventListener('click', () => take(index)); item.addEventListener('mousemove', () => mark(index)); return item; });
		const mark = (index: number) => { marked = index; items.forEach((item, other) => { item.classList.toggle('rb-qd-marked', other === index); item.setAttribute('aria-selected', String(other === index)); }); }, take = (index: number) => { closeList(); choose(index); code.focus(); };
		own.addEventListener('keydown', event => { const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0; if (by) { mark((marked + by + rows.length) % rows.length); items[marked].scrollIntoView({ block: 'nearest' }); } else if (event.key === 'Enter') take(marked); else if (event.key === 'Escape') { closeList(); code.focus(); } else return; event.preventDefault(); event.stopPropagation(); });
		own.append(...items); box.append(own); mark(chosen); items[chosen].scrollIntoView({ block: 'nearest' }); own.focus({ preventScroll: true });
	}
	choice.addEventListener('click', openList);

	function close(stays = true): void {
		if (isClosed) return; isClosed = true; document.removeEventListener('mousedown', outside, true); window.removeEventListener('blur', lost); box.removeEventListener('keydown', keys, true); code.dispose(); box.remove(); host.closed(stays);
	}
	const outside = (event: MouseEvent) => { const target = event.target as HTMLElement; if (list && !list.contains(target) && !choice.contains(target)) closeList(); if (!box.contains(target) && !target.closest?.('.rb-tool-window-context-menu')) close(false); };
	const lost = () => { if (!document.hasFocus()) close(); };
	// These keys belong to the window before the code in it sees them.
	const keys = (event: KeyboardEvent) => {
		if (list && event.key !== 'F4') return; const isPlain = !event.shiftKey && !event.metaKey && event.ctrlKey === event.altKey;
		if (event.key === 'Escape') close(); else if (event.key === 'F4' && isPlain && !event.ctrlKey) edit(); else if (!isOne && isPlain && event.key === 'ArrowRight') step(1); else if (!isOne && isPlain && event.key === 'ArrowLeft') step(-1);
		// The key that opened the window leaves it as it is.
		else if (!(event.ctrlKey && event.shiftKey && !event.altKey && event.code === 'KeyI')) return;
		event.preventDefault(); event.stopPropagation();
	};
	// closed(true) once more is what Escape would have told: the row or the editor takes the focus.
	endWithFocus(box, () => close(false), () => host.closed(true), place => !!place.closest('.rb-tool-window-context-menu'));
	box.addEventListener('keydown', keys, true); document.addEventListener('mousedown', outside, true); window.addEventListener('blur', lost);

	// Below the line of the caret, or above it when there is more room; always as a whole inside the window.
	const base = root.getBoundingClientRect(), room = { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight }, { offsetWidth: width, offsetHeight: height } = box, x = at.x - base.left, below = at.y - base.top + at.line, above = at.y - base.top - height;
	box.style.left = `${Math.max(4, Math.min(x, room.width - width - 4))}px`; box.style.top = `${below + height <= room.height - 4 ? below : above >= 4 ? above : Math.max(4, room.height - height - 4)}px`;
	choose(0); code.focus(); return { close, element: box, rows };
}

const definitionSizeKey = 'rocketbrain.workbench.definitionSize', definitionShow = 'rocketbrain.desktop.definitions.show';
interface DefinitionWorkbench {
	root: HTMLElement; run<T>(command: string, ...args: unknown[]): Promise<T | undefined>; say(error: unknown): void;
	menu: DefinitionHost['menu']; read(key: string): string | undefined | null; write(key: string, value: string): void;
}
export function connectDefinitions(workbench: DefinitionWorkbench): { dispose(): void } {
	let open: DefinitionPopup | undefined; const { root } = workbench;
	const sizeBefore = () => { try { const { width, height } = JSON.parse(workbench.read(definitionSizeKey) ?? ''); return [width, height].every(value => Number.isInteger(value) && value >= 200 && value <= 4000) ? { width, height } : undefined; } catch { return undefined; } };
	const shown = CommandsRegistry.registerCommand(definitionShow, (accessor: ServicesAccessor, rows: Definition[], isRow?: boolean) => {
		if (!Array.isArray(rows) || !rows.length || rows.some(row => typeof row?.uri !== 'string' || !(row.line >= 1) || !(row.endLine >= row.line))) return;
		if (open && areSameDefinitions(open.rows, rows)) return; open?.close();
		const editors = accessor.get(IEditorService), texts = accessor.get(ITextModelService), make = accessor.get(IInstantiationService), codeEditors = accessor.get(ICodeEditorService), editor = codeEditors.getFocusedCodeEditor() ?? codeEditors.getActiveCodeEditor(), position = editor?.getPosition();
		// For a row of the Project view the popup opens below that row, and the tree gets the focus back (docs/desktop-04910-project-row-keys.md).
		const row = isRow === true ? treeRowPlace(root) : undefined; if (isRow === true ? !row : !editor || !position) return;
		const caretPlace = () => { editor!.revealPosition(position!); const at = editor!.getScrolledVisiblePosition(position!), box = editor!.getDomNode()?.getBoundingClientRect(); return at && box ? { x: box.left + at.left, y: box.top + at.top, line: at.height } : undefined; };
		const anchor = row ? { x: row.left, y: row.top, line: row.bottom - row.top } : caretPlace(); if (!anchor) return;
		const code = (into: HTMLElement): DefinitionCode => {
			let services: IInstantiationService | undefined, view: CodeEditorWidget | undefined, held: { uri: string; dispose(): void } | undefined, turn = 0, isGone = false, wantsFocus = false;
			const lines = ({ line, endLine }: Definition) => {
				const last = view!.getModel()?.getLineCount() ?? 1, end = Math.min(endLine, last), hidden = [...line > 1 ? [{ startLineNumber: 1, startColumn: 1, endLineNumber: line - 1, endColumn: 1 }] : [], ...end < last ? [{ startLineNumber: end + 1, startColumn: 1, endLineNumber: last, endColumn: 1 }] : []];
				view!.setHiddenAreas(hidden); view!.setPosition({ lineNumber: Math.min(line, last), column: 1 }); view!.setScrollPosition({ scrollTop: 0, scrollLeft: 0 }); if (wantsFocus) view!.focus();
			};
			return {
				show: row => {
					const own = ++turn; if (held?.uri === row.uri) { lines(row); return; }
					void texts.createModelReference(URI.parse(row.uri)).then(found => {
						if (isGone || own !== turn) { found.dispose(); return; }
						view ??= (services ??= previewServices(make)).createInstance(CodeEditorWidget, into, { readOnly: true, domReadOnly: true, lineNumbers: 'off', glyphMargin: false, lineDecorationsWidth: 8, folding: false, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, codeLens: false, inlayHints: { enabled: 'off' }, overviewRulerLanes: 0, stickyScroll: { enabled: false }, renderLineHighlight: 'line', fixedOverflowWidgets: true, contextmenu: false }, { isSimpleWidget: true });
						view.setModel(found.object.textEditorModel); held?.dispose(); held = { uri: row.uri, dispose: () => found.dispose() }; lines(row);
					}).catch(error => { if (!isGone && own === turn) { open?.close(); workbench.say(error); } });
				},
				focus: () => { wantsFocus = true; if (view) view.focus(); else into.parentElement?.focus({ preventScroll: true }); },
				dispose: () => { isGone = true; view?.setModel(null); view?.dispose(); services?.dispose(); held?.dispose(); held = undefined; },
			};
		};
		const own = open = showDefinitionPopup({ root, menu: workbench.menu, code, size: sizeBefore(), closed: stays => { if (open === own) open = undefined; if (stays && row) row.back(); else if (stays && editor?.getModel()) editor.focus(); },
			open: row => row.opens ? workbench.run(row.opens, row.uri).catch(workbench.say) : editors.openEditor({ resource: URI.parse(row.uri), options: { selection: { startLineNumber: row.at.line, startColumn: row.at.column }, pinned: true } }).catch(workbench.say),
			find: list => workbench.run('rocketbrain.desktop.findUsagesWindow', definitionUsages(list), true).catch(workbench.say) }, anchor, rows);
		// The corner changes the size of the window; the next one is as large.
		own.element.addEventListener('pointerup', () => { const { style, offsetWidth: width, offsetHeight: height } = own.element; if (style.width || style.height) workbench.write(definitionSizeKey, JSON.stringify({ width, height })); });
	});
	return { dispose: () => { shown.dispose(); open?.close(); } };
}
/** What the Find window lists for them. */
export function definitionUsages(rows: readonly Definition[]): FindUsages {
	const [{ name }] = rows; return { id: `definitions:${rows.map(definitionKey).join('|')}`.slice(0, 500), title: `Implementations of ${name}`, caption: 'Implementations', name, where: 'Project Files', places: rows.map(({ uri, at, name }) => ({ uri, line: at.line, column: at.column, endLine: at.line, endColumn: at.column + /^[^(\s]*/u.exec(name)![0].length, type: 'Unclassified' })) };
}

/** The list of rocketbrainTargetList.ts at the caret of the editor. */
export function connectTargets(workbench: { readonly root: HTMLElement }): { dispose(): void } {
	let shown: { close(focus?: boolean): void } | undefined;
	// At the caret of the editor. Answers what was chosen.
	const command = CommandsRegistry.registerCommand('rocketbrain.desktop.targets.choose', (accessor: ServicesAccessor, request?: TargetRequest & { isRow?: boolean }) => {
		if (!request || typeof request.title !== 'string' || !Array.isArray(request.rows) || !request.rows.length && request.create === undefined) throw new Error('Choose what to list.');
		// Below the row of a tree (docs/desktop-04910-project-row-keys.md).
		if (request.isRow) { shown?.close(false); const row = treeRowPlace(workbench.root); if (!row) return undefined; const made = shown = showTargetList(workbench.root, { left: row.left, top: row.top, bottom: row.bottom }, request); return made.answer; }
		const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), position = editor?.getPosition(), node = editor?.getDomNode(); shown?.close(false); if (!editor || !position || !node) return undefined;
		const box = node.getBoundingClientRect(), place = editor.getScrolledVisiblePosition(position), top = box.top + (place?.top ?? 40);
		const made = shown = showTargetList(workbench.root, { left: box.left + (place?.left ?? 60), top, bottom: top + (place?.height ?? 20) }, request); return made.answer;
	});
	return { dispose() { shown?.close(false); command.dispose(); } };
}
// END ROCKETBRAIN DEFINITION POPUP
