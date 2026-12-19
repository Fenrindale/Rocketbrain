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
	run<T>(command: string, argument?: unknown): Promise<T | undefined>;
	// Whether View > Active Editor > Show Import Popups is on for the file in front.
	popups(on: boolean): void;
}
export interface ImportHintItem { line: number; character: number; end: number; name: string; candidates: string[] }
interface ImportHintShown { item: ImportHintItem; uri: string; box: HTMLElement }

export const importPopupsCommand = 'rocketbrain.desktop.editor.importPopups';
export const importPopupsKey = 'rocketbrain.view.importPopups';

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
		const box = make('div', 'rb-import-hint'), link = make('span', 'rb-import-hint-link', 'Import class…');
		box.setAttribute('role', 'tooltip');
		link.setAttribute('role', 'link');
		box.append(link, make('span', 'rb-import-hint-name', `${item.candidates[0]}?`), make('span', 'rb-import-hint-key', 'Alt+Enter'));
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
		if (!current || !model || !uri || !caret || !ranges.length || model.getLanguageId() !== 'java' || !host.enabled() || off.has(uri)) { hide(); return; }
		const version = model.getVersionId(), lines = [ranges[0].startLineNumber - 1, ranges[ranges.length - 1].endLineNumber - 1];
		const answer = await host.run<{ version: number; items: ImportHintItem[] }>('rocketbrain.java.importHint.candidates', { uri, lines, caret: caret.lineNumber - 1 });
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
			const places = await host.run<{ where?: string; isLibrary?: boolean }[]>('rocketbrain.java.importHint.places', { uri, names: item.candidates }) ?? [];
			const rows = item.candidates.map((name, index) => ({ label: item.name, detail: `(of ${name.slice(0, name.lastIndexOf('.'))})`, where: places[index]?.where || undefined, isLibrary: places[index]?.isLibrary === true }));
			const answer = await host.run<{ row?: number }>('rocketbrain.desktop.targets.choose', { title: 'Class to Import', rows, withoutFind: true });
			// A list closed without a choice puts the hint of the name away, as in the original.
			if (typeof answer?.row !== 'number') { skip(item, uri); return; }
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
	const row = MenuRegistry.addCommand({ id: importPopupsCommand, title: 'Show Import Popups', precondition: ContextKeyExpr.deserialize('editorIsOpen'), toggled: ContextKeyExpr.deserialize(importPopupsKey) });
	refresh();
	return {
		refresh,
		get shown() { return shown?.item; },
		dispose(): void {
			disposed = true;
			if (timer !== undefined) view.clearTimeout(timer);
			attach(undefined);
			for (const item of [toggle, changed, row]) item.dispose();
		},
	};
}
// END ROCKETBRAIN IMPORT HINT
