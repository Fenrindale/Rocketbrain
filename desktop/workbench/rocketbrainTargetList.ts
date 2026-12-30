import { endWithFocus } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN TARGET LIST
// "Choose Test for Calc (1 found)" and "Choose Implementation of Shape (3 found)" (_local/qa-0336/observed.md): the classes by name, the
// package beside them and the module at the right, a button that puts them into the Find tool window, and a row that makes a new one.
// "Class to Import" of the auto-import hint (_local/qa-0342/observed.md) has the title alone above its rows.

// more: what else can be done with a row, behind its arrow or the Right key (_local/qa-0558/observed.md).
export interface TargetRow { label: string; detail?: string; where?: string; icon?: string; isTest?: boolean; isLibrary?: boolean; more?: string[] }
// caption: a grey heading above the rows, as "Tested classes" in Choose Target of Related Symbol (_local/qa-0343/observed.md).
export interface TargetRequest { title: string; rows: TargetRow[]; create?: string; foot?: string; withoutFind?: boolean; caption?: string }
export type TargetAnswer = { row: number; more?: number } | { run: number } | { find: true } | { create: true };

/** isTop: the list may go above the place when there is no room below it. */
export function showTargetList(root: HTMLElement, anchor: { left: number; bottom: number; top?: number }, request: TargetRequest): { answer: Promise<TargetAnswer | undefined>; close(focus?: boolean): void } {
	const document = root.ownerDocument, view = document.defaultView!, { title, rows, create, foot, withoutFind, caption } = request, previous = document.activeElement as HTMLElement | null;
	const make = (tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const popup = make('div', 'rb-vision-choose'), header = make('div', 'rb-vision-choose-header'), list = make('div', 'rb-vision-choose-list'), all = make('button', 'codicon codicon-link-external rb-vision-choose-all') as HTMLButtonElement;
	let selected = 0, done = false, beside: HTMLElement | undefined, settle!: (answer: TargetAnswer | undefined) => void;
	const answer = new Promise<TargetAnswer | undefined>(resolve => { settle = resolve; });
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title);
	all.type = 'button'; all.title = 'Open in Find Tool Window'; all.setAttribute('aria-label', all.title); all.disabled = !rows.length;
	header.append(make('span', 'rb-vision-choose-title', title)); if (withoutFind) popup.classList.add('rb-vision-choose-plain'); else header.append(all); if (caption) list.append(make('div', 'rb-vision-choose-caption', caption)); list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', title);
	const finish = (value?: TargetAnswer, focus = true) => { if (done) return; done = true; popup.remove(); document.removeEventListener('pointerdown', outside, true); if (focus) previous?.focus?.(); settle(value); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(undefined, false); };
	const choose = (index: number) => finish(index < rows.length ? { row: index } : { create: true });
	const lines = [...rows, ...create === undefined ? [] : [undefined]].map((row, index) => {
		const line = make('div', `rb-vision-choose-row${row?.isTest ? ' rb-vision-choose-test' : row?.isLibrary ? ' rb-vision-choose-library' : ''}`); line.setAttribute('role', 'option');
		const icon = make('span', `codicon codicon-${row ? row.icon ?? 'symbol-class' : 'lightbulb'}`); icon.setAttribute('aria-hidden', 'true'); line.append(icon, make('span', row ? 'rb-vision-choose-name' : '', row?.label ?? create));
		if (row?.detail) line.append(make('span', 'rb-vision-choose-package', row.detail));
		if (row?.where) line.append(make('span', 'rb-vision-choose-module', row.where), make('span', 'codicon codicon-folder rb-vision-choose-folder'));
		if (row?.more?.length) { const arrow = make('span', 'codicon codicon-chevron-right rb-vision-choose-more'); arrow.setAttribute('aria-hidden', 'true'); line.setAttribute('aria-haspopup', 'listbox'); line.append(arrow); arrow.addEventListener('click', event => { event.stopPropagation(); select(index); open(); }); }
		line.addEventListener('mousemove', () => { if (selected !== index) select(index); }); line.addEventListener('click', () => choose(index)); list.append(line); return line;
	});
	const closeMore = () => { beside?.remove(); beside = undefined; };
	// The rows behind the arrow stand beside their row and take the keys until Left or Escape.
	function open(): boolean {
		const index = selected, more = rows[index]?.more; closeMore(); if (!more?.length) return false; let at = 0; const box = beside = make('div', 'rb-vision-choose rb-vision-choose-beside'), inner = make('div', 'rb-vision-choose-list'); inner.tabIndex = 0; inner.setAttribute('role', 'listbox'); inner.setAttribute('aria-label', rows[index].label);
		const mark = (next: number) => { at = (next + more.length) % more.length; [...inner.children].forEach((item, own) => item.setAttribute('aria-selected', String(own === at))); };
		more.forEach((text, own) => { const item = make('div', 'rb-vision-choose-row', text); item.setAttribute('role', 'option'); item.addEventListener('mousemove', () => { if (own !== at) mark(own); }); item.addEventListener('click', () => finish({ row: index, more: own })); inner.append(item); });
		inner.addEventListener('keydown', event => {
			if (event.key === 'ArrowDown') mark(at + 1); else if (event.key === 'ArrowUp') mark(at - 1); else if (event.key === 'Enter') finish({ row: index, more: at }); else if (event.key === 'ArrowLeft' || event.key === 'Escape') { closeMore(); list.focus(); } else return; event.preventDefault(); event.stopPropagation();
		});
		box.append(inner); popup.append(box); const line = lines[index].getBoundingClientRect(), base = popup.getBoundingClientRect(), { offsetWidth: wide, offsetHeight: tall } = box;
		box.style.left = `${base.right + wide <= view.innerWidth - 8 ? base.right : Math.max(8, base.left - wide)}px`; box.style.top = `${Math.max(8, Math.min(line.top - 6, view.innerHeight - tall - 8))}px`; mark(0); inner.focus({ preventScroll: true }); return true;
	}
	const select = (index: number) => { if (beside) { closeMore(); list.focus({ preventScroll: true }); } selected = (index + lines.length) % lines.length; lines.forEach((line, at) => line.setAttribute('aria-selected', String(at === selected))); lines[selected]?.scrollIntoView?.({ block: 'nearest' }); };
	all.addEventListener('click', () => finish({ find: true }));
	popup.addEventListener('keydown', event => {
		const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 } as Record<string, number>)[event.key];
		if (event.key === 'Escape') finish();
		else if (event.key === 'ArrowRight') { if (!open()) return; }
		else if (event.key === 'F10' && event.ctrlKey && event.shiftKey && foot !== undefined) { if (selected < rows.length) finish({ run: selected }); }
		else if (event.key === 'Enter' && event.target !== all) choose(selected);
		else if (event.key === 'Home') select(0); else if (event.key === 'End') select(lines.length - 1);
		else if (step) select(Math.abs(step) === 1 ? selected + step : Math.max(0, Math.min(lines.length - 1, selected + step)));
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	popup.append(header, list); if (foot !== undefined) popup.append(make('div', 'rb-vision-choose-foot', foot)); root.append(popup);
	const { offsetWidth: width, offsetHeight: height } = popup, isBelow = anchor.bottom + height <= view.innerHeight - 8;
	popup.style.left = `${Math.max(8, Math.min(anchor.left, view.innerWidth - width - 8))}px`; popup.style.top = `${isBelow ? anchor.bottom : Math.max(8, anchor.top === undefined ? view.innerHeight - height - 8 : anchor.top - height)}px`;
	document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), () => previous?.focus?.()); select(0); list.focus();
	return { answer, close: focus => finish(undefined, focus) };
}
// END ROCKETBRAIN TARGET LIST
