import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { documentationMore, showDocumentationPopup, treeRowPlace } from './rocketbrainToolWindowLayouts.js';
import type { DocumentationOptions, RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN JAVA DOCUMENTATION
// Quick Documentation of a Java name below the caret, as IntelliJ IDEA 2026.3 shows it: the owner, the declaration, the text of its comment
// and the table of its tags (docs/desktop-04540-java-documentation-page.md). The extension reads the page (src/java/documentation-page.js);
// a link shows the page of its name in the same popup, and Left and Right go through the pages it showed.

/** Text, or an element with its content: k is the kind of a word, to the number of a link of the page, href an outside address. */
export type JavaDocumentationNode = string | { t: string; c: JavaDocumentationNode[]; k?: string; to?: number; href?: string };
export interface JavaDocumentationPage {
	kind: string; name: string; label: string; owner?: { icon: string; text: string; to?: number };
	definition: JavaDocumentationNode[]; content: JavaDocumentationNode[]; sections: { label: string; items: JavaDocumentationNode[][] }[];
	place?: { icon: string; text: string }; isPlain?: boolean;
}
export interface JavaDocumentationHost {
	readonly root: HTMLElement;
	run<T>(command: string, ...args: unknown[]): Promise<T | undefined>;
	say(error: unknown): void;
	menu(point: { x: number; y: number }, label: string, entries: RecordedMenuEntry[]): void;
	editor(): ICodeEditor | undefined;
	options(): DocumentationOptions;
}
type NumberedPage = { id: number; page: JavaDocumentationPage };

const javaDocumentationTags = new Set(['p', 'b', 'i', 'u', 's', 'code', 'sub', 'sup', 'small', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'pre', 'span', 'br', 'hr']);
const javaDocumentationIcons: Record<string, [icon: string, color?: string]> = { class: ['symbol-class', 'class'], interface: ['symbol-interface', 'interface'], annotation: ['symbol-interface', 'interface'], enum: ['symbol-enum', 'enumerator'], package: ['package'], module: ['folder'], library: ['library'] };

/** The elements of a page. follow gets the number of a pressed link, outside its address. */
export function drawJavaDocumentation(document: Document, page: JavaDocumentationPage, follow: (link: number) => void, outside: (address: string) => void): HTMLElement[] {
	const part = (tag: string, className?: string, ...inside: (string | HTMLElement)[]) => { const element = document.createElement(tag); if (className) element.className = className; element.append(...inside); return element; };
	const icon = (kind = 'class') => { const [name, color] = javaDocumentationIcons[kind] ?? javaDocumentationIcons.class, sign = part('span', `rb-java-doc-icon codicon codicon-${name}`); if (color) sign.style.color = `var(--vscode-symbolIcon-${color}Foreground)`; return sign; };
	const link = (run: () => void, ...inside: (string | HTMLElement)[]) => { const item = part('a', 'rb-java-doc-link', ...inside) as HTMLAnchorElement; item.href = '#'; item.addEventListener('click', event => { event.preventDefault(); run(); }); return item; };
	const draw = (item: JavaDocumentationNode): string | HTMLElement => {
		if (typeof item === 'string') return item;
		if (item.t === 'icon') return icon(item.k);
		const inside = item.c.map(draw), { to, href } = item;
		const made = item.t === 'block' ? part('pre', 'rb-java-doc-block', ...inside) : item.t !== 'a' ? part(javaDocumentationTags.has(item.t) ? item.t : 'span', undefined, ...inside) :
			to !== undefined ? link(() => follow(to), ...inside) : href && /^https?:\/\//i.test(href) ? link(() => outside(href), ...inside) : part('span', undefined, ...inside);
		if (item.k) made.dataset.kind = item.k;
		return made;
	};
	const { owner, definition, content, sections, place } = page, found: HTMLElement[] = [];
	if (owner) { const { to } = owner, name = part('code', undefined, owner.text); found.push(part('div', 'rb-java-doc-owner', icon(owner.icon), to === undefined ? name : link(() => follow(to), name))); }
	if (definition.length) found.push(part('pre', 'rb-java-doc-definition', ...definition.map(draw)));
	if (definition.length && content.length && !page.isPlain) found.push(part('hr', 'rb-java-doc-rule'));
	if (content.length) found.push(part('div', 'rb-java-doc-content', ...content.map(draw)));
	if (sections.length) {
		const rows = part('tbody');
		for (const { label, items } of sections) rows.append(part('tr', undefined, part('td', 'rb-java-doc-label', label), part('td', undefined, ...items.map(item => part('div', undefined, ...item.map(draw))))));
		found.push(part('table', 'rb-java-doc-sections', rows));
	}
	if (place) found.push(part('div', 'rb-java-doc-place', icon(place.icon), part('span', undefined, place.text)));
	return found;
}

/** Keeps a popup that opened under the mouse as long as the mouse stays on its name, in the popup or on the way there. Another key, a turn
 *  of the wheel elsewhere or the mouse moving away closes it; a popup that got the focus stays. Returns what ends the watch. */
export function watchDocumentationMouse(root: HTMLElement, popup: { element: HTMLElement; close(): void }, name: { left: number; top: number; right: number; bottom: number }): () => void {
	const document = root.ownerDocument, view = document.defaultView!;
	let last = Infinity, waiting: number | undefined;
	const taken = () => !!document.activeElement && popup.element.contains(document.activeElement) || !!root.querySelector('.rb-tool-window-context-menu, .rb-doc-size');
	const away = ({ left, top, right, bottom }: { left: number; top: number; right: number; bottom: number }, { clientX: x, clientY: y }: MouseEvent) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
	const move = (event: MouseEvent) => {
		const far = away(popup.element.getBoundingClientRect(), event), isOn = !far || !away(name, event), before = last;
		last = isOn ? Infinity : far;
		if (isOn || far < before || taken()) { view.clearTimeout(waiting); waiting = undefined; } else waiting ??= view.setTimeout(() => popup.close(), 200);
	};
	const key = (event: KeyboardEvent) => { if (!taken() && !['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) popup.close(); };
	const wheel = (event: Event) => { if (!popup.element.contains(event.target as Node)) popup.close(); };
	document.addEventListener('mousemove', move, true); document.addEventListener('keydown', key, true); document.addEventListener('wheel', wheel, { capture: true, passive: true });
	return () => { view.clearTimeout(waiting); document.removeEventListener('mousemove', move, true); document.removeEventListener('keydown', key, true); document.removeEventListener('wheel', wheel, true); };
}
/** Where a word of an editor stands in the window. Undefined when it is out of sight. */
export function documentationWord(editor: ICodeEditor, line: number, start: number, end: number): { left: number; top: number; right: number; bottom: number } | undefined {
	const from = editor.getScrolledVisiblePosition({ lineNumber: line, column: start }), to = editor.getScrolledVisiblePosition({ lineNumber: line, column: end }), box = editor.getDomNode()?.getBoundingClientRect();
	return from && to && box ? { left: box.left + from.left, top: box.top + from.top, right: box.left + to.left, bottom: box.top + from.top + from.height } : undefined;
}

/** Shows the page the extension read for the caret. The popup takes the focus; Ctrl+Q in it opens the tool window with the page on show. */
export function connectJavaDocumentation(host: JavaDocumentationHost) {
	let shown: { close(): void } | undefined, ofRow: { address: string; popup: { close(): void; focus(): boolean } } | undefined;
	// under: the editor and the word under the mouse. The popup leaves the focus where it is then.
	const show = (value: unknown, under?: { editor: ICodeEditor; word: { left: number; top: number; right: number; bottom: number }; closed(): void }) => {
		const { id, page, uri, line, character, isRow } = (value ?? {}) as Partial<NumberedPage> & { uri?: string; line?: number; character?: number; isRow?: boolean };
		// Of a row of the Project view the popup leaves the focus there, and the key once more moves it into the popup (docs/desktop-04910-project-row-keys.md).
		if (isRow && ofRow && ofRow.popup === shown && ofRow.address === uri && ofRow.popup.focus()) return true;
		const row = isRow ? treeRowPlace(host.root) : undefined, control = under?.editor ?? host.editor(), model = control?.getModel?.();
		shown?.close(); if (isRow) return !!row && typeof id === 'number' && !!page && present(id, page, row, uri);
		if (typeof id !== 'number' || !page || !control || !model || model.uri.toString() !== uri || line === undefined || character === undefined) return false;
		const at = control.getScrolledVisiblePosition({ lineNumber: line + 1, column: character + 1 }), box = control.getDomNode()?.getBoundingClientRect();
		if (!at || !box) return false;
		return present(id, page, { left: box.left + at.left, top: box.top + at.top, bottom: box.top + at.top + at.height }, undefined, under);
	};
	const present = (id: number, page: JavaDocumentationPage, anchor: { left: number; top: number; bottom: number }, address?: string, under?: { word: { left: number; top: number; right: number; bottom: number }; closed(): void }): boolean => {
		const pages: NumberedPage[] = [{ id, page }], body = host.root.ownerDocument.createElement('div');
		let current = 0, asked = 0, unwatch: (() => void) | undefined;
		body.className = 'rb-source-doc-body';
		const draw = () => {
			asked++;
			body.replaceChildren(...drawJavaDocumentation(body.ownerDocument, pages[current].page, follow, address => void host.run('vscode.open', address).catch(host.say)));
			body.scrollTop = 0; popup.element.setAttribute('aria-label', `Documentation: ${pages[current].page.label}`); popup.place(); if (!under && address === undefined || pages.length > 1) popup.focus();
		};
		const go = (by: number) => { if (!pages[current + by]) return false; current += by; draw(); return true; };
		const follow = (link: number) => {
			const from = pages[current], question = ++asked;
			void host.run<NumberedPage>('rocketbrain.java.documentationLink', from.id, link).then(next => {
				if (!next || question !== asked || shown !== popup) return;
				pages.splice(++current, pages.length, next); draw();
			}).catch(host.say);
		};
		const open = () => { const { id: number } = pages[current]; popup.close(); void host.run('rocketbrain.java.documentationOpenPage', number).catch(host.say); };
		const popup = showDocumentationPopup(host.root, anchor, page.label, body, {
			className: 'rb-java-doc', open, closed: () => { unwatch?.(); if (shown === popup) shown = undefined; under?.closed(); },
			more: point => host.menu(point, 'More', documentationMore(open, host.options(), { back: current > 0 ? () => void go(-1) : undefined, forward: pages[current + 1] ? () => void go(1) : undefined })),
			key: event => {
				const by = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0;
				if (!by || event.shiftKey || event.metaKey || event.ctrlKey !== event.altKey) return false;
				go(by); return true;
			},
		});
		shown = popup; if (address !== undefined) ofRow = { address, popup }; draw();
		if (under) unwatch = watchDocumentationMouse(host.root, popup, under.word);
		return true;
	};
	return { show, close: () => shown?.close(), dispose: () => shown?.close() };
}
// END ROCKETBRAIN JAVA DOCUMENTATION
