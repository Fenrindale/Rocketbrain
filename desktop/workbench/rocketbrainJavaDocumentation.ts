import type { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { documentationMore, showDocumentationPopup } from './rocketbrainToolWindowLayouts.js';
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

/** Shows the page the extension read for the caret. The popup takes the focus; Ctrl+Q in it opens the tool window with the page on show. */
export function connectJavaDocumentation(host: JavaDocumentationHost) {
	let shown: { close(): void } | undefined;
	const show = (value: unknown) => {
		const { id, page, uri, line, character } = (value ?? {}) as Partial<NumberedPage> & { uri?: string; line?: number; character?: number };
		const control = host.editor(), model = control?.getModel?.();
		shown?.close();
		if (typeof id !== 'number' || !page || !control || !model || model.uri.toString() !== uri || line === undefined || character === undefined) return false;
		const at = control.getScrolledVisiblePosition({ lineNumber: line + 1, column: character + 1 }), box = control.getDomNode()?.getBoundingClientRect();
		if (!at || !box) return false;
		const pages: NumberedPage[] = [{ id, page }], body = host.root.ownerDocument.createElement('div');
		let current = 0, asked = 0;
		body.className = 'rb-source-doc-body';
		const draw = () => {
			asked++;
			body.replaceChildren(...drawJavaDocumentation(body.ownerDocument, pages[current].page, follow, address => void host.run('vscode.open', address).catch(host.say)));
			body.scrollTop = 0; popup.element.setAttribute('aria-label', `Documentation: ${pages[current].page.label}`); popup.place(); popup.focus();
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
		const popup = showDocumentationPopup(host.root, { left: box.left + at.left, top: box.top + at.top, bottom: box.top + at.top + at.height }, page.label, body, {
			className: 'rb-java-doc', open, closed: () => { if (shown === popup) shown = undefined; },
			more: point => host.menu(point, 'More', documentationMore(open, host.options(), { back: current > 0 ? () => void go(-1) : undefined, forward: pages[current + 1] ? () => void go(1) : undefined })),
			key: event => {
				const by = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0;
				if (!by || event.shiftKey || event.metaKey || event.ctrlKey !== event.altKey) return false;
				go(by); return true;
			},
		});
		shown = popup; draw();
		return true;
	};
	return { show, dispose: () => shown?.close() };
}
// END ROCKETBRAIN JAVA DOCUMENTATION
