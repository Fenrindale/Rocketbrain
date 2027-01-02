import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { drawnStructure, endWithFocus, speedSearchRanges, sqlStructureShown } from './rocketbrainToolWindowLayouts.js';
import type { SqlStructureShown } from './rocketbrainToolWindowLayouts.js';
import type { GitTreeRow } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN TREE SEARCH
/** The name of a row of a tree of a tool window, as the search box reads it. */
export function treeSearchRowText(element: unknown): string {
	const row = element as { label?: string | { label?: string }; symbol?: { name?: string }; resourceUri?: { path?: string } } | null | undefined;
	const label = typeof row?.label === 'string' ? row.label : row?.label?.label;
	return label ?? row?.symbol?.name ?? row?.resourceUri?.path?.replace(/\/+$/u, '').split('/').pop() ?? '';
}
interface SearchedNode { readonly element: unknown; readonly children: readonly SearchedNode[]; readonly collapsed: boolean; readonly collapsible: boolean; readonly visible?: boolean }
interface SearchedTree {
	getHTMLElement(): HTMLElement; getNode(element?: unknown): SearchedNode; getFocus(): readonly unknown[];
	setFocus(elements: unknown[]): void; setSelection(elements: unknown[]): void; reveal(element: unknown): void; expand(element: unknown): boolean | Promise<boolean>;
}
/** box: the number of the check box that shows a row of the first level and all below it. */
export interface FileStructureRow {
	depth: number; label: string; detail?: string; icon?: string; chip?: string; box?: number;
	/** A member of a Java file: the row of the tree in Structure, whose look it has, and a name by which it is found again when the rows are made anew. */
	tree?: GitTreeRow; id?: string;
}
/** box: the one check box of an HTML file, which asks for other rows. boxes: those that show and hide kinds of rows, two in a line, each with a letter for Ctrl. isSearched: letters narrow the rows. */
export interface FileStructureRequest {
	title: string; box?: { label: string; checked: boolean }; boxes?: { label: string; key: string; checked: boolean }[]; rows: FileStructureRow[]; selected?: number; isSearched?: boolean;
	/** The labels of the boxes are long. */
	isWide?: boolean;
	/** Makes the rows anew for what the boxes say. Without it a box shows and hides the rows that name it. */
	remake?(boxes: boolean[]): FileStructureRow[];
	/** Letters take away the rows that don't fit; else they only choose the first one that does. */
	isNarrow?(): boolean;
	/** The menu of the gear beside the title. changed: to be called when a choice asks for other rows. */
	options?(point: { x: number; y: number }, changed: () => void): void;
	/** Hands out the function that makes the rows anew when more is known. */
	connect?(refresh: () => void): void;
}
export type FileStructureAnswer = { row: number; boxes?: boolean[] } | { boxes: boolean[] } | { box: boolean } | undefined;
const fileStructureIcons: Record<string, string> = { object: 'codicon-json', array: 'codicon-symbol-array', tag: 'codicon-code', header: 'codicon-symbol-array', body: 'codicon-json', handler: 'codicon-debug-continue', symbol: 'codicon-symbol-field' };
// The rows of an SQL file (src/db/sql-structure.js): signs of our own that say what those of DataGrip 2026.3 say. A cube for a package and a gray one for its
// body, a letter in a circle for what a package holds, a table, a column and a key beside the column of the primary key.
const sqlStructureLetters: Record<string, readonly [string, string]> = { variable: ['V', 'orange'], return: ['\u03b1', 'orange'], function: ['F', 'blue'], procedure: ['P', 'blue'], cursor: ['C', 'blue'], exception: ['E', 'red'] };
const sqlStructureSigns: Record<string, readonly [string, string?]> = { package: ['package', 'var(--vscode-charts-blue)'], 'package-body': ['package'], table: ['table'], view: ['eye'], index: ['list-ordered'], trigger: ['zap'], event: ['calendar'],
	schema: ['symbol-namespace'], 'sql-object': ['symbol-misc'] };
const sqlStructureDots = [[50, 25], [25, 50], [75, 50], [50, 75]].map(([left, top]) => `radial-gradient(circle at ${left}% ${top}%,currentColor 1.2px,transparent 1.7px)`).join(',');
function sqlStructureIcon(part: (tag: string, css: string, text?: string) => HTMLElement, name: string): HTMLElement | undefined {
	const circle = 'flex:none;box-sizing:border-box;width:14px;height:14px;line-height:12px;margin:0 1px;text-align:center;border:1px solid;border-radius:50%;font-size:9px;', letter = sqlStructureLetters[name], sign = sqlStructureSigns[name];
	if (letter) return part('span', `${circle}color:var(--vscode-charts-${letter[1]})`, letter[0]);
	if (name === 'type') return part('span', `${circle}color:var(--vscode-charts-blue);background:${sqlStructureDots}`);
	if (name === 'statement') return part('span', 'flex:none;width:16px;text-align:center;opacity:.8', '\u21d0');
	if (name === 'column' || name === 'key') {
		const icon = part('span', 'position:relative;flex:none;box-sizing:border-box;width:14px;height:12px;margin:0 1px;border:1px solid;border-radius:2px;opacity:.9;background:linear-gradient(currentColor,currentColor) 3px 0/1px 100% no-repeat');
		if (name === 'key') { const key = part('span', 'position:absolute;right:-4px;bottom:-4px;font-size:9px;color:var(--vscode-charts-yellow)'); key.className = 'codicon codicon-key'; icon.append(key); }
		return icon;
	}
	if (!sign) return undefined;
	const icon = part('span', `flex:none;width:16px${sign[1] ? `;color:${sign[1]}` : ''}`); icon.className = `codicon codicon-${sign[0]}`; return icon;
}
const fileStructureRowHeight = 24;
/** The File Structure popup of a file (Ctrl+F12): the name of the file above a tree of what it holds. back: gives the focus back when nothing was chosen. */
export function showFileStructure(root: HTMLElement, request: FileStructureRequest, done: (answer: FileStructureAnswer) => void, back: () => void = () => undefined): () => void {
	let rows = request.rows; const document = root.ownerDocument, page = document.defaultView!, boxes = request.boxes?.map(box => ({ ...box, was: box.checked, input: undefined as HTMLInputElement | undefined })) ?? [];
	const part = (tag: string, css: string, text = '') => { const element = document.createElement(tag); element.style.cssText = css; element.textContent = text; return element; };
	const popup = part('div', 'position:fixed;z-index:2600;box-sizing:border-box;width:540px;height:539px;display:flex;flex-direction:column;outline:none;border-radius:8px;' +
		'border:1px solid var(--vscode-editorWidget-border,var(--vscode-widget-border));background:var(--vscode-editorWidget-background);color:var(--vscode-foreground);box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.4))');
	popup.className = 'rb-file-structure'; popup.tabIndex = -1; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', request.title);
	popup.style.left = `${Math.max(0, (page.innerWidth - 540) / 2)}px`; popup.style.top = `${Math.max(0, (page.innerHeight - 539) / 2)}px`;
	const heading = part('div', 'flex:none;height:42px;line-height:42px;padding:0 12px;text-align:center;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', request.title);
	const bar = part('div', boxes.length ? `flex:none;display:grid;grid-template-columns:${request.isWide ? '188px 188px' : '170px'} auto;grid-auto-rows:24px;align-items:center;justify-content:start;padding:0 14px` : 'flex:none;height:24px;display:flex;align-items:center;padding:0 12px');
	const tree = part('div', `flex:1;overflow:auto;padding:${request.isWide ? '7px 12px' : boxes.length ? '2px 12px' : '6px 12px'}`);
	tree.setAttribute('role', 'tree');
	const tick = (text: string, checked: boolean, changed: (input: HTMLInputElement) => void) => {
		const label = part('label', 'display:flex;align-items:center;gap:8px;font-size:12px;white-space:nowrap'), input = document.createElement('input');
		input.type = 'checkbox'; input.tabIndex = -1; input.checked = checked; input.addEventListener('change', () => changed(input)); if (boxes.length) input.style.cssText = 'margin:0;width:16px;height:16px'; label.append(input, text); bar.append(label); return input;
	};
	if (request.box) tick(request.box.label, request.box.checked, input => finish({ box: input.checked }));
	const turn = (box: typeof boxes[number]) => { box.checked = !box.checked; box.input!.checked = box.checked; if (request.remake) remake(); else { stay(); draw(); } popup.focus(); };
	for (const box of boxes) box.input = tick(box.label, box.checked, () => turn(box));
	popup.append(heading, bar, tree);
	if (request.options) {
		const gear = part('button', 'position:absolute;right:8px;top:43px;width:22px;height:22px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer') as HTMLButtonElement;
		gear.type = 'button'; gear.tabIndex = -1; gear.className = 'codicon codicon-settings-gear'; gear.title = 'View Options'; gear.setAttribute('aria-label', 'View Options'); gear.setAttribute('aria-haspopup', 'menu');
		gear.addEventListener('click', () => { const box = gear.getBoundingClientRect(); request.options!({ x: box.left, y: box.bottom + 2 }, remake); }); popup.append(gear);
	}
	// Letters go into a field that nobody sees and stand in place of the title: only in a field can those of Korean and other languages be put together.
	const field = request.isSearched ? document.createElement('input') : undefined;
	if (field) {
		field.type = 'text'; field.tabIndex = -1; field.spellcheck = false; field.setAttribute('aria-label', 'Search for');
		field.style.cssText = 'position:absolute;left:50%;top:0;width:1px;height:42px;padding:0;border:0;outline:none;clip-path:inset(50%)';
		field.addEventListener('input', () => { if (!field.value.trim()) field.value = ''; search(field.value); }); popup.addEventListener('focus', () => field.focus()); popup.append(field);
	}
	// The row above each row, and the row of the first level it belongs to.
	let above: number[] = [], first: number[] = [];
	const arrange = () => { const path: number[] = []; above = []; first = []; rows.forEach((row, index) => { while (path.length && rows[path.at(-1)!].depth >= row.depth) path.pop(); above.push(path.at(-1) ?? -1); first.push(path[0] ?? index); path.push(index); }); };
	arrange();
	const holds = (index: number) => (rows[index + 1]?.depth ?? 0) > rows[index].depth;
	// The first level stands open, and so does every row above the chosen one.
	const open = new Set(rows.flatMap((row, index) => row.depth === 0 ? [index] : []));
	let chosen = Math.min(Math.max(0, request.selected ?? 0), rows.length - 1), typed = '', found: Set<number> | undefined, space: HTMLElement | undefined;
	for (let at = above[chosen] ?? -1; at >= 0; at = above[at]) open.add(at);
	const shown = () => {
		const isShown: boolean[] = []; return rows.flatMap((_, index) => {
			const parent = above[index], box = rows[first[index]].box;
			isShown.push((parent < 0 ? box === undefined || (boxes[box]?.checked ?? true) : isShown[parent] && (!!found || open.has(parent))) && (!found || found.has(index))); return isShown[index] ? [index] : [];
		});
	};
	// A chosen row that is hidden now leaves the choice to the last one before it that is shown.
	const stay = () => { const list = shown(); if (!list.includes(chosen)) chosen = list.findLast(index => index < chosen) ?? list[0] ?? chosen; };
	const search = (text: string) => {
		typed = text; heading.textContent = typed || request.title;
		if (typed && request.isNarrow?.() === false) {
			// Without Narrow down the rows stay, and the first one that fits is chosen.
			found = undefined; const list = shown(); if (!speedSearchRanges(rows[chosen]?.label ?? '', typed)?.length) chosen = list.find(index => speedSearchRanges(rows[index].label, typed)?.length) ?? chosen; draw(); return;
		}
		if (!typed) { found = undefined; for (let at = above[chosen] ?? -1; at >= 0; at = above[at]) open.add(at); draw(); return; }
		const hits = new Set(rows.flatMap((row, index) => speedSearchRanges(row.label, typed)?.length ? [index] : [])); found = new Set();
		for (const hit of hits) for (let at = hit; at >= 0 && !found.has(at); at = above[at]) found.add(at);
		const list = shown(); if (!hits.has(chosen) || !list.includes(chosen)) chosen = list.find(index => hits.has(index)) ?? list[0] ?? chosen; draw();
	};
	/** Other rows: what was chosen and open stays so as long as its row is there. */
	const remake = () => {
		if (closed || !request.remake) return; const was = rows[chosen]?.id, isEnd = !holds(chosen), before = above[chosen], parent = before >= 0 ? rows[before].id : undefined, opened = new Set([...open].map(index => rows[index].id));
		rows = request.remake(boxes.map(box => box.checked)); arrange(); open.clear(); rows.forEach((row, index) => { if (row.depth === 0 || opened.has(row.id)) open.add(index); });
		const at = rows.findIndex(row => row.id === was), up = rows.findIndex(row => row.id === parent); chosen = at >= 0 ? at : Math.max(0, up);
		// What the chosen row holds now is shown.
		if (at >= 0 && isEnd) for (let index = at; index === at || rows[index]?.depth > rows[at].depth; index++) open.add(index);
		if (typed) search(typed); else { for (let index = above[chosen] ?? -1; index >= 0; index = above[index]) open.add(index); draw(); }
	};
	const lineOf = (index: number) => {
		const row = rows[index], line = part('div', `display:flex;align-items:center;gap:4px;height:${fileStructureRowHeight}px;border-radius:4px;white-space:nowrap;padding-left:${row.depth * 19}px;` +
			(index === chosen ? 'background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)' : ''));
		line.setAttribute('role', 'treeitem'); line.setAttribute('aria-level', String(row.depth + 1)); line.setAttribute('aria-selected', String(index === chosen)); if (holds(index)) line.setAttribute('aria-expanded', String(!!found || open.has(index)));
		const twist = part('span', 'flex:none;width:16px'); twist.className = holds(index) ? `codicon codicon-chevron-${found || open.has(index) ? 'down' : 'right'}` : '';
		twist.addEventListener('click', event => { event.stopPropagation(); if (holds(index)) { if (!open.delete(index)) open.add(index); chosen = index; draw(); } });
		// Opening and closing a row fast is no double click on it.
		twist.addEventListener('dblclick', event => event.stopPropagation());
		line.append(twist);
		if (row.tree) {
			const { icon, color, badge, className = '', pieces = [] } = row.tree, sign = part('span', `flex:none;width:16px;position:relative;color:${color ?? 'inherit'}`); line.className = className; sign.className = `rb-gitw-icon codicon codicon-${icon}`; line.append(sign);
			if (badge) { const seen = part('span', 'flex:none;width:11px;font-size:11px;text-align:center;opacity:.75'); seen.className = `codicon codicon-${({ public: 'unlock', protected: 'key', private: 'lock' } as Record<string, string>)[badge] ?? 'circle-small'}`; seen.title = badge; line.append(seen); }
			line.append(...pieces.map((piece, order) => {
				const text = part('span', order ? 'overflow:hidden;text-overflow:ellipsis' : '', piece.text); text.className = piece.className ?? ''; let from = 0;
				for (const [start, end] of typed && !order ? speedSearchRanges(piece.text, typed) ?? [] : []) { if (!from) text.textContent = ''; const hit = part('span', '', piece.text.slice(start, end)); hit.className = 'rb-tree-hit'; text.append(piece.text.slice(from, start), hit); from = end; }
				if (from) text.append(piece.text.slice(from)); return text;
			}));
			line.addEventListener('click', () => { chosen = index; draw(); }); line.addEventListener('dblclick', () => finish({ row: index })); return line;
		}
		const own = row.icon ? sqlStructureIcon(part, row.icon) : undefined;
		if (row.chip) line.append(part('span', `flex:none;box-sizing:border-box;height:18px;line-height:16px;padding:0 7px;border:1px solid;border-radius:9px;font-size:11px;color:var(--vscode-charts-${row.chip === 'GET' ? 'blue' : row.chip === 'POST' ? 'green' : 'foreground'})`, row.chip));
		else if (row.icon === 'value') line.append(part('span', 'flex:none;box-sizing:border-box;width:14px;height:14px;line-height:12px;margin:0 1px;text-align:center;border:1px solid;border-radius:50%;font-size:10px;color:var(--vscode-charts-purple)', 'p'));
		else if (own) { own.setAttribute('data-icon', row.icon!); own.setAttribute('aria-hidden', 'true'); line.append(own); }
		else if (row.icon) { const icon = part('span', `flex:none;width:16px${row.icon === 'body' ? ';color:var(--vscode-charts-purple)' : ''}`); icon.className = `codicon ${fileStructureIcons[row.icon] ?? fileStructureIcons.symbol}`; line.append(icon); }
		line.append(part('span', '', row.label));
		if (row.detail) line.append(part('span', `${own ? '' : 'margin-left:4px;'}overflow:hidden;text-overflow:ellipsis;${index === chosen ? 'opacity:.7' : 'color:var(--vscode-descriptionForeground)'}`, row.detail));
		line.addEventListener('click', () => { chosen = index; draw(); }); line.addEventListener('dblclick', () => finish({ row: index }));
		return line;
	};
	const draw = (isFollowed = true) => {
		const list = shown();
		if (list.length <= 200) {
			// The list stays where it was, or the second stroke of a double click would meet another row.
			const top = tree.scrollTop; let here: HTMLElement | undefined; space = undefined; tree.textContent = '';
			for (const index of list) { const line = lineOf(index); tree.append(line); if (index === chosen) here = line; }
			tree.scrollTop = top; here?.scrollIntoView?.({ block: 'nearest' }); return;
		}
		// Of a long list only the lines in sight and some around them are drawn, so that a key does not draw thousands.
		if (!space) { tree.textContent = ''; space = part('div', 'position:relative'); tree.append(space); }
		space.style.height = `${list.length * fileStructureRowHeight}px`;
		const view = tree.clientHeight || 440, top = list.indexOf(chosen) * fileStructureRowHeight;
		if (isFollowed && top >= 0) { if (top < (tree.scrollTop || 0)) tree.scrollTop = top; else if (top + fileStructureRowHeight + 6 > (tree.scrollTop || 0) + view) tree.scrollTop = top + fileStructureRowHeight + 6 - view; }
		const from = Math.max(0, Math.floor((tree.scrollTop || 0) / fileStructureRowHeight) - 10), to = Math.min(list.length, from + Math.ceil(view / fileStructureRowHeight) + 20);
		space.textContent = '';
		for (let at = from; at < to; at++) {
			const line = lineOf(list[at]); line.style.cssText += `;position:absolute;left:0;right:0;top:${at * fileStructureRowHeight}px`;
			line.setAttribute('aria-setsize', String(list.length)); line.setAttribute('aria-posinset', String(at + 1)); space.append(line);
		}
	};
	/** How many rows PageDown and PageUp pass over. */
	const inSight = () => Math.max(1, Math.floor((tree.clientHeight || 440) / fileStructureRowHeight) - 1);
	const move = (to: number | undefined) => { if (to !== undefined && to >= 0) { chosen = to; draw(); } };
	const keys = (event: KeyboardEvent) => {
		// While letters are put together the keys belong to that.
		if (event.isComposing) { event.stopPropagation(); return; }
		const list = shown(), at = list.indexOf(chosen), plain = !event.ctrlKey && !event.altKey && !event.metaKey, isHere = at >= 0;
		const box = event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey ? boxes.find(item => event.key.toLowerCase() === item.key || event.code === `Key${item.key.toUpperCase()}`) : undefined;
		event.stopPropagation();
		if (event.key === 'F12' && event.ctrlKey && request.box) finish({ box: !request.box.checked });
		else if (box) turn(box);
		else if (!plain) return;
		else if (event.key === 'Escape') { if (typed) { field!.value = ''; search(''); } else finish(undefined); }
		else if (event.key === 'Enter') { if (isHere) finish({ row: chosen }); }
		else if (event.key === 'ArrowDown') move(list[at + 1]);
		else if (event.key === 'ArrowUp') move(list[at - 1]);
		else if (event.key === 'Home') move(list[0]);
		else if (event.key === 'End') move(list.at(-1));
		else if (event.key === 'PageDown') move(list[Math.min(list.length - 1, at + inSight())]);
		else if (event.key === 'PageUp') move(list[Math.max(0, at - inSight())]);
		else if (event.key === 'ArrowRight' && isHere) { if (holds(chosen) && !found && !open.has(chosen)) { open.add(chosen); draw(); } else if (holds(chosen)) move(list[at + 1]); }
		else if (event.key === 'ArrowLeft' && isHere) { if (holds(chosen) && !found && open.has(chosen)) { open.delete(chosen); draw(); } else move(above[chosen]); }
		else return;
		event.preventDefault();
	};
	// The menu of the gear stands beside the popup and belongs to it.
	const isMenu = (place: EventTarget | null) => !!request.options && !!(place as Element | null)?.closest?.('.rb-tool-window-context-menu');
	const outside = (event: Event) => { if (!popup.contains(event.target as Node) && !isMenu(event.target)) finish(undefined); };
	let closed = false;
	const close = () => { if (closed) return; closed = true; document.removeEventListener('pointerdown', outside, true); popup.remove(); };
	// What the boxes are set to is told with the answer, and also without one when it was changed.
	const finish = (answer: FileStructureAnswer, isBack = !answer) => {
		if (closed) return; close(); if (isBack) back(); const now = boxes.map(box => box.checked);
		done(!boxes.length ? answer : answer && 'row' in answer ? { ...answer, boxes: now } : answer ?? (boxes.some(box => box.checked !== box.was) ? { boxes: now } : undefined));
	};
	tree.addEventListener('scroll', () => { if (space) draw(false); });
	popup.addEventListener('keydown', keys); document.addEventListener('pointerdown', outside, true);
	root.append(popup); endWithFocus(popup, () => finish(undefined, false), back, isMenu); if (boxes.length && !request.remake) stay(); draw(); popup.focus(); request.connect?.(remake);
	return () => finish(undefined);
}
export interface TreeSearchHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	/** The list that had the focus last. */
	list(): unknown;
	/** The places of the tool windows that are shown. */
	parts(): readonly (HTMLElement | null | undefined)[];
	/** Gives the editor the focus. */
	editor(): void;
}
/** The keys the trees of the tool windows share: the search box, Escape to the editor, Expand All and Collapse All, the keys of a row. */
export function connectTreeSearch(host: TreeSearchHost): { dispose(): void } {
	const document = host.root.ownerDocument, page = document.defaultView as (Window & typeof globalThis) | null, disposables: { dispose(): void }[] = [];
	const inTool = (element: Element | null | undefined) => !!element && host.parts().some(place => place?.contains(element));
	const typing = (element: Element) => !!element.closest('input, textarea, select, [contenteditable="true"], .monaco-editor, .xterm');
	const treeOf = (list: Element | null | undefined): SearchedTree | undefined => {
		const tree = host.list() as Partial<SearchedTree> | null | undefined;
		if (!list || typeof tree?.getNode !== 'function' || typeof tree.getHTMLElement !== 'function' || typeof tree.getFocus !== 'function' || typeof tree.setFocus !== 'function') return undefined;
		const element = tree.getHTMLElement();
		return element === list || list.contains(element) || element?.contains(list) ? tree as SearchedTree : undefined;
	};
	const node = (tree: Pick<SearchedTree, 'getNode'>, element?: unknown) => { try { return element === undefined ? tree.getNode() : tree.getNode(element); } catch { return undefined; } };
	// The rows that are shown now, from the top: a closed row hides what it holds from the search, as in the originals.
	const shownRows = (tree: SearchedTree) => {
		const rows: unknown[] = [], walk = (parent: SearchedNode | undefined) => { for (const child of parent?.children ?? []) { if (child.visible === false) continue; rows.push(child.element); if (!child.collapsed) walk(child); } };
		walk(node(tree));
		return rows;
	};
	const focused = () => { const tree = host.list() as Partial<SearchedTree> | null | undefined; return typeof tree?.getFocus === 'function' ? tree.getFocus()[0] : undefined; };

	// The search box of a tree of Code OSS: Project, Files, Database Explorer, Structure, Bookmarks. Problems and the
	// trees the workbench draws have boxes of their own.
	let search: { list: HTMLElement; tree: SearchedTree; box: HTMLElement; words: HTMLElement; text: string; watch?: MutationObserver; timer: number } | undefined;
	const highlights = (page as unknown as { CSS?: { highlights?: Map<string, unknown> } } | null)?.CSS?.highlights;
	const Highlight = (page as unknown as { Highlight?: new (...ranges: Range[]) => unknown } | null)?.Highlight;
	const mark = () => {
		if (!highlights || !Highlight) return;
		const ranges: Range[] = [];
		for (const label of search?.text ? search.list.querySelectorAll('.monaco-list-row .label-name') : []) {
			const texts: Text[] = [], walker = document.createTreeWalker(label, 4 /* NodeFilter.SHOW_TEXT */);
			for (let text = walker.nextNode(); text; text = walker.nextNode()) texts.push(text as Text);
			for (const [from, to] of speedSearchRanges(label.textContent ?? '', search!.text) ?? []) {
				const range = document.createRange(); let before = 0;
				for (const text of texts) {
					if (from >= before && from <= before + text.length) range.setStart(text, from - before);
					if (to >= before && to <= before + text.length) { range.setEnd(text, to - before); break; }
					before += text.length;
				}
				ranges.push(range);
			}
		}
		if (ranges.length) highlights.set('rb-problems-speed-search', new Highlight(...ranges)); else highlights.delete('rb-problems-speed-search');
	};
	const closeSearch = () => {
		const last = search;
		if (!last) return;
		search = undefined; page?.clearTimeout(last.timer); last.watch?.disconnect(); last.list.removeEventListener('focusout', left); last.box.remove(); highlights?.delete('rb-problems-speed-search');
	};
	const left = (event: FocusEvent) => { if (!search?.list.contains(event.relatedTarget as Node | null)) closeSearch(); };
	// The first row that fits from the chosen one on; with a step the next or the previous one, around the end.
	const seek = (step = 0) => {
		const now = search;
		if (!now) return;
		now.words.textContent = now.text || 'Search'; now.words.style.color = now.text ? '' : 'var(--vscode-input-placeholderForeground)';
		const rows = shownRows(now.tree), count = rows.length, from = Math.max(0, rows.indexOf(now.tree.getFocus()[0]));
		let found: unknown;
		for (let turn = step ? 1 : 0; now.text && turn <= count && found === undefined; turn++) { const row = rows[((from + (step || 1) * turn) % count + count) % count]; if (speedSearchRanges(treeSearchRowText(row), now.text)) found = row; }
		now.box.classList.toggle('rb-no-match', !!now.text && found === undefined);
		if (found !== undefined) { now.tree.setFocus([found]); now.tree.setSelection([found]); now.tree.reveal(found); }
		// The rows are drawn a moment after the tree was told to show one.
		page?.clearTimeout(now.timer); now.timer = page?.setTimeout(mark, 0) ?? 0;
	};
	const openSearch = (list: HTMLElement, tree: SearchedTree, first: string) => {
		closeSearch();
		const box = document.createElement('div'), icon = document.createElement('span'), words = document.createElement('span'), at = list.getBoundingClientRect();
		box.className = 'rb-problems-speed-search rb-tree-speed-search'; box.setAttribute('role', 'search'); icon.className = 'codicon codicon-search';
		words.className = 'rb-problems-speed-search-text'; words.setAttribute('role', 'textbox'); words.setAttribute('aria-label', 'Search for');
		box.append(icon, words); host.root.append(box);
		// Above the tree at its left edge, where the originals put the box: over the title, or over the toolbar of Database Explorer.
		box.style.left = `${at.left}px`; box.style.top = `${at.top - 30}px`;
		search = { list, tree, box, words, text: first, timer: 0 };
		const rows = list.querySelector('.monaco-list-rows'), Watch = page?.MutationObserver;
		if (rows && Watch) { search.watch = new Watch(() => { if (search) { page!.clearTimeout(search.timer); search.timer = page!.setTimeout(mark, 0); } }); search.watch.observe(rows, { childList: true }); }
		list.addEventListener('focusout', left);
		seek();
	};
	// The keys of the workbench know when the first stroke of a key of two was pressed. Services are handed to commands only.
	let keys: IKeybindingService | undefined;
	disposables.push(CommandsRegistry.registerCommand('rocketbrain.desktop.tree.connectKeys', (accessor: ServicesAccessor) => { keys = accessor.get(IKeybindingService); }));
	void host.run('rocketbrain.desktop.tree.connectKeys').catch(() => undefined);
	const searchKeys = (event: KeyboardEvent) => {
		const target = event.target as HTMLElement | null, list = target?.closest?.('.monaco-list') as HTMLElement | null;
		if (search && list !== search.list) closeSearch();
		// The second stroke of a key such as Ctrl+Alt+X, F is no text. It goes to its command from here, before this box or the
		// ones of Problems and of the Git trees, which listen below the window, take the letter.
		if (keys?.inChordMode) {
			if (!inTool(target) || typing(target!)) return;
			closeSearch();
			if (keys.dispatchEvent(new StandardKeyboardEvent(event), target!)) { event.preventDefault(); event.stopImmediatePropagation(); }
			return;
		}
		if (!list || event.isComposing || typing(target!) || list.closest('.markers-panel') || !inTool(list)) return;
		const control = event.ctrlKey || event.metaKey, find = control && !event.altKey && !event.shiftKey && event.code === 'KeyF';
		const letter = !control && !event.altKey && event.key.length === 1 && !(event.code.startsWith('Numpad') && '+-*/'.includes(event.key));
		if (!search) {
			const tree = find || letter && event.key !== ' ' ? treeOf(list) : undefined;
			if (!tree) return;
			openSearch(list, tree, find ? '' : event.key);
		} else if (letter) { search.text += event.key; seek(); }
		else if (event.key === 'Backspace') { search.text = search.text.slice(0, -1); seek(); }
		else if (search.text && !control && !event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) seek(event.key === 'ArrowDown' ? 1 : -1);
		else if (event.key === 'Escape') closeSearch();
		else if (!find) { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) closeSearch(); return; }
		event.preventDefault(); event.stopImmediatePropagation();
	};
	// Escape in a window the workbench draws, or in the page of one, goes to the editor unless the window used the key itself.
	// The trees of Code OSS have a key row for it; the terminal and the text fields keep the key.
	const windowKeys = (event: KeyboardEvent) => {
		const target = event.target as HTMLElement | null;
		if (event.defaultPrevented || event.altKey || event.shiftKey || event.metaKey || !target?.closest) return;
		if (event.key === 'Escape' && !event.ctrlKey) {
			if (target.tagName === 'IFRAME') {
				const at = target.getBoundingClientRect(), under = document.elementsFromPoint?.(at.left + at.width / 2, at.top + at.height / 2).find(element => !element.contains(target) && !target.contains(element));
				// The page of Database Output closes its own popups with Escape and does not say so.
				if (!inTool(under) || under!.closest('.composite')?.id.endsWith('rocketbrain-query-panel')) return;
			} else if (!inTool(target) || typing(target) || target.closest('.monaco-list')) return;
			host.editor();
			return;
		}
		// Expand All and Collapse All of a window the workbench draws are the buttons of its toolbar.
		const all = !event.ctrlKey ? '' : ['NumpadAdd', 'Equal'].includes(event.code) ? 'Expand All' : ['NumpadSubtract', 'Minus'].includes(event.code) ? 'Collapse All' : '';
		if (!all || !inTool(target) || typing(target) || target.closest('.monaco-list')) return;
		for (let at: HTMLElement | null = target; at && inTool(at); at = at.parentElement) {
			const button = at.querySelector<HTMLElement>(`button[aria-label^="${all}"], button[title^="${all}"]`);
			if (button) { event.preventDefault(); button.click(); return; }
		}
	};
	page?.addEventListener?.('keydown', searchKeys, true); page?.addEventListener?.('keydown', windowKeys);
	disposables.push({ dispose: () => { closeSearch(); closeStructure?.(); page?.removeEventListener?.('keydown', searchKeys, true); page?.removeEventListener?.('keydown', windowKeys); } });

	const row = () => focused() as { command?: { id?: string; arguments?: unknown[] }; resourceUri?: unknown; collapsibleState?: number; symbol?: { range?: FoundRange; selectionRange?: FoundRange } } | null | undefined;
	type FoundRange = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
	let closeStructure: (() => void) | undefined;
	const commands: Record<string, (...args: unknown[]) => unknown> = {
		'rocketbrain.desktop.tool.focusEditor': () => host.editor(),
		// The menu row Speed Search of a tool window: the same box with nothing typed yet.
		'rocketbrain.desktop.tree.speedSearch': () => {
			const tree = host.list() as Partial<SearchedTree> | null | undefined, list = typeof tree?.getHTMLElement === 'function' ? tree.getHTMLElement() : undefined;
			const found = list && !list.closest('.markers-panel') && inTool(list) ? treeOf(list) : undefined;
			if (found) openSearch(list!, found, '');
		},
		// Every row that was read before opens with all it holds; a row that is read now stays one level deep, as Numpad * leaves it.
		'rocketbrain.desktop.tree.expandAll': async () => {
			const tree = host.list() as Partial<SearchedTree> | null | undefined;
			if (typeof tree?.getNode !== 'function' || typeof tree.expand !== 'function') return;
			const known = tree as SearchedTree, open = async (element: unknown): Promise<void> => {
				const read = (node(known, element)?.children.length ?? 0) > 0;
				await known.expand(element);
				if (read) for (const child of [...node(known, element)?.children ?? []]) if (child.collapsible) await open(child.element);
			};
			for (const child of [...node(known)?.children ?? []]) if (child.collapsible) await open(child.element);
		},
		// F4 on a row: what a double click opens, with the focus in the editor. A directory has nothing to open.
		'rocketbrain.desktop.tree.open': async () => {
			const chosen = row();
			if (chosen?.command?.id) await host.run(chosen.command.id, ...chosen.command.arguments ?? []);
			else if (chosen?.resourceUri && !chosen.collapsibleState) await host.run('_workbench.open', chosen.resourceUri);
			else return;
			host.editor();
		},
		// Alt+F7 on a file of Files. No source refers to a file by a name this program follows, so the search ends with the hint.
		'rocketbrain.desktop.tree.fileUsages': async () => {
			const chosen = row(), name = chosen?.resourceUri && !chosen.collapsibleState ? treeSearchRowText(chosen) : '';
			if (name) await host.run('rocketbrain.desktop.findNothing', { heading: `Usages of ${name}`, where: 'Project Files', options: { command: 'rocketbrain.desktop.tree.fileUsages', key: true } });
		},
		// The extension tells which statements of an SQL file it shows in Structure: at its start what was chosen before.
		'rocketbrain.desktop.sqlStructureShown': (shown: unknown) => { noteStructure(shown); },
		'rocketbrain.desktop.fileStructure': (request: unknown) => new Promise<FileStructureAnswer>(resolve => {
			const asked = request as FileStructureRequest | undefined;
			closeStructure?.();
			if (typeof asked?.title !== 'string' || !Array.isArray(asked.rows)) return resolve(undefined);
			closeStructure = showFileStructure(host.root, asked, answer => { closeStructure = undefined; resolve(answer); }, () => host.editor());
		})
	};
	const noteStructure = (shown: unknown) => { const given = shown as SqlStructureShown | undefined; if (given && (['ddl', 'dml', 'other', 'select'] as const).every(group => typeof given[group] === 'boolean')) sqlStructureShown.shown = { ddl: given.ddl, dml: given.dml, other: given.other, select: given.select }; };
	sqlStructureShown.ask = shown => { void host.run('rocketbrain.sql.structure.show', shown).then(noteStructure, host.say); };
	disposables.push({ dispose: () => { sqlStructureShown.ask = undefined; } });
	// Whether Ctrl was held when rows or files were let go last. The extension that takes them copies them then.
	let isCtrlDrop = false; const dropped = (event: DragEvent) => { isCtrlDrop = event.ctrlKey; };
	host.root.addEventListener('drop', dropped, true); disposables.push({ dispose: () => host.root.removeEventListener('drop', dropped, true) }, host.command('rocketbrain.desktop.dropWithCtrl', async () => isCtrlDrop));
	for (const [id, run] of Object.entries(commands)) disposables.push(host.command(id, (...args) => Promise.resolve(run(...args)).catch(host.say)));
	// A member of Structure: the caret goes to its name in the editor. The keys of the editor then act on it there.
	const member = (accessor: ServicesAccessor) => {
		const range = drawnStructure.range?.() ?? row()?.symbol?.selectionRange ?? row()?.symbol?.range, editor = accessor.get(ICodeEditorService).getActiveCodeEditor();
		if (!range || !editor) return undefined;
		editor.setSelection({ startLineNumber: range.startLineNumber, startColumn: range.startColumn, endLineNumber: range.startLineNumber, endColumn: range.startColumn });
		editor.revealRangeInCenterIfOutsideViewport(range); editor.focus();
		return editor;
	};
	disposables.push(CommandsRegistry.registerCommand('rocketbrain.desktop.structure.goTo', (accessor: ServicesAccessor) => void member(accessor)));
	for (const [name, own] of [['usages', 'alt+f7'], ['documentation', 'ctrl+q'], ['key']]) {
		disposables.push(CommandsRegistry.registerCommand(`rocketbrain.desktop.structure.${name}`, (accessor: ServicesAccessor, given?: unknown) => {
			const key = own ?? given; if (typeof key !== 'string') return;
			const keys = accessor.get(IKeybindingService), target = member(accessor)?.getDomNode();
			if (target) keys.dispatchByUserSettingsLabel(key, document.activeElement ?? target);
		}));
	}
	return { dispose: () => { for (const item of disposables.splice(0)) item.dispose(); } };
}
// END ROCKETBRAIN TREE SEARCH
