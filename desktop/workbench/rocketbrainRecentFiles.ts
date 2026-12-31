import { endWithFocus, speedSearchRanges, type SwitcherRow } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN RECENT FILES
// Recent Files (Ctrl+E) and Recently Changed Files of IntelliJ IDEA and DataGrip: the tool windows on the left, the files on the
// right, Show edited only in the header and the place of the chosen row at the bottom. Ctrl+E in the popup turns Show edited only
// over. Typed letters keep the rows that have them; Escape first takes the letters away, then closes the popup.

export interface RecentFilesRequest {
	readonly tools: readonly SwitcherRow[];
	readonly files: readonly SwitcherRow[];
	readonly edited: readonly SwitcherRow[];
	// Adds the icon and the colors of the file to its row.
	dress?(row: SwitcherRow, element: HTMLElement, label: HTMLElement): void;
	// Opened as Recently Changed Files.
	readonly editedOnly: boolean;
	// The letters typed since the key was pressed.
	readonly typed?: string;
	locations(edited: boolean): unknown;
}

/** Takes the letters typed until the popup is there, which otherwise went into the editor. The answer gives them and ends it. */
export function lettersBeforeRecentFiles(view: Window): () => string {
	let typed = '';
	const keydown = (event: KeyboardEvent) => {
		if (event.ctrlKey || event.altKey || event.metaKey || [...event.key].length !== 1) return;
		typed += event.key; event.preventDefault(); event.stopImmediatePropagation();
	};
	view.addEventListener('keydown', keydown, true);
	return () => { view.removeEventListener('keydown', keydown, true); return typed; };
}

// The tool windows of Recent Files and of the Switcher. The ones with a question mark are there only while their button is.
export const recentToolNames: Readonly<Record<'java' | 'database', readonly string[]>> = {
	java: ['Commit', 'Project', 'Agent Sessions', 'Find?', 'Terminal', 'Run?', 'Debug?', 'Cover?', 'Build?', 'Problems', 'Structure', 'Services', 'Version Control', 'Bookmarks', 'Coverage', 'Endpoints', 'Gradle?', 'Hierarchy?', 'Maven?', 'Notifications', 'TODO'],
	database: ['Commit', 'Database Explorer', 'Agent Sessions', 'Find?', 'Files', 'Terminal', 'Problems', 'Structure', 'Database Output', 'Version Control', 'Bookmarks', 'Coverage', 'Database Changes', 'Run?', 'Debug?', 'Services?', 'Notifications', 'TODO'],
};

/** A folder as the originals write it behind a name: from the folder of the project, and whole outside of it. */
export function folderNote(file: { readonly path: string; readonly fsPath: string }, project: { readonly path: string; readonly name: string } | undefined, isOneOfMany: boolean): string {
	const sign = file.fsPath.includes('\\') ? '\\' : '/', root = project?.path.replace(/\/$/, '');
	// Windows writes the letter of a drive in both ways.
	const plain = (text: string) => sign === '\\' ? text.toLowerCase() : text; if (!project || !plain(file.path).startsWith(plain(`${root}/`))) return file.fsPath.replace(/[\\/][^\\/]*$/, '');
	const parts = file.path.slice(root!.length + 1).split('/').slice(0, -1); return (isOneOfMany || !parts.length ? [project.name, ...parts] : parts).join(sign);
}
/** Files whose names stand twice in a list tell their folders. */
export function noteFolders<T extends SwitcherRow>(rows: readonly T[], folder: (row: T) => string | undefined): void {
	const places = new Map<string, Set<string>>(), found = rows.map(row => { const place = folder(row); places.set(row.label, (places.get(row.label) ?? new Set()).add(place ?? '')); return place; });
	// A file that is open twice has one folder.
	rows.forEach((row, at) => { if (found[at] && places.get(row.label)!.size > 1) row.note = found[at]; });
}

// The rows whose names have the typed letters, as they stand or as the starts of their words, with the places of the letters.
export function recentMatches(rows: readonly SwitcherRow[], typed: string): { row: SwitcherRow; at: number; ranges: [number, number][] }[] {
	return rows.flatMap(row => { const ranges = speedSearchRanges(row.label, typed); return ranges ? [{ row, at: ranges[0]?.[0] ?? 0, ranges }] : []; });
}

export function showRecentFiles(root: HTMLElement, request: RecentFilesRequest): () => void {
	const document = root.ownerDocument, view = document.defaultView!;
	const create = (tag: string, className: string, text?: string): HTMLElement => {
		const element = document.createElement(tag);
		element.className = className;
		if (text !== undefined) element.textContent = text;
		return element;
	};
	let editedOnly = request.editedOnly, typed = '', closed = false;
	type Side = 'tools' | 'files';
	const shown: Record<Side, ReturnType<typeof recentMatches>> = { tools: [], files: [] }, items: Record<Side, HTMLElement[]> = { tools: [], files: [] };
	let side: Side = 'files', index = 0;
	const previous = document.activeElement as HTMLElement | null;

	const popup = create('div', 'rb-switcher rb-recent-files show-file-icons');
	popup.setAttribute('role', 'dialog');
	popup.setAttribute('aria-label', 'Recent Files');
	popup.tabIndex = -1;
	const title = create('div', 'rb-switcher-title'), edited = create('label', 'rb-recent-files-edited'), box = create('input', '') as HTMLInputElement;
	box.type = 'checkbox'; box.checked = editedOnly; box.tabIndex = -1;
	box.setAttribute('aria-label', 'Show edited only');
	edited.append(box, create('span', '', 'Show edited only'), create('span', 'rb-recent-files-key', 'Ctrl+E'));
	title.append(create('span', 'rb-recent-files-name', 'Recent Files'), edited);
	const search = create('div', 'rb-recent-files-search'), letters = create('span', '');
	search.append(create('span', 'codicon codicon-search'), letters);
	search.setAttribute('role', 'status'); search.hidden = true;
	const body = create('div', 'rb-switcher-body'), footer = create('div', 'rb-switcher-footer'), place = create('bdi', '');
	footer.append(place);
	const lists: Record<Side, HTMLElement> = { tools: create('div', 'rb-switcher-list rb-switcher-tools'), files: create('div', 'rb-switcher-list rb-switcher-files') };
	lists.tools.setAttribute('role', 'listbox'); lists.tools.setAttribute('aria-label', 'Tool windows');
	lists.files.setAttribute('role', 'listbox'); lists.files.setAttribute('aria-label', 'Files');
	body.append(lists.tools, lists.files);

	const end = (isBack: boolean) => {
		if (closed) return;
		closed = true;
		popup.remove();
		document.removeEventListener('pointerdown', outside, true);
		view.removeEventListener('keydown', keydown, true);
		view.removeEventListener('blur', left);
		if (isBack) previous?.focus?.();
	}, close = () => end(true);
	// A page inside a tool window that a key opened keeps the focus. After another window the focus goes back.
	const left = () => end(!document.hasFocus?.());
	const run = (action: (() => unknown) | undefined) => { if (!action) return; close(); void Promise.resolve(action()).catch(() => undefined); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const select = (list: Side, at: number) => {
		if (!items[list].length) return;
		side = list; index = (at + items[list].length) % items[list].length;
		for (const name of ['tools', 'files'] as const) items[name].forEach((item, position) => {
			const chosen = name === side && position === index;
			item.classList.toggle('rb-selected', chosen);
			item.setAttribute('aria-selected', String(chosen));
		});
		const row = shown[side][index].row;
		place.textContent = side === 'tools' ? `Activate tool window: ${row.label}` : (row.detail ?? '').replace(/^[a-z]:/, drive => drive.toUpperCase());
		footer.title = place.textContent;
		items[side][index].scrollIntoView?.({ block: 'nearest' });
	};
	const name = (found: { row: SwitcherRow; ranges: [number, number][] }) => {
		const label = create('span', 'rb-switcher-label'), text = found.row.label; let done = 0;
		const note = () => { if (found.row.note) label.append(create('span', 'rb-switcher-note', found.row.note)); return label; };
		if (!typed) { label.textContent = text; return note(); }
		for (const [from, to] of found.ranges) { label.append(create('span', '', text.slice(done, from)), create('mark', '', text.slice(from, to))); done = to; }
		label.append(create('span', '', text.slice(done)));
		return note();
	};
	const draw = (start?: number) => {
		const before = shown[side][index]?.row;
		shown.tools = recentMatches(request.tools, typed);
		shown.files = recentMatches(editedOnly ? request.edited : request.files, typed);
		letters.textContent = typed; search.hidden = !typed;
		for (const list of ['tools', 'files'] as const) {
			items[list] = shown[list].map((found, at) => {
				const { row } = found, item = create('button', 'rb-switcher-row'), label = name(found);
				(item as HTMLButtonElement).type = 'button'; item.tabIndex = -1;
				item.setAttribute('role', 'option');
				item.setAttribute('aria-label', row.label);
				item.append(create('span', row.icon.includes(' ') ? `rb-switcher-icon ${row.icon}` : `rb-switcher-icon codicon codicon-${row.icon}`), label);
				if (list === 'files') request.dress?.(row, item, label);
				if (list === 'tools') item.append(create('span', 'rb-switcher-shortcut', row.shortcut ?? ''));
				else if (row.openToSide) {
					const split = create('span', 'rb-switcher-split codicon codicon-split-horizontal');
					split.setAttribute('role', 'button'); split.setAttribute('aria-label', 'Open in Right Split'); split.title = 'Open in Right Split';
					split.addEventListener('click', event => { event.stopPropagation(); run(row.openToSide); });
					item.append(split);
				}
				item.addEventListener('mouseenter', () => select(list, at));
				item.addEventListener('click', () => run(row.open));
				return item;
			});
			const rows = [...items[list]];
			if (!rows.length) rows.push(create('div', 'rb-recent-files-empty', list === 'tools' ? 'No tool windows' : typed ? 'No matching files' : 'No recent files'));
			if (list === 'tools' && !typed) {
				const recent = create('button', 'rb-switcher-row rb-switcher-recent'), label = editedOnly ? 'Recently Edited Locations' : 'Recent Locations';
				(recent as HTMLButtonElement).type = 'button'; recent.tabIndex = -1;
				recent.setAttribute('aria-label', label);
				recent.append(create('span', 'rb-switcher-label', label), create('span', 'rb-switcher-shortcut', editedOnly ? '' : 'Ctrl+Shift+E'));
				recent.addEventListener('click', () => run(() => request.locations(editedOnly)));
				rows.push(recent);
			}
			lists[list].replaceChildren(...rows);
		}
		place.textContent = '';
		// The chosen row stays chosen while it has the typed letters.
		const at = shown[side].findIndex(found => found.row === before);
		if (start === undefined && at >= 0) select(side, at); else select(shown.files.length ? 'files' : 'tools', start ?? 0);
	};
	const turn = () => { editedOnly = !editedOnly; box.checked = editedOnly; draw(0); };
	const keydown = (event: KeyboardEvent) => {
		const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
		let handled = true;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') select(side, index + (event.key === 'ArrowDown' ? 1 : -1));
		else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			const to: Side = event.key === 'ArrowLeft' ? 'tools' : 'files';
			if (side !== to) select(to, Math.min(index, items[to].length - 1));
		} else if (event.key === 'Home' || event.key === 'End') select(side, event.key === 'Home' ? 0 : items[side].length - 1);
		else if (event.key === 'Enter') { const row = shown[side][index]?.row; run(event.shiftKey ? row?.openToSide ?? row?.open : row?.open); }
		else if (event.key === 'Escape') { if (typed) { typed = ''; draw(); } else close(); }
		else if (event.key === 'Backspace') { if (typed) { typed = [...typed].slice(0, -1).join(''); draw(); } }
		else if (event.ctrlKey && !event.altKey && !event.metaKey && event.code === 'KeyE') { if (event.shiftKey) run(() => request.locations(editedOnly)); else turn(); }
		else if (plain && [...event.key].length === 1 && typed.length < 60) { typed += event.key; draw(); }
		else handled = false;
		// The window hears keys before the keybinding service, so a typed letter or Ctrl+E goes no further.
		if (handled) { event.preventDefault(); event.stopImmediatePropagation(); }
	};
	box.addEventListener('change', () => { if (box.checked !== editedOnly) turn(); });

	popup.append(title, search, body, footer);
	root.append(popup);
	document.addEventListener('pointerdown', outside, true);
	view.addEventListener('keydown', keydown, true);
	view.addEventListener('blur', left);
	endWithFocus(popup, () => end(false), () => previous?.focus?.());
	// The file before the active one is chosen, so Ctrl+E and Enter go back to it.
	draw(!editedOnly && request.files.length > 1 ? 1 : 0);
	// The popup is as large as what it shows first, and keeps that size.
	const own = popup.getBoundingClientRect(), width = Math.max(500, Math.min(Math.ceil(own.width), view.innerWidth - 40)), height = Math.max(160, Math.min(Math.ceil(own.height), view.innerHeight - 40));
	Object.assign(popup.style, { width: `${width}px`, height: `${height}px`, left: `${Math.max(0, Math.round((view.innerWidth - width) / 2))}px`, top: `${Math.max(0, Math.round((view.innerHeight - height) / 2))}px` });
	popup.focus();
	if (request.typed) { typed = request.typed; draw(); }
	return close;
}
// END ROCKETBRAIN RECENT FILES
