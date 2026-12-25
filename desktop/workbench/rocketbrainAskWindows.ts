import { gitDialog, type GitDialogHost } from './rocketbrainGitDialogs.js';
import { sqlToolbarLists } from './rocketbrainSqlConsoleToolbar.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN ASK WINDOWS
// The lists and the questions of the extension in the shape of IntelliJ IDEA 2026.3 (docs/desktop-04900-lists-and-questions.md): a list
// with its title in the middle of the window that is searched by typing, a dialog with check boxes for several answers, and a dialog
// with a field for a text. They stand in place of the box that Code OSS opens at the top of the window.

export interface AskRow { readonly label: string; readonly description?: string; readonly detail?: string; readonly icon?: string; readonly isSeparator?: boolean; readonly isPicked?: boolean }
export interface AskListRequest { readonly id: string; readonly title?: string; readonly hint?: string; readonly rows: readonly AskRow[]; readonly many?: boolean; readonly inDescription?: boolean; readonly inDetail?: boolean }
export interface AskTextRequest { readonly id: string; readonly title?: string; readonly prompt?: string; readonly hint?: string; readonly value?: string; readonly selection?: readonly [number, number]; readonly isSecret?: boolean; readonly isChecked?: boolean }
export interface AskWindowsHost { readonly root: HTMLElement; run<T>(command: string, ...args: unknown[]): Promise<T | undefined>; on(id: string, title: string, run: (...args: any[]) => unknown): void }

const askPart = (document: Document, tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
/** Where the typed letters stand in a name: at its start, at the start of a word, or anywhere. Nothing when it does not hold them. */
export function askMatch(name: string, typed: string): [number, number] | undefined {
	if (!typed) return [0, 0]; const text = name.toLowerCase(), wanted = typed.toLowerCase(); if (text.startsWith(wanted)) return [0, wanted.length];
	for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) if (!/[\p{L}\p{N}]/u.test(name[at - 1] ?? '') || /\p{Lu}/u.test(name[at]) && /\p{Ll}/u.test(name[at - 1] ?? '')) return [at, at + wanted.length];
	const at = text.indexOf(wanted); return at < 0 ? undefined : [at, at + wanted.length];
}

/** The rows of a list, which narrow while letters are typed. `chosen` is told of a row that is clicked or entered. */
function askRows(document: Document, request: AskListRequest, chosen: (index: number) => void, ticked?: Set<number>) {
	const search = askPart(document, 'div', 'rb-ask-search'), sought = askPart(document, 'span', ''), list = askPart(document, 'div', 'rb-ask-list'), hasIcons = request.rows.some(row => row.icon); search.hidden = true; search.append(askPart(document, 'span', 'codicon codicon-search'), sought); list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', request.title ?? request.hint ?? 'Choose'); if (ticked) list.setAttribute('aria-multiselectable', 'true');
	let typed = '', shown: number[] = [], at = 0, lines = new Map<number, HTMLElement>();
	const select = (place: number) => { if (!shown.length) { list.removeAttribute('aria-activedescendant'); return; } at = Math.max(0, Math.min(shown.length - 1, place)); for (const [index, line] of lines) line.classList.toggle('rb-ask-current', index === shown[at]); const line = lines.get(shown[at])!; if (!ticked) for (const [index, other] of lines) other.setAttribute('aria-selected', String(index === shown[at])); list.setAttribute('aria-activedescendant', line.id); line.scrollIntoView?.({ block: 'nearest' }); };
	const tick = (index: number, isOn = !ticked!.has(index)) => { if (isOn) ticked!.add(index); else ticked!.delete(index); const line = lines.get(index); line?.setAttribute('aria-selected', String(isOn)); line?.querySelector('.rb-ask-box')?.classList.toggle('codicon-check', isOn); };
	const draw = () => {
		list.replaceChildren(); lines = new Map(); shown = []; let caption: AskRow | undefined;
		for (const [index, row] of request.rows.entries()) {
			if (row.isSeparator) { caption = row; continue; } const place = askMatch(row.label, typed), isFound = place || request.inDescription && row.description && askMatch(row.description, typed) || request.inDetail && row.detail && askMatch(row.detail, typed); if (!isFound) continue;
			if (caption) { if (shown.length) list.append(askPart(document, 'div', 'rb-ask-line')); if (caption.label) list.append(askPart(document, 'div', 'rb-ask-caption', caption.label)); caption = undefined; }
			const line = askPart(document, 'div', 'rb-ask-row'), text = askPart(document, 'span', 'rb-ask-text'), name = askPart(document, 'span', 'rb-ask-name'); line.id = `rb-ask-row-${index}`; line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(ticked?.has(index) ?? false));
			if (ticked) line.append(askPart(document, 'span', `rb-ask-box codicon${ticked.has(index) ? ' codicon-check' : ''}`)); if (hasIcons) line.append(askPart(document, 'span', `rb-ask-icon${row.icon ? ` codicon codicon-${row.icon}` : ''}`));
			if (place && place[1] > place[0]) name.append(row.label.slice(0, place[0]), askPart(document, 'mark', '', row.label.slice(...place)), row.label.slice(place[1])); else name.textContent = row.label;
			text.append(name); if (row.description) text.append(askPart(document, 'span', 'rb-ask-more', row.description)); if (row.detail) text.append(askPart(document, 'span', 'rb-ask-detail', row.detail)); line.append(text); line.title = [row.label, row.description, row.detail].filter(Boolean).join(' '); const own = shown.length;
			line.addEventListener('mousemove', () => { if (shown[at] !== index) select(own); }); line.addEventListener('click', () => { select(own); if (ticked) tick(index); else chosen(index); }); if (ticked) line.addEventListener('dblclick', () => { tick(index, true); chosen(index); });
			lines.set(index, line); shown.push(index); list.append(line);
		}
		if (!shown.length) list.append(askPart(document, 'div', 'rb-ask-nothing', 'Nothing to show')); search.hidden = !typed; sought.textContent = typed; search.classList.toggle('rb-ask-missing', !shown.length); const kept = request.rows.findIndex(row => row.isPicked); select(!typed && !ticked && kept >= 0 ? shown.indexOf(kept) : 0);
	};
	/** Whether the key was for the list. */
	const key = (event: KeyboardEvent): boolean => {
		const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 } as Record<string, number>)[event.key], isPlain = !event.ctrlKey && !event.altKey && !event.metaKey;
		if (step) select(Math.abs(step) === 1 && shown.length ? (at + step + shown.length) % shown.length : at + step); else if (event.key === 'Home') select(0); else if (event.key === 'End') select(shown.length - 1);
		else if (ticked && event.key === ' ' && isPlain && !typed) { if (shown.length) tick(shown[at]); } else if (ticked && event.key.toLowerCase() === 'a' && event.ctrlKey && !event.altKey) { const isAll = shown.every(index => ticked.has(index)); for (const index of shown) tick(index, !isAll); }
		else if (event.key === 'Enter' && !ticked && isPlain) { if (shown.length) chosen(shown[at]); }
		else if (event.key === 'Backspace' && typed) { typed = event.ctrlKey ? '' : typed.slice(0, -1); draw(); } else if (event.key === 'Escape' && typed) { typed = ''; draw(); }
		else if (event.key.length === 1 && isPlain && !event.isComposing && (typed || event.key !== ' ')) { typed += event.key; draw(); } else return false;
		return true;
	};
	draw(); return { list, search, key };
}

/** A list in the middle of the window. It answers with the place of the chosen row. */
export function showAskList(root: HTMLElement, request: AskListRequest): { readonly answer: Promise<number[] | undefined>; close(): void } {
	const document = root.ownerDocument, previous = document.activeElement as HTMLElement | null, popup = askPart(document, 'div', 'rb-ask'), title = request.title ?? request.hint; let settle!: (value?: number[]) => void, isDone = false; const answer = new Promise<number[] | undefined>(resolve => { settle = resolve; });
	const finish = (value?: number[], isBack = true) => { if (isDone) return; isDone = true; popup.remove(); document.removeEventListener('pointerdown', outside, true); if (isBack) previous?.focus?.(); settle(value); }, outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(undefined, false); };
	const { list, search, key } = askRows(document, request, index => finish([index])); popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title ?? 'Choose'); if (title) popup.append(askPart(document, 'div', 'rb-ask-title', title)); popup.append(search, list); if (request.title && request.hint) popup.append(askPart(document, 'div', 'rb-ask-hint', request.hint));
	// Escape takes back what was typed first.
	popup.addEventListener('keydown', event => { const isOurs = key(event); if (!isOurs && event.key === 'Escape') finish(); else if (!isOurs && event.key !== 'Tab') return; event.preventDefault(); event.stopPropagation(); });
	root.append(popup); document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.()); list.focus(); return { answer, close: () => finish() };
}

/** Several answers: a dialog with a check box at every row. */
function showAskMany(dialogs: GitDialogHost, request: AskListRequest): Promise<number[] | undefined> {
	const ticked = new Set(request.rows.flatMap((row, index) => row.isPicked && !row.isSeparator ? [index] : []));
	return gitDialog<number[]>(dialogs, { title: request.title ?? request.hint ?? 'Choose', width: 460 }, (body, { finish }) => {
		const read = () => [...ticked].sort((a, b) => a - b), { list, search, key } = askRows(body.ownerDocument, request, () => finish(read()), ticked); body.classList.add('rb-ask-many'); if (request.title && request.hint) body.append(askPart(body.ownerDocument, 'div', 'rb-ask-hint', request.hint)); body.append(search, list);
		list.addEventListener('keydown', event => { if (!key(event)) return; event.preventDefault(); event.stopPropagation(); }); return { focus: list, read };
	});
}

/** A question for a text. A check of the asker runs while it is typed: OK waits until nothing is wrong. */
function showAskText(host: AskWindowsHost, dialogs: GitDialogHost, request: AskTextRequest): Promise<string | undefined> {
	return gitDialog<string>(dialogs, { title: request.title ?? 'Input', width: 420 }, (body, { accept, say }) => {
		const document = body.ownerDocument, label = askPart(document, 'label', 'rb-ask-prompt', request.prompt ?? request.hint ?? ''), field = askPart(document, 'input', 'rb-ask-field') as HTMLInputElement; field.type = request.isSecret ? 'password' : 'text'; field.id = 'rb-ask-field'; field.value = request.value ?? ''; field.spellcheck = false; field.autocomplete = 'off'; if (request.prompt && request.hint) field.placeholder = request.hint; label.setAttribute('for', field.id); field.setAttribute('aria-label', request.prompt ?? request.hint ?? request.title ?? 'Input');
		if (label.textContent) body.append(label); body.append(field); let turn = 0, timer: ReturnType<typeof setTimeout> | undefined, isChecking = false, isEntered = false;
		const check = (delay: number, isFirst = false) => { if (!request.isChecked) return; const own = ++turn, value = field.value; accept.disabled = isChecking = true; clearTimeout(timer); timer = setTimeout(() => void host.run<{ message: string; isWrong: boolean } | undefined>('rocketbrain.desktop.askText.check', request.id, value).catch(() => undefined).then(found => { if (own !== turn) return; const isWanted = isEntered; isChecking = isEntered = false; accept.disabled = found?.isWrong === true; say(isFirst ? undefined : found?.message); if (isWanted) accept.click(); }), delay); };
		field.addEventListener('input', () => { isEntered = false; check(120); }); check(0, true);
		// Enter right after the last letter finds OK still off: the answer of the check, which is asked at once then, decides about it.
		field.addEventListener('keydown', event => { if (event.key === 'Enter' && isChecking && !isEntered) { isEntered = true; check(0); } }); setTimeout(() => { const [from, to] = request.selection ?? [0, field.value.length]; field.setSelectionRange(from, to); }, 0); return { focus: field, read: () => field.value };
	});
}

export function connectAskWindows(host: AskWindowsHost): void {
	sqlToolbarLists.endWithFocus = endWithFocus;
	const dialogs: GitDialogHost = { root: host.root, closeDialog: undefined, menu() { }, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) }; let open: { id: string; close(): void } | undefined;
	host.on('rocketbrain.desktop.askList', 'Choose', async (request?: AskListRequest) => { if (!request || !Array.isArray(request.rows)) return undefined; if (request.many) { open = { id: request.id, close: () => dialogs.closeDialog?.() }; return showAskMany(dialogs, request); } const shown = showAskList(host.root, request); open = { id: request.id, close: shown.close }; return shown.answer; });
	host.on('rocketbrain.desktop.askText', 'Input', (request?: AskTextRequest) => { if (!request) return undefined; open = { id: request.id, close: () => dialogs.closeDialog?.() }; return showAskText(host, dialogs, request); });
	host.on('rocketbrain.desktop.askClose', 'Close', (id?: string) => { if (open && open.id === id) open.close(); });
}
// END ROCKETBRAIN ASK WINDOWS
