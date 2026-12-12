// BEGIN ROCKETBRAIN FILE ENCODINGS PAGE
// Editor > File Encodings as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-file-encodings-0250.png and .json,
// orig-idea/settings-file-encodings-0248.png and .json): the Global Encoding and Project Encoding buttons, the path table with
// Add, Remove and Edit above it and its note, Default encoding for properties files, Transparent native-to-ascii conversion, and
// Create UTF-8 files with its note. Each encoding button opens the same list under it (settings-file-encodings-global-popup-0250.png,
// -project-popup-0250.png, -properties-popup-0250.png): <Default>, ISO-8859-1, US-ASCII, UTF-16, UTF-8 and the system charset,
// then More with every charset of the Java runtime to the right (java-charsets-0248.txt, settings-file-encodings-more-*-0250.png).
// The first row is chosen when the list opens. Choosing <Default> for the project shows "<System Default: UTF-8>", and the
// properties default stays UTF-8 when the Project Encoding changes (settings-file-encodings-project-iso-0250.png).
// The values are the editor's files.encoding: the user setting (Global Encoding), the workspace setting (Project Encoding) and
// the workspace setting for the properties language. Charsets the editor cannot read or write are listed disabled.

export type EncodingScope = 'global' | 'project' | 'properties';
export const javaCharsets: readonly string[] = [
	'Big5', 'Big5-HKSCS', 'CESU-8', 'EUC-JP', 'EUC-KR', 'GB18030', 'GB2312', 'GBK', 'IBM-Thai', 'IBM00858', 'IBM01140',
	'IBM01141', 'IBM01142', 'IBM01143', 'IBM01144', 'IBM01145', 'IBM01146', 'IBM01147', 'IBM01148', 'IBM01149', 'IBM037',
	'IBM1026', 'IBM1047', 'IBM273', 'IBM277', 'IBM278', 'IBM280', 'IBM284', 'IBM285', 'IBM290', 'IBM297', 'IBM420', 'IBM424',
	'IBM437', 'IBM500', 'IBM775', 'IBM850', 'IBM852', 'IBM855', 'IBM857', 'IBM860', 'IBM861', 'IBM862', 'IBM863', 'IBM864',
	'IBM865', 'IBM866', 'IBM868', 'IBM869', 'IBM870', 'IBM871', 'IBM918', 'ISO-2022-CN', 'ISO-2022-JP', 'ISO-2022-JP-2',
	'ISO-2022-KR', 'ISO-8859-1', 'ISO-8859-13', 'ISO-8859-15', 'ISO-8859-16', 'ISO-8859-2', 'ISO-8859-3', 'ISO-8859-4',
	'ISO-8859-5', 'ISO-8859-6', 'ISO-8859-7', 'ISO-8859-8', 'ISO-8859-9', 'JIS_X0201', 'JIS_X0212-1990', 'KOI8-R', 'KOI8-U',
	'Shift_JIS', 'TIS-620', 'US-ASCII', 'UTF-16', 'UTF-16BE', 'UTF-16LE', 'UTF-32', 'UTF-32BE', 'UTF-32LE', 'UTF-8',
	'windows-1250', 'windows-1251', 'windows-1252', 'windows-1253', 'windows-1254', 'windows-1255', 'windows-1256',
	'windows-1257', 'windows-1258', 'windows-31j', 'x-Big5-HKSCS-2001', 'x-Big5-Solaris', 'x-euc-jp-linux', 'x-EUC-TW',
	'x-eucJP-Open', 'x-IBM1006', 'x-IBM1025', 'x-IBM1046', 'x-IBM1097', 'x-IBM1098', 'x-IBM1112', 'x-IBM1122', 'x-IBM1123',
	'x-IBM1124', 'x-IBM1129', 'x-IBM1166', 'x-IBM1364', 'x-IBM1381', 'x-IBM1383', 'x-IBM29626C', 'x-IBM300', 'x-IBM33722',
	'x-IBM737', 'x-IBM833', 'x-IBM834', 'x-IBM856', 'x-IBM874', 'x-IBM875', 'x-IBM921', 'x-IBM922', 'x-IBM930', 'x-IBM933',
	'x-IBM935', 'x-IBM937', 'x-IBM939', 'x-IBM942', 'x-IBM942C', 'x-IBM943', 'x-IBM943C', 'x-IBM948', 'x-IBM949', 'x-IBM949C',
	'x-IBM950', 'x-IBM964', 'x-IBM970', 'x-ISCII91', 'x-ISO-2022-CN-CNS', 'x-ISO-2022-CN-GB', 'x-iso-8859-11', 'x-JIS0208',
	'x-JISAutoDetect', 'x-Johab', 'x-MacArabic', 'x-MacCentralEurope', 'x-MacCroatian', 'x-MacCyrillic', 'x-MacDingbat',
	'x-MacGreek', 'x-MacHebrew', 'x-MacIceland', 'x-MacRoman', 'x-MacRomania', 'x-MacSymbol', 'x-MacThai', 'x-MacTurkish',
	'x-MacUkraine', 'x-MS932_0213', 'x-MS950-HKSCS', 'x-MS950-HKSCS-XP', 'x-mswin-936', 'x-PCK', 'x-SJIS_0213',
	'x-UTF-16LE-BOM', 'X-UTF-32BE-BOM', 'X-UTF-32LE-BOM', 'x-windows-50220', 'x-windows-50221', 'x-windows-874',
	'x-windows-949', 'x-windows-950', 'x-windows-iso2022jp',
];
// The editor encoding of each charset it can read and write. The editor writes its UTF-16 encodings with a byte order mark, as
// the UTF-16 and x-UTF-16LE-BOM charsets do; Big5 is the editor's Big5 (cp950).
export const charsetEncodings: Readonly<Record<string, string>> = {
	'Big5': 'cp950', 'Big5-HKSCS': 'big5hkscs', 'EUC-JP': 'eucjp', 'EUC-KR': 'euckr', 'GB18030': 'gb18030', 'GB2312': 'gb2312',
	'GBK': 'gbk', 'IBM437': 'cp437', 'IBM850': 'cp850', 'IBM852': 'cp852', 'IBM857': 'cp857', 'IBM865': 'cp865', 'IBM866': 'cp866',
	'ISO-8859-1': 'iso88591', 'ISO-8859-13': 'iso885913', 'ISO-8859-15': 'iso885915', 'ISO-8859-16': 'iso885916',
	'ISO-8859-2': 'iso88592', 'ISO-8859-3': 'iso88593', 'ISO-8859-4': 'iso88594', 'ISO-8859-5': 'iso88595',
	'ISO-8859-6': 'iso88596', 'ISO-8859-7': 'iso88597', 'ISO-8859-8': 'iso88598', 'ISO-8859-9': 'iso88599', 'KOI8-R': 'koi8r',
	'KOI8-U': 'koi8u', 'Shift_JIS': 'shiftjis', 'UTF-16': 'utf16be', 'UTF-8': 'utf8', 'windows-1250': 'windows1250',
	'windows-1251': 'windows1251', 'windows-1252': 'windows1252', 'windows-1253': 'windows1253', 'windows-1254': 'windows1254',
	'windows-1255': 'windows1255', 'windows-1256': 'windows1256', 'windows-1257': 'windows1257', 'windows-1258': 'windows1258',
	'x-iso-8859-11': 'iso885911', 'x-MacRoman': 'macroman', 'x-UTF-16LE-BOM': 'utf16le', 'x-windows-874': 'windows874',
};
const encodingNames: Record<string, string> = {
	...Object.fromEntries(Object.entries(charsetEncodings).map(([name, encoding]) => [encoding, name])),
	// Editor encodings without a Java charset, when a setting made elsewhere holds one.
	utf8bom: 'UTF-8 with BOM', iso885910: 'ISO-8859-10', iso885914: 'ISO-8859-14', cp1125: 'IBM1125', koi8ru: 'KOI8-RU',
	koi8t: 'KOI8-T',
};
export const encodingName = (encoding: string): string => encodingNames[encoding] ?? encoding;
// The charset Windows gives programs without Unicode in the system's language, as the Java runtime names it (its native
// encoding: x-windows-949 on a Korean system). Other systems use UTF-8, which the list has already.
const windowsCharsets: [RegExp, string][] = [
	[/^ko\b/, 'x-windows-949'], [/^ja\b/, 'windows-31j'], [/^zh-(tw|hk|mo|hant)\b/, 'x-windows-950'], [/^zh\b/, 'GBK'],
	[/^th\b/, 'x-windows-874'], [/^vi\b/, 'windows-1258'], [/^(cs|hu|pl|ro|hr|sk|sl|sq|bs|sr-latn)\b/, 'windows-1250'],
	[/^(ru|uk|be|bg|mk|sr|kk|ky|mn|tt)\b/, 'windows-1251'], [/^el\b/, 'windows-1253'], [/^(tr|az)\b/, 'windows-1254'],
	[/^he\b/, 'windows-1255'], [/^(ar|fa|ur)\b/, 'windows-1256'], [/^(et|lv|lt)\b/, 'windows-1257'],
];
export function nativeCharset(locale: string | undefined, windows: boolean): string | undefined {
	if (!windows) return undefined;
	const tag = (locale || 'en').toLowerCase();
	return windowsCharsets.find(([pattern]) => pattern.test(tag))?.[1] ?? 'windows-1252';
}
// ISO-8859-1, US-ASCII, UTF-16, UTF-8 and the system charset, by name.
export function favoriteCharsets(native: string | undefined): string[] {
	const names = ['ISO-8859-1', 'US-ASCII', 'UTF-16', 'UTF-8'];
	if (native && !names.includes(native)) names.push(native);
	return names.sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
}

interface FileEncodingsContext {
	content: HTMLElement; configuration: any; windows: boolean;
	project(): boolean;
	// Where the lists open: after the Settings dialog, so that the dialog leaves Escape to an open list.
	layer?(): HTMLElement;
	// The system language; the window's language settings hold it when no other is given.
	locale?(): string | undefined;
	// The value staged for a scope ('' removes the setting), and staging one; a value equal to the saved one drops the draft.
	staged(scope: EncodingScope): string | undefined; stage(scope: EncodingScope, value: string, saved: string): void;
}
const systemLocale = (): string | undefined => {
	try { return JSON.parse((globalThis as any).vscode?.process?.env?.VSCODE_NLS_CONFIG ?? '{}').osLocale; } catch { return undefined; }
};
type EncodingItem = { text: string; value?: string; enabled: boolean; more?: boolean };
const scopeNames: Record<EncodingScope, string> = { global: 'Global Encoding', project: 'Project Encoding',
	properties: 'Default encoding for properties files' };

export function createFileEncodingsPage(host: any, ctx: FileEncodingsContext) {
	const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
		host.element(tag, className);
	const page = { render: () => render(), close: () => closeLists(), controls: new Map<string, HTMLElement>() };
	const inspect = (scope: EncodingScope) => ctx.configuration.inspect('files.encoding',
		scope === 'properties' ? { overrideIdentifier: 'properties' } : undefined) ?? {};
	const saved = (scope: EncodingScope): string => {
		const inspected = inspect(scope);
		const value = scope === 'global' ? inspected.userValue : scope === 'project' ? inspected.workspaceValue
			: inspected.workspace?.override;
		return typeof value === 'string' ? value : '';
	};
	const current = (scope: EncodingScope) => ctx.staged(scope) ?? saved(scope);
	const editorDefault = (): string => {
		const value = inspect('global').defaultValue;
		return typeof value === 'string' && value ? value : 'utf8';
	};
	const globalEncoding = () => current('global') || editorDefault();
	// An unset Global Encoding is the editor's default, UTF-8, as the originals start with UTF-8. A project without its own
	// encoding uses the Global Encoding; properties files without their own use UTF-8 (Rocketbrain's default for them).
	const label = (scope: EncodingScope): string => {
		const value = current(scope);
		if (value) return encodingName(value);
		if (scope === 'global') return encodingName(editorDefault());
		if (scope === 'project') return `<System Default: ${encodingName(globalEncoding())}>`;
		const inspected = inspect('properties');
		const inherited = [inspected.user?.override, inspected.default?.override].find(item => typeof item === 'string' && item);
		return `<Properties Default: ${encodingName(inherited || current('project') || globalEncoding())}>`;
	};

	let lists: HTMLElement[] = [];
	let stopOutside: (() => void) | undefined;
	let closedBy: EncodingScope | undefined;
	const closeLists = (level = 0) => {
		for (const list of lists.splice(level)) list.remove();
		if (!lists.length) { stopOutside?.(); stopOutside = undefined; }
		for (const button of page.controls.values()) button.setAttribute('aria-expanded', 'false');
	};
	const layer = () => ctx.layer?.() ?? ctx.content;
	const openList = (scope: EncodingScope, items: EncodingItem[], left: number, top: number, level: number) => {
		closeLists(level);
		const list = element('div', `rb-encoding-list${level ? ' rb-encoding-more-list' : ''}`);
		list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', level ? 'More' : scopeNames[scope]);
		list.tabIndex = -1;
		let active = -1;
		const rows = items.map((item, index) => {
			const row = element('div', `rb-encoding-option${item.more ? ' rb-encoding-more' : ''}`);
			row.id = `rb-encoding-option-${level}-${index}`; row.setAttribute('role', 'option'); row.textContent = item.text;
			if (item.more) {
				row.setAttribute('aria-haspopup', 'listbox');
				const chevron = element('span', 'codicon codicon-chevron-right'); chevron.setAttribute('aria-hidden', 'true');
				row.append(chevron);
			}
			if (!item.enabled) row.setAttribute('aria-disabled', 'true');
			row.addEventListener('pointermove', () => { if (item.enabled && active !== index) mark(index); });
			row.addEventListener('click', (event?: Event) => { event?.stopPropagation(); if (item.enabled) choose(index); });
			return row;
		});
		const mark = (index: number) => {
			rows[active]?.classList.remove('rb-active'); rows[active]?.setAttribute('aria-selected', 'false');
			active = index;
			rows[index].classList.add('rb-active'); rows[index].setAttribute('aria-selected', 'true');
			list.setAttribute('aria-activedescendant', rows[index].id);
			rows[index].scrollIntoView?.({ block: 'nearest' });
		};
		const step = (from: number, by: number) => {
			for (let index = from + by; index >= 0 && index < items.length; index += by) if (items[index].enabled) return index;
			return -1;
		};
		const choose = (index: number) => {
			const item = items[index];
			if (item.more) {
				const rect = rows[index].getBoundingClientRect(), box = list.getBoundingClientRect();
				openList(scope, javaCharsets.map(name => ({ text: name, value: charsetEncodings[name],
					enabled: Boolean(charsetEncodings[name]) })), box.right - 2, rect.top - 8, level + 1);
				return;
			}
			closeLists();
			ctx.stage(scope, item.value ?? '', saved(scope));
			page.controls.get(scope)?.focus();
		};
		list.addEventListener('keydown', (event: KeyboardEvent) => {
			const key = event.key;
			let next = -1;
			if (key === 'ArrowDown') next = step(active, 1);
			else if (key === 'ArrowUp') next = step(active, -1);
			else if (key === 'Home') next = step(-1, 1);
			else if (key === 'End') next = step(items.length, -1);
			else if (key === 'Enter' || key === 'ArrowRight' && items[active]?.more) { if (active >= 0) choose(active); }
			else if (key === 'Escape' || key === 'ArrowLeft' && level > 0) {
				closeLists(level);
				(lists[level - 1] ?? page.controls.get(scope))?.focus();
			} else if (key === 'Tab') { closeLists(); page.controls.get(scope)?.focus(); }
			else return;
			event.preventDefault(); event.stopPropagation();
			if (next >= 0) mark(next);
		});
		// Focus leaving the lists closes them (a press elsewhere in Settings or Tab).
		list.addEventListener('focusout', () => setTimeout(() => {
			const focused = ctx.content.ownerDocument?.activeElement;
			if (lists.includes(list) && !lists.some(item => item.contains(focused ?? null))) closeLists();
		}));
		list.append(...rows);
		list.style.left = `${Math.max(0, left)}px`; list.style.top = `${Math.max(0, top)}px`;
		layer().append(list); lists.push(list);
		// A list taller than the space under it moves up, as the original More list does at the bottom of the screen.
		const view = ctx.content.ownerDocument?.defaultView;
		const height = list.getBoundingClientRect?.().height || 0;
		if (view && top + height > view.innerHeight - 8) list.style.top = `${Math.max(8, view.innerHeight - 8 - height)}px`;
		const first = step(-1, 1);
		if (first >= 0) mark(first);
		list.focus();
		if (!stopOutside) {
			const doc = ctx.content.ownerDocument;
			const outside = (event: Event) => {
				if (lists.some(item => item.contains(event.target as Node))) return;
				const button = page.controls.get(scope);
				if (button?.contains(event.target as Node)) closedBy = scope;
				closeLists();
			};
			doc?.addEventListener?.('pointerdown', outside, true);
			stopOutside = () => doc?.removeEventListener?.('pointerdown', outside, true);
		}
	};
	const chooser = (scope: EncodingScope) => {
		const button = element('button', 'rb-encoding-button'); button.type = 'button';
		button.setAttribute('aria-label', scopeNames[scope]);
		button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false');
		const value = element('span', 'rb-encoding-value'); value.textContent = label(scope);
		const arrow = element('span', 'rb-encoding-arrow codicon codicon-triangle-down'); arrow.setAttribute('aria-hidden', 'true');
		button.append(value, arrow);
		// The project's encodings are kept in the workspace, so they need an open folder.
		button.disabled = scope !== 'global' && !ctx.project();
		button.addEventListener('click', () => {
			// A press on the button of the open list closes it, as in the original.
			if (closedBy === scope) { closedBy = undefined; return; }
			closedBy = undefined;
			const rect = button.getBoundingClientRect();
			const items: EncodingItem[] = [{ text: '<Default>', value: '', enabled: true },
				...favoriteCharsets(nativeCharset((ctx.locale ?? systemLocale)(), ctx.windows)).map(name => ({ text: name, value: charsetEncodings[name],
					enabled: Boolean(charsetEncodings[name]) })), { text: 'More', enabled: true, more: true }];
			openList(scope, items, rect.left - 6, rect.bottom, 0);
			button.setAttribute('aria-expanded', 'true');
		});
		page.controls.set(scope, button);
		return button;
	};
	const line = (text: string, control: HTMLElement, className: string) => {
		const row = element('div', `rb-encodings-line ${className}`);
		const name = element('span', 'rb-encodings-name'); name.textContent = text;
		row.append(name, control); return row;
	};
	const render = () => {
		closeLists();
		const content = ctx.content;
		content.replaceChildren(); page.controls.clear();
		const heading = element('h3', 'rb-settings-heading'); heading.textContent = 'Editor › File Encodings';
		const form = element('div', 'rb-encodings');
		const top = element('div', 'rb-encodings-top');
		top.append(line('Global Encoding:', chooser('global'), 'rb-encodings-global'),
			line('Project Encoding:', chooser('project'), 'rb-encodings-project'));
		// Encodings for single paths have no Rocketbrain behavior yet: the table keeps its place, empty, with its tools disabled.
		const table = element('div', 'rb-encodings-table'); table.setAttribute('role', 'grid');
		table.setAttribute('aria-label', 'Encodings by path');
		const tools = element('div', 'rb-encodings-tools');
		for (const [name, icon] of [['Add', 'add'], ['Remove', 'remove'], ['Edit', 'edit']]) {
			const tool = element('button', `rb-encodings-tool codicon codicon-${icon}`); tool.type = 'button';
			tool.title = name; tool.setAttribute('aria-label', name); tool.disabled = true; tools.append(tool);
		}
		const header = element('div', 'rb-encodings-header'); header.setAttribute('role', 'row');
		for (const name of ['Path', 'Encoding']) {
			const cell = element('span', 'rb-encodings-column'); cell.textContent = name; cell.setAttribute('role', 'columnheader');
			header.append(cell);
		}
		const body = element('div', 'rb-encodings-body');
		const empty = element('span', 'rb-encodings-empty'); empty.textContent = 'Encodings are not configured'; body.append(empty);
		table.append(tools, header, body);
		const note = element('p', 'rb-encodings-note');
		note.textContent = 'Files use the Project Encoding, or the Global Encoding when the project has none. ' +
			'Encodings for single files and directories cannot be added yet, and the encoding named inside HTML and XML files is not read.';
		const properties = line('Default encoding for properties files:', chooser('properties'), 'rb-encodings-properties');
		const ascii = element('label', 'rb-encodings-check');
		const box = element('input', 'rb-settings-input'); box.type = 'checkbox'; box.disabled = true;
		const asciiName = element('span', 'rb-encodings-check-name'); asciiName.textContent = 'Transparent native-to-ascii conversion';
		ascii.append(box, asciiName);
		const bom = element('select', 'rb-clone-select rb-encodings-bom'); bom.setAttribute('aria-label', 'Create UTF-8 files');
		for (const [value, text] of [['bom', 'with BOM'], ['none', 'with NO BOM'],
			['windows', 'with BOM under Windows, with no BOM otherwise']]) {
			const option = element('option', ''); option.value = value; option.textContent = text; bom.append(option);
		}
		// New files in UTF-8 get no byte order mark, the recorded choice; the editor has no setting for new files alone.
		bom.value = 'none'; bom.disabled = true;
		const bomNote = element('p', 'rb-encodings-bom-note');
		bomNote.textContent = 'Rocketbrain does not add a UTF-8 BOM to the files it creates in UTF-8';
		const bomLine = line('Create UTF-8 files:', bom, 'rb-encodings-bom-line'); bomLine.append(bomNote);
		form.append(top, table, note, properties, ascii, bomLine);
		content.append(heading, form);
	};
	return page;
}
// END ROCKETBRAIN FILE ENCODINGS PAGE
