import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN NEW ELEMENT
// The New popup (Alt+Insert), the popup that asks for a new file's name, and the New EditorConfig File and Create Resource Bundle
// dialogs, laid out as IntelliJ IDEA and DataGrip 2026.3 show them (orig-idea and orig-dg/new-0292).

export interface NewElementHost {
	readonly root: HTMLElement;
	closeDialog: (() => void) | undefined;
	element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K];
}
// rows: a row that opens a list of its own beside it, as "All" does in Attach Data Source (docs/desktop-04120-attach-data-source.md).
export interface NewListRow { id: string; label: string; icon?: string; shortcut?: string; disabled?: boolean; separator?: boolean; group?: string; rows?: NewListRow[] }
// height: the most the list shows before it scrolls, for a long list such as Choose File Type.
// at: the window point of the popup's top left, under the toolbar button that opened it. untitled: no title line; the title names the
// list for screen readers. Only speedSearch allows typing in an untitled list, as in Inject language or reference.
// caret: under the caret of the active editor, as Execute asked for a data source there (docs/desktop-04160-execute-asks-data-source.md).
export interface NewListRequest {
	title: string; search?: string; rows: NewListRow[]; width?: number; center?: boolean; scroll?: boolean; height?: number;
	at?: { x: number; y: number }; untitled?: boolean; caret?: boolean; speedSearch?: boolean; plain?: boolean;
}
export interface NewNameKind { label: string; icon?: string; value?: string }
export interface NewNameRequest {
	token: number; title: string; icon?: string; value?: string; kinds?: NewNameKind[]; heading?: string; note?: string; width?: number; live?: boolean;
}
// What a name came to: a message keeps the popup open with the message above the field; a note only warns while typing.
export interface NewNameAnswer { done?: boolean; error?: string; note?: string }

const newElementText = (value: unknown, limit = 200): value is string => typeof value === 'string' && value.length <= limit;
export function validNewList(request: NewListRequest): boolean {
	return Boolean(request) && newElementText(request.title) && Array.isArray(request.rows) && request.rows.length > 0 && request.rows.length <= 200 &&
		(request.at === undefined || Boolean(request.at) && Number.isFinite(request.at.x) && Number.isFinite(request.at.y)) &&
		(request.caret === undefined || typeof request.caret === 'boolean') &&
		(request.speedSearch === undefined || typeof request.speedSearch === 'boolean') &&
		(request.plain === undefined || typeof request.plain === 'boolean') &&
		request.rows.every(row => row && newElementText(row.id) && newElementText(row.label) && (row.group === undefined || newElementText(row.group)) && (row.rows === undefined || Array.isArray(row.rows) &&
			row.rows.length > 0 && row.rows.length <= 200 && row.rows.every(inner => inner && newElementText(inner.id) && newElementText(inner.label) && inner.rows === undefined)));
}
export function validNewName(request: NewNameRequest): boolean {
	return Boolean(request) && Number.isSafeInteger(request.token) && newElementText(request.title) && (request.value === undefined || newElementText(request.value, 1024)) &&
		(request.kinds === undefined || Array.isArray(request.kinds) && request.kinds.length <= 50 && request.kinds.every(kind => kind && newElementText(kind.label)));
}

// 'symbol-class/blue' is the codicon symbol-class drawn blue.
export const newElementIcon = (host: NewElementHost, name: string | undefined): HTMLElement => {
	const [glyph, tint] = /^[a-z0-9-]+(?:\/[a-z]+)?$/.test(name ?? '') ? name!.split('/') : [];
	const icon = host.element('span', `rb-new-icon${glyph ? ` codicon codicon-${glyph}` : ''}${tint ? ` rb-new-${tint}` : ''}`);
	icon.setAttribute('aria-hidden', 'true');
	return icon;
};

const newPopupFrame = (host: NewElementHost, title: string, width: number): HTMLElement => {
	const popup = host.element('div', 'rb-new-popup');
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title);
	popup.style.width = `${Math.max(160, Math.min(width, 640))}px`;
	return popup;
};
// In the middle of the window, or of the editor or tree that has the focus.
const centerNewPopup = (host: NewElementHost, popup: HTMLElement, within?: Element | null): void => {
	const view = host.root.ownerDocument.defaultView, size = popup.getBoundingClientRect();
	const area = within?.getBoundingClientRect() ?? { left: 0, top: 0, width: view?.innerWidth ?? 1024, height: view?.innerHeight ?? 768 };
	popup.style.left = `${Math.max(4, Math.round(area.left + (area.width - size.width) / 2))}px`;
	popup.style.top = `${Math.max(4, Math.round(area.top + (area.height - size.height) / 2))}px`;
};
// The popup opens under the chosen tree row, at its icon, or under the caret of the editor with the focus.
export function newListAnchor(root: HTMLElement): { x: number; y: number } | undefined {
	const active = root.ownerDocument.activeElement as HTMLElement | null;
	const tree = active?.closest?.('.monaco-list');
	const row = tree?.querySelector<HTMLElement>('.monaco-list-row.focused') ?? tree?.querySelector<HTMLElement>('.monaco-list-row.selected');
	const spot = row ? row.querySelector<HTMLElement>('.custom-view-tree-node-item-icon, .monaco-icon-label') ?? row
		: active?.closest?.('.monaco-editor')?.querySelector<HTMLElement>('.cursor.monaco-mouse-cursor-text');
	if (!spot) return undefined;
	const box = spot.getBoundingClientRect();
	return { x: box.left, y: (row ?? spot).getBoundingClientRect().bottom };
}

export function showNewListPopup(host: NewElementHost, request: NewListRequest): Promise<string | undefined> {
	if (host.closeDialog) return Promise.resolve(undefined);
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const anchor = request.at ? { x: request.at.x, y: request.at.y } : request.center ? undefined : newListAnchor(host.root);
	const popup = newPopupFrame(host, request.title, request.width ?? 274);
	if (request.plain) {
		popup.style.paddingTop = '4px';
		popup.style.width = 'max-content';
		popup.style.minWidth = `${Math.max(146, Math.min(request.width ?? 146, 640))}px`;
		popup.style.maxWidth = 'min(640px, 95vw)';
	}
	popup.classList.toggle('rb-new-scratch', request.scroll === true);
	const list = host.element('div', 'rb-new-list');
	list.id = 'rb-new-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', request.title);
	let query = '', selected = 0;
	const field = request.search ? host.element('input', 'rb-new-search') : undefined;
	const heading = host.element('div', 'rb-new-title');
	if (field) {
		const line = host.element('div', 'rb-new-search-row');
		field.type = 'text'; field.placeholder = request.search!; field.setAttribute('aria-label', request.search!); field.spellcheck = false;
		field.setAttribute('aria-controls', list.id);
		line.append(newElementIcon(host, 'search'), field); popup.append(line);
	} else { heading.textContent = request.title; heading.hidden = request.untitled === true; popup.append(heading); list.tabIndex = 0; }
	popup.append(list);
	if (typeof request.height === 'number' && Number.isFinite(request.height)) { list.style.maxHeight = `${Math.max(120, Math.min(Math.round(request.height), 900))}px`; list.style.overflowY = 'auto'; }
	const focused = field ?? list;
	let rows: { row: NewListRow; element: HTMLElement }[] = [];
	const select = (index: number, step = 1) => {
		if (!rows.length) return;
		let next = Math.max(0, Math.min(rows.length - 1, index));
		while (rows[next]?.row.disabled && next + step >= 0 && next + step < rows.length) next += step;
		if (rows[next].row.disabled) return;
		selected = next;
		rows.forEach(({ element }, position) => element.setAttribute('aria-selected', String(position === selected)));
		focused.setAttribute('aria-activedescendant', rows[selected].element.id);
		rows[selected].element.scrollIntoView?.({ block: 'nearest' });
	};
	return new Promise(resolve => {
		let finished = false;
		const finish = (id?: string, isBack = true) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			if (host.closeDialog === close) host.closeDialog = undefined;
			inner?.popup.remove(); popup.remove(); if (isBack) previous?.focus?.();
			resolve(id);
		};
		const close = () => finish();
		const outside = (event: Event) => { if (!popup.contains(event.target as Node) && !inner?.popup.contains(event.target as Node)) finish(); };
		// The list of a row with rows opens beside that row with its first row chosen; Left and Escape close it, a row there ends the popup.
		let inner: { popup: HTMLElement; owner: HTMLElement; rows: { row: NewListRow; element: HTMLElement }[]; selected: number } | undefined;
		const closeInner = (focus = true) => { inner?.popup.remove(); inner = undefined; if (focus) focused.focus(); };
		const selectInner = (index: number, step = 1) => {
			if (!inner?.rows.length) return;
			let next = (index + inner.rows.length) % inner.rows.length;
			for (let tries = 0; inner.rows[next].row.disabled && tries < inner.rows.length; tries++) next = (next + step + inner.rows.length) % inner.rows.length;
			if (inner.rows[next].row.disabled) return;
			inner.selected = next;
			inner.rows.forEach(({ element }, position) => element.setAttribute('aria-selected', String(position === next)));
			inner.popup.setAttribute('aria-activedescendant', inner.rows[next].element.id);
		};
		const openInner = () => {
			const at = rows[selected];
			if (!at?.row.rows?.length || at.row.disabled || inner?.owner === at.element) return;
			closeInner(false);
			const sub = host.element('div', 'rb-new-popup rb-new-inner'), subList = host.element('div', 'rb-new-list');
			sub.setAttribute('role', 'listbox'); sub.setAttribute('aria-label', at.row.label); sub.tabIndex = 0;
			sub.append(subList);
			const made: NonNullable<typeof inner> = { popup: sub, owner: at.element, rows: [], selected: 0 };
			made.rows = at.row.rows.map((row, index) => {
				if (row.separator && index) subList.append(host.element('div', 'rb-new-separator'));
				const element = host.element('div', 'rb-new-row');
				element.id = `rb-new-inner-${index}`; element.setAttribute('role', 'option'); element.setAttribute('aria-disabled', String(row.disabled === true));
				const label = host.element('span', 'rb-new-label');
				label.textContent = row.label;
				element.append(newElementIcon(host, row.icon), label);
				element.addEventListener('mousemove', () => { if (!row.disabled && inner === made && made.selected !== index) selectInner(index); });
				element.addEventListener('click', () => { if (!row.disabled) finish(row.id); });
				subList.append(element);
				return { row, element };
			});
			inner = made;
			sub.addEventListener('keydown', event => {
				if (event.key === 'ArrowDown' || event.key === 'ArrowUp') selectInner(made.selected + (event.key === 'ArrowDown' ? 1 : -1), event.key === 'ArrowDown' ? 1 : -1);
				else if (event.key === 'Enter') { const row = made.rows[made.selected]?.row; if (row && !row.disabled) finish(row.id); }
				else if (event.key === 'ArrowLeft' || event.key === 'Escape') closeInner();
				else if (event.key !== 'Tab') { event.stopPropagation(); return; }
				event.preventDefault(); event.stopPropagation();
			});
			host.root.append(sub);
			const box = at.element.getBoundingClientRect(), size = sub.getBoundingClientRect(), view = document.defaultView;
			// Without room on the right of its row the list opens on the left of the popup. Pushed back from the edge it covered its
			// own row in the installed 0.415.0 (All of the toolbar's Data Sources at the right end); the side is Rocketbrain's choice.
			const width = view?.innerWidth ?? 1024, left = box.right + 4 + size.width <= width - 4 ? box.right + 4 : popup.getBoundingClientRect().left - size.width - 4;
			sub.style.left = `${Math.max(4, Math.round(Math.min(left, width - size.width - 4)))}px`;
			sub.style.top = `${Math.max(4, Math.round(Math.min(box.top - 8, (view?.innerHeight ?? 768) - size.height - 4)))}px`;
			selectInner(0);
			sub.focus();
		};
		const isTyped = !field && (request.untitled !== true || request.speedSearch === true);
		const take = () => { const row = rows[selected]?.row; if (row?.rows) openInner(); else if (row && !row.disabled) finish(row.id); };
		// Typing narrows the list to the rows with the typed text; without a search field the title gives way to it, as a speed search does.
		const render = () => {
			const wanted = query.trim().toLowerCase();
			const shown = request.rows.filter(row => row.label.toLowerCase().includes(wanted));
			list.replaceChildren();
			rows = shown.map((row, index) => {
				const group = row.group && row.group !== shown[index - 1]?.group;
				if ((row.separator || group) && index) list.append(host.element('div', 'rb-new-separator'));
				if (group) {
					const title = host.element('div', 'rb-new-heading');
					title.textContent = row.group!; title.style.paddingLeft = '8px';
					list.append(title);
				}
				const element = host.element('div', 'rb-new-row');
				element.id = `rb-new-row-${index}`; element.setAttribute('role', 'option'); element.setAttribute('aria-disabled', String(row.disabled === true));
				const label = host.element('span', 'rb-new-label');
				label.textContent = row.label;
				if (!request.plain) element.append(newElementIcon(host, row.icon));
				else { label.style.whiteSpace = 'pre'; label.title = row.label; }
				element.append(label);
				if (row.shortcut) { const shortcut = host.element('span', 'rb-new-shortcut'); shortcut.textContent = row.shortcut; element.append(shortcut); }
				if (row.rows) { element.setAttribute('aria-haspopup', 'listbox'); const more = newElementIcon(host, 'chevron-right'); more.classList.add('rb-new-more'); element.append(more); }
				element.addEventListener('mousemove', () => {
					if (row.disabled) return;
					if (rows[selected]?.element !== element) select(index);
					if (row.rows) openInner(); else if (inner) closeInner();
				});
				element.addEventListener('click', () => { if (row.rows) { select(index); openInner(); } else if (!row.disabled) finish(row.id); });
				list.append(element);
				return { row, element };
			});
			if (!rows.length) { const empty = host.element('div', 'rb-new-empty'); empty.textContent = 'Nothing found'; list.append(empty); focused.removeAttribute('aria-activedescendant'); }
			if (!field) { heading.hidden = !query && request.untitled === true; heading.textContent = query ? query : request.title; heading.classList.toggle('rb-new-typed', Boolean(query)); }
			selected = 0; select(0);
		};
		popup.addEventListener('keydown', event => {
			const page = Math.max(1, Math.floor(list.clientHeight / 24) - 1);
			const move: Record<string, number> = { ArrowDown: selected + 1 > rows.length - 1 ? 0 : selected + 1, ArrowUp: selected ? selected - 1 : rows.length - 1,
				PageDown: selected + page, PageUp: selected - page, ...field ? {} : { Home: 0, End: rows.length - 1 } };
			if (event.ctrlKey || event.altKey || event.metaKey) { event.stopPropagation(); return; }
			if (event.key in move) select(move[event.key], ['ArrowUp', 'PageUp', 'End'].includes(event.key) ? -1 : 1);
			else if (event.key === 'Enter') take();
			else if (event.key === 'ArrowRight' && rows[selected]?.row.rows) openInner();
			else if (event.key === 'Escape') { if (isTyped && query) { query = ''; render(); } else finish(); }
			else if (event.key === 'Tab') { /* The popup keeps the focus. */ }
			else if (isTyped && event.key === 'Backspace') { query = query.slice(0, -1); render(); }
			else if (isTyped && event.key.length === 1) { query += event.key; render(); }
			else { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		field?.addEventListener('input', () => { query = field.value; render(); });
		host.root.append(popup);
		host.closeDialog = close;
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.(), place => !!inner?.popup.contains(place));
		render();
		if (anchor) {
			const view = document.defaultView, size = popup.getBoundingClientRect();
			popup.style.left = `${Math.max(4, Math.min(Math.round(anchor.x), (view?.innerWidth ?? 1024) - size.width - 4))}px`;
			popup.style.top = `${Math.max(4, Math.min(Math.round(anchor.y), (view?.innerHeight ?? 768) - size.height - 4))}px`;
		} else centerNewPopup(host, popup, request.center ? previous?.closest?.('.monaco-editor, .monaco-list') : undefined);
		focused.focus();
	});
}

/**
 * Asks for a name. The field keeps the focus while Up and Down move the kinds. `answer` takes the name on Enter and, for a live request,
 * while typing; the popup stays open with its message until the name can be used.
 */
export function showNewNamePopup(host: NewElementHost, request: NewNameRequest,
	answer: (name: string, kind: number, typing: boolean) => Promise<NewNameAnswer | undefined>): Promise<boolean> {
	if (host.closeDialog) return Promise.resolve(false);
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const kinds = request.kinds ?? [];
	// With a heading the rows are names to take, as New Directory lists the missing source directories; nothing is chosen at first.
	const names = Boolean(request.heading);
	const popup = newPopupFrame(host, request.title, request.width ?? 343);
	const heading = host.element('div', 'rb-new-title');
	heading.textContent = request.title;
	const line = host.element('div', 'rb-new-name-row');
	const field = host.element('input', 'rb-new-name');
	field.type = 'text'; field.placeholder = 'Name'; field.value = request.value ?? ''; field.spellcheck = false; field.setAttribute('aria-label', 'Name');
	let icon = newElementIcon(host, request.icon);
	line.append(...request.icon ? [icon] : [], field);
	popup.append(heading, line);
	const tip = host.element('div', 'rb-new-tip');
	tip.setAttribute('role', 'alert'); tip.hidden = true;
	popup.append(tip);
	let selected = names ? -1 : 0;
	const list = host.element('div', 'rb-new-list rb-new-kinds');
	list.id = 'rb-new-kinds'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', request.heading ?? 'Kind');
	if (request.heading) { const label = host.element('div', 'rb-new-heading'); label.textContent = request.heading; list.append(label); }
	const items = kinds.map((kind, index) => {
		const row = host.element('div', 'rb-new-row');
		row.id = `rb-new-kind-${index}`; row.setAttribute('role', 'option');
		const label = host.element('span', 'rb-new-label');
		label.textContent = kind.label;
		row.append(newElementIcon(host, kind.icon), label);
		list.append(row);
		return row;
	});
	if (items.length) { popup.append(list); field.setAttribute('aria-controls', list.id); }
	if (request.note) { const note = host.element('div', 'rb-new-note'); note.textContent = request.note; popup.append(note); }
	const select = (index: number) => {
		if (!items.length) return;
		const before = kinds[selected]?.value;
		selected = (index + items.length) % items.length;
		items.forEach((item, position) => item.setAttribute('aria-selected', String(position === selected)));
		field.setAttribute('aria-activedescendant', items[selected].id);
		items[selected].scrollIntoView?.({ block: 'nearest' });
		const kind = kinds[selected];
		// A kind with a fixed name, such as README.md, puts it into the field and takes it out again.
		if (kind.value !== undefined) { field.value = kind.value; field.select(); }
		else if (before !== undefined && field.value === before) field.value = '';
		if (request.icon && !names) { const next = newElementIcon(host, kind.icon ?? request.icon); icon.replaceWith(next); icon = next; }
		say();
	};
	const say = (text?: string, refused = false) => {
		tip.hidden = !text; tip.textContent = text ?? '';
		popup.classList.toggle('rb-new-refused', refused);
		field.setAttribute('aria-invalid', String(refused));
	};
	return new Promise(resolve => {
		let finished = false, waiting = false, typed = 0;
		const finish = (made: boolean, isBack = !made) => {
			if (finished) return;
			finished = true;
			document.removeEventListener('pointerdown', outside, true);
			if (host.closeDialog === close) host.closeDialog = undefined;
			popup.remove();
			if (isBack) previous?.focus?.();
			resolve(made);
		};
		const close = () => finish(false);
		const outside = (event: Event) => { if (!waiting && !popup.contains(event.target as Node)) finish(false); };
		const enter = async () => {
			const name = field.value.trim();
			if (waiting || !name) return;
			waiting = true; typed++;
			// A message about the name opens above this popup, so the popup steps back while the answer is made.
			popup.classList.add('rb-new-waiting');
			if (host.closeDialog === close) host.closeDialog = undefined;
			let reply: NewNameAnswer | undefined;
			try { reply = await answer(name, Math.max(0, selected), false); }
			catch (error) { reply = { error: error instanceof Error ? error.message : String(error) }; }
			waiting = false;
			if (finished) return;
			popup.classList.remove('rb-new-waiting');
			if (reply?.done) { finish(true); return; }
			host.closeDialog ??= close;
			say(reply?.error, Boolean(reply?.error));
			field.focus();
		};
		items.forEach((item, index) => {
			item.addEventListener('mousedown', event => { event.preventDefault(); select(index); });
			item.addEventListener('dblclick', () => { void enter(); });
		});
		popup.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				if (!items.length) return;
				select(selected < 0 ? event.key === 'ArrowDown' ? 0 : items.length - 1 : selected + (event.key === 'ArrowDown' ? 1 : -1));
			} else if (event.key === 'Enter') void enter();
			else if (event.key === 'Escape') { if (!waiting) finish(false); }
			else if (event.key !== 'Tab') { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		field.addEventListener('input', () => {
			say();
			if (!request.live || !field.value.trim()) return;
			const turn = ++typed;
			void answer(field.value.trim(), Math.max(0, selected), true).then(reply => {
				if (!finished && !waiting && turn === typed && reply?.note) say(reply.note);
			}, () => { /* The name is checked again on Enter. */ });
		});
		host.root.append(popup);
		host.closeDialog = close;
		// While the name is answered, a message about it or the new file may have the focus.
		document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(false, false), () => previous?.focus?.(), () => waiting);
		if (!names) select(0);
		centerNewPopup(host, popup);
		field.focus();
		if (request.value) { if (request.value.endsWith('.')) field.setSelectionRange(request.value.length, request.value.length); else field.select(); }
	});
}

// Cannot Create File and the like: a red mark, the bold title, the reason and one OK button.
export function showRefusalDialog(host: NewElementHost, title: string, detail: string): Promise<void> {
	if (host.closeDialog) return Promise.resolve();
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-dialog-backdrop rb-new-refusal-backdrop'), dialog = host.element('div', 'rb-dialog rb-new-refusal');
	dialog.setAttribute('role', 'alertdialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', title);
	dialog.style.width = `${detail.length > 90 ? 440 : 370}px`;
	const mark = host.element('span', 'rb-new-refusal-mark codicon codicon-error'), text = host.element('div', 'rb-new-refusal-text');
	const heading = host.element('div', 'rb-new-refusal-title'), reason = host.element('div', 'rb-new-refusal-reason');
	heading.textContent = title; reason.textContent = detail; text.append(heading, reason);
	const shut = host.element('button', 'rb-new-tool rb-new-refusal-close codicon codicon-close'), ok = host.element('button', 'rb-dialog-button rb-dialog-primary');
	shut.type = ok.type = 'button'; shut.setAttribute('aria-label', 'Close'); ok.textContent = 'OK';
	const footer = host.element('div', 'rb-dialog-actions');
	footer.append(ok); dialog.append(mark, text, shut, footer); backdrop.append(dialog); host.root.append(backdrop);
	return new Promise(resolve => {
		const close = () => {
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.(); resolve();
		};
		host.closeDialog = close;
		ok.addEventListener('click', close); shut.addEventListener('click', close);
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Tab') (document.activeElement === ok ? shut : ok).focus();
			else if (event.key === 'Escape' || event.key === 'Enter') close();
			else { event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		ok.focus();
	});
}

// The frame of the two dialogs: a title, the rows, then OK and Cancel at the right.
function newElementDialog<T>(host: NewElementHost, title: string, width: number, build: (body: HTMLElement, accept: HTMLButtonElement) => { focus?: HTMLElement; read: () => T | undefined }): Promise<T | undefined> {
	if (host.closeDialog) return Promise.resolve(undefined);
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null;
	const backdrop = host.element('div', 'rb-dialog-backdrop'), dialog = host.element('div', 'rb-dialog rb-new-dialog');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', title);
	dialog.style.width = `${width}px`;
	const heading = host.element('h2', 'rb-dialog-title');
	heading.textContent = title;
	const body = host.element('div', 'rb-new-dialog-body'), footer = host.element('div', 'rb-dialog-actions');
	const ok = host.element('button', 'rb-dialog-button rb-dialog-primary'), cancel = host.element('button', 'rb-dialog-button');
	ok.type = cancel.type = 'button'; ok.textContent = 'OK'; cancel.textContent = 'Cancel';
	footer.append(ok, cancel); dialog.append(heading, body, footer); backdrop.append(dialog);
	const built = build(body, ok);
	host.root.append(backdrop);
	return new Promise(resolve => {
		let finished = false;
		const finish = (result?: T) => {
			if (finished) return;
			finished = true;
			if (host.closeDialog === close) host.closeDialog = undefined;
			backdrop.remove(); previous?.focus?.();
			resolve(result);
		};
		const close = () => finish();
		const accept = () => { if (ok.disabled) return; const result = built.read(); if (result !== undefined) finish(result); };
		host.closeDialog = close;
		ok.addEventListener('click', accept);
		cancel.addEventListener('click', () => finish());
		dialog.addEventListener('keydown', event => {
			if (event.key === 'Escape') finish();
			else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) accept();
			else if (event.key === 'Tab') {
				const stops = [...dialog.querySelectorAll<HTMLElement>('input, button, [tabindex="0"]')].filter(item => !(item as HTMLInputElement).disabled);
				const at = stops.indexOf(document.activeElement as HTMLElement);
				stops[(at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length]?.focus();
			} else { if (!event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation(); return; }
			event.preventDefault(); event.stopPropagation();
		});
		(built.focus ?? ok).focus();
	});
}
const newDialogBox = (host: NewElementHost, label: string, checked: boolean, enabled = true) => {
	const row = host.element('label', 'rb-dialog-choice'), input = host.element('input', 'rb-dialog-choice-input'), text = host.element('span', 'rb-dialog-choice-label');
	input.type = 'checkbox'; input.checked = checked; input.disabled = !enabled; text.textContent = label;
	row.classList.toggle('rb-dialog-choice-disabled', !enabled); row.append(input, text);
	return { row, input };
};
const newDialogGroup = (host: NewElementHost, title: string) => { const group = host.element('div', 'rb-new-group'); group.textContent = title; return group; };

// The languages the original offers ij_ properties for. Rocketbrain keeps its code style in its own settings and writes none.
const editorConfigLanguages = ['CSS', 'EditorConfig', 'Gradle Declarative Configuration', 'Groovy', 'HTML', 'HTTP Request', 'JSON', 'Java', 'JavaScript', 'Kotlin',
	'Markdown', 'Mermaid', 'Properties', 'Shell Script', 'TOML', 'TypeScript', 'XML', 'YAML'];
export function showEditorConfigDialog(host: NewElementHost): Promise<{ root: boolean; standard: boolean } | undefined> {
	return newElementDialog(host, 'New EditorConfig File', 450, body => {
		const root = newDialogBox(host, 'Add "root=true" to the beginning of the file', true);
		const standard = newDialogBox(host, 'EditorConfig standard', false), own = newDialogBox(host, 'IntelliJ IDEA-specific (ij_)', false, false);
		const indented = host.element('div', 'rb-new-sets');
		const comments = newDialogBox(host, 'Add properties as comments', false, false);
		const label = host.element('div', 'rb-new-sets-label'), grid = host.element('div', 'rb-new-sets-grid');
		label.textContent = 'Add properties for:';
		grid.append(...editorConfigLanguages.map(language => newDialogBox(host, language, false, false).row));
		indented.append(comments.row, label, grid);
		body.append(root.row, newDialogGroup(host, 'Property Sets'), standard.row, own.row, indented);
		return { read: () => ({ root: root.input.checked, standard: standard.input.checked }) };
	});
}

export interface NewResourceBundle { name: string; xml: boolean; locales: string[] }
const defaultLocale = 'Default locale';
const localeName = (locale: string): string => {
	if (!locale) return defaultLocale;
	try { return `${locale} (${new Intl.DisplayNames(['en'], { type: 'language' }).of(locale.replace(/_/g, '-')) ?? locale})`; } catch { return locale; }
};
export const validLocale = (locale: string): boolean => /^[a-z]{2,3}(?:_[A-Z][a-z]{3})?(?:_(?:[A-Z]{2}|\d{3}))?(?:_\w+)?$/.test(locale);
// The project's locales on the left, the new bundle's on the right; '' is the file without a locale.
export function showResourceBundleDialog(host: NewElementHost, projectLocales: readonly string[]): Promise<NewResourceBundle | undefined> {
	return newElementDialog<NewResourceBundle>(host, 'Create Resource Bundle', 397, (body, ok) => {
		const line = host.element('label', 'rb-new-bundle-name'), caption = host.element('span', ''), name = host.element('input', 'rb-dialog-input');
		caption.textContent = 'Resource bundle base name:'; name.type = 'text'; name.spellcheck = false; line.append(caption, name);
		const xml = newDialogBox(host, 'Use XML-based properties files', false);
		const columns = host.element('div', 'rb-new-locales');
		const chosen = [''], open = new Set<string>(), given = new Set<string>();
		const list = (title: string) => {
			const column = host.element('div', 'rb-new-locale-column'), box = host.element('div', 'rb-new-locale-list');
			box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', title); box.setAttribute('aria-multiselectable', 'true'); box.tabIndex = 0;
			column.append(newDialogGroup(host, title), box);
			return { column, box };
		};
		const project = list('Project Locales'), added = list('Locales to Add'), middle = host.element('div', 'rb-new-locale-buttons');
		const button = (text: string, icon: string, className: string) => {
			const item = host.element('button', className);
			item.type = 'button'; if (icon) { item.setAttribute('aria-label', text); item.title = text; item.append(newElementIcon(host, icon)); } else item.textContent = text;
			return item;
		};
		const move = button('Add the selected locales', 'arrow-right', 'rb-dialog-button'), all = button('Add All', '', 'rb-dialog-button');
		middle.append(move, all);
		const bar = host.element('div', 'rb-new-locale-bar'), add = button('Add Locale', 'add', 'rb-new-tool'), remove = button('Remove', 'remove', 'rb-new-tool');
		const typed = host.element('input', 'rb-dialog-input rb-new-locale-field');
		typed.type = 'text'; typed.hidden = true; typed.placeholder = 'ko or en_US'; typed.setAttribute('aria-label', 'Locale');
		bar.append(add, remove); added.column.insertBefore(bar, added.box); added.column.insertBefore(typed, added.box);
		const render = () => {
			const fill = (box: HTMLElement, locales: readonly string[], picked: Set<string>) => {
				box.replaceChildren(...locales.map(locale => {
					const row = host.element('div', 'rb-new-row');
					row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(picked.has(locale))); row.textContent = localeName(locale);
					row.addEventListener('mousedown', event => { if (!event.ctrlKey) picked.clear(); if (picked.has(locale)) picked.delete(locale); else picked.add(locale); render(); });
					return row;
				}));
			};
			fill(project.box, ['', ...projectLocales.filter(Boolean)], open); fill(added.box, chosen, given);
			remove.disabled = !given.size; move.disabled = !open.size;
			ok.disabled = !name.value.trim() || !chosen.length;
		};
		const include = (locales: Iterable<string>) => { for (const locale of locales) if (!chosen.includes(locale)) chosen.push(locale); render(); };
		move.addEventListener('click', () => include(open)); all.addEventListener('click', () => include(['', ...projectLocales]));
		remove.addEventListener('click', () => { for (const locale of given) chosen.splice(chosen.indexOf(locale), 1); given.clear(); render(); });
		add.addEventListener('click', () => { typed.hidden = false; typed.value = ''; typed.focus(); });
		typed.addEventListener('keydown', event => {
			if (event.key !== 'Enter' && event.key !== 'Escape') return;
			event.preventDefault(); event.stopPropagation();
			const locale = typed.value.trim().replace(/-/g, '_');
			if (event.key === 'Enter' && !validLocale(locale)) { typed.setAttribute('aria-invalid', 'true'); return; }
			typed.removeAttribute('aria-invalid'); typed.hidden = true; add.focus();
			if (event.key === 'Enter') include([locale]);
		});
		name.addEventListener('input', render);
		columns.append(project.column, middle, added.column); body.append(line, xml.row, columns);
		render();
		return { focus: name, read: () => ({ name: name.value.trim(), xml: xml.input.checked, locales: [...chosen] }) };
	});
}
// END ROCKETBRAIN NEW ELEMENT
