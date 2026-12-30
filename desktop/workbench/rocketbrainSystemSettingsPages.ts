import type { MiscGridLook, MiscRow, MiscSetting } from './rocketbrainDatabaseMiscPages.js';
// BEGIN ROCKETBRAIN SYSTEM SETTINGS PAGES
// Appearance & Behavior > System Settings > Data Sharing, Date Formats, Kerberos Authentication (DataGrip only), Language and Region,
// Passwords, Process Elevation (IntelliJ IDEA only) and Server Certificates as recorded in DataGrip and IntelliJ IDEA 2026.3
// (orig-dg/settings-*-0275.png and .json, page at 259 and 617 wide; orig-idea the same, page at 265 and 611 wide). Tops and lefts are
// from the top left of the page area under its title; a control that ends at the page's right edge takes the page width.
// Rocketbrain has none of these options except the one on Server Certificates, so the rest keep the recorded values, disabled. Two pages
// show Rocketbrain's own state instead of the recorded one: it sends no reports or statistics, and it keeps passwords in its own
// encrypted store rather than in KeePass, so those boxes and choices are clear.
export const dataSharingRows = (width: number): MiscRow[] => [
	{ kind: 'note', text: 'Choose what this installation may send about how it runs. Rocketbrain has no service to receive it, so all of it stays on this computer.', top: 6, left: 0, width, lines: 2, lineHeight: 16 },
	{ kind: 'heading', text: 'Applied to All Rocketbrain Installations', top: 70, left: 0, width },
	{ kind: 'box', text: 'Send error reports automatically', top: 95, left: 20, checked: false },
	{ kind: 'comment', text: 'Rocketbrain writes errors to the log files on this computer and sends no reports.', top: 122, left: 48, width: 420, lines: 6 },
	{ kind: 'box', text: 'Send anonymous usage statistics', top: 222, left: 20, checked: false },
	{ kind: 'comment', text: 'Rocketbrain collects no usage statistics.', top: 249, left: 48, width: 420, lines: 6 },
];

// The sample under the format is the end of the year 2100 written with it, as the original shows it, with the month name in this
// computer's language.
export const dateFormatSample = (locale?: string) => {
	const month = new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2100, 11, 31, 23, 59));
	return `31 ${month} 2100 23:59`;
};
export const dateFormatRows = (sample: string): MiscRow[] => [
	{ kind: 'box', text: 'Override system date and time format', top: -4, left: -4, checked: false },
	{ kind: 'field', text: 'Date format:', top: 26, at: 95, width: 182, value: 'dd MMM yyyy', nameDy: 8 },
	{ kind: 'box', text: 'Use 24-hour time', top: 65, left: 20, checked: true },
	{ kind: 'comment', text: sample, top: 98, left: 24 },
	{ kind: 'box', text: 'Use pretty formatting', top: 129, left: -4, checked: true },
	{ kind: 'comment', text: 'Show recent dates as Today, Yesterday or minutes ago', top: 156, left: 24 },
];

export const languageRegionRows: MiscRow[] = [
	{ kind: 'combo', text: 'Language:', top: -3, value: 'English', at: 58, width: 212, nameLeft: 0 },
	{ kind: 'comment', text: 'Requires restart', top: 8, left: 279 },
	{ kind: 'combo', text: 'Region:', top: 37, value: 'Not specified', at: 58, width: 212, nameLeft: 0 },
	{ kind: 'comment', text: 'The region decides which regional services and links are used. Rocketbrain has none that depend on it, so it stays Not specified.', top: 74, left: 61, width: 420, lines: 3 },
];

const passwordStore = 'Rocketbrain keeps passwords in its own encrypted store on this computer.';
export const passwordRows = (width: number): MiscRow[] => [
	{ kind: 'text', text: 'Save passwords:', top: 0, left: 0 },
	{ kind: 'radio', text: 'In KeePass', top: 21, left: 20, checked: false, title: passwordStore },
	{ kind: 'field', text: 'Database:', top: 51, at: 103, width: width - 128, nameLeft: 48, nameDy: 8, icons: ['folder'] },
	{ kind: 'tool', icon: 'gear', label: 'Master Password', top: 57, left: width - 22 },
	{ kind: 'box', text: 'Protect master password using PGP key (No keys configured)', top: 96, left: 44, checked: false },
	{ kind: 'combo', text: 'PGP key', top: 91, value: '', at: 405, width: width - 402, bare: true },
	{ kind: 'radio', text: 'Do not save, forget passwords after restart', top: 130, left: 20, checked: false, title: passwordStore },
];

// Accept non-trusted certificates automatically turns off the check of server certificates (http.proxyStrictSSL off), as the box does
// in the original; Rocketbrain keeps no list of accepted certificates.
export const serverCertificateRows = (width: number): MiscRow[] => [
	{ kind: 'box', text: 'Accept non-trusted certificates automatically', top: -4, left: -4, checked: false, setting: { key: 'http.proxyStrictSSL', invert: true } },
	{ kind: 'text', text: 'Accepted certificates:', top: 29, left: 0 },
	{ kind: 'table', top: 52, left: 0, width, height: 120, columns: [], rows: [], tools: ['Add', 'Remove'], empty: 'No certificates', emptyTop: 104 },
	{ kind: 'note', text: 'No certificate selected', top: 357, left: 0, width, center: true },
];

export const kerberosRows: MiscRow[] = [
	{ kind: 'field', text: 'Krb5 config:', top: -3, at: 69, width: 519, nameLeft: 0, nameDy: 8, placeholder: 'Default location when empty', icons: ['edit', 'folder'] },
	{ kind: 'tool', icon: 'question', label: 'Help', top: 6, left: 601, size: 16 },
	{ kind: 'note', text: 'Restart Rocketbrain after changing this setting or the file', top: 40, left: 0, width: 345, icon: 'warning' },
	{ kind: 'box', text: 'Kerberos debug logging', top: 85, left: -4, checked: false },
	{ kind: 'box', text: 'JGSS debug logging', top: 114, left: -4, checked: false },
];

export const processElevationRows: MiscRow[] = [
	{ kind: 'note', text: 'Starting a process with administrator rights needs Windows UAC approval.\n\nA helper process can keep that approval for a while, so that running or debugging again does not ask for it every time.\n\nImportant: while the approval is kept, the IDE and every plugin in it can change anything on this computer.', top: 0, left: 0, width: 490, lines: 8 },
	{ kind: 'box', text: 'Keep UAC authorization for', top: 150, left: -4, checked: false },
	{ kind: 'combo', text: 'Keep UAC authorization for', top: 145, value: '15 min', at: 175, width: 92, bare: true, aria: 'UAC authorization time' },
	{ kind: 'box', text: 'Extend the time limit when starting a new process', top: 184, left: 20, checked: true },
	{ kind: 'comment', text: 'Each elevated process started in that time starts the time limit over.', top: 211, left: 48, width: 420, lines: 2 },
];
// Appearance & Behavior > Accessibility as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-accessibility-0274.png and
// .json, page at 265; orig-dg the same, page at 251; orig-dg/accessibility-combos-0276.json for the choices). DataGrip has no Build
// finished row, so the rows under Breakpoint hit sit 29 px higher there. Zoom sets window.zoomLevel, Support screen readers sets
// editor.accessibilitySupport, and each sound that Code OSS also has sets that signal's sound: checked plays it always. Preview Sound
// plays Code OSS's sound for the row. Rows Code OSS has nothing for keep the recorded values, disabled.
export const zoomChoices = ['70%', '80%', '90%', '100%', '110%', '125%', '150%', '175%', '200%'];
// Code OSS zooms by powers of 1.2, one level a step; the original names the zoom in percent.
export const zoomPercent = (level: unknown) => `${Math.round(Math.pow(1.2, typeof level === 'number' && Number.isFinite(level) ? level : 0) * 100)}%`;
export const zoomLevel = (choice: string) => Math.log(parseFloat(choice) / 100) / Math.log(1.2);
const signal = (name: string) => ({ key: `accessibility.signals.${name}`, prop: 'sound', on: 'on', off: 'off' });
export function accessibilityRows(java: boolean, width: number, preview: (file: string) => void): MiscRow[] {
	const rows: MiscRow[] = [
		{ kind: 'heading', text: 'Vision', top: 0, left: 0, width },
		{ kind: 'combo', text: 'Zoom:', top: 26, value: '100%', at: 62, width: 92,
			setting: { key: 'window.zoomLevel', choices: zoomChoices, read: zoomPercent, write: zoomLevel } },
		{ kind: 'comment', text: 'Alt+Shift+= and Alt+Shift+Minus zoom in and out; Alt+Shift+0 goes back to 100%', top: 36, left: 163 },
		{ kind: 'box', text: 'Use contrast scrollbars', top: 65, left: 20, checked: false },
		{ kind: 'box', text: 'Adjust colors for red-green vision deficiency', top: 94, left: 20, checked: false },
		{ kind: 'text', text: 'How it works', top: 98, left: 302, link: true },
		{ kind: 'comment', text: 'Needs a restart. Meant for protanopia and deuteranopia.', top: 121, left: 48 },
		{ kind: 'heading', text: 'Screen Reader Mode', top: 170, left: 0, width },
		{ kind: 'box', text: 'Support screen readers', top: 195, left: 20, checked: false,
			setting: { key: 'editor.accessibilitySupport', on: 'on', off: 'auto' } },
		{ kind: 'comment', text: 'Applies at once', top: 201, left: 183 },
		{ kind: 'comment', text: 'Sets the editor up for screen readers and lets the sounds below play.', top: 222, left: 48 },
		{ kind: 'box', text: 'Announce notifications with screen reader', top: 247, left: 44, checked: true },
		{ kind: 'combo', text: 'Announcement mode:', top: 277, value: 'After the current output finishes', at: 196, width: 225, nameLeft: 72 },
		{ kind: 'heading', text: 'Sound Signals', top: 340, left: 0, width },
	];
	// Each sound row: its box, and the Preview Sound button at 234; a row Code OSS has a sound for plays that sound.
	let top = 365;
	const group = (text: string, members: [string, string?, string?][]) => {
		rows.push({ kind: 'group', text, top, left: 20, members: members.flatMap(([, name]) => name ? [`accessibility.signals.${name}`] : []) });
		top += 29;
		for (const member of members) sound(member, 44);
		top += 8;
	};
	const sound = ([text, name, file]: [string, string?, string?], left: number) => {
		rows.push(name ? { kind: 'box', text, top, left, checked: false, setting: signal(name) } : { kind: 'box', text, top, left, checked: false });
		rows.push({ kind: 'tool', icon: 'unmute', label: `Preview Sound: ${text}`, top: top - 2, left: 234, size: 28,
			run: file ? () => preview(file) : undefined });
		top += 29;
	};
	group('Events', [['Breakpoint hit', 'onDebugBreak', 'break.mp3'], ...(java ? [['Build finished'] as [string]] : []), ['Test results']]);
	sound(['Status bar progress', 'progress', 'progress.mp3'], 20); top += 8;
	group('Code highlighting', [['Error on current line', 'lineHasError', 'error.mp3'], ['Error under caret', 'positionHasError', 'error.mp3'],
		['Warning on current line', 'lineHasWarning', 'warning.mp3'], ['Warning under caret', 'positionHasWarning', 'warning.mp3']]);
	group('Diff view', [['Line added', 'diffLineInserted', 'diffLineInserted.mp3'], ['Line removed above', 'diffLineDeleted', 'diffLineDeleted.mp3'],
		['Line changed', 'diffLineModified', 'diffLineModified.mp3'], ['Conflict']]);
	group('Editor gutter', [['Breakpoint on current line', 'lineHasBreakpoint', 'break.mp3'], ['Line added'], ['Line removed above'], ['Line changed']]);
	group('Editor code folding', [['Folded code on current line', 'lineHasFoldedArea', 'foldedAreas.mp3'], ['Folded code under caret']]);
	return rows;
}

// Appearance & Behavior > Data Editor and Viewer as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-ab-data-editor-0277.png
// and .json, page at 265; orig-dg the same, page at 238; *-combos-0277.json for the choices). Every row has a Rocketbrain setting behind it:
// the grid font while Use custom font: is on, shaded rows and how true and false are shown, all under rocketbrain.database.dataEditor.
// The grid under them previews the staged values on Rocketbrain's own sample rows, in the original's column widths.
export const editorFontName = (family: unknown) =>
	(typeof family === 'string' ? family : '').split(',')[0].trim().replace(/^['"]|['"]$/g, '') || 'Consolas';
const monospaceFonts = ['Consolas', 'Cascadia Code', 'Cascadia Mono', 'Courier New', 'Lucida Console', 'JetBrains Mono', 'Fira Code',
	'Source Code Pro', 'Hack', 'DejaVu Sans Mono', 'Ubuntu Mono', 'Menlo', 'Monaco'];
// The editor font first, then the fixed-width fonts this computer has: a font is there when text set in it measures differently from
// the same text in the fallback fonts.
export const fontChoices = (editorFont: string, available: (family: string) => boolean) =>
	[...new Set([editorFont, ...monospaceFonts.filter(available)])];
export const fontAvailable = (document: Document, family: string) => {
	const context = document.createElement('canvas').getContext?.('2d');
	if (!context) return false;
	const sample = 'mmmmmmmmmmlli10OQW';
	return ['monospace', 'serif'].some(fallback => {
		context.font = `32px ${fallback}`; const base = context.measureText(sample).width;
		context.font = `32px "${family}", ${fallback}`; return context.measureText(sample).width !== base;
	});
};
export const dataEditorSampleColumns = [{ name: 'order_id', width: 131, numeric: true }, { name: 'customer', width: 123 }, { name: 'city', width: 115 },
	{ name: 'paid', width: 89 }, { name: 'placed_on', width: 127 }];
const sampleCustomers = ['Aster Hale', 'Bram Oake', 'Cora Lind', 'Dov Marsh', 'Edda Voss', 'Fenn Iles', 'Gale Rook', 'Hana Pell', 'Ivo Strand',
	'Jora Quell', 'Kit Amber', 'Lio Faro', 'Mira Sand', 'Nol Beck', 'Orla Finch', 'Pim Vale', 'Quin Hart', 'Rhea Moss', 'Sol Lark', 'Tam Reyes',
	'Una Cole', 'Vik Dorn', 'Wren Ash', 'Xan Pike', 'Yara Holt'];
const sampleCities = ['Lisbon', 'Tartu', 'Ghent', 'Bergen', 'Porto', 'Leiden', 'Turku', 'Cork'];
export const dataEditorSampleRows: (string | number | boolean)[][] = sampleCustomers.map((customer, index) => [
	index + 1, customer, sampleCities[index % sampleCities.length], index % 4 !== 3 && index % 5 !== 4,
	`2026-03-${String(2 + Math.floor(index / 3)).padStart(2, '0')}`]);
const dataEditorKey = (name: string) => `rocketbrain.database.dataEditor.${name}`;
// The original writes the size with one decimal (13.0) and the line height as it is (1.2).
const decimalText = (fallback: number) => (value: unknown) => {
	const number = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
	return Number.isInteger(number) ? number.toFixed(1) : String(number);
};
// A number goes to Apply as a number; anything else as typed, so Apply names the field and its range.
const numberOrText = (text: string) => { const number = Number(text); return text.trim() && Number.isFinite(number) ? number : text; };
// The Settings dialog has no editor font variable, so the preview names the editor font itself.
export const dataEditorLook = (value: (key: string) => unknown, editorFont = 'Consolas'): MiscGridLook => {
	const custom = value(dataEditorKey('customFont')) === true, family = value(dataEditorKey('fontFamily'));
	const size = Number(value(dataEditorKey('fontSize'))), line = Number(value(dataEditorKey('lineHeight')));
	const editor = `"${editorFont.replace(/["\\;]/g, '')}", monospace`;
	return {
		family: custom && typeof family === 'string' && family.trim() ? `"${family.trim().replace(/["\\;]/g, '')}", ${editor}` : editor,
		size: custom && size >= 6 && size <= 72 ? size : undefined, lineHeight: custom && line >= 0.6 && line <= 3 ? line : undefined,
		alternate: value(dataEditorKey('alternateRowColors')) === true, checkboxes: value(dataEditorKey('booleanDisplay')) === 'checkboxes',
	};
};
export function dataEditorAppearanceRows(width: number, fonts: string[], editorFont: string): MiscRow[] {
	const custom = dataEditorKey('customFont');
	return [
		{ kind: 'box', text: 'Use custom font:', top: -4, left: -4, checked: false, setting: { key: custom } },
		{ kind: 'combo', text: 'Font:', top: 26, value: editorFont, at: 21, width: 272, bare: true, aria: 'Font:', enabledBy: custom,
			setting: { key: dataEditorKey('fontFamily'), choices: fonts, read: value => typeof value === 'string' && value.trim() ? value.trim() : editorFont,
				write: choice => choice === editorFont ? '' : choice } },
		{ kind: 'field', text: 'Size:', top: 27, at: 334, width: 50, nameLeft: 306, nameDy: 8, enabledBy: custom,
			setting: { key: dataEditorKey('fontSize'), read: decimalText(13), write: numberOrText } },
		{ kind: 'field', text: 'Line height:', top: 27, at: 463, width: 50, nameLeft: 397, nameDy: 8, enabledBy: custom,
			setting: { key: dataEditorKey('lineHeight'), read: decimalText(1.2), write: numberOrText } },
		{ kind: 'box', text: 'Alternate row colors', top: 74, left: -4, checked: false, setting: { key: dataEditorKey('alternateRowColors') } },
		{ kind: 'combo', text: 'Show boolean values as:', top: 104, value: 'Text', at: 135, width: 116, nameLeft: 0,
			setting: { key: dataEditorKey('booleanDisplay'), choices: ['Text', 'Checkboxes'], read: value => value === 'checkboxes' ? 'Checkboxes' : 'Text',
				write: choice => choice === 'Checkboxes' ? 'checkboxes' : 'text' } },
		{ kind: 'grid', top: 168, left: 1, width: width - 1, height: 391, columns: dataEditorSampleColumns, rows: dataEditorSampleRows,
			look: value => dataEditorLook(value, editorFont) },
	];
}

// Editor pages recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-*-0278.png and .json with the page at 265, orig-dg the
// same with the page at 259; *-combos-0278.json for the choices). Rocketbrain has none of these features except the TextMate grammars, so
// the rows keep the originals' first values and are disabled; the TextMate list shows the grammar bundles Rocketbrain really has.
/** What Reader Mode chooses, each with its key (rocketbrainReaderMode.ts). */
export const readerModeKeys = {
	enabled: 'rocketbrain.editor.readerMode', documentation: 'rocketbrain.editor.readerModeDocumentation', highlighting: 'rocketbrain.editor.readerModeHighlighting',
	ligatures: 'rocketbrain.editor.readerModeLigatures', lineHeight: 'rocketbrain.editor.readerModeLineHeight', codeVision: 'rocketbrain.editor.readerModeCodeVision',
} as const;
/** Editor > General > Appearance: Render documentation comments (rocketbrainRenderedComments.ts). */
export const renderAllCommentsKey = 'rocketbrain.editor.renderDocumentationComments';
// Reader Mode is there but for Format code according to preferred style (docs/desktop-05620-rendered-comments.md). ligatures: whether the
// editor draws them, which is what the box shows as long as nobody has chosen.
export function readerModeRows(java: boolean, ligatures = false): MiscRow[] {
	// IntelliJ IDEA has one more box (Code vision hints), so DataGrip's rows under it sit 29 px higher.
	const shift = java ? 0 : -29;
	return [
		{ kind: 'box', text: 'Enable Reader mode', top: -2, left: -4, checked: true, setting: { key: readerModeKeys.enabled } },
		{ kind: 'comment', text: 'For library code and files you cannot edit: shows the code in an easier-to-read form, as the options below set it.',
			top: 25, left: 24, width: 420, lines: 2 },
		{ kind: 'text', text: 'Show in Reader mode:', top: 69, left: 24 },
		{ kind: 'box', text: 'Rendered documentation comments', top: 90, left: 44, checked: true, setting: { key: readerModeKeys.documentation }, enabledBy: readerModeKeys.enabled },
		{ kind: 'box', text: 'Error and warning highlighting, inspection widget', top: 119, left: 44, checked: false, setting: { key: readerModeKeys.highlighting }, enabledBy: readerModeKeys.enabled },
		{ kind: 'box', text: 'Font ligatures', top: 148, left: 44, checked: false, setting: { key: readerModeKeys.ligatures, test: value => typeof value === 'boolean' ? value : ligatures, change: (_, checked) => checked }, enabledBy: readerModeKeys.enabled },
		{ kind: 'box', text: 'Increased line height', top: 177, left: 44, checked: false, setting: { key: readerModeKeys.lineHeight }, enabledBy: readerModeKeys.enabled },
		{ kind: 'comment', text: 'Increased by 1.2', top: 183, left: 195 },
		...(java ? [{ kind: 'box', text: 'Code vision hints for usages, inheritors, and related problems', top: 206, left: 44, checked: false, setting: { key: readerModeKeys.codeVision }, enabledBy: readerModeKeys.enabled } as MiscRow] : []),
		{ kind: 'box', text: 'Format code according to preferred style', top: 235 + shift, left: 20, checked: true },
		{ kind: 'radio', text: 'Use active scheme: Default', top: 264 + shift, left: 44, checked: true },
		{ kind: 'radio', text: 'Choose scheme:', top: 299 + shift, left: 44, checked: false },
		{ kind: 'combo', text: 'Choose scheme:', top: 294 + shift, value: 'Default', at: 163, width: 132, bare: true, aria: 'Choose scheme:' },
	];
}
// The bundles are the built-in extensions that bring TextMate grammars, by folder name as the original names its bundles; checked when the
// extension is running. Adding, removing and turning bundles off are not there yet, so the list is read-only.
export type GrammarBundle = { name: string; running: boolean };
export const grammarBundles = (extensions: readonly { isBuiltin?: boolean; identifier: { value: string }; extensionLocation: { path: string };
	contributes?: { grammars?: unknown[] } }[]) => extensions
	.filter(extension => extension.isBuiltin && extension.contributes?.grammars?.length && !/^rocketbrain-local\./i.test(extension.identifier.value))
	.map(extension => ({ name: extension.extensionLocation.path.replace(/\/+$/, '').split('/').pop() ?? extension.identifier.value, running: true }))
	.sort((a, b) => a.name.localeCompare(b.name));
export function textMateRows(bundles: GrammarBundle[], width: number): MiscRow[] {
	return [
		{ kind: 'text', text: 'Add TextMate bundles here for languages that Rocketbrain has no built-in support for.', top: 0, left: 0 },
		{ kind: 'table', top: 29, left: 0, width, height: 511, columns: [], tools: ['Add', 'Remove'], rows: bundles.map(bundle => [bundle.name, 'Built-in']),
			checks: bundles.map(bundle => bundle.running), trailing: true, rowHeight: 26, scroll: true },
	];
}
export function naturalLanguageRows(width: number): MiscRow[] {
	return [
		{ kind: 'text', text: 'Languages:', top: 0, left: 0 },
		{ kind: 'table', top: 23, left: 0, width: 350, height: 150, columns: [], tools: ['Add', 'Remove'], rows: [['English (USA)', '']], toolsBelow: true },
		{ kind: 'text', text: "Configure 'Proofreading' inspections…", top: 185, left: 0, link: true },
		{ kind: 'heading', text: '', top: 225, left: 0, width },
		{ kind: 'box', text: 'Download language updates automatically', top: 243, left: 20, checked: false },
		{ kind: 'box', text: 'Automatically fix simple issues as you type (e.g., convert hyphens to dashes)', top: 272, left: 20, checked: false },
		{ kind: 'box', text: 'Use Oxford Spelling for British English', top: 301, left: 20, checked: false },
		{ kind: 'heading', text: '', top: 325, left: 24, width: width - 24 },
		{ kind: 'box', text: 'Enable AI agent specification analysis', top: 343, left: 20, checked: false },
		{ kind: 'comment', text: 'Looks for conflicting, unclear or missing points in a specification. Each check may use AI credits.', top: 370, left: 48, width: 420, lines: 2 },
	];
}
export function spellingRows(width: number): MiscRow[] {
	return [
		{ kind: 'box', text: 'Use single dictionary for saving words:', top: 4, left: -4, checked: false },
		{ kind: 'combo', text: 'Use single dictionary for saving words:', top: -1, value: 'project-level', at: 234, width: 137, bare: true,
			aria: 'Dictionary for saving words' },
		{ kind: 'text', text: 'Custom dictionaries (plain text word lists, hunspell):', top: 42, left: 0 },
		{ kind: 'table', top: 65, left: 0, width, height: 111, columns: [], rows: [],
			tools: ['Add Custom Dictionaries', 'Remove custom dictionaries', 'Edit Custom Dictionary'] },
		{ kind: 'text', text: 'Accepted words:', top: 188, left: 0 },
		{ kind: 'table', top: 211, left: 0, width, height: 239, columns: [], rows: [], tools: ['Add', 'Remove'] },
		{ kind: 'text', text: "Configure 'Spelling' inspection…", top: 462, left: 0, link: true },
	];
}

// Editor > Emmet, Copyright and Copyright > Formatting in IntelliJ IDEA and Editor > Duplicates in DataGrip (orig-idea/settings-emmet-0278,
// settings-copyright-0278 and settings-copyright-formatting-0278, page at 265; orig-dg/settings-duplicates-0278, page at 259).
// Emmet's choice is Code OSS's emmet.triggerExpansionOnTab: Tab expands with Tab, as the originals do by default; Enter leaves the
// abbreviation to the completion list, where Enter accepts it. Space and Custom… have nothing behind them in Code OSS.
export function emmetRows(): MiscRow[] {
	// The name is 9 px wider in Rocketbrain's font than in the original, so the choice starts 9 px later.
	return [{ kind: 'combo', text: 'Expand abbreviation with', top: 3, value: 'Tab', at: 148, width: 103, nameLeft: 0,
		setting: { key: 'emmet.triggerExpansionOnTab', choices: ['Space', 'Tab', 'Enter', 'Custom…'], unavailable: ['Space', 'Custom…'],
			read: value => value === false ? 'Enter' : 'Tab', write: choice => choice === 'Tab' } }];
}
// Editor > Emmet > CSS, HTML and JSX in IntelliJ IDEA (orig-idea/settings-emmet-{css,html,jsx}-0280, page at 265).
// Each "Enable … Emmet" box is the languages being absent from Code OSS's emmet.excludeLanguages, which both Emmet's Tab expansion and
// its completions check; clearing a box adds them and ticking it takes them out again. The BEM separators are emmet.preferences
// properties, and Comment tags and BEM are the c and bem filters of the HTML profile in emmet.syntaxProfiles, the default filters Code
// OSS's Emmet applies. The other options have nothing behind them in Code OSS and keep the originals' first values, disabled.
const emmetLanguages = (members: string[]): MiscSetting => ({ key: 'emmet.excludeLanguages',
	test: value => !(Array.isArray(value) ? value : []).some(item => members.includes(item)),
	change: (value, checked) => {
		const list: unknown[] = Array.isArray(value) ? value : [];
		return checked ? list.filter(item => !members.includes(item as string)) : [...list, ...members.filter(item => !list.includes(item))];
	} });
// An HTML profile written as a name stands for its settings: "xhtml" closes empty tags as XHTML does and any other name changes nothing.
const htmlProfile = (value: unknown): Record<string, unknown> => {
	const profile = (value && typeof value === 'object' ? value as Record<string, unknown> : {}).html;
	if (profile && typeof profile === 'object') return { ...profile as Record<string, unknown> };
	return profile === 'xhtml' ? { self_closing_tag: 'xhtml' } : {};
};
const htmlFilters = (value: unknown): string[] => {
	const filters = htmlProfile(value).filters;
	return typeof filters === 'string' ? filters.split(',').map(item => item.trim()).filter(Boolean) : [];
};
const emmetFilter = (name: string): MiscSetting => ({ key: 'emmet.syntaxProfiles',
	test: value => htmlFilters(value).includes(name),
	change: (value, checked) => {
		const filters = htmlFilters(value).filter(item => item !== name);
		if (checked) filters.push(name);
		const profile = htmlProfile(value);
		if (filters.length) profile.filters = filters.join(','); else delete profile.filters;
		const profiles = { ...(value && typeof value === 'object' ? value as Record<string, unknown> : {}) };
		if (Object.keys(profile).length) profiles.html = profile; else delete profiles.html;
		return profiles;
	} });
// A separator equal to Emmet's own default leaves the property out, so typing the default back leaves nothing to apply.
const bemSeparator = (prop: string, fallback: string) => ({ key: 'emmet.preferences',
	read: (value: unknown) => {
		const own = (value && typeof value === 'object' ? value as Record<string, unknown> : {})[prop];
		return typeof own === 'string' ? own : fallback;
	},
	write: (text: string, current: unknown) => {
		const next = { ...(current && typeof current === 'object' ? current as Record<string, unknown> : {}) };
		if (text === fallback) delete next[prop]; else next[prop] = text;
		return next;
	} });
export function emmetHtmlRows(): MiscRow[] {
	return [
		{ kind: 'box', text: 'Enable XML/HTML Emmet', top: -4, left: -4, checked: true, setting: emmetLanguages(['html', 'xml', 'xsl']) },
		{ kind: 'box', text: 'Enable abbreviation preview', top: 25, left: -4, checked: false },
		{ kind: 'box', text: 'Enable automatic URL recognition while wrapping text with <a> tag', top: 54, left: -4, checked: true },
		{ kind: 'box', text: 'Add edit point at the end of template', top: 83, left: -4, checked: false },
		{ kind: 'heading', text: 'BEM', top: 136, left: 0, width: 611 },
		// The names are 10 px wider in Rocketbrain's font than in the original, so the fields start 10 px later (the original's at 210).
		{ kind: 'field', text: 'Element separator in class names:', top: 162, at: 220, width: 72, value: '__', nameLeft: 24, nameDy: 8,
			setting: bemSeparator('bem.elementSeparator', '__') },
		{ kind: 'field', text: 'Modifier separator in class names:', top: 202, at: 220, width: 72, value: '_', nameLeft: 24, nameDy: 8,
			setting: bemSeparator('bem.modifierSeparator', '_') },
		{ kind: 'field', text: 'Short element prefix:', top: 242, at: 220, width: 72, value: '-', nameLeft: 24, nameDy: 8 },
		{ kind: 'heading', text: 'Filters enabled by default', top: 305, left: 0, width: 611 },
		{ kind: 'box', text: 'XSL tuning', top: 330, left: 20, checked: false },
		{ kind: 'box', text: 'Comment tags', top: 359, left: 20, checked: false, setting: emmetFilter('c') },
		{ kind: 'box', text: 'Escape', top: 388, left: 20, checked: false },
		{ kind: 'box', text: 'Single line', top: 417, left: 20, checked: false },
		{ kind: 'box', text: 'BEM', top: 446, left: 20, checked: false, setting: emmetFilter('bem') },
		{ kind: 'box', text: 'Trim line markers', top: 475, left: 20, checked: false },
	];
}
// The bundled Emmet adds vendor prefixes from its own rules and reads no per-property list, so the table has no rows.
export function emmetCssRows(width: number): MiscRow[] {
	return [
		{ kind: 'box', text: 'Enable CSS Emmet', top: -4, left: -4, checked: true, setting: emmetLanguages(['css', 'scss', 'sass', 'less', 'stylus']) },
		{ kind: 'box', text: 'Enable fuzzy search among CSS abbreviations', top: 25, left: -4, checked: false },
		{ kind: 'box', text: "Enable expansion of unknown properties ('unknown' to 'unknown: ;')", top: 54, left: -4, checked: false },
		{ kind: 'box', text: 'Auto insert css vendor prefixes', top: 83, left: -4, checked: true },
		{ kind: 'table', top: 116, left: 0, width, height: 424, columns: ['Property', '-webkit', '-moz', '-ms', '-o', '-khtml'],
			widths: [99, 99, 99, 99, 100], rows: [], tools: ['Add', 'Remove'], empty: 'No per-property prefix list', emptyTop: 210 },
	];
}
export function emmetJsxRows(): MiscRow[] {
	return [{ kind: 'box', text: 'Enable JSX Emmet', top: -4, left: -4, checked: true, setting: emmetLanguages(['javascriptreact', 'typescriptreact']) }];
}
// Editor > TODO in both modes (orig-idea/settings-todo-0281 and orig-dg/settings-todo-0281, pages at 265 and 259 and the same inside;
// settings-todo-selected-0281 with a pattern selected). The box is rocketbrain.database.todoMultiline. The Patterns and Filters tables
// are Rocketbrain's TODO patterns and filters as staged: no row is selected at first, so only Add is enabled; selecting a row enables
// Remove and Edit, a double click or Edit opens the row, and a pattern's Case Sensitive box changes it in place.
export type TodoPattern = { id: string; pattern: string; icon: string; caseSensitive: boolean };
export type TodoFilter = { name: string; patterns: string[] };
export type TodoActions = { select: (kind: 'pattern' | 'filter', index: number) => void; open: (kind: 'pattern' | 'filter', index: number) => void;
	add: (kind: 'pattern' | 'filter') => void; remove: (kind: 'pattern' | 'filter') => void; caseSensitive: (index: number, checked: boolean) => void };
export function todoRows(state: { patterns: TodoPattern[]; filters: TodoFilter[] }, selected: { pattern: number; filter: number },
	act: TodoActions, width: number): MiscRow[] {
	const names = new Map(state.patterns.map(row => [row.id, row.pattern]));
	const live = (kind: 'pattern' | 'filter', count: number, room: boolean) => {
		const chosen = kind === 'pattern' ? selected.pattern : selected.filter, picked = chosen >= 0 && chosen < count;
		return { label: kind === 'pattern' ? 'Patterns' : 'Filters', select: (index: number) => act.select(kind, index), open: (index: number) => act.open(kind, index),
			tools: { Add: room ? () => act.add(kind) : undefined, Remove: picked ? () => act.remove(kind) : undefined, Edit: picked ? () => act.open(kind, chosen) : undefined } };
	};
	return [
		{ kind: 'box', text: 'Treat indented text on the following lines as part of the same TODO', top: -4, left: -4, checked: true,
			setting: { key: 'rocketbrain.database.todoMultiline' } },
		{ kind: 'text', text: 'Patterns:', top: 29, left: 0 },
		{ kind: 'table', top: 52, left: 0, width, height: 237, columns: ['Icon', 'Case Sensitive', 'Pattern'], widths: [37, 96],
			rows: state.patterns.map(row => [row.icon, row.pattern]), checks: state.patterns.map(row => row.caseSensitive), iconColumn: true, boxColumn: 1,
			rowHeight: 28, inset: 0, selected: selected.pattern, tools: ['Add', 'Remove', 'Edit'],
			live: { ...live('pattern', state.patterns.length, state.patterns.length < 64), check: act.caseSensitive } },
		{ kind: 'text', text: 'Filters:', top: 301, left: 0 },
		{ kind: 'table', top: 324, left: 0, width, height: 216, columns: ['Name', 'Patterns'], widths: [133],
			rows: state.filters.map(row => [row.name, row.patterns.map(id => names.get(id) ?? id).join(', ')]), inset: 0, selected: selected.filter,
			tools: ['Add', 'Remove', 'Edit'], empty: 'No filters yet', emptyTop: 425, live: live('filter', state.filters.length, state.filters.length < 32) },
	];
}
export function copyrightRows(width: number): MiscRow[] {
	return [
		{ kind: 'combo', text: 'Default project copyright:', top: 2, value: 'No copyright', at: 148, width: 463, nameLeft: 0 },
		{ kind: 'table', top: 46, left: 0, width, height: 467, split: 306, columns: ['Scope', 'Copyright'], rows: [], tools: ['Add', 'Remove', 'Up', 'Down'],
			empty: 'Nothing to show', emptyTop: 231 },
		{ kind: 'text', text: 'Select Scopes to add new scopes or modify existing ones', top: 523, left: 0, link: true, open: 'Appearance & Behavior > Scopes' },
	];
}
// The preview is Rocketbrain's own notice, drawn as a block comment with each line prefixed, as the first values set it.
export const copyrightPreview = ['/*', ' * Copyright (c) 2026. This is where a project\'s copyright notice goes; the options above', ' * set the comment it is written in and the lines around it.', ' */'];
export function copyrightFormattingRows(): MiscRow[] {
	return [
		{ kind: 'heading', text: 'Comment Type', top: 2, left: 0, width: 230 },
		{ kind: 'radio', text: 'Use block comment', top: 27, left: 20, checked: true },
		{ kind: 'box', text: 'Prefix each line', top: 56, left: 44, checked: true },
		{ kind: 'radio', text: 'Use line comment', top: 85, left: 20, checked: false },
		{ kind: 'heading', text: 'Relative Location', top: 138, left: 0, width: 230 },
		{ kind: 'radio', text: 'Before other comments', top: 163, left: 20, checked: true },
		{ kind: 'radio', text: 'After other comments', top: 192, left: 20, checked: false },
		// The field names end 3 px before their fields, as in the original; they start a few px earlier because Rocketbrain's font is wider.
		{ kind: 'heading', text: 'Borders', top: 2, left: 290, width: 321 },
		{ kind: 'box', text: 'Separator before', top: 32, left: 310, checked: false },
		{ kind: 'field', text: 'Length:', top: 28, at: 486, width: 72, value: '80', nameLeft: 438, nameDy: 8, aria: 'Separator before length' },
		{ kind: 'box', text: 'Separator after', top: 72, left: 310, checked: false },
		{ kind: 'field', text: 'Length:', top: 68, at: 486, width: 72, value: '80', nameLeft: 438, nameDy: 8, aria: 'Separator after length' },
		{ kind: 'field', text: 'Separator:', top: 108, at: 371, width: 50, value: '', nameLeft: 309, nameDy: 8 },
		{ kind: 'box', text: 'Box', top: 147, left: 310, checked: false },
		{ kind: 'box', text: 'Add blank line before', top: 176, left: 310, checked: false },
		{ kind: 'box', text: 'Add blank line after', top: 205, left: 310, checked: true },
		{ kind: 'code', top: 236, left: -2, width: 615, height: 306, lines: copyrightPreview },
	];
}
export function duplicatesRows(): MiscRow[] {
	return [
		{ kind: 'table', top: 0, left: 0, width: 129, height: 540, columns: [], tools: [], rows: [['XML'], ['HTML'], ['XHTML']],
			checks: [false, false, false], rowHeight: 26, inset: 2, selected: 0 },
		{ kind: 'text', text: 'Detect duplicates with different:', top: 8, left: 137 },
		{ kind: 'box', text: 'Tag or attribute names', top: 29, left: 157, checked: false },
		{ kind: 'box', text: 'Attribute values', top: 58, left: 157, checked: false },
		{ kind: 'box', text: 'Texts', top: 87, left: 157, checked: false },
	];
}

// Editor > Natural Languages > Grammar and Style and Editor > Language Injections in both originals (orig-{idea,dg}/settings-grammar-style-0278
// for Scope, settings-grammar-style-{rules,exceptions}-0279, settings-grammar-style-scrolled-0280 and settings-language-injections-0278; the
// page is at 265 in IntelliJ IDEA and 259 in DataGrip, with the same rows inside). Rocketbrain has no grammar checker, so the three tabs show
// the originals' first values, disabled.
const grammarFileTypes = (java: boolean) => java
	? ['.ignore (IgnoreLang)', 'HTML', 'JSON', 'Java', 'JavaScript', 'Kotlin', 'Markdown', 'Plain text', 'Properties', 'TOML', 'XML', 'YAML']
	: ['.ignore (IgnoreLang)', 'HTML', 'JSON', 'Markdown', 'Plain text', 'SQL', 'XML', 'YAML'];
// The rule groups for English, each on, off or partly on, as the originals open them.
const grammarRuleGroups: [string, 'on' | 'off' | 'mixed'][] = [['British English phrases', 'on'], ['Capitalization', 'off'], ['Collocations', 'mixed'],
	['Commonly Confused Words', 'on'], ['Compounding', 'on'], ['Grammar', 'mixed'], ['Miscellaneous', 'mixed'], ['Nonstandard Phrases', 'mixed'],
	['Orthographic errors', 'on'], ['Possible Typo', 'mixed'], ['Proper Nouns', 'mixed'], ['Punctuation', 'mixed'], ['Semantics', 'mixed'], ['Style', 'mixed'],
	['Upper/Lowercase', 'mixed']];
export function grammarStyleRows(java: boolean, tab: string, select: (name: string) => void, width: number): MiscRow[] {
	const tabs: MiscRow = { kind: 'tabs', top: 0, left: 0, width, selected: tab, select,
		tabs: [{ name: 'Scope', left: 4 }, { name: 'Rules', left: 63 }, { name: 'Exceptions', left: 117 }] };
	if (tab === 'Rules') return [tabs,
		{ kind: 'comment', text: 'Pick the kind of text and its language; each kind of text keeps rules of its own.', top: 54, left: 3, width: width - 6 },
		{ kind: 'combo', text: 'Domain:', top: 78, value: 'Other', at: 62, width: 179, nameLeft: 3 },
		{ kind: 'combo', text: 'Language:', top: 78, value: 'English (USA)', at: 322, width: 125, nameLeft: 254 },
		{ kind: 'field', text: '', aria: 'Search rules', placeholder: 'Search rules', top: 123, at: 5, width: width - 10, search: true },
		{ kind: 'table', top: 171, left: 3, width: width - 6, height: 363, columns: [], tools: [], rows: grammarRuleGroups.map(([name]) => [name]),
			checks: grammarRuleGroups.map(([, state]) => state === 'on'), mixed: grammarRuleGroups.map(([, state]) => state === 'mixed'),
			twisty: true, bold: true, inset: 5, divider: java ? 263 : 266 },
		{ kind: 'note', text: 'A group\'s box turns all of its rules on or off. Select a rule to read what it checks.', top: 202, left: java ? 293 : 296, width: 300, lines: 2 },
	];
	if (tab === 'Exceptions') return [tabs,
		{ kind: 'table', top: 48, left: 0, width, height: 250, columns: [], tools: ['Remove'], rows: [],
			empty: 'No exceptions yet.\nAn exception comes from the quick fixes of a grammar warning.', emptyTop: 133 },
	];
	const types = grammarFileTypes(java);
	return [tabs,
		{ kind: 'text', text: 'File types:', top: 50, left: 0 },
		{ kind: 'table', top: 68, left: 0, width: 180, height: 230, columns: [], tools: [], rows: types.map(name => [name]), checks: types.map(() => true),
			rowHeight: 26, inset: 5, scroll: true },
		{ kind: 'text', text: 'Check in:', top: 50, left: 230 },
		{ kind: 'box', text: 'String literals', top: 69, left: 250, checked: false },
		{ kind: 'box', text: 'Comments', top: 101, left: 250, checked: true },
		{ kind: 'box', text: 'Documentation', top: 133, left: 250, checked: true },
		{ kind: 'box', text: 'Commit messages', top: 165, left: 250, checked: true },
	];
}
// Language Injections lists the TextMate grammars built into Rocketbrain that put one language inside another (math in Markdown,
// documentation comments in JavaScript and TypeScript): the host language and the grammar, the language it brings, read-only.
type InjectionGrammarSource = { scopeName?: string; language?: string; injectTo?: string[]; embeddedLanguages?: Record<string, string> };
export type InjectionGrammar = { name: string; language: string };
export const injectionGrammars = (extensions: readonly { isBuiltin?: boolean; identifier: { value: string }; contributes?: { grammars?: unknown[] } }[]):
	InjectionGrammar[] => {
	const grammars = extensions.filter(extension => extension.isBuiltin && !/^rocketbrain-local\./i.test(extension.identifier.value))
		.flatMap(extension => (extension.contributes?.grammars ?? []) as InjectionGrammarSource[]);
	const languageOf = new Map(grammars.flatMap(grammar => grammar.scopeName && grammar.language ? [[grammar.scopeName, grammar.language] as const] : []));
	return grammars.flatMap(grammar => {
		if (!grammar.scopeName || !grammar.injectTo?.length) return [];
		const hosts = [...new Set(grammar.injectTo.map(scope => languageOf.get(scope) ?? scope))].join(', ');
		const brought = [...new Set(Object.values(grammar.embeddedLanguages ?? {}))].join(', ');
		return [{ name: `${hosts}: ${grammar.scopeName}`, language: brought || grammar.language || '—' }];
	}).sort((a, b) => a.name.localeCompare(b.name));
};
export function languageInjectionRows(injections: InjectionGrammar[], width: number): MiscRow[] {
	return [
		{ kind: 'table', top: 2, left: 0, width, height: 521, columns: ['', 'Name', 'Language', 'Scope'], widths: [29, 75, 214, 73], checkColumn: true,
			rows: injections.map(item => [item.name, item.language, 'Built-in']), checks: injections.map(() => true), rowHeight: 28, inset: 0, scroll: true,
			tools: ['Add', 'Remove', 'Edit', 'Duplicate', 'Enable Selected Injections', 'Disable Selected Injections', 'Move to Project Scope', 'Import', 'Export'] },
		{ kind: 'note', text: `${injections.length} ${injections.length === 1 ? 'injection' : 'injections'}, all built in`, top: 523, left: 0, width, end: true },
	];
}
// END ROCKETBRAIN SYSTEM SETTINGS PAGES
