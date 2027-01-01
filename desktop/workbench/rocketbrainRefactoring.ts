import type { ICodeEditor, IContentWidget, IEditorMouseEvent } from '../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import type { IValidEditOperation } from '../../editor/common/model.js';
import { FoldingController } from '../../editor/contrib/folding/browser/folding.js';
import { MessageController } from '../../editor/contrib/message/browser/messageController.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IUndoRedoService } from '../../platform/undoRedo/common/undoRedo.js';
import { createGitTree, gitButton, gitChoice, gitDialog, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { destinationField } from './rocketbrainProjectDialogs.js';
import { endWithFocus, treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import { showSqlQuickEvaluate } from './rocketbrainDebugDialogs.js';
import type { SqlQuickAnswer } from './rocketbrainDebugDialogs.js';

// BEGIN ROCKETBRAIN REFACTORING
// Refactorings as IntelliJ IDEA 2026.3 shows them (docs/desktop-03200-refactoring-windows.md): the new name is written in the editor
// itself, with the options behind a small gear, and the same key once more opens the window. Both only ask; what is changed is made
// by the extension (src/java/refactoring-windows.js).

// ----- The name in the editor

export interface InplaceEdit { start: number; end: number; text: string }
// Written into the text while it is on. Both places are those of the changed text.
// again: the change has to be made anew with it. off: there, but not available.
export interface InplaceOption { id: string; label: string; on?: boolean; off?: boolean; again?: boolean; start?: number; end?: number; text?: string }
export interface InplaceRequest {
	uri: string;
	// The version of the text that the places belong to. A letter that was typed since then has moved them.
	version?: number;
	// The last step of undo wrote what only this change needs, so both are one step.
	isJoined?: boolean;
	// Which refactoring it is. window: the same key once more asks for its window; without one it opens the options.
	kind?: string; window?: boolean;
	// The caret stays where it stands in the name, and nothing is selected.
	keepsCaret?: boolean;
	// What is done to the text first, then the places of the name in the changed text. primary: the one that is written in.
	edits: InplaceEdit[]; names: [number, number][]; primary: number;
	// Where the caret stands afterwards: the place of the name with this number, or none to stay at the end of the name.
	caret?: number;
	// The name stays selected instead, as Table alias of DataGrip leaves it.
	isSelected?: boolean;
	choices?: string[]; marks?: [number, number][];
	// A declaration that is shown above the name, as it reads now.
	balloon?: [number, number];
	options?: InplaceOption[]; hint?: string; link?: { label: string; key?: string };
	// What stands behind the name: the gear of the options, the two signs of Rename, the comment sign alone (Table alias of DataGrip), or a word.
	sign?: 'gear' | 'rename' | 'comments' | 'delegate';
	// Escape keeps the name as it stands, as Table alias of DataGrip did, instead of taking the change back.
	keep?: boolean;
	// The change itself is made afterwards, so the text goes back to what it was (Rename).
	back?: boolean;
}
export interface InplaceAnswer { action: 'done' | 'cancel' | 'more' | 'option'; name: string; options: string[]; changed?: string }

const inplaceName = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*$/u;

// One change after another as a single one. The second names places of the text between them.
export function composeInplace(text: string, first: readonly InplaceEdit[], second: readonly InplaceEdit[]): InplaceEdit[] {
	type Piece = { text: string; from?: number };
	let pieces: Piece[] = [], at = 0;
	for (const edit of [...first].sort((a, b) => a.start - b.start)) {
		if (edit.start > at) pieces.push({ text: text.slice(at, edit.start), from: at });
		if (edit.text) pieces.push({ text: edit.text });
		at = edit.end;
	}
	if (at < text.length) pieces.push({ text: text.slice(at), from: at });
	for (const edit of [...second].sort((a, b) => b.start - a.start || b.end - a.end)) {
		const next: Piece[] = []; let place = 0, put = false;
		for (const piece of pieces) {
			const end = place + piece.text.length, before = Math.max(0, Math.min(piece.text.length, edit.start - place)), after = Math.max(0, Math.min(piece.text.length, edit.end - place));
			if (before > 0) next.push({ ...piece, text: piece.text.slice(0, before) });
			if (!put && end >= edit.start) { if (edit.text) next.push({ text: edit.text }); put = true; }
			if (after < piece.text.length) next.push({ text: piece.text.slice(after), ...piece.from === undefined ? {} : { from: piece.from + after } });
			place = end;
		}
		if (!put && edit.text) next.push({ text: edit.text });
		pieces = next;
	}
	const edits: InplaceEdit[] = []; let before = 0, fresh = '';
	const close = (start: number) => { if (fresh || start > before) edits.push({ start: before, end: start, text: fresh }); fresh = ''; };
	for (const piece of pieces) { if (piece.from === undefined) { fresh += piece.text; continue; } close(piece.from); before = piece.from + piece.text.length; }
	close(text.length);
	return edits.filter(edit => edit.text !== text.slice(edit.start, edit.end));
}

/** A place in a text, as the editor names it. */
interface InplaceSpot { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
const inplaceSigns = { gear: '  ', rename: '  //  ≡ ', comments: '  // ', delegate: ' Delegate ' } as const;

export interface InplaceSession { answer: Promise<InplaceAnswer>; readonly kind?: string; again(): void; accept(): void; cancel(): void }
/** Writes the change into the editor and lets the name be typed there. Every place of the name follows. */
export function startInplace(editor: ICodeEditor, request: InplaceRequest, root: HTMLElement): InplaceSession {
	const model = editor.getModel()!, document = root.ownerDocument, view = document.defaultView!, text = model.getValue(), version = model.getAlternativeVersionId(), selections = editor.getSelections() ?? [], scroll = { top: editor.getScrollTop(), left: editor.getScrollLeft() };
	const range = (start: number, end: number) => { const from = model.getPositionAt(start), to = model.getPositionAt(end); return { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column }; };
	const drops: { dispose(): void }[] = [], first = request.names[request.primary];
	let settle!: (answer: InplaceAnswer) => void, finished = false, own = 0, timer: ReturnType<typeof setTimeout> | undefined;
	const answer = new Promise<InplaceAnswer>(resolve => { settle = resolve; });
	// What is shown goes back with Undo. As long as the editor could do it again, it opens no step before it, so it forgets it then: what is
	// written next belongs to the step before.
	const steps = request.isJoined ? editor.invokeWithinContext((accessor: ServicesAccessor) => accessor.get(IUndoRedoService)) : undefined, before = steps?.createSnapshot(model.uri);
	const forget = () => { if (steps && before && model.getAlternativeVersionId() === version) steps.restoreSnapshot(before); };
	const write = (edits: { range: ReturnType<typeof range>; text: string }[]) => { if (!edits.length) return; own++; try { editor.executeEdits('rocketbrain.inplace', edits.map(edit => ({ ...edit, forceMoveMarkers: false }))); } finally { own--; } };

	// Completion and the marks of the editor would stand in the way of the name. What they were is copied: the editor writes a new value into the object of the old one.
	const raw = editor.getRawOptions?.() ?? {}, quiet = { quickSuggestions: false, suggestOnTriggerCharacters: false, wordBasedSuggestions: 'off', occurrencesHighlight: 'off', selectionHighlight: false, parameterHints: { enabled: false } } as const;
	const loud = Object.fromEntries(Object.keys(quiet).map(key => [key, structuredClone((raw as Record<string, unknown>)[key]) ?? (key === 'parameterHints' ? { enabled: true } : key === 'occurrencesHighlight' ? 'singleFile' : key === 'wordBasedSuggestions' ? 'matchingDocuments' : true)]));
	editor.updateOptions(quiet as Parameters<ICodeEditor['updateOptions']>[0]); drops.push({ dispose: () => editor.updateOptions(loud as Parameters<ICodeEditor['updateOptions']>[0]) });

	editor.pushUndoStop(); write(request.edits.map(edit => ({ range: range(edit.start, edit.end), text: edit.text })));
	// 0: what is typed at either end belongs to the place. 1: it doesn't.
	const mark = (description: string, className: string, stickiness: 0 | 1, more = {}) => ({ description, className, stickiness, ...more });
	const places = editor.createDecorationsCollection(request.names.map(([start, end], index) => ({ range: range(start, end), options: index === request.primary
		? mark('rocketbrain-inplace', 'rb-inplace-name', 0, request.sign ? { showIfCollapsed: true, after: { content: inplaceSigns[request.sign], inlineClassName: `rb-inplace-sign rb-inplace-${request.sign}`, inlineClassNameAffectsLetterSpacing: true, attachedData: 'rocketbrain-inplace', cursorStops: 3 } } : { showIfCollapsed: true })
		: mark('rocketbrain-inplace-other', 'rb-inplace-other', 0) })) as Parameters<ICodeEditor['createDecorationsCollection']>[0]);
	const others = editor.createDecorationsCollection([...(request.marks ?? []).map(([start, end]) => ({ range: range(start, end), options: mark('rocketbrain-inplace-new', 'rb-inplace-new', 1) })),
		...request.balloon ? [{ range: range(...request.balloon), options: mark('rocketbrain-inplace-declaration', '', 1) }] : []] as Parameters<ICodeEditor['createDecorationsCollection']>[0]);
	drops.push({ dispose: () => { places.clear(); others.clear(); } });
	const at = (index: number) => places.getRange(index), primary = () => at(request.primary), name = () => { const place = primary(); return place ? model.getValueInRange(place) : ''; };
	const place = primary(), caret = editor.getPosition(); if (place) { if (!request.keepsCaret || !caret) editor.setSelection(place); else editor.setPosition(caret); editor.revealRangeInCenterIfOutsideViewport?.(place); }

	// ----- Options that are words in the text
	const options = (request.options ?? []).map(option => ({ ...option, on: false, was: '', marks: undefined as ReturnType<ICodeEditor['createDecorationsCollection']> | undefined }));
	for (const option of options) if (option.start !== undefined && option.end !== undefined) option.marks = editor.createDecorationsCollection([{ range: range(option.start, option.end), options: { description: 'rocketbrain-inplace-option', stickiness: 1 } }]);
	const turn = (option: typeof options[number], on: boolean) => {
		if (option.off || option.on === on) return;
		option.on = on;
		const spot = option.marks?.getRange(0); if (!spot) return;
		const before = model.getValueInRange(spot), next = on ? option.text ?? '' : option.was, start = model.getOffsetAt({ lineNumber: spot.startLineNumber, column: spot.startColumn });
		if (on) option.was = before;
		write([{ range: spot, text: next }]); option.marks!.set([{ range: range(start, start + next.length), options: { description: 'rocketbrain-inplace-option', stickiness: 1 } }]);
		draw();
	};
	drops.push({ dispose: () => { for (const option of options) option.marks?.clear(); } });

	// ----- What stands around the name
	const widgets: { widget: IContentWidget; node: HTMLElement }[] = [];
	const put = (id: string, node: HTMLElement, position: () => { lineNumber: number; column: number } | undefined, preference: (0 | 1 | 2)[]) => {
		// Keys and clicks of the small windows are theirs.
		node.addEventListener('mousedown', event => event.stopPropagation());
		const widget: IContentWidget = { allowEditorOverflow: true, suppressMouseDown: true, getId: () => `rocketbrain.inplace.${id}`, getDomNode: () => node, getPosition: () => { const where = position(); return where ? { position: where, preference } as ReturnType<IContentWidget['getPosition']> : null; } };
		editor.addContentWidget(widget); const item = { widget, node }; widgets.push(item); return item;
	};
	const drop = (item: typeof widgets[number] | undefined) => { const index = item ? widgets.indexOf(item) : -1; if (index >= 0) { widgets.splice(index, 1); editor.removeContentWidget(item!.widget); } };
	const startOf = () => { const now = primary(); return now ? { lineNumber: now.startLineNumber, column: now.startColumn } : undefined; };

	const list = gitPart(document, 'div', 'rb-inplace-list'), rows = gitPart(document, 'div', 'rb-inplace-rows'); let chosen = -1, typed = false, held: (InplaceSpot | null)[] = [];
	rows.setAttribute('role', 'listbox'); rows.setAttribute('aria-label', 'Names'); list.append(rows);
	if (request.hint) { const foot = gitPart(document, 'div', 'rb-inplace-hint'), more = gitPart(document, 'span', 'codicon codicon-kebab-vertical'); more.setAttribute('aria-hidden', 'true'); foot.append(gitPart(document, 'span', '', request.hint), more); list.append(foot); }
	const shown = () => { const now = name(); return (request.choices ?? []).filter(choice => !typed || choice.toLowerCase().startsWith(now.toLowerCase())); };
	const write1 = (value: string) => { const now = primary(); if (!now) return; write([{ range: now, text: value }]); follow(); const next = primary(); if (next) editor.setPosition({ lineNumber: next.endLineNumber, column: next.endColumn }); };
	function draw(): void {
		held = request.names.map((_, index) => at(index)); const all = shown(); if (chosen >= all.length) chosen = all.length - 1;
		rows.replaceChildren(...all.map((choice, index) => { const row = gitPart(document, 'div', `rb-inplace-row${index === chosen ? ' rb-selected' : ''}`, choice); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === chosen)); row.addEventListener('click', () => { chosen = index; write1(choice); draw(); editor.focus(); }); return row; }));
		list.hidden = !all.length && !request.hint; if (words) words.textContent = balloonText();
		for (const item of widgets) editor.layoutContentWidget(item.widget);
	}
	const balloonText = () => { const spot = others.getRange(others.length - 1); return spot ? model.getValueInRange(spot).replace(/\s+/gu, ' ').trim() : ''; };
	const words = request.balloon ? gitPart(document, 'div', 'rb-inplace-code') : undefined;
	if (words) {
		const balloon = gitPart(document, 'div', 'rb-inplace-balloon'); balloon.append(words);
		for (const option of options) balloon.append(checkOf(option));
		put('balloon', balloon, startOf, [1, 2]);
	}
	put('list', list, startOf, [2, 1]);

	let panel: typeof widgets[number] | undefined;
	function checkOf(option: typeof options[number]): HTMLElement {
		const { row, input } = gitChoice(document, 'checkbox', option.label, option.on); input.disabled = option.off === true;
		input.addEventListener('change', () => { if (option.again) void finish('option', option.id); else turn(option, input.checked); });
		return row;
	}
	const closePanel = (focus = true) => { drop(panel); panel = undefined; if (focus) editor.focus(); };
	const openPanel = () => {
		if (finished || request.balloon) return;
		// The chip is an option of its own.
		if (request.sign === 'delegate') { const [only] = options; if (only && !only.off) void finish('option', only.id); return; }
		if (!options.length && !request.link) return; if (panel) { closePanel(); return; }
		const box = gitPart(document, 'div', 'rb-inplace-options'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Options'); box.append(...options.map(checkOf));
		if (request.link) { const line = gitPart(document, 'div', 'rb-inplace-more'), link = gitPart(document, 'button', 'rb-link-button', request.link.label); link.type = 'button'; link.addEventListener('click', () => void finish('more')); line.append(link, ...request.link.key ? [gitPart(document, 'span', 'rb-inplace-key', request.link.key)] : []); box.append(line); }
		box.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); else if (event.key === 'Enter' && !(event.target as HTMLElement).matches('button')) void finish('done'); else { event.stopPropagation(); return; } event.preventDefault(); event.stopPropagation(); });
		const end = () => { const now = primary(); return now ? { lineNumber: now.endLineNumber, column: now.endColumn } : undefined; };
		panel = put('options', box, end, [2, 1]); view.setTimeout(() => box.querySelector<HTMLElement>('input:not(:disabled), button')?.focus());
	};

	// ----- Typing
	function follow(): void {
		if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
		const now = name(), edits = request.names.flatMap((_, index) => { const spot = index === request.primary ? undefined : at(index); return spot && model.getValueInRange(spot) !== now ? [{ range: spot, text: now }] : []; });
		write(edits);
	}
	// A change names its place in the text before it, so it is compared with the places of that time (held). Taking away a sign too many beside
	// the name goes on with it; what is typed over more than the name, as over the whole line, leaves nothing of it.
	const isBefore = (line: number, column: number, otherLine: number, otherColumn: number) => line < otherLine || line === otherLine && column < otherColumn;
	const meets = (change: InplaceSpot, spot: InplaceSpot | null) => !!spot && isBefore(change.startLineNumber, change.startColumn, spot.endLineNumber, spot.endColumn) && isBefore(spot.startLineNumber, spot.startColumn, change.endLineNumber, change.endColumn);
	const inside = (change: InplaceSpot, fresh: string) => { const spot = held[request.primary]; return !!spot && change.startLineNumber === spot.startLineNumber && change.endLineNumber === spot.endLineNumber && (fresh ? change.startColumn >= spot.startColumn && change.endColumn <= spot.endColumn : change.startColumn <= spot.endColumn && change.endColumn >= spot.startColumn); };
	// Rename is made by the extension, which looks for the old name: its places get that back once the editor is done with the change.
	const quit = (value: InplaceAnswer, isKept: (spot: InplaceSpot | null) => boolean) => {
		if (!request.back) { void leave(value, false); return; } finished = true; const left = held.map(isKept);
		setTimeout(() => { if (editor.getModel() === model) write(request.names.flatMap(([start, end], index) => { const spot = left[index] ? at(index) : null; return spot ? [{ range: spot, text: text.slice(start, end) }] : []; })); clear(); settle(value); }, 0);
	};
	drops.push(editor.onDidChangeModelContent(event => {
		if (own || finished) return;
		if (event.isFlush) { void leave({ action: 'cancel', name: '', options: [] }, false); return; }
		// The editor tells of the step before the text has the number of that time again.
		if (event.isUndoing || event.isRedoing) { draw(); void Promise.resolve().then(() => { if (finished || model.getAlternativeVersionId() !== version) return; forget(); void leave({ action: 'cancel', name: '', options: [] }, false); }); return; }
		typed = true; chosen = -1;
		// What is typed elsewhere ends it, with the name as it stands. A name that was typed over with more around it is no name.
		if (!event.changes.every(change => inside(change.range, change.text))) { const isKept = (spot: InplaceSpot | null) => !event.changes.some((change: { readonly range: InplaceSpot }) => meets(change.range, spot)); quit(isKept(held[request.primary]) ? { action: 'done', name: name(), options: on() } : { action: 'cancel', name: '', options: [] }, isKept); return; }
		draw(); if (timer !== undefined) clearTimeout(timer); timer = setTimeout(() => { timer = undefined; if (!finished) { follow(); draw(); } }, 0);
	}));
	drops.push(editor.onDidChangeModel(() => void leave({ action: 'done', name: name(), options: on() }, false)));
	drops.push(editor.onMouseDown((event: IEditorMouseEvent) => {
		const detail = (event.target as { detail?: { injectedText?: { options?: { attachedData?: unknown } } } }).detail;
		if (detail?.injectedText?.options?.attachedData === 'rocketbrain-inplace') { event.event.preventDefault(); if (request.sign !== 'rename' && request.sign !== 'comments') openPanel(); } else if (panel) closePanel(false);
	}));
	drops.push(editor.onKeyDown(event => {
		const { key, altKey, shiftKey, ctrlKey, metaKey, isComposing } = event.browserEvent, plain = !altKey && !ctrlKey && !metaKey; if (isComposing || finished) return;
		if ((key === 'Enter' || key === 'Tab') && plain && !shiftKey) void finish('done');
		else if (key === 'Escape' && plain) void finish(request.keep ? 'done' : 'cancel');
		else if ((key === 'ArrowDown' || key === 'ArrowUp') && plain && !shiftKey && shown().length) { const all = shown(); chosen = chosen < 0 ? key === 'ArrowDown' ? all[0] === name() && all.length > 1 ? 1 : 0 : all.length - 1 : (chosen + (key === 'ArrowDown' ? 1 : -1) + all.length) % all.length; const keep = typed; write1(all[chosen]); typed = keep; draw(); }
		else if (altKey && shiftKey && !ctrlKey && event.browserEvent.code === 'KeyO') openPanel();
		// Ctrl+A chooses the name. The whole text would be gone with the next letter.
		else if (ctrlKey && !altKey && !shiftKey && !metaKey && (/^[a-z]$/iu.test(key) ? key.toLowerCase() === 'a' : event.browserEvent.code === 'KeyA')) {
			const now = primary(), caret = editor.getPosition(); if (!now || !caret || caret.lineNumber !== now.startLineNumber || caret.column < now.startColumn || caret.column > now.endColumn) return; editor.setSelection(now);
		} else return;
		event.preventDefault(); event.stopPropagation();
	}));

	const on = () => options.filter(option => option.on).map(option => option.id);
	const rewind = async () => {
		own++; try {
			for (let step = 0; model.getAlternativeVersionId() !== version && model.canUndo() && step < 1000; step++) await model.undo();
			if (model.getValue() !== text) editor.executeEdits('rocketbrain.inplace', [{ range: model.getFullModelRange(), text }]);
			forget();
		} finally { own--; }
	};
	const clear = () => { finished = true; if (timer !== undefined) clearTimeout(timer); for (const item of [...widgets]) drop(item); panel = undefined; for (const item of drops.splice(0)) item.dispose(); };
	// The text stays as it is.
	const leave = async (value: InplaceAnswer, focus = true) => { if (finished) return; clear(); if (focus) editor.focus(); settle(value); };
	const finish = async (action: InplaceAnswer['action'], changed?: string) => {
		if (finished) return; follow();
		const now = name(), chosenOptions = options.filter(option => option.on), good = inplaceName.test(now), keeps = action === 'done' && good && !request.back;
		// The same change once more, now with the words that were chosen, so that one Undo takes all of it back.
		const second: InplaceEdit[] = [...request.names.map(([start, end]) => ({ start, end, text: now })), ...chosenOptions.filter(option => option.start !== undefined && !option.again).map(option => ({ start: option.start!, end: option.end!, text: option.text ?? '' }))];
		clear(); await rewind();
		if (keeps) {
			const edits = composeInplace(text, request.edits, second);
			if (request.isJoined) editor.popUndoStop(); else editor.pushUndoStop(); editor.executeEdits('rocketbrain.refactoring', edits.map(edit => ({ range: range(edit.start, edit.end), text: edit.text }))); editor.pushUndoStop();
			const to = request.names[request.caret ?? request.primary], moved = second.filter(edit => edit.start < to[0] || edit.start === to[0] && edit.end === to[0]).reduce((sum, edit) => sum + edit.text.length - (edit.end - edit.start), 0);
			const spot = model.getPositionAt(to[0] + moved + (request.caret === undefined ? now.length : 0)); if (request.isSelected) editor.setSelection(range(to[0] + moved, to[0] + moved + now.length)); else editor.setPosition(spot); editor.revealPositionInCenterIfOutsideViewport?.(spot);
		} else { if (selections.length) editor.setSelections(selections); editor.setScrollTop(scroll.top); editor.setScrollLeft(scroll.left); }
		if (action !== 'more') editor.focus();
		settle({ action: action === 'done' && !good ? 'cancel' : action, name: now, options: chosenOptions.map(option => option.id), ...changed ? { changed } : {} });
	};
	for (const [index, option] of options.entries()) if (request.options![index].on && !option.off) { if (option.again) option.on = true; else turn(option, true); }
	draw(); editor.focus(); void first;
	return { answer, kind: request.kind, again: () => { if (request.window) void finish('more'); else openPanel(); }, accept: () => void finish('done'), cancel: () => void finish('cancel') };
}

// ----- The window

// beside: what stands behind a choice in the same line, such as the field it is about. below: what belongs to it and stands under it.
export interface RefactorOption { id: string; label: string; icon?: string; off?: boolean; beside?: RefactorItem; below?: RefactorItem[] }
// A member of a class in a table of boxes. second: the box in the column behind it.
export interface RefactorMember { id: string; label: string; icon: string; visibility?: string; isStatic?: boolean; isOverriding?: boolean; on?: boolean; second?: boolean; secondOff?: boolean }
export interface RefactorAccessor extends RefactorMember { getter: string; setter: string; setterOff?: boolean }
// Members of one class in a tree. isMissing: a class that isn't abstract needs it. isOld: it shouldn't be used any more.
export interface RefactorTreeMember { id: string; label: string; icon: string; visibility?: string; isStatic?: boolean; isMissing?: boolean; isOld?: boolean }
export interface RefactorTreeGroup { id: string; label: string; icon: string; rows: RefactorTreeMember[] }
export type RefactorItem =
	// code: a name in the font of the code behind the text, tail: what follows it.
	| { kind: 'label'; text: string; strong?: boolean; width?: number; below?: string; code?: string; tail?: string }
	| { kind: 'field'; id: string; label?: string; value: string; code?: boolean; fixed?: boolean; off?: boolean; names?: string[]; more?: boolean; width?: number; beside?: number; packageRoot?: string; chooseClass?: boolean }
	| { kind: 'list'; id: string; label?: string; value: string; options: RefactorOption[]; off?: boolean; more?: boolean | string; width?: number; beside?: number }
	| { kind: 'check'; id: string; label: string; on?: boolean; off?: boolean; indent?: number; wide?: boolean }
	| { kind: 'radio'; id: string; label?: string; value: string; options: RefactorOption[]; row?: boolean; line?: boolean }
	// from: the field that searches in this list. Its arrows move the choice, and a double click in the list is OK.
	| { kind: 'choices'; id: string; label: string; value: string; options: RefactorOption[]; width?: number; height: number; from?: string }
	| { kind: 'line'; text: string }
	| { kind: 'row'; items: RefactorItem[]; gap?: number }
	| { kind: 'tabs'; tabs: { label: string; items: RefactorItem[] }[]; height: number }
	| { kind: 'parameters'; id: string; rows: RefactorParameter[] }
	| { kind: 'typeParameters'; id: string; label: string; rows: RefactorTypeParameter[]; height: number }
	| { kind: 'types'; id: string; label: string; rows: string[] }
	| { kind: 'slots'; id: string; rows: { from: number; type: string; types?: string[]; name: string; on: boolean; fixed?: boolean }[]; height: number }
	// sql: the words of SQL in their own color, else those of Java.
	| { kind: 'code'; id: string; height: number; sql?: boolean }
	// Parameters of a routine as DataGrip lists them: a box in each row, and in the chosen row its name to change and its type to read.
	| { kind: 'picks'; id: string; rows: { from: number; name: string; type: string; on: boolean }[]; height: number }
	| { kind: 'group'; title: string; items: RefactorItem[]; width?: number }
	// fill: as high as the window leaves room for, at least the height.
	| { kind: 'members'; id: string; rows: RefactorMember[]; second?: string; height: number; fill?: boolean }
	// Names that follow another one, with the part of the file in which each is declared.
	| { kind: 'renames'; id: string; head: string; rows: RefactorRename[]; height: number }
	// A line with a button that the check shows when there is something to say. The button asks the check with its id as "pressed".
	| { kind: 'notice'; id: string; button: string }
	| { kind: 'accessors'; id: string; rows: RefactorAccessor[]; height: number }
	// many: several rows can be chosen. classes: whether their rows can be hidden. missing: whether what has to be written can be hidden. empty: OK without a chosen row.
	| { kind: 'tree'; id: string; label: string; groups: RefactorTreeGroup[]; chosen: string[]; many?: boolean; classes?: boolean; missing?: boolean; empty?: boolean };
// word: what it is, as "class" or "parameter". first: the number of the first line of the text, in which the name stands from start to end.
export interface RefactorRename { id: string; word: string; name: string; next: string; file: string; first: number; text: string; start: number; end: number }
export interface RefactorParameter { from: number; type: string; name: string; value?: string }
// from: which of the class's parameters it was, or -1 for a new one. value: what the code that uses the class gets for a new one.
export interface RefactorTypeParameter { from: number; name: string; bound: string; value?: string }
export interface RefactorWindowRequest { title: string; width: number; items: RefactorItem[]; ok?: string; preview?: boolean | string; previewOff?: boolean; focus?: string; foot?: { id: string; label: string; on?: boolean }; check?: string; token?: string;
	// feet: boxes under each other at the left of the buttons. none: a button that takes back the choice and goes on. back: a button for the page before.
	height?: number; help?: boolean; feet?: { id: string; label: string; on?: boolean; off?: boolean }[]; none?: boolean; back?: boolean }
export interface RefactorWindowAnswer { action: 'refactor' | 'preview' | 'back'; values: Record<string, unknown> }
// What the extension says about the values: the text of the preview, what is missing, and what can't be chosen now.
// signs: members that don't fit what is chosen, and why. rows: other members for a table; those that were chosen stay it. set: other texts for fields.
// notices: what the lines with a button say; isBusy: the button did its work and isn't done yet, hasButton: false without it.
// options: other rows for a list of which one is chosen; the choice stays when its row is still there. again: ask once more after so many ms.
export interface RefactorWindowState { code?: string; error?: string; block?: boolean; off?: string[]; signs?: Record<string, { sign: 'error' | 'warning'; note: string }>; rows?: Record<string, RefactorMember[]>; options?: Record<string, RefactorOption[]>; again?: number; set?: Record<string, string>; notices?: Record<string, { text: string; isBusy?: boolean; hasButton?: boolean }> }
export interface RefactorWindowHost { readonly root: HTMLElement; closeDialog: (() => void) | undefined; focusBack?(previous: HTMLElement | null): void; run(command: string, ...args: unknown[]): Promise<unknown> }

export const javaWords: ReadonlySet<string> = new Set('abstract boolean byte char class default double enum extends final float implements import int interface long native new null package private protected public record return sealed short static strictfp super synchronized this throw throws transient var void volatile while true false'.split(' '));
// The words of a routine's signature and the types MySQL gives values, in either case.
export const sqlWords: ReadonlySet<string> = new Set('create function procedure returns return begin end int integer tinyint smallint mediumint bigint decimal numeric float double real bit char varchar binary varbinary text blob json date time datetime timestamp year'.split(' '));
/** The words of Java, or of SQL, in their own color. */
export function refactorCode(document: Document, text: string, words: ReadonlySet<string> = javaWords): (HTMLElement | Text)[] {
	const isWord = (part: string) => words === sqlWords ? words.has(part.toLowerCase()) : words.has(part);
	return text.split(/([\p{L}_$][\p{L}\p{N}_$]*)/u).filter(Boolean).map(part => isWord(part) ? gitPart(document, 'span', 'rb-sql-preview-keyword', part) : document.createTextNode(part));
}
export function validRefactorWindow(request: RefactorWindowRequest | undefined): request is RefactorWindowRequest {
	return !!request && typeof request.title === 'string' && Number.isFinite(request.width) && Array.isArray(request.items) && request.items.length > 0 && request.items.length < 60;
}

export function showRefactorWindow(outer: RefactorWindowHost, request: RefactorWindowRequest): Promise<RefactorWindowAnswer | undefined> {
	if (outer.closeDialog) return Promise.resolve(undefined);
	const host: GitDialogHost = { root: outer.root, get closeDialog() { return outer.closeDialog; }, set closeDialog(value) { outer.closeDialog = value; }, focusBack: outer.focusBack, menu: () => undefined, pickFile: () => Promise.resolve(undefined), pickFolder: () => Promise.resolve(undefined) };
	const document = outer.root.ownerDocument, view = document.defaultView!;
	return gitDialog<RefactorWindowAnswer>(host, { title: request.title, width: request.width, height: request.height, ok: request.ok ?? 'Refactor', help: request.help !== false }, (body, frame) => {
		const read = new Map<string, () => unknown>(), off = new Map<string, (value: boolean) => void>(), focus = new Map<string, HTMLElement>(), codes: { element: HTMLElement; words: ReadonlySet<string> }[] = [], signs = new Map<string, HTMLElement>(), refill = new Map<string, (rows: RefactorMember[]) => void>(), relist = new Map<string, (options: RefactorOption[]) => void>(), write = new Map<string, (value: string) => void>(), notices = new Map<string, (notice: { text: string; isBusy?: boolean; hasButton?: boolean } | undefined) => void>();
		const isPreviewOff = request.preview === 'off' || request.previewOff === true;
		let preview: HTMLButtonElement | undefined, isBlocked = false, isUnchosen = false, unchoose = () => { }, asked = 0, waiting: ReturnType<typeof setTimeout> | undefined, later: ReturnType<typeof setTimeout> | undefined;
		const values = () => Object.fromEntries([...read].map(([id, value]) => [id, value()]));
		const tell = (state: RefactorWindowState | undefined) => {
			if (state?.code !== undefined) for (const { element, words } of codes) element.replaceChildren(...refactorCode(document, state.code, words));
			frame.say(state?.error || undefined); isBlocked = state?.block === true; frame.accept.disabled = isBlocked || isUnchosen; if (preview) preview.disabled = isPreviewOff || state?.block === true;
			for (const [id, rows] of Object.entries(state?.rows ?? {})) refill.get(id)?.(rows);
			for (const [id, options] of Object.entries(state?.options ?? {})) relist.get(id)?.(options);
			for (const [id, value] of Object.entries(state?.set ?? {})) write.get(id)?.(value);
			for (const [id, set] of notices) set(state?.notices?.[id]);
			for (const [id, set] of off) set(state?.off?.includes(id) === true);
			for (const [id, mark] of signs) { const { sign, note = '' } = state?.signs?.[id] ?? {}; mark.className = `rb-rf-sign${sign ? ` codicon codicon-${sign === 'error' ? 'error' : 'warning'} rb-rf-${sign}` : ''}`; mark.title = note; if (sign) mark.setAttribute('aria-label', note); else mark.removeAttribute('aria-label'); }
		};
		const ask = async () => { waiting = undefined; clearTimeout(later); if (!request.check) return; const number = ++asked, state = await outer.run(request.check, request.token, values()).catch(() => undefined) as RefactorWindowState | undefined; if (number !== asked || !body.isConnected) return; tell(state); if (state?.again) later = view.setTimeout(() => { if (body.isConnected && waiting === undefined) void ask(); }, state.again) as unknown as ReturnType<typeof setTimeout>; };
		// One question for all that changes at once.
		const changed = () => { if (waiting === undefined) waiting = view.setTimeout(() => void ask(), 0) as unknown as ReturnType<typeof setTimeout>; };
		const width = (element: HTMLElement, value: number | undefined) => { if (value) { element.style.width = `${value}px`; element.style.flex = `0 0 ${value}px`; } return element; };
		const more = (control: HTMLElement, label: boolean | string = true) => { const isNamed = typeof label === 'string', box = gitPart(document, 'div', 'rb-pd-browse'), button = gitPart(document, 'button', `rb-dialog-button${isNamed ? '' : ' rb-pd-more'}`, isNamed ? label : '…'); button.type = 'button'; button.disabled = true; if (!isNamed) button.setAttribute('aria-label', 'Browse'); box.append(control, button); return box; };
		const named = (label: string | undefined, control: HTMLElement, beside: number | undefined) => {
			if (!label) return control;
			const box = gitPart(document, 'label', beside ? 'rb-rf-beside' : 'rb-rf-field'), caption = gitPart(document, 'span', 'rb-rf-caption', label); if (beside) width(caption, beside); box.append(caption, control); return box;
		};
		const listOf = (options: readonly RefactorOption[], value: string, label: string) => { const select = gitPart(document, 'select', 'rb-dialog-input'); select.setAttribute('aria-label', label); select.append(...options.map(option => { const item = gitPart(document, 'option', '', option.label); item.value = option.id; item.disabled = option.off === true; return item; })); select.value = value; select.addEventListener('change', changed); return select; };
		const textOf = (value: string, label: string, code = false) => { const input = gitPart(document, 'input', `rb-dialog-input${code ? ' rb-rf-mono' : ''}`); input.type = 'text'; input.spellcheck = false; input.value = value; input.setAttribute('aria-label', label); input.addEventListener('input', changed); return input; };
		const tools = (buttons: [string, string, string, () => void][]) => {
			const bar = gitPart(document, 'div', 'rb-rf-tools'), made = buttons.map(([icon, label, key, run]) => { const button = gitButton(document, icon, key ? `${label} ${key}` : label, () => run()); button.setAttribute('aria-label', label); return button; });
			bar.append(...made); return { bar, made };
		};

		// Parameters of a method: text until a row is chosen, then its type and its name.
		const parameters = (item: Extract<RefactorItem, { kind: 'parameters' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-list'), rows = item.rows.map(row => ({ ...row })), list = gitPart(document, 'div', 'rb-rf-rows'); let current = -1, next = 0;
			list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Parameters');
			const select = (index: number, field: 'type' | 'name' = 'name') => { current = Math.max(-1, Math.min(rows.length - 1, index)); show(); list.querySelector<HTMLInputElement>(`.rb-rf-open input[data-part="${field}"]`)?.select(); if (current < 0) list.focus(); else list.querySelector('.rb-rf-open')?.scrollIntoView?.({ block: 'nearest' }); };
			const add = () => { let name = 'param'; while (rows.some(row => row.name === name)) name = `param${++next}`; rows.splice(current < 0 ? rows.length : current + 1, 0, { from: -1, type: '', name, value: '' }); changed(); select(current < 0 ? rows.length - 1 : current + 1, 'type'); };
			const remove = () => { if (current < 0) return; rows.splice(current, 1); changed(); select(Math.min(current, rows.length - 1)); };
			const move = (step: number) => { const to = current + step; if (current < 0 || to < 0 || to >= rows.length) return; const [row] = rows.splice(current, 1); rows.splice(to, 0, row); changed(); select(to); };
			const { bar, made } = tools([['add', 'Add', 'Alt+Insert', add], ['remove', 'Remove', 'Alt+Delete', remove], ['arrow-up', 'Up', 'Alt+Up', () => move(-1)], ['arrow-down', 'Down', 'Alt+Down', () => move(1)]]);
			const spread = gitPart(document, 'button', 'rb-rf-spread', 'Propagate Parameters…'); spread.type = 'button'; spread.disabled = true; bar.append(spread);
			const show = () => {
				const wide = Math.max(0, ...rows.map(row => row.type.length)) + 1;
				made[1].disabled = current < 0; made[2].disabled = current <= 0; made[3].disabled = current < 0 || current === rows.length - 1;
				list.replaceChildren(...rows.map((row, index) => {
					const line = gitPart(document, 'div', `rb-rf-row${index === current ? ' rb-rf-open' : ''}`); line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(index === current));
					if (index !== current) { const type = gitPart(document, 'span', 'rb-rf-type'); type.style.width = `${wide}ch`; type.append(...refactorCode(document, row.type)); line.append(type, gitPart(document, 'span', '', row.name)); line.addEventListener('mousedown', event => { event.preventDefault(); select(index); }); return line; }
					const part = (label: string, key: 'type' | 'name' | 'value') => { const input = textOf(row[key] ?? '', label, true); input.dataset.part = key; input.addEventListener('input', () => { row[key] = input.value; }); return named(label, input, undefined); };
					const any = gitChoice(document, 'checkbox', 'Use Any Var', false); any.input.disabled = true; any.row.title = 'Put a variable of this type into the calls';
					line.append(part('Type:', 'type'), part('Name:', 'name'), ...row.from < 0 ? [part('Default value:', 'value'), any.row] : []); return line;
				}));
			};
			box.addEventListener('keydown', event => {
				const keys: Record<string, () => void> = { 'alt+Insert': add, 'alt+Delete': remove, 'alt+ArrowUp': () => move(-1), 'alt+ArrowDown': () => move(1), ArrowUp: () => select(Math.max(0, current - 1)), ArrowDown: () => select(current + 1) };
				const run = event.ctrlKey || event.shiftKey ? undefined : keys[(event.altKey ? 'alt+' : '') + event.key]; if (!run) return; event.preventDefault(); event.stopPropagation(); run();
			});
			box.append(bar, list); show(); read.set(item.id, () => rows.map(row => ({ ...row, type: row.type.trim(), name: row.name.trim() }))); focus.set(item.id, list); return box;
		};
		// Type parameters of a class in a table. The column of default values is only there for a new row, as only that one has some.
		const typeParameters = (item: Extract<RefactorItem, { kind: 'typeParameters' }>) => {
			type Part = 'name' | 'bound' | 'value';
			const part = gitPart(document, 'div', 'rb-rf-generics'), box = gitPart(document, 'div', 'rb-rf-list'), view = gitPart(document, 'div', 'rb-rf-grid'), rows = item.rows.map(row => ({ ...row })); let current = rows.length ? 0 : -1, column: Part = 'name';
			const parts: [Part, string, number, number][] = [['name', 'Name', 159, 70], ['bound', 'Extends', 281, 181], ['value', 'Default Value', 0, 189]];
			view.setAttribute('role', 'group'); view.setAttribute('aria-label', item.label.replace(/:$/u, '')); box.style.height = `${item.height}px`;
			const choose = (index: number) => { current = Math.max(-1, Math.min(rows.length - 1, index)); press(); const inputs = [...view.querySelectorAll<HTMLInputElement>('tr.rb-selected input')], input = inputs.find(input => input.dataset.part === column) ?? inputs[0]; if (input) { input.focus(); input.select(); } else view.focus(); };
			const change = (index: number) => { changed(); show(); choose(index); };
			const add = () => { rows.push({ from: -1, name: '', bound: '', value: '' }); column = 'name'; change(rows.length - 1); };
			const remove = () => { if (current < 0) return; rows.splice(current, 1); change(Math.min(current, rows.length - 1)); };
			const move = (step: number) => { const to = current + step; if (current < 0 || to < 0 || to >= rows.length) return; const [row] = rows.splice(current, 1); rows.splice(to, 0, row); change(to); };
			const { bar, made } = tools([['add', 'Add', 'Alt+Insert', add], ['remove', 'Remove', 'Alt+Delete', remove], ['arrow-up', 'Up', 'Alt+Up', () => move(-1)], ['arrow-down', 'Down', 'Alt+Down', () => move(1)]]);
			const press = () => { made[1].disabled = current < 0; made[2].disabled = current <= 0; made[3].disabled = current < 0 || current === rows.length - 1; view.querySelectorAll('tbody > tr').forEach((row, index) => row.classList.toggle('rb-selected', index === current)); };
			const show = () => {
				const isFresh = rows.some(row => row.from < 0), shown = parts.filter(([key]) => key !== 'value' || isFresh), table = gitPart(document, 'table', 'rb-rf-table'), columns = gitPart(document, 'colgroup'), head = gitPart(document, 'thead'), inner = gitPart(document, 'tbody'), line = gitPart(document, 'tr');
				for (const [, label, wide, narrow] of shown) { const col = gitPart(document, 'col'); col.style.width = `${isFresh ? narrow : wide}px`; columns.append(col); const cell = gitPart(document, 'th', '', label); cell.scope = 'col'; line.append(cell); }
				inner.append(...rows.map((row, index) => {
					const tr = gitPart(document, 'tr');
					for (const [key, label] of shown) { const cell = gitPart(document, 'td'); tr.append(cell); if (key === 'value' && row.from >= 0) continue; const input = textOf(row[key] ?? '', label, true); input.dataset.part = key; input.addEventListener('input', () => { row[key] = input.value; }); input.addEventListener('focus', () => { column = key; }); cell.append(input); }
					tr.addEventListener('focusin', () => { if (current !== index) { current = index; press(); } }); tr.addEventListener('mousedown', () => { current = index; press(); }); return tr;
				}));
				head.append(line); table.append(columns, head, inner); view.replaceChildren(table, ...rows.length ? [] : [gitPart(document, 'div', 'rb-rf-nothing', 'Nothing to show')]); view.tabIndex = rows.length ? -1 : 0; press();
			};
			box.addEventListener('keydown', event => {
				const keys: Record<string, () => void> = { 'alt+Insert': add, 'alt+Delete': remove, 'alt+ArrowUp': () => move(-1), 'alt+ArrowDown': () => move(1), ArrowUp: () => choose(Math.max(0, current - 1)), ArrowDown: () => choose(current + 1) };
				const run = event.ctrlKey || event.shiftKey || event.metaKey ? undefined : keys[(event.altKey ? 'alt+' : '') + event.key]; if (!run) return; event.preventDefault(); event.stopPropagation(); run();
			});
			box.append(bar, view); part.append(gitPart(document, 'div', 'rb-rf-caption', item.label), box); show(); read.set(item.id, () => rows.map(row => ({ ...row, name: row.name.trim(), bound: row.bound.trim(), ...row.from < 0 ? { value: (row.value ?? '').trim() } : {} }))); focus.set(item.id, view.querySelector('input') ?? view); return part;
		};
		// Parameters of a routine: a box in each row; the chosen row also shows the name, which can be changed, and the type, which can't.
		// Up and Down move the chosen row. An empty list says so.
		const picks = (item: Extract<RefactorItem, { kind: 'picks' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-list rb-rf-picks'), rows = item.rows.map(row => ({ ...row })), list = gitPart(document, 'div', 'rb-rf-rows'); let current = -1;
			box.style.height = `${item.height}px`; box.style.flex = 'none'; list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Parameters');
			const select = (index: number) => {
				current = Math.max(-1, Math.min(rows.length - 1, index)); show();
				const name = list.querySelector<HTMLInputElement>('.rb-rf-open input[data-part="name"]'); if (name) name.focus(); else list.focus(); list.querySelector('.rb-rf-open')?.scrollIntoView?.({ block: 'nearest' });
			};
			const move = (step: number) => { const to = current + step; if (current < 0 || to < 0 || to >= rows.length) return; const [row] = rows.splice(current, 1); rows.splice(to, 0, row); changed(); select(to); };
			const { bar, made } = tools([['arrow-up', 'Up', 'Alt+Up', () => move(-1)], ['arrow-down', 'Down', 'Alt+Down', () => move(1)]]);
			const show = () => {
				made[0].disabled = current <= 0; made[1].disabled = current < 0 || current === rows.length - 1;
				if (!rows.length) { list.replaceChildren(gitPart(document, 'div', 'rb-rf-nothing', 'Nothing to show')); return; }
				list.replaceChildren(...rows.map((row, index) => {
					const line = gitPart(document, 'div', `rb-rf-row rb-rf-pick${index === current ? ' rb-rf-open' : ''}`), tick = gitPart(document, 'input');
					line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(index === current));
					tick.type = 'checkbox'; tick.checked = row.on; tick.setAttribute('aria-label', row.name); tick.addEventListener('change', () => { row.on = tick.checked; changed(); }); line.append(tick);
					line.addEventListener('mousedown', event => { if (event.target === tick || index === current) return; event.preventDefault(); select(index); });
					if (index !== current) return line;
					const name = textOf(row.name, 'Name:', true), type = textOf(row.type, 'Type:', true); name.dataset.part = 'name'; name.addEventListener('input', () => { row.name = name.value; }); type.readOnly = true;
					line.append(named('Name:', name, undefined), width(named('Type:', type, undefined), 150)); return line;
				}));
			};
			box.addEventListener('keydown', event => {
				const keys: Record<string, () => void> = { 'alt+ArrowUp': () => move(-1), 'alt+ArrowDown': () => move(1), ArrowUp: () => select(Math.max(0, current - 1)), ArrowDown: () => select(current + 1) };
				const run = event.ctrlKey || event.shiftKey ? undefined : keys[(event.altKey ? 'alt+' : '') + event.key]; if (!run) return; event.preventDefault(); event.stopPropagation(); run();
			});
			box.append(bar, list); show(); read.set(item.id, () => rows.map(row => ({ from: row.from, name: row.name.trim(), on: row.on }))); focus.set(item.id, list); return box;
		};
		// Exceptions: one type in a line.
		const typesOf = (item: Extract<RefactorItem, { kind: 'types' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-list'), rows = [...item.rows], list = gitPart(document, 'div', 'rb-rf-rows'); let current = rows.length ? 0 : -1; list.tabIndex = 0;
			const select = (index: number) => { current = Math.max(-1, Math.min(rows.length - 1, index)); show(); list.querySelectorAll('input')[current]?.focus(); };
			const move = (step: number) => { const to = current + step; if (current < 0 || to < 0 || to >= rows.length) return; [rows[current], rows[to]] = [rows[to], rows[current]]; changed(); select(to); };
			const add = () => { rows.push(''); changed(); select(rows.length - 1); }, remove = () => { if (current < 0) return; rows.splice(current, 1); changed(); select(Math.min(current, rows.length - 1)); };
			const { bar, made } = tools([['add', 'Add', 'Alt+Insert', add], ['remove', 'Remove', 'Alt+Delete', remove], ['arrow-up', 'Up', 'Alt+Up', () => move(-1)], ['arrow-down', 'Down', 'Alt+Down', () => move(1)]]);
			const spread = gitPart(document, 'button', 'rb-rf-spread', 'Propagate Exceptions…'); spread.type = 'button'; spread.disabled = true; bar.append(spread);
			const press = () => { made[1].disabled = current < 0; made[2].disabled = current <= 0; made[3].disabled = current < 0 || current === rows.length - 1; };
			const show = () => { press(); list.replaceChildren(...rows.map((row, index) => { const input = textOf(row, item.label, true); input.addEventListener('input', () => { rows[index] = input.value; }); input.addEventListener('focus', () => { current = index; press(); }); return input; })); };
			box.addEventListener('keydown', event => { const keys: Record<string, () => void> = { Insert: add, Delete: remove, ArrowUp: () => move(-1), ArrowDown: () => move(1) }, run = event.altKey && !event.ctrlKey ? keys[event.key] : undefined; if (!run) return; event.preventDefault(); event.stopPropagation(); run(); });
			box.append(bar, gitPart(document, 'div', 'rb-rf-head', item.label), list); show(); read.set(item.id, () => rows.map(row => row.trim()).filter(Boolean)); return box;
		};
		// What is handed to a new method: which values, of what type and under what name.
		const slots = (item: Extract<RefactorItem, { kind: 'slots' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-list'), rows = item.rows.map(row => ({ ...row })), table = gitPart(document, 'table', 'rb-rf-table'), head = gitPart(document, 'thead'), inner = gitPart(document, 'tbody'), line = gitPart(document, 'tr'); let current = -1, isOff = false;
			line.append(gitPart(document, 'th'), gitPart(document, 'th', '', 'Type'), gitPart(document, 'th', '', 'Name')); head.append(line); table.append(head, inner); box.style.height = `${item.height}px`;
			const move = (step: number) => { const to = current + step; if (current < 0 || to < 0 || to >= rows.length) return; const [row] = rows.splice(current, 1); rows.splice(to, 0, row); current = to; changed(); show(); };
			const { bar, made } = tools([['arrow-up', 'Up', 'Alt+Up', () => move(-1)], ['arrow-down', 'Down', 'Alt+Down', () => move(1)]]);
			const press = () => { made[0].disabled = isOff || current <= 0; made[1].disabled = isOff || current < 0 || current === rows.length - 1; [...inner.rows].forEach((row, index) => row.classList.toggle('rb-selected', index === current)); };
			const show = () => {
				inner.replaceChildren(...rows.map((row, index) => {
					const tr = gitPart(document, 'tr'), cells = [gitPart(document, 'td'), gitPart(document, 'td'), gitPart(document, 'td')], take = gitPart(document, 'input', 'rb-dialog-choice-input'); take.type = 'checkbox'; take.checked = row.on; take.disabled = row.fixed === true; take.setAttribute('aria-label', `Pass ${row.name}`);
					take.addEventListener('change', () => { row.on = take.checked; changed(); }); cells[0].append(take);
					const type = listOf((row.types ?? [row.type]).map(id => ({ id, label: id })), row.type, 'Type'); type.addEventListener('change', () => { row.type = type.value; }); cells[1].append(type);
					const name = textOf(row.name, 'Name'); name.addEventListener('input', () => { row.name = name.value; }); cells[2].append(name);
					tr.addEventListener('focusin', () => { current = index; press(); }); tr.addEventListener('mousedown', () => { current = index; press(); }); tr.append(...cells); return tr;
				})); dim(); press();
			};
			const dim = () => { box.classList.toggle('rb-rf-off', isOff); inner.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((control, index) => { control.disabled = isOff || index % 3 === 0 && rows[Math.floor(index / 3)].fixed === true; }); };
			off.set(item.id, value => { if (value === isOff) return; isOff = value; if (isOff) current = -1; dim(); press(); });
			box.addEventListener('keydown', event => { if (isOff || !event.altKey || event.ctrlKey || event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return; event.preventDefault(); event.stopPropagation(); move(event.key === 'ArrowUp' ? -1 : 1); });
			box.append(bar, table); show(); read.set(item.id, () => rows.map(({ from, type, name, on }) => ({ from, type, name: name.trim(), on }))); return box;
		};
		// A list of which one row is chosen.
		const choices = (item: Extract<RefactorItem, { kind: 'choices' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-list rb-rf-choices'), list = gitPart(document, 'div', 'rb-rf-choice-rows'); let current = Math.max(0, item.options.findIndex(option => option.id === item.value)), options = item.options;
			list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', item.label); box.style.height = `${item.height}px`;
			const rowsOf = () => options.map((option, index) => { const row = gitPart(document, 'div', 'rb-rf-choice', option.label); if (option.icon) row.prepend(gitPart(document, 'span', `codicon codicon-${option.icon}`)); row.id = `rb-rf-choice-${item.id}-${index}`; row.title = option.label; row.setAttribute('role', 'option'); row.addEventListener('mousedown', () => choose(index)); if (item.from) row.addEventListener('dblclick', () => frame.accept.click()); return row; });
			let rows = rowsOf();
			const show = () => { rows.forEach((row, index) => { row.classList.toggle('rb-selected', index === current); row.setAttribute('aria-selected', String(index === current)); }); if (rows[current]) list.setAttribute('aria-activedescendant', rows[current].id); else list.removeAttribute('aria-activedescendant'); rows[current]?.scrollIntoView?.({ block: 'nearest' }); };
			const choose = (index: number) => { const next = Math.max(0, Math.min(rows.length - 1, index)); if (next === current) return; current = next; show(); changed(); };
			const move = (event: KeyboardEvent, isList: boolean) => { const to = ({ ArrowUp: current - 1, ArrowDown: current + 1, PageUp: current - 8, PageDown: current + 8, ...isList ? { Home: 0, End: rows.length - 1 } : {} } as Record<string, number>)[event.key]; if (to === undefined || event.ctrlKey || event.altKey || !rows.length) return; event.preventDefault(); event.stopPropagation(); choose(to); };
			list.addEventListener('keydown', event => move(event, true));
			// The keyboard stays in the field that searches, as in the search windows of the original.
			if (item.from) { list.tabIndex = -1; focus.get(item.from)?.addEventListener('keydown', event => move(event, false)); list.addEventListener('mousedown', event => event.preventDefault()); }
			relist.set(item.id, next => {
				if (next.length === options.length && next.every((option, index) => option.id === options[index].id && option.label === options[index].label)) return;
				const chosen = options[current]?.id; options = next; rows = rowsOf(); current = Math.max(0, options.findIndex(option => option.id === chosen)); list.replaceChildren(...rows); show();
			});
			list.append(...rows); box.append(list); show(); read.set(item.id, () => options[current]?.id); focus.set(item.id, list); return width(box, item.width);
		};
		// Members of a class: a box for each, its icons and its text, and for some tables a second box. Space turns the chosen rows.
		const members = (item: Extract<RefactorItem, { kind: 'members' | 'accessors' }>) => {
			const isFields = item.kind === 'accessors', box = gitPart(document, 'div', 'rb-rf-list rb-rf-members'), table = gitPart(document, 'table', 'rb-rf-table'), head = gitPart(document, 'thead'), inner = gitPart(document, 'tbody'), line = gitPart(document, 'tr');
			const second = item.kind === 'members' ? item.second : undefined, isFilled = item.kind === 'members' && item.fill === true; let current = -1, anchor = -1;
			line.append(gitPart(document, 'th'), gitPart(document, 'th', '', isFields ? 'Field' : 'Member'), ...isFields ? [gitPart(document, 'th', '', 'Getter'), gitPart(document, 'th', '', 'Setter')] : [], ...second ? [gitPart(document, 'th', 'rb-rf-second', second)] : []);
			head.append(line); table.append(head, inner); box.append(table); box.classList.toggle('rb-rf-filled', isFilled); box.style[isFilled ? 'minHeight' : 'height'] = `${item.height}px`; box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', isFields ? 'Fields' : 'Members');
			const lineOf = (row: RefactorMember, index: number) => {
				const tr = gitPart(document, 'tr'), boxOf = (label: string, on: boolean) => { const input = gitPart(document, 'input', 'rb-dialog-choice-input'); input.type = 'checkbox'; input.checked = on; input.tabIndex = -1; input.setAttribute('aria-label', label); return input; }, cell = (className: string, ...parts: HTMLElement[]) => { const td = gitPart(document, 'td', className); td.append(...parts); return td; };
				const take = boxOf(row.label, row.on === true), name = gitPart(document, 'span', 'rb-rf-member'), icon = gitPart(document, 'span', `codicon codicon-${row.icon}`); icon.setAttribute('aria-hidden', 'true'); name.append(icon);
				if (row.isStatic) icon.classList.add('rb-rf-static');
				if (row.visibility) { const mark = gitPart(document, 'span', `rb-rf-visibility codicon codicon-${({ private: 'lock', protected: 'key', public: 'unlock' } as Record<string, string>)[row.visibility] ?? 'circle-small-filled'}`); mark.title = row.visibility === 'package' ? 'package local' : row.visibility; mark.setAttribute('aria-label', mark.title); name.append(mark); }
				if (!isFields) { const over = gitPart(document, 'span', `rb-rf-over${row.isOverriding ? ' codicon codicon-arrow-small-up' : ''}`); if (row.isOverriding) over.title = 'Overrides a method'; name.append(over); }
				name.append(gitPart(document, 'span', 'rb-rf-words', row.label)); name.title = row.label;
				if (!isFields) { const sign = gitPart(document, 'span', 'rb-rf-sign'); signs.set(row.id, sign); name.append(sign); }
				const other = second !== undefined && row.second !== undefined ? boxOf(`${second}: ${row.label}`, row.second) : undefined, access = row as RefactorAccessor;
				const names = isFields ? [textOf(access.getter, `Getter of ${row.label}`), textOf(access.setter, `Setter of ${row.label}`)] : []; if (isFields && access.setterOff) names[1].value = '';
				tr.append(cell('', take), cell('rb-rf-name', name), ...names.map(input => cell('', input)), ...second ? [cell('rb-rf-second', ...other ? [other] : [])] : []); inner.append(tr);
				const press = () => { tr.classList.toggle('rb-rf-on', take.checked); if (other) other.disabled = row.secondOff === true || !take.checked; names.forEach((input, at) => { input.disabled = !take.checked || at === 1 && access.setterOff === true; }); };
				take.addEventListener('change', () => { press(); changed(); }); other?.addEventListener('change', changed); press();
				tr.addEventListener('mousedown', event => { if ((event.target as HTMLElement).matches('input[type="text"]')) return; select(index, event.shiftKey, true); if (!(event.target as HTMLElement).matches('input')) event.preventDefault(); box.focus({ preventScroll: true }); });
				return { row, take, other, names, tr, press };
			};
			let made = item.rows.map(lineOf);
			refill.set(item.id, rows => { if (rows.length === made.length && rows.every((row, index) => row.id === made[index].row.id)) return; const chosen = new Set(made.filter(({ take }) => take.checked).map(({ row }) => row.id)); for (const { row } of made) signs.delete(row.id); inner.replaceChildren(); current = anchor = -1; made = rows.map((row, index) => lineOf({ ...row, on: chosen.has(row.id) || row.on === true }, index)); });
			const select = (index: number, isMore = false, isSeen = false) => { current = Math.max(0, Math.min(made.length - 1, index)); if (!isMore || anchor < 0) anchor = current; made.forEach(({ tr }, at) => { const isIn = at >= Math.min(anchor, current) && at <= Math.max(anchor, current); tr.classList.toggle('rb-selected', isIn); tr.setAttribute('aria-selected', String(isIn)); }); if (!isSeen) made[current]?.tr.scrollIntoView?.({ block: 'nearest' }); };
			box.addEventListener('focus', () => { if (current < 0 && made.length) select(Math.max(0, made.findIndex(({ take }) => take.checked))); });
			box.addEventListener('keydown', event => {
				if ((event.target as HTMLElement).matches('input[type="text"]') || event.altKey || !made.length) return;
				if (event.key === 'ArrowDown' || event.key === 'ArrowUp') select(current + (event.key === 'ArrowDown' ? 1 : -1), event.shiftKey);
				else if (event.key === 'Home') select(0, event.shiftKey); else if (event.key === 'End') select(made.length - 1, event.shiftKey);
				else if (event.key === 'a' && event.ctrlKey) { anchor = 0; select(made.length - 1, true); }
				else if (event.key === ' ') { const chosen = made.filter(({ tr }) => tr.classList.contains('rb-selected')), on = chosen.some(({ take }) => !take.checked); for (const one of chosen) { one.take.checked = on; one.press(); } changed(); }
				else return;
				event.preventDefault(); event.stopPropagation();
			});
			read.set(item.id, () => isFields ? made.map(({ row, take, names }) => ({ id: row.id, on: take.checked, getter: names[0].value.trim(), setter: names[1].value.trim() })) : { on: made.filter(({ take }) => take.checked).map(({ row }) => row.id), second: made.filter(({ take, other }) => take.checked && other?.checked).map(({ row }) => row.id) });
			focus.set(item.id, box); return box;
		};
		// What is ticked gets the name beside it, which can be written over. Below the table stands the file of the chosen row.
		const renames = (item: Extract<RefactorItem, { kind: 'renames' }>) => {
			const outside = gitPart(document, 'div', 'rb-rf-renames'), box = gitPart(document, 'div', 'rb-rf-list rb-rf-members'), table = gitPart(document, 'table', 'rb-rf-table'), head = gitPart(document, 'thead'), inner = gitPart(document, 'tbody'), line = gitPart(document, 'tr'); let current = -1, anchor = -1;
			line.append(gitPart(document, 'th'), gitPart(document, 'th', '', item.head), gitPart(document, 'th', '', 'Rename to')); head.append(line); table.append(head, inner); box.append(table); box.style.height = `${item.height}px`; box.tabIndex = 0; box.setAttribute('role', 'group'); box.setAttribute('aria-label', item.head);
			const file = gitPart(document, 'div', 'rb-rf-renames-file'), code = gitPart(document, 'div', 'rb-rf-code rb-rf-renames-code'), numbers = gitPart(document, 'pre', 'rb-rf-renames-numbers'), text = gitPart(document, 'pre', 'rb-rf-renames-text'); numbers.setAttribute('aria-hidden', 'true'); code.tabIndex = 0; code.setAttribute('role', 'group'); code.setAttribute('aria-label', 'Preview'); code.append(numbers, text);
			const show = (row: RefactorRename) => {
				const mark = gitPart(document, 'span', 'rb-rf-renames-mark', row.text.slice(row.start, row.end)); file.textContent = row.file; numbers.textContent = row.text.split('\n').map((_, index) => row.first + index).join('\n');
				text.replaceChildren(...refactorCode(document, row.text.slice(0, row.start)), mark, ...refactorCode(document, row.text.slice(row.end))); code.scrollLeft = 0; code.scrollTop = Math.max(0, mark.offsetTop - code.clientHeight / 2 + mark.offsetHeight / 2);
			};
			const made = item.rows.map((row, index) => {
				const tr = gitPart(document, 'tr'), take = gitPart(document, 'input', 'rb-dialog-choice-input'), name = gitPart(document, 'span', 'rb-rf-renames-name'), next = textOf(row.next, `New name of ${row.name}`), cell = (part: HTMLElement) => { const td = gitPart(document, 'td'); td.append(part); return td; };
				take.type = 'checkbox'; take.tabIndex = -1; take.setAttribute('aria-label', row.name); name.append(document.createTextNode(`${row.word} `), gitPart(document, 'b', 'rb-rf-mono', row.name)); name.title = `${row.word} ${row.name}`; tr.append(cell(take), cell(name), cell(next)); inner.append(tr);
				take.addEventListener('change', changed); next.addEventListener('focus', () => select(index, false, true));
				tr.addEventListener('mousedown', event => { if ((event.target as HTMLElement).matches('input[type="text"]')) return; select(index, event.shiftKey, true); if (!(event.target as HTMLElement).matches('input')) event.preventDefault(); box.focus({ preventScroll: true }); });
				return { row, tr, take, next };
			});
			const select = (index: number, isMore = false, isSeen = false) => { const before = current; current = Math.max(0, Math.min(made.length - 1, index)); if (!isMore || anchor < 0) anchor = current; made.forEach(({ tr }, at) => { const isIn = at >= Math.min(anchor, current) && at <= Math.max(anchor, current); tr.classList.toggle('rb-selected', isIn); tr.setAttribute('aria-selected', String(isIn)); }); if (!isSeen) made[current]?.tr.scrollIntoView?.({ block: 'nearest' }); if (current !== before && made[current]) show(made[current].row); };
			box.addEventListener('focus', () => { if (current < 0 && made.length) select(0); });
			box.addEventListener('keydown', event => {
				if ((event.target as HTMLElement).matches('input[type="text"]') || event.altKey || !made.length) return;
				if (event.key === 'ArrowDown' || event.key === 'ArrowUp') select(current + (event.key === 'ArrowDown' ? 1 : -1), event.shiftKey);
				else if (event.key === 'Home') select(0, event.shiftKey); else if (event.key === 'End') select(made.length - 1, event.shiftKey);
				else if (event.key === 'PageDown' || event.key === 'PageUp') select(current + (event.key === 'PageDown' ? 5 : -5), event.shiftKey);
				else if (event.key === 'a' && event.ctrlKey) { anchor = 0; select(made.length - 1, true); }
				else if (event.key === ' ') { const chosen = made.filter(({ tr }) => tr.classList.contains('rb-selected')), on = chosen.some(({ take }) => !take.checked); for (const one of chosen) one.take.checked = on; changed(); }
				else if (event.key === 'F2') { made[current]?.next.focus(); made[current]?.next.select(); }
				else return;
				event.preventDefault(); event.stopPropagation();
			});
			const feet = gitPart(document, 'div', 'rb-rf-renames-tools'), all = (label: string, on: boolean) => { const button = gitPart(document, 'button', 'rb-dialog-button', label); button.type = 'button'; button.addEventListener('click', () => { for (const { take } of made) take.checked = on; changed(); }); return button; }; feet.append(all('Select all', true), all('Unselect all', false));
			read.set(item.id, () => made.filter(({ take }) => take.checked).map(({ row, next }) => ({ id: row.id, next: next.value.trim() }))); focus.set(item.id, box); outside.append(box, feet, file, code); return outside;
		};
		// Members under their classes, to choose those that something is written for.
		const treeOf = (item: Extract<RefactorItem, { kind: 'tree' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-tree'), bar = gitPart(document, 'div', 'rb-rf-tree-tools'), on = { sorted: false, classes: true, missing: true };
			const visibility = (value: string) => `rb-rf-visibility codicon codicon-${({ private: 'lock', protected: 'key', public: 'unlock' } as Record<string, string>)[value] ?? 'circle-small-filled'}`;
			const rowOf = (member: RefactorTreeMember): GitTreeRow => ({ key: member.id, text: member.label, icon: member.icon, className: `rb-rf-tree-member${member.isStatic ? ' rb-rf-tree-static' : ''}${member.isOld ? ' rb-rf-tree-old' : ''}`, data: member,
				pieces: [...member.visibility ? [{ text: '', className: visibility(member.visibility) }] : [], { text: member.label, className: 'rb-rf-tree-words' }] });
			const rows = () => {
				const groups = item.groups.map(group => ({ group, rows: group.rows.filter(member => on.missing || !member.isMissing).map(rowOf) })).filter(({ rows }) => rows.length), sort = (list: GitTreeRow[]) => on.sorted ? [...list].sort((a, b) => a.text.localeCompare(b.text)) : list;
				return on.classes ? groups.map(({ group, rows }): GitTreeRow => ({ key: group.id, text: group.label, icon: group.icon, rows: sort(rows) })) : sort(groups.flatMap(group => group.rows));
			};
			const members = () => tree.picked().filter(row => !row.rows).map(row => row.key), tellChoice = () => { isUnchosen = !item.empty && !members().length; frame.accept.disabled = isBlocked || isUnchosen; };
			const tree = createGitTree(document, { label: item.label, many: item.many === true, open: () => frame.accept.click(), select: () => { tellChoice(); changed(); },
				key: event => { if (event.key === 'Enter') { frame.accept.click(); return true; } if (!item.many || event.key !== 'a' || !event.ctrlKey || event.altKey) return false; tree.choose(tree.rows().filter(row => !row.rows).map(row => row.key)); return true; } });
			const show = () => { const kept = members(); tree.show(rows()); tree.choose(kept.filter(id => tree.rows().some(row => row.key === id))); };
			const turn = (icon: string, label: string, kind: keyof typeof on, isOff = false) => { const button = gitButton(document, icon, label, () => { on[kind] = !on[kind]; button.setAttribute('aria-pressed', String(on[kind])); show(); }); button.setAttribute('aria-pressed', String(on[kind])); button.disabled = isOff; return button; };
			const all = gitButton(document, 'expand-all', 'Expand All', () => tree.setAll(true)), none = gitButton(document, 'collapse-all', 'Collapse All', () => tree.setAll(false));
			// The choice in the tree keeps the keyboard.
			bar.addEventListener('mousedown', event => event.preventDefault());
			bar.setAttribute('role', 'toolbar'); bar.append(turn('sort-precedence', 'Alphabetically', 'sorted'), turn('symbol-class', 'Show Classes', 'classes', item.classes !== true), ...item.missing ? [turn('symbol-interface', 'Show methods to implement', 'missing')] : [], gitPart(document, 'span', 'rb-rf-tree-line'), all, none);
			tree.node.classList.add('rb-rf-tree-rows'); box.append(bar, tree.node); tree.show(rows()); tree.choose(item.chosen);
			read.set(item.id, members); focus.set(item.id, tree.node); unchoose = () => { tree.clear(); isUnchosen = false; }; return box;
		};
		const tabs = (item: Extract<RefactorItem, { kind: 'tabs' }>) => {
			const box = gitPart(document, 'div', 'rb-rf-tabs'), strip = gitPart(document, 'div', 'rb-rf-strip'), pages = item.tabs.map(tab => { const page = gitPart(document, 'div', 'rb-rf-page'); page.style.height = `${item.height}px`; page.append(...tab.items.map(build)); return page; });
			strip.setAttribute('role', 'tablist');
			const choose = (index: number, take = false) => { pages.forEach((page, at) => { page.hidden = at !== index; }); buttons.forEach((button, at) => { button.setAttribute('aria-selected', String(at === index)); button.tabIndex = at === index ? 0 : -1; if (take && at === index) button.focus(); }); };
			const buttons = item.tabs.map((tab, index) => { const button = gitPart(document, 'button', 'rb-rf-tab', tab.label); button.type = 'button'; button.setAttribute('role', 'tab'); button.addEventListener('click', () => { choose(index); pages[index].querySelector<HTMLElement>('.rb-rf-rows')?.focus(); }); button.addEventListener('keydown', event => { if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return; event.preventDefault(); event.stopPropagation(); choose((index + (event.key === 'ArrowRight' ? 1 : -1) + item.tabs.length) % item.tabs.length, true); }); return button; });
			strip.append(...buttons); box.append(strip, ...pages); choose(0); return box;
		};
		const build = (item: RefactorItem): HTMLElement => {
			switch (item.kind) {
				case 'label': { const label = gitPart(document, 'div', `rb-rf-label${item.strong ? ' rb-pd-heading' : ''}`, item.text); if (item.code) label.append(gitPart(document, 'span', 'rb-rf-mono', item.code), item.tail ?? ''); return width(label, item.width); }
				case 'line': return gitPart(document, 'div', 'rb-pd-scope', item.text);
				case 'field': {
					const input = textOf(item.value, item.label ?? item.id, item.code); input.readOnly = item.fixed === true; input.disabled = item.off === true; read.set(item.id, () => input.value); write.set(item.id, value => { input.value = value; }); focus.set(item.id, input); if (!item.off) off.set(item.id, value => { input.disabled = value; });
					if (item.names?.length) { const names = gitPart(document, 'datalist'); names.id = `rb-rf-${item.id}`; names.append(...item.names.map(value => { const option = gitPart(document, 'option'); option.value = value; return option; })); input.setAttribute('list', names.id); body.append(names); }
					if (item.more && (item.id === 'package' || item.chooseClass)) {
						const { box, button } = destinationField(host, input, item.names ?? [], data => outer.run('rocketbrain.project.javaDestination', data),
							{ root: () => item.packageRoot, classes: item.chooseClass, inner: item.id === 'inner' && item.chooseClass });
						if (!item.off && !item.fixed) off.set(item.id, value => { input.disabled = button.disabled = value; });
						return width(named(item.label, box, item.beside), item.width);
					}
					return width(named(item.label, item.more ? more(input) : input, item.beside), item.width);
				}
				case 'list': { const select = listOf(item.options, item.value, item.label ?? item.id); select.disabled = item.off === true; read.set(item.id, () => select.value); focus.set(item.id, select); if (!item.off) off.set(item.id, value => { select.disabled = value; }); return width(named(item.label, item.more ? more(select, item.more) : select, item.beside), item.width); }
				case 'check': { const { row, input } = gitChoice(document, 'checkbox', item.label, item.on === true); input.disabled = item.off === true; input.addEventListener('change', changed); read.set(item.id, () => input.checked); focus.set(item.id, input); if (!item.off) off.set(item.id, value => { input.disabled = value; }); if (item.indent) row.style.marginLeft = `${item.indent}px`; return row; }
				case 'radio': {
					const box = gitPart(document, 'div', `rb-rf-radio${item.row ? ' rb-rf-across' : ''}`), made = item.options.map(option => { const choice = gitChoice(document, 'radio', option.label, option.id === item.value, `rb-rf-${item.id}`); choice.input.disabled = option.off === true; choice.input.addEventListener('change', changed); off.set(`${item.id}.${option.id}`, value => { choice.input.disabled = value || option.off === true; }); if (option.beside) { const pair = gitPart(document, 'div', 'rb-rf-beside rb-rf-choice'); pair.append(choice.row, build(option.beside)); return { ...choice, row: pair, id: option.id }; } return { ...choice, id: option.id }; });
					if (item.options.some(option => option.beside)) box.classList.add('rb-rf-pairs');
					if (item.id === 'target' && item.options.some(option => option.id === 'inner' && option.beside?.kind === 'field' && option.beside.chooseClass)) {
						const select = (take: boolean) => {
							for (const choice of made) {
								off.get(choice.id)?.(!choice.input.checked);
								if (take && choice.input.checked) focus.get(choice.id)?.focus();
							}
						};
						select(false);
						for (const choice of made) choice.input.addEventListener('change', () => select(true));
					}
					off.set(item.id, value => { box.classList.toggle('rb-rf-off', value); made.forEach((choice, index) => { choice.input.disabled = value || item.options[index].off === true; }); });
					box.setAttribute('role', 'radiogroup'); if (item.label) { box.setAttribute('aria-label', item.label); box.append(gitPart(document, 'div', item.line ? 'rb-pd-scope' : 'rb-rf-caption', item.label)); }
					box.append(...made.flatMap((choice, index) => { const { below } = item.options[index]; if (!below) return [choice.row]; const part = gitPart(document, 'div', 'rb-rf-below'); part.append(...below.map(build)); return [choice.row, part]; })); read.set(item.id, () => made.find(choice => choice.input.checked)?.id); const main = made.find(choice => choice.input.checked)?.input; if (main) focus.set(item.id, main); return box;
				}
				case 'row': { const box = gitPart(document, 'div', 'rb-rf-line'); if (item.gap !== undefined) box.style.gap = `${item.gap}px`; box.append(...item.items.map(build)); return box; }
				case 'group': { const box = gitPart(document, 'div', 'rb-rf-group'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', item.title); box.append(gitPart(document, 'div', 'rb-pd-scope', item.title), ...item.items.map(build)); return width(box, item.width); }
				case 'members': case 'accessors': return members(item);
				case 'renames': return renames(item);
				case 'notice': {
					const line = gitPart(document, 'div', 'rb-rf-notice'), text = gitPart(document, 'span', 'rb-rf-notice-text'), button = gitPart(document, 'button', 'rb-dialog-button', item.button); button.type = 'button'; line.hidden = true; line.setAttribute('role', 'status');
					notices.set(item.id, notice => { line.hidden = !notice; text.textContent = notice?.text ?? ''; text.title = text.textContent; button.disabled = notice?.isBusy === true; button.hidden = notice?.hasButton === false; });
					button.addEventListener('click', () => { button.disabled = true; const work = outer.run(request.check!, request.token, { ...values(), pressed: item.id }); changed(); void work.catch(() => undefined).then(() => { if (body.isConnected) changed(); }); });
					line.append(gitPart(document, 'span', 'codicon codicon-lightbulb rb-rf-notice-bulb'), text, button); return line;
				}
				case 'tree': return treeOf(item);
				case 'tabs': return tabs(item);
				case 'parameters': return parameters(item);
				case 'typeParameters': return typeParameters(item);
				case 'types': return typesOf(item);
				case 'slots': return slots(item);
				case 'choices': return choices(item);
				case 'picks': return picks(item);
				case 'code': { const code = gitPart(document, 'pre', 'rb-rf-code'); code.tabIndex = 0; code.setAttribute('aria-label', 'Signature Preview'); code.style.height = `${item.height}px`; codes.push({ element: code, words: item.sql ? sqlWords : javaWords }); return code; }
			}
		};
		frame.dialog.classList.add('rb-rf'); body.classList.add('rb-rf-body'); body.append(...request.items.map(build));
		if (request.preview) { preview = gitPart(document, 'button', 'rb-dialog-button', typeof request.preview === 'string' && request.preview !== 'off' ? request.preview : 'Preview'); preview.type = 'button'; preview.disabled = isPreviewOff; preview.addEventListener('click', () => { if (!preview!.disabled) frame.finish({ action: 'preview', values: values() }); }); frame.accept.after(preview); }
		if (request.foot) { const { id, label, on = false } = request.foot, { row, input } = gitChoice(document, 'checkbox', label, on); row.classList.add('rb-rf-foot'); read.set(id, () => input.checked); frame.accept.before(row); }
		const beside = (label: string, run: () => void) => { const button = gitPart(document, 'button', 'rb-dialog-button', label); button.type = 'button'; button.addEventListener('click', run); return button; };
		if (request.feet?.length) { const feet = gitPart(document, 'div', 'rb-rf-feet'); for (const { id, label, on = false, off: isOff } of request.feet) { const { row, input } = gitChoice(document, 'checkbox', label, on); input.disabled = isOff === true; read.set(id, () => input.checked); feet.append(row); } frame.footer.prepend(feet); }
		if (request.none) frame.accept.after(beside('Select None', () => { unchoose(); frame.finish({ action: 'refactor', values: values() }); }));
		if (request.back) frame.accept.before(beside('Previous', () => frame.finish({ action: 'back', values: values() })));
		focus.set('ok', frame.accept); changed();
		const start = request.focus ? focus.get(request.focus) : [...focus].find(([id, element]) => id !== 'ok' && !(element as HTMLInputElement).disabled)?.[1] ?? frame.accept;
		return { focus: start, read: () => ({ action: 'refactor', values: values() }) };
	});
}

// ----- Refactor This

// title: the name of the group that begins with this row. line: whether a line stands above it.
// mnemonic: the letter that chooses the row when no other one has it.
// icon: a sign before the number. sign: what stands in place of a number, which mnemonic chooses then.
export interface NumberedRow { label: string; key?: string; off?: boolean; icon?: string; sign?: string; title?: string; line?: boolean; mnemonic?: string; edits?: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string }[] }
/** A popup at the caret whose first ten rows can be chosen with a number, or without numbers when it is plain. Answers the place of the row. */
export function chooseNumbered(root: HTMLElement, anchor: { x: number; y: number; top: number }, title: string, rows: readonly NumberedRow[], back: () => void, isPlain = false, more: { first?: number; look?(index?: number): void; isMiddle?: boolean } = {}): { answer: Promise<number | undefined>; close(): void } {
	const document = root.ownerDocument, view = document.defaultView!, popup = gitPart(document, 'div', `rb-numbered${isPlain ? ' rb-numbered-plain' : ''}`), list = gitPart(document, 'div', 'rb-numbered-list'), hasIcons = rows.some(row => row.icon);
	let settle!: (index: number | undefined) => void, done = false, selected = -1;
	const answer = new Promise<number | undefined>(resolve => { settle = resolve; });
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', title); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', title); list.tabIndex = 0;
	const finish = (index?: number, isBack = true) => { if (done || index !== undefined && rows[index]?.off) return; done = true; popup.remove(); more.look?.(); document.removeEventListener('pointerdown', outside, true); if (isBack) back(); settle(index); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) finish(); };
	const items = rows.map((row, index) => {
		if (row.line) list.append(gitPart(document, 'div', 'rb-numbered-line')); if (row.title) list.append(gitPart(document, 'div', 'rb-numbered-title', row.title));
		const item = gitPart(document, 'div', `rb-numbered-row${row.off ? ' rb-numbered-off' : ''}`); item.setAttribute('role', 'option'); item.id = `rb-numbered-${index}`; if (row.off) item.setAttribute('aria-disabled', 'true');
		item.append(...hasIcons ? [gitPart(document, 'span', `rb-numbered-icon${row.icon ? ` codicon codicon-${row.icon}` : ''}`)] : [], ...isPlain ? [] : [gitPart(document, 'span', 'rb-numbered-number', index < 10 ? String((index + 1) % 10) : row.sign ?? '')], gitPart(document, 'span', 'rb-numbered-label', row.label), gitPart(document, 'span', 'rb-numbered-key', row.key ?? ''));
		item.addEventListener('mousemove', () => { if (!row.off && selected !== index) select(index); }); item.addEventListener('click', () => finish(index)); list.append(item); return item;
	});
	const select = (index: number) => { selected = index; items.forEach((item, at) => item.setAttribute('aria-selected', String(at === index))); list.setAttribute('aria-activedescendant', items[index].id); items[index].scrollIntoView?.({ block: 'nearest' }); more.look?.(index); };
	// Rows that can't be chosen are stepped over.
	const move = (from: number, step: number) => { for (let count = 1; count <= rows.length; count++) { const index = (from + step * count + rows.length * count) % rows.length; if (!rows[index].off) { select(index); return; } } };
	list.addEventListener('keydown', event => {
		if (event.key === 'ArrowDown') move(selected, 1); else if (event.key === 'ArrowUp') move(selected < 0 ? 0 : selected, -1); else if (event.key === 'Home') move(-1, 1); else if (event.key === 'End') move(rows.length, -1);
		else if (event.key === 'Enter') { if (selected >= 0) finish(selected); } else if (event.key === 'Escape') finish();
		else if (!isPlain && /^[0-9]$/u.test(event.key) && !event.ctrlKey && !event.altKey) { const index = (Number(event.key) + 9) % 10; if (rows[index]) finish(index); }
		else if (event.key.length === 1 && !event.ctrlKey && !event.altKey && rows.some(row => row.mnemonic?.toLowerCase() === event.key.toLowerCase())) { const same = rows.flatMap((row, index) => row.mnemonic?.toLowerCase() === event.key.toLowerCase() ? [index] : []); if (same.length === 1) finish(same[0]); else select(same.find(index => index > selected) ?? same[0]); } else return;
		event.preventDefault(); event.stopPropagation();
	});
	popup.append(gitPart(document, 'div', 'rb-numbered-head', title), list); root.append(popup);
	const { offsetWidth: width, offsetHeight: height } = popup; popup.style.left = `${Math.max(4, Math.min(anchor.x, view.innerWidth - width - 4))}px`; popup.style.top = `${anchor.y + height <= view.innerHeight - 4 ? anchor.y : Math.max(4, anchor.top - height)}px`;
	if (more.isMiddle) { popup.style.left = `${Math.max(4, Math.round((view.innerWidth - width) / 2))}px`; popup.style.top = `${Math.max(4, Math.round((view.innerHeight - height) / 2))}px`; }
	document.addEventListener('pointerdown', outside, true); endWithFocus(popup, () => finish(undefined, false), back); list.focus(); if (rows.length) move((more.first ?? 0) - 1, 1);
	return { answer, close: () => finish() };
}

// The extracted method and its first call are already in the editor. The other
// calls are written together only after the last question. Cancel discards the
// choices so far; All includes earlier skipped places too.
interface DuplicateRequest { uri: string; version: number; ranges: [number, number][] }
async function reviewDuplicates(host: RefactorWindowHost, editor: ICodeEditor, request: DuplicateRequest) {
	const model = editor.getModel(), { uri, version, ranges } = request;
	if (!model || model.uri.toString() !== uri || model.getVersionId() !== version || !Array.isArray(ranges) || !ranges.length) return;
	const length = model.getValueLength();
	if (!ranges.every((pair, i) => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isSafeInteger) &&
		pair[0] >= (i ? ranges[i - 1][1] : 0) && pair[0] < pair[1] && pair[1] <= length)) return;
	const document = host.root.ownerDocument, chosen: number[] = [], top = editor.getScrollTop(), left = editor.getScrollLeft();
	const marks = editor.createDecorationsCollection([]);
	let invalid = false;
	const current = () => !invalid && editor.getModel() === model && model.getVersionId() === version;
	let dismiss: (() => void) | undefined;
	const close = () => { invalid = true; dismiss?.(); };
	const listeners = [editor.onDidChangeModelContent(close), editor.onDidChangeModel(close), editor.onDidDispose(close)];
	try {
		for (const [index, [start, end]] of ranges.entries()) {
			const from = model.getPositionAt(start), to = model.getPositionAt(end);
			const range = { startLineNumber: from.lineNumber, startColumn: from.column, endLineNumber: to.lineNumber, endColumn: to.column };
			// A one-line method can show a copy of its body in the fold placeholder.
			// Decorations only appear on the actual lines. Keep the caret at the extraction.
			const pending = FoldingController.get(editor)?.getFoldingModel();
			if (pending) {
				const folds = await pending;
				if (!current()) return;
				if (folds) {
					const last = to.column === 1 ? to.lineNumber - 1 : to.lineNumber;
					const hidden = folds.getRegionsInside(null, (region, _depth) =>
						region.isCollapsed && region.startLineNumber < last && region.endLineNumber >= from.lineNumber);
					if (hidden.length) folds.toggleCollapseState(hidden);
				}
			}
			marks.set([{ range, options: { description: 'rocketbrain-method-duplicate', className: 'rb-inplace-other', stickiness: 1 } }]);
			editor.revealRangeNearTop(range, 1);
			const answer = await gitDialog<'replace' | 'skip' | 'all'>(host, {
				title: 'Process Duplicates', width: 370, mark: 'question', text: 'Replace this occurrence with a method call?', ok: 'Replace'
			}, (_, frame) => {
				dismiss = () => frame.finish();
				frame.dialog.classList.add('rb-method-duplicates');
				const option = (label: string, action: 'skip' | 'all') => {
					const button = gitPart(document, 'button', 'rb-dialog-button', label);
					button.type = 'button'; button.addEventListener('click', () => frame.finish(action)); return button;
				};
				frame.accept.after(option('Skip', 'skip'), option('All', 'all'));
				return { read: () => 'replace' };
			});
			dismiss = undefined;
			if (!answer || !current()) return;
			if (answer === 'all') return ranges.map((_, i) => i);
			if (answer === 'replace') chosen.push(index);
		}
		return chosen;
	} finally {
		for (const listener of listeners) listener.dispose();
		marks.clear();
		if (current()) { editor.setScrollTop(top); editor.setScrollLeft(left); }
	}
}

// ----- Commands

export interface RefactoringWorkbench {
	readonly root: HTMLElement; dialogs: { closeDialog: (() => void) | undefined; focusBack?(previous: HTMLElement | null): void };
	run(command: string, ...args: unknown[]): Promise<unknown>; say(error: unknown): void;
}
export function connectRefactoring(workbench: RefactoringWorkbench) {
	const drops: { dispose(): void }[] = []; let session: InplaceSession | undefined, numbered: { close(): void } | undefined, quick: { close(): void } | undefined;
	const on = (id: string, run: (accessor: ServicesAccessor, ...args: any[]) => unknown) => drops.push(CommandsRegistry.registerCommand(id, run));
	const host: RefactorWindowHost = { root: workbench.root, get closeDialog() { return workbench.dialogs.closeDialog; }, set closeDialog(value) { workbench.dialogs.closeDialog = value; }, focusBack: previous => workbench.dialogs.focusBack?.(previous), run: (command, ...args) => workbench.run(command, ...args) };
	on('rocketbrain.desktop.refactoring.window', (_, request?: RefactorWindowRequest) => { if (!validRefactorWindow(request)) throw new Error('Choose a refactoring.'); return showRefactorWindow(host, request); });
	on('rocketbrain.desktop.refactoring.duplicates', (accessor, request?: DuplicateRequest) => {
		const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor();
		if (request && editor) return reviewDuplicates(host, editor, request);
		return undefined;
	});
	on('rocketbrain.desktop.refactoring.inplace', async (accessor, request?: InplaceRequest) => {
		const editors = accessor.get(ICodeEditorService), editor = editors.getFocusedCodeEditor() ?? editors.getActiveCodeEditor(), model = editor?.getModel();
		if (!request || !Array.isArray(request.names) || !request.names[request.primary]) throw new Error('Choose a name to write.');
		if (!editor || !model || model.uri.toString() !== request.uri || request.version !== undefined && model.getVersionId() !== request.version) return undefined;
		session?.accept(); const made = session = startInplace(editor, request, workbench.root);
		try { return await made.answer; } finally { if (session === made) session = undefined; }
	});
	on('rocketbrain.desktop.refactoring.choose', (accessor, request?: { title?: string; rows?: NumberedRow[]; plain?: boolean; uri?: string; now?: number; row?: boolean; middle?: boolean }) => {
		// Below the row of a tree (docs/desktop-04910-project-row-keys.md).
		const row = request?.row === true ? treeRowPlace(workbench.root) : undefined;
		if (request?.row === true) { numbered?.close(); if (!row || !Array.isArray(request.rows) || !request.rows.length) return undefined; const made = numbered = chooseNumbered(workbench.root, { x: row.left, top: row.top, y: row.bottom + 2 }, request.title ?? 'Refactor This', request.rows, row.back, request.plain === true, { isMiddle: request.middle === true }); return made.answer; }
		const rows = Array.isArray(request?.rows) ? request!.rows.filter(row => typeof row?.label === 'string') : [], service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), node = editor?.getDomNode(), position = editor?.getPosition();
		numbered?.close(); if (!rows.length || !editor || !node || !position) return undefined;
		const place = editor.getScrolledVisiblePosition(position), box = node.getBoundingClientRect(), x = box.left + (place?.left ?? 60), top = box.top + (place?.top ?? 40);
		// A way to write something shows itself in the text while its row is chosen; the text is as before when the list closes.
		const model = editor.getModel(), isShown = model !== null && model.uri.toString() === request?.uri && rows.some(row => row.edits); let before: IValidEditOperation[] | undefined;
		const look = (index?: number) => { if (before) model!.applyEdits(before); before = undefined; const edits = index === undefined ? undefined : rows[index].edits; if (edits?.length) before = model!.applyEdits(edits, true); };
		const made = chooseNumbered(workbench.root, { x, top, y: top + (place?.height ?? 20) }, request?.title ?? 'Refactor This', rows, () => editor.focus(), request?.plain === true, { first: request?.now, ...isShown ? { look } : {} }); numbered = made; return made.answer;
	});
	// The answer of Quick Evaluate Expression at the caret of its console, until the popup closes.
	on('rocketbrain.desktop.sqlQuickEvaluate', (accessor, request?: { uri?: string; expression?: string; answer?: SqlQuickAnswer; count?: string }) => {
		const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), node = editor?.getDomNode(), position = editor?.getPosition();
		quick?.close(); if (!request?.answer || !editor || !node || !position || editor.getModel()?.uri.toString() !== request.uri) return undefined;
		const place = editor.getScrolledVisiblePosition(position), box = node.getBoundingClientRect(), top = box.top + (place?.top ?? 40), { uri, expression, answer, count } = request;
		return new Promise<void>(resolve => {
			const made = quick = showSqlQuickEvaluate(workbench.root, { x: box.left + (place?.left ?? 60), top, y: top + (place?.height ?? 20) }, answer, {
				count: async () => { const found = await workbench.run(String(count), uri, expression) as { count?: number; error?: string } | undefined; if (typeof found?.count !== 'number') throw new Error(found?.error ?? 'The rows were not counted.'); return found.count; },
				closed: () => { if (quick === made) quick = undefined; resolve(); } });
		});
	});
	// The key of the refactoring pressed once more while its name is written: its window, or its options when it has none. The key of
	// another one takes the name first.
	on('rocketbrain.desktop.refactoring.again', async (_, request?: { kind?: string }) => { const now = session; if (!now) return false; if (now.kind === request?.kind) { now.again(); return true; } now.accept(); await now.answer; return false; });
	// A right-click in the text of a SQL editor puts the caret where it was pressed, as DataGrip does, and the menu opens
	// once the rows that follow the caret (Subquery as CTE, Inline…) have been worked out for that place by the extension.
	let editors: ICodeEditorService | undefined;
	const passing = new WeakSet<Event>(), page = workbench.root.ownerDocument;
	on('rocketbrain.desktop.refactoring.editors', accessor => { editors = accessor.get(ICodeEditorService); });
	void workbench.run('rocketbrain.desktop.refactoring.editors').catch(() => undefined);
	const sqlMenu = (event: MouseEvent) => {
		const target = event.target instanceof Element ? event.target : null;
		if (passing.has(event) || event.button !== 2 || !target?.closest('.lines-content')) return;
		const editor = editors?.listCodeEditors().find(item => item.getDomNode()?.contains(target)), model = editor?.getModel();
		const position = model?.getLanguageId() === 'sql' ? editor!.getTargetAtClientPoint(event.clientX, event.clientY)?.position : undefined;
		if (!editor || !model || !position) return;
		event.preventDefault(); event.stopImmediatePropagation();
		if (!editor.getSelections()?.some(selection => !selection.isEmpty() && selection.containsPosition(position))) editor.setPosition(position);
		const caret = editor.getPosition() ?? position, { clientX, clientY, screenX, screenY } = event;
		const worked = workbench.run('rocketbrain.sql.caretKeys', { uri: model.uri.toString(), line: caret.lineNumber - 1, character: caret.column - 1 }).catch(() => undefined);
		void Promise.race([worked, new Promise(resolve => setTimeout(resolve, 300))]).then(() => {
			const again = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX, clientY, screenX, screenY, button: 2 });
			passing.add(again); target.dispatchEvent(again);
		});
	};
	page.addEventListener('contextmenu', sqlMenu, true);
	drops.push({ dispose: () => page.removeEventListener('contextmenu', sqlMenu, true) });
	// Why something isn't possible, at the caret.
	on('rocketbrain.desktop.refactoring.hint', (accessor, request?: { message?: string }) => { const service = accessor.get(ICodeEditorService), editor = service.getFocusedCodeEditor() ?? service.getActiveCodeEditor(), position = editor?.getPosition(); if (!editor || !position || typeof request?.message !== 'string') return false; MessageController.get(editor)?.showMessage(request.message, position); return true; });
	return { dispose() { session?.cancel(); numbered?.close(); quick?.close(); for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN REFACTORING
