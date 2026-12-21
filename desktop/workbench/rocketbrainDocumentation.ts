import { AsyncIterableProducer } from '../../base/common/async.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import type { CancellationToken } from '../../base/common/cancellation.js';
import type { IRange } from '../../editor/common/core/range.js';
import { MarkdownHoverParticipant } from '../../editor/contrib/hover/browser/markdownHoverParticipant.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IViewsService } from '../services/views/common/viewsService.js';
import { connectJavaDocumentation, documentationWord, watchDocumentationMouse } from './rocketbrainJavaDocumentation.js';
import { showSourceDocumentation, sourceDocumentationParts } from './rocketbrainToolWindowLayouts.js';
import type { DocumentationOptions, RecordedMenuEntry, SourceDocumentation } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN DOCUMENTATION
// Quick Documentation of IntelliJ IDEA and DataGrip 2026.3 around the Documentation tool window: the popups below a row of Database
// Explorer and below the caret, Show Documentation Popup First, Show on Mouse Move and Adjust Font Size…
// (docs/desktop-04530-documentation-options.md).

export interface DocumentationHost {
	readonly root: HTMLElement;
	mode(): 'java' | 'database';
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	// The list of the rows of Database Explorer, the active editor and the value of a context key.
	tree(): HTMLElement | undefined;
	editor(): ICodeEditor | undefined;
	key(name: string): unknown;
}
// Commands and context keys start with prefix; settings holds the choices of a mode. Following is a tab that follows the source.
const documentationWindows = {
	java: { prefix: 'rocketbrain.java.documentation', settings: 'rocketbrain.java.documentation', view: 'rocketbrain.java.documentation', languages: ['java', 'kotlin'] },
	database: { prefix: 'rocketbrain.sql.documentation', settings: 'rocketbrain.database.documentation', view: 'rocketbrain.db.documentation', languages: ['sql'] },
} as const;
// One choice for both modes, as Editor | Code Editing shows it: Show quick documentation on hover.
export const documentationOnHoverKey = 'rocketbrain.editor.documentationOnHover';
// The seven sizes of Adjust Font Size…; the third is the one the originals start with.
export const documentationSizes: readonly number[] = [10, 12, 13, 14, 16, 18, 24];
const usualDocumentationSize = 13;

// Adjust Font Size…: a label and a slider of seven steps in a small window. A press on the track goes one step towards it, the thumb
// can be dragged, and every step is applied at once. Escape or a press elsewhere closes it.
export function showDocumentationSize(root: HTMLElement, point: { x: number; y: number }, start: number, change: (at: number) => void): () => void {
	const document = root.ownerDocument, view = document.defaultView!, previous = document.activeElement as HTMLElement | null, last = documentationSizes.length - 1;
	const part = (tag: string, className: string) => { const element = document.createElement(tag); element.className = className; return element; };
	const popup = part('div', 'rb-doc-size'), label = part('span', 'rb-doc-size-label'), slider = part('div', 'rb-doc-size-slider'), thumb = part('span', 'rb-doc-size-thumb');
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Font size');
	label.textContent = 'Font size:';
	slider.tabIndex = 0; slider.setAttribute('role', 'slider'); slider.setAttribute('aria-label', 'Font size'); slider.setAttribute('aria-valuemin', '1'); slider.setAttribute('aria-valuemax', String(last + 1));
	const track = part('span', 'rb-doc-size-track'), ticks = documentationSizes.map((_, at) => { const tick = part('span', 'rb-doc-size-tick'); tick.style.left = `${at / last * 100}%`; return tick; });
	track.append(...ticks, thumb); slider.append(track); popup.append(label, slider);
	let at = start;
	const draw = () => { thumb.style.left = `${at / last * 100}%`; slider.setAttribute('aria-valuenow', String(at + 1)); };
	const go = (next: number) => { const to = Math.max(0, Math.min(last, next)); if (to === at) return; at = to; draw(); change(at); };
	const placeOf = (event: PointerEvent) => { const box = track.getBoundingClientRect(); return (event.clientX - box.left) / Math.max(1, box.width) * last; };
	slider.addEventListener('pointerdown', event => {
		event.preventDefault(); slider.focus();
		if (event.target !== thumb) { const to = placeOf(event); if (Math.round(to) !== at) go(at + (to > at ? 1 : -1)); return; }
		const drag = (move: PointerEvent) => go(Math.round(placeOf(move))), drop = () => { view.removeEventListener('pointermove', drag, true); view.removeEventListener('pointerup', drop, true); };
		view.addEventListener('pointermove', drag, true); view.addEventListener('pointerup', drop, true);
	});
	slider.addEventListener('keydown', event => {
		const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
		if (by) { go(at + by); event.preventDefault(); event.stopPropagation(); }
	});
	const close = () => {
		const inside = !!document.activeElement && popup.contains(document.activeElement);
		popup.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keydown, true);
		if (inside && previous?.isConnected) previous.focus?.({ preventScroll: true });
	};
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); event.preventDefault(); event.stopImmediatePropagation(); } };
	draw(); root.append(popup);
	// Centred on the mouse pointer, inside the window.
	const { width = 0, height = 0 } = popup.getBoundingClientRect?.() ?? {}, inside = (middle: number, size: number, room: number) => `${Math.max(0, Math.min(middle - size / 2, room - size))}px`;
	popup.style.left = inside(point.x, width, view.innerWidth); popup.style.top = inside(point.y, height, view.innerHeight);
	slider.focus();
	document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keydown, true);
	return close;
}

export function connectDocumentation(host: DocumentationHost) {
	const drops: { dispose(): void }[] = [], document = host.root.ownerDocument;
	let read = (_key: string): unknown => undefined, write = (_key: string, _value: unknown): unknown => undefined, stop: (() => void) | undefined, started = false;
	const own = () => documentationWindows[host.mode()];
	// A choice counts from the press on: the settings take it later.
	const chosen = new Map<string, unknown>(), valueOf = (key: string) => chosen.has(key) ? chosen.get(key) : read(key);
	let refresh = () => {};
	const choose = (key: string, value: unknown) => { chosen.set(key, value); refresh(); void Promise.resolve(write(key, value)).finally(() => { if (chosen.get(key) !== value) return; chosen.delete(key); refresh(); }); };
	const on = (key: string) => valueOf(key) !== false;
	const sizeOf = (settings: string) => { const value = valueOf(settings + 'FontSize'); return typeof value === 'number' && documentationSizes.includes(value) ? value : usualDocumentationSize; };

	// ----- The options
	// Where the mouse was last, for the window of the font size.
	let pointer = { x: 0, y: 0 }, closeSize: (() => void) | undefined;
	const follow = (event: MouseEvent) => { pointer = { x: event.clientX, y: event.clientY }; };
	for (const type of ['mousemove', 'mousedown'] as const) { document.addEventListener(type, follow, true); drops.push({ dispose: () => document.removeEventListener(type, follow, true) }); }
	// A page tells where it was pressed inside itself: its frame has the focus then.
	const placeOf = (point: unknown) => {
		const { x, y } = (point ?? {}) as { x?: unknown; y?: unknown }, frame = document.activeElement;
		if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || frame?.tagName !== 'IFRAME') return pointer;
		const box = frame.getBoundingClientRect(); return { x: box.left + x, y: box.top + y };
	};
	const adjustSize = ({ prefix, settings }: { prefix: string; settings: string }, point: unknown) => {
		closeSize?.();
		closeSize = showDocumentationSize(host.root, placeOf(point), documentationSizes.indexOf(sizeOf(settings)), at => {
			choose(settings + 'FontSize', documentationSizes[at]);
			void host.run(prefix + 'Size', documentationSizes[at]).catch(() => undefined);
		});
	};
	for (const window of Object.values(documentationWindows)) drops.push(
		host.command(window.prefix + 'PopupFirst', () => choose(window.settings + 'PopupFirst', !on(window.settings + 'PopupFirst'))),
		host.command(window.prefix + 'MouseMove', () => choose(documentationOnHoverKey, !on(documentationOnHoverKey))),
		host.command(window.prefix + 'FontSize', (point: unknown) => adjustSize(window, point)));
	const options = (): DocumentationOptions => {
		const { prefix, settings } = own();
		return { popupFirst: on(settings + 'PopupFirst'), mouseMove: on(documentationOnHoverKey), run: (name: 'PopupFirst' | 'MouseMove' | 'FontSize') => void host.run(prefix + name).catch(host.say) };
	};

	// ----- The popups
	const java = connectJavaDocumentation({ root: host.root, run: (command, ...args) => host.run(command, ...args), say: host.say, menu: (point, label, entries) => host.menu(point, label, entries), editor: () => host.editor(), options });
	drops.push(java, host.command('rocketbrain.desktop.javaDocumentation', (value: unknown) => java.show(value)));
	let shown: { row: HTMLElement | string; close(): void; toolWindow(): void; focus?(): boolean } | undefined;
	// The Documentation tool window may answer the key itself: true when it did.
	const windowTakes = (tree: boolean) => host.run<boolean>('rocketbrain.sql.documentationKey', { tree }).then(value => value === true, () => false);
	const present = (found: SourceDocumentation, anchor: { left: number; top: number; bottom: number }, row: HTMLElement | string, focusable: boolean, under?: { word: { left: number; top: number; right: number; bottom: number }; closed(): void }) => {
		const { more, table, open } = sourceDocumentationParts(found, text => { shown?.close(); void host.run('rocketbrain.sql.documentationPage', { key: found.title, label: found.title, text, found }).catch(host.say); },
			count => host.run<{ columns?: string[]; rows?: (string | null)[][]; count?: number }>('rocketbrain.db.sourceDocumentationPreview', { ...found.preview, count }).catch(error => { host.say(error); return undefined; }), options);
		// Closed any way, Ctrl+Q shows it again (installed 0.439.0).
		const popup = showSourceDocumentation(host.root, anchor, found, point => host.menu(point, 'More', more()), table, () => { unwatch?.(); if (shown === now) shown = undefined; under?.closed(); }, open);
		const unwatch = under && watchDocumentationMouse(host.root, popup, under.word);
		const now = { row, toolWindow: open, close: popup.close, ...focusable ? { focus: popup.focus } : {} };
		shown = now;
	};
	// Quick Documentation below the focused row of Database Explorer (docs/desktop-04380-data-source-documentation.md). Ctrl+Q on it again
	// moves the focus into the popup, and once more, there, opens the tool window.
	const showTree = async () => {
		const active = document.activeElement as HTMLElement | null;
		// A menu row runs with the focus in its menu: the row is the focused one of Database Explorer (installed 0.438.0).
		const list = active?.closest?.('.monaco-list') ?? host.tree(), row = list?.querySelector<HTMLElement>('.monaco-list-row.focused') ?? undefined;
		if (row && shown?.row === row && row.isConnected) { if (!shown.focus?.()) shown.toolWindow(); return; }
		if (await windowTakes(true)) { shown?.close(); return; }
		const found = await host.run<SourceDocumentation>('rocketbrain.db.sourceDocumentation');
		shown?.close();
		// Other rows keep the Quick Documentation of MySQL (installed 0.438.0).
		if (!found && host.key('rocketbrain.mysqlConnected') === true && host.key('rocketbrain.offlineMetadataActive') !== true) return void host.run('rocketbrain.sql.documentationFromExplorer').catch(host.say);
		if (!found || !row?.isConnected) return;
		const box = row.getBoundingClientRect(), icon = row.querySelector<HTMLElement>('.custom-view-tree-node-item-icon')?.getBoundingClientRect();
		present(found, { left: icon?.left ?? box.left, top: box.top, bottom: box.bottom }, row, true);
	};
	// Ctrl+Q in a SQL console of a SQLite file (docs/desktop-04430-editor-documentation.md). The popup takes the focus; a second one opens
	// the tool window.
	const showEditor = async () => {
		const control = host.editor(), model = control?.getModel?.(), position = control?.getPosition?.();
		const hover = () => void host.run('editor.action.showHover').catch(host.say);
		if (!control || !model || !position) return hover();
		const uri = model.uri.toString(), offset = model.getOffsetAt(position), key = `${uri}#${offset}`;
		if (shown?.row === key) return shown.toolWindow();
		if (await windowTakes(false)) { shown?.close(); return; }
		const found = await host.run<SourceDocumentation>('rocketbrain.db.editorDocumentation', uri, offset).catch(() => undefined);
		shown?.close();
		if (!found) return hover();
		const at = control.getModel() === model && control.getPosition()?.equals(position) ? control.getScrolledVisiblePosition(position) : null, box = control.getDomNode()?.getBoundingClientRect();
		if (at && box) { present(found, { left: box.left + at.left, top: box.top + at.top, bottom: box.top + at.top + at.height }, key, true); shown?.focus?.(); }
	};
	// The popup under the mouse (docs/desktop-04550-documentation-under-mouse.md): the page of a Java name, or of a name in a SQL console of a
	// SQLite file. It stays while the mouse is on the name. true when it is on show; other names keep the hover of Code OSS.
	let under: { place: string } | undefined;
	const showUnderMouse = async (editor: ICodeEditor, range: IRange, token: CancellationToken): Promise<boolean> => {
		const model = editor.getModel(), mode = host.mode(), line = range.startLineNumber, at = { lineNumber: line, column: range.startColumn }, word = model?.getWordAtPosition(at);
		if (!model || !word || model.getLanguageId() !== (mode === 'java' ? 'java' : 'sql')) return false;
		const uri = model.uri.toString(), place = `${uri}#${model.getVersionId()}:${line}:${word.startColumn}`;
		if (under?.place === place) return true;
		const found = await (mode === 'java' ? host.run('rocketbrain.java.documentationUnderMouse', uri, line - 1, at.column - 1) : host.run('rocketbrain.db.editorDocumentation', uri, model.getOffsetAt(at))).catch(() => undefined);
		if (!found) return false;
		const box = documentationWord(editor, line, word.startColumn, word.endColumn), edge = documentationWord(editor, line, at.column, at.column), active = document.activeElement;
		// The mouse is elsewhere by now, or a popup has the focus.
		if (token.isCancellationRequested || !box || !edge || editor.getModel() !== model || active?.closest('.rb-source-doc')) return true;
		shown?.close(); java.close();
		const now = { place }, watched = { word: box, closed: () => { if (under === now) under = undefined; } };
		if (mode === 'java') { if (!java.show({ ...found, uri, line: line - 1, character: at.column - 1 }, { editor, ...watched })) return false; }
		else present(found as SourceDocumentation, edge, `${uri}#${model.getOffsetAt(at)}`, true, watched);
		under = now;
		return true;
	};
	drops.push(host.command('rocketbrain.desktop.sourceDocumentation', showTree), host.command('rocketbrain.desktop.editorSourceDocumentation', showEditor),
		// Whether the rows of Database Explorer have the focus: only then the tool window follows them.
		host.command('rocketbrain.desktop.databaseTreeFocused', () => { const list = host.tree(), active = document.activeElement; return !!list && !!active && list.contains(active); }));

	// ----- The settings and the mouse
	const start = (accessor: ServicesAccessor) => {
		if (started) return;
		started = true;
		const settings = accessor.get(IConfigurationService), contexts = accessor.get(IContextKeyService), views = accessor.get(IViewsService);
		read = key => settings.getValue(key);
		write = (key, value) => settings.updateValue(key, value, ConfigurationTarget.USER).catch(host.say);
		// Up to 0.452.0 the page in Settings turned the hover of Code OSS off, and its problems with it.
		const before = settings.inspect<string | boolean>('editor.hover.enabled').userValue;
		if (before === 'off' || before === false) void Promise.resolve(write(documentationOnHoverKey, false)).then(() => write('editor.hover.enabled', undefined));
		const marks = Object.values(documentationWindows).map(window => ({ window, first: contexts.createKey(window.prefix + 'PopupFirst', true), move: contexts.createKey(window.prefix + 'MouseMove', true) }));
		refresh = () => {
			for (const { window, first, move } of marks) { first.set(on(window.settings + 'PopupFirst')); move.set(on(documentationOnHoverKey)); }
			host.root.style.setProperty('--rb-documentation-font-size', `${sizeOf(own().settings)}px`);
		};
		const keys = [documentationOnHoverKey, ...Object.values(documentationWindows).flatMap(window => ['PopupFirst', 'FontSize'].map(name => window.settings + name))], mode = new Set(['rocketbrain.workspaceMode']);
		drops.push(settings.onDidChangeConfiguration(event => { if (keys.some(key => event.affectsConfiguration(key))) refresh(); }), contexts.onDidChangeContext(event => { if (event.affectsSome(mode)) refresh(); }));
		refresh();
		// Show on Mouse Move. The documentation of a name under the mouse goes to the tool window while a tab there follows the source, and
		// shows in the popup otherwise. A problem under the mouse always shows, alone where the documentation does not come with it.
		const takesHover = (editor: ICodeEditor, range: IRange, problem: boolean) => {
			if (!on(documentationOnHoverKey)) return true;
			const window = own(), model = editor.getModel();
			if (!model || !(window.languages as readonly string[]).includes(model.getLanguageId()) || contexts.getContextKeyValue(window.prefix + 'Following') !== true || !views.isViewVisible(window.view)) return false;
			if (!problem) void host.run(window.prefix + 'Hover', model.uri.toString(), range.startLineNumber - 1, range.startColumn - 1).catch(() => undefined);
			return true;
		};
		const participant = MarkdownHoverParticipant.prototype, compute = participant.computeAsync;
		participant.computeAsync = function (this: MarkdownHoverParticipant, anchor, decorations, source, token) {
			// 0 is the mouse; Ctrl+Q and Type Info ask for themselves.
			const editor = (this as unknown as { _editor: ICodeEditor })._editor, problem = decorations.some(item => item.options.description === 'marker-decoration'), usual = () => compute.call(this, anchor, decorations, source, token);
			if (Number(source) !== 0) return usual();
			if (takesHover(editor, anchor.range, problem)) return AsyncIterableProducer.EMPTY;
			// A problem shows its documentation in the same window, as before.
			return problem ? usual() : (async function* () { if (!await showUnderMouse(editor, anchor.range, token)) yield* usual(); })();
		};
		stop = () => { participant.computeAsync = compute; };
	};
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.documentation.connect', start));
	void host.run('rocketbrain.desktop.documentation.connect').catch(() => undefined);
	return { dispose() { shown?.close(); closeSize?.(); stop?.(); stop = undefined; for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN DOCUMENTATION
