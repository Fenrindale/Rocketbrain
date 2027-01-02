import type { ICodeEditor, IContentWidget, IOverlayWidget } from '../../editor/browser/editorBrowser.js';
import type { ITextModel } from '../../editor/common/model.js';

// BEGIN ROCKETBRAIN DEBUG EDITOR
// What the debugger of a Java program puts into the text, as IntelliJ IDEA 2026.3 does (docs/desktop-05960-debugger-settings.md): the calls of
// a line that Step Into can go into, one of them chosen with the keys, and the small bar that reloads changed classes.

/** A call as the engine names it: the label is the text of the whole expression, and the place goes from the name of the method, or from `new`, to the end. */
export interface DebugStepTarget { readonly id: number; readonly label: string; readonly line?: number; readonly column?: number; readonly endLine?: number; readonly endColumn?: number }
interface DebugCallRange { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }

/** Where the name of the last call stands in an expression: that of `a.first(1).second()` is `second`, that of `new Shelf<>(3)` is `Shelf`. */
export function debugCallName(text: string): { from: number; to: number } | undefined {
	// Brackets in strings and letters are no brackets.
	const code = text.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/gu, part => '_'.repeat(part.length)), back = (at: number, open: string, close: string) => { let depth = 0; for (; at >= 0; at--) { if (code[at] === close) depth++; else if (code[at] === open && --depth === 0) return at; } return -1; };
	let end = code.trimEnd().length - 1; if (code[end] !== ')') return undefined;
	end = back(end, '(', ')'); if (end < 0) return undefined; let head = code.slice(0, end).trimEnd();
	if (head.endsWith('>')) { const open = back(head.length - 1, '<', '>'); if (open < 0) return undefined; head = head.slice(0, open).trimEnd(); }
	const name = /[\p{L}_$][\p{L}\p{N}_$]*$/u.exec(head); return name ? { from: name.index, to: head.length } : undefined;
}
const debugCallRange = (model: ITextModel, { line, column, endLine, endColumn }: DebugStepTarget): DebugCallRange | undefined => {
	if (!line || !column || !endLine || !endColumn || endLine > model.getLineCount()) return undefined;
	const whole = { startLineNumber: line, startColumn: column, endLineNumber: endLine, endColumn }, name = debugCallName(model.getValueInRange(whole)); if (!name) return whole;
	const from = model.getOffsetAt({ lineNumber: line, column }), start = model.getPositionAt(from + name.from), end = model.getPositionAt(from + name.to);
	return { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column };
};

export interface DebugStepChoice { readonly done: Promise<number | undefined>; accept(): void; cancel(): void }
/** Marks the calls in the editor. Arrows and Tab go from one to the other, Enter and the keys of Step Into take the marked one, and so does a click on any. */
export function chooseDebugStep(editor: ICodeEditor, targets: readonly DebugStepTarget[]): DebugStepChoice | undefined {
	const model = editor.getModel(), page = editor.getDomNode()?.ownerDocument; if (!model || !page) return undefined;
	const rows = targets.flatMap(({ id, label, ...place }) => { const range = debugCallRange(model, { id, label, ...place }); return range ? [{ id, label, range }] : []; }).sort((a, b) => a.range.startLineNumber - b.range.startLineNumber || a.range.startColumn - b.range.startColumn);
	if (!rows.length || rows.length !== targets.length) return undefined;
	let at = 0, finish!: (id: number | undefined) => void; const marks = editor.createDecorationsCollection(), drops: { dispose(): void }[] = [], done = new Promise<number | undefined>(resolve => { finish = resolve; });
	const hint = page.createElement('div'); hint.className = 'rb-step-hint'; hint.setAttribute('role', 'status');
	for (const text of ['Arrow keys choose the call to step into, Enter or F7 steps into it.', 'Esc leaves the choice.']) { const row = page.createElement('div'); row.textContent = text; hint.append(row); }
	const widget: IContentWidget = { allowEditorOverflow: true, suppressMouseDown: true, getId: () => 'rocketbrain.stepTargets', getDomNode: () => hint, getPosition: () => ({ position: { lineNumber: rows[at].range.startLineNumber, column: rows[at].range.startColumn }, preference: [1 /* above */, 2 /* below */] }) };
	const unhint = () => { if (hint.isConnected) editor.removeContentWidget(widget); };
	const draw = () => marks.set(rows.map(({ range }, index) => ({ range, options: { description: 'rocketbrain-step-target', inlineClassName: index === at ? 'rb-step-target rb-step-target-now' : 'rb-step-target', inlineClassNameAffectsLetterSpacing: true } })));
	let over = false; const end = (id?: number) => { if (over) return; over = true; for (const item of drops) item.dispose(); if (!gone) { marks.clear(); unhint(); } finish(id); };
	let gone = false; const go = (to: number) => { at = (to + rows.length) % rows.length; unhint(); draw(); editor.revealRange(rows[at].range); };
	// The call in the row above or below that stands nearest.
	const lineFrom = (by: number) => {
		const { startLineNumber: here, startColumn } = rows[at].range, lines = rows.map(row => row.range.startLineNumber).filter(line => by < 0 ? line < here : line > here); if (!lines.length) return;
		const line = by < 0 ? Math.max(...lines) : Math.min(...lines), near = rows.map((row, index) => ({ index, far: row.range.startLineNumber === line ? Math.abs(row.range.startColumn - startColumn) : Infinity })).sort((a, b) => a.far - b.far)[0]; go(near.index);
	};
	const pressed = (event: KeyboardEvent) => {
		if (!editor.hasTextFocus() || event.ctrlKey || event.altKey || event.metaKey) return; const { key, shiftKey } = event;
		if (key === 'ArrowRight' && !shiftKey || key === 'Tab' && !shiftKey) go(at + 1); else if (key === 'ArrowLeft' && !shiftKey || key === 'Tab') go(at - 1); else if ((key === 'ArrowUp' || key === 'ArrowDown') && !shiftKey) lineFrom(key === 'ArrowUp' ? -1 : 1);
		else if (key === 'Enter' && !shiftKey || key === 'F7') end(rows[at].id); else if (key === 'Escape') end(); else return;
		event.preventDefault(); event.stopImmediatePropagation();
	};
	page.addEventListener('keydown', pressed, true); drops.push({ dispose: () => page.removeEventListener('keydown', pressed, true) });
	drops.push(editor.onDidDispose(() => { gone = true; end(); }), editor.onDidChangeModel(() => end()), editor.onDidChangeModelContent(() => end()), editor.onMouseDown(event => {
		const place = event.target.position, row = event.event.leftButton && event.target.type === 6 /* in the text */ && place ? rows.find(({ range }) => range.startLineNumber === place.lineNumber && place.column >= range.startColumn && place.column <= range.endColumn) : undefined;
		if (row) { event.event.preventDefault(); end(row.id); }
	}));
	draw(); editor.focus(); editor.revealRangeInCenterIfOutsideViewport(rows[0].range); editor.addContentWidget(widget);
	return { done, accept: () => end(rows[at].id), cancel: () => end() };
}

export interface HotSwapHost {
	readonly root: HTMLElement;
	// The text editors shown in the window, and the texts that are open.
	editors(): readonly ICodeEditor[];
	models(): readonly ITextModel[];
	// Whether a Java program is being debugged, and whether the bar is wanted.
	debugged(): boolean;
	wanted(): boolean;
	reload(): Promise<unknown>;
}
const isHotSwapped = (model: ITextModel | null) => !!model && model.uri.scheme === 'file' && model.getLanguageId() === 'java';
/** The bar "Code changed" of the Java editors, from the first change of a source file until the program has its classes. */
export function connectHotSwap(host: HotSwapHost) {
	const document = host.root.ownerDocument, bars = new Map<ICodeEditor, { busy(on: boolean): void; dispose(): void }>(), known = new Map<string, number>(), changed = new Set<string>();
	let hidden = false, running = false, busy = 0;
	// Going back to the text the program was started with is no change.
	const learn = (model: ITextModel) => { if (isHotSwapped(model)) known.set(model.uri.toString(), model.getAlternativeVersionId()); };
	const settle = () => { known.clear(); changed.clear(); hidden = false; if (running) for (const model of host.models()) learn(model); };
	const button = (icon: string, label: string, act: () => void) => {
		const element = document.createElement('button'); element.type = 'button'; element.tabIndex = -1; element.className = `rb-sync-button codicon codicon-${icon}`; element.title = label; element.setAttribute('aria-label', label);
		// The caret stays in the text.
		element.addEventListener('mousedown', event => event.preventDefault()); element.addEventListener('click', act); return element;
	};
	const add = (editor: ICodeEditor) => {
		const node = document.createElement('div'), text = document.createElement('span'), swap = button('debug-restart', 'Reload Changed Classes', () => { if (!busy) void host.reload().catch(() => undefined); }); node.className = 'rb-sync-changes rb-hot-swap'; node.setAttribute('role', 'toolbar'); node.setAttribute('aria-label', 'Code changed'); text.className = 'rb-auto-tests-text'; text.textContent = 'Code changed:';
		node.append(text, swap, button('close', 'Hide', () => { hidden = true; update(); }));
		const widget: IOverlayWidget = { getId: () => 'rocketbrain.hotSwap', getDomNode: () => node, getPosition: () => ({ preference: 0 }) }; // TOP_RIGHT_CORNER
		let gone = false; const listener = editor.onDidDispose(() => { gone = true; bars.get(editor)?.dispose(); }); editor.addOverlayWidget(widget);
		return { busy: (on: boolean) => { node.classList.toggle('rb-busy', on); swap.classList.toggle('codicon-debug-restart', !on); swap.classList.toggle('codicon-loading', on); swap.classList.toggle('codicon-modifier-spin', on); swap.setAttribute('aria-disabled', String(on)); },
			dispose: () => { bars.delete(editor); listener.dispose(); if (!gone) editor.removeOverlayWidget(widget); } };
	};
	const update = () => {
		const debugged = host.debugged(); if (debugged !== running) { running = debugged; settle(); }
		const shown = new Set(running && changed.size && !hidden && host.wanted() ? host.editors().filter(editor => isHotSwapped(editor.getModel())) : []);
		for (const [editor, bar] of [...bars]) if (!shown.has(editor)) bar.dispose();
		for (const editor of shown) { if (!bars.has(editor)) bars.set(editor, add(editor)); bars.get(editor)!.busy(busy > 0); }
	};
	return {
		update, get changed() { return [...changed]; },
		opened: (model: ITextModel) => { if (running && !known.has(model.uri.toString())) learn(model); },
		edited: (model: ITextModel) => {
			const key = model.uri.toString(), before = known.get(key); if (!running || before === undefined) return;
			const was = changed.has(key); if (model.getAlternativeVersionId() === before) changed.delete(key); else { changed.add(key); hidden = false; }
			if (was !== changed.has(key) || changed.size && !bars.size) update();
		},
		/** A build or a reload began, or is over; `done`: the program has the classes of the texts as they are now. */
		tell: (on: boolean, done = false) => { busy = Math.max(0, busy + (on ? 1 : -1)); if (done) settle(); update(); },
		dispose() { for (const bar of [...bars.values()]) bar.dispose(); },
	};
}
// END ROCKETBRAIN DEBUG EDITOR
