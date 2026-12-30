import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ContextKeyExpr } from '../../platform/contextkey/common/contextkey.js';

// BEGIN ROCKETBRAIN IMPORT HINT
// The auto-import hint of IntelliJ IDEA 2026.3 (docs/desktop-03420-import-hint.md): above a class name the Java engine cannot resolve,
// "Import class…", the class that would be imported and Alt+Enter. The link imports that class; Alt+Enter imports it too, or lists the
// classes first when there are more. The extension finds the classes (src/java/import-hint-vscode.js); this draws.

type ImportHintDisposable = { dispose(): void };
interface ImportHintPosition { lineNumber: number; column: number }
interface ImportHintModel { readonly uri: { toString(): string }; getLanguageId(): string; getVersionId(): number }
// The part of ICodeEditor that is used here.
export interface ImportHintEditor {
	getModel(): ImportHintModel | null;
	getPosition(): ImportHintPosition | null;
	getDomNode(): HTMLElement | null;
	getVisibleRanges(): readonly { startLineNumber: number; endLineNumber: number }[];
	getScrolledVisiblePosition(position: ImportHintPosition): { top: number; left: number; height: number } | null;
	hasTextFocus(): boolean;
	executeEdits?(source: string, edits: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string }[]): boolean;
	pushUndoStop?(): boolean;
	popUndoStop?(): boolean;
	getScrollTop?(): number;
	setScrollTop?(top: number): void;
	getTopForLineNumber?(line: number): number;
	createDecorationsCollection(): { set(decorations: unknown[]): unknown; clear(): void };
	onDidChangeCursorPosition(listener: () => void): ImportHintDisposable;
	onDidChangeModelContent(listener: () => void): ImportHintDisposable;
	onDidScrollChange(listener: () => void): ImportHintDisposable;
	onDidLayoutChange(listener: () => void): ImportHintDisposable;
	onDidChangeModel(listener: () => void): ImportHintDisposable;
	onDidDispose(listener: () => void): ImportHintDisposable;
}
export interface ImportHintHost {
	readonly root: HTMLElement;
	// The plain code editor in front.
	editor(): ImportHintEditor | undefined;
	// Java mode, with Settings > Editor > General > Auto Import > Show auto-import tooltip for Classes.
	enabled(): boolean;
	// The same for Static methods and fields.
	statics?(): boolean;
	run<T>(command: string, argument?: unknown): Promise<T | undefined>;
	// Whether View > Active Editor > Show Import Popups is on for the file in front.
	popups(on: boolean): void;
}
// kind: a static method or a static field; a class has none.
export interface ImportHintItem { line: number; character: number; end: number; name: string; kind?: 'method' | 'constant'; candidates: string[] }
export interface ImportHintEdit { uri: string; version: number; edits: { from: [number, number]; to: [number, number]; text: string }[]; joins?: boolean }
interface ImportHintShown { item: ImportHintItem; uri: string; box: HTMLElement }

export const importPopupsCommand = 'rocketbrain.desktop.editor.importPopups';
export const importPopupsKey = 'rocketbrain.view.importPopups';

const importHintWords = { class: ['Import class…', 'Class to Import', 'symbol-class'], method: ['Import static method…', 'Method to Import', 'symbol-method'], constant: ['Import static constant…', 'Constant to Import', 'symbol-constant'] } as const;
/** What can be left out so that a class or a member is offered no more: the name, then what is around it. The first part of a package alone is nothing. */
export function excludableNames(name: string): string[] { const found = [name]; for (let at = name.lastIndexOf('.'); at > name.indexOf('.'); at = name.lastIndexOf('.', at - 1)) found.push(name.slice(0, at)); return found; }
export const excludedNamesKey = 'rocketbrain.java.autoImport.exclude';

/** The name that gets the hint: one on the caret line, else the nearest that has only one class to import, else the nearest. */
export function importHintChoice(items: readonly ImportHintItem[], caret: { line: number; character: number }, skipped: (item: ImportHintItem) => boolean = () => false): ImportHintItem | undefined {
	const open = items.filter(item => item.candidates.length && !skipped(item)), onLine = open.filter(item => item.line === caret.line);
	if (onLine.length) return onLine.find(item => item.end >= caret.character) ?? onLine.at(-1);
	const nearest = (list: ImportHintItem[]) => [...list].sort((a, b) => Math.abs(a.line - caret.line) - Math.abs(b.line - caret.line) || a.line - b.line || a.character - b.character)[0];
	return nearest(open.filter(item => item.candidates.length === 1)) ?? nearest(open);
}

export function connectImportHint(host: ImportHintHost): { refresh(uri?: string): void; readonly shown: ImportHintItem | undefined; dispose(): void } {
	const document = host.root.ownerDocument, view = document.defaultView!;
	let editor: ImportHintEditor | undefined, node: HTMLElement | undefined, listeners: ImportHintDisposable[] = [], timer: number | undefined;
	let asked = 0, shown: ImportHintShown | undefined, marks: ReturnType<ImportHintEditor['createDecorationsCollection']> | undefined, disposed = false;
	// Names whose hint Escape or a closed list put away, by file, until the file changes; files where Show Import Popups is off.
	const skipped = new Map<string, Set<string>>(), off = new Set<string>();
	const keyOf = (item: ImportHintItem) => `${item.line}:${item.character}:${item.name}`;
	const uriOf = (target = editor) => target?.getModel()?.uri.toString();
	const make = (tag: string, className: string, text?: string) => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };

	function hide(): void { shown?.box.remove(); shown = undefined; marks?.clear(); }
	function skip(item: ImportHintItem, uri: string): void { const all = skipped.get(uri) ?? new Set<string>(); all.add(keyOf(item)); skipped.set(uri, all); }
	// Above the name, the point of the hint at its first letter; below the line when there is no room above it.
	function place(): void {
		if (!shown || !editor) return;
		const frame = editor.getDomNode()?.getBoundingClientRect(), at = editor.getScrolledVisiblePosition({ lineNumber: shown.item.line + 1, column: shown.item.character + 1 });
		if (!frame || !at || at.top < 0 || at.top + at.height > frame.height) { shown.box.hidden = true; return; }
		shown.box.hidden = false;
		const { offsetWidth: width, offsetHeight: height } = shown.box, top = frame.top + at.top, isAbove = top - height - 8 >= frame.top;
		shown.box.classList.toggle('rb-import-hint-below', !isAbove);
		shown.box.style.left = `${Math.max(4, Math.min(frame.left + at.left - 18, view.innerWidth - width - 4))}px`;
		shown.box.style.top = `${isAbove ? top - height - 8 : top + at.height + 8}px`;
	}
	function show(item: ImportHintItem, uri: string): void {
		if (shown && shown.uri === uri && keyOf(shown.item) === keyOf(item) && shown.item.candidates.join() === item.candidates.join()) { place(); return; }
		hide();
		const box = make('div', 'rb-import-hint'), link = make('span', 'rb-import-hint-link', importHintWords[item.kind ?? 'class'][0]);
		box.setAttribute('role', 'tooltip');
		link.setAttribute('role', 'link');
		box.append(link, make('span', 'rb-import-hint-name', `${item.candidates[0]}${item.kind === 'method' ? '()' : ''}?`), make('span', 'rb-import-hint-key', 'Alt+Enter'));
		// The editor keeps the focus; the link imports the class it names (_local/qa-0342/observed.md).
		box.addEventListener('mousedown', event => event.preventDefault());
		link.addEventListener('click', () => void accept(0));
		host.root.append(box);
		shown = { item, uri, box };
		marks ??= editor?.createDecorationsCollection();
		marks?.set([{ range: { startLineNumber: item.line + 1, startColumn: item.character + 1, endLineNumber: item.line + 1, endColumn: item.end + 1 },
			options: { description: 'rb-import-hint', inlineClassName: 'rb-import-hint-ref' } }]);
		place();
	}

	async function ask(): Promise<void> {
		const own = ++asked, current = host.editor();
		if (current !== editor) attach(current); else listen(current);
		const model = current?.getModel(), uri = uriOf(current), caret = current?.getPosition(), ranges = current?.getVisibleRanges() ?? [];
		if (!current || !model || !uri || !caret || !ranges.length || model.getLanguageId() !== 'java' || off.has(uri)) { hide(); return; }
		const kinds = [...host.enabled() ? ['class'] : [], ...host.statics?.() ? ['static'] : []]; if (!kinds.length) { hide(); return; }
		const version = model.getVersionId(), lines = [ranges[0].startLineNumber - 1, ranges[ranges.length - 1].endLineNumber - 1];
		const answer = await host.run<{ version: number; items: ImportHintItem[] }>('rocketbrain.java.importHint.candidates', { uri, lines, caret: caret.lineNumber - 1, kinds });
		if (disposed || own !== asked || editor !== current || current.getModel() !== model || model.getVersionId() !== version || answer?.version !== version) return;
		const hidden = skipped.get(uri), now = current.getPosition() ?? caret;
		const item = importHintChoice(Array.isArray(answer.items) ? answer.items : [], { line: now.lineNumber - 1, character: now.column - 1 }, candidate => hidden?.has(keyOf(candidate)) ?? false);
		if (item) show(item, uri); else hide();
	}
	function refresh(uri?: string): void {
		if (disposed || uri !== undefined && uri !== uriOf(host.editor())) return;
		if (timer !== undefined) view.clearTimeout(timer);
		timer = view.setTimeout(() => { timer = undefined; void ask(); }, 250);
	}

	// Alt+Enter imports the class of the hint, wherever the caret is; with more than one class the list comes first.
	async function accept(chosen?: number): Promise<void> {
		const now = shown;
		if (!now) return;
		const { item, uri } = now;
		hide();
		if (chosen === undefined && item.candidates.length > 1) {
			const places = await host.run<{ where?: string; isLibrary?: boolean }[]>('rocketbrain.java.importHint.places', { uri, names: item.candidates.map(name => item.kind ? name.slice(0, name.lastIndexOf('.')) : name) }) ?? [];
			const [, title, icon] = importHintWords[item.kind ?? 'class'], rows = item.candidates.map((name, index) => ({ label: `${item.name}${item.kind === 'method' ? '()' : ''}`, ...item.kind ? { icon } : {}, more: excludableNames(name).map(own => `Exclude '${own}' from auto-import`), detail: `(of ${name.slice(0, name.lastIndexOf('.'))})`, where: places[index]?.where || undefined, isLibrary: places[index]?.isLibrary === true }));
			const answer = await host.run<{ row?: number; more?: number }>('rocketbrain.desktop.targets.choose', { title, rows, withoutFind: true });
			// A list closed without a choice puts the hint of the name away, as in the original.
			if (typeof answer?.row !== 'number') { skip(item, uri); return; }
			// What is left out is shown in the settings first, where it can still be taken back.
			if (typeof answer.more === 'number') { await host.run('rocketbrain.desktop.settingsDialog', { page: 'editor-auto-import', settingKey: excludedNamesKey, added: excludableNames(item.candidates[answer.row])[answer.more] }); refresh(); return; }
			chosen = answer.row;
		}
		await host.run('rocketbrain.java.importHint.apply', { uri, line: item.line, character: item.character, end: item.end, fqn: item.candidates[chosen ?? 0] });
		refresh();
	}
	const keys = (event: KeyboardEvent) => {
		if (!shown || !editor?.hasTextFocus() || shown.box.hidden) return;
		if (event.key === 'Enter' && event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey) { event.preventDefault(); event.stopPropagation(); void accept(); }
		else if (event.key === 'Escape' && !event.altKey && !event.ctrlKey && !event.shiftKey) { skip(shown.item, shown.uri); hide(); }
	};

	// Code OSS draws a new node for each file it shows in the same editor, so the keys are listened to on the node of now.
	function listen(next: ImportHintEditor | undefined): void {
		const now = next?.getDomNode() ?? undefined;
		if (now === node) return;
		node?.removeEventListener('keydown', keys, true);
		node = now;
		node?.addEventListener('keydown', keys, true);
	}
	function attach(next: ImportHintEditor | undefined): void {
		for (const listener of listeners) listener.dispose();
		hide(); marks = undefined; listeners = []; editor = next;
		listen(next);
		host.popups(!off.has(uriOf(next) ?? ''));
		if (!next) return;
		listeners = [
			next.onDidChangeCursorPosition(() => refresh()),
			next.onDidChangeModelContent(() => { const uri = uriOf(next); if (uri) skipped.delete(uri); hide(); refresh(); }),
			next.onDidScrollChange(() => { place(); refresh(); }),
			next.onDidLayoutChange(() => place()),
			next.onDidChangeModel(() => { hide(); listen(next); host.popups(!off.has(uriOf(next) ?? '')); refresh(); }),
			next.onDidDispose(() => { if (editor === next) attach(undefined); }),
		];
	}

	const toggle = CommandsRegistry.registerCommand(importPopupsCommand, () => {
		const current = host.editor(), uri = uriOf(current);
		if (!uri) return;
		if (off.has(uri)) off.delete(uri); else off.add(uri);
		if (current !== editor) attach(current);
		host.popups(!off.has(uri));
		if (off.has(uri)) hide(); else refresh();
	});
	const changed = CommandsRegistry.registerCommand('rocketbrain.desktop.importHint.refresh', (_accessor, uri?: string) => refresh(typeof uri === 'string' ? uri : undefined));
	// Imports that come by themselves (src/java/auto-import-vscode.js). joins: they belong to the change before them, so that one Undo takes both back. The lines one sees stay where they are.
	const edit = CommandsRegistry.registerCommand('rocketbrain.desktop.importHint.edit', (_accessor, request?: ImportHintEdit) => {
		const current = host.editor(), model = current?.getModel(); if (!current?.executeEdits || !model || !request || model.uri.toString() !== request.uri || model.getVersionId() !== request.version || !Array.isArray(request.edits)) return false;
		const place = () => { const caret = current.getPosition(), top = caret && current.getTopForLineNumber?.(caret.lineNumber), scrolled = current.getScrollTop?.(); return top === undefined || top === null || scrolled === undefined ? undefined : top - scrolled; }, before = place(), isScrolled = (current.getScrollTop?.() ?? 0) > 0;
		if (request.joins) current.popUndoStop?.(); else current.pushUndoStop?.();
		const done = current.executeEdits('rocketbrain.imports', request.edits.map(({ from, to, text }) => ({ range: { startLineNumber: from[0] + 1, startColumn: from[1] + 1, endLineNumber: to[0] + 1, endColumn: to[1] + 1 }, text }))); current.pushUndoStop?.();
		const after = place(); if (isScrolled && before !== undefined && after !== undefined && after !== before) current.setScrollTop?.(current.getScrollTop!() + after - before); return done;
	});
	const row = MenuRegistry.addCommand({ id: importPopupsCommand, title: 'Show Import Popups', precondition: ContextKeyExpr.deserialize('editorIsOpen'), toggled: ContextKeyExpr.deserialize(importPopupsKey) });
	refresh();
	return {
		refresh,
		get shown() { return shown?.item; },
		dispose(): void {
			disposed = true;
			if (timer !== undefined) view.clearTimeout(timer);
			attach(undefined);
			for (const item of [toggle, changed, edit, row]) item.dispose();
		},
	};
}

// ----- Exclude from auto-import and completion, on the page Auto Import: names, each for the IDE or for the project alone

export interface ExcludedNames { ide: string[]; project: string[] }
export interface ExcludedNamesHost { label: string; height?: number; usable: boolean; hasProject: boolean; value(): ExcludedNames; stage(next: ExcludedNames): void }
export function createExcludedNames(document: Document, state: { at?: number }, host: ExcludedNamesHost): HTMLElement {
	const make = <T extends keyof HTMLElementTagNameMap>(tag: T, className: string, text?: string): HTMLElementTagNameMap[T] => { const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const box = make('div', 'rb-settings-list-box'), tools = make('div', 'rb-settings-list-tools'), items = make('div', 'rb-settings-list-items'); if (host.height) { box.style.boxSizing = 'border-box'; box.style.minHeight = box.style.height = `${host.height}px`; }
	const tool = (label: string, icon: string, run: () => void) => { const button = make('button', `rb-file-colors-tool codicon codicon-${icon}`); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); button.addEventListener('click', run); tools.append(button); return button; };
	let rows: { name: string; isProject: boolean }[] = [];
	const read = () => { const { ide, project } = host.value(); rows = [...ide.map(name => ({ name, isProject: false })), ...project.map(name => ({ name, isProject: true }))]; state.at = rows.length ? Math.min(state.at ?? -1, rows.length - 1) : undefined; };
	const save = (next: typeof rows, at?: { name: string; isProject: boolean }) => { const names = (isProject: boolean) => next.filter(row => row.isProject === isProject).map(row => row.name); host.stage({ ide: names(false), project: names(true) }); read(); if (at) state.at = rows.findIndex(row => row.name === at.name && row.isProject === at.isProject); draw(); items.focus({ preventScroll: true }); };
	const mark = (index: number) => { state.at = index; [...items.children].forEach((row, at) => row.setAttribute('aria-selected', String(at === index))); remove.disabled = !host.usable || index < 0; };
	// The line of a new name, or of a chosen one in its place. Enter or leaving it keeps the name, Escape drops it.
	const write = (index?: number) => {
		const input = make('input', 'rb-settings-input rb-settings-list-edit'), old = index === undefined ? undefined : items.children[index]; input.type = 'text'; input.setAttribute('aria-label', `${index === undefined ? 'New' : 'Changed'} entry in ${host.label}`); let done = false;
		const finish = (keep: boolean) => {
			if (done) return; done = true; const name = input.value.trim(), before = index === undefined ? undefined : rows[index], isProject = before?.isProject ?? false;
			if (keep && name && name !== before?.name && !rows.some(row => row.name === name && row.isProject === isProject)) { const own = { name, isProject }; save(before ? rows.map(row => row === before ? own : row) : [...rows, own], own); } else { draw(); if (!keep) items.focus({ preventScroll: true }); }
		};
		input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); finish(true); } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); } }); input.addEventListener('blur', () => finish(true));
		if (old && index !== undefined) { input.value = rows[index].name; items.replaceChild(input, old); } else items.append(input); input.scrollIntoView?.({ block: 'nearest' }); input.focus({ preventScroll: true }); input.select?.();
	};
	const add = tool('Add', 'add', () => write()), remove = tool('Remove', 'remove', () => { const at = state.at ?? -1; if (at >= 0) { state.at = Math.min(at, rows.length - 2); save(rows.filter((_, index) => index !== at)); } }); tools.setAttribute('role', 'toolbar'); add.disabled = !host.usable;
	function draw(): void {
		items.replaceChildren(...rows.map((row, index) => {
			const line = make('div', 'rb-settings-list-item rb-ex-row'), scope = make('select', 'rb-ex-scope'); line.setAttribute('role', 'option'); scope.setAttribute('aria-label', `Where ${row.name} is left out`); scope.disabled = !host.usable;
			for (const label of ['IDE', 'Project']) { const choice = make('option', '', label); choice.value = label; choice.disabled = label === 'Project' && !host.hasProject; scope.append(choice); } scope.value = row.isProject ? 'Project' : 'IDE';
			scope.addEventListener('change', () => { const own = { name: row.name, isProject: scope.value === 'Project' }; save([...rows.filter(other => other !== row && !(other.name === own.name && other.isProject === own.isProject)), own], own); });
			line.append(make('span', 'rb-ex-name', row.name), scope); line.addEventListener('mousedown', () => mark(index)); line.addEventListener('dblclick', event => { if (host.usable && event.target !== scope) write(index); }); return line;
		})); mark(state.at ?? -1);
	}
	items.setAttribute('role', 'listbox'); items.setAttribute('aria-label', host.label); items.tabIndex = 0;
	items.addEventListener('keydown', event => {
		if (['INPUT', 'SELECT'].includes((event.target as Element | null)?.nodeName ?? '')) return; const at = state.at ?? -1, next = at + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0);
		if (event.key === 'Delete' && at >= 0 && host.usable) remove.click(); else if (event.key === 'F2' && at >= 0 && host.usable) write(at); else if (next !== at && next >= 0 && next < rows.length) { mark(next); items.children[next].scrollIntoView?.({ block: 'nearest' }); } else return; event.preventDefault();
	});
	read(); draw(); box.append(tools, items); return box;
}
// END ROCKETBRAIN IMPORT HINT
