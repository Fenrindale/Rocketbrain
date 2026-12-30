import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget } from '../../platform/configuration/common/configuration.js';
import type { IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { gitDialog, gitPart } from './rocketbrainGitDialogs.js';
import type { GitDialogHost } from './rocketbrainGitDialogs.js';

// BEGIN ROCKETBRAIN CSV FORMATS
// Settings > Database > CSV Formats (Tools > CSV Formats in IntelliJ IDEA mode) and the window of Configure CSV Formats… in the list of the
// data extractors. The extension writes and reads rows by the same rules (src/db/csv-formats.js); test/csv-formats.test.js holds the two
// against each other. Notes of the originals: docs/desktop-05560-csv-formats.md

export interface CsvQuote { left: string; right: string; /** What stands before a quote inside of quotes; empty where it is doubled. */ escape: string }
export interface CsvRecord { valueSeparator: string; rowSeparator: string; /** Undefined: null has no text of its own. */ nullText: string | undefined; prefix: string; suffix: string; quotes: CsvQuote[]; quoteValues: 'needed' | 'always' | 'never'; trim: boolean }
export interface CsvFormat extends CsvRecord { id: string; name: string; /** The first row is a header, written like this. */ header?: CsvRecord; rowHeader?: boolean }
export const csvFormatsKey = 'rocketbrain.database.csvFormats';
const csvLimits = { formats: 100, name: 100, sign: 20, quotes: 10 };

const csvUsualRecord = (valueSeparator: string): CsvRecord => ({ valueSeparator, rowSeparator: '\n', nullText: '', prefix: '', suffix: '', quotes: [{ left: '"', right: '"', escape: '' }, { left: '\'', right: '\'', escape: '' }], quoteValues: 'needed', trim: false });
export const csvStandard = (): CsvFormat[] => [['csv', 'CSV', ','], ['tsv', 'TSV', '\t'], ['pipe', 'Pipe-separated', '|'], ['semicolon', 'Semicolon-separated', ';']].map(([id, name, separator]) => ({ id, name, ...csvUsualRecord(separator) }));

// ----- What the setting holds
const isCsvSign = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= csvLimits.sign;
const isCsvText = (value: unknown): value is string => typeof value === 'string' && value.length <= csvLimits.name && !value.includes('\0');
type StoredCsvRecord = Partial<Omit<CsvRecord, 'nullText'>> & { nullText?: string | null };
type StoredCsvFormat = StoredCsvRecord & { id: string; name: string; header?: StoredCsvRecord; rowHeader?: boolean };
function csvRecordOf(value: StoredCsvRecord | undefined, usual: CsvRecord): CsvRecord {
	const quotes = Array.isArray(value?.quotes) ? value.quotes.slice(0, csvLimits.quotes).filter(quote => isCsvSign(quote?.left) && isCsvSign(quote?.right)).map(({ left, right, escape }) => ({ left, right, escape: isCsvSign(escape) ? escape : '' })) : usual.quotes.map(quote => ({ ...quote }));
	return { valueSeparator: isCsvSign(value?.valueSeparator) ? value.valueSeparator : usual.valueSeparator, rowSeparator: isCsvSign(value?.rowSeparator) ? value.rowSeparator : usual.rowSeparator,
		nullText: value?.nullText === null ? undefined : isCsvText(value?.nullText) ? value.nullText : usual.nullText, prefix: isCsvText(value?.prefix) ? value.prefix : '', suffix: isCsvText(value?.suffix) ? value.suffix : '',
		quotes, quoteValues: value?.quoteValues === 'always' || value?.quoteValues === 'never' ? value.quoteValues : 'needed', trim: value?.trim === true };
}
/** The formats of the setting; the four of the originals where it has none. */
export function readCsvFormats(value: unknown): CsvFormat[] {
	const ids = new Set<string>(), standard = csvStandard(), formats = (Array.isArray(value) ? value as StoredCsvFormat[] : []).slice(0, csvLimits.formats).flatMap((item): CsvFormat[] => {
		const usual = standard.find(({ id }) => id === item?.id), name = isCsvText(item?.name) ? item.name.trim() : '';
		if (!name || ids.has(item.id) || !usual && !/^format-[a-z0-9]{1,40}$/u.test(item.id)) return [];
		ids.add(item.id);
		const record = csvRecordOf(item, usual ?? standard[0]);
		return [{ id: item.id, name, ...record, ...item.header && typeof item.header === 'object' ? { header: csvRecordOf(item.header, record) } : {}, ...item.rowHeader === true ? { rowHeader: true } : {} }];
	});
	return formats.length ? formats : standard;
}
const storedCsvRecord = ({ valueSeparator, rowSeparator, nullText, prefix, suffix, quotes, quoteValues, trim }: CsvRecord): StoredCsvRecord => ({ valueSeparator, rowSeparator, nullText: nullText === undefined ? null : nullText, prefix, suffix,
	quotes: quotes.filter(quote => isCsvSign(quote.left) && isCsvSign(quote.right)).map(({ left, right, escape }) => ({ left, right, ...escape ? { escape } : {} })) as CsvQuote[], quoteValues, trim });
/** What goes into the settings; nothing while the formats are those of the originals. */
export function writeCsvFormats(formats: readonly CsvFormat[]): StoredCsvFormat[] | undefined {
	if (JSON.stringify(formats) === JSON.stringify(csvStandard())) return undefined;
	return formats.map(format => ({ id: format.id, name: format.name, ...storedCsvRecord(format), ...format.header ? { header: storedCsvRecord(format.header) } : {}, ...format.rowHeader ? { rowHeader: true } : {} }));
}

// ----- How a row is written
export function csvFieldText(text: string | null, record: CsvRecord): string {
	if (text === null) return record.nullText ?? '';
	const value = record.trim ? text.trim() : text, quote = record.quotes.find(one => one.left && one.right);
	if (!quote || record.quoteValues === 'never') return value;
	const signs = [record.valueSeparator, record.rowSeparator, quote.left, quote.right, '\n', '\r'];
	if (record.quoteValues !== 'always' && value !== record.nullText && !signs.some(sign => value.includes(sign))) return value;
	let inside = value;
	for (const sign of new Set([quote.right, quote.left])) inside = inside.split(sign).join((quote.escape || sign) + sign);
	return quote.left + inside + quote.right;
}
export const csvRowText = (cells: readonly (string | null)[], record: CsvRecord): string => record.prefix + cells.map(cell => csvFieldText(cell, record)).join(record.valueSeparator) + record.suffix + record.rowSeparator;
/** What the preview shows. `isNamed`: the names stand above the rows even without a header, as in a file. */
export function csvPreviewText(format: CsvFormat, names: readonly string[], rows: readonly (readonly (string | null)[])[], isNamed: boolean): string {
	const all = format.header || !isNamed ? rows : [names, ...rows];
	return (format.header ? csvRowText([...format.rowHeader ? ['#'] : [], ...names], format.header) : '') + all.map((row, at) => csvRowText([...format.rowHeader ? [String(at + 1)] : [], ...row], format)).join('');
}

// ----- The words of the lists
const csvSeparators: readonly (readonly [string, string])[] = [['Newline', '\n'], ['Space', ' '], ['Tab', '\t'], ['Comma', ','], ['Semicolon', ';'], ['Pipe', '|']];
const csvNulls: readonly (readonly [string, string | undefined])[] = [['Undefined', undefined], ['Empty string', ''], ['\\N', '\\N']];
const csvEscapes: readonly (readonly [string, string])[] = [['<duplicate>', '']];
const csvQuoteChoices: readonly (readonly [string, CsvRecord['quoteValues']])[] = [['Never', 'never'], ['When needed', 'needed'], ['Always', 'always']];
/** A sign as the field shows it: by its name, and with \n, \r and \t for what cannot be seen. */
export const csvSignText = (value: string | undefined, choices: readonly (readonly [string, string | undefined])[]): string => choices.find(([, known]) => known === value)?.[0] ?? (value ?? '').replaceAll('\r', '\\r').replaceAll('\n', '\\n').replaceAll('\t', '\\t');
export const csvSignOf = (text: string, choices: readonly (readonly [string, string | undefined])[]): string | undefined => { const known = choices.find(([name]) => name === text); return known ? known[1] : text.replaceAll('\\r', '\r').replaceAll('\\n', '\n').replaceAll('\\t', '\t'); };

/** `TSV` becomes TSV_1, and then TSV_2. */
export function csvNewName(name: string, formats: readonly { name: string }[]): string {
	const stem = name.replace(/_\d+$/u, ''); for (let next = 1; ; next++) if (!formats.some(format => format.name === `${stem}_${next}`)) return `${stem}_${next}`;
}
const csvNewId = (formats: readonly CsvFormat[]): string => { for (;;) { const id = `format-${Math.random().toString(36).slice(2, 12)}`; if (id.length > 10 && !formats.some(format => format.id === id)) return id; } };
const csvCopy = (format: CsvFormat, id: string, name: string): CsvFormat => ({ ...structuredClone(format), id, name });

// ----- The formats, the fields of the chosen one and the preview
export interface CsvFormatsState { formats: CsvFormat[]; id: string }
export interface CsvFormatsOptions {
	usable: boolean;
	/** The formats as they are kept: a name has a star while its format differs. */
	saved: readonly CsvFormat[];
	names: readonly string[]; rows: readonly (readonly (string | null)[])[];
	/** The window has no grid under the text, and only the rows of the grid that it was opened from. */
	compact: boolean;
	menu: GitDialogHost['menu'];
	changed(): void;
}
export function createCsvFormats(document: Document, state: CsvFormatsState, options: CsvFormatsOptions) {
	const page = gitPart(document, 'div', `rb-csv-page${options.compact ? ' rb-csv-window' : ''}`), saved = new Map(options.saved.map(format => [format.id, JSON.stringify(format)]));
	const text = (className: string, value: string) => gitPart(document, 'span', className, value);
	const place = <T extends HTMLElement>(item: T, top: number, left: number, width?: number, height?: number): T => { item.style.top = `${top}px`; item.style.left = `${left}px`; if (width !== undefined) item.style.width = `${width}px`; if (height !== undefined) item.style.height = `${height}px`; return item; };
	const chosen = () => state.formats.find(format => format.id === state.id) ?? state.formats[0];
	/** The quotation whose fields are open, the formats whose prefix and suffix are to be seen, and the name that is being written. */
	let open: { part: 'data' | 'header'; at: number } | undefined, renaming: string | undefined; const prefixed = new Set<string>();
	const canUse = options.usable, preview = gitPart(document, 'div', 'rb-csv-preview-text'), grid = gitPart(document, 'div', 'rb-csv-preview-grid');
	const labelOf = (format: CsvFormat) => format.name + (saved.get(format.id) === JSON.stringify(format) ? '' : '*');

	const showPreview = () => {
		const format = chosen(), shown = csvPreviewText(format, options.names, options.rows, !options.compact), lines = shown.split(/\r\n|\r|\n/u);
		preview.replaceChildren(...lines.map((line, at) => { const row = gitPart(document, 'div', 'rb-csv-line'); row.append(text('rb-csv-line-number', String(at + 1)), text('rb-csv-line-text', line)); return row; }));
		if (options.compact) return;
		const head = gitPart(document, 'div', 'rb-csv-grid-row rb-csv-grid-head'), body = format.header ? options.rows : [options.names, ...options.rows]; head.setAttribute('role', 'row');
		head.append(text('rb-csv-grid-number', ''), ...options.names.map((name, at) => text('rb-csv-grid-cell', format.header ? name : `C${at + 1}`)));
		grid.replaceChildren(head, ...body.map((cells, at) => { const row = gitPart(document, 'div', 'rb-csv-grid-row'); row.setAttribute('role', 'row'); row.append(text('rb-csv-grid-number', String(at + 1)), ...cells.map(cell => text('rb-csv-grid-cell', cell ?? ''))); return row; }));
	};
	const showNames = () => { page.querySelectorAll<HTMLElement>('.rb-csv-formats .rb-csv-list-row').forEach((row, at) => { const cell = row.querySelector('.rb-csv-list-cell'); if (cell) cell.textContent = labelOf(state.formats[at]); }); };
	/** A value was changed: the fields stay as they are, with the caret in them. */
	const changed = () => { showNames(); showPreview(); options.changed(); };

	// A framed list with its name and its buttons in the band above it.
	const frame = (label: string, tools: readonly [name: string, icon: string, run: (() => void) | undefined][], className: string) => {
		const box = gitPart(document, 'div', `rb-csv-frame ${className}`), band = gitPart(document, 'div', 'rb-csv-band'), bar = gitPart(document, 'div', 'rb-csv-tools'), list = gitPart(document, 'div', 'rb-csv-list'); bar.setAttribute('role', 'toolbar');
		for (const [name, icon, run] of tools) { const tool = gitPart(document, 'button', `rb-csv-tool codicon codicon-${icon}`); tool.type = 'button'; tool.title = name; tool.setAttribute('aria-label', name); tool.disabled = !canUse || !run; if (run) tool.addEventListener('click', run); bar.append(tool); }
		band.append(text('rb-csv-band-label', label), bar); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label); list.tabIndex = 0; box.append(band, list);
		return { box, list };
	};
	/** A field with a list behind its arrow; anything else may be written into it. */
	const combo = (name: string, value: string | undefined, choices: readonly (readonly [string, string | undefined])[], set: (value: string | undefined) => void, isEmptyAllowed: boolean) => {
		const box = gitPart(document, 'div', 'rb-csv-combo rb-csv-field'), input = gitPart(document, 'input', 'rb-csv-input'), arrow = gitPart(document, 'button', 'rb-csv-arrow codicon codicon-chevron-down');
		input.type = 'text'; input.value = csvSignText(value, choices); input.maxLength = csvLimits.sign * 2; input.spellcheck = false; input.disabled = arrow.disabled = !canUse; input.setAttribute('aria-label', name); input.setAttribute('role', 'combobox'); input.setAttribute('aria-haspopup', 'menu');
		arrow.type = 'button'; arrow.tabIndex = -1; arrow.setAttribute('aria-label', `${name} list`);
		let last = value;
		const take = (next: string | undefined) => { const isWrong = !isEmptyAllowed && !next; box.classList.toggle('rb-csv-wrong', isWrong); if (isWrong || next === last) return; last = next; set(next); };
		const show = () => { const at = box.getBoundingClientRect(); options.menu({ x: at.left, y: at.bottom + 2 }, name, choices.map(([title, known]) => ({ title, checked: known === last, run: () => { input.value = title; take(known); input.focus(); } }))); };
		input.addEventListener('input', () => take(csvSignOf(input.value, choices)));
		// A separator that was left empty is the one it was before.
		input.addEventListener('blur', () => { box.classList.remove('rb-csv-wrong'); input.value = csvSignText(last, choices); });
		input.addEventListener('keydown', event => { if (event.key === 'ArrowDown' && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); show(); } });
		arrow.addEventListener('click', show); box.append(input, arrow); return { box, input };
	};
	const write = (label: string, value: string, set: (value: string) => void) => {
		const input = gitPart(document, 'input', 'rb-csv-field rb-csv-input'); input.type = 'text'; input.value = value; input.maxLength = csvLimits.sign; input.spellcheck = false; input.disabled = !canUse; input.setAttribute('aria-label', label); input.addEventListener('input', () => set(input.value)); return input;
	};

	/** The fields of the rows, or of the header. Answers where the next part begins. */
	const section = (inner: HTMLElement, part: 'data' | 'header', record: CsvRecord, start: number): number => {
		const named = (name: string, top: number, control: HTMLElement) => { const label = place(text('rb-csv-name', name), top + 8, 0, 93); label.title = name; inner.append(label, place(control, top, 96, 157, 34)); };
		named('Value separator:', start, combo('Value separator:', record.valueSeparator, csvSeparators, value => { record.valueSeparator = value!; changed(); }, false).box);
		named('Row separator:', start + 39, combo('Row separator:', record.rowSeparator, csvSeparators, value => { record.rowSeparator = value!; changed(); }, false).box);
		named('Null value text:', start + 78, combo('Null value text:', record.nullText, csvNulls, value => { record.nullText = value; changed(); }, true).box);
		const key = `${state.id}:${part}`; let top = start + 117;
		if (record.prefix || record.suffix || prefixed.has(key)) {
			named('Row prefix:', top, write('Row prefix:', record.prefix, value => { record.prefix = value; prefixed.add(key); changed(); })); named('Row suffix:', top + 39, write('Row suffix:', record.suffix, value => { record.suffix = value; prefixed.add(key); changed(); })); top += 82;
		} else {
			const link = place(gitPart(document, 'button', 'rb-csv-link', 'Add row prefix/suffix'), top, 0); link.type = 'button'; link.disabled = !canUse; link.addEventListener('click', () => { prefixed.add(key); render(); inner.ownerDocument.querySelector<HTMLElement>(`.rb-csv-settings [data-part="${part}"] [aria-label="Row prefix:"], .rb-csv-settings [aria-label="Row prefix:"]`)?.focus(); }); inner.append(link); top += 30;
		}
		const { quotes } = record, at = open?.part === part && open.at < quotes.length ? open.at : undefined;
		const turn = (next?: number) => { open = next === undefined ? undefined : { part, at: next }; render(); };
		const swap = (by: 1 | -1) => () => { [quotes[at!], quotes[at! + by]] = [quotes[at! + by], quotes[at!]]; open = { part, at: at! + by }; render(); options.changed(); };
		const { box, list } = frame('Quotation:', [['Add', 'add', quotes.length < csvLimits.quotes ? () => { quotes.splice(quotes.length, 0, { ...quotes[at ?? quotes.length - 1] ?? { left: '"', right: '"', escape: '' } }); open = { part, at: quotes.length - 1 }; render(); options.changed(); focus('.rb-csv-quote-fields input'); } : undefined],
			['Remove', 'remove', at === undefined ? undefined : () => { quotes.splice(at, 1); open = undefined; render(); options.changed(); }], ['Up', 'arrow-up', at ? swap(-1) : undefined], ['Down', 'arrow-down', at !== undefined && at < quotes.length - 1 ? swap(1) : undefined]], 'rb-csv-quotation');
		quotes.forEach((quote, index) => {
			const row = gitPart(document, 'div', 'rb-csv-list-row'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === at));
			if (index !== at || !canUse) { row.append(text('rb-csv-list-cell', quote.left), text('rb-csv-list-cell', quote.right), text('rb-csv-list-cell', quote.escape ? `Escape with: ${quote.escape}` : 'Escape: duplicate')); row.addEventListener('click', () => turn(index)); }
			else {
				row.classList.add('rb-csv-quote-fields');
				const part_ = (label: string, control: HTMLElement) => { const cell = gitPart(document, 'label', 'rb-csv-quote-field'); cell.append(text('', label), control); return cell; };
				row.append(part_('Left:', write('Left:', quote.left, value => { quote.left = value; changed(); })), part_('Right:', write('Right:', quote.right, value => { quote.right = value; changed(); })),
					part_('Escape:', combo('Escape:', quote.escape, csvEscapes, value => { quote.escape = value ?? ''; changed(); }, true).box));
			}
			list.append(row);
		});
		list.addEventListener('keydown', event => { if (event.target !== list) return; const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0, next = at === undefined ? 0 : at + by; if (by && quotes[next]) { event.preventDefault(); event.stopPropagation(); turn(next); focus(`.rb-csv-quotation .rb-csv-list`); } });
		const height = 132 + (at === undefined ? 0 : 42); inner.append(place(box, top, 0, 253, height)); top += height + 5;
		const select = gitPart(document, 'select', 'rb-clone-select rb-csv-combo'); select.append(...csvQuoteChoices.map(([name, value]) => { const option = gitPart(document, 'option', '', name); option.value = value; return option; })); select.value = record.quoteValues; select.disabled = !canUse; select.setAttribute('aria-label', 'Quote values:');
		select.addEventListener('change', () => { record.quoteValues = select.value as CsvRecord['quoteValues']; changed(); }); named('Quote values:', top, select);
		check(inner, 'Trim whitespaces', top + 43, record.trim, isOn => { record.trim = isOn; changed(); });
		return top + 73;
	};
	const check = (inner: HTMLElement, name: string, top: number, isOn: boolean, set: (isOn: boolean) => void) => { const label = place(gitPart(document, 'label', 'rb-csv-box'), top, 0), box = gitPart(document, 'input', 'rb-csv-check'); box.type = 'checkbox'; box.checked = isOn; box.disabled = !canUse; box.setAttribute('aria-label', name); box.addEventListener('change', () => set(box.checked)); label.append(box, text('rb-csv-box-label', name)); inner.append(label); };

	const focus = (selector: string) => { const found = page.querySelector<HTMLElement>(selector); found?.focus(); if (found instanceof (document.defaultView?.HTMLInputElement ?? Object)) (found as HTMLInputElement).select?.(); };
	const choose = (id: string) => { state.id = id; open = undefined; render(); };
	const put = (format: CsvFormat) => { state.formats.push(format); state.id = format.id; open = undefined; renaming = format.id; render(); options.changed(); focus('.rb-csv-rename'); };
	const add = () => { const usual = csvStandard()[1]; put(csvCopy(usual, csvNewId(state.formats), csvNewName(usual.name, state.formats))); };
	const copy = () => { const format = chosen(); put(csvCopy(format, csvNewId(state.formats), csvNewName(format.name, state.formats))); };
	const canRemove = () => state.formats.length > 1;
	const remove = () => { if (!canRemove()) return; const at = state.formats.indexOf(chosen()); state.formats.splice(at, 1); state.id = state.formats[Math.min(at, state.formats.length - 1)].id; open = undefined; render(); options.changed(); focus('.rb-csv-formats .rb-csv-list'); };
	const move = (by: 1 | -1) => { const { formats } = state, at = formats.indexOf(chosen()); if (!formats[at + by]) return; [formats[at], formats[at + by]] = [formats[at + by], formats[at]]; render(); options.changed(); focus('.rb-csv-formats .rb-csv-list'); };
	const rename = (id: string) => { if (!canUse) return; state.id = id; renaming = id; render(); focus('.rb-csv-rename'); };

	const render = () => {
		const format = chosen(), at = state.formats.indexOf(format), top = page.querySelector('.rb-csv-settings')?.scrollTop ?? 0, listTop = page.querySelector('.rb-csv-formats .rb-csv-list')?.scrollTop ?? 0; state.id = format.id;
		const { box, list } = frame('Formats:', [['Add Format', 'add', state.formats.length < csvLimits.formats ? add : undefined], ['Remove Format', 'remove', canRemove() ? remove : undefined], ['Copy Format', 'copy', state.formats.length < csvLimits.formats ? copy : undefined], ['Up', 'arrow-up', at > 0 ? () => move(-1) : undefined], ['Down', 'arrow-down', at < state.formats.length - 1 ? () => move(1) : undefined]], 'rb-csv-formats');
		for (const one of state.formats) {
			const row = gitPart(document, 'div', 'rb-csv-list-row'); row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(one === format));
			if (one.id === renaming) {
				const input = gitPart(document, 'input', 'rb-csv-rename'); input.type = 'text'; input.value = one.name; input.maxLength = csvLimits.name; input.spellcheck = false; input.setAttribute('aria-label', 'Name');
				let isDone = false; const finish = (isKept: boolean, isBack: boolean) => { if (isDone) return; isDone = true; renaming = undefined; const name = input.value.trim(); if (isKept && name && name !== one.name) { one.name = name; options.changed(); } render(); if (isBack) focus('.rb-csv-formats .rb-csv-list'); };
				input.addEventListener('keydown', event => { if (event.key !== 'Enter' && event.key !== 'Escape' || event.isComposing) { event.stopPropagation(); return; } event.preventDefault(); event.stopPropagation(); finish(event.key === 'Enter', true); }); input.addEventListener('blur', () => finish(true, false)); row.append(input);
			} else { row.append(text('rb-csv-list-cell', labelOf(one))); row.addEventListener('click', () => { if (one.id !== state.id) { choose(one.id); focus('.rb-csv-formats .rb-csv-list'); } }); row.addEventListener('dblclick', () => rename(one.id)); }
			list.append(row);
		}
		list.addEventListener('keydown', event => {
			if (event.target !== list || event.ctrlKey || event.shiftKey) return;
			const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0, run = event.altKey ? canUse && (by ? () => move(by) : event.key === 'Insert' ? add : event.key === 'Delete' ? remove : undefined) : by ? () => { const next = state.formats[at + by]; if (next) { choose(next.id); focus('.rb-csv-formats .rb-csv-list'); } } : event.key === 'F2' ? () => rename(format.id) : event.key === 'Delete' && canUse ? remove : undefined;
			if (run) { event.preventDefault(); event.stopPropagation(); run(); }
		});
		// The fields of the chosen format scroll under the list.
		const settings = gitPart(document, 'div', 'rb-csv-settings'), inner = gitPart(document, 'div', 'rb-csv-settings-inner'); let end = section(inner, 'data', format, 0);
		check(inner, 'First row is header', end, !!format.header, isOn => { if (isOn) { const { valueSeparator, rowSeparator, nullText, quotes, quoteValues, trim } = format; format.header = { valueSeparator, rowSeparator, nullText, prefix: '', suffix: '', quotes: quotes.map(quote => ({ ...quote })), quoteValues, trim }; } else delete format.header; if (open?.part === 'header') open = undefined; render(); options.changed(); focus('.rb-csv-check[aria-label="First row is header"]'); });
		check(inner, 'First column is header', end + 30, format.rowHeader === true, isOn => { if (isOn) format.rowHeader = true; else delete format.rowHeader; changed(); }); end += 55;
		if (format.header) { inner.append(place(text('rb-csv-part', 'Header Format'), end + 12, 0, 253)); end = section(inner, 'header', format.header, end + 39); }
		inner.style.height = `${end}px`; settings.append(inner);
		page.replaceChildren(place(box, 0, 0, 280, 132), place(settings, 145, 0, 297, options.compact ? undefined : 395), options.compact ? place(preview, 0, 297) : place(preview, 0, 297, 328, 266), ...options.compact ? [] : [place(grid, 274, 297, 328, 266)]);
		settings.scrollTop = top; list.scrollTop = listTop; showPreview();
	};
	preview.setAttribute('role', 'textbox'); preview.setAttribute('aria-readonly', 'true'); preview.setAttribute('aria-multiline', 'true'); preview.setAttribute('aria-label', 'Preview'); preview.tabIndex = 0; grid.setAttribute('role', 'grid'); grid.setAttribute('aria-readonly', 'true');
	render();
	return { node: page };
}

// ----- The page of the settings and the window of Configure CSV Formats…
export interface CsvFormatsHost {
	/** Asked for with the first window: the workbench is not ready before. */
	dialogs(): GitDialogHost;
	readonly configuration: Pick<IConfigurationService, 'inspect' | 'updateValue'>;
}
export interface CsvFormatsRequest { format?: string; columns?: readonly string[]; rows?: readonly (readonly (string | null)[])[] }
export function connectCsvFormats(host: CsvFormatsHost, sample: readonly (readonly string[])[]) {
	const { configuration } = host, stored = () => readCsvFormats(configuration.inspect<unknown>(csvFormatsKey)?.userValue), isUsable = () => configuration.inspect<unknown>(csvFormatsKey)?.policyValue === undefined; let last = 'csv';
	const command = CommandsRegistry.registerCommand('rocketbrain.desktop.csvFormats', (_, request?: CsvFormatsRequest) => window(request));
	const window = (request: CsvFormatsRequest = {}): Promise<boolean> => {
		const dialogs = host.dialogs(), saved = stored(), state: CsvFormatsState = { formats: stored(), id: request.format ?? '' }, [names, ...rows] = sample;
		return gitDialog<true>(dialogs, { title: 'CSV Formats', width: 640, height: 673, help: true }, (body, frame) => {
			const document = dialogs.root.ownerDocument, hasRows = !!request.columns?.length;
			const made = createCsvFormats(document, state, { usable: isUsable(), saved, names: hasRows ? request.columns! : names, rows: hasRows ? request.rows ?? [] : rows, compact: true, menu: (...at) => dialogs.menu(...at), changed: () => frame.say() });
			body.classList.add('rb-csv-window-body'); body.append(made.node); let isWriting = false;
			return { focus: made.node.querySelector<HTMLElement>('.rb-csv-formats .rb-csv-list')!, read: () => {
				if (isWriting) return undefined; const next = writeCsvFormats(state.formats);
				if (JSON.stringify(state.formats) === JSON.stringify(saved)) return true;
				isWriting = true; void configuration.updateValue(csvFormatsKey, next, ConfigurationTarget.USER).then(() => frame.finish(true), error => { isWriting = false; frame.say(error instanceof Error ? error.message : String(error)); });
				return undefined;
			} };
		}).then(isKept => isKept === true);
	};
	return {
		/** The dialog keeps what is staged until Apply. */
		page(ctx: { value(): unknown; stage(next: unknown): void }): HTMLElement {
			const dialogs = host.dialogs(), state: CsvFormatsState = { formats: readCsvFormats(ctx.value()), id: last }, [names, ...rows] = sample;
			const made = createCsvFormats(dialogs.root.ownerDocument, state, { usable: isUsable(), saved: stored(), names, rows, compact: false, menu: (...at) => dialogs.menu(...at), changed: () => { last = state.id; ctx.stage(writeCsvFormats(state.formats)); } });
			return made.node;
		},
		window,
		dispose() { command.dispose(); },
	};
}
// END ROCKETBRAIN CSV FORMATS
