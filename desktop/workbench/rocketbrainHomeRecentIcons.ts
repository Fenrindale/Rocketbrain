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
// END ROCKETBRAIN HOME RECENT ICONS
