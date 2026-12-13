import type { MiscRow } from './rocketbrainDatabaseMiscPages.js';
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
// END ROCKETBRAIN SYSTEM SETTINGS PAGES
