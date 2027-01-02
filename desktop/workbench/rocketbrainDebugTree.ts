import { debugValue } from './rocketbrainDebugText.js';
import { gitPart } from './rocketbrainGitDialogs.js';
import type { DebugRenderer, DebugShown } from './rocketbrainDebugViews.js';
import type { IExpression } from '../contrib/debug/common/debug.js';

// BEGIN ROCKETBRAIN DEBUG TREE
// The rows of the Debug tool window: variables, watches and threads (docs/desktop-02960-debug-window.md).

export type DebugIcon = 'object' | 'bits' | 'parameter' | 'field' | 'static' | 'watch' | 'result' | 'info' | 'error' | 'thread' | 'paused' | 'frame' | 'table' | 'column' | 'none';
export interface DebugNode {
	key: string; icon: DebugIcon; name: string; detail?: string; note?: string; value?: string; type?: string; changed?: boolean; faded?: boolean; failed?: boolean;
	// The type of a value of SQL, which its text does not carry: the value is then shown as it is.
	valueType?: string;
	// The value as the options of the views write it, the type it is declared with, and the class level watch behind the row.
	shown?: DebugShown; declared?: string; classWatch?: { renderer: DebugRenderer; index: number };
	// What a click on the note does, which is then a link.
	link?(): void;
	expression?: IExpression; owner?: IExpression; watch?: boolean; data?: unknown; children?(): Promise<DebugNode[]>;
}
export interface DebugTreeOptions {
	label: string;
	select?(node: DebugNode): void;
	open?(node: DebugNode): boolean;
	menu?(node: DebugNode | undefined, point: { x: number; y: number }): void;
	key?(event: KeyboardEvent, node: DebugNode | undefined): boolean;
}

export function createDebugTree(document: Document, options: DebugTreeOptions) {
	const node = gitPart(document, 'div', 'rb-dbg-tree'), open = new Set<string>(), loaded = new Map<string, { of: DebugNode; rows?: DebugNode[]; failure?: string }>();
	let roots: DebugNode[] = [], rows: { item: DebugNode; depth: number }[] = [], chosen: string | undefined, editing: { key: string; box: HTMLElement } | undefined, guest: { under: string; item: DebugNode } | undefined, frame = 0;
	node.tabIndex = 0; node.setAttribute('role', 'tree'); node.setAttribute('aria-label', options.label);

	const load = (item: DebugNode) => {
		const known = loaded.get(item.key); if (known?.of === item) return known;
		const entry: { of: DebugNode; rows?: DebugNode[]; failure?: string } = { of: item, rows: known?.rows }; loaded.set(item.key, entry);
		item.children!().then(list => { entry.rows = list; }, error => { entry.rows = []; entry.failure = error instanceof Error ? error.message : String(error); }).then(() => { if (loaded.get(item.key) === entry) later(); });
		return entry;
	};
	const flat = () => {
		rows = [];
		const walk = (list: readonly DebugNode[], depth: number) => {
			for (const item of list) {
				rows.push({ item, depth });
				if (!item.children || !open.has(item.key)) continue;
				if (guest?.under === item.key) rows.push({ item: guest.item, depth: depth + 1 });
				const { rows: inside, failure } = load(item);
				if (failure) rows.push({ item: { key: `${item.key}/!`, icon: 'error', name: '', note: failure }, depth: depth + 1 });
				else if (inside) walk(inside, depth + 1);
				else rows.push({ item: { key: `${item.key}/…`, icon: 'info', name: '', note: 'Collecting data…', faded: true }, depth: depth + 1 });
			}
		};
		walk(roots, 0);
	};
	const draw = () => {
		frame = 0; flat();
		const focused = node.contains(document.activeElement);
		node.replaceChildren(...rows.map(({ item, depth }) => {
			const row = gitPart(document, 'div', 'rb-dbg-row'), icon = gitPart(document, 'span', `rb-dbg-icon rb-dbg-icon-${item.icon}`), twist = gitPart(document, 'span', `rb-dbg-twist codicon${item.children ? open.has(item.key) ? ' codicon-chevron-down' : ' codicon-chevron-right' : ''}`);
			row.dataset.key = item.key; row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(depth + 1)); row.setAttribute('aria-selected', String(item.key === chosen)); if (item.children) row.setAttribute('aria-expanded', String(open.has(item.key)));
			row.style.paddingLeft = `${8 + depth * 18}px`; row.append(twist, icon);
			if (item.name) row.append(gitPart(document, 'span', `rb-dbg-name${item.changed ? ' rb-dbg-changed' : ''}${item.faded ? ' rb-dbg-faded' : ''}`, item.name));
			if (item.detail) row.append(gitPart(document, 'span', 'rb-dbg-detail', ` ${item.detail}`));
			if (item.declared) row.append(gitPart(document, 'span', 'rb-dbg-declared', `: ${item.declared} `));
			if (item.value !== undefined) {
				const value = item.valueType !== undefined ? { type: item.valueType, text: item.value, kind: 'plain' } : item.shown ?? debugValue(item.value), text = value.text.length > 1000 ? `${value.text.slice(0, 1000)}…` : value.text;
				row.append(gitPart(document, 'span', 'rb-dbg-equals', ' = '));
				if (item.failed) row.append(gitPart(document, 'span', 'rb-dbg-faded', item.value));
				else { if (value.type) row.append(gitPart(document, 'span', 'rb-dbg-type', `{${value.type}} `)); if (text) row.append(gitPart(document, 'span', `rb-dbg-value rb-dbg-${value.kind}`, text.replaceAll('\n', '\\n'))); }
			}
			if (item.note) row.append(gitPart(document, 'span', item.link ? 'rb-dbg-link' : item.icon === 'info' ? 'rb-dbg-note' : 'rb-dbg-faded', item.note));
			row.title = item.value !== undefined ? `${item.name} = ${item.value.slice(0, 500)}` : '';
			if (editing?.key === item.key) row.append(editing.box);
			return row;
		}));
		if (focused && !editing) node.focus();
		else if (editing) editing.box.querySelector('input')?.focus();
	};
	const later = () => { frame ||= document.defaultView!.requestAnimationFrame(draw); };
	const at = (target: EventTarget | null) => { const key = (target as HTMLElement | null)?.closest?.<HTMLElement>('.rb-dbg-row')?.dataset.key; return key === undefined ? undefined : rows.find(row => row.item.key === key)?.item; };
	const choose = (item: DebugNode | undefined, tell = true) => {
		chosen = item?.key; for (const row of node.querySelectorAll<HTMLElement>('.rb-dbg-row')) row.setAttribute('aria-selected', String(row.dataset.key === chosen));
		if (item) { [...node.querySelectorAll<HTMLElement>('.rb-dbg-row')].find(row => row.dataset.key === chosen)?.scrollIntoView?.({ block: 'nearest' }); if (tell) options.select?.(item); }
	};
	const toggle = (item: DebugNode, value = !open.has(item.key)) => { if (!item.children) return; if (value) open.add(item.key); else open.delete(item.key); draw(); };
	const selected = () => rows.find(row => row.item.key === chosen)?.item;

	node.addEventListener('mousedown', event => {
		const item = at(event.target); if ((event.target as HTMLElement).closest?.('.rb-dbg-edit')) return;
		if (!item) { choose(undefined); return; }
		if (event.button === 0 && item.link && (event.target as HTMLElement).classList.contains('rb-dbg-link')) { event.preventDefault(); choose(item); item.link(); return; }
		if (event.button === 0 && (event.target as HTMLElement).classList.contains('rb-dbg-twist') && item.children) { event.preventDefault(); node.focus(); toggle(item); return; }
		choose(item);
	});
	node.addEventListener('dblclick', event => { const item = at(event.target); if (item && !(event.target as HTMLElement).closest('.rb-dbg-edit') && !options.open?.(item)) toggle(item); });
	node.addEventListener('contextmenu', event => { if (!options.menu) return; event.preventDefault(); event.stopPropagation(); const item = at(event.target); if (item) choose(item); options.menu(item, { x: event.clientX, y: event.clientY }); });
	node.addEventListener('keydown', event => {
		if ((event.target as HTMLElement).closest?.('.rb-dbg-edit')) return;
		const item = selected(), index = rows.findIndex(row => row.item.key === chosen);
		if (options.key?.(event, item)) { event.preventDefault(); event.stopPropagation(); return; }
		if (event.ctrlKey || event.altKey || event.metaKey) return;
		const go = (to: number) => choose(rows[Math.max(0, Math.min(rows.length - 1, to))]?.item);
		if (event.key === 'ArrowDown') go(index + 1); else if (event.key === 'ArrowUp') go(index < 0 ? 0 : index - 1); else if (event.key === 'Home') go(0); else if (event.key === 'End') go(rows.length - 1);
		else if (event.key === 'PageDown' || event.key === 'PageUp') go(index + (event.key === 'PageDown' ? 1 : -1) * Math.max(1, Math.floor(node.clientHeight / 24) - 1));
		else if (event.key === 'ArrowRight' && item) { if (item.children && !open.has(item.key)) toggle(item, true); else go(index + 1); }
		else if (event.key === 'ArrowLeft' && item) { if (open.has(item.key)) toggle(item, false); else for (let up = index - 1; up >= 0; up--) if (rows[up].depth < rows[index].depth) { choose(rows[up].item); break; } }
		else if (event.key === 'Enter' && item) { if (!options.open?.(item)) toggle(item); }
		else if (event.key === 'ContextMenu' && options.menu) { const box = (node.querySelector('[aria-selected="true"]') ?? node).getBoundingClientRect(); options.menu(item, { x: box.left + 24, y: box.bottom }); }
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	return {
		node, selected, toggle, redraw: later,
		// New rows take the place of the old ones; what was open and chosen stays so.
		show(list: DebugNode[]) { roots = list; const known = new Set<string>(); const walk = (items: readonly DebugNode[]) => { for (const item of items) known.add(item.key); }; walk(list); if (editing && !known.has(editing.key) && !rows.some(row => row.item.key === editing!.key)) editing = undefined; draw(); },
		// Brings a row into sight without choosing it.
		reveal: (key: string) => { [...node.querySelectorAll<HTMLElement>('.rb-dbg-row')].find(row => row.dataset.key === key)?.scrollIntoView?.({ block: 'nearest' }); },
		choose: (key: string) => { const item = rows.find(row => row.item.key === key)?.item; if (item) choose(item, false); },
		// Puts a field behind the name of a row, or into a new first row below another one. The answer is undefined when it is given up.
		edit(item: DebugNode, value: string, label: string, under?: DebugNode): Promise<string | undefined> {
			if (under) { guest = { under: under.key, item }; if (under.children) open.add(under.key); }
			return new Promise(resolve => {
				const box = gitPart(document, 'span', 'rb-dbg-edit'), input = gitPart(document, 'input', 'rb-dbg-field'); input.type = 'text'; input.value = value; input.spellcheck = false; input.setAttribute('aria-label', label); box.append(input);
				const mine = { key: item.key, box }; editing = mine;
				const finish = (answer?: string) => { if (editing !== mine) return; editing = guest = undefined; resolve(answer); draw(); node.focus(); };
				input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); finish(input.value); } else if (event.key === 'Escape') { event.preventDefault(); finish(); } event.stopPropagation(); });
				input.addEventListener('blur', () => { document.defaultView!.setTimeout(() => { if (editing === mine && document.activeElement !== input) finish(); }, 0); });
				choose(item, false); draw(); input.select();
			});
		},
		get editing() { return !!editing; },
		clearState() { open.clear(); loaded.clear(); chosen = undefined; },
	};
}
export type DebugTree = ReturnType<typeof createDebugTree>;
// END ROCKETBRAIN DEBUG TREE
