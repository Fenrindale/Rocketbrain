import { setEditorInset } from './rocketbrainEditorBanner.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN CODE VISION
// Code vision, the usages, the inheritors and the author beside a declaration, and the annotations, the column at the left of
// the line numbers that tells who wrote every line, as IntelliJ IDEA 2026.3 shows them
// (docs/desktop-02940-inlay-hints.md). The extension counts and reads Git (src/code-vision-vscode.js); this draws.

type VisionDisposable = { dispose(): void };
type VisionRange = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
type VisionChange = { readonly range: VisionRange; readonly text: string };
interface VisionModel {
	readonly uri: { readonly scheme: string; toString(): string };
	getVersionId(): number; getLanguageId(): string; getLineCount(): number;
	getLineMaxColumn(line: number): number; getLineFirstNonWhitespaceColumn(line: number): number;
}
// The part of ICodeEditor that is used here.
export interface VisionEditor {
	getModel(): VisionModel | null;
	getContainerDomNode(): HTMLElement;
	getVisibleRanges(): readonly VisionRange[];
	getTopForLineNumber(line: number): number;
	getScrollTop(): number; setScrollTop(top: number): void;
	getOffsetForColumn?(line: number, column: number): number;
	getTargetAtClientPoint?(x: number, y: number): { readonly detail?: { readonly injectedText?: { readonly options?: { readonly attachedData?: unknown } } } } | null;
	getLayoutInfo(): { readonly width: number; readonly height: number };
	setPosition(position: { lineNumber: number; column: number }): void;
	focus(): void;
	createDecorationsCollection(): { set(decorations: unknown[]): unknown; clear(): void };
	changeViewZones(change: (accessor: { addZone(zone: unknown): string; removeZone(id: string): void }) => void): void;
	onDidChangeModel(listener: () => void): VisionDisposable;
	onDidChangeModelContent(listener: (event: { readonly changes: readonly VisionChange[] }) => void): VisionDisposable;
	onDidChangeHiddenAreas(listener: () => void): VisionDisposable;
	onDidScrollChange(listener: () => void): VisionDisposable;
	onDidLayoutChange(listener: () => void): VisionDisposable;
	onDidFocusEditorText(listener: () => void): VisionDisposable;
	onDidDispose(listener: () => void): VisionDisposable;
	_getViewModel?(): { getHiddenAreas?(): readonly VisionRange[] } | null;
}
export interface CodeVisionHost {
	readonly root: HTMLElement;
	// The plain code editors on screen; a diff editor has no code vision.
	editors(): readonly VisionEditor[];
	enabled(): boolean;
	// Settings > Editor > Inlay Hints (src/inlay-hint-settings.js) with its defaults filled in.
	options(): Readonly<Record<string, unknown>>;
	setOptions(values: Readonly<Record<string, unknown>>): void;
	openSettings(): void;
	run<T>(command: string, argument?: unknown): Promise<T | undefined>;
	// The label stands on the tab instead of the file name.
	open(uri: string, range: { start: VisionPlace; end: VisionPlace }, label?: string): unknown;
	copy(text: string): void;
	// The editor that has or had the focus, and whether it shows the annotations.
	active(): VisionEditor | undefined;
	annotated(shown: boolean): void;
	// Whether a tab still holds the file.
	opened(uri: string): boolean;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	readState(): string | null;
	writeState(value: string): void;
}
type VisionPlace = { readonly line: number; readonly character: number };
type VisionKind = 'usages' | 'inheritors' | 'author';
interface VisionDeclaration { line: number; name: string; kind: number; position: VisionPlace; usages: boolean; inheritors: boolean; author: string }
interface VisionItem extends VisionDeclaration { at: number; text: { usages: string; inheritors: string }; counted: boolean }
interface VisionInheritor { name: string; package: string; anonymous: boolean; module: string; kind: number; uri: string; range: { start: VisionPlace; end: VisionPlace } }

export const annotatedKey = 'rocketbrain.annotated';
export const annotateStorageKey = 'rocketbrain.workbench.annotations';
export const visionLanguages: readonly string[] = ['java', 'javascript', 'javascriptreact', 'typescript', 'typescriptreact'];
const visionKinds: readonly VisionKind[] = ['usages', 'inheritors', 'author'];
const visionTitles: Readonly<Record<VisionKind, string>> = { usages: 'Usages', inheritors: 'Inheritors', author: 'Code author' };
// InjectedTextCursorStops.None: the caret skips the text.
const visionNoCursorStop = 3;
// InlayHintKind.Parameter.
const visionParameterHint = 2;

// What stands beside a declaration and what in a line above it, each in the order of the original and no more than the page allows.
export function visionParts(item: { author: string; text: { usages: string; inheritors: string } }, options: Readonly<Record<string, unknown>>) {
	const parts = visionKinds.filter(kind => options[`vision.${kind}`] !== false).flatMap(kind => {
		const text = kind === 'author' ? item.author : item.text[kind], own = options[`vision.${kind}.position`];
		return text ? [{ kind, text, top: (own === 'top' || own === 'right' ? own : options['vision.position']) === 'top' }] : [];
	});
	const limit = (key: string) => typeof options[key] === 'number' ? options[key] as number : 5;
	return { beside: parts.filter(part => !part.top).slice(0, limit('vision.beside')), above: parts.filter(part => part.top).slice(0, limit('vision.above')) };
}

// Where a line has gone after edits; 0 when it was deleted.
export function visionMovedLine(line: number, changes: readonly VisionChange[]): number {
	// The changes of one edit do not overlap; from the bottom up none of them moves the place of another.
	for (const { range, text } of [...changes].sort((a, b) => b.range.startLineNumber - a.range.startLineNumber || b.range.startColumn - a.range.startColumn)) {
		const added = text.split('\n').length - 1;
		if (range.endLineNumber < line || range.endLineNumber === line && range.startLineNumber < line && range.endColumn === 1) {
			line += added - (range.endLineNumber - range.startLineNumber);
		} else if (range.startLineNumber < line && range.endLineNumber >= line) return 0;
		else if (range.startLineNumber === line && range.startColumn === 1 && range.endLineNumber === line && range.endColumn === 1) line += added;
	}
	return line;
}

function createVisionView(host: CodeVisionHost, editor: VisionEditor, act: (editor: VisionEditor, item: VisionItem, kind: VisionKind, anchor: HTMLElement) => void) {
	const document = host.root.ownerDocument, view = document.defaultView!, container = editor.getContainerDomNode();
	const decorations = editor.createDecorationsCollection();
	let items: VisionItem[] = [], zones: string[] = [], drawnAbove = '', token = 0, tries = 0, gone = false, stale = false, failed = 0;
	let readTimer: number | undefined, drawTimer: number | undefined, tip: HTMLElement | undefined, tipTimer: number | undefined, hovered: HTMLElement | undefined;

	const applies = () => {
		const model = editor.getModel(), options = host.options();
		return !gone && host.enabled() && !!model && model.uri.scheme === 'file' && visionLanguages.includes(model.getLanguageId()) &&
			visionKinds.some(kind => options[`vision.${kind}`] !== false) ? model : undefined;
	};
	const partClass = (index: number, kind: VisionKind) => `rb-vision rb-vision-${kind} rb-vision-at-${index}`;
	const draw = () => {
		view.clearTimeout(drawTimer); drawTimer = undefined;
		if (gone) return;
		const model = applies(), options = host.options(), beside: unknown[] = [], above: { line: number; index: number; parts: { kind: VisionKind; text: string }[] }[] = [];
		if (model) {
			const hidden = editor._getViewModel?.()?.getHiddenAreas?.() ?? [];
			const folded = (line: number) => hidden.some(area => line >= area.startLineNumber && line <= area.endLineNumber);
			for (const [index, item] of items.entries()) {
				// A folded method shows only its placeholder.
				if (item.at < 1 || item.at > model.getLineCount() || folded(item.at) || folded(item.at + 1)) continue;
				const parts = visionParts(item, options), end = model.getLineMaxColumn(item.at), start = Math.max(1, model.getLineFirstNonWhitespaceColumn(item.at));
				const range = { startLineNumber: item.at, startColumn: Math.min(start, end), endLineNumber: item.at, endColumn: end };
				const add = (content: string, inlineClassName: string) => beside.push({ range, options: { description: 'Rocketbrain code vision', showIfCollapsed: true,
					after: { content, inlineClassName, inlineClassNameAffectsLetterSpacing: true, cursorStops: visionNoCursorStop } } });
				for (const [place, part] of parts.beside.entries()) {
					add(' ', place ? 'rb-vision-gap rb-vision-next' : 'rb-vision-gap');
					// The icon stands in a piece of its own: only the name is underlined.
					if (part.kind === 'author') add(' ', `rb-vision-person ${partClass(index, part.kind)}`);
					add(part.text.replace(/ /g, ' '), partClass(index, part.kind));
				}
				if (parts.above.length) above.push({ line: item.at, index, parts: parts.above });
			}
		}
		decorations.set(beside);
		const offsets = above.map(row => editor.getOffsetForColumn?.(row.line, Math.max(1, model!.getLineFirstNonWhitespaceColumn(row.line))) ?? 0);
		const state = JSON.stringify([above, offsets]);
		if (state === drawnAbove) return;
		drawnAbove = state;
		editor.changeViewZones(accessor => {
			for (const id of zones) accessor.removeZone(id);
			zones = above.map((row, place) => {
				// The editor sets the display of the zone itself, so the row is an element of its own.
				const domNode = document.createElement('div'), rowNode = document.createElement('div');
				rowNode.className = 'rb-vision-above'; domNode.append(rowNode);
				rowNode.style.paddingLeft = `${Math.max(0, offsets[place])}px`;
				for (const part of row.parts) {
					const text = document.createElement('span');
					text.className = partClass(row.index, part.kind);
					text.textContent = part.text;
					if (part.kind === 'author') {
						const icon = document.createElement('span'); icon.className = 'rb-vision-person'; rowNode.append(icon);
					}
					rowNode.append(text);
				}
				return accessor.addZone({ afterLineNumber: row.line - 1, heightInLines: 1, domNode, showInHiddenAreas: true });
			});
		});
	};
	const drawSoon = () => { drawTimer ??= view.setTimeout(draw, 20); };

	async function count(model: VisionModel, version: number, own: number) {
		const options = host.options(), uri = model.uri.toString();
		const wanted = (item: VisionItem) => ({ usages: item.usages && options['vision.usages'] !== false, inheritors: item.inheritors && options['vision.inheritors'] !== false });
		for (;;) {
			if (own !== token || gone) return;
			const open = items.filter(item => !item.counted && (wanted(item).usages || wanted(item).inheritors));
			if (!open.length) return;
			const ranges = editor.getVisibleRanges();
			const item = open.find(one => ranges.some(range => one.at >= range.startLineNumber && one.at <= range.endLineNumber)) ?? open[0];
			const answer = await host.run<{ usages: string; inheritors: string }>('rocketbrain.codeVision.count', { uri, version, line: item.line, ...wanted(item) });
			if (own !== token || gone) return;
			item.counted = true;
			if (answer) { failed = 0; item.text = { usages: answer.usages, inheritors: answer.inheritors }; drawSoon(); }
			// The engine is not there yet; it tells when it is.
			else if (++failed >= 3) return;
		}
	}
	async function read() {
		const own = ++token, model = applies();
		failed = 0; stale = false;
		if (!model) { items = []; draw(); return; }
		const version = model.getVersionId(), uri = model.uri.toString(), options = host.options();
		const answer = await host.run<{ version: number; items: VisionDeclaration[] }>('rocketbrain.codeVision.declarations', { uri, version, author: options['vision.author'] !== false });
		if (own !== token || gone || editor.getModel() !== model || model.getVersionId() !== version) return;
		if (!answer || answer.version !== version) {
			// The extension may not know a text that was opened this moment.
			if (++tries <= 3) refresh(700);
			return;
		}
		tries = 0;
		// What is shown stays until it has been counted again.
		const named = (list: readonly VisionDeclaration[]) => {
			const seen = new Map<string, number>();
			return list.map(item => { const key = `${item.kind}:${item.name}`, nth = (seen.get(key) ?? 0) + 1; seen.set(key, nth); return `${key}:${nth}`; });
		};
		const before = named(items), old = new Map(items.map((item, index) => [before[index], item.text])), keys = named(answer.items);
		items = answer.items.map((item, index) => ({ ...item, at: item.line + 1, text: old.get(keys[index]) ?? { usages: '', inheritors: '' }, counted: false }));
		draw();
		await count(model, version, own);
	}
	function refresh(delay = 150) {
		view.clearTimeout(readTimer);
		readTimer = view.setTimeout(() => { readTimer = undefined; void read(); }, delay);
	}

	// The texts sit inside the editor's own lines, so the pointer is caught before the editor sees it.
	const partAt = (event: MouseEvent): HTMLElement | undefined => {
		const direct = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.rb-vision');
		if (direct) return direct;
		// The line above a declaration lies under the text layer.
		return zones.length ? (document.elementsFromPoint?.(event.clientX, event.clientY) ?? []).find(element => element.classList.contains('rb-vision')) as HTMLElement | undefined : undefined;
	};
	const told = (element: HTMLElement) => {
		const index = Number(/rb-vision-at-(\d+)/.exec(element.className)?.[1]), kind = visionKinds.find(one => element.classList.contains(`rb-vision-${one}`));
		return kind && items[index] ? { item: items[index], kind } : undefined;
	};
	const closeTip = () => { view.clearTimeout(tipTimer); tip?.remove(); tip = undefined; };
	const leave = () => { hovered?.classList.remove('rb-vision-hover'); hovered = undefined; closeTip(); };
	const swallow = (event: Event) => { event.preventDefault(); event.stopPropagation(); };
	const move = (event: MouseEvent) => {
		const element = partAt(event);
		if (element === hovered) return;
		leave();
		const part = element && told(element);
		if (!part) return;
		hovered = element; element!.classList.add('rb-vision-hover');
		if (part.kind !== 'author') return;
		tipTimer = view.setTimeout(() => {
			if (!hovered?.isConnected) return;
			const box = hovered.getBoundingClientRect();
			tip = document.createElement('div');
			tip.className = 'rb-vision-tip'; tip.setAttribute('role', 'tooltip'); tip.textContent = part.item.author;
			host.root.append(tip);
			tip.style.left = `${Math.max(4, box.left + box.width / 2 - tip.offsetWidth / 2)}px`;
			tip.style.top = `${Math.max(4, box.top - tip.offsetHeight - 6)}px`;
		}, 400);
	};
	const down = (event: MouseEvent) => { if (partAt(event)) swallow(event); };
	const click = (event: MouseEvent) => {
		const element = partAt(event), part = element && told(element);
		if (!part || event.button !== 0) return;
		swallow(event); closeTip();
		act(editor, part.item, part.kind, element!);
	};
	// A parameter name that the Java hints have put before an argument, and where that argument starts.
	const parameterAt = (event: MouseEvent) => {
		const model = editor.getModel();
		if (!host.enabled() || model?.getLanguageId() !== 'java') return undefined;
		const data = editor.getTargetAtClientPoint?.(event.clientX, event.clientY)?.detail?.injectedText?.options?.attachedData;
		const hint = (data as { item?: { hint?: { kind?: number; position?: { lineNumber: number; column: number } } } } | undefined)?.item?.hint;
		return hint?.kind === visionParameterHint && hint.position ? { uri: model.uri.toString(), line: hint.position.lineNumber - 1, character: hint.position.column - 1 } : undefined;
	};
	const context = (event: MouseEvent) => {
		const element = partAt(event), part = element && told(element), parameter = part ? undefined : parameterAt(event);
		if (parameter) {
			swallow(event); leave();
			const point = { x: event.clientX, y: event.clientY };
			void host.run<{ name: string; pattern: string }>('rocketbrain.java.hintedMethod', parameter).then(method => {
				if (gone) return;
				const excluded = host.options()['params.java.exclude'] as readonly string[];
				host.menu(point, 'Parameter Name Hints', [
					...method ? [{ title: `Disable Hints for Method '${method.name}'`, run: () => host.setOptions({ 'params.java.exclude': [...excluded, method.pattern] }) }] : [],
					{ title: 'Disable Hints', run: () => host.setOptions({ 'params.java': false }) },
					{ title: 'Hints Settings…', run: () => host.openSettings() }, '-',
					{ title: 'Show Parameter Name Hints on Completion' }]);
			});
			return;
		}
		if (!part) return;
		swallow(event); leave();
		host.menu({ x: event.clientX, y: event.clientY }, 'Code Vision', [
			{ title: `Hide \`Code Vision: ${visionTitles[part.kind]}\` Inlay Hints`, run: () => host.setOptions({ [`vision.${part.kind}`]: false }) },
			{ title: 'Hide All `Code Vision` Inlay Hints', run: () => host.setOptions(Object.fromEntries(visionKinds.map(kind => [`vision.${kind}`, false]))) },
			{ title: 'Configure…', run: () => host.openSettings() }]);
	};
	const pointer: [string, (event: MouseEvent) => void][] = [['mousemove', move], ['mouseleave', leave], ['mousedown', down], ['mouseup', down], ['click', click], ['contextmenu', context]];
	for (const [type, listener] of pointer) container.addEventListener(type, listener as EventListener, true);
	const listeners = [
		editor.onDidChangeModel(() => { items = []; tries = 0; draw(); refresh(50); }),
		editor.onDidChangeModelContent(event => {
			++token; tries = 0;
			items = items.flatMap(item => { const at = visionMovedLine(item.at, event.changes); return at ? [{ ...item, at }] : []; });
			// At once, so that what is typed at the end of a line stands before the hints.
			draw(); refresh(500);
		}),
		editor.onDidChangeHiddenAreas(drawSoon),
		editor.onDidScrollChange(leave),
		editor.onDidFocusEditorText(() => { if (stale) refresh(50); }),
	];
	return {
		refresh, draw,
		// Another file has changed, and with it perhaps the counts here.
		setStale() { stale = true; },
		dispose(alive = true) {
			if (gone) return;
			gone = true; ++token;
			view.clearTimeout(readTimer); view.clearTimeout(drawTimer); leave();
			for (const [type, listener] of pointer) container.removeEventListener(type, listener as EventListener, true);
			for (const listener of listeners) listener.dispose();
			if (!alive) return;
			decorations.clear();
			if (zones.length) editor.changeViewZones(accessor => { for (const id of zones) accessor.removeZone(id); });
		},
	};
}

// "Choose Implementation of Base (3 found)": the classes by name, their package beside them and the module at the right.
export function showVisionInheritors(host: Pick<CodeVisionHost, 'root'>, title: string, items: readonly VisionInheritor[], anchor: { left: number; bottom: number },
	actions: { open(item: VisionInheritor): void; all(): void }): () => void {
	const document = host.root.ownerDocument, view = document.defaultView!;
	const make = (tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const popup = make('div', 'rb-vision-choose'), header = make('div', 'rb-vision-choose-header'), list = make('div', 'rb-vision-choose-list');
	const previous = document.activeElement as HTMLElement | null;
	let selected = 0;
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', `Choose Implementation of ${title} (${items.length} found)`);
	const everything = make('button', 'codicon codicon-pin rb-vision-choose-all') as HTMLButtonElement;
	everything.type = 'button'; everything.title = 'Open as Tool Window'; everything.setAttribute('aria-label', everything.title);
	header.append(make('span', 'rb-vision-choose-title', popup.getAttribute('aria-label')!), everything);
	list.tabIndex = 0; list.setAttribute('role', 'listbox');
	const close = (focus = true) => {
		popup.remove(); document.removeEventListener('pointerdown', outside, true);
		if (focus) previous?.focus?.();
	};
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(false); };
	const choose = (index: number) => { close(false); actions.open(items[index]); };
	const select = (index: number) => {
		selected = (index + items.length) % items.length;
		for (const [place, row] of rows.entries()) row.setAttribute('aria-selected', String(place === selected));
		rows[selected]?.scrollIntoView?.({ block: 'nearest' });
	};
	const rows = items.map((item, index) => {
		const row = make('div', 'rb-vision-choose-row');
		row.setAttribute('role', 'option');
		const icon = item.anonymous ? 'symbol-class' : item.kind === 10 ? 'symbol-interface' : item.kind === 9 ? 'symbol-enum' : 'symbol-class';
		row.append(make('span', `codicon codicon-${icon}`), make('span', 'rb-vision-choose-name', item.name));
		if (item.package) row.append(make('span', 'rb-vision-choose-package', `(${item.package})`));
		row.append(make('span', 'rb-vision-choose-module', item.module), make('span', 'codicon codicon-folder rb-vision-choose-folder'));
		row.addEventListener('mousemove', () => { if (selected !== index) select(index); });
		row.addEventListener('click', () => choose(index));
		list.append(row);
		return row;
	});
	everything.addEventListener('click', () => { close(); actions.all(); });
	popup.addEventListener('keydown', event => {
		const page = 10;
		const step = ({ ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page } as Record<string, number>)[event.key];
		if (event.key === 'Escape') close();
		else if (event.key === 'Enter' && event.target !== everything) choose(selected);
		else if (event.key === 'Home') select(0);
		else if (event.key === 'End') select(items.length - 1);
		else if (step) select(Math.abs(step) === 1 ? selected + step : Math.max(0, Math.min(items.length - 1, selected + step)));
		else return;
		event.preventDefault(); event.stopPropagation();
	});
	popup.append(header, list);
	host.root.append(popup);
	popup.style.left = `${Math.max(8, Math.min(anchor.left, view.innerWidth - popup.offsetWidth - 8))}px`;
	popup.style.top = `${Math.max(8, Math.min(anchor.bottom, view.innerHeight - popup.offsetHeight - 8))}px`;
	document.addEventListener('pointerdown', outside, true);
	select(0); list.focus();
	return close;
}

// ---- Annotations ------------------------------------------------------------------------------------------------------------------
interface AnnotateCommit { id: string; author: string; email: string; time: number; committed: number; message: string; order: number; previous: { id: string } | null }
// The commit of every line, and where the line stood in it.
interface AnnotateAnswer { commits: AnnotateCommit[]; lines: number[]; places: number[]; root: string }
interface AnnotateRevision { uri: string; title: string; line: number }
type AnnotateColors = 'author' | 'order' | 'hide';
type AnnotateNames = 'initials' | 'last' | 'first' | 'full' | 'email';
export interface AnnotateState { revision: boolean; date: boolean; author: boolean; number: boolean; colors: AnnotateColors; names: AnnotateNames;
	whitespace: boolean; within: boolean; across: boolean; committed: boolean }
const annotateDefaults: Readonly<AnnotateState> = Object.freeze({ revision: false, date: true, author: true, number: false, colors: 'order', names: 'last',
	whitespace: true, within: false, across: false, committed: false });
const annotateColors: readonly (readonly [string, AnnotateColors])[] = [['Author', 'author'], ['Order', 'order'], ['Hide', 'hide']];
const annotateNames: readonly (readonly [string, AnnotateNames])[] = [['Initials', 'initials'], ['Last Name', 'last'], ['First Name', 'first'], ['Full Name', 'full'], ['Email', 'email']];

export function readAnnotateState(text: string | null | undefined): AnnotateState {
	const state: Record<string, unknown> = { ...annotateDefaults };
	try {
		const saved = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
		for (const key of ['revision', 'date', 'author', 'number', 'whitespace', 'within', 'across', 'committed']) if (typeof saved?.[key] === 'boolean') state[key] = saved[key];
		if (annotateColors.some(([, value]) => value === saved?.colors)) state.colors = saved!.colors;
		if (annotateNames.some(([, value]) => value === saved?.names)) state.names = saved!.names;
	} catch { /* What was saved is not read. */ }
	return state as unknown as AnnotateState;
}
export function annotateName(commit: { author: string; email: string }, names: AnnotateNames): string {
	const words = commit.author.trim().split(/\s+/).filter(Boolean);
	if (names === 'email') return commit.email || commit.author;
	if (names === 'full' || !words.length) return commit.author;
	if (names === 'initials') return words.map(word => [...word][0].toUpperCase()).join('');
	return names === 'first' ? words[0] : words.at(-1)!;
}
const annotateTwo = (value: number) => String(value).padStart(2, '0');
export function annotateDate(seconds: number, now = new Date()): string {
	const date = new Date(seconds * 1000), day = (from: Date, back: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() - back).getTime();
	const own = day(date, 0);
	return own === day(now, 0) ? 'Today' : own === day(now, 1) ? 'Yesterday' : `${date.getFullYear()}-${annotateTwo(date.getMonth() + 1)}-${annotateTwo(date.getDate())}`;
}
// What an edit does to the lines before Git has compared them again: new lines have no commit yet.
export function annotateMoved(lines: readonly number[], changes: readonly VisionChange[]): number[] {
	const moved = [...lines];
	for (const { range, text } of [...changes].sort((a, b) => b.range.startLineNumber - a.range.startLineNumber)) {
		const added = text.split('\n').length - 1, removed = range.endLineNumber - range.startLineNumber;
		if (added || removed) moved.splice(range.startLineNumber, removed, ...Array<number>(added).fill(-1));
	}
	return moved;
}

interface AnnotateKept { answer: AnnotateAnswer; lines: number[]; places: number[]; version: number }

function createAnnotations(host: CodeVisionHost, editor: VisionEditor, state: () => AnnotateState, setState: (next: Partial<AnnotateState>) => void,
	close: () => void, annotateNext: (revision: AnnotateRevision) => void) {
	const document = host.root.ownerDocument, view = document.defaultView!, container = editor.getContainerDomNode();
	const make = (tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const node = make('div', 'rb-annotate'), marked = editor.createDecorationsCollection();
	node.setAttribute('role', 'list'); node.setAttribute('aria-label', 'Annotations');
	let answer: AnnotateAnswer | undefined, lines: number[] = [], places: number[] = [], token = 0, gone = false, timer: number | undefined, balloonTimer: number | undefined;
	let balloon: HTMLElement | undefined, hovered = -1, widths: number[] = [], seen = -1;
	const request = () => { const { whitespace, within, across } = state(); return { whitespace, within, across }; };
	const uri = () => editor.getModel()?.uri.toString();

	const columns = (commit: AnnotateCommit): string[] => {
		const now = state();
		return [...now.revision ? [commit.id.slice(0, 8)] : [], ...now.date ? [annotateDate(now.committed ? commit.committed : commit.time)] : [],
			...now.author ? [annotateName(commit, now.names)] : [], ...now.number ? [String(commit.order + 1)] : []];
	};
	const measure = make('canvas', '') as HTMLCanvasElement;
	const widthOf = (text: string) => {
		const pen = measure.getContext?.('2d');
		if (!pen) return text.length * 7;
		pen.font = view.getComputedStyle(node).font || '12px sans-serif';
		return Math.ceil(pen.measureText(text).width);
	};
	const measureColumns = () => {
		const texts = answer?.commits.map(columns) ?? [];
		widths = (texts[0] ?? []).map((_, index) => Math.max(...texts.map(row => widthOf(row[index]))));
		// Six pixels at the left, six between two columns and five at the right.
		const width = widths.length ? widths.reduce((sum, value) => sum + value, 0) + 6 * widths.length + 5 : 12;
		node.style.width = `${width}px`;
		setEditorInset(editor, 'left', width);
	};
	const shade = (strength: number) => `color-mix(in srgb, var(--vscode-button-background, #3574f0) ${Math.round(16 + strength * 64)}%, transparent)`;
	const tint = (commit: AnnotateCommit): string => {
		const { colors } = state(), all = answer!.commits;
		if (colors === 'hide') return '';
		if (colors === 'author') {
			// By name, the first one strongest.
			const authors = [...new Set(all.map(one => one.author))].sort((a, b) => a.localeCompare(b));
			return shade(authors.length > 1 ? 1 - authors.indexOf(commit.author) / (authors.length - 1) : 1);
		}
		return shade(all.length > 1 ? commit.order / (all.length - 1) : 1);
	};
	const draw = () => {
		if (gone || !answer) return;
		const rows: HTMLElement[] = [], scrolled = editor.getScrollTop(), last = answer.commits.length - 1, heights: number[] = [];
		for (const range of editor.getVisibleRanges()) for (let line = range.startLineNumber; line <= range.endLineNumber; line++) {
			const index = lines[line - 1] ?? -1, commit = answer.commits[index];
			if (!commit) continue;
			const top = editor.getTopForLineNumber(line) - scrolled, row = make('div', 'rb-annotate-row'), bottom = editor.getTopForLineNumber(line + 1) - scrolled;
			row.setAttribute('role', 'listitem');
			row.dataset.commit = String(index); row.dataset.line = String(line);
			row.style.top = `${top}px`;
			// A soft-wrapped line, or one with a hint above the next, is higher. The text stays on its first line.
			if (bottom > top) { row.style.height = `${bottom - top}px`; heights.push(bottom - top); }
			row.style.background = tint(commit);
			row.classList.toggle('rb-annotate-newest', commit.order === last);
			row.classList.toggle('rb-annotate-same', index === hovered);
			for (const [place, text] of columns(commit).entries()) { const cell = make('span', 'rb-annotate-cell', text); cell.style.width = `${widths[place]}px`; row.append(cell); }
			rows.push(row);
		}
		if (heights.length) node.style.setProperty('--rb-annotate-line', `${Math.min(...heights)}px`);
		node.replaceChildren(...rows);
	};
	const mark = (index: number) => {
		if (index === hovered) return;
		hovered = index;
		for (const row of Array.from(node.children)) row.classList.toggle('rb-annotate-same', Number((row as HTMLElement).dataset.commit) === index);
		marked.set(index < 0 ? [] : lines.flatMap((one, place) => one === index ? [{ range: { startLineNumber: place + 1, startColumn: 1, endLineNumber: place + 1, endColumn: 1 },
			options: { description: 'Rocketbrain annotation', isWholeLine: true, className: 'rb-annotate-line', marginClassName: 'rb-annotate-line' } }] : []));
	};
	const closeBalloon = () => { view.clearTimeout(balloonTimer); balloonTimer = undefined; balloon?.remove(); balloon = undefined; };
	const log = (commit: AnnotateCommit) => { closeBalloon(); void host.run('rocketbrain.vcs.log.show', { root: answer!.root, commit: commit.id }); };
	const openBalloon = (commit: AnnotateCommit, point: { x: number; y: number }) => {
		closeBalloon();
		const when = new Date(commit.time * 1000), box = balloon = make('div', 'rb-annotate-balloon'), head = make('div', ''), link = make('button', 'rb-annotate-link', commit.id) as HTMLButtonElement;
		link.type = 'button'; link.addEventListener('click', () => log(commit));
		head.append('commit ', link);
		box.setAttribute('role', 'tooltip');
		box.append(head, make('div', '', `Author: ${commit.author} <${commit.email}>`),
			make('div', '', `Date: ${when.getFullYear()}-${annotateTwo(when.getMonth() + 1)}-${annotateTwo(when.getDate())} ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`),
			make('div', 'rb-annotate-message', commit.message));
		box.addEventListener('mouseenter', () => { view.clearTimeout(balloonTimer); balloonTimer = undefined; });
		box.addEventListener('mouseleave', () => closeBalloon());
		host.root.append(box);
		box.style.left = `${Math.max(8, Math.min(point.x + 4, view.innerWidth - box.offsetWidth - 8))}px`;
		box.style.top = `${point.y + 8 + box.offsetHeight > view.innerHeight - 8 ? Math.max(8, point.y - box.offsetHeight - 8) : point.y + 8}px`;
	};
	const rowAt = (event: Event) => (event.target as HTMLElement | null)?.closest?.<HTMLElement>('.rb-annotate-row') ?? undefined;
	const commitAt = (event: Event) => { const row = rowAt(event); return row ? answer?.commits[Number(row.dataset.commit)] : undefined; };
	node.addEventListener('mousemove', event => {
		const commit = commitAt(event);
		mark(commit ? answer!.commits.indexOf(commit) : -1);
		const point = { x: event.clientX, y: event.clientY };
		view.clearTimeout(balloonTimer);
		if (commit && balloon?.dataset.commit !== commit.id) balloonTimer = view.setTimeout(() => { openBalloon(commit, point); if (balloon) balloon.dataset.commit = commit.id; }, 400);
	});
	node.addEventListener('mouseleave', () => { mark(-1); view.clearTimeout(balloonTimer); balloonTimer = view.setTimeout(closeBalloon, 300); });
	node.addEventListener('wheel', event => { closeBalloon(); editor.setScrollTop(editor.getScrollTop() + event.deltaY); }, { passive: true });
	node.addEventListener('click', event => { const commit = commitAt(event); if (commit) log(commit); });
	const revision = async (commit: AnnotateCommit, line: number, previous: boolean) => {
		const opened = await host.run<{ uri: string; title: string }>('rocketbrain.vcs.annotationRevision', { uri: uri(), id: commit.id, previous });
		if (opened && !gone) annotateNext({ ...opened, line });
	};
	node.addEventListener('contextmenu', event => {
		event.preventDefault(); event.stopPropagation(); closeBalloon();
		const commit = commitAt(event), line = places[Number(rowAt(event)?.dataset.line) - 1] || 1, now = state(), flag = (title: string, key: keyof AnnotateState) => ({ title, checked: now[key] === true, run: () => setState({ [key]: !now[key] }) });
		host.menu({ x: event.clientX, y: event.clientY }, 'Annotations', [
			{ title: 'Close Annotations', run: close },
			{ title: 'Show Diff', run: commit && (() => void host.run('rocketbrain.vcs.annotationDiff', { uri: uri(), id: commit.id })) },
			{ title: 'View', rows: [flag('Revision', 'revision'), flag('Date', 'date'), flag('Author', 'author'), flag('Commit number', 'number'), '-',
				{ title: 'Colors', rows: annotateColors.map(([title, value]) => ({ title, checked: now.colors === value, run: () => setState({ colors: value }) })) },
				{ title: 'Names', rows: annotateNames.map(([title, value]) => ({ title, checked: now.names === value, run: () => setState({ names: value }) })) }, '-',
				{ title: 'Show Diff On Hover', checked: true }] },
			{ title: 'Copy Revision Number', run: commit && (() => host.copy(commit.id)) }, '-',
			{ title: 'Annotate Revision', run: commit && (() => void revision(commit, line, false)) },
			{ title: 'Annotate Previous Revision', run: commit?.previous ? () => void revision(commit, line, true) : undefined },
			{ title: 'Show in File History' },
			{ title: 'Options', rows: [flag('Ignore Whitespaces', 'whitespace'), flag('Detect Movements Within File', 'within'), flag('Detect Movements Across Files', 'across'),
				flag('Show Commit Timestamp', 'committed')] }]);
	});

	async function read(): Promise<boolean> {
		const own = ++token, model = editor.getModel(), version = model?.getVersionId();
		const found = model ? await host.run<AnnotateAnswer>('rocketbrain.vcs.annotate', { uri: model.uri.toString(), options: request() }) : undefined;
		if (own !== token || gone) return !gone;
		if (!found || editor.getModel() !== model) return false;
		// A text changed meanwhile is compared again in a moment.
		if (model!.getVersionId() !== version) return true;
		answer = found; lines = [...found.lines]; places = [...found.places ?? []]; seen = version!; hovered = -1; marked.set([]);
		measureColumns(); draw();
		return true;
	}
	const soon = (delay: number) => { view.clearTimeout(timer); timer = view.setTimeout(() => { void read().then(shown => { if (!shown) close(); }); }, delay); };
	const listeners = [
		editor.onDidScrollChange(() => { closeBalloon(); draw(); }), editor.onDidLayoutChange(draw), editor.onDidChangeHiddenAreas(draw),
		editor.onDidChangeModelContent(event => { closeBalloon(); ++token; lines = annotateMoved(lines, event.changes); places = annotateMoved(places, event.changes); seen = editor.getModel()?.getVersionId() ?? -1; mark(-1); draw(); soon(600); }),
	];
	return {
		keep: (): AnnotateKept | undefined => answer && { answer, lines, places, version: seen },
		async open(kept?: AnnotateKept): Promise<boolean> {
			if (view.getComputedStyle(container).position === 'static') container.style.position = 'relative';
			container.append(node);
			// A tab that comes back shows what it had at once.
			if (kept && kept.version === editor.getModel()?.getVersionId()) { ({ answer, lines, places, version: seen } = kept); measureColumns(); draw(); }
			return read();
		},
		refresh: () => soon(50),
		redraw() { measureColumns(); draw(); },
		dispose(alive = true) {
			if (gone) return;
			gone = true; ++token;
			view.clearTimeout(timer); closeBalloon();
			for (const listener of listeners) listener.dispose();
			node.remove();
			if (alive) { marked.clear(); setEditorInset(editor, 'left', 0); }
		},
	};
}

export function createCodeVision(host: CodeVisionHost) {
	const visions = new Map<VisionEditor, ReturnType<typeof createVisionView>>(), columns = new Map<VisionEditor, { uri: string; view: ReturnType<typeof createAnnotations> }>();
	const watched = new Map<VisionEditor, VisionDisposable[]>(), view = host.root.ownerDocument.defaultView!;
	let state = readAnnotateState(host.readState()), gone = false, closeChooser: ((focus?: boolean) => void) | undefined, idle: number | undefined;

	const tell = () => { const editor = host.active(); host.annotated(!!editor && columns.has(editor)); };
	// The files an editor annotates. A tab that comes to the front again has its column, until it is closed there or the tab is.
	const annotated = new Map<VisionEditor, Map<string, AnnotateKept | undefined>>();
	const hideColumn = (editor: VisionEditor, alive = true) => {
		const column = columns.get(editor), files = annotated.get(editor);
		if (!column) return;
		if (files?.has(column.uri)) files.set(column.uri, column.view.keep());
		columns.delete(editor); column.view.dispose(alive); tell();
	};
	const closeColumn = (editor: VisionEditor) => { const column = columns.get(editor); if (column) annotated.get(editor)?.delete(column.uri); hideColumn(editor); };
	const setState = (next: Partial<AnnotateState>) => {
		const again = ['whitespace', 'within', 'across'].some(key => key in next);
		state = { ...state, ...next };
		host.writeState(JSON.stringify(state));
		for (const { view: column } of columns.values()) if (again) column.refresh(); else column.redraw();
	};
	async function openColumn(editor: VisionEditor): Promise<boolean> {
		const uri = editor.getModel()?.uri.toString();
		if (!uri || columns.has(editor) || gone) return false;
		const column = createAnnotations(host, editor, () => state, setState, () => closeColumn(editor), next => {
			const at = { line: next.line - 1, character: 0 };
			void Promise.resolve(host.open(next.uri, { start: at, end: at }, next.title)).then(() => {
				const other = host.editors().find(one => one.getModel()?.uri.toString() === next.uri);
				if (other && !columns.has(other)) void openColumn(other);
			});
		});
		const files = annotated.get(editor) ?? new Map<string, AnnotateKept | undefined>(), kept = files.get(uri);
		annotated.set(editor, files.set(uri, kept));
		columns.set(editor, { uri, view: column }); tell();
		const shown = await column.open(kept);
		if (!shown && columns.get(editor)?.view === column) closeColumn(editor);
		return shown;
	}
	const restoreColumn = (editor: VisionEditor) => {
		const uri = editor.getModel()?.uri.toString(), column = columns.get(editor);
		if (column && column.uri !== uri) hideColumn(editor);
		if (uri && host.opened(uri) && annotated.get(editor)?.has(uri)) void openColumn(editor);
	};
	const toggle = (editor: VisionEditor) => columns.has(editor) ? (closeColumn(editor), Promise.resolve(false)) : openColumn(editor);

	const act = (editor: VisionEditor, item: VisionItem, kind: VisionKind, anchor: HTMLElement) => {
		if (kind === 'author') { void toggle(editor); return; }
		const model = editor.getModel(), box = anchor.getBoundingClientRect();
		if (!model) return;
		const enter = () => { editor.setPosition({ lineNumber: item.at + item.position.line - item.line, column: item.position.character + 1 }); editor.focus(); };
		if (kind === 'usages') {
			enter();
			void host.run(model.getLanguageId() === 'java' ? 'rocketbrain.java.showUsagesPopup' : 'editor.action.referenceSearch.trigger');
			return;
		}
		void host.run<{ title: string; items: VisionInheritor[] }>('rocketbrain.codeVision.inheritors', { uri: model.uri.toString(), version: model.getVersionId(), line: item.line }).then(found => {
			if (gone || !found?.items.length) return;
			const open = (one: VisionInheritor) => host.open(one.uri, one.range);
			closeChooser?.(false);
			if (found.items.length === 1) open(found.items[0]);
			else closeChooser = showVisionInheritors(host, found.title, found.items, { left: box.left, bottom: box.bottom + 2 }, { open, all: () => { enter(); void host.run('references-view.findImplementations'); } });
		});
	};
	// The counts in the other editors follow once the typing has stopped.
	const edited = (editor: VisionEditor) => {
		for (const [other, vision] of visions) if (other !== editor) vision.setStale();
		view.clearTimeout(idle);
		idle = view.setTimeout(() => { for (const [other, vision] of visions) if (other !== editor) vision.refresh(0); }, 2000);
	};
	const leave = (editor: VisionEditor, alive: boolean) => {
		for (const listener of watched.get(editor) ?? []) listener.dispose();
		watched.delete(editor);
		visions.get(editor)?.dispose(alive); visions.delete(editor);
		hideColumn(editor, alive);
	};
	// After the editors on screen have changed, or a setting that decides about them.
	const update = () => {
		if (gone) return;
		const shown = new Set(host.editors().filter(editor => typeof editor.createDecorationsCollection === 'function' && typeof editor.onDidChangeModelContent === 'function'));
		for (const editor of [...watched.keys()]) if (!shown.has(editor)) leave(editor, true);
		for (const [editor, files] of [...annotated]) {
			for (const uri of [...files.keys()]) if (!host.opened(uri)) files.delete(uri);
			if (!files.size) annotated.delete(editor);
		}
		for (const editor of shown) {
			if (watched.has(editor)) continue;
			watched.set(editor, [
				editor.onDidDispose(() => leave(editor, false)),
				editor.onDidChangeModelContent(() => edited(editor)),
				// The column belongs to the file, not to the editor that another file opens in.
				editor.onDidChangeModel(() => restoreColumn(editor)),
			]);
			const vision = createVisionView(host, editor, act);
			visions.set(editor, vision); vision.refresh();
			restoreColumn(editor);
		}
		tell();
	};
	return {
		update,
		// The gutter menu names the file it was opened on.
		annotate(uri?: string): Promise<boolean> {
			const active = host.active(), matches = (editor: VisionEditor | undefined) => !!editor && (uri === undefined || editor.getModel()?.uri.toString() === uri);
			const editor = [active, ...host.editors()].find(one => matches(one) && host.editors().includes(one!));
			return editor ? toggle(editor) : Promise.resolve(false);
		},
		// The settings were changed, a commit was made or the Java engine has read the project.
		refresh() { update(); for (const vision of visions.values()) { vision.draw(); vision.refresh(50); } for (const { view: column } of columns.values()) column.refresh(); },
		dispose() { if (gone) return; gone = true; view.clearTimeout(idle); closeChooser?.(false); for (const editor of [...watched.keys()]) leave(editor, true); },
	};
}
// END ROCKETBRAIN CODE VISION
