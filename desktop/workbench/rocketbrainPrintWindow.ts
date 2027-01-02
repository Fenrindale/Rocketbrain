import { URI } from '../../base/common/uri.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { ILanguageService } from '../../editor/common/languages/language.js';
import { tokenizeToString } from '../../editor/common/languages/textToHtmlTokenizer.js';
import { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { IFileService } from '../../platform/files/common/files.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IThemeService } from '../../platform/theme/common/themeService.js';
import { ITextFileService } from '../services/textfile/common/textfiles.js';
import { fontFamilies, installedFonts, ownFont } from './rocketbrainFontPage.js';
import { gitChoice, gitDialog, gitInput, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN PRINT WINDOW
// File > Print…: the window of orig-idea/pages-0325/print*.png, and the pages. Chromium breaks the pages and fills in their numbers
// (@page with margin boxes); the pages stand in a frame of their own, and the system's print window follows.

export interface PrintLine { text: string; place: 'Header' | 'Footer'; align: 'Left' | 'Center' | 'Right' }
export interface PrintOptions {
	paper: string; font: string; size: number; numbers: boolean; border: boolean; landscape: boolean; color: boolean; syntax: boolean; wrap: boolean;
	lines: [PrintLine, PrintLine]; headFont: string; headSize: number; top: number; bottom: number; left: number; right: number;
}
export interface PrintToken { text: string; color?: string; bold?: boolean; italic?: boolean }
export interface PrintPart { name: string; from: number; lines: PrintToken[][] }

const printKey = 'rocketbrain.print.v1';
// [name, width, height] in millimeters.
export const printPapers: readonly (readonly [string, number, number])[] = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['B4', 250, 353], ['B5', 176, 250], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Executive', 184.2, 266.7], ['Tabloid', 279.4, 431.8]];
const paperLabel = ([name, width, height]: readonly [string, number, number]) => `${name}    (${Math.round(width)} x ${Math.round(height)} mm)`;
export const firstPrintOptions = (font = 'Consolas', size = 13): PrintOptions => ({ paper: 'A4', font, size, numbers: true, border: true, landscape: false, color: false, syntax: true, wrap: true,
	lines: [{ text: 'File - $FILE$', place: 'Header', align: 'Left' }, { text: 'Page $PAGE$ of $TOTALPAGES$', place: 'Footer', align: 'Center' }], headFont: 'Arial', headSize: 8, top: 0.5, bottom: 1, left: 1, right: 1 });
// What was kept from the last time; anything else stays as it is at first.
export function printOptions(stored: string | null, first: PrintOptions): PrintOptions {
	let kept: Partial<PrintOptions> = {};
	try { kept = JSON.parse(stored ?? '{}') ?? {}; } catch { /* Begin again. */ }
	const result = { ...first } as Record<string, unknown>;
	for (const [key, value] of Object.entries(first)) { const next = (kept as Record<string, unknown>)[key]; if (key !== 'lines' && typeof next === typeof value && (typeof next !== 'number' || Number.isFinite(next))) result[key] = next; }
	if (!printPapers.some(([name]) => name === result.paper)) result.paper = first.paper;
	const line = (index: 0 | 1): PrintLine => {
		const own = first.lines[index], next = Array.isArray(kept.lines) ? kept.lines[index] : undefined;
		return { text: typeof next?.text === 'string' ? next.text : own.text, place: next?.place === 'Header' || next?.place === 'Footer' ? next.place : own.place, align: next?.align === 'Left' || next?.align === 'Center' || next?.align === 'Right' ? next.align : own.align };
	};
	return { ...result, lines: [line(0), line(1)] } as unknown as PrintOptions;
}

// The text with the colors of the editor's theme, made dark enough for white paper. Without color, keywords are bold and comments italic.
const printEntities: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&#39;': "'" };
export function printedLines(html: string, look: (classes: string) => Omit<PrintToken, 'text'>): PrintToken[][] {
	const lines: PrintToken[][] = [[]];
	for (const [whole, classes, text] of html.matchAll(/<span class="([^"]*)">([^<]*)<\/span>|<br\/>/g)) {
		if (whole === '<br/>') lines.push([]);
		else if (text) lines.at(-1)!.push({ text: text.replace(/&(?:lt|gt|amp|quot|#39);/g, entity => printEntities[entity]), ...look(classes) });
	}
	return lines;
}
export function paperColor(value: string): string {
	const [, red, green, blue] = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(value) ?? [];
	if (!blue) return '#000000';
	let parts = [red, green, blue].map(part => parseInt(part, 16));
	const light = () => { const [r, g, b] = parts.map(part => { const own = part / 255; return own <= 0.04045 ? own / 12.92 : ((own + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
	// 4.5 to 1 against white.
	while (light() > 0.183) parts = parts.map(part => Math.floor(part * 0.92));
	return `#${parts.map(part => part.toString(16).padStart(2, '0')).join('')}`;
}
interface PrintTheme { tokenColorMap: string[]; getTokenStyleMetadata(type: string, modifiers: string[], language: string): { foreground: number | undefined } | undefined }
export function printLook(theme: PrintTheme, language: string, options: Pick<PrintOptions, 'color' | 'syntax'>): (classes: string) => Omit<PrintToken, 'text'> {
	const colorOf = (type: string) => { const index = theme.getTokenStyleMetadata(type, [], language)?.foreground; return index === undefined ? undefined : theme.tokenColorMap[index]?.toLowerCase(); };
	const plain = theme.tokenColorMap[1]?.toLowerCase(), keyword = colorOf('keyword'), comment = colorOf('comment'), known = new Map<string, Omit<PrintToken, 'text'>>();
	return classes => {
		let found = known.get(classes);
		if (!found) {
			const color = theme.tokenColorMap[Number(/\bmtk(\d+)\b/.exec(classes)?.[1] ?? 1)]?.toLowerCase(), other = color !== undefined && color !== plain;
			const bold = /\bmtkb\b/.test(classes) || other && color === keyword, italic = /\bmtki\b/.test(classes) || other && color === comment;
			found = { ...(options.color && other ? { color: paperColor(color) } : {}), ...(options.syntax && bold ? { bold: true } : {}), ...(options.syntax && italic ? { italic: true } : {}) };
			known.set(classes, found);
		}
		return found;
	};
}

// The pages: one part for each file, each with its own name in the header.
const cssText = (text: string) => `"${text.replace(/[\\"]/g, sign => `\\${sign}`).replace(/[\x00-\x1f\x7f]/g, sign => `\\${sign.charCodeAt(0).toString(16)} `)}"`;
const cssFont = (font: string) => /^(?:monospace|serif|sans-serif)$/.test(font) ? font : `${cssText(font)}, ${font === 'Arial' ? 'sans-serif' : 'monospace'}`;
export function printStyle(parts: readonly { name: string }[], options: PrintOptions): string {
	const [, width, height] = printPapers.find(([name]) => name === options.paper) ?? printPapers[1], inches = (value: number) => `${Math.max(0, Math.min(5, value))}in`;
	const content = (text: string, file: string) => text.split(/(\$FILE\$|\$PAGE\$|\$TOTALPAGES\$)/).filter(Boolean).map(part => part === '$PAGE$' ? 'counter(page)' : part === '$TOTALPAGES$' ? 'counter(pages)' : cssText(part === '$FILE$' ? file : part)).join(' ');
	const boxes = (file: string) => {
		const places = new Map<string, string[]>();
		for (const line of options.lines) if (line.text.trim()) { const place = `${line.place === 'Header' ? 'top' : 'bottom'}-${line.align.toLowerCase()}`; places.set(place, [...places.get(place) ?? [], content(line.text, file)]); }
		return [...places].map(([place, texts]) => `@${place} { content: ${texts.join(' "\\a " ')}; white-space: pre; font: ${options.headSize}pt ${cssFont(options.headFont)}; color: #000; }`).join(' ');
	};
	return [`@page { size: ${options.landscape ? height : width}mm ${options.landscape ? width : height}mm; margin: ${inches(options.top)} ${inches(options.right)} ${inches(options.bottom)} ${inches(options.left)}; }`,
		...parts.map((part, index) => `@page rb${index} { ${boxes(part.name)} } .part${index} { page: rb${index}; }`),
		'html, body { margin: 0; padding: 0; background: #fff; color: #000; }', '.part + .part { break-before: page; }', `.part { font: ${options.size * 0.75}pt/1.3 ${cssFont(options.font)}; tab-size: 4; font-variant-ligatures: none; }`,
		'.line { display: flex; break-inside: avoid; min-height: 1.3em; }', '.number { flex: none; padding-right: 1.2em; text-align: right; color: #555; white-space: pre; }',
		`.text { flex: 1 1 0; min-width: 0; ${options.wrap ? 'white-space: pre-wrap; overflow-wrap: anywhere;' : 'white-space: pre; overflow: hidden;'} }`,
		...options.border ? ['.frame { position: fixed; inset: 0; border: 1px solid #777; }', '.part { padding: 4px 6px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }'] : []].join('\n');
}
export function fillPrintPages(document: Document, parts: readonly PrintPart[], options: PrintOptions): void {
	const style = document.createElement('style'), make = (name: string, text = '') => { const item = document.createElement(name === 'number' || name === 'text' ? 'span' : 'div'); item.className = name; if (text) item.textContent = text; return item; };
	style.textContent = printStyle(parts, options); document.head.append(style);
	if (options.border) document.body.append(make('frame'));
	parts.forEach((part, index) => {
		const box = make('part'); box.classList.add(`part${index}`);
		const digits = String(part.from + part.lines.length - 1).length;
		part.lines.forEach((tokens, at) => {
			const row = make('line'), text = make('text');
			for (const token of tokens) {
				const item = document.createElement('span'); item.textContent = token.text;
				if (token.color) item.style.color = token.color; if (token.bold) item.style.fontWeight = 'bold'; if (token.italic) item.style.fontStyle = 'italic';
				text.append(item);
			}
			if (options.numbers) row.append(make('number', String(part.from + at).padStart(digits)));
			row.append(text); box.append(row);
		});
		document.body.append(box);
	});
}

export type PrintScope = { kind: 'file' } | { kind: 'selection' } | { kind: 'folder'; below: boolean };
export interface PrintRequest { file: string; folder?: string; selected: boolean; options: PrintOptions; fonts: () => Promise<readonly string[]>; headFonts: () => Promise<readonly string[]> }
export function showPrintWindow(host: GitDialogHost, request: PrintRequest, keep: (options: PrintOptions) => void): Promise<{ scope: PrintScope; options: PrintOptions } | undefined> {
	const document = host.root.ownerDocument;
	return gitDialog(host, { title: 'Print', width: 712, height: 559, ok: 'Print', help: true }, (body, frame) => {
		const { options } = request, scopes = gitPart(document, 'div', 'rb-print-scopes');
		const file = gitChoice(document, 'radio', `File ${request.file}`, !request.selected, 'rb-print-scope'), selection = gitChoice(document, 'radio', 'Selected text', request.selected, 'rb-print-scope');
		const folder = gitChoice(document, 'radio', `All files in directory${request.folder ? ` ${request.folder}` : ''}`, false, 'rb-print-scope'), below = gitChoice(document, 'checkbox', 'Include subdirectories', false);
		selection.input.disabled = !request.selected; folder.input.disabled = !request.folder; folder.row.title = request.folder ?? ''; below.row.classList.add('rb-print-below');
		const scoped = () => { below.input.disabled = !folder.input.checked; }; scopes.addEventListener('change', scoped); scoped(); scopes.append(file.row, selection.row, folder.row, below.row);

		const tabs = gitPart(document, 'div', 'rb-print-tabs'), page = gitPart(document, 'div', 'rb-print-page'); tabs.setAttribute('role', 'tablist');
		const part = (text: string) => { const line = gitPart(document, 'div', 'rb-print-part'); line.append(gitPart(document, 'span', '', text)); return line; };
		const select = (label: string, rows: readonly (readonly [string, string])[], value: string) => {
			const list = gitPart(document, 'select', 'rb-dialog-input'); list.setAttribute('aria-label', label);
			for (const [id, text] of rows) { const row = gitPart(document, 'option', '', text); row.value = id; list.append(row); }
			list.value = value; return list;
		};
		const same = (names: readonly string[]) => names.map(name => [name, name] as const);
		const fonts = (label: string, value: string, read: () => Promise<readonly string[]>) => {
			const list = select(label, same([value]), value);
			void read().then(names => { const now = list.value; list.replaceChildren(...[...new Set([now, ...names])].sort((a, b) => a.localeCompare(b)).map(name => { const row = gitPart(document, 'option', '', name); row.value = name; return row; })); list.value = now; }, () => undefined);
			return list;
		};
		const sizes = (label: string, value: number) => select(label, same([...new Set([6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, value])].sort((a, b) => a - b).map(String)), String(value));
		const paper = select('Paper size', printPapers.map(item => [item[0], paperLabel(item)] as const), options.paper), font = fonts('Font', options.font, request.fonts), size = sizes('Font size', options.size);
		const tick = (label: string, on: boolean) => gitChoice(document, 'checkbox', label, on), numbers = tick('Show line numbers', options.numbers), border = tick('Show border', options.border);
		const portrait = gitChoice(document, 'radio', 'Portrait', !options.landscape, 'rb-print-way'), landscape = gitChoice(document, 'radio', 'Landscape', options.landscape, 'rb-print-way');
		const color = tick('Color printing', options.color), syntax = tick('Syntax printing', options.syntax), graphics = tick('Print as graphics', true);
		// Chromium decides this itself.
		graphics.input.disabled = true;
		const lines = options.lines.map((line, index) => {
			const text = gitInput(document, line.text, `Line ${index + 1} text`), place = select(`Line ${index + 1} placement`, same(['Header', 'Footer']), line.place), align = select(`Line ${index + 1} alignment`, same(['Left', 'Center', 'Right']), line.align);
			const row = gitPart(document, 'div', 'rb-print-line'); row.append(gitPart(document, 'span', '', 'Text line'), text, gitPart(document, 'span', '', 'Placement'), place, gitPart(document, 'span', 'rb-print-align', 'Alignment'), align);
			return { text, place, align, box: [part(`Line #${index + 1}`), row] };
		});
		const headFont = fonts('Header and footer font', options.headFont, request.headFonts), headSize = sizes('Header and footer font size', options.headSize);
		const plain = gitChoice(document, 'radio', 'Do not wrap', !options.wrap, 'rb-print-wrap'), wrap = gitChoice(document, 'radio', 'Wrap at word breaks', options.wrap, 'rb-print-wrap');
		const inch = (label: string, value: number) => gitInput(document, Number.isInteger(value) ? value.toFixed(1) : String(value), label), margins = { top: inch('Top', options.top), bottom: inch('Bottom', options.bottom), left: inch('Left', options.left), right: inch('Right', options.right) };

		const row = (name: string, ...items: HTMLElement[]) => { const line = gitPart(document, 'div', name); line.append(...items); return line; }, words = (text: string) => gitPart(document, 'span', '', text);
		const pages: readonly (readonly [string, () => HTMLElement[]])[] = [
			['Settings', () => [row('rb-print-fields', words('Paper size'), paper, words('Font'), row('rb-print-font', font, size)), row('rb-print-ticks', numbers.row, border.row),
				row('rb-print-halves', row('', part('Orientation'), row('rb-print-ticks', portrait.row, landscape.row)), row('', part('Style'), row('rb-print-ticks', color.row, syntax.row, graphics.row)))]],
			['Header and Footer', () => [...lines.flatMap(line => line.box), row('rb-print-fields rb-print-head-font', words('Font'), row('rb-print-font', headFont, headSize))]],
			['Advanced', () => [part('Wrapping'), row('rb-print-ticks', plain.row, wrap.row), part('Margins (inches)'), row('rb-print-margins', words('Top'), margins.top, words('Bottom'), margins.bottom, words('Left'), margins.left, words('Right'), margins.right)]],
		];
		const buttons = pages.map(([name], index) => {
			const button = gitPart(document, 'button', 'rb-print-tab', name); button.type = 'button'; button.setAttribute('role', 'tab');
			button.addEventListener('click', () => open(index));
			button.addEventListener('keydown', event => { const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (!by) return; open((index + by + pages.length) % pages.length); event.preventDefault(); event.stopPropagation(); });
			return button;
		});
		const open = (index: number) => {
			buttons.forEach((button, at) => { button.setAttribute('aria-selected', String(at === index)); button.tabIndex = at === index ? 0 : -1; });
			const held = document.activeElement?.closest('.rb-print-tab'); page.replaceChildren(...pages[index][1]()); if (held) buttons[index].focus();
		};
		tabs.append(...buttons); body.append(scopes, tabs, page); open(0);

		const numberOf = (input: HTMLInputElement) => /^\d+(?:[.,]\d+)?$/.test(input.value.trim()) ? Number(input.value.trim().replace(',', '.')) : NaN;
		const read = (): PrintOptions | undefined => {
			const wrong = Object.values(margins).find(input => { const value = numberOf(input); return !(value >= 0 && value <= 5); });
			frame.say(wrong ? `${wrong.getAttribute('aria-label')}: enter a margin from 0 to 5 inches.` : undefined);
			if (wrong) { open(2); wrong.focus(); return undefined; }
			return { paper: paper.value, font: font.value, size: Number(size.value), numbers: numbers.input.checked, border: border.input.checked, landscape: landscape.input.checked, color: color.input.checked, syntax: syntax.input.checked, wrap: wrap.input.checked,
				lines: lines.map(line => ({ text: line.text.value, place: line.place.value, align: line.align.value })) as [PrintLine, PrintLine], headFont: headFont.value, headSize: Number(headSize.value),
				top: numberOf(margins.top), bottom: numberOf(margins.bottom), left: numberOf(margins.left), right: numberOf(margins.right) };
		};
		const apply = gitPart(document, 'button', 'rb-dialog-button', 'Apply'); apply.type = 'button'; apply.addEventListener('click', () => { const given = read(); if (given) keep(given); }); frame.footer.append(apply);
		return { read: () => { const given = read(); if (!given) return undefined; keep(given); return { scope: selection.input.checked ? { kind: 'selection' as const } : folder.input.checked ? { kind: 'folder' as const, below: below.input.checked } : { kind: 'file' as const }, options: given }; } };
	});
}

const printLimit = { files: 500, text: 20 * 1024 * 1024 };
export interface PrintWindowHost {
	readonly dialogs: Pick<GitDialogHost, 'root' | 'closeDialog' | 'focusBack' | 'menu'>;
	read(key: string): string | null;
	write(key: string, value: string): void;
	say(message: string): void;
	fail(error: unknown): void;
	// The pages are ready in a frame: the system's print window.
	print(frame: HTMLIFrameElement): void;
}
/** `value`: a text that is in no editor, as the log of a console: { name, text }. It comes with the command, so it is looked at first. */
export async function printWith(accessor: ServicesAccessor, host: PrintWindowHost, value?: unknown): Promise<void> {
	const given = value as { name?: unknown; text?: unknown } | undefined;
	const editors = accessor.get(ICodeEditorService), languages = accessor.get(ILanguageService), files = accessor.get(IFileService), texts = accessor.get(ITextFileService), theme = accessor.get(IThemeService).getColorTheme(), settings = accessor.get(IConfigurationService);
	const own = typeof given?.text === 'string' ? { name: String(given.name || 'Text'), text: given.text.slice(0, printLimit.text) } : undefined, editor = own ? undefined : editors.getFocusedCodeEditor() ?? editors.getActiveCodeEditor(), model = editor?.getModel();
	if (!own && !model) return;
	const selection = editor?.getSelection(), name = own?.name ?? (model!.uri.path.split('/').pop() || 'Text'), folder = model?.uri.scheme === 'file' ? URI.joinPath(model.uri, '..') : undefined;
	const first = firstPrintOptions(fontFamilies(settings.getValue('editor.fontFamily'))[0], Math.round(Number(settings.getValue('editor.fontSize')) || 13));
	const answer = await showPrintWindow(host.dialogs as GitDialogHost, { file: name, folder: folder?.fsPath.replace(/^[a-z](?=:)/, letter => letter.toUpperCase()), selected: !!selection && !selection.isEmpty(), options: printOptions(host.read(printKey), first),
		fonts: async () => (await installedFonts()).monospaced, headFonts: async () => { const found = await installedFonts(); return [...found.proportional, ...found.monospaced]; } }, options => host.write(printKey, JSON.stringify(options)));
	if (!answer) return;
	const { scope, options } = answer, parts: PrintPart[] = [];
	const add = async (part: string, text: string, language: string | null, from = 1) => { parts.push({ name: part, from, lines: printedLines(await tokenizeToString(languages, text, language), printLook(theme as unknown as PrintTheme, language ?? '', options)) }); };
	try {
		if (own) parts.push({ name, from: 1, lines: own.text.split(/\r?\n/u).map(line => line ? [{ text: line }] : []) });
		else if (scope.kind === 'selection') await add(name, model!.getValueInRange(selection!), model!.getLanguageId(), selection!.startLineNumber);
		else if (scope.kind === 'file' || !folder) await add(name, model!.getValue(), model!.getLanguageId());
		else {
			const found: URI[] = [], left: string[] = []; let size = 0;
			const visit = async (place: URI) => {
				const { children = [] } = await files.resolve(place), ordered = [...children].sort((a, b) => a.name.localeCompare(b.name));
				found.push(...ordered.filter(item => item.isFile).map(item => item.resource));
				if (scope.below) for (const item of ordered) if (item.isDirectory && !item.isSymbolicLink && found.length <= printLimit.files) await visit(item.resource);
			};
			await visit(folder);
			if (found.length > printLimit.files) throw Error(`There are more than ${printLimit.files} files. Print a smaller directory.`);
			for (const item of found) {
				let value: string;
				try { value = (await texts.read(item, { acceptTextOnly: true })).value; } catch { left.push(item.path.split('/').pop()!); continue; }
				size += value.length; if (size > printLimit.text) throw Error('There is too much text. Print a smaller directory.');
				await add(item.path.split('/').pop()!, value, languages.guessLanguageIdByFilepathOrFirstLine(item, value.slice(0, 200).split(/\r?\n/)[0]));
			}
			if (left.length) host.say(`Not printed, as they hold no text: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ` and ${left.length - 5} more` : ''}`);
		}
		if (!parts.length) return;
		const document = host.dialogs.root.ownerDocument, frame = document.createElement('iframe'); frame.className = 'rb-print-frame'; frame.setAttribute('aria-hidden', 'true');
		document.body.append(frame); ownFont.addTo(frame.contentWindow as Window & typeof globalThis); fillPrintPages(frame.contentDocument!, parts, options);
		frame.contentWindow!.addEventListener('afterprint', () => { document.defaultView!.setTimeout(() => frame.remove(), 1000); });
		host.print(frame);
	} catch (error) { host.fail(error); }
}
// END ROCKETBRAIN PRINT WINDOW
