import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import type { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { Range } from '../../editor/common/core/range.js';
import { Selection } from '../../editor/common/core/selection.js';
import { showAskList, type AskListRequest, type AskRow } from './rocketbrainAskWindows.js';

// BEGIN ROCKETBRAIN COMPLETION KEYS
// The completion popup of IntelliJ IDEA and DataGrip 2026.3 in Java and SQL (docs/desktop-04880-java-completion.md). Asked for with
// Ctrl+Space, it writes the only item there is at once, and a dot, a comma, a bracket and other signs take the chosen item before they
// are typed. While it came by itself only Enter and Tab take an item. The commands in the list (docs/desktop-04930-command-completion.md) run
// something, so they wait for Enter, Tab or the mouse.

export interface CompletionKeysHost {
	readonly editors: ICodeEditorService;
	setting(key: string): unknown;
	keep(item: { dispose(): void }): void;
	active?(): ICodeEditor | undefined;
	run?(command: string): Promise<unknown>;
	on?(id: string, title: string, run: (...args: any[]) => unknown, precondition?: string): void;
}
export const completionSettings = 'rocketbrain.editor.completion.';

/** The kinds of the editor (CompletionItemKind) that matter here. */
const callKinds = new Set([0, 1, 2]), valueKinds = new Set([3, 4, 9, 13, 14, 16]), packageKind = 8, snippetKind = 28;
type CompletionListen<T> = (run: (event: T) => void) => { dispose(): void };
interface CompletionRow { readonly sortText?: string }
interface CompletionChosen { readonly item: { readonly completion: CompletionRow & { readonly kind: number } } }
/** The mark of the rows of command completion. */
const completionCommand = (row: CompletionRow | undefined) => !!row?.sortText?.startsWith('~~command:');
interface CompletionController {
	readonly model: { readonly state: number; readonly onDidTrigger: CompletionListen<{ auto: boolean }>; readonly onDidSuggest: CompletionListen<{ completionModel: { items: readonly { readonly textLabel?: string; readonly completion?: CompletionRow }[] }; isFrozen: boolean }>; readonly onDidCancel: CompletionListen<{ retrigger: boolean }> };
	readonly widget: { readonly value: { getFocusedItem(): CompletionChosen | undefined; isFrozen(): boolean } };
	acceptSelectedSuggestion(keepAlternatives: boolean, alternativeMode: boolean): void;
	cancelSuggestWidget?(): void;
}

/** Whether a sign takes the chosen item. A bracket only opens a call; a class or a keyword is left as it was typed. */
export function completionTakes(sign: string, kind: number): boolean {
	if (kind === snippetKind) return false; if (sign === '(') return callKinds.has(kind) || valueKinds.has(kind);
	return '.,; =[:>)'.includes(sign) && sign.length === 1;
}

/**
 * Whether the only item is written without a question at a place of Java: not inside a name, and not where a statement or a member begins
 * or behind new, where IntelliJ IDEA has more to offer.
 */
export function completionWritesOnly(before: string, next: string): boolean {
	const front = before.replace(/[\p{L}\p{N}_$]*$/u, ''); return !/^[\p{L}\p{N}_$]/u.test(next) && !/(?:^|[;{}@]|(?:^|[^\p{L}\p{N}_$.])(?:new|else|do))\s*$/u.test(front);
}

/** What is changed in a line before the sign is typed, once a call was written: { from, to } goes away and the caret stands at `at` (counted from 0). */
export function completionBefore(line: string, at: number, sign: string): { from?: number; to?: number; at: number } {
	const inside = line[at - 1] === '(' && line[at] === ')', behind = line.slice(0, at);
	// The bracket that is typed brings the closing one itself.
	if (sign === '(') { if (inside) return { from: at - 1, to: at + 1, at: at - 1 }; const empty = /\(\);?$/u.exec(behind); return empty ? { from: empty.index, to: empty.index + 2, at: empty.index } : { at }; }
	const past = inside ? at + 1 : at; if (line[past] === ';') return { from: past, to: past + 1, at: past };
	return /\(\);$/u.test(line.slice(0, past)) ? { from: past - 1, to: past, at: past - 1 } : { at: past };
}

/** A change of the extension and the caret behind it (src/one-step-edit.js). Places are lines and columns, counted from 1. */
type WrittenPlace = readonly [number, number, number, number];
interface WrittenStep { readonly changes: readonly { readonly range: WrittenPlace; readonly text: string }[]; readonly select?: WrittenPlace; readonly within?: WrittenPlace; readonly stopBefore?: boolean; readonly stopAfter?: boolean; readonly isJoined?: boolean; readonly isAfterList?: boolean }
/**
 * Where a place of a text is once changes are written, all counted from its beginning. A place at the beginning of what is replaced, or where
 * something is put in, stays before it; one inside keeps its distance to the end.
 */
export function movedByStep(place: number, changes: readonly { readonly from: number; readonly to: number; readonly size: number }[]): number {
	let moved = place, before = 0; for (const { from, to, size } of [...changes].sort((a, b) => a.from - b.from)) { if (place <= from) break; before += size - (to - from); moved = place >= to ? place + before : Math.max(place + before, from + before + (to - from) - size); } return moved;
}

/** The keys that leave a text as it is: those that do nothing alone, and without one of them those that move the caret. */
const unseenKeys = /^(?:Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock)$/u, unseenMoves = /^(?:Arrow(?:Up|Down|Left|Right)|Home|End|Page(?:Up|Down))$/u;

/** A list of the extension that stands while more is searched. */
interface GrowingList { readonly id: string; readonly rows: AskRow[]; readonly popup: HTMLElement; close(): void }
/** Puts more rows below those of an open list. What is chosen and typed stays, and so does the place of the list: a row is not to go away under the mouse. */
function growList({ rows, popup }: GrowingList, more: readonly AskRow[]): void {
	const list = popup.querySelector<HTMLElement>('.rb-ask-list')!, chosen = popup.querySelector('.rb-ask-current')?.id, from = list.scrollTop, { top } = popup.getBoundingClientRect(), room = popup.ownerDocument.defaultView!.innerHeight - top - 24;
	Object.assign(popup.style, { top: `${top}px`, transform: 'translate(-50%, 0)', maxHeight: `${room}px` }); rows.push(...more);
	// The list reads its rows whenever the typed letters change, so a letter comes and goes.
	for (const key of ['x', 'Backspace']) popup.dispatchEvent(new KeyboardEvent('keydown', { key })); list.scrollTop = from; if (chosen) popup.querySelector(`#${chosen}`)?.dispatchEvent(new MouseEvent('mousemove'));
}

export function connectCompletionKeys(host: CompletionKeysHost): void {
	// The editor whose next dot takes the chosen row, also of a list that came by itself.
	let dotted: ICodeEditor | undefined;
	const meet = (editor: ICodeEditor, isAgain = false) => {
		const controller = editor.getContribution?.('editor.contrib.suggestController') as unknown as CompletionController | null;
		// An editor that is being made has no contributions yet.
		if (!controller?.model?.onDidTrigger) { if (!isAgain) setTimeout(() => { if (host.editors.listCodeEditors().includes(editor)) meet(editor, true); }, 0); return; }
		// isAsked: Ctrl+Space opened the list; freshAt: the version of the text it was pressed at, until something is shown; hasCommands: the
		// list ends with commands. isRepeated: Code OSS asks again by itself, as at each letter of a list that is not whole. That is no new
		// Ctrl+Space, and with something typed since the key nothing is written by itself.
		let isAsked = false, isRepeated = false, freshAt: number | undefined, hasCommands = false, typed: { sign: string; kind: number } | undefined; const language = () => editor.getModel()?.getLanguageId(), isOurs = () => language() === 'java' || language() === 'sql';
		const listeners = [
			controller.model.onDidTrigger(event => { isAsked = !event.auto; freshAt = event.auto ? undefined : isRepeated ? freshAt : editor.getModel()?.getVersionId(); isRepeated = false; }),
			controller.model.onDidSuggest(({ completionModel, isFrozen }) => {
				const isFirst = freshAt !== undefined && freshAt === editor.getModel()?.getVersionId(), [first, ...others] = completionModel.items.filter(item => !completionCommand(item.completion)); freshAt = undefined; hasCommands = completionModel.items.some(item => completionCommand(item.completion));
				// Code OSS keeps a list that fits no longer, and Ctrl+Space does nothing until it is closed. The originals close it.
				if (isFrozen && isOurs()) { setTimeout(() => controller.cancelSuggestWidget?.(), 0); return; }
				// The same name with other arguments counts as one, and the commands behind it count as nothing.
				if (!isFirst || isFrozen || !first || others.some(item => item.textLabel === undefined || item.textLabel !== first.textLabel) || !isOurs() || host.setting(`${completionSettings}insertSingle`) === false) return;
				const model = editor.getModel(), version = model?.getVersionId(), caret = editor.getPosition(); if (!model || !caret) return;
				// Two dots ask for the commands, so what stands before them waits as well.
				if (hasCommands && /\.\.[^.]*$/u.test(model.getLineContent(caret.lineNumber).slice(0, caret.column - 1))) return;
				const next = model.getLineContent(caret.lineNumber).slice(caret.column - 1); if (language() === 'java' ? !completionWritesOnly(model.getValueInRange(new Range(Math.max(1, caret.lineNumber - 20), 1, caret.lineNumber, caret.column)), next) : /^[\p{L}\p{N}_$]/u.test(next)) return;
				setTimeout(() => { if (editor.getModel() === model && model?.getVersionId() === version && controller.model.state !== 0 && controller.widget.value.getFocusedItem() && !completionCommand(controller.widget.value.getFocusedItem()?.item.completion)) controller.acceptSelectedSuggestion(true, false); }, 0);
			}),
			controller.model.onDidCancel(event => { isRepeated = event.retrigger; if (!event.retrigger) { isAsked = false; freshAt = undefined; } }),
			editor.onWillType(text => {
				const isDotted = dotted === editor; dotted = undefined; typed = undefined; if (!isAsked && !isDotted || !isOurs() || controller.model.state === 0 || controller.widget.value.isFrozen()) return;
				const chosen = controller.widget.value.getFocusedItem()?.item.completion, kind = chosen?.kind; if (kind === undefined || completionCommand(chosen) || !completionTakes(text, kind)) return;
				// The second of two dots asks for the commands only.
				if (text === '.' && hasCommands) { const at = editor.getPosition(); if (at && editor.getModel()?.getLineContent(at.lineNumber)[at.column - 2] === '.') return; }
				isAsked = false; controller.acceptSelectedSuggestion(true, false); typed = { sign: text, kind };
				const model = editor.getModel(), caret = editor.getPosition(); if (!model || !caret) return;
				// A package brings its dot with it, and the typed sign takes the place of that, at each caret.
				if (kind === packageKind) { const dots = (editor.getSelections() ?? []).filter((one: Selection) => one.isEmpty() && model.getLineContent(one.positionLineNumber)[one.positionColumn - 2] === '.'); if (dots.length) editor.executeEdits('rocketbrain.completion', dots.map(({ positionLineNumber: line, positionColumn: column }: Selection) => ({ range: new Range(line, column - 1, line, column), text: '' }))); }
				if (!callKinds.has(kind)) return;
				const { from, to, at } = completionBefore(model.getLineContent(caret.lineNumber), caret.column - 1, text), end = new Selection(caret.lineNumber, at + 1, caret.lineNumber, at + 1);
				if (from !== undefined && to !== undefined) editor.executeEdits('rocketbrain.completion', [{ range: new Range(caret.lineNumber, from + 1, caret.lineNumber, to + 1), text: '' }], [end]); else if (at !== caret.column - 1) editor.setSelection(end);
			}),
			// Java puts blanks around some of the signs.
			editor.onDidType(text => {
				const was = typed; typed = undefined; if (!was || was.sign !== text || language() !== 'java') return; const caret = editor.getPosition(), model = editor.getModel(); if (!caret || !model) return; const line = model.getLineContent(caret.lineNumber), next = line[caret.column - 1];
				if (text === ',' && next !== ' ') write(editor, caret.lineNumber, caret.column, caret.column, ' '); else if (text === '=' && valueKinds.has(was.kind) && line[caret.column - 3] !== ' ') write(editor, caret.lineNumber, caret.column - 1, caret.column, ' = ');
			})
		];
		const gone = editor.onDidDispose(() => { for (const item of [...listeners, gone]) item.dispose(); }); for (const item of listeners) host.keep(item);
	};
	const write = (editor: ICodeEditor, line: number, from: number, to: number, text: string) => { const column = from + text.length; editor.executeEdits('rocketbrain.completion', [{ range: new Range(line, from, line, to), text, forceMoveMarkers: true }], [new Selection(line, column, line, column)]); };
	// Closes the list for a completion of ours, also one that was asked for and is not there yet: the command of Code OSS leaves that alone, and
	// it would open over what comes then.
	host.on?.('rocketbrain.desktop.closeSuggestions', 'Close Suggestions', () => { (host.active?.()?.getContribution?.('editor.contrib.suggestController') as unknown as Partial<CompletionController> | null | undefined)?.cancelSuggestWidget?.(); });
	// The window of completion by type (src/java/expected-completion-vscode.js): the classes that the engine names open it at once, and what
	// javac finds later comes in below them.
	let growing: GrowingList | undefined;
	host.on?.('rocketbrain.desktop.growingList', 'Choose', async (request?: AskListRequest) => {
		const ours = '.monaco-workbench.rb-workbench', root = host.active?.()?.getDomNode()?.closest<HTMLElement>(ours) ?? document.querySelector<HTMLElement>(ours); if (!root || !request) return undefined;
		const rows = [...request.rows], { answer, close } = showAskList(root, { ...request, rows }), own = growing = { id: request.id, rows, popup: root.lastElementChild as HTMLElement, close }; try { return await answer; } finally { if (growing === own) growing = undefined; }
	});
	host.on?.('rocketbrain.desktop.growingList.add', 'Choose', (id: string, more: readonly AskRow[]) => { if (growing?.id === id && more.length) growList(growing, more); });
	host.on?.('rocketbrain.desktop.growingList.close', 'Close', (id: string) => { if (growing?.id === id) growing.close(); });
	// Text that only the Java engine is to read: the semicolon behind an anonymous class (src/java/anonymous-class.js). It stands in no step
	// of undo, so no Ctrl+Z brings it to sight. It goes when it is taken back, and before a key does more than move the caret or the focus
	// changes: a step of undo counts its places without it. Nobody can choose these two in the list of actions.
	const unseen = new Map<string, () => boolean>();
	host.on?.('rocketbrain.desktop.unseenText', 'Read Class', (uri?: string, version?: number, line = 1, column = 1, text = '') => {
		const own = host.editors.listCodeEditors().filter((editor: ICodeEditor) => editor.getModel()?.uri.toString() === uri), model = own[0]?.getModel(); if (!uri || !model || !text) return false; unseen.get(uri)?.(); if (model.getVersionId() !== version) return false;
		model.applyEdits([{ range: new Range(line, column, line, column), text }]); const marks = model.deltaDecorations([], [{ range: new Range(line, column, line, column + text.length), options: { description: 'rocketbrain-unseen-text', stickiness: 1 } }]);
		const out = () => {
			if (unseen.get(uri) !== out) return false; unseen.delete(uri); for (const item of listeners) item.dispose(); const range = model.isDisposed() ? null : model.getDecorationRange(marks[0]); if (!range) return false;
			const isThere = model.getValueInRange(range) === text; model.deltaDecorations(marks, []); if (isThere) model.applyEdits([{ range, text: '' }]); return isThere;
		};
		const listeners = own.flatMap((editor: ICodeEditor) => [editor.onDidFocusEditorText(out), editor.onDidBlurEditorText(out), editor.onKeyDown(({ browserEvent: { key, ctrlKey, altKey, metaKey } }: { browserEvent: KeyboardEvent }) => { if (!unseenKeys.test(key) && (ctrlKey || altKey || metaKey || !unseenMoves.test(key))) out(); })]);
		unseen.set(uri, out); return true;
	}, 'false');
	host.on?.('rocketbrain.desktop.unseenText.take', 'Read Class', (uri?: string) => unseen.get(uri ?? '')?.() ?? false, 'false');
	// What the extension writes together with the caret (src/one-step-edit.js). A key is done before all of it or behind all of it: with one
	// message for the text and another for the caret, a letter that was typed between them stood apart from the next one.
	host.on?.('rocketbrain.desktop.writeStep', 'Write Code', (uri?: string, version?: number, step?: WrittenStep) => {
		const own = host.editors.listCodeEditors().filter((editor: ICodeEditor) => editor.getModel()?.uri.toString() === uri), active = host.active?.(), editor = own.find((item: ICodeEditor) => item === active) ?? own[0], model = editor?.getModel(); if (!uri || !editor || !model || !step) return undefined;
		// Nothing moves under a letter that is still being composed.
		if (model.getVersionId() !== version || editor.inComposition) return false;
		// The change would close an open list, and the Enter that was meant for it would break the line. Who can wait is told when it has gone, or when the text is another one.
		const list = step.isAfterList ? (editor.getContribution?.('editor.contrib.suggestController') as unknown as CompletionController | null)?.model : undefined;
		if (list && list.state !== 0) return new Promise<boolean>(done => { const heard: { dispose(): void }[] = [], end = () => { for (const item of heard.splice(0)) item.dispose(); done(false); }; heard.push(list.onDidCancel(({ retrigger }) => { if (!retrigger) end(); }), editor.onDidChangeModelContent(end), editor.onDidChangeModel(end), editor.onDidDispose(end)); });
		unseen.get(uri)?.();
		const rangeOf = ([line, column, endLine, endColumn]: WrittenPlace) => new Range(line, column, endLine, endColumn), chosen = editor.getSelections() ?? [], isThere = !step.within || chosen.length === 1 && rangeOf(step.within).containsPosition(chosen[0].getPosition());
		const changes = step.changes.map(({ range, text }) => { const at = rangeOf(range); return { range: at, text, from: model.getOffsetAt(at.getStartPosition()), to: model.getOffsetAt(at.getEndPosition()), size: text.replace(/\r\n|\r|\n/gu, model.getEOL()).length }; });
		const ends = chosen.map((item: Selection) => [item.getSelectionStart(), item.getPosition()].map(place => movedByStep(model.getOffsetAt(place), changes))), selected = () => step.select && isThere ? [new Selection(...step.select)] : ends.map(([start, end]: number[]) => Selection.fromPositions(model.getPositionAt(start), model.getPositionAt(end)));
		if (!changes.length) { if (step.select && isThere) editor.setSelections(selected()); return true; }
		// What ends where something new begins stays as long as it is: a bracket that the editor closed is typed over only while its place keeps to one line.
		if (step.stopBefore || !isThere) editor.pushUndoStop(); else if (step.isJoined) editor.popUndoStop(); const isWritten = editor.executeEdits('rocketbrain.writeStep', changes.map(({ range, text }) => ({ range, text, forceMoveMarkers: false })), selected); if (step.stopAfter) editor.pushUndoStop(); return isWritten;
	}, 'false');
	// Complete Statement with the list open: the chosen item, and then what the statement still needs.
	host.on?.('rocketbrain.desktop.completeWithSuggestion', 'Complete Statement', async () => {
		const editor = host.active?.(), language = editor?.getModel()?.getLanguageId(); if (!editor || language !== 'java' && language !== 'sql') return;
		const chosen = (editor.getContribution?.('editor.contrib.suggestController') as unknown as Partial<CompletionController> | null)?.widget?.value.getFocusedItem(); editor.trigger('keyboard', 'acceptSelectedSuggestion', {}); if (completionCommand(chosen?.item.completion)) return;
		await new Promise(resolve => setTimeout(resolve, 60)); await host.run?.(`rocketbrain.${language}.completeStatement`);
	}, 'editorTextFocus');
	// Choose Lookup Item and Insert Dot: the dot is typed as by hand, so that the list of what the row has opens behind it.
	host.on?.('rocketbrain.desktop.chooseWithDot', 'Choose Lookup Item and Insert Dot', () => {
		const editor = host.active?.(), language = editor?.getModel()?.getLanguageId(); if (!editor || language !== 'java' && language !== 'sql') return;
		const chosen = (editor.getContribution?.('editor.contrib.suggestController') as unknown as Partial<CompletionController> | null)?.widget?.value.getFocusedItem(); if (!chosen || completionCommand(chosen.item.completion)) return;
		dotted = editor; try { editor.trigger('keyboard', 'type', { text: '.' }); } finally { dotted = undefined; }
	}, 'editorTextFocus');
	for (const editor of host.editors.listCodeEditors()) meet(editor); host.keep(host.editors.onCodeEditorAdd(editor => meet(editor)));
}
// END ROCKETBRAIN COMPLETION KEYS
