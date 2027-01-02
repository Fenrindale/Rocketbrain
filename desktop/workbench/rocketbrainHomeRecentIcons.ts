import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN HOME RECENT ICONS
export const homeProjectIconMaxFileBytes = 256 * 1024;
export const homeProjectIconMaxDataUrlLength = 24 * 1024;
export const homeProjectIconMaxSaved = 100;
export const homeProjectIconPngPattern = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/;

export function readHomeRecentIcons(raw: string | null | undefined): Map<string, string> {
	const icons = new Map<string, string>();
	if (!raw || raw.length > 3_000_000) return icons;
	try {
		const saved: unknown = JSON.parse(raw);
		if (!Array.isArray(saved)) return icons;
		for (const entry of saved.slice(0, homeProjectIconMaxSaved)) {
			if (!Array.isArray(entry) || typeof entry[0] !== 'string' || entry[0].length > 1024 ||
				typeof entry[1] !== 'string' || entry[1].length > homeProjectIconMaxDataUrlLength ||
				!homeProjectIconPngPattern.test(entry[1])) continue;
			icons.set(entry[0], entry[1]);
		}
	} catch { /* Ignore damaged saved icon data. */ }
	return icons;
}

const homeProjectIconSvgElements = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line',
	'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop', 'title', 'desc']);
const homeProjectIconSvgAttributes = new Set(['xmlns', 'width', 'height', 'viewBox', 'x', 'y', 'x1', 'y1',
	'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'fill-rule', 'fill-opacity',
	'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-opacity',
	'opacity', 'transform', 'offset', 'stop-color', 'stop-opacity', 'font-size', 'font-family',
	'font-weight', 'text-anchor', 'id', 'gradientUnits', 'gradientTransform', 'fx', 'fy']);

// A chosen SVG project icon keeps only the drawing elements and attributes above, points nowhere outside itself and has a
// sane size; the checked root element comes back.
export function checkHomeProjectIconSvg(window: Window & typeof globalThis, svg: string): Element {
	if (!svg || /<!|<\?(?!xml\b)/i.test(svg)) throw new Error('The SVG icon contains unsupported XML.');
	const parsed = new window.DOMParser().parseFromString(svg, 'image/svg+xml');
	const root = parsed.documentElement;
	if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' ||
		parsed.getElementsByTagName('parsererror').length) throw new Error('Choose a valid SVG icon.');
	const nodes: Element[] = [root];
	for (let index = 0; index < nodes.length; index++) {
		const node = nodes[index];
		if (nodes.length > 512 || node.namespaceURI !== 'http://www.w3.org/2000/svg' ||
			!homeProjectIconSvgElements.has(node.localName)) throw new Error('The SVG icon contains unsupported elements.');
		for (const attribute of node.attributes) {
			if (!homeProjectIconSvgAttributes.has(attribute.name) || attribute.prefix ||
				(attribute.name === 'xmlns' && attribute.value !== 'http://www.w3.org/2000/svg') ||
				(attribute.name !== 'xmlns' && /[\u0000-\u001f]|url\s*\(|(?:https?|javascript|data|file):|@import/i.test(attribute.value))) {
				throw new Error('The SVG icon contains unsupported attributes.');
			}
		}
		for (const child of node.children) nodes.push(child);
	}
	for (const name of ['width', 'height']) {
		const value = root.getAttribute(name);
		if (value && (!/^\d+(?:\.\d+)?(?:px)?$/.test(value) ||
			Number.parseFloat(value) < 1 || Number.parseFloat(value) > 4096)) {
			throw new Error('The SVG icon has unsupported dimensions.');
		}
	}
	return root;
}

export interface ProjectIconHost {
	readonly root: HTMLElement;
	/** The one place for an open dialog. */
	readonly dialogs: { closeDialog?: (() => void) | undefined };
	readonly icons: Map<string, string>;
	save(): void;
	/** Where the focus goes when what had it is gone. */
	back(): void;
	pick(): Promise<unknown>;
	read(uri: unknown): Promise<{ value: { byteLength: number; toString(): string } }>;
}
const projectPart = <K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className = '', text?: string): HTMLElementTagNameMap[K] => { const made = document.createElement(tag); made.className = className; if (text !== undefined) made.textContent = text; return made; };

/** A chosen SVG as a picture of 64 by 64. */
async function readProjectIcon(host: ProjectIconHost, uri: unknown): Promise<string> {
	const { scheme, path } = uri as { scheme: string; path: string };
	if (scheme !== 'file' || !path.toLocaleLowerCase().endsWith('.svg')) throw new Error('Choose a local SVG file.');
	const file = await host.read(uri), window = host.root.ownerDocument.defaultView! as Window & typeof globalThis;
	if (file.value.byteLength > homeProjectIconMaxFileBytes) throw new Error('The SVG icon exceeds 256 KB.');
	const root = checkHomeProjectIconSvg(window, file.value.toString()), image = new window.Image();
	await new Promise<void>((resolve, reject) => {
		const refuse = () => reject(new Error('The SVG icon could not be decoded.')), timeout = window.setTimeout(refuse, 3000);
		image.onload = () => { window.clearTimeout(timeout); resolve(); };
		image.onerror = () => { window.clearTimeout(timeout); refuse(); };
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(root.outerHTML)}`;
	});
	const { naturalWidth: wide, naturalHeight: high } = image; if (wide < 1 || high < 1 || wide > 4096 || high > 4096) throw new Error('The SVG icon has unsupported dimensions.');
	const canvas = host.root.ownerDocument.createElement('canvas'); canvas.width = 64; canvas.height = 64;
	const context = canvas.getContext('2d'); if (!context) throw new Error('The project icon preview is unavailable.');
	const scale = Math.min(64 / wide, 64 / high), width = wide * scale, height = high * scale;
	context.drawImage(image, (64 - width) / 2, (64 - height) / 2, width, height);
	const png = canvas.toDataURL('image/png'); if (png.length > homeProjectIconMaxDataUrlLength || !homeProjectIconPngPattern.test(png)) throw new Error('The SVG icon is too complex.');
	return png;
}

/** Set Custom Project Icon, for a row of the start page and for the open project. */
export function showProjectIconDialog(host: ProjectIconHost, key: string): void {
	const document = host.root.ownerDocument, previous = document.activeElement as HTMLElement | null, part = projectPart;
	const backdrop = part(document, 'div', 'rb-clone-backdrop rb-home-icon-backdrop'), dialog = part(document, 'div', 'rb-clone-dialog rb-home-icon-dialog');
	dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-label', 'Set Custom Project Icon');
	const title = part(document, 'h2', '', 'Set Custom Project Icon'), preview = part(document, 'div', 'rb-home-icon-preview'), error = part(document, 'p', 'rb-home-icon-error'), footer = part(document, 'div', 'rb-home-icon-footer'); error.setAttribute('role', 'status');
	const button = (text: string) => { const made = part(document, 'button', '', text); made.type = 'button'; return made; }, choose = button('Choose SVG…'), remove = button('Delete'), ok = button('OK'), cancel = button('Cancel');
	let staged = host.icons.get(key), closed = false;
	const render = () => {
		if (staged) { const image = part(document, 'img', 'rb-home-icon-image'); image.src = staged; image.alt = ''; preview.replaceChildren(image); }
		else preview.replaceChildren(part(document, 'span', 'rb-home-icon-placeholder', 'No custom icon'));
		remove.disabled = !staged;
	};
	const close = () => {
		closed = true; backdrop.remove(); if (host.dialogs.closeDialog === close) host.dialogs.closeDialog = undefined;
		if (previous && host.root.contains(previous)) previous.focus(); else host.back();
	};
	choose.addEventListener('click', async () => {
		if (closed || choose.disabled) return; choose.disabled = true; error.textContent = '';
		try { const picked = await host.pick(); if (!picked || closed) return; staged = await readProjectIcon(host, picked); if (!closed) render(); }
		catch { if (!closed) error.textContent = 'Choose a static SVG icon smaller than 256 KB.'; }
		finally { if (!closed) choose.disabled = false; }
	});
	remove.addEventListener('click', () => { staged = undefined; error.textContent = ''; render(); });
	ok.addEventListener('click', () => { host.icons.delete(key); if (staged) host.icons.set(key, staged); host.save(); close(); });
	cancel.addEventListener('click', close);
	dialog.addEventListener('keydown', event => {
		if (event.key === 'Escape') { event.preventDefault(); close(); }
		else if (event.key === 'Enter' && event.target === dialog) { event.preventDefault(); ok.click(); }
	});
	backdrop.addEventListener('mousedown', event => { if (event.target === backdrop) close(); });
	footer.append(choose, remove, ok, cancel); dialog.append(title, preview, error, footer); backdrop.append(dialog); host.root.append(backdrop); host.dialogs.closeDialog = close; render(); choose.focus();
}

// The nine colors of a project have the names of the originals (recorded 2026-12-16) and shades of our own.
export const projectColors: Readonly<Record<string, string>> = { Amber: '#b98a2b', Rust: '#bd6540', Olive: '#87913a', Grass: '#4d9557', Ocean: '#2f938f', Sky: '#3b8fc0', Cobalt: '#4b70ce', Violet: '#8463c9', Plum: '#ad5b9b' };
const projectColorsKey = 'rocketbrain.workbench.projectColors.v1', projectGradientKey = 'rocketbrain.workbench.projectGradient.v1', projectColorsKept = 200;
export interface ProjectLookHost {
	readonly root: HTMLElement;
	/** The button of the project in the main toolbar. */
	readonly button: HTMLElement;
	/** The open project, or undefined without one. */
	key(): string | undefined;
	name(): string;
	icon(key: string): string | undefined;
	read(key: string): string | null;
	write(key: string, value: string): void;
	chooseIcon(key: string): void;
}
/** The letters of a project: those its first two words begin with. */
export function projectLetters(name: string): string { return name.split(/[^\p{L}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u).filter(Boolean).slice(0, 2).map(word => [...word][0].toUpperCase()).join(''); }
function readProjectColors(text: string | null): Map<string, string> {
	try { const all: unknown = JSON.parse(text ?? '[]'); return new Map(Array.isArray(all) ? all.filter((entry): entry is [string, string] => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' && (entry[1] in projectColors || /^#[0-9a-f]{6}$/iu.test(entry[1]))) : []); } catch { return new Map(); }
}

/** The sign and the color of the open project in the main toolbar, and their rows in its menu. A project that has no color yet has one by its place. */
export function createProjectLook(host: ProjectLookHost): { update(): void; rows(): RecordedMenuEntry[] } {
	const document = host.root.ownerDocument; let sign: HTMLElement | undefined, drawn = '';
	const colorOf = (key: string) => { const own = readProjectColors(host.read(projectColorsKey)).get(key); if (own) return own; let sum = 0; for (const letter of key) sum = (sum * 31 + letter.codePointAt(0)!) >>> 0; return Object.keys(projectColors)[sum % Object.keys(projectColors).length]; };
	const shade = (color: string) => projectColors[color] ?? color, isTinted = () => host.read(projectGradientKey) !== 'false';
	const update = () => {
		const key = host.key(), image = key && host.icon(key), look = JSON.stringify(key ? [key, host.name(), colorOf(key), image, isTinted()] : []); if (look === drawn) return; drawn = look;
		sign?.remove(); sign = undefined; host.button.classList.toggle('rb-has-project-sign', !!key); host.root.classList.toggle('rb-project-tinted', !!key && isTinted()); if (!key) return;
		host.root.style.setProperty?.('--rb-project-color', shade(colorOf(key)));
		if (image) { const made = projectPart(document, 'img', 'rb-project-sign'); made.src = image; made.alt = ''; sign = made; } else sign = projectPart(document, 'span', 'rb-project-sign rb-project-letters', projectLetters(host.name()));
		sign.setAttribute('aria-hidden', 'true'); host.button.insertBefore(sign, host.button.children[0] ?? null);
	};
	const paint = (key: string, color: string) => { const all = readProjectColors(host.read(projectColorsKey)); all.delete(key); all.set(key, color); host.write(projectColorsKey, JSON.stringify([...all].slice(-projectColorsKept))); update(); };
	const custom = (key: string) => {
		const picker = projectPart(document, 'input', 'rb-project-color-picker'); picker.type = 'color'; picker.tabIndex = -1; picker.value = shade(colorOf(key)); picker.setAttribute('aria-label', 'Project color'); host.button.parentElement?.append(picker);
		picker.addEventListener('change', () => { paint(key, picker.value); picker.remove(); }); picker.addEventListener('cancel', () => picker.remove()); picker.click();
	};
	return { update, rows() {
		const key = host.key(), now = key && colorOf(key); if (!key) return [{ title: 'Change Project Color' }, { title: 'Set Custom Project Icon…' }, { title: 'Show Project Gradient' }];
		return [{ title: 'Change Project Color', rows: [...Object.keys(projectColors).map(color => ({ title: color === now ? `${color} (Current)` : color, run: () => paint(key, color) })), '-', { title: 'Custom Color…', run: () => custom(key) }] },
			{ title: 'Set Custom Project Icon…', run: () => host.chooseIcon(key) }, { title: 'Show Project Gradient', checked: isTinted(), run: () => { host.write(projectGradientKey, String(!isTinted())); update(); } }];
	} };
}
// END ROCKETBRAIN HOME RECENT ICONS
