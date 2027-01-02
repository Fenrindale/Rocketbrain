import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { AsyncIterableProducer } from '../../base/common/async.js';
import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { CancellationTokenSource, type CancellationToken } from '../../base/common/cancellation.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { Range, type IRange } from '../../editor/common/core/range.js';
import { CodeActionTriggerType } from '../../editor/common/languages.js';
import type { IModelDecoration, ITextModel } from '../../editor/common/model.js';
import { ILanguageFeaturesService } from '../../editor/common/services/languageFeatures.js';
import { IMarkerDecorationsService } from '../../editor/common/services/markerDecorations.js';
import { ApplyCodeActionReason, getCodeActions } from '../../editor/contrib/codeAction/browser/codeAction.js';
import { CodeActionController } from '../../editor/contrib/codeAction/browser/codeActionController.js';
import { CodeActionKind, CodeActionTriggerSource, type CodeActionItem, type CodeActionSet } from '../../editor/contrib/codeAction/common/types.js';
import { ContentHoverController } from '../../editor/contrib/hover/browser/contentHoverController.js';
import type { HoverStartSource } from '../../editor/contrib/hover/browser/hoverOperation.js';
import type { HoverAnchor } from '../../editor/contrib/hover/browser/hoverTypes.js';
import { MarkdownHoverParticipant } from '../../editor/contrib/hover/browser/markdownHoverParticipant.js';
import { MarkerHoverParticipant, problemFix } from '../../editor/contrib/hover/browser/markerHoverParticipant.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import type { IMarker } from '../../platform/markers/common/markers.js';
import { Progress } from '../../platform/progress/common/progress.js';
import { IViewsService } from '../services/views/common/viewsService.js';
import { intentionTitle } from './rocketbrainIntentionPopup.js';
import { connectJavaDocumentation, documentationWord, drawDocumentationProblems, headDocumentationPopup, watchDocumentationMouse, windowsAboveDocumentation, type DocumentationPopup, type DocumentationUnderMouse } from './rocketbrainJavaDocumentation.js';
import { createTabAim } from './rocketbrainGitDialogs.js';
import { createHeaderTabs } from './rocketbrainMessagesWindow.js';
import { documentationTabPrefix, endWithFocus, showDocumentationPopup, showSourceDocumentation, sourceDocumentationParts } from './rocketbrainToolWindowLayouts.js';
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
	// What the workbench keeps of a window for its next run, where it does.
	read?(key: string): string | null;
	write?(key: string, value: string): void;
}
// Commands and context keys start with prefix; settings holds the choices of a mode. Following is a tab that follows the source.
const documentationWindows = {
	java: { prefix: 'rocketbrain.java.documentation', settings: 'rocketbrain.java.documentation', view: 'rocketbrain.java.documentation', languages: ['java', 'kotlin'] },
	database: { prefix: 'rocketbrain.sql.documentation', settings: 'rocketbrain.database.documentation', view: 'rocketbrain.db.documentation', languages: ['sql'] },
} as const;
// One choice for both modes, as Editor | Code Editing shows it: Show quick documentation on hover.
export const documentationOnHoverKey = 'rocketbrain.editor.documentationOnHover';
// Show Quick Fixes in the head of the popup under the mouse over a problem: 'off' hides the first fix and "More actions…".
const documentationFixesKey = 'rocketbrain.workbench.problemFixes';
// The seven sizes of Adjust Font Size…; the third is the one the originals start with.
export const documentationSizes: readonly number[] = [10, 12, 13, 14, 16, 18, 24];
const usualDocumentationSize = 13;

// Adjust Font Size…: a label and a slider of seven steps in a small window. A press on the track goes one step towards it, the thumb
// can be dragged, and every step is applied at once. Escape or a press elsewhere closes it. With a width it is Adjust Appearance… of a drawn
// comment: below the slider stand the field Max width and Reset, which brings both back to what they were at first.
export function showDocumentationSize(root: HTMLElement, point: { x: number; y: number }, start: number, change: (at: number) => void, ended?: () => void, width?: { value: number; usual: number; least: number; most: number; change(value: number): void }): () => void {
	const document = root.ownerDocument, view = document.defaultView!, previous = document.activeElement as HTMLElement | null, last = documentationSizes.length - 1;
	const part = (tag: string, className: string) => { const element = document.createElement(tag); element.className = className; return element; };
	const popup = part('div', 'rb-doc-size'), label = part('span', 'rb-doc-size-label'), slider = part('div', 'rb-doc-size-slider'), thumb = part('span', 'rb-doc-size-thumb');
	popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Font size');
	label.textContent = 'Font size:';
	slider.tabIndex = 0; slider.setAttribute('role', 'slider'); slider.setAttribute('aria-label', 'Font size'); slider.setAttribute('aria-valuemin', '1'); slider.setAttribute('aria-valuemax', String(last + 1));
	const track = part('span', 'rb-doc-size-track'), ticks = documentationSizes.map((_, at) => { const tick = part('span', 'rb-doc-size-tick'); tick.style.left = `${at / last * 100}%`; return tick; });
	track.append(...ticks, thumb); slider.append(track); popup.append(label, slider);
	let at = start;
	if (width) {
		popup.classList.add('rb-doc-look'); popup.setAttribute('aria-label', 'Appearance');
		const name = part('label', 'rb-doc-size-label'), field = part('input', 'rb-settings-input rb-doc-size-width') as HTMLInputElement, unit = part('span', 'rb-doc-size-label'), reset = part('button', 'rb-settings-link rb-doc-size-reset') as HTMLButtonElement, row = part('div', 'rb-doc-size-row');
		name.textContent = 'Max width:'; field.type = 'text'; field.inputMode = 'numeric'; field.value = String(width.value); field.setAttribute('aria-label', 'Max width'); unit.textContent = 'px'; reset.type = 'button'; reset.textContent = 'Reset';
		field.addEventListener('input', () => { const value = /^\d{1,5}$/u.test(field.value.trim()) ? Number(field.value) : 0, isRight = value >= width.least && value <= width.most; field.classList.toggle('rb-doc-size-wrong', !isRight); if (isRight) width.change(value); });
		field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); close(); } });
		reset.addEventListener('click', () => { go(documentationSizes.indexOf(usualDocumentationSize)); field.value = String(width.usual); field.classList.remove('rb-doc-size-wrong'); width.change(width.usual); });
		row.append(name, field, unit); popup.append(row, reset);
	}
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
		ended?.();
	};
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); event.preventDefault(); event.stopImmediatePropagation(); } };
	draw(); root.append(popup);
	// Centred on the mouse pointer, inside the window.
	const { width: across = 0, height = 0 } = popup.getBoundingClientRect?.() ?? {}, inside = (middle: number, size: number, room: number) => `${Math.max(0, Math.min(middle - size / 2, room - size))}px`;
	popup.style.left = inside(point.x, across, view.innerWidth); popup.style.top = inside(point.y, height, view.innerHeight);
	endWithFocus(popup, close, () => previous?.focus?.({ preventScroll: true })); slider.focus();
	document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keydown, true);
	return close;
}

/** What is wrong at a place of an editor, for the head of the popup under the mouse: key tells one set of problems from another and changes
 *  with them, span is what they take of the line, and head draws them. close and place: those of the popup the head stands in; it grows when its fixes are found. */
interface ProblemsUnderMouse {
	key: string; span: { startColumn: number; endColumn: number };
	head(close: () => void, place: () => void): { element: HTMLElement; key(event: KeyboardEvent): boolean; dispose(): void };
}

/** The fix that is offered for a problem, and the set it came with. */
interface ProblemFixes { set: CodeActionSet; first: CodeActionItem; marker: IMarker }

// The tabs of the two windows, which src/documentation-tabs.js keeps, in the title of each (docs/desktop-06010-tool-windows.md).
interface DocumentationTab { id?: number; title: string; kind?: string; shown: boolean; icon?: string; color?: string }
const documentationTabIcons: Record<string, [icon: string, color?: string]> = { class: ['symbol-class', 'class'], constant: ['symbol-enum-member', 'enumeratorMember'], component: ['symbol-field', 'field'], field: ['symbol-field', 'field'], method: ['symbol-method', 'method'], constructor: ['symbol-method', 'method'] as [string, string],
	parameter: ['symbol-parameter', 'variable'], variable: ['symbol-variable', 'variable'], 'type-parameter': ['symbol-type-parameter', 'typeParameter'], package: ['package'], module: ['symbol-module'] };
export function connectDocumentationTabs(host: Pick<DocumentationHost, 'root' | 'mode' | 'run' | 'say' | 'command' | 'menu'>) {
	const document = host.root.ownerDocument, windows = Object.entries(documentationWindows).map(([mode, { prefix }]) => {
		const tell = (name: string, ...args: unknown[]) => void host.run(prefix + name, ...args).catch(host.say), aim = createTabAim<DocumentationTab>(document), own = { mode, prefix, aim, tabs: [] as DocumentationTab[], tell, active: () => own.tabs.find(tab => tab.shown) };
		const strip = createHeaderTabs<DocumentationTab>(document, 'Documentation tabs', { list: () => own.tabs, active: own.active, select: tab => tell('ShowTab', { id: tab.id }), close: tab => tell('CloseTab', { id: tab.id ?? null }), menu: (point, label, entries) => host.menu(point, label, entries), aim, keepsActions: true });
		return { ...own, own, strip };
	});
	const here = () => windows.find(window => window.mode === host.mode())!;
	const act = (name: string) => () => { const { own } = here(), tab = own.aim.take(own.tabs, own.active()); if (tab) own.tell(name, { id: tab.id ?? null }); };
	const drops = [host.command('rocketbrain.desktop.documentationTabs', (prefix, rows) => {
		const window = windows.find(item => item.prefix === prefix); if (!window || !Array.isArray(rows)) return false;
		window.own.tabs = (rows as DocumentationTab[]).map(row => { const [icon, color] = Object.hasOwn(documentationTabIcons, row.kind ?? '') ? documentationTabIcons[row.kind!] : []; return { ...row, ...icon ? { icon } : {}, ...color ? { color: `var(--vscode-symbolIcon-${color}Foreground)` } : {} }; });
		window.strip.draw(); return true;
	}), ...([['keep', 'Pin'], ['close', 'CloseTab'], ['closeOthers', 'CloseOthers']] as const).map(([name, command]) => host.command(documentationTabPrefix + name, act(command)))];
	return {
		update(button: HTMLButtonElement, mode: string | undefined) { for (const window of windows) window.strip.header(button, window.mode === mode); },
		// What the menu of a tab asks about the tab it was opened on.
		option(name: string): boolean { const { own } = here(), tab = own.aim.at(own.tabs, own.active()); return name === 'following' && !!tab && tab.id === undefined; },
		dispose() { for (const { strip, aim } of windows) { strip.dispose(); aim.dispose(); } for (const drop of drops) drop.dispose(); },
	};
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
	// Answers once the window is gone: a page is not told of a key that leads from it to another place.
	const adjustSize = ({ prefix, settings }: { prefix: string; settings: string }, point: unknown) => new Promise<void>(ended => {
		closeSize?.();
		closeSize = showDocumentationSize(host.root, placeOf(point), documentationSizes.indexOf(sizeOf(settings)), at => {
			choose(settings + 'FontSize', documentationSizes[at]);
			void host.run(prefix + 'Size', documentationSizes[at]).catch(() => undefined);
		}, ended);
	});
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
	drops.push(java, host.command('rocketbrain.desktop.javaDocumentation', (value: unknown) => java.show(value)), host.command('rocketbrain.desktop.javaDocumentationAt', (value: unknown, anchor: unknown) => java.showAt(value, anchor as { left: number; top: number; bottom: number })));
	let shown: { row: HTMLElement | string; close(): void; toolWindow(): void; focus?(): boolean } | undefined;
	// A response from a driver can arrive after Escape or another Ctrl+Q.
	let requested = 0;
	const cancelRequest = (event: KeyboardEvent) => { if (event.key === 'Escape') requested++; };
	document.addEventListener('keydown', cancelRequest, true);
	drops.push({ dispose() { requested++; document.removeEventListener('keydown', cancelRequest, true); } });
	// The Documentation tool window may answer the key itself: true when it did.
	const windowTakes = (tree: boolean) => host.run<boolean>('rocketbrain.sql.documentationKey', { tree }).then(value => value === true, () => false);
	const present = (found: SourceDocumentation, anchor: { left: number; top: number; bottom: number }, row: HTMLElement | string, focusable: boolean, under?: DocumentationUnderMouse) => {
		const { more, table, open } = sourceDocumentationParts(found, text => { shown?.close(); void host.run('rocketbrain.sql.documentationPage', { key: found.title, label: found.title, text, found }).catch(host.say); },
			count => host.run<{ columns?: string[]; rows?: (string | null)[][]; count?: number }>('rocketbrain.db.sourceDocumentationPreview', { ...found.preview, count }).catch(error => { host.say(error); return undefined; }), options);
		// Closed any way, Ctrl+Q shows it again (installed 0.439.0).
		const popup = showSourceDocumentation(host.root, anchor, found, point => host.menu(point, 'More', more()), table, () => { if (shown === now) shown = undefined; under?.closed(popup); }, open) as ReturnType<typeof showDocumentationPopup>;
		const now = { row, toolWindow: open, close: popup.close, ...focusable ? { focus: popup.focus } : {} };
		shown = now; under?.opened(popup);
	};
	// Quick Documentation below the focused row of Database Explorer (docs/desktop-04380-data-source-documentation.md). Ctrl+Q on it again
	// moves the focus into the popup, and once more, there, opens the tool window.
	const showTree = async () => {
		const request = ++requested, active = document.activeElement as HTMLElement | null;
		// A menu row runs with the focus in its menu: the row is the focused one of Database Explorer (installed 0.438.0).
		const list = active?.closest?.('.monaco-list') ?? host.tree(), row = list?.querySelector<HTMLElement>('.monaco-list-row.focused') ?? undefined;
		if (row && shown?.row === row && row.isConnected) { if (!shown.focus?.()) shown.toolWindow(); return; }
		if (await windowTakes(true)) { if (request === requested) shown?.close(); return; }
		if (request !== requested) return;
		// The first knows SQLite and JDBC; the second handles MySQL and MariaDB.
		const found = await host.run<SourceDocumentation>('rocketbrain.db.sourceDocumentation') ?? await host.run<SourceDocumentation>('rocketbrain.sql.rowDocumentation').catch(error => { host.say(error); return undefined; });
		if (request !== requested) return;
		shown?.close();
		if (!found || !row?.isConnected || list?.querySelector('.monaco-list-row.focused') !== row ||
			active === list && active !== document.activeElement) return;
		const box = row.getBoundingClientRect(), icon = row.querySelector<HTMLElement>('.custom-view-tree-node-item-icon')?.getBoundingClientRect();
		present(found, { left: icon?.left ?? box.left, top: box.top, bottom: box.bottom }, row, true);
	};
	// Ctrl+Q on an object named in SQL. The popup takes the focus; a second one opens the tool window.
	const showEditor = async () => {
		const request = ++requested, control = host.editor(), model = control?.getModel?.(), position = control?.getPosition?.();
		const hover = () => void host.run('editor.action.showHover').catch(host.say);
		if (!control || !model || !position) return hover();
		const uri = model.uri.toString(), version = model.getVersionId(), offset = model.getOffsetAt(position), key = `${uri}#${offset}`;
		const current = () => request === requested && host.editor() === control && control.getModel() === model &&
			model.getVersionId() === version && control.getPosition()?.equals(position);
		if (shown?.row === key) return shown.toolWindow();
		if (await windowTakes(false)) { if (request === requested) shown?.close(); return; }
		if (!current()) return;
		const found = await host.run<SourceDocumentation>('rocketbrain.sql.nameDocumentation', uri, offset).catch(() => undefined);
		if (!current()) return;
		shown?.close();
		if (!found) return hover();
		const at = control.getScrolledVisiblePosition(position), box = control.getDomNode()?.getBoundingClientRect();
		if (at && box) { present(found, { left: box.left + at.left, top: box.top + at.top, bottom: box.top + at.top + at.height }, key, true); shown?.focus?.(); }
	};
	// What is wrong at a place without a page: the head is the whole popup.
	const showProblems = (anchor: { left: number; top: number; bottom: number }, title: string, watched: DocumentationUnderMouse) => {
		const popup = showDocumentationPopup(host.root, anchor, title, document.createElement('div'), { className: 'rb-doc-problem-only', more: () => undefined, closed: () => watched.closed(popup) });
		popup.element.setAttribute('aria-label', title); watched.opened(popup);
	};
	// The popup under the mouse (docs/desktop-04550-documentation-under-mouse.md): what is wrong at the place, as its head, and below it the
	// page of a Java name or of a table or a column named in SQL. It stays while the mouse is on the name. wait ends when the mouse has
	// rested long enough; documented is false where the page goes elsewhere. true when the popup is on show; other names keep the hover
	// of Code OSS.
	let under: { place(): string; close(): void } | undefined;
	// An editor of another window, or of one that stands above the popup, such as the preview of Find in Files, keeps the hover of Code OSS.
	const isElsewhere = (editor: ICodeEditor) => { const node = editor.getDomNode(); return node?.ownerDocument !== document || !!node.closest(windowsAboveDocumentation); };
	// A popup that has the focus, or a menu of its own, stays as it is.
	const hasFocus = () => !!document.activeElement?.closest('.rb-source-doc'), isInUse = () => hasFocus() || !!host.root.querySelector('.rb-tool-window-context-menu, .rb-doc-size');
	const showUnderMouse = async (editor: ICodeEditor, range: IRange, token: CancellationToken, wait: Promise<unknown>, wrong?: ProblemsUnderMouse, documented = true): Promise<boolean> => {
		const model = editor.getModel(), mode = host.mode(), line = range.startLineNumber, at = { lineNumber: line, column: range.startColumn }, word = model?.getWordAtPosition(at) ?? undefined, span = word ?? wrong?.span;
		if (!model || !span || isElsewhere(editor) || model.getLanguageId() !== (mode === 'java' ? 'java' : 'sql')) return false;
		const uri = model.uri.toString(), spot = `${uri}#${model.getVersionId()}:${line}:${span.startColumn}:${documented}`, place = () => `${spot}:${wrong?.key ?? ''}`;
		if (under?.place() === place()) return true;
		let page: unknown, popup: DocumentationPopup | undefined, unwatch: (() => void) | undefined;
		const asking = (!word || !documented ? Promise.resolve(undefined) : mode === 'java' ? host.run<unknown>('rocketbrain.java.documentationUnderMouse', uri, line - 1, at.column - 1) : host.run<unknown>('rocketbrain.sql.nameDocumentation', uri, model.getOffsetAt(at))).then(value => { page = value; }, () => undefined);
		// What is wrong does not wait for the page, which may take long while the engine is busy; a name with nothing wrong has only the page.
		if (!wrong) { await asking; if (!page) return false; }
		const now = { place, close: () => popup?.close() }, head = wrong?.head(now.close, () => popup?.place());
		await wait;
		// The popup stays while the mouse is on the name, on the part of the line that is wrong, or on its character, which may stand right behind both.
		const parts = [span, range, ...wrong ? [wrong.span] : []], boxes = documentationWord(editor, line, Math.min(...parts.map(part => part.startColumn)), Math.max(...parts.map(part => part.endColumn))), [edge] = documentationWord(editor, line, at.column, at.column);
		// The mouse is elsewhere by now, or a popup has the focus.
		if (token.isCancellationRequested || !boxes.length || !edge || editor.getModel() !== model || hasFocus()) { head?.dispose(); return true; }
		// For Code OSS the mouse is still on the text up to half a character behind the end of a line.
		if (range.startColumn === range.endColumn) boxes[boxes.length - 1].right += editor.getOption(EditorOption.fontInfo).typicalHalfwidthCharacterWidth / 2;
		shown?.close(); java.close(); under?.close();
		// Code OSS keeps its hover for the name before while the mouse comes nearer to it and it has nothing for the new one.
		const other = ContentHoverController.get(editor); if (other?.isHoverVisible) other.hideContentHover();
		// A page that comes later has a popup of its own, which takes the head, and the watch goes on.
		const watched: DocumentationUnderMouse = {
			opened: next => { const before = popup; popup = next; if (head) headDocumentationPopup(next, head.element); before?.close(); unwatch ??= watchDocumentationMouse(host.root, () => popup!, boxes, head?.key); },
			closed: gone => { if (gone !== popup) return; unwatch?.(); head?.dispose(); if (under === now) under = undefined; },
		};
		const showPage = (): boolean => {
			if (!page) return false;
			if (mode === 'java') return java.show({ ...page, uri, line: line - 1, character: at.column - 1 }, { editor, ...watched });
			present(page as SourceDocumentation, edge, `${uri}#${model.getOffsetAt(at)}`, true, watched); return true;
		};
		if (!showPage()) {
			if (!wrong) return false;
			showProblems(edge, wrong.key, watched);
			void asking.then(() => { if (under === now && editor.getModel() === model && !isInUse()) showPage(); });
		}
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
		const marks = Object.values(documentationWindows).map(window => ({ window, first: contexts.createKey<boolean>(window.prefix + 'PopupFirst', true), move: contexts.createKey<boolean>(window.prefix + 'MouseMove', true) }));
		refresh = () => {
			for (const { window, first, move } of marks) { first.set(on(window.settings + 'PopupFirst')); move.set(on(documentationOnHoverKey)); }
			host.root.style.setProperty('--rb-documentation-font-size', `${sizeOf(own().settings)}px`);
		};
		const keys = [documentationOnHoverKey, ...Object.values(documentationWindows).flatMap(window => ['PopupFirst', 'FontSize'].map(name => window.settings + name))], mode = new Set(['rocketbrain.workspaceMode']);
		drops.push(settings.onDidChangeConfiguration(event => { if (keys.some(key => event.affectsConfiguration(key))) refresh(); }), contexts.onDidChangeContext(event => { if (event.affectsSome(mode)) refresh(); }));
		refresh();
		// ----- What is wrong under the mouse
		const bindings = accessor.get(IKeybindingService), markers = accessor.get(IMarkerDecorationsService), features = accessor.get(ILanguageFeaturesService);
		const applyFix = 'rocketbrain.desktop.applyShownFix', allFixes = 'editor.action.quickFix';
		const owns = (model: ITextModel | null): model is ITextModel => model?.getLanguageId() === (host.mode() === 'java' ? 'java' : 'sql');
		// The key of a command whatever has the focus: the commands themselves answer in the editor or its hover alone. One of two strokes is
		// left to Code OSS, and not shown: the popup would take its first stroke, which other keys may begin with.
		const keyOf = (command: string) => { const binding = bindings.lookupKeybinding(command), chords = binding?.getDispatchChords(); return chords?.length === 1 && chords[0] ? { chord: chords[0], label: binding!.getLabel() ?? undefined } : undefined; };
		const isKeyOf = (event: KeyboardEvent, command: string) => { const chord = keyOf(command)?.chord; return !!chord && bindings.resolveKeyboardEvent(new StandardKeyboardEvent(event)).getDispatchChords()[0] === chord; };
		let fixesHidden: boolean | undefined;
		const showsFixes = () => !(fixesHidden ??= host.read?.(documentationFixesKey) === 'off');
		// The options of an inspection are no fix. A command with arguments stays with the extension: here it has a number, and its name in $ident.
		const isOptions = ({ action: { title, command } }: CodeActionItem) => /^Inspection '.*' options$/u.test(title) && ((command as { $ident?: string } | undefined)?.$ident ?? command?.id ?? '').split(' ')[0] === 'rocketbrain.java.inspections.live';
		// The first fix of the first problem that has one (desktop/problem-tooltip.cjs chooses it, as for F2). A file that is not to be changed has none.
		const fixesOf = async (editor: ICodeEditor, model: ITextModel, wrong: IMarker[], token: CancellationToken): Promise<ProblemFixes | undefined> => {
			if (editor.getOption(EditorOption.readOnly)) return undefined;
			for (const marker of wrong) {
				const set = await getCodeActions(features.codeActionProvider, model, new Range(marker.startLineNumber, marker.startColumn, marker.endLineNumber, marker.endColumn),
					{ type: CodeActionTriggerType.Invoke, filter: { include: CodeActionKind.QuickFix }, triggerAction: CodeActionTriggerSource.QuickFixHover }, Progress.None, token).catch(() => undefined);
				const first = set && problemFix(set.validActions, marker); if (set && first && !isOptions(first)) return { set, first, marker };
				set?.dispose(); if (token.isCancellationRequested) return undefined;
			}
			return undefined;
		};
		// One of each message, the worst first.
		const wrongOf = (model: ITextModel, decorations: readonly IModelDecoration[]) => {
			const found: { marker: IMarker; range: IRange }[] = [];
			for (const item of decorations) {
				const marker = item.options.description === 'marker-decoration' ? markers.getMarker(model.uri, item) : null;
				if (marker && !found.some(other => other.marker.message === marker.message)) found.push({ marker, range: item.range });
			}
			return found.sort((a, b) => b.marker.severity - a.marker.severity);
		};
		// The decorations that Code OSS gives its hover for a place of the text.
		const decorationsAt = (editor: ICodeEditor, { startLineNumber: line, startColumn, endColumn }: IRange) => (editor.getLineDecorations(line) ?? []).filter(({ range, options }: IModelDecoration) => {
			const near = options.showIfCollapsed ? 1 : 0;
			return options.isWholeLine || (range.startLineNumber < line || range.startColumn <= startColumn + near) && (range.endLineNumber > line || range.endColumn >= endColumn - near);
		});
		const messagesOf = (found: { marker: IMarker }[]) => found.map(item => item.marker.message), signOf = (found: { marker: IMarker }[]) => JSON.stringify(found.map(({ marker }) => [marker.message, marker.severity, marker.owner, marker.code, marker.startLineNumber, marker.startColumn, marker.endLineNumber, marker.endColumn]));
		// The problems under the mouse in a file of the mode. The links are those of the first that has a fix.
		const problemsOf = (editor: ICodeEditor, at: IRange, decorations: IModelDecoration[]): ProblemsUnderMouse | undefined => {
			const model = editor.getModel(), line = at.startLineNumber;
			if (!owns(model) || isElsewhere(editor)) return undefined;
			const found = wrongOf(model, decorations);
			if (!found.length) return undefined;
			const [{ range }] = found, messages = messagesOf(found);
			const problems: ProblemsUnderMouse = { key: messages.join('\n'), span: { startColumn: range.startLineNumber === line ? range.startColumn : 1, endColumn: range.endLineNumber === line ? range.endColumn : model.getLineMaxColumn(line) }, head: (close, place) => {
				// The fixes are looked up as long as the popup is there: the mouse may go on to the next character of the name.
				const version = model.getVersionId();
				let asking = new CancellationTokenSource(), sign = signOf(found), fixes: ProblemFixes | undefined, used = false, gone = false;
				// A fix and the list of all actions work where the problem is, as after F2.
				const there = ({ marker }: ProblemFixes) => { close(); editor.setPosition({ lineNumber: marker.startLineNumber, column: marker.startColumn }); editor.focus(); };
				const fix = () => {
					if (!fixes || used) return;
					const { set, first } = fixes; used = true; there(fixes);
					void Promise.resolve(CodeActionController.get(editor)?.applyCodeAction(first, false, false, ApplyCodeActionReason.FromProblemsHover)).catch(host.say).finally(() => set.dispose());
				};
				const more = () => { if (!fixes) return; there(fixes); void host.run(allFixes).catch(host.say); };
				const mark = () => element.classList.toggle('rb-doc-problems-plain', !showsFixes());
				const { element, say, links } = drawDocumentationProblems(document, { messages,
					menu: point => host.menu(point, 'More', [{ title: 'Show Quick Fixes', checked: showsFixes(), run: () => { fixesHidden = showsFixes(); host.write?.(documentationFixesKey, fixesHidden ? 'off' : 'on'); mark(); place(); } }]) });
				mark();
				const ask = (wrong: { marker: IMarker }[]) => {
					asking.dispose(true); const own = asking = new CancellationTokenSource();
					void fixesOf(editor, model, wrong.map(item => item.marker), own.token).then(next => {
						if (gone || own !== asking) return next?.set.dispose();
						const before = fixes; before?.set.dispose(); fixes = next; if (!next && !before) return;
						links(next && { fix: { title: intentionTitle(model.getLanguageId(), next.first.action.title), key: keyOf(applyFix)?.label, run: fix }, more: { key: keyOf(allFixes)?.label, run: more } }); place();
					});
				};
				ask(found);
				// After a start the engine's own problem is there before the inspection that takes its place, and each has fixes of its own.
				const heard = markers.onDidChangeMarker((changed: ITextModel) => {
					if (changed !== model || editor.getModel() !== model || model.getVersionId() !== version || used) return;
					// Between the two there may be none for a moment.
					const now = wrongOf(model, decorationsAt(editor, at)), next = signOf(now); if (!now.length || next === sign) return;
					sign = next; const messages = messagesOf(now); problems.key = messages.join('\n'); say(messages); element.closest('.rb-doc-problem-only')?.setAttribute('aria-label', problems.key); place(); ask(now);
				});
				return { element, dispose: () => { gone = true; heard.dispose(); asking.dispose(true); if (!used) fixes?.set.dispose(); }, key: event => {
					if (!fixes || !showsFixes()) return false;
					if (isKeyOf(event, applyFix)) fix(); else if (isKeyOf(event, allFixes)) more(); else return false;
					return true;
				} };
			} };
			return problems;
		};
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
		participant.computeAsync = function (this: MarkdownHoverParticipant, anchor: HoverAnchor, decorations: IModelDecoration[], source: HoverStartSource, token: CancellationToken) {
			// 0 is the mouse; Ctrl+Q and Type Info ask for themselves. 1 is a place of the text; a hint between its words has a hover of its own.
			const editor = (this as unknown as { _editor: ICodeEditor })._editor, usual = () => compute.call(this, anchor, decorations, source, token);
			if (Number(source) !== 0 || Number(anchor.type) !== 1) return usual();
			const wrong = problemsOf(editor, anchor.range, decorations);
			// Code OSS asks when half of the time the mouse has to rest is over: the popup waits for the other half.
			const wait = new Promise<void>(resolve => setTimeout(resolve, editor.getOption(EditorOption.hover).delay / 2));
			const alone = takesHover(editor, anchor.range, !!wrong || decorations.some((item: IModelDecoration) => item.options.description === 'marker-decoration'));
			// A problem of the mode has its popup at any rate, so nothing is left to wait for here.
			if (wrong) void showUnderMouse(editor, anchor.range, token, wait, wrong, !alone).catch(() => undefined);
			// Where Code OSS has a hover for the name, ours for another one goes: there is one at a time. An answer for a name the mouse has left comes too late for that.
			return wrong || alone ? AsyncIterableProducer.EMPTY : (async function* () { if (!await showUnderMouse(editor, anchor.range, token, wait)) for await (const part of usual()) { if (!token.isCancellationRequested && !isInUse()) under?.close(); yield part; } })();
		};
		// The problems of a file of the mode stand in the head of that popup; F2, the other languages and the windows above the popup keep the
		// tooltip of Code OSS.
		const problems = MarkerHoverParticipant.prototype, computeProblems = problems.computeSync;
		problems.computeSync = function (this: MarkerHoverParticipant, anchor: HoverAnchor, decorations: IModelDecoration[], ...rest: unknown[]) {
			const editor = (this as unknown as { _editor: ICodeEditor })._editor;
			return Number(rest[0]) === 0 && Number(anchor.type) === 1 && owns(editor.getModel()) && !isElsewhere(editor) ? [] : computeProblems.call(this, anchor, decorations);
		};
		stop = () => { participant.computeAsync = compute; problems.computeSync = computeProblems; };
	};
	drops.push(CommandsRegistry.registerCommand('rocketbrain.desktop.documentation.connect', start));
	void host.run('rocketbrain.desktop.documentation.connect').catch(() => undefined);
	return { dispose() { shown?.close(); under?.close(); closeSize?.(); stop?.(); stop = undefined; for (const drop of drops.splice(0)) drop.dispose(); } };
}
// END ROCKETBRAIN DOCUMENTATION
