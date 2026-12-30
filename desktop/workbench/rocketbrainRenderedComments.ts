import type { ICodeEditor, IViewZone } from '../../editor/browser/editorBrowser.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import type { IEditorDecorationsCollection } from '../../editor/common/editorCommon.js';
import { TokenizationRegistry } from '../../editor/common/languages.js';
import type { ITextModel } from '../../editor/common/model.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ContextKeyExpr } from '../../platform/contextkey/common/contextkey.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { documentationSizes, showDocumentationSize } from './rocketbrainDocumentation.js';
import { drawJavaDocumentation, type JavaDocumentationNode } from './rocketbrainJavaDocumentation.js';
import type { ReaderMode, ReaderModeHost } from './rocketbrainReaderMode.js';
import { renderAllCommentsKey } from './rocketbrainSystemSettingsPages.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN RENDERED COMMENTS
// The documentation comments of Java drawn in place of their text, as Toggle Rendered View of IntelliJ IDEA 2026.3 does it
// (docs/desktop-05620-rendered-comments.md). The extension tells where the comments stand and what is in them
// (src/java/rendered-comments.js). The lines of a drawn comment are hidden, and what is drawn stands in a zone of its own above the
// declaration. The text of the file stays as it is.

/** A comment: the lines from 0 of its text, and until, the last line of what it belongs to. */
export interface RenderedComment { readonly first: number; readonly last: number; readonly until: number; readonly content: JavaDocumentationNode[]; readonly sections: { label: string; items: JavaDocumentationNode[][] }[] }
export interface RenderedCommentsHost {
	/** The editors of the files on screen. */
	editors(): readonly ICodeEditor[];
	/** The comments of a file; nothing while the extension does not know its text. */
	read(uri: string): Promise<{ version: number; comments: readonly RenderedComment[] } | undefined>;
	/** Whether the comments of an editor are drawn from the start. */
	usual(editor: ICodeEditor): boolean;
	/** How wide a comment gets, and how large its text is. */
	look(): { readonly width: number; readonly size: number };
	/** Shows the page of a name below its link; false when the link is of another text. */
	follow(link: { uri: string; version: number; link: number }, anchor: { left: number; top: number; bottom: number }): Promise<boolean>;
	outside(address: string): void;
	menu(point: { x: number; y: number }, toggle: () => void): void;
	/** What the pointer on the icon in the gutter tells. */
	title(): string;
	/** How long the editor waits after an edit, and before it asks again. */
	readonly wait?: { readonly edit: number; readonly again: number };
}
interface RenderedZone { id: string; readonly made: IViewZone & { afterLineNumber: number; heightInPx: number }; readonly element: HTMLElement; readonly mark: HTMLElement; readonly signature: string; readonly firstLink: number; look: string }
interface RenderedItem { comment: RenderedComment; signature: string; text: string; isDrawn: boolean; zone?: RenderedZone }
interface RenderedEditor {
	readonly editor: ICodeEditor; readonly places: IEditorDecorationsCollection; readonly marks: IEditorDecorationsCollection; readonly drops: { dispose(): void }[];
	items: RenderedItem[]; zones: Set<RenderedZone>; uri: string; version?: number; isUsual: boolean; asked: number; tries: number; timer?: number; layout?: number; hovered?: RenderedItem; isMoving: boolean; color?: string;
}

// The file that was left gets its comments back as they were.
const renderedFilesKept = 30, renderedTries = 6, renderedMark = 'rb-rendered-mark', renderedLeast = 160;
const renderedSignature = ({ content, sections }: RenderedComment) => JSON.stringify([content, sections], (key, value) => key === 'to' ? 0 : value);
/** The number of the first link in a comment. The links of a comment follow one another. */
export function firstRenderedLink({ content, sections }: Pick<RenderedComment, 'content' | 'sections'>): number {
	const walk = (list: readonly JavaDocumentationNode[]): number | undefined => { for (const item of list) { if (typeof item === 'string') continue; const found = item.to ?? walk(item.c); if (found !== undefined) return found; } return undefined; };
	for (const list of [content, ...sections.flatMap(({ items }) => items)]) { const found = walk(list); if (found !== undefined) return found; }
	return 0;
}
/** The comment that Toggle Rendered View is for at a line: the one the line stands in, or the one of the innermost declaration around it. */
export function renderedCommentAt<T extends { readonly comment: Pick<RenderedComment, 'first' | 'until'> }>(items: readonly T[], line: number): T | undefined {
	return items.filter(({ comment }) => comment.first <= line && line <= comment.until).reduce<T | undefined>((best, item) => best && best.comment.first >= item.comment.first ? best : item, undefined);
}

export function createRenderedComments(host: RenderedCommentsHost) {
	const owns = new Map<ICodeEditor, RenderedEditor>(), kept = new Map<string, { version: number; isUsual: boolean; items: Pick<RenderedItem, 'comment' | 'signature' | 'text' | 'isDrawn'>[] }>(), wait = host.wait ?? { edit: 500, again: 700 };
	const viewOf = (own: RenderedEditor) => own.editor.getContainerDomNode().ownerDocument.defaultView!;
	const placeOf = (own: RenderedEditor, index: number) => { const at = own.places.getRange(index); return at && !at.isEmpty() ? at : undefined; };
	const isBlankBefore = (model: ITextModel, line: number, column: number) => !model.getLineContent(line).slice(0, column - 1).trim();
	const keep = (own: RenderedEditor) => {
		if (own.version === undefined) return;
		kept.delete(own.uri); kept.set(own.uri, { version: own.version, isUsual: own.isUsual, items: own.items.map(({ comment, signature, text, isDrawn }) => ({ comment, signature, text, isDrawn })) });
		if (kept.size > renderedFilesKept) kept.delete(kept.keys().next().value!);
	};
	/** Moves the caret out of lines that are to be hidden, or to a place that was asked for. */
	const moveCaret = (own: RenderedEditor, lineNumber: number) => {
		const model = own.editor.getModel()!; own.isMoving = true;
		try { own.editor.setPosition({ lineNumber, column: Math.max(1, model.getLineFirstNonWhitespaceColumn(lineNumber)) }); } finally { own.isMoving = false; }
	};

	// ----- What is drawn
	const element = (own: RenderedEditor, item: RenderedItem): RenderedZone => {
		const document = own.editor.getContainerDomNode().ownerDocument, part = (tag: string, className: string) => { const made = document.createElement(tag); made.className = className; return made; };
		const domNode = part('div', 'rb-rendered-zone'), drawn = part('div', 'rb-rendered-comment'), marginDomNode = part('div', 'rb-rendered-margin'), mark = part('div', `${renderedMark} codicon codicon-edit`); let pressed: HTMLElement | undefined;
		const zone: RenderedZone = { id: '', made: { afterLineNumber: 0, heightInPx: 0, domNode, marginDomNode, ordinal: 1, showInHiddenAreas: false }, element: drawn, mark, signature: item.signature, firstLink: firstRenderedLink(item.comment), look: '' };
		// The item of the zone: another reading of the file may have brought another one.
		const now = () => own.items.find(other => other.zone === zone);
		const follow = async (link: number) => {
			const box = pressed?.getBoundingClientRect(); if (!box) return;
			const ask = () => { const at = now(); return at && own.version !== undefined ? host.follow({ uri: own.uri, version: own.version, link: link - zone.firstLink + firstRenderedLink(at.comment) }, box) : Promise.resolve(true); };
			if (!await ask() && await read(own)) await ask();
		};
		drawn.append(...drawJavaDocumentation(document, { kind: '', name: '', label: '', definition: [], content: item.comment.content, sections: item.comment.sections }, link => void follow(link), host.outside));
		for (const link of drawn.querySelectorAll('a')) link.tabIndex = -1;
		// A paragraph that begins the comment has no space above it; one after a first sentence has.
		const first = drawn.querySelector('.rb-java-doc-content')?.firstChild as HTMLElement | null | undefined; if (first?.nodeType === 1) first.classList.add('rb-rendered-first');
		domNode.append(drawn); marginDomNode.append(mark); mark.hidden = true; mark.title = host.title();
		domNode.addEventListener('click', event => { pressed = (event.target as HTMLElement).closest('a') ?? undefined; }, true);
		// The caret cannot stand in what is drawn: it goes to the declaration.
		const press = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); const at = now(), index = at ? own.items.indexOf(at) : -1, place = index < 0 ? undefined : placeOf(own, index); if (place && !(event.target as HTMLElement).closest('a')) moveCaret(own, place.endLineNumber + 1); own.editor.focus(); };
		domNode.addEventListener('mousedown', press);
		domNode.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation(); host.menu({ x: event.clientX, y: event.clientY }, () => { const at = now(); if (at) void toggle(own.editor, at); }); });
		mark.addEventListener('mousedown', event => { event.preventDefault(); event.stopPropagation(); if (event.button) return; const at = now(); if (at) void toggle(own.editor, at); });
		return zone;
	};
	/** Where a comment begins, how wide it may be and how large its text is. */
	const lookOf = (own: RenderedEditor, model: ITextModel, line: number) => {
		const { editor } = own, { contentWidth, verticalScrollbarWidth, glyphMarginLeft, glyphMarginWidth } = editor.getLayoutInfo(), { width, size } = host.look(), tab = model.getOptions().tabSize;
		let column = 0; for (const letter of model.getLineContent(line)) { if (letter === '\t') column += tab - column % tab; else if (letter === ' ') column++; else break; }
		const left = Math.round(column * editor.getOption(EditorOption.fontInfo).spaceWidth), height = editor.getOption(EditorOption.lineHeight);
		return { left, width: Math.max(renderedLeast, Math.min(width, contentWidth - verticalScrollbarWidth - left - 4)), size, icon: glyphMarginLeft + Math.max(0, Math.round((Math.min(glyphMarginWidth, height) - 16) / 2)), top: Math.max(0, Math.round((height - 16) / 2)) };
	};
	/** Gives the zones their look, and the height that their text needs with it. */
	const measure = (own: RenderedEditor, list: readonly { readonly zone: RenderedZone; readonly look: ReturnType<typeof lookOf> }[]) => {
		const node = own.editor.getDomNode(); if (!node || !list.length) return;
		const room = node.ownerDocument.createElement('div'); room.className = 'rb-rendered-measure';
		for (const { zone: { element: drawn, mark, ...zone }, look } of list) {
			drawn.style.marginLeft = `${look.left}px`; drawn.style.width = `${look.width}px`; drawn.style.fontSize = `${look.size}px`; mark.style.left = `${look.icon}px`; mark.style.top = `${look.top}px`; void zone;
			room.append(drawn);
		}
		node.append(room); const heights = list.map(({ zone }) => zone.element.offsetHeight);
		// 4 px stay free above and below.
		for (const [index, { zone, look }] of list.entries()) { zone.made.heightInPx = heights[index] + 8; zone.look = JSON.stringify(look); zone.made.domNode.append(zone.element); }
		room.remove();
	};
	/** What the eye rests on stays where it is on the screen: the line of the caret, or the first line that is not hidden. */
	const inPlace = (own: RenderedEditor, isHidden: (line: number) => boolean, change: () => void) => {
		const { editor } = own, caret = editor.getPosition()?.lineNumber, ranges = editor.getVisibleRanges(), isSeen = (line: number) => ranges.some(range => range.startLineNumber <= line && line <= range.endLineNumber);
		let line = caret !== undefined && isSeen(caret) && !isHidden(caret) ? caret : undefined;
		if (line === undefined) for (const range of ranges) { for (let at = range.startLineNumber; at <= range.endLineNumber && line === undefined; at++) if (!isHidden(at)) line = at; if (line !== undefined) break; }
		const before = line === undefined ? 0 : editor.getTopForLineNumber(line) - editor.getScrollTop();
		change();
		if (line === undefined) return; const top = editor.getTopForLineNumber(line) - before; if (Math.round(top) !== Math.round(editor.getScrollTop())) editor.setScrollTop(Math.max(0, top));
	};
	/** Hides the lines of the drawn comments and puts their zones there; those of the others go. */
	const apply = (own: RenderedEditor) => {
		const { editor } = own, model = editor.getModel(); if (!model || !owns.has(editor)) return;
		const drawn: { item: RenderedItem; first: number; last: number }[] = [];
		for (const [index, item] of own.items.entries()) {
			const at = item.isDrawn ? placeOf(own, index) : undefined;
			// An edit has joined the comment with other text, or nothing follows it any more.
			if (at && at.endLineNumber < model.getLineCount() && isBlankBefore(model, at.startLineNumber, at.startColumn) && !model.getLineContent(at.endLineNumber).slice(at.endColumn - 1).trim()) drawn.push({ item, first: at.startLineNumber, last: at.endLineNumber });
			else item.isDrawn = false;
		}
		if (!drawn.length && !own.zones.size) return;
		const isHidden = (line: number) => drawn.some(({ first, last }) => first <= line && line <= last), added: RenderedZone[] = [], measured: { zone: RenderedZone; look: ReturnType<typeof lookOf> }[] = [];
		for (const { item, first, last } of drawn) {
			if (item.zone && item.zone.signature !== item.signature) item.zone = undefined;
			if (!item.zone) added.push(item.zone = element(own, item));
			const look = lookOf(own, model, first), { zone } = item; zone.made.afterLineNumber = last; if (zone.look !== JSON.stringify(look)) measured.push({ zone, look });
		}
		measure(own, measured);
		const now = new Set(drawn.map(({ item }) => item.zone!)), caret = editor.getPosition(), within = caret && drawn.find(({ first, last }) => first <= caret.lineNumber && caret.lineNumber <= last);
		if (within) moveCaret(own, within.last + 1);
		inPlace(own, isHidden, () => {
			editor.setHiddenAreas(drawn.map(({ first, last }) => ({ startLineNumber: first, startColumn: 1, endLineNumber: last, endColumn: 1 })), own);
			editor.changeViewZones(accessor => {
				for (const zone of own.zones) if (!now.has(zone)) accessor.removeZone(zone.id); else accessor.layoutZone(zone.id);
				for (const zone of added) zone.id = accessor.addZone(zone.made);
			});
		});
		own.zones = now; for (const item of own.items) if (item.zone && !now.has(item.zone)) item.zone = undefined;
		if (own.hovered && !own.items.includes(own.hovered)) hover(own, undefined);
		paint(own);
	};
	// The text has the color of a documentation comment in the scheme, which the tokens of one of them tell.
	let themes: { dispose(): void } | undefined;
	const paint = (own: RenderedEditor) => {
		const model = own.editor.getModel(), node = own.editor.getContainerDomNode(); if (!model || !own.zones.size || own.color) return;
		themes ??= TokenizationRegistry.onDidChange(event => { if (event.changedColorMap) for (const each of owns.values()) { each.color = undefined; paint(each); } });
		const colors = TokenizationRegistry.getColorMap?.();
		for (const index of own.items.keys()) {
			const at = placeOf(own, index), tokens = at && model.tokenization?.getLineTokens?.(at.startLineNumber), color = tokens && tokens.getCount() ? tokens.getForeground(tokens.getCount() - 1) : 0;
			// 0 is no color, 1 that of a text without tokens.
			if (color > 1 && colors?.[color]) { own.color = colors[color].toString(); node.style.setProperty('--rb-rendered-color', own.color); return; }
		}
	};

	// ----- The comments of a file
	const place = (own: RenderedEditor, model: ITextModel) => own.places.set(own.items.map(({ comment }) => ({
		range: { startLineNumber: comment.first + 1, startColumn: Math.max(1, model.getLineFirstNonWhitespaceColumn(comment.first + 1)), endLineNumber: comment.last + 1, endColumn: model.getLineLastNonWhitespaceColumn(comment.last + 1) || 1 },
		options: { description: 'Rocketbrain documentation comment', stickiness: 1 /* it never grows at its edges */ } })));
	const textOf = (model: ITextModel, { first, last }: RenderedComment) => model.getValueInRange({ startLineNumber: first + 1, startColumn: 1, endLineNumber: last + 1, endColumn: model.getLineMaxColumn(last + 1) }).trim();
	const take = (own: RenderedEditor, model: ITextModel, version: number, comments: readonly RenderedComment[]) => {
		const isFirst = own.version === undefined, before = new Map<number, { item: RenderedItem; last: number }>(), caret = own.editor.getPosition(), selection = own.editor.getSelection();
		if (isFirst) own.isUsual = host.usual(own.editor);
		for (const [index, item] of own.items.entries()) { const at = placeOf(own, index); if (at) before.set(at.startLineNumber - 1, { item, last: at.endLineNumber - 1 }); }
		// Whoever went to a place inside a comment reads its text there. A file that has just been opened has its caret at the start.
		const isAt = ({ first, last }: RenderedComment) => !!caret && first < caret.lineNumber && caret.lineNumber <= last + 1 && !(caret.lineNumber === 1 && caret.column === 1 && selection?.isEmpty() !== false);
		const items = comments.filter(({ first, last }) => first >= 0 && first <= last && last + 1 < model.getLineCount()).map((comment): RenderedItem => {
			const old = before.get(comment.first)?.item, signature = renderedSignature(comment), text = textOf(model, comment); before.delete(comment.first);
			return old ? Object.assign(old, { comment, signature, text }) : { comment, signature, text, isDrawn: isFirst && own.isUsual && !isAt(comment) };
		});
		// A class that cannot be read for a moment, as its text is being typed, keeps the comments that are still there.
		for (const [first, { item, last }] of before) {
			const comment = { ...item.comment, first, last, until: item.comment.until + first - item.comment.first };
			if (item.isDrawn && item.text && textOf(model, comment) === item.text) items.push(Object.assign(item, { comment }));
		}
		own.items = items.sort((a, b) => a.comment.first - b.comment.first); own.version = version; own.tries = 0;
		place(own, model); apply(own); keep(own);
	};
	const later = (own: RenderedEditor, delay: number) => { const view = viewOf(own); view.clearTimeout(own.timer); own.timer = view.setTimeout(() => { own.timer = undefined; void read(own); }, delay); };
	/** Asks for the comments of the text on screen; true when they have come. */
	async function read(own: RenderedEditor): Promise<boolean> {
		const model = own.editor.getModel(), asked = ++own.asked; if (!model || model.getLanguageId() !== 'java' || !owns.has(own.editor)) return false;
		viewOf(own).clearTimeout(own.timer); own.timer = undefined;
		const answer = await host.read(own.uri).catch(() => undefined);
		if (asked !== own.asked || !owns.has(own.editor) || own.editor.getModel() !== model) return false;
		// The extension may not know a text that was opened or changed this moment.
		if (!answer || answer.version !== model.getVersionId()) { if (++own.tries < renderedTries) later(own, wait.again); return false; }
		take(own, model, answer.version, answer.comments); return true;
	}
	const clear = (own: RenderedEditor) => { if (!own.zones.size) return; own.editor.setHiddenAreas([], own); own.editor.changeViewZones(accessor => { for (const { id } of own.zones) accessor.removeZone(id); }); own.zones = new Set(); };
	const start = (own: RenderedEditor) => {
		const model = own.editor.getModel();
		// Another text has none of the zones; the same one with all of its content replaced still has them.
		if (model) clear(own);
		Object.assign(own, { items: [], zones: new Set(), uri: model?.uri.toString() ?? '', version: undefined, tries: 0, hovered: undefined, color: undefined, isUsual: false }); own.asked++; viewOf(own).clearTimeout(own.timer); own.timer = undefined; own.marks.clear(); own.places.clear();
		if (!model || model.getLanguageId() !== 'java') return;
		const known = kept.get(own.uri);
		if (known?.version !== model.getVersionId()) { later(own, 0); return; }
		own.items = known.items.map(item => ({ ...item })); own.version = known.version; own.isUsual = known.isUsual; place(own, model); apply(own);
	};
	/** Draws the comments of an editor as they are from the start, if that has changed. */
	const reset = (editor: ICodeEditor) => {
		const own = owns.get(editor), isUsual = host.usual(editor); if (!own || own.version === undefined || own.isUsual === isUsual) return;
		own.isUsual = isUsual; for (const item of own.items) item.isDrawn = isUsual;
		apply(own); keep(own);
	};

	// ----- One comment
	const show = (own: RenderedEditor, item: RenderedItem, isDrawn: boolean) => { item.isDrawn = isDrawn; apply(own); keep(own); };
	async function toggle(editor: ICodeEditor, pressed?: RenderedItem): Promise<void> {
		const own = owns.get(editor), model = editor.getModel(); if (!own || !model) return;
		// The numbers of the lines are those of the text that was read.
		if (!pressed && own.version !== model.getVersionId() && !await read(own)) return;
		const caret = editor.getPosition(), item = pressed ?? (caret ? renderedCommentAt(own.items, caret.lineNumber - 1) : undefined); if (!item) return;
		show(own, item, !item.isDrawn);
		const at = pressed && !item.isDrawn ? placeOf(own, own.items.indexOf(item)) : undefined; if (at) moveCaret(own, at.startLineNumber);
		if (pressed) editor.focus();
	}
	/** The icon in the gutter stands beside the comment that the pointer is at. */
	const hover = (own: RenderedEditor, item: RenderedItem | undefined) => {
		const isText = !!item && !item.isDrawn, at = isText ? placeOf(own, own.items.indexOf(item)) : undefined;
		if (own.hovered === item && own.marks.length === (at ? 1 : 0) && (!item?.zone || !item.zone.mark.hidden)) return;
		if (own.hovered?.zone) own.hovered.zone.mark.hidden = true;
		own.hovered = item; if (item?.zone) { item.zone.mark.hidden = false; item.zone.mark.title = host.title(); }
		if (at) own.marks.set([{ range: { startLineNumber: at.startLineNumber, startColumn: 1, endLineNumber: at.startLineNumber, endColumn: 1 }, options: { description: 'Rocketbrain rendered view', glyphMarginClassName: `${renderedMark} codicon codicon-open-preview`, glyphMargin: { position: 2 }, glyphMarginHoverMessage: { value: host.title() } } }]);
		else own.marks.clear();
	};

	const meet = (editor: ICodeEditor) => {
		const node = editor.getContainerDomNode(), own: RenderedEditor = { editor, places: editor.createDecorationsCollection(), marks: editor.createDecorationsCollection(), drops: [], items: [], zones: new Set(), uri: '', isUsual: false, asked: 0, tries: 0, isMoving: false }, view = viewOf(own);
		// Before the editor hears of a press on the icon.
		const press = (event: MouseEvent) => { if (event.button || !(event.target as HTMLElement | null)?.closest?.(`.glyph-margin-widgets .${renderedMark}`) || !own.hovered) return; event.preventDefault(); event.stopPropagation(); void toggle(editor, own.hovered); };
		const settle = () => { own.layout ??= view.setTimeout(() => { own.layout = undefined; if (own.zones.size) apply(own); }, 50); };
		node.addEventListener('mousedown', press, true); owns.set(editor, own);
		own.drops.push(editor.onDidChangeModel(() => start(own)), editor.onDidDispose(() => part(editor, true)), editor.onDidLayoutChange(settle), editor.onDidChangeConfiguration(event => { if (event.hasChanged(EditorOption.fontInfo) || event.hasChanged(EditorOption.lineHeight)) settle(); }),
			editor.onDidChangeModelContent(event => {
				if (event.isFlush) { start(own); return; }
				if (own.version === undefined) return;
				if (own.zones.size && event.changes.some(({ range, text }) => range.startLineNumber !== range.endLineNumber || text.includes('\n'))) apply(own);
				if (own.zones.size) later(own, wait.edit);
			}),
			// Going to a place in a drawn comment opens its text.
			editor.onDidChangeCursorPosition(({ position }) => {
				if (own.isMoving || !own.zones.size) return;
				const find = () => own.items.find((item, index) => { const at = item.isDrawn ? placeOf(own, index) : undefined; return !!at && at.startLineNumber <= position.lineNumber && position.lineNumber <= at.endLineNumber; }); if (!find()) return;
				queueMicrotask(() => { const item = owns.get(editor) === own ? find() : undefined; if (!item) return; show(own, item, false); editor.revealPositionInCenterIfOutsideViewport(position); });
			}),
			editor.onMouseMove(({ target }) => {
				const model = editor.getModel(); if (own.version === undefined || !model) return;
				// 5 and 8: a zone in the gutter and in the text.
				if (target.type === 5 || target.type === 8) { const { viewZoneId } = target.detail as { viewZoneId: string }; hover(own, own.items.find(({ zone }) => zone?.id === viewZoneId)); return; }
				const line = target.position?.lineNumber; if (own.version !== model.getVersionId() && own.timer === undefined) later(own, wait.edit);
				hover(own, line === undefined ? undefined : own.items.find((item, index) => { const at = item.isDrawn ? undefined : placeOf(own, index); return !!at && at.startLineNumber <= line && line <= at.endLineNumber; }));
			}),
			editor.onMouseLeave(() => hover(own, undefined)),
			editor.onDidChangeModelTokens(() => { if (own.zones.size && !own.color) paint(own); }),
			{ dispose: () => { node.removeEventListener('mousedown', press, true); view.clearTimeout(own.timer); view.clearTimeout(own.layout); } });
		start(own);
	};
	const part = (editor: ICodeEditor, isGone = false) => {
		const own = owns.get(editor); if (!own) return;
		for (const drop of own.drops) drop.dispose();
		if (!isGone && editor.getModel()) { hover(own, undefined); clear(own); own.places.clear(); }
		owns.delete(editor);
	};
	/** Other editors are on screen. */
	const update = () => { const now = new Set(host.editors().filter(editor => typeof editor.createDecorationsCollection === 'function' && typeof editor.onDidChangeModelContent === 'function')); for (const editor of [...owns.keys()]) if (!now.has(editor)) part(editor); for (const editor of now) if (!owns.has(editor)) meet(editor); };
	update();
	return {
		update, reset, toggle,
		/** The extension can read files now. */
		again: () => { for (const own of owns.values()) if (own.version === undefined) { own.tries = 0; later(own, 0); } },
		/** The width or the size of the text has changed. */
		refresh: () => { for (const own of owns.values()) if (own.zones.size) apply(own); },
		dispose() { themes?.dispose(); for (const editor of [...owns.keys()]) part(editor); kept.clear(); },
	};
}

const renderedWidthKey = 'rocketbrain.editor.documentationCommentWidth', renderedSizeKey = 'rocketbrain.java.documentationFontSize', renderedWidth = 680, renderedWidest = 5000;

/** The comments of this window with their commands and the menu of a drawn one. */
export function connectRenderedComments(host: Pick<ReaderModeHost, 'root' | 'editors' | 'configuration' | 'say'> & {
	readonly reader: ReaderMode;
	active(): ICodeEditor | undefined;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	command(id: string, run: (...args: unknown[]) => unknown): { dispose(): void };
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
}) {
	const { configuration, reader } = host, toggleId = 'rocketbrain.desktop.toggleRenderedView', allId = 'rocketbrain.desktop.renderAllDocComments', connectId = 'rocketbrain.desktop.renderedComments.connect';
	let keys: IKeybindingService | undefined; const titled = (title: string) => { const key = keys?.lookupKeybinding(toggleId)?.getLabel(); return key ? `${title} (${key})` : title; };
	Registry.as<{ registerConfiguration?(node: object): unknown } | undefined>('base.contributions.configuration')?.registerConfiguration?.({ id: 'rocketbrainRenderedComments', properties: {
		[renderAllCommentsKey]: { type: 'boolean', default: false, scope: 1 /* the application */, description: 'Editor | General | Appearance | Render documentation comments: draws the documentation comments of Java files in place of their text.' },
		[renderedWidthKey]: { type: 'number', default: renderedWidth, minimum: 100, maximum: renderedWidest, scope: 1, description: 'The width in pixels up to which a drawn documentation comment grows.' } } });
	const all = () => configuration.getValue?.(renderAllCommentsKey) === true, write = (key: string, value: unknown) => void Promise.resolve(configuration.updateValue(key, value, 2 /* the user */)).catch(host.say);
	const width = () => { const own = configuration.getValue?.(renderedWidthKey); return typeof own === 'number' && own >= 100 ? Math.min(renderedWidest, own) : renderedWidth; };
	const size = () => { const own = configuration.getValue?.(renderedSizeKey); return typeof own === 'number' && documentationSizes.includes(own) ? own : documentationSizes[2]; };
	let closeLook: (() => void) | undefined;
	const look = (point: { x: number; y: number }) => { closeLook?.(); closeLook = showDocumentationSize(host.root, point, documentationSizes.indexOf(size()), at => write(renderedSizeKey, documentationSizes[at]), undefined, { value: width(), usual: renderedWidth, least: 100, most: renderedWidest, change: value => write(renderedWidthKey, value) }); };
	const comments = createRenderedComments({
		editors: () => host.editors(), read: uri => host.run('rocketbrain.java.renderedComments', uri), usual: editor => reader.drawsComments(editor) || all(), look: () => ({ width: width(), size: size() }), title: () => titled('Toggle Rendered View'),
		follow: async ({ uri, version, link }, anchor) => { const page = await host.run<object>('rocketbrain.java.renderedCommentLink', uri, version, link); if (page) await host.run('rocketbrain.desktop.javaDocumentationAt', page, { left: anchor.left, top: anchor.top, bottom: anchor.bottom }); return !!page; },
		outside: address => void host.run('vscode.open', address).catch(host.say),
		menu: (point, toggle) => host.menu(point, 'Documentation comment', [{ title: titled('Toggle Rendered View'), run: toggle }, { title: 'Render All Doc Comments', checked: all(), run: () => write(renderAllCommentsKey, !all()) }, { title: 'Adjust Appearance…', run: () => look(point) }]),
	});
	const settings = configuration.onDidChangeConfiguration?.(event => {
		if (event.affectsConfiguration(renderAllCommentsKey)) for (const editor of host.editors()) comments.reset(editor);
		if (event.affectsConfiguration(renderedWidthKey) || event.affectsConfiguration(renderedSizeKey)) comments.refresh();
	});
	const drops = [comments, reader.onChange(editor => comments.reset(editor)), ...settings ? [settings] : [],
		host.command(toggleId, () => { const editor = host.active(); return editor && comments.toggle(editor); }), host.command(allId, () => write(renderAllCommentsKey, !all())), host.command('rocketbrain.desktop.renderedComments.again', () => comments.again()),
		...([[toggleId, 'Toggle Rendered View'], [allId, 'Render All Doc Comments']] as const).map(([id, title]) => MenuRegistry.addCommand({ id, title, precondition: ContextKeyExpr.deserialize('editorLangId == java') }))];
	drops.push(CommandsRegistry.registerCommand(connectId, accessor => { keys = accessor.get(IKeybindingService); })); void host.run(connectId).catch(() => undefined);
	return { update: () => comments.update(), dispose() { closeLook?.(); for (const drop of drops) drop?.dispose?.(); } };
}
// END ROCKETBRAIN RENDERED COMMENTS
