// BEGIN ROCKETBRAIN FONT PAGE
// Editor > Font as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-editor-font-0245.png (and the IntelliJ IDEA
// shot beside it), the font list with its Monospaced and Proportional groups (settings-editor-font-popup-list-0245.png and
// font-popup-*-0245.png), Typography Settings opened (settings-editor-font-typography-0245.png) with the Main weight and
// Fallback font lists (settings-editor-font-weight-list-0245.png, -fallback-list-0245.png, settings-editor-font-combos-0245.json).
// The form is at the left and an editable preview in the chosen font fills the right side. The editor font settings carry the
// values: the font and its fallback are the first two families of editor.fontFamily, the ligatures and the character variants
// are the font features of editor.fontLigatures.

const genericFamilies = new Set(['monospace', 'serif', 'sans-serif', 'cursive', 'fantasy', 'system-ui', 'ui-monospace']);
// "Consolas, 'Courier New', monospace" as a list of family names.
export function fontFamilies(value: unknown): string[] {
	const text = typeof value === 'string' ? value : '';
	const families: string[] = [];
	for (const part of text.match(/'[^']*'|"[^"]*"|[^,]+/g) ?? []) {
		const name = part.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
		if (name) families.push(name);
	}
	return families;
}
export function fontFamilyValue(families: readonly string[]): string {
	return families.map(name => genericFamilies.has(name) || /^[\w-]+$/.test(name) ? name : `'${name.replace(/'/g, '')}'`).join(', ');
}
// The font is the first family; the fallback is the second unless that is a generic family such as monospace.
// Picking a font replaces only the first family; the fallback fonts after it stay as they are, also when the list is gone
// through with the keyboard and passes one of them.
export function withFont(value: unknown, font: string): string {
	return fontFamilyValue([font, ...fontFamilies(value).slice(1)]);
}
export function fallbackFont(value: unknown): string | undefined {
	const second = fontFamilies(value)[1];
	return second && !genericFamilies.has(second) ? second : undefined;
}
export function withFallback(value: unknown, fallback: string | undefined): string {
	const [font = 'monospace', ...rest] = fontFamilies(value);
	const tail = rest[0] && !genericFamilies.has(rest[0]) ? rest.slice(1) : rest;
	return fontFamilyValue([font, ...(fallback && fallback !== font ? [fallback] : []), ...tail.filter(name => name !== fallback)]);
}

// The font that comes with Rocketbrain (rocketbrainFonts.ts), so it is there on every computer: its weights, the features of its files that
// this page offers, its height above and below the line as parts of the size, and how a window of its own gets it.
export const ownFont = {
	family: 'JetBrains Mono', styles: ['Regular', 'Bold', 'Italic', 'Bold Italic'], ascent: 1.02, descent: 0.3,
	features: ['ss01', 'ss02', 'ss19', 'ss20', 'zero', 'case', 'cv01', 'cv02', 'cv03', 'cv04', 'cv05', 'cv06', 'cv07', 'cv08', 'cv09', 'cv10', 'cv11', 'cv12',
		'cv14', 'cv15', 'cv16', 'cv17', 'cv18', 'cv19', 'cv20', 'cv99'],
	addTo: (_window: Window & typeof globalThis): void => { },
};

// Line height as the original shows it: a factor of the height that a line of the font has by itself, which is its ascent and its descent,
// each up to the next whole pixel. JetBrains Mono at 13 has 14 and 4, and 1.2 times 18 makes the lines of 22 pixels in
// orig-idea/terminal-0219.png. The setting of the editor knows no font: it takes a factor of the font size below 8, pixels from 8, and 0
// for 1.35 times the size.
const fontShapes = new Map<string, { ascent: number; descent: number }>();
const fontShape = (value: unknown) => {
	const family = fontFamilyValue(fontFamilies(value)) || 'monospace';
	let shape = fontShapes.get(family);
	if (!shape) {
		const pen = typeof document === 'undefined' ? null : (document.createElement('canvas') as HTMLCanvasElement).getContext?.('2d');
		if (pen) pen.font = `1000px ${family}`;
		const measured = pen?.measureText('x'), ascent = measured?.fontBoundingBoxAscent, descent = measured?.fontBoundingBoxDescent;
		shape = ascent && descent ? { ascent: ascent / 1000, descent: descent / 1000 } : { ascent: ownFont.ascent, descent: ownFont.descent };
		fontShapes.set(family, shape);
	}
	return shape;
};
const plainHeight = (fontSize: unknown, family: unknown): number => {
	const size = Number(fontSize) || 13, { ascent, descent } = fontShape(family);
	return Math.floor(ascent * size + 0.95) + Math.floor(descent * size + 0.95);
};
export function linePixels(lineHeight: unknown, fontSize: unknown): number {
	const height = Number(lineHeight) || 0, size = Number(fontSize) || 13;
	return Math.round(height <= 0 ? size * 1.35 : height < 8 ? height * size : height);
}
export function lineHeightFactor(lineHeight: unknown, fontSize: unknown, family: unknown): number {
	const plain = plainHeight(fontSize, family), pixels = linePixels(lineHeight, fontSize);
	// The shortest number that makes these pixels.
	for (const steps of [10, 100]) {
		const factor = Math.floor(pixels / plain * steps + 1e-9) / steps;
		if (Math.ceil(plain * factor - 1e-9) === pixels) return factor;
	}
	return Math.round(pixels / plain * 100) / 100;
}
export function lineHeightValue(factor: number, fontSize: unknown, family: unknown): number {
	return Math.round(Math.ceil(plainHeight(fontSize, family) * factor - 1e-9) / (Number(fontSize) || 13) * 10000) / 10000;
}
export const formatSize = (value: number): string => Number.isInteger(value) ? value.toFixed(1) : String(value);

// editor.fontLigatures: true or false, or the font-feature-settings text when character variants are on.
const ligatureOff = "'calt' off, 'liga' off";
export function fontFeatures(value: unknown): { ligatures: boolean; variants: string[] } {
	if (typeof value !== 'string') return { ligatures: value === true, variants: [] };
	const tags = [...value.matchAll(/['"]([a-z0-9]{4})['"]\s*(off|on|\d+)?/gi)];
	const off = new Set(tags.filter(tag => tag[2] === 'off' || tag[2] === '0').map(tag => tag[1]));
	return { ligatures: !off.has('calt') && !off.has('liga'),
		variants: tags.map(tag => tag[1]).filter(tag => tag !== 'calt' && tag !== 'liga' && !off.has(tag)) };
}
export function fontFeaturesValue(ligatures: boolean, variants: readonly string[]): boolean | string {
	if (!variants.length) return ligatures;
	return [ligatures ? "'calt', 'liga'" : ligatureOff, ...variants.map(tag => `'${tag}'`)].join(', ');
}
// The variants the original lists from the font: stylistic sets, slashed zero, case sensitive forms and character variants.
export function variantLabel(tag: string): string | undefined {
	if (/^ss\d\d$/.test(tag)) return `Stylistic Set ${Number(tag.slice(2))}`;
	if (/^cv\d\d$/.test(tag)) return `Character Variant ${Number(tag.slice(2))}`;
	return tag === 'zero' ? 'Slashed Zero' : tag === 'case' ? 'Case Sensitive Forms' : undefined;
}
export function orderVariants(tags: Iterable<string>): string[] {
	const rank = (tag: string) => tag.startsWith('ss') ? 0 : tag === 'zero' ? 1 : tag === 'case' ? 2 : 3;
	return [...new Set(tags)].filter(tag => variantLabel(tag)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
// The feature tags of an OpenType font file (the GSUB feature list). A collection gives the tags of its first font.
export function openTypeFeatures(bytes: ArrayBuffer): string[] {
	const data = new DataView(bytes);
	const tag = (offset: number) => String.fromCharCode(data.getUint8(offset), data.getUint8(offset + 1), data.getUint8(offset + 2),
		data.getUint8(offset + 3));
	try {
		let font = 0;
		if (tag(0) === 'ttcf') font = data.getUint32(12);
		const tables = data.getUint16(font + 4);
		for (let index = 0; index < tables; index++) {
			const record = font + 12 + index * 16;
			if (tag(record) !== 'GSUB') continue;
			const gsub = data.getUint32(record + 8);
			const list = gsub + data.getUint16(gsub + 6);
			const count = data.getUint16(list);
			return Array.from({ length: count }, (_, feature) => tag(list + 2 + feature * 6));
		}
	} catch { /* Not an OpenType font. */ }
	return [];
}
// Font weights by the style names fonts give them; italic styles are not weights.
const weightNames: readonly (readonly [name: string, value: string, pattern: RegExp])[] = [
	['Thin', '100', /^(thin|hairline)$/], ['ExtraLight', '200', /^(extra|ultra)[ -]?light$/], ['Light', '300', /^light$/],
	['Regular', 'normal', /^(regular|normal|book|roman)$/], ['Medium', '500', /^medium$/], ['SemiBold', '600', /^(semi|demi)[ -]?bold$/],
	['Bold', 'bold', /^bold$/], ['ExtraBold', '800', /^(extra|ultra)[ -]?bold$/], ['Black', '900', /^(black|heavy)$/],
];
export function fontWeights(styles: Iterable<string>): (readonly [name: string, value: string])[] {
	const names = [...styles].map(style => style.trim().toLowerCase());
	const found = weightNames.filter(([, , pattern]) => names.some(name => pattern.test(name))).map(([name, value]) => [name, value] as const);
	return found.length ? found : [['Regular', 'normal'], ['Bold', 'bold']];
}
const weightValue = (value: unknown): string => {
	const text = String(value ?? 'normal');
	return text === '400' ? 'normal' : text === '700' ? 'bold' : text;
};

export interface LocalFont { family: string; style: string; features?: readonly string[]; blob?(): Promise<Blob> }
export interface FontList { monospaced: string[]; proportional: string[]; fonts: LocalFont[] }
let fontList: Promise<FontList> | undefined;
// The installed fonts, with the monospaced ones apart as the original lists them. Code OSS lets the workbench read them.
export function installedFonts(): Promise<FontList> {
	return fontList ??= (async () => {
		const query = (globalThis as any).queryLocalFonts as (() => Promise<LocalFont[]>) | undefined;
		const installed = query ? await query.call(globalThis).catch(() => [] as LocalFont[]) : [];
		const fonts: LocalFont[] = installed.some(font => font.family === ownFont.family) ? installed
			: [...installed, ...ownFont.styles.map(style => ({ family: ownFont.family, style, features: ownFont.features }))];
		const families = [...new Set(fonts.map(font => font.family))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
		const canvas = installed.length ? document.createElement('canvas').getContext('2d') : null;
		const monospaced = (family: string) => {
			if (family === ownFont.family) return true;
			if (!canvas) return false;
			canvas.font = `20px "${family.replace(/"/g, '')}"`;
			return Math.abs(canvas.measureText('iiiiiiiiii').width - canvas.measureText('WWWWWWWWWW').width) < 0.5;
		};
		const mono = families.filter(monospaced);
		return { monospaced: mono, proportional: families.filter(family => !mono.includes(family)), fonts };
	})();
}

interface FontContext {
	content: HTMLElement;
	value(key: string): unknown; stage(key: string, value: unknown): void; openPage(id: string): void;
}

export function createFontPage(host: any, ctx: FontContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	let typography = false;
	let preview = '';
	let list: FontList | undefined;
	let variantsOf: { family: string; tags: string[] } | undefined;
	const page = {
		render: () => render(), controls: new Map<string, HTMLElement>(),
		// Opening Settings at the weight setting opens Typography Settings first.
		reveal(key: string) { if (key === 'editor.fontWeight') typography = true; },
	};
	const options = (select: HTMLSelectElement, current: string | undefined, none: boolean) => {
		select.replaceChildren();
		if (none) { const option = element('option', ''); option.value = ''; option.textContent = '<None>'; select.append(option); }
		const groups: [string, string[]][] = [['Monospaced', list?.monospaced ?? []], ['Proportional', list?.proportional ?? []]];
		if (current && !groups.some(([, names]) => names.includes(current))) groups[0][1] = [current, ...groups[0][1]];
		for (const [label, names] of groups) {
			if (!names.length) continue;
			const group = element('optgroup', ''); group.label = label;
			for (const name of names) {
				const option = element('option', ''); option.value = name; option.textContent = name;
				// Each name is drawn in its own font, as in the original list.
				option.style.fontFamily = `"${name.replace(/"/g, '')}"`;
				group.append(option);
			}
			select.append(group);
		}
		select.value = current ?? '';
	};
	const row = (label: string, control: HTMLElement, className = '') => {
		const line = element('div', `rb-font-row${className ? ` ${className}` : ''}`);
		const caption = element('label', 'rb-font-label'); caption.textContent = label;
		const id = `rb-font-${label.replace(/\W+/g, '-').toLowerCase()}`; control.id = id; caption.htmlFor = id;
		line.append(caption, control);
		return line;
	};
	const number = (key: string, text: string, valid: (value: number) => boolean, write: (value: number) => unknown, then?: () => void) => {
		const input = element('input', 'rb-settings-input rb-font-number'); input.type = 'text'; input.value = text;
		input.addEventListener('input', () => {
			const value = Number(input.value.trim());
			const ok = input.value.trim() !== '' && Number.isFinite(value) && valid(value);
			input.classList.toggle('rb-font-invalid', !ok);
			if (ok) { ctx.stage(key, write(value)); then?.(); styleSample(); }
		});
		page.controls.set(key, input);
		return input;
	};
	// The factor stays when the font or its size changes, and the height follows it. The editor does that by itself with 0.
	let factor = 0;
	const heightNow = () => lineHeightValue(factor, ctx.value('editor.fontSize'), ctx.value('editor.fontFamily'));
	const keepFactor = () => { if (Number(ctx.value('editor.lineHeight')) && linePixels(heightNow(), ctx.value('editor.fontSize')) !== linePixels(ctx.value('editor.lineHeight'), ctx.value('editor.fontSize'))) ctx.stage('editor.lineHeight', heightNow()); };
	let sample: HTMLElement | undefined;
	let typographyToggle: HTMLButtonElement | undefined;
	// The preview follows the staged values.
	const styleSample = () => {
		if (!sample) return;
		const families = fontFamilies(ctx.value('editor.fontFamily'));
		const size = Number(ctx.value('editor.fontSize')) || 13;
		const features = fontFeatures(ctx.value('editor.fontLigatures'));
		sample.style.fontFamily = fontFamilyValue(families.length ? families : ['monospace']);
		sample.style.fontSize = `${size}px`;
		sample.style.lineHeight = `${linePixels(ctx.value('editor.lineHeight'), size)}px`;
		sample.style.fontWeight = weightValue(ctx.value('editor.fontWeight'));
		sample.style.fontFeatureSettings = typeof ctx.value('editor.fontLigatures') === 'string'
			? String(ctx.value('editor.fontLigatures')) : features.ligatures ? 'normal' : ligatureOff;
	};
	const render = () => {
		const content = ctx.content;
		content.replaceChildren();
		page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › Font';
		content.append(heading);
		const root = element('div', 'rb-font');
		const form = element('div', 'rb-font-form');
		refreshTypography = undefined;
		const families = fontFamilies(ctx.value('editor.fontFamily'));
		const font = element('select', 'rb-clone-select rb-font-family');
		options(font, families[0], false);
		font.addEventListener('change', () => {
			ctx.stage('editor.fontFamily', withFont(ctx.value('editor.fontFamily'), font.value)); keepFactor();
			variantsOf = undefined; styleSample();
			refreshTypography?.();
		});
		page.controls.set('editor.fontFamily', font);
		form.append(row('Font:', font, 'rb-font-first'));
		const size = Number(ctx.value('editor.fontSize')) || 13;
		factor = lineHeightFactor(ctx.value('editor.lineHeight'), size, ctx.value('editor.fontFamily'));
		const sizeInput = number('editor.fontSize', formatSize(size), value => value >= 6 && value <= 100, value => value, keepFactor);
		const height = number('editor.lineHeight', formatSize(factor), value => value >= 0.6 && value <= 3, value => { factor = value; return heightNow(); });
		const sizes = row('Size:', sizeInput, 'rb-font-sizes');
		const heightLabel = element('label', 'rb-font-label rb-font-height'); heightLabel.textContent = 'Line height:';
		height.id = 'rb-font-line-height'; heightLabel.htmlFor = height.id;
		sizes.append(heightLabel, height);
		form.append(sizes);
		const features = fontFeatures(ctx.value('editor.fontLigatures'));
		const ligatures = element('label', 'rb-code-style-check rb-font-ligatures');
		const box = element('input', ''); box.type = 'checkbox'; box.checked = features.ligatures;
		const text = element('span', ''); text.textContent = 'Enable ligatures';
		box.addEventListener('change', () => {
			ctx.stage('editor.fontLigatures', fontFeaturesValue(box.checked, fontFeatures(ctx.value('editor.fontLigatures')).variants));
			styleSample();
		});
		page.controls.set('editor.fontLigatures', box);
		const help = element('span', 'rb-font-help codicon codicon-question');
		help.title = 'Draws some character pairs, such as -> or !=, as one sign when the font has them. The preview shows the result.';
		ligatures.append(box, text, help);
		form.append(ligatures);
		const reader = element('div', 'rb-font-hint');
		const readerText = element('span', ''); readerText.textContent = 'Also used by ';
		const readerLink = element('button', 'rb-settings-link rb-font-reader'); readerLink.type = 'button'; readerLink.textContent = 'Reader mode';
		readerLink.addEventListener('click', () => ctx.openPage('reader-mode'));
		reader.append(readerText, readerLink);
		form.append(reader);
		const toggle = element('button', 'rb-font-typography'); toggle.type = 'button';
		toggle.setAttribute('aria-expanded', String(typography));
		toggle.append(element('span', `codicon codicon-chevron-${typography ? 'down' : 'right'}`));
		const toggleText = element('span', ''); toggleText.textContent = 'Typography Settings';
		toggle.append(toggleText, element('span', 'rb-font-typography-line'));
		toggle.addEventListener('click', () => { typography = !typography; render(); typographyToggle?.focus(); });
		typographyToggle = toggle;
		form.append(toggle);
		if (typography) form.append(typographySettings());
		const side = element('div', 'rb-font-preview');
		sample = element('div', 'rb-font-sample');
		sample.contentEditable = 'plaintext-only'; sample.spellcheck = false;
		sample.setAttribute('role', 'textbox'); sample.setAttribute('aria-multiline', 'true'); sample.setAttribute('aria-label', 'Editor');
		if (preview) sample.textContent = preview; else sampleText(sample);
		sample.addEventListener('input', () => { preview = sample?.innerText ?? ''; });
		const note = element('div', 'rb-font-preview-note'); note.textContent = 'Type here to try the font';
		side.append(sample, note);
		root.append(form, side);
		content.append(root);
		styleSample();
		// The installed fonts arrive later; the lists fill in place so focus and an open list stay as they are.
		if (!list) void installedFonts().then(found => {
			list = found;
			if (!content.contains(font)) return;
			options(font, fontFamilies(ctx.value('editor.fontFamily'))[0], false);
			refreshTypography?.();
		});
	};
	let refreshTypography: (() => void) | undefined;
	const typographySettings = () => {
		const section = element('div', 'rb-font-typography-body');
		// The weights and variants follow the font chosen now, staged or saved.
		const chosen = () => fontFamilies(ctx.value('editor.fontFamily'))[0];
		const main = element('select', 'rb-clone-select rb-font-weight');
		// The weights the font has, by the style names of its files.
		const fillWeights = () => {
			const family = chosen();
			const styles = list?.fonts.filter(font => font.family === family && !/italic|oblique/i.test(font.style)).map(font => font.style) ?? [];
			const weights = fontWeights(styles);
			const current = weightValue(ctx.value('editor.fontWeight'));
			main.replaceChildren();
			for (const [name, value] of weights) { const option = element('option', ''); option.value = value; option.textContent = name; main.append(option); }
			if (!weights.some(([, value]) => value === current)) {
				const option = element('option', ''); option.value = current; option.textContent = current; main.append(option);
			}
			main.value = current;
		};
		fillWeights();
		main.addEventListener('change', () => { ctx.stage('editor.fontWeight', main.value); styleSample(); });
		page.controls.set('editor.fontWeight', main);
		section.append(row('Main weight:', main));
		// The editor draws bold text with the font's bold; there is no setting for another weight.
		const bold = element('select', 'rb-clone-select rb-font-weight'); bold.disabled = true;
		const boldOption = element('option', ''); boldOption.textContent = 'Bold'; bold.append(boldOption);
		section.append(row('Bold weight:', bold));
		const boldHint = element('div', 'rb-font-typography-hint'); boldHint.textContent = 'The weight for bold text in color schemes';
		section.append(boldHint);
		const fallback = element('select', 'rb-clone-select rb-font-family');
		options(fallback, fallbackFont(ctx.value('editor.fontFamily')), true);
		fallback.addEventListener('change', () => {
			ctx.stage('editor.fontFamily', withFallback(ctx.value('editor.fontFamily'), fallback.value || undefined)); styleSample();
		});
		section.append(row('Fallback font:', fallback));
		const fallbackHint = element('div', 'rb-font-typography-hint rb-font-fallback-hint'); fallbackHint.textContent = 'Used for symbols not supported by the main font';
		section.append(fallbackHint);
		const variants = element('div', 'rb-font-variants');
		section.append(variants);
		const drawVariants = (tags: string[]) => {
			variants.replaceChildren();
			if (!tags.length) return;
			const caption = element('div', 'rb-font-variants-caption'); caption.textContent = 'Character variants:';
			variants.append(caption);
			const picked = new Set(fontFeatures(ctx.value('editor.fontLigatures')).variants);
			for (const tag of tags) {
				const label = element('label', 'rb-code-style-check rb-font-variant');
				const check = element('input', ''); check.type = 'checkbox'; check.checked = picked.has(tag);
				check.addEventListener('change', () => {
					const now = fontFeatures(ctx.value('editor.fontLigatures'));
					const next = check.checked ? orderVariants([...now.variants, tag]) : now.variants.filter(item => item !== tag);
					ctx.stage('editor.fontLigatures', fontFeaturesValue(now.ligatures, next)); styleSample();
				});
				const name = element('span', ''); name.textContent = variantLabel(tag) ?? tag;
				label.append(check, name);
				variants.append(label);
			}
		};
		const loadVariants = () => {
			const family = chosen();
			if (variantsOf && variantsOf.family === family) { drawVariants(variantsOf.tags); return; }
			if (!family || !list) return;
			const file = list.fonts.find(font => font.family === family && /^(regular|normal|book|roman)$/i.test(font.style))
				?? list.fonts.find(font => font.family === family);
			if (file?.features) { variantsOf = { family, tags: orderVariants(file.features) }; drawVariants(variantsOf.tags); return; }
			void file?.blob?.().then(blob => blob.arrayBuffer()).then(bytes => {
				variantsOf = { family, tags: orderVariants(openTypeFeatures(bytes)) };
				if (section.isConnected && chosen() === family) drawVariants(variantsOf.tags);
			}, () => undefined);
		};
		loadVariants();
		refreshTypography = () => {
			if (!section.isConnected) return;
			fillWeights(); options(fallback, fallbackFont(ctx.value('editor.fontFamily')), true); loadVariants();
		};
		return section;
	};
	// Rocketbrain's own sample: a sentence with bold words, the letters and digits in the plain and bold weights, and the pairs
	// that ligature fonts join. Spaces show as dots, as in the original preview.
	const sampleText = (target: HTMLElement) => {
		const lines: [text: string, bold?: string[]][] = [
			['Rocketbrain is a workbench for', ['workbench']], ['Java projects and databases. It', ['Java projects', 'databases']],
			['completes, checks and formats', ['completes,', 'checks', 'formats']], ['your code and your queries, so', []],
			['your attention can stay on the', []], ['work itself.', []], ['', []], ['Default:', []],
			['abcdefghijklmnopqrstuvwxyz', []], ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', []], ['0123456789 (){}[]', []],
			['+ - * / = .,;:!? #&$%@|^', []], ['', []], ['Bold:', ['Bold:']], ['abcdefghijklmnopqrstuvwxyz', ['abcdefghijklmnopqrstuvwxyz']],
			['ABCDEFGHIJKLMNOPQRSTUVWXYZ', ['ABCDEFGHIJKLMNOPQRSTUVWXYZ']], ['0123456789 (){}[]', ['0123456789 (){}[]']],
			['+ - * / = .,;:!? #&$%@|^', ['+ - * / = .,;:!? #&$%@|^']], ['', []],
			['<!-- -- != := === >= >- >=> |-> -> <$> </> #[ |||> |= ~@', []],
		];
		for (const [text, bold] of lines) {
			const line = element('div', 'rb-font-sample-line');
			let rest = text;
			while (rest) {
				const next = (bold ?? []).map(word => [word, rest.indexOf(word)] as const).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1])[0];
				const plain = next ? rest.slice(0, next[1]) : rest;
				appendText(line, plain, false);
				if (!next) break;
				appendText(line, next[0], true);
				rest = rest.slice(next[1] + next[0].length);
			}
			if (!text) line.append(element('br', ''));
			target.append(line);
		}
	};
	const appendText = (target: HTMLElement, text: string, bold: boolean) => {
		for (const part of text.split(/( )/)) {
			if (!part) continue;
			if (part === ' ') { const dot = element('span', 'rb-font-space'); dot.textContent = '·'; target.append(dot); continue; }
			const run = element(bold ? 'b' : 'span', ''); run.textContent = part; target.append(run);
		}
	};
	return page;
}
// END ROCKETBRAIN FONT PAGE
