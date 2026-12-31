import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN STRUCTURE CONTROLS
// The controls of Project Structure, the dialog it opens on top of itself, and the small dialogs for the files, libraries and roots of a module
// (docs/desktop-05730-module-dependencies.md).
export interface StructureHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}
export interface StructureRow {
	id: string; label: string; detail?: string; icon?: string; tone?: 'error'; bold?: boolean; disabled?: boolean; separator?: boolean; heading?: string;
	title?: string; rows?: StructureRow[];
}

export const structureSame = (left: string, right: string): boolean => left.replace(/\//g, '\\').toLowerCase() === right.replace(/\//g, '\\').toLowerCase();
// Windows and the originals write the drive in upper case; Code OSS gives paths a lower-case one.
export const structurePath = (path: string): string => path.replace(/^[a-z]:/, drive => drive.toUpperCase());
export function structureRelative(root: string, path: string): string {
	const base = root.replace(/[\\/]+$/, '');
	return path.length > base.length && structureSame(path.slice(0, base.length), base) && /[\\/]/.test(path[base.length]) ? path.slice(base.length + 1) : path;
}
// 'D:\Workspace\...\projects\demo': the ends of a long path with its middle left out.
export function structureShortPath(path: string, limit = 37): string {
	const shown = structurePath(path);
	if (shown.length <= limit) return shown;
	const parts = shown.split(/[\\/]/);
	for (let head = Math.min(2, parts.length - 2); head > 0; head--) {
		for (let tail = parts.length - head - 1; tail > 0; tail--) {
			const text = [...parts.slice(0, head), '...', ...parts.slice(-tail)].join('\\');
			if (text.length <= limit) return text;
		}
	}
	return `${parts[0]}\\...${shown.slice(-(limit - parts[0].length - 4))}`;
}

export const structureLine = (host: StructureHost, className: string, text: string): HTMLElement => {
	const item = host.element('span', className);
	item.textContent = text;
	return item;
};
export const structureIcon = (host: StructureHost, name: string): HTMLElement => {
	const [glyph, tint] = name.split('/'), icon = host.element('span', `rb-ps-icon codicon codicon-${glyph}${tint ? ` rb-ps-${tint}` : ''}`);
	icon.setAttribute('aria-hidden', 'true');
	return icon;
};

// One popup for the + lists, the combo boxes and the folder of rows behind a ▸. It answers with the id of the chosen row.
export function showStructurePopup(host: StructureHost, rows: readonly StructureRow[], anchor: { x: number; y: number; width?: number; above?: number; center?: boolean },
	options: { title?: string; label: string; selected?: string; open?: boolean; submenu?: boolean } = { label: 'List' }): Promise<string | undefined> {
	const document = host.root.ownerDocument, view = document.defaultView, previous = document.activeElement as HTMLElement | null;
	const popup = host.element('div', 'rb-ps-popup'), list = host.element('div', 'rb-ps-popup-list');
	popup.setAttribute('role', 'listbox'); popup.setAttribute('aria-label', options.title ?? options.label); popup.tabIndex = -1;
	if (options.title) popup.append(structureLine(host, 'rb-ps-popup-title', options.title));
	popup.append(list);
	const items = rows.map(row => {
		if (row.separator) { const line = host.element('div', 'rb-ps-popup-line'); line.setAttribute('role', 'separator'); list.append(line); }
		if (row.heading) list.append(structureLine(host, 'rb-ps-popup-heading', row.heading));
		const item = host.element('div', `rb-ps-popup-row${row.tone ? ` rb-ps-${row.tone}` : ''}${row.bold ? ' rb-ps-bold' : ''}`);
		item.setAttribute('role', 'option');
		if (row.disabled) item.setAttribute('aria-disabled', 'true');
		if (row.icon) item.append(structureIcon(host, row.icon));
		item.append(structureLine(host, 'rb-ps-popup-label', row.label));
		if (row.detail) item.append(structureLine(host, 'rb-ps-popup-detail', row.detail));
		if (row.rows) item.append(structureIcon(host, 'chevron-right'));
		list.append(item);
		return item;
	});
	// The list of a combo box is as wide as its field and 298 px high at most.
	if (anchor.width) { popup.style.minWidth = `${anchor.width}px`; popup.style.maxHeight = '298px'; }
	host.root.append(popup);
	const size = popup.getBoundingClientRect(), width = view?.innerWidth ?? 1024, height = view?.innerHeight ?? 768;
	const x = anchor.center ? anchor.x - size.width / 2 : anchor.x, y = anchor.center ? anchor.y - size.height / 2 : anchor.y;
	popup.style.left = `${Math.max(4, Math.min(Math.round(x), width - size.width - 4))}px`;
	popup.style.top = `${Math.max(4, y + size.height > height - 4 && anchor.above !== undefined ? anchor.above - size.height : Math.min(Math.round(y), height - size.height - 4))}px`;
	return new Promise(resolve => {
		let selected = -1, finished = false, child: HTMLElement | undefined, childRow = -1;
		const finish = (id?: string, isBack = true) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			child?.dispatchEvent(new (view?.CustomEvent ?? CustomEvent)('rb-ps-close', { detail: isBack }));
			popup.remove();
			if (isBack) previous?.focus?.();
			resolve(id);
		};
		// A click in a folder of rows is a click in its parent too.
		const outside = (event: Event) => { const target = event.target as Element | null; if (!popup.contains(target) && !target?.closest?.('.rb-ps-popup')) finish(); };
		const select = (index: number) => {
			if (!items[index]) return;
			selected = index;
			items.forEach((item, position) => item.setAttribute('aria-selected', String(position === index)));
			items[index].scrollIntoView?.({ block: 'nearest' });
		};
		const openRows = (index: number, focusFirst = true) => {
			if (childRow === index) return;
			if (child) child.dispatchEvent(new (view?.CustomEvent ?? CustomEvent)('rb-ps-close'));
			const row = rows[index], box = items[index].getBoundingClientRect();
			childRow = index;
			const answer = showStructurePopup(host, row.rows!, { x: popup.getBoundingClientRect().right - 2, y: box.top - (row.title ? 8 : 0) }, { title: row.title, label: row.label, submenu: true });
			child = host.root.lastElementChild as HTMLElement;
			if (!focusFirst) popup.focus();
			void answer.then(id => { if (childRow === index) { child = undefined; childRow = -1; } if (id !== undefined) finish(id); });
		};
		const accept = () => {
			const row = rows[selected];
			if (!row || row.disabled) return;
			if (row.rows) openRows(selected); else finish(row.id);
		};
		document.addEventListener('pointerdown', outside, true);
		// The lists of a folder of rows end together.
		endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.(), place => !!place.closest('.rb-ps-popup'));
		popup.addEventListener('rb-ps-close', event => finish(undefined, (event as CustomEvent).detail !== false));
		items.forEach((item, index) => {
			item.addEventListener('mousemove', () => {
				if (selected === index) return;
				select(index);
				if (rows[index].rows && !rows[index].disabled) openRows(index, false);
				else if (child) child.dispatchEvent(new (view?.CustomEvent ?? CustomEvent)('rb-ps-close'));
			});
			item.addEventListener('click', () => { select(index); accept(); });
		});
		popup.addEventListener('keydown', event => {
			const move = event.key === 'ArrowDown' ? (selected + 1) % items.length : event.key === 'ArrowUp' ? (selected + items.length - 1) % items.length
				: event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined;
			// The rows '1  JARs or Directories…' and so on are chosen by their number too.
			const numbered = /^\d$/.test(event.key) ? rows.findIndex(row => row.label.startsWith(`${event.key}  `)) : -1;
			if (move !== undefined) select(move);
			else if (numbered >= 0) { select(numbered); accept(); }
			else if (event.key === 'Enter') accept();
			else if (event.key === 'ArrowRight' && rows[selected]?.rows && !rows[selected].disabled) openRows(selected);
			else if (event.key === 'Escape' || event.key === 'ArrowLeft' && options.submenu) finish();
			else if (event.key === 'Tab') { /* stays in the list */ }
			else return;
			event.preventDefault(); event.stopPropagation();
		});
		select(Math.max(0, rows.findIndex(row => row.id === options.selected)));
		popup.focus();
		if (options.open && rows[selected]?.rows) openRows(selected);
	});
}

export const structureButton = (host: StructureHost, label: string, icon: string, run: (() => void) | undefined, className = 'rb-ps-tool'): HTMLButtonElement => {
	const button = host.element('button', className);
	button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); button.disabled = !run;
	button.append(structureIcon(host, icon));
	if (run) button.addEventListener('click', run);
	return button;
};
// A folder button inside the right end of its field.
export const structureField = (host: StructureHost, label: string, value: string, options: { onInput?: (value: string) => void; browse?: (() => void) | null; readonly?: boolean } = {}): { box: HTMLElement; input: HTMLInputElement } => {
	const box = host.element('div', 'rb-ps-field'), input = host.element('input', 'rb-ps-input');
	input.type = 'text'; input.value = value; input.setAttribute('aria-label', label); input.spellcheck = false;
	input.disabled = !options.onInput && !options.readonly; input.readOnly = Boolean(options.readonly);
	if (options.onInput) input.addEventListener('input', () => options.onInput!(input.value));
	box.append(input);
	if (options.browse !== undefined) { box.classList.add('rb-ps-field-browse'); box.append(structureButton(host, 'Browse…', 'folder', options.browse ?? undefined, 'rb-ps-browse')); }
	return { box, input };
};
export const structureCombo = (host: StructureHost, label: string, value: { text: string; detail?: string; icon?: string; tone?: string }, open?: (anchor: { x: number; y: number; width: number; above: number }) => void): HTMLButtonElement => {
	const combo = host.element('button', 'rb-ps-combo');
	combo.type = 'button'; combo.setAttribute('role', 'combobox'); combo.setAttribute('aria-label', label); combo.setAttribute('aria-haspopup', 'listbox'); combo.disabled = !open;
	if (value.icon) combo.append(structureIcon(host, value.icon));
	combo.append(structureLine(host, `rb-ps-combo-text${value.tone ? ` rb-ps-${value.tone}` : ''}`, value.text));
	if (value.detail) combo.append(structureLine(host, 'rb-ps-dim', value.detail));
	combo.append(structureIcon(host, 'chevron-down'));
	if (open) {
		const show = () => { const box = combo.getBoundingClientRect(); open({ x: box.left, y: box.bottom + 2, width: box.width, above: box.top - 2 }); };
		combo.addEventListener('click', show);
		combo.addEventListener('keydown', event => { if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); show(); } });
	}
	return combo;
};
export const structureCheck = (host: StructureHost, label: string, checked: boolean, change?: (checked: boolean) => void, type: 'checkbox' | 'radio' = 'checkbox'): { row: HTMLElement; input: HTMLInputElement } => {
	const row = host.element('label', 'rb-ps-check'), input = host.element('input', 'rb-ps-check-input');
	input.type = type; input.checked = checked; input.disabled = !change;
	if (change) input.addEventListener('change', () => change(input.checked));
	row.append(input, structureLine(host, '', label));
	return { row, input };
};

// A dialog on top of Project Structure: the title, the body, then Help (recorded, without a function), OK, one more button for some, and Cancel.
export function showStructureChild<T>(host: StructureHost, options: { title: string; width: number; height: number; help?: boolean; ok?: string; cancel?: string; extra?: string }, build: (body: HTMLElement, ok: HTMLButtonElement, finish: (value?: T) => void) => { focus?: HTMLElement; read: () => T | undefined; extra?: () => T }): Promise<T | undefined> {
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, outer = host.closeDialog;
	const backdrop = host.element('div', 'rb-dialog-backdrop rb-ps-child-backdrop'), dialog = host.element('div', 'rb-ps-dialog rb-ps-child');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', options.title);
	dialog.style.width = `${options.width}px`; dialog.style.height = `${options.height}px`;
	const body = host.element('div', 'rb-ps-child-body'), footer = host.element('div', 'rb-ps-footer');
	const ok = host.element('button', 'rb-ps-button rb-ps-primary'), cancel = host.element('button', 'rb-ps-button');
	ok.type = cancel.type = 'button'; ok.textContent = options.ok ?? 'OK'; cancel.textContent = options.cancel ?? 'Cancel';
	if (options.help) footer.append(structureButton(host, 'Help', 'question', undefined, 'rb-ps-help'));
	const more = options.extra ? host.element('button', 'rb-ps-button') : undefined;
	if (more) { more.type = 'button'; more.textContent = options.extra!; }
	footer.append(ok, ...(more ? [more] : []), cancel);
	dialog.append(structureLine(host, 'rb-ps-title', options.title), body, footer); backdrop.append(dialog); host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (value?: T) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = outer;
			backdrop.remove(); previous?.focus?.(); resolve(value);
		};
		const close = () => finish();
		host.closeDialog = close;
		const { focus, read, extra } = build(body, ok, finish);
		const accept = () => { if (ok.disabled) return; const value = read(); if (value !== undefined) finish(value); };
		ok.addEventListener('click', accept); cancel.addEventListener('click', close); more?.addEventListener('click', () => { if (extra) finish(extra()); });
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') close();
			else if (event.key === 'Enter' && (event.target as HTMLElement).tagName !== 'BUTTON') accept();
			else if (event.key === 'Tab') moveStructureFocus(dialog, event.shiftKey);
			else { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		(focus ?? ok).focus();
	});
}
export function moveStructureFocus(dialog: HTMLElement, back: boolean): void {
	const stops = [...dialog.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]')].filter(item => !(item as HTMLButtonElement).disabled && (item.offsetParent !== null || item.offsetParent === undefined));
	const active = dialog.ownerDocument.activeElement as HTMLElement | null, index = active ? stops.indexOf(active) : -1;
	stops[(index + (back ? stops.length - 1 : 1) + (index < 0 && back ? 1 : 0)) % stops.length]?.focus();
}

// What the dialogs below ask the Java part for: files, and what a file is to a library.
export interface StructureRun { execute<T>(command: string, request?: unknown): Promise<T> }
interface StructureFile { name: string; path: string; folder: boolean }
// The dialog of Windows shows either files or folders, and a library can be made of both. So the window has a chooser of its own: the path, and
// under it the folders of the computer from the drives on.
export function showStructureFiles(host: StructureHost, run: StructureRun, options: { title: string; note?: string; start: string; files?: boolean; many?: boolean }): Promise<string[] | undefined> {
	return showStructureChild<string[]>(host, { title: options.title, width: 480, height: 560 }, (body, ok, finish) => {
		const key = (path: string) => path.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase(), loaded = new Map<string, StructureFile[]>(), opened = new Set<string>(['']);
		// The folder it starts in is open with everything above it.
		const parts = key(options.start).split('\\');
		parts.forEach((_, index) => opened.add(parts.slice(0, index + 1).join('\\')));
		let chosen = [options.start], anchor = options.start, isTyped = false, isMoved = false, shown: { file: StructureFile; level: number }[] = [];
		const path = structureField(host, 'Path', structurePath(options.start), { onInput: () => { isTyped = true; update(); } }), tree = host.element('div', 'rb-ps-folders rb-ps-file-tree'), told = structureLine(host, 'rb-ps-hint rb-ps-file-note', options.note ?? '');
		tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Files'); tree.setAttribute('aria-multiselectable', String(Boolean(options.many))); tree.tabIndex = 0;
		path.box.classList.add('rb-ps-file-path');
		if (options.note) body.append(told);
		body.append(path.box, tree);
		if (!options.note) body.append(told);
		const update = () => { ok.disabled = isTyped ? !path.input.value.trim() : !chosen.length; };
		const load = (directory: string) => {
			if (loaded.has(key(directory))) return;
			loaded.set(key(directory), []);
			void run.execute<StructureFile[]>('rocketbrain.java.projectStructure.files', { ...(directory && { directory }), files: Boolean(options.files) })
				.then(found => { if (Array.isArray(found)) loaded.set(key(directory), found); render(); }, error => { told.textContent = String((error as Error)?.message ?? error); });
		};
		const pick = (file: string, how: { ctrlKey: boolean; shiftKey: boolean } = { ctrlKey: false, shiftKey: false }) => {
			const at = (wanted: string) => shown.findIndex(row => key(row.file.path) === key(wanted));
			if (options.many && how.shiftKey && at(anchor) >= 0) { const [from, to] = [at(anchor), at(file)].sort((a, b) => a - b); chosen = shown.slice(from, to + 1).map(row => row.file.path); }
			else if (options.many && how.ctrlKey) { chosen = chosen.some(item => key(item) === key(file)) ? chosen.filter(item => key(item) !== key(file)) : [...chosen, file]; anchor = file; }
			else { chosen = [file]; anchor = file; }
			isTyped = false; isMoved = true; path.input.value = structurePath(file); render();
		};
		const toggle = (file: string) => { isMoved = true; if (opened.has(key(file))) opened.delete(key(file)); else opened.add(key(file)); render(); };
		const render = () => {
			shown = [];
			const items: HTMLElement[] = [];
			const add = (directory: string, level: number) => {
				load(directory);
				for (const file of loaded.get(key(directory)) ?? []) {
					const open = file.folder && opened.has(key(file.path)), row = host.element('div', 'rb-ps-folder'), chevron = host.element('span', `rb-ps-chevron${file.folder ? ` codicon codicon-chevron-${open ? 'down' : 'right'}` : ''}`);
					row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(level + 1)); row.setAttribute('aria-selected', String(chosen.some(item => key(item) === key(file.path)))); row.style.paddingLeft = `${1 + level * 19}px`;
					if (file.folder) row.setAttribute('aria-expanded', String(open));
					row.append(chevron, structureIcon(host, file.folder ? 'folder' : 'file-zip'), structureLine(host, 'rb-ps-folder-name', file.name));
					chevron.addEventListener('mousedown', event => { if (!file.folder) return; event.preventDefault(); event.stopPropagation(); toggle(file.path); tree.focus(); });
					row.addEventListener('mousedown', event => { event.preventDefault(); pick(file.path, event); tree.focus(); });
					row.addEventListener('dblclick', () => { if (file.folder) toggle(file.path); else finish([file.path]); });
					shown.push({ file, level }); items.push(row);
					if (open) add(file.path, level + 1);
				}
			};
			add('', 0);
			const top = tree.scrollTop;
			tree.replaceChildren(...items); tree.scrollTop = top;
			items[shown.findIndex(row => key(row.file.path) === key(anchor))]?.scrollIntoView?.({ block: isMoved ? 'nearest' : 'center' });
			update();
		};
		tree.addEventListener('keydown', event => {
			const index = shown.findIndex(row => key(row.file.path) === key(chosen[chosen.length - 1] ?? anchor)), row = shown[index], open = Boolean(row?.file.folder && opened.has(key(row.file.path)));
			let next: number | undefined;
			if (event.key === 'ArrowDown') next = index + 1;
			else if (event.key === 'ArrowUp') next = index - 1;
			else if (event.key === 'Home') next = 0;
			else if (event.key === 'End') next = shown.length - 1;
			else if (event.key === 'ArrowRight' && row?.file.folder) { if (open) next = index + 1; else toggle(row.file.path); }
			else if (event.key === 'ArrowLeft' && row) { if (open) toggle(row.file.path); else for (next = index; next > 0 && shown[next].level >= row.level;) next--; }
			else return;
			event.preventDefault(); event.stopPropagation();
			if (next !== undefined && shown[next]) pick(shown[next].file.path, { ctrlKey: false, shiftKey: event.shiftKey });
		});
		render();
		return { focus: tree, read: () => isTyped ? [path.input.value.trim()] : chosen.length ? chosen : undefined };
	});
}

// Choose Modules, Choose Libraries and Choose Categories: rows to choose from, one or many. A second button ends the dialog in another way.
export function showStructureChoice(host: StructureHost, options: { title: string; note?: string; label: string; rows: readonly StructureRow[]; many?: boolean; ok?: string; extra?: string; height?: number }): Promise<{ ids: string[]; isExtra?: boolean } | undefined> {
	return showStructureChild<{ ids: string[]; isExtra?: boolean }>(host, { title: options.title, width: 420, height: options.height ?? 380, ok: options.ok, extra: options.extra }, (body, ok, finish) => {
		const list = host.element('div', 'rb-ps-choice');
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', options.label); list.setAttribute('aria-multiselectable', String(Boolean(options.many))); list.tabIndex = 0;
		if (options.note) body.append(structureLine(host, 'rb-ps-choice-note', options.note));
		body.append(list);
		let anchor = options.rows.findIndex(row => !row.disabled), last = anchor, chosen = new Set(anchor < 0 ? [] : [anchor]);
		const pick = (index: number, how: { ctrlKey: boolean; shiftKey: boolean } = { ctrlKey: false, shiftKey: false }) => {
			if (options.many && how.shiftKey) chosen = new Set(options.rows.map((_, at) => at).filter(at => at >= Math.min(anchor, index) && at <= Math.max(anchor, index) && !options.rows[at].disabled));
			else if (options.many && how.ctrlKey) { chosen = new Set(chosen); if (!chosen.delete(index)) chosen.add(index); anchor = index; }
			else { chosen = new Set([index]); anchor = index; }
			last = index; render();
		};
		const ids = () => [...chosen].sort((a, b) => a - b).map(index => options.rows[index].id);
		const render = () => {
			list.replaceChildren(...options.rows.flatMap((row, index) => {
				const item = host.element('div', `rb-ps-folder${row.heading || options.rows[0]?.heading ? ' rb-ps-choice-child' : ''}`);
				item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(chosen.has(index)));
				if (row.disabled) item.setAttribute('aria-disabled', 'true');
				item.append(...(row.icon ? [structureIcon(host, row.icon)] : []), structureLine(host, 'rb-ps-folder-name', row.label), ...(row.detail ? [structureLine(host, 'rb-ps-dim', row.detail)] : []));
				item.addEventListener('mousedown', event => { event.preventDefault(); list.focus(); if (!row.disabled) pick(index, event); });
				item.addEventListener('dblclick', () => { if (!row.disabled) finish({ ids: [row.id] }); });
				return row.heading ? [structureLine(host, 'rb-ps-choice-heading', row.heading), item] : [item];
			}));
			list.querySelectorAll<HTMLElement>('[role="option"]')[last]?.scrollIntoView?.({ block: 'nearest' });
			ok.disabled = !chosen.size;
		};
		list.addEventListener('keydown', event => {
			const back = event.key === 'ArrowUp' || event.key === 'End', from = event.key === 'Home' ? -1 : event.key === 'End' ? options.rows.length : last;
			if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
			event.preventDefault(); event.stopPropagation();
			let next = from + (back ? -1 : 1);
			while (options.rows[next]?.disabled) next += back ? -1 : 1;
			if (options.rows[next]) pick(next, { ctrlKey: false, shiftKey: event.shiftKey });
		});
		render();
		return { focus: list, read: () => ({ ids: ids() }), extra: () => ({ ids: [], isExtra: true }) };
	});
}
// One line of text; `check` says what is wrong with it, or '' while there is only nothing to take yet.
export function showStructureText(host: StructureHost, options: { title: string; label: string; value: string; check?: (value: string) => string | undefined }): Promise<string | undefined> {
	return showStructureChild<string>(host, { title: options.title, width: 420, height: 160 }, (body, ok) => {
		const told = structureLine(host, 'rb-ps-hint rb-ps-text-note', '');
		const update = () => { const text = field.input.value.trim(), problem = text ? options.check?.(text) : ''; ok.disabled = problem !== undefined; told.textContent = problem ?? ''; };
		const field = structureField(host, options.label, options.value, { onInput: update }), row = host.element('div', 'rb-ps-text-row');
		row.append(structureLine(host, 'rb-ps-label', `${options.label}:`), field.box); body.append(row, told); update(); field.input.select();
		return { focus: field.input, read: () => field.input.value.trim() };
	});
}
export function showStructureAsk(host: StructureHost, options: { title: string; text: string; ok?: string; cancel?: string }): Promise<boolean> {
	return showStructureChild<boolean>(host, { title: options.title, width: 420, height: 160, ok: options.ok, cancel: options.cancel }, body => { body.append(structureLine(host, 'rb-ps-ask', options.text)); return { read: () => true }; }).then(Boolean);
}
// Edit Root Properties. The prefix and the output path stay in the module file as they are: the Java engine has nothing like them.
export function showStructureRootProperties(host: StructureHost, root: { isResource: boolean; value: string; generated: boolean }): Promise<{ generated: boolean } | undefined> {
	return showStructureChild<{ generated: boolean }>(host, { title: 'Edit Root Properties', width: 420, height: 180 }, body => {
		const name = root.isResource ? 'Relative output path' : 'Package prefix', row = host.element('div', 'rb-ps-text-row'), made = structureCheck(host, root.isResource ? 'For generated resources' : 'For generated sources', root.generated, () => undefined);
		row.append(structureLine(host, 'rb-ps-label', `${name}:`), structureField(host, name, root.value).box); made.row.classList.add('rb-ps-text-check'); body.append(row, made.row);
		return { focus: made.input, read: () => ({ generated: made.input.checked }) };
	});
}

export interface StructureLibraryRoot { kind: string; path: string | null; url?: string; recursive?: boolean; missing?: boolean }
// What a file can be to a library, by the names of Choose Categories. The Java engine takes neither annotations nor native libraries from one.
const structureCategories: readonly StructureRow[] = [{ id: 'classes', label: 'Classes' }, { id: 'annotations', label: 'External Annotations', disabled: true }, { id: 'jars', label: 'Jar Directory' }, { id: 'javadoc', label: 'JavaDocs' },
	{ id: 'native', label: 'Native Library Location', disabled: true }, { id: 'sourceJars', label: 'Source Archive Directory' }, { id: 'sources', label: 'Sources' }];
const structureRootGroups: readonly [string, string, string, readonly string[]][] = [['classes', 'Classes', 'folder/green', ['classes', 'jars']], ['sources', 'Sources', 'folder/blue', ['sources', 'sourceJars']], ['javadoc', 'JavaDocs', 'folder', ['javadoc']],
	['annotations', 'External Annotations', 'folder', ['annotations']], ['native', 'Native Library Locations', 'folder', ['native']]];
const structureRootKey = (root: StructureLibraryRoot): string => `${root.kind}|${root.path?.replace(/\//g, '\\').toLowerCase() ?? root.url}`;
/** Asks for files and what each of them is to a library: told by what is in it, else asked. */
export async function chooseStructureRoots(host: StructureHost, run: StructureRun, options: { title: string; start: string }): Promise<StructureLibraryRoot[] | undefined> {
	const files = await showStructureFiles(host, run, { ...options, files: true, many: true });
	if (!files?.length) return undefined;
	const found = await run.execute<{ path: string; kind?: string }[]>('rocketbrain.java.projectStructure.rootKinds', { paths: files });
	const kind = found.some(file => !file.kind) ? (await showStructureChoice(host, { title: 'Choose Categories of Selected Files', note: 'Nothing in the files tells what they are to the library.', label: 'Categories', rows: structureCategories, height: 300 }))?.ids[0] : '';
	return kind === undefined ? undefined : found.map(file => ({ kind: file.kind ?? kind, path: file.path }));
}
/** The roots of a library with their tools. `state` keeps what is selected and closed when the page is drawn again. */
export function structureRootsEditor(host: StructureHost, run: StructureRun, options: { title: () => string; start: string; live: boolean; roots: () => StructureLibraryRoot[]; change: (roots: StructureLibraryRoot[]) => void; refuse: (error: unknown) => void; state: { row: string; closed: Set<string> } }): HTMLElement[] {
	const tools = host.element('div', 'rb-ps-tools rb-ps-library-tools'), tree = host.element('div', 'rb-ps-library'), { state } = options;
	tree.setAttribute('role', 'tree'); tree.setAttribute('aria-label', 'Library roots'); tree.tabIndex = 0;
	let rows: { id: string; group?: string }[] = [];
	const add = (made: StructureLibraryRoot[] | undefined) => {
		const roots = options.roots(), fresh = (made ?? []).filter(root => !roots.some(item => structureRootKey(item) === structureRootKey(root)));
		if (fresh.length) { state.row = structureRootKey(fresh[0]); options.change([...roots, ...fresh]); }
		draw(); tree.focus();
	};
	const remove = () => { const roots = options.roots(), index = rows.findIndex(row => row.id === state.row), next = rows[index + 1] ?? rows[index - 1]; if (!options.live || !roots.some(root => structureRootKey(root) === state.row)) return; const gone = state.row; state.row = next?.id ?? ''; options.change(roots.filter(root => structureRootKey(root) !== gone)); draw(); tree.focus(); };
	const toggle = (id: string) => { if (!state.closed.delete(id)) state.closed.add(id); draw(); tree.focus(); };
	const draw = () => {
		const roots = options.roots(), item = (id: string, level: number, icon: string, text: string, open?: boolean) => {
			const row = host.element('div', `rb-ps-folder${level ? ' rb-ps-folder-child' : ''}`);
			row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(level + 1)); row.setAttribute('aria-selected', String(state.row === id));
			if (open !== undefined) { const chevron = structureLine(host, `rb-ps-chevron codicon codicon-chevron-${open ? 'down' : 'right'}`, ''); row.setAttribute('aria-expanded', String(open)); chevron.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); toggle(id); }); row.addEventListener('dblclick', () => toggle(id)); row.append(chevron); }
			row.append(structureIcon(host, icon), structureLine(host, 'rb-ps-folder-name', text));
			row.addEventListener('mousedown', event => { event.preventDefault(); state.row = id; draw(); tree.focus(); });
			rows.push({ id, ...(open !== undefined && { group: id }) });
			return row;
		};
		rows = [];
		tree.replaceChildren(...(roots.length ? [] : [structureLine(host, 'rb-ps-empty', 'Nothing to show')]), ...structureRootGroups.flatMap(([id, name, icon, kinds]) => {
			const own = roots.filter(root => kinds.includes(root.kind)), open = !state.closed.has(id);
			if (!own.length) return [];
			return [item(id, 0, icon, name, open), ...(open ? own.map(root => { const row = item(structureRootKey(root), 1, root.url && !root.path ? 'link' : /\.(?:jar|zip)$/i.test(root.path ?? '') ? 'file-zip' : 'folder', root.path ? structurePath(root.path) : root.url ?? ''); if (root.missing) row.classList.add('rb-ps-error'); return row; }) : [])];
		}));
		tools.replaceChildren(structureButton(host, 'Add', 'add', options.live ? () => { void chooseStructureRoots(host, run, { title: options.title(), start: options.start }).then(add, options.refuse); } : undefined),
			structureButton(host, 'Specify Documentation URL…', 'link', options.live ? () => { void showStructureText(host, { title: 'Specify Documentation URL', label: 'URL', value: 'https://', check: value => /^https?:\/\/[^\s/"<>][^\s"<>]*$/.test(value) ? undefined : '' }).then(url => add(url ? [{ kind: 'javadoc', path: null, url }] : undefined)); } : undefined),
			structureButton(host, 'Exclude', 'new-folder', undefined), structureButton(host, 'Remove', 'remove', options.live && roots.some(root => structureRootKey(root) === state.row) ? remove : undefined));
	};
	tree.addEventListener('keydown', event => {
		const index = rows.findIndex(row => row.id === state.row), group = rows[index]?.group;
		if (event.altKey && event.key === 'Delete') remove();
		else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)]; if (next) { state.row = next.id; draw(); } }
		else if (group && (event.key === 'ArrowRight' && state.closed.has(group) || event.key === 'ArrowLeft' && !state.closed.has(group))) toggle(group);
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	draw();
	return [tools, tree];
}
export interface StructureLibraryValues { name: string; roots: StructureLibraryRoot[]; level: 'project' | 'module' }
// Configure Library (a new one, with its level), Configure Module Library and Configure Project Library.
export function showStructureLibrary(host: StructureHost, run: StructureRun, options: { title: string; name: string; roots: StructureLibraryRoot[]; level: 'project' | 'module'; isNew?: boolean; canProject?: boolean; start: string; check: (name: string, level: 'project' | 'module') => string | undefined; refuse: (error: unknown) => void }): Promise<StructureLibraryValues | undefined> {
	return showStructureChild<StructureLibraryValues>(host, { title: options.title, width: 560, height: 420 }, (body, ok) => {
		const values: StructureLibraryValues = { name: options.name, roots: options.roots, level: options.level }, told = structureLine(host, 'rb-ps-hint rb-ps-text-note', ''), levelRow = host.element('div', 'rb-ps-text-row'), row = host.element('div', 'rb-ps-text-row');
		// A library of the module alone can do without a name.
		const update = () => { const problem = !values.name.trim() ? values.level === 'project' ? '' : undefined : options.check(values.name.trim(), values.level); ok.disabled = problem !== undefined; told.textContent = problem ?? ''; };
		const field = structureField(host, 'Name', options.name, { onInput: value => { values.name = value; update(); } });
		row.append(structureLine(host, 'rb-ps-label', 'Name:'), field.box); body.append(row);
		const levels: StructureRow[] = [{ id: 'module', label: 'Module Library' }, { id: 'project', label: 'Project Library', disabled: options.canProject === false }, { id: 'global', label: 'Global Library', disabled: true }];
		const renderLevel = () => {
			levelRow.replaceChildren(structureLine(host, 'rb-ps-label', 'Level:'), structureCombo(host, 'Level', { text: levels.find(item => item.id === values.level)!.label }, anchor => {
				void showStructurePopup(host, levels, anchor, { label: 'Level', selected: values.level }).then(id => { if (id !== 'module' && id !== 'project') return; values.level = id; renderLevel(); update(); levelRow.querySelector('button')?.focus(); });
			}));
		};
		if (options.isNew) { renderLevel(); body.append(levelRow); }
		body.append(...structureRootsEditor(host, run, { title: () => `Attach Files or Directories to Library '${values.name}'`, start: options.start, live: true, roots: () => values.roots, change: roots => { values.roots = roots; }, refuse: options.refuse, state: { row: '', closed: new Set() } }), told);
		update(); field.input.select();
		return { focus: field.input, read: () => ({ ...values, name: values.name.trim() }) };
	});
}
// END ROCKETBRAIN STRUCTURE CONTROLS
