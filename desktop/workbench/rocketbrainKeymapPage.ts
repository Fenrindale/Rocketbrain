import { addDisposableListener, onDidRegisterWindow } from '../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../base/browser/keyboardEvent.js';
import { mainWindow } from '../../base/browser/window.js';
import { VSBuffer } from '../../base/common/buffer.js';
import { Event as CodeEvent } from '../../base/common/event.js';
import { parse as parseKeymapText } from '../../base/common/json.js';
import type { ParseError } from '../../base/common/json.js';
import { setProperty as setKeymapProperty } from '../../base/common/jsonEdit.js';
import { Disposable } from '../../base/common/lifecycle.js';
import { ICodeEditorService } from '../../editor/browser/services/codeEditorService.js';
import { MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { ConfigurationTarget, IConfigurationService } from '../../platform/configuration/common/configuration.js';
import { ContextKeyExpr, ContextKeyExprType } from '../../platform/contextkey/common/contextkey.js';
import { IFileService } from '../../platform/files/common/files.js';
import { IKeybindingService } from '../../platform/keybinding/common/keybinding.js';
import { KeybindingResolver } from '../../platform/keybinding/common/keybindingResolver.js';
import { ResolvedKeybindingItem } from '../../platform/keybinding/common/resolvedKeybindingItem.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import { ITextFileService } from '../services/textfile/common/textfiles.js';
import { IUserDataProfileService } from '../services/userDataProfile/common/userDataProfile.js';
import { createGitTree, gitChoice, gitDialog, gitPart, showGitAsk, showGitConfirm } from './rocketbrainGitDialogs.js';
import type { GitDialogHost, GitTreeRow } from './rocketbrainGitDialogs.js';
import { savedMacroPrefix } from './rocketbrainMacros.js';
import { mainMenuAction, mainMenuSpecUnavailablePrefix } from './rocketbrainTitlebarMenu.js';
import type { RecordedMenuEntry } from './rocketbrainToolWindowLayouts.js';

// BEGIN ROCKETBRAIN KEYMAP PAGE
// Settings > Keymap: the keymaps, the tree of the actions with their shortcuts, and the windows that ask for a shortcut. A keymap is a
// name and the text of keybindings.json; the one in use is that file. Notes of the original: docs/desktop-05520-keymap.md

// ----- What the settings hold
export const keymapsKey = 'rocketbrain.desktop.keymaps', keymapKey = 'rocketbrain.desktop.keymap';
export const keymapAbbreviationsKey = 'rocketbrain.desktop.abbreviations';
export const keymapUsual = 'Windows', keymapNoText = '// Shortcuts of a keymap of one\'s own, on top of those that Rocketbrain has\n[\n]\n';
export interface KeymapEntry { key?: string; command?: string; when?: string; args?: unknown }
export interface KeymapMouse { mouse: string; command: string; args?: unknown }
export interface OwnKeymap { name: string; text: string; mouse: KeymapMouse[] }
export interface Keymaps { current: string; own: OwnKeymap[]; abbreviations: Record<string, string[]> }
const keymapLimits = { keymaps: 64, name: 80, text: 1024 * 1024, mouse: 256, abbreviations: 512 };
const keymapObject = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const keymapNamed = (value: unknown): string => typeof value === 'string' && !/[\x00-\x1f]/.test(value) ? value.trim().slice(0, keymapLimits.name) : '';
const keymapMousePattern = /^(?:ctrl\+)?(?:alt\+)?(?:shift\+)?(?:(?:middle|right|back|forward)?(?:double)?click|wheel(?:up|down))$/;
/** The first name of this kind that no keymap has. */
export function freeKeymapName(name: string, own: readonly OwnKeymap[]): string {
	const taken = new Set([keymapUsual, ...own.map(item => item.name)].map(item => item.toLowerCase()));
	for (let count = 0; ; count++) { const next = count ? `${name} (${count})` : name; if (!taken.has(next.toLowerCase())) return next; }
}
export function readKeymapMouse(value: unknown): KeymapMouse[] {
	return (Array.isArray(value) ? value : []).map(keymapObject).filter(item => typeof item.mouse === 'string' && keymapMousePattern.test(item.mouse) && typeof item.command === 'string' && item.command)
		.slice(0, keymapLimits.mouse).map(item => ({ mouse: item.mouse as string, command: item.command as string, ...item.args !== undefined ? { args: item.args } : {} }));
}
export function readKeymapAbbreviations(value: unknown): Record<string, string[]> {
	const rows: Record<string, string[]> = {};
	for (const [id, list] of Object.entries(keymapObject(value)).slice(0, keymapLimits.abbreviations)) {
		const words = [...new Set((Array.isArray(list) ? list : []).map(keymapNamed).filter(Boolean))]; if (words.length && id !== '__proto__') rows[id] = words;
	}
	return rows;
}
/** The keymaps of the settings, with the file for the one in use. */
export function readKeymaps(keymaps: unknown, current: unknown, abbreviations: unknown, file: { text: string; count: number }): Keymaps {
	const own: OwnKeymap[] = [];
	for (const item of (Array.isArray(keymaps) ? keymaps : []).map(keymapObject)) {
		const name = keymapNamed(item.name), text = item.keybindings; if (!name || own.length >= keymapLimits.keymaps || freeKeymapName(name, own) !== name) continue;
		own.push({ name, text: typeof text === 'string' && text.length <= keymapLimits.text ? text : keymapNoText, mouse: readKeymapMouse(item.mouse) });
	}
	let now = own.find(item => item.name === current);
	// Shortcuts that came into the file by hand, or before there was a list, are a keymap of one's own.
	if (!now && file.count) own.push(now = { name: freeKeymapName(`${keymapUsual} copy`, own), text: '', mouse: [] });
	if (now) now.text = file.text || keymapNoText;
	return { current: now?.name ?? keymapUsual, own, abbreviations: readKeymapAbbreviations(abbreviations) };
}
/** What the settings keep: the text of the keymap in use is in the file alone. */
export function writeKeymaps(state: Keymaps): [string, unknown][] {
	const own = state.own.map(({ name, text, mouse }) => ({ name, ...name !== state.current ? { keybindings: text } : {}, ...mouse.length ? { mouse } : {} }));
	return [[keymapsKey, own.length ? own : undefined], [keymapKey, state.current === keymapUsual ? undefined : state.current], [keymapAbbreviationsKey, Object.keys(state.abbreviations).length ? state.abbreviations : undefined]];
}

// ----- What Code OSS knows about shortcuts (keymapCode, at the end of this file)
/** One shortcut of a command. key is how keybindings.json writes it, strokes how it is shown, entry its place in the list of the keymap. */
export interface KeymapBinding { command: string; args: string; key: string; strokes: string[][]; when?: string; entry?: number }
export interface KeymapStroke { key: string; signs: string[] }
export interface KeymapCommand { id: string; title?: string; about?: string; source?: string }
export interface KeymapCode {
	/** The entries of the list. Throws when the text is none. */
	parse(text: string): KeymapEntry[];
	/** The text with a new entry at the end (-1), or without the one at the place. Everything else in it stays as it is. */
	edit(text: string, place: number, value?: KeymapEntry): string;
	/** Every shortcut there is with these entries. */
	bind(entries: readonly KeymapEntry[]): KeymapBinding[];
	/** The keys of the event; undefined while only Ctrl, Alt or Shift is down. */
	stroke(event: KeyboardEvent): KeymapStroke | undefined;
	/** The keys of an entry in the words of KeymapBinding.key. */
	keyOf(text: string): string | undefined;
	commands(): KeymapCommand[];
}
export const keymapArgs = (args: unknown): string => args === undefined ? '' : JSON.stringify(args) ?? '';
export const keymapText = (strokes: readonly (readonly string[])[]): string => strokes.map(signs => signs.join('+')).join(', ');
const keymapMouseNames: Record<string, string> = { click: 'Click', doubleclick: 'Double-Click', middleclick: 'Middle-Click', middledoubleclick: 'Middle-Double-Click', rightclick: 'Right-Click', rightdoubleclick: 'Right-Double-Click',
	backclick: 'Back-Click', backdoubleclick: 'Back-Double-Click', forwardclick: 'Forward-Click', forwarddoubleclick: 'Forward-Double-Click', wheelup: 'Wheel Up', wheeldown: 'Wheel Down' };
export const keymapMouseSigns = (mouse: string): string[] => mouse.split('+').map(part => keymapMouseNames[part] ?? part[0].toUpperCase() + part.slice(1));
/** The mouse shortcut of an event. */
export function keymapMouseOf(event: { type: string; button?: number; detail?: number; deltaY?: number; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): string | undefined {
	const what = event.type === 'wheel' ? event.deltaY ? `wheel${event.deltaY < 0 ? 'up' : 'down'}` : undefined : `${['', 'middle', 'right', 'back', 'forward'][event.button ?? 0] ?? ''}${(event.detail ?? 1) % 2 === 0 && event.detail ? 'double' : ''}click`;
	return what && `${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${what}`;
}
// The clicks that the editor knows by itself (desktop/editor-clicks.cjs), and with runs those that it asks a command for, which chooses as the key of the same action does.
const keymapClicks: readonly { mouse: string; command: string; mode?: 'java' | 'database'; runs?: string }[] = [{ mouse: 'ctrl+click', command: 'rocketbrain.goToDeclarationOrUsages' }, { mouse: 'middleclick', command: 'rocketbrain.goToDeclarationOrUsages' },
	{ mouse: 'ctrl+shift+click', command: 'editor.action.goToTypeDefinition' }, { mouse: 'ctrl+alt+click', command: 'rocketbrain.java.goToImplementation', mode: 'java' },
	...(['java', 'database'] as const).map(mode => ({ mouse: 'alt+middleclick', command: mode === 'java' ? 'rocketbrain.editor.quickDocumentation' : 'rocketbrain.desktop.editorSourceDocumentation', mode, runs: 'rocketbrain.desktop.clickDocumentation' }))];
/** The mouse shortcuts of a keymap: those of the editor that it does not take away, and its own. */
export function keymapMouseRows(own: readonly KeymapMouse[], mode: 'java' | 'database'): (KeymapMouse & { isOwn: boolean })[] {
	const gone = new Set(own.filter(item => item.command.startsWith('-')).map(item => `${item.mouse} ${item.command.slice(1)}`));
	return [...keymapClicks.filter(item => (!item.mode || item.mode === mode) && !gone.has(`${item.mouse} ${item.command}`)).map(({ mouse, command }) => ({ mouse, command, isOwn: false })),
		...own.filter(item => !item.command.startsWith('-')).map(item => ({ ...item, isOwn: true }))];
}

// ----- The actions and the folders they stand in
export interface KeymapAction { id: string; command: string; args: string; label: string; about: string }
export interface KeymapFolder { name: string; folders: KeymapFolder[]; actions: KeymapAction[] }
export const keymapActionId = (command: string, args: string): string => args ? `${command} ${args}` : command;
const isOfAction = (item: { command: string; args: string }, action: { command: string; args: string }) => item.command === action.command && item.args === action.args;
export const keymapCategories = ['Editor Actions', 'Main Menu', 'Tool Windows', 'External Tools', 'Version Control Systems', 'External Build Systems', 'Debugger Actions', 'Macros', 'Intentions', 'Quick Lists', 'Plugins', 'Other'];
export function keymapCategory(command: string): string {
	if (/^(quickfix|editor\.action\.quickfix|rocketbrain\.java\.intention)/i.test(command)) return 'Intentions';
	if (/^(editor\.debug|workbench\.action\.debug|debug\.|rocketbrain\.debug)/i.test(command)) return 'Debugger Actions';
	if (/^(editor\.|type$|delete(Left|Right|All|Inside|Word)|cursor|select)/i.test(command) || keymapNames[command] && !command.startsWith('list.')) return 'Editor Actions';
	if (/^externalTool\./.test(command)) return 'External Tools';
	if (/^(git\.|scm\.|workbench\.view\.scm|rocketbrain\.(git|vcs)\.)/i.test(command)) return 'Version Control Systems';
	if (/^(workbench\.view\.|workbench\.action\.(toggle.*View|focus.*View)|rocketbrain\.desktop\.(focus|toggle.*Tool))/i.test(command)) return 'Tool Windows';
	if (/^(workbench\.action\.(files|open|close|save|quickOpen|showCommands|navigate|goto|terminal)|rocketbrain\.desktop\.(open|settings))/i.test(command)) return 'Main Menu';
	if (/^(workbench\.action\.tasks|task\.|rocketbrain\.(maven|gradle|build))/i.test(command)) return 'External Build Systems';
	if (/macro/i.test(command)) return 'Macros';
	if (/quicklist/i.test(command)) return 'Quick Lists';
	if (/^(rocketbrain\.|extension\.)/i.test(command)) return 'Plugins';
	return 'Other';
}
/** Commands of Code OSS that have no name of their own there. */
const keymapNames: Record<string, string> = { cursorUp: 'Up', cursorDown: 'Down', cursorLeft: 'Left', cursorRight: 'Right', cursorUpSelect: 'Up with Selection', cursorDownSelect: 'Down with Selection', cursorLeftSelect: 'Left with Selection', cursorRightSelect: 'Right with Selection',
	cursorHome: 'Move Caret to Line Start', cursorEnd: 'Move Caret to Line End', cursorHomeSelect: 'Move Caret to Line Start with Selection', cursorEndSelect: 'Move Caret to Line End with Selection', cursorTop: 'Move Caret to Text Start', cursorBottom: 'Move Caret to Text End',
	cursorTopSelect: 'Move Caret to Text Start with Selection', cursorBottomSelect: 'Move Caret to Text End with Selection', cursorPageUp: 'Page Up', cursorPageDown: 'Page Down', cursorPageUpSelect: 'Page Up with Selection', cursorPageDownSelect: 'Page Down with Selection',
	cursorWordLeft: 'Move Caret to Previous Word', cursorWordStartLeft: 'Move Caret to Start of Previous Word', cursorWordEndRight: 'Move Caret to Next Word', cursorWordLeftSelect: 'Move Caret to Previous Word with Selection', cursorWordEndRightSelect: 'Move Caret to Next Word with Selection',
	deleteLeft: 'Backspace', deleteRight: 'Delete', deleteWordLeft: 'Delete to Word Start', deleteWordRight: 'Delete to Word End', deleteAllLeft: 'Delete to Line Start', deleteAllRight: 'Delete to Line End', deleteInsideWord: 'Delete Word', tab: 'Tab', outdent: 'Unindent Line or Selection',
	undo: 'Undo', redo: 'Redo', cancelSelection: 'Remove Selection', removeSecondaryCursors: 'Remove Secondary Carets', acceptSelectedSuggestion: 'Choose Lookup Item', acceptAlternativeSelectedSuggestion: 'Choose Lookup Item Replace', selectNextSuggestion: 'Next Lookup Item',
	selectPrevSuggestion: 'Previous Lookup Item', hideSuggestWidget: 'Close Lookup', jumpToNextSnippetPlaceholder: 'Next Template Variable', jumpToPrevSnippetPlaceholder: 'Previous Template Variable', leaveSnippet: 'Leave Template', closeFindWidget: 'Close Find Bar',
	closeParameterHints: 'Close Parameter Info', acceptRenameInput: 'Finish In-place Rename', cancelRenameInput: 'Cancel In-place Rename', 'list.focusUp': 'Up in a List or Tree', 'list.focusDown': 'Down in a List or Tree', 'list.select': 'Open the Chosen Row', 'list.expand': 'Expand Tree Node',
	'list.collapse': 'Collapse Tree Node', 'list.focusFirst': 'First Row', 'list.focusLast': 'Last Row', 'list.focusPageUp': 'Page Up in a List or Tree', 'list.focusPageDown': 'Page Down in a List or Tree', 'list.selectAll': 'Select All Rows', 'list.clear': 'Clear the Chosen Rows' };
const keymapDatabasePlugin = 'Database Tools and SQL';
/** The folder of a command that no menu has. */
function keymapPlace(command: string, source: string | undefined): string[] {
	const category = keymapCategory(command);
	if (/^rocketbrain\.(db|dbFiles|database|databases|sql|results|connections|query|mysql|data)[.A-Z]/.test(command)) return ['Plugins', keymapDatabasePlugin];
	if (category === 'Plugins' && /^rocketbrain\.desktop\./.test(command)) return ['Other'];
	if (category === 'Plugins') return ['Plugins', /^rocketbrain\./.test(command) ? 'Java' : source ?? 'Other'];
	return source && category === 'Other' ? ['Plugins', source] : [category];
}
export interface KeymapSource {
	commands: readonly KeymapCommand[]; bindings: readonly KeymapBinding[]; quickLists: readonly { command: string; name: string }[];
	/** The rows of the main menu with the menus above them. */
	menu: readonly { label: string; group: string; command: string }[];
}
export function keymapFolders(source: KeymapSource): KeymapFolder[] {
	const folder = (name: string): KeymapFolder => ({ name, folders: [], actions: [] }), roots = keymapCategories.map(folder), known = new Map(source.commands.map(item => [item.id, item])), made = new Map<string, KeymapAction>(), quick = new Map(source.quickLists.map(item => [item.command, item.name]));
	const action = (command: string, args: string, label?: string): KeymapAction => {
		const id = keymapActionId(command, args), old = made.get(id); if (old) return old;
		const item = known.get(command), name = quick.get(command) || item?.title || keymapNames[command] || command;
		// The same command with something else to work on is another action.
		const next = { id, command, args, label: label || (args ? `${name} ${args.length > 40 ? `${args.slice(0, 40)}…` : args}` : name), about: item?.about ?? '' }; made.set(id, next); return next;
	};
	const put = (path: readonly string[], item: KeymapAction) => {
		let at = roots.find(root => root.name === path[0])!;
		for (const name of path.slice(1)) { let next = at.folders.find(other => other.name === name); if (!next) at.folders.push(next = folder(name)); at = next; }
		if (!at.actions.includes(item)) at.actions.push(item);
	};
	const shown = new Set<string>();
	for (const row of source.menu) {
		const path = row.group.split(' | ').filter(Boolean); if (!row.command || row.command.startsWith(mainMenuSpecUnavailablePrefix) || path.includes('Recent Projects')) continue;
		const target = mainMenuAction(row.command), args = keymapArgs(target.args), isTool = target.command.startsWith('externalTool.'), item = action(target.command, args, row.label);
		shown.add(item.id); put(isTool ? ['External Tools', path.at(-1)!] : ['Main Menu', ...path], item);
		if (path.at(-1) === 'Tool Windows') put(['Tool Windows'], item);
	}
	const rest = (command: string, args: string) => {
		if (shown.has(keymapActionId(command, args))) return; shown.add(keymapActionId(command, args));
		put(quick.has(command) ? ['Quick Lists'] : command.startsWith(savedMacroPrefix) ? ['Macros'] : keymapPlace(command, known.get(command)?.source), action(command, args));
	};
	for (const item of source.bindings) rest(item.command, item.args);
	for (const item of source.quickLists) rest(item.command, '');
	for (const item of source.commands) if (item.title || keymapNames[item.id]) rest(item.id, '');
	const sort = (item: KeymapFolder) => { item.folders.sort((a, b) => a.name.localeCompare(b.name)); item.actions.sort((a, b) => a.label.localeCompare(b.label)); item.folders.forEach(sort); };
	for (const root of roots) if (root.name !== 'Main Menu') sort(root);
	return roots;
}
/** Whether a shortcut with this condition can work in the mode: the other mode and other keyboards have keys of their own. */
export function keymapHere(when: string | undefined, mode: 'java' | 'database'): boolean {
	const other = mode === 'java' ? 'datagrip' : 'intellij', own = mode === 'java' ? 'intellij' : 'datagrip';
	return !when || when.split(' || ').some(part => !new RegExp(`rocketbrain\\.workspaceMode (?:== '?${other}'?|!= '?${own}'?)(?: |$)`).test(part) && !/(?:^|&& )!rocketbrain\.keyboardProfile\.enabled\b/.test(part));
}

// ----- Changes of a keymap
const keymapSame = (a: string, b: string) => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
const keymapOwnRows = (entries: readonly KeymapEntry[], action: { command: string; args: string }, isGone?: boolean) => entries.map((entry, index) => ({ entry, index })).filter(({ entry }) =>
	isGone !== true && entry.command === action.command && keymapArgs(entry.args) === action.args || isGone !== false && entry.command === `-${action.command}`);
const withoutEntries = (code: KeymapCode, text: string, places: Iterable<number>) => [...new Set(places)].sort((a, b) => b - a).reduce((now, place) => code.edit(now, place), text);
/** The keymap with one more shortcut of the action. It works wherever the action has shortcuts from the start. */
export function keymapWith(code: KeymapCode, text: string, action: { command: string; args: string }, key: string): string {
	const entries = code.parse(text), has = (list: readonly KeymapEntry[]) => code.bind(list).some(item => isOfAction(item, action) && item.key === key);
	if (has(entries)) return text;
	// One that was taken away comes back when it is no longer taken away.
	const gone = keymapOwnRows(entries, action, true).filter(({ entry }) => entry.key !== undefined && code.keyOf(entry.key) === key).map(item => item.index);
	if (gone.length) { const next = withoutEntries(code, text, gone); if (has(code.parse(next))) return next; text = next; }
	const places = new Set(code.bind([]).filter(item => isOfAction(item, action)).map(item => item.when ?? '')), when = places.has('') ? '' : [...places].join(' || ');
	return code.edit(text, -1, { key, command: action.command, ...when ? { when } : {}, ...action.args ? { args: JSON.parse(action.args) } : {} });
}
export function keymapWithout(code: KeymapCode, text: string, action: { command: string; args: string }, key: string): string {
	const rows = code.bind(code.parse(text)).filter(item => isOfAction(item, action) && item.key === key), next = withoutEntries(code, text, rows.flatMap(item => item.entry ?? []));
	return [...new Set(rows.filter(item => item.entry === undefined).map(item => item.when ?? ''))].reduce((now, when) => code.edit(now, -1, { key, command: `-${action.command}`, ...when ? { when } : {} }), next);
}
export const keymapReset = (code: KeymapCode, text: string, action: { command: string; args: string }): string => withoutEntries(code, text, keymapOwnRows(code.parse(text), action).map(item => item.index));

/** The keymaps while Settings is open: what is staged, and what the file and the settings hold. */
export interface KeymapHost {
	mode(): 'java' | 'database'; run<T>(command: string, ...args: unknown[]): Promise<T>;
	configuration: Pick<IConfigurationService, 'inspect' | 'updateValue'>;
	menu(): KeymapSource['menu']; quickLists(): KeymapSource['quickLists']; dialogs(): GitDialogHost;
}
export class KeymapStore {
	state: Keymaps = { current: keymapUsual, own: [], abbreviations: {} };
	private saved = ''; private file = ''; private tree: { name: string; roots: KeymapFolder[] } | undefined; private bound: { text: string; rows: KeymapBinding[]; byId: Map<string, KeymapBinding[]> } | undefined;
	code!: KeymapCode;
	constructor(private readonly host: KeymapHost) { }
	private readonly stored = (key: string) => this.host.configuration.inspect<unknown>(key)?.userValue;
	private readonly snapshot = () => JSON.stringify(this.state);
	async load(): Promise<void> { this.code = await this.host.run<KeymapCode>('_rocketbrain.keymap.code'); this.file = await this.host.run<string>('_rocketbrain.keymap.read') ?? ''; this.revert(); }
	revert(): void {
		this.state = structuredClone(readKeymaps(this.stored(keymapsKey), this.stored(keymapKey), this.stored(keymapAbbreviationsKey), { text: this.file, count: this.file.trim() ? this.code.parse(this.file).length : 0 })); this.saved = this.snapshot();
	}
	get isChanged(): boolean { return this.snapshot() !== this.saved; }
	get own(): OwnKeymap | undefined { return this.state.own.find(item => item.name === this.state.current); }
	get text(): string { return this.own?.text ?? keymapNoText; }
	get bindings(): KeymapBinding[] { return this.table().rows; }
	private table() {
		const { text } = this; if (this.bound?.text === text) return this.bound;
		const rows = this.code.bind(this.code.parse(text)).filter(item => keymapHere(item.when, this.host.mode())), byId = new Map<string, KeymapBinding[]>();
		// One row for a key that the action has in several places.
		for (const item of rows) { const id = keymapActionId(item.command, item.args), list = byId.get(id) ?? []; if (!list.length) byId.set(id, list); if (!list.some(other => other.key === item.key)) list.push(item); }
		return this.bound = { text, rows, byId };
	}
	keys(id: string): KeymapBinding[] { return this.table().byId.get(id) ?? []; }
	get mouse() { return keymapMouseRows(this.own?.mouse ?? [], this.host.mode()); }
	mouseOf(action: { command: string; args: string }): KeymapMouse[] { return this.mouse.filter(item => isOfAction({ command: item.command, args: keymapArgs(item.args) }, action)); }
	/** The ids of the actions that this keymap changes. */
	changedIds(): Set<string> {
		const own = this.own, ids = new Set<string>(), add = (command: string, args: unknown) => { if (!command.startsWith('-')) { ids.add(keymapActionId(command, keymapArgs(args))); return; } ids.add(command.slice(1)); for (const item of this.folderActions()) if (item.command === command.slice(1)) ids.add(item.id); };
		if (own) for (const item of [...this.code.parse(own.text), ...own.mouse]) if (typeof item.command === 'string') add(item.command, item.args);
		return ids;
	}
	folders(): KeymapFolder[] {
		// Another keymap may name a command that no menu and no other shortcut has.
		if (this.tree?.name === this.state.current) return this.tree.roots;
		return (this.tree = { name: this.state.current, roots: keymapFolders({ commands: this.code.commands(), bindings: this.code.bind(this.code.parse(this.text)).filter(item => keymapHere(item.when, this.host.mode())), menu: this.host.menu(), quickLists: this.host.quickLists() }) }).roots;
	}
	folderActions(): KeymapAction[] { const all: KeymapAction[] = [], walk = (item: KeymapFolder) => { all.push(...item.actions); item.folders.forEach(walk); }; this.folders().forEach(walk); return all; }
	/** The first place of an action in the tree, as "Main Menu | Edit". */
	placeOf(id: string): string {
		const walk = (item: KeymapFolder, path: string[]): string | undefined => item.actions.some(action => action.id === id) ? path.join(' | ') : item.folders.map(next => walk(next, [...path, next.name])).find(Boolean);
		return this.folders().map(root => walk(root, [root.name])).find(Boolean) ?? 'Other';
	}
	actionOf(id: string): KeymapAction | undefined { return this.folderActions().find(item => item.id === id); }
	/** The other actions that have these keys, or whose keys begin with them. */
	taken(key: string, id: string): KeymapAction[] {
		const ids = new Set(this.bindings.filter(item => keymapSame(item.key, key)).map(item => keymapActionId(item.command, item.args))); ids.delete(id); return this.folderActions().filter((item, index, all) => ids.has(item.id) && all.indexOf(item) === index);
	}
	takenMouse(mouse: string, id: string): KeymapAction[] { const ids = new Set(this.mouse.filter(item => item.mouse === mouse).map(item => keymapActionId(item.command, keymapArgs(item.args)))); ids.delete(id); return this.folderActions().filter((item, index, all) => ids.has(item.id) && all.indexOf(item) === index); }
	/** The keymap to change: one that came with Rocketbrain is copied first. */
	private mine(): OwnKeymap { if (!this.own) this.duplicate(`${keymapUsual} copy`); return this.own!; }
	duplicate(name: string): void { const own = { name: freeKeymapName(name, this.state.own), text: this.text, mouse: structuredClone(this.own?.mouse ?? []) }; this.state.own.push(own); this.state.current = own.name; }
	rename(name: string): void { const own = this.own; if (own && own.name !== name) { own.name = own.name.toLowerCase() === name.toLowerCase() ? name : freeKeymapName(name, this.state.own); this.state.current = own.name; } }
	remove(): void { this.state.own = this.state.own.filter(item => item !== this.own); this.state.current = keymapUsual; }
	restore(): void { const own = this.own; if (own) { own.text = keymapNoText; own.mouse = []; } }
	add(action: KeymapAction, key: string, isAlone: boolean): void {
		const others = isAlone ? this.taken(key, action.id) : []; const own = this.mine();
		for (const other of others) for (const item of this.keys(other.id).filter(row => keymapSame(row.key, key))) own.text = keymapWithout(this.code, own.text, other, item.key);
		own.text = keymapWith(this.code, own.text, action, key);
	}
	drop(action: KeymapAction, key: string): void { const own = this.mine(); own.text = keymapWithout(this.code, own.text, action, key); }
	addMouse(action: KeymapAction, mouse: string, isAlone: boolean): void {
		const others = isAlone ? this.takenMouse(mouse, action.id) : [], own = this.mine(); for (const other of others) this.dropMouse(other, mouse);
		own.mouse = own.mouse.filter(item => !(item.mouse === mouse && item.command === `-${action.command}`)); if (this.mouseOf(action).some(item => item.mouse === mouse)) return;
		own.mouse.push({ mouse, command: action.command, ...action.args ? { args: JSON.parse(action.args) } : {} });
	}
	dropMouse(action: KeymapAction, mouse: string): void {
		const own = this.mine(), before = own.mouse.length; own.mouse = own.mouse.filter(item => !(item.mouse === mouse && isOfAction({ command: item.command, args: keymapArgs(item.args) }, action)));
		if (own.mouse.length === before) own.mouse.push({ mouse, command: `-${action.command}` });
	}
	reset(action: KeymapAction): void { const own = this.own; if (!own) return; own.text = keymapReset(this.code, own.text, action); own.mouse = own.mouse.filter(item => item.command !== `-${action.command}` && !isOfAction({ command: item.command, args: keymapArgs(item.args) }, action)); }
	abbreviate(id: string, word: string): void { const list = this.state.abbreviations[id] ??= []; if (!list.includes(word)) list.push(word); }
	forget(id: string, word: string): void { const next = (this.state.abbreviations[id] ?? []).filter(item => item !== word); if (next.length) this.state.abbreviations[id] = next; else delete this.state.abbreviations[id]; }
	/** The settings come first: they keep the text of the keymap that leaves the file. When the file can't be written they go back. */
	async save(): Promise<void> {
		const { configuration } = this.host, text = this.own ? this.text : this.file.trim() && this.code.parse(this.file).length ? keymapNoText : this.file, before: [string, unknown][] = [];
		const write = (key: string, value: unknown) => configuration.updateValue(key, value, ConfigurationTarget.USER);
		try {
			for (const [key, value] of writeKeymaps(this.state)) { const old = this.stored(key); if (JSON.stringify(old) === JSON.stringify(value)) continue; before.unshift([key, old]); await write(key, value); }
			if (text !== this.file && !(text === keymapNoText && !this.file)) { await this.host.run('_rocketbrain.keymap.write', this.file, text); this.file = text; }
		} catch (error) { for (const [key, value] of before) await write(key, value).catch(() => undefined); throw error; }
		this.saved = this.snapshot();
	}
}

// ----- The field that takes keys, and the windows that ask for a shortcut
function createKeymapField(dialogs: GitDialogHost, code: KeymapCode, label: string, options: { all?: boolean; changed(): void }) {
	const document = dialogs.root.ownerDocument, box = gitPart(document, 'span', 'rb-keymap-field'), input = gitPart(document, 'input', 'rb-dialog-input'); input.type = 'text'; input.readOnly = true; input.setAttribute('aria-label', label); let now: KeymapStroke | undefined;
	const put = (next: KeymapStroke | undefined) => { now = next; input.value = next?.signs.join('+') ?? ''; options.changed(); };
	input.addEventListener('keydown', event => {
		if (event.isComposing || event.key === 'Process') return;
		// These move and close the window; the sign in the field takes them as shortcuts.
		if (!options.all && ['Enter', 'Escape', 'Tab'].includes(event.key) && !event.ctrlKey && !event.altKey && (event.key === 'Tab' || !event.shiftKey)) return;
		event.preventDefault(); event.stopPropagation(); const next = code.stroke(event); if (next) put(next);
	});
	box.append(input);
	if (!options.all) {
		const more = gitPart(document, 'button', 'rb-keymap-more codicon codicon-add'); more.type = 'button'; more.title = 'Enter, Tab and Escape'; more.setAttribute('aria-label', 'Enter, Tab and Escape');
		more.addEventListener('click', () => { const at = more.getBoundingClientRect(); dialogs.menu({ x: at.left, y: at.bottom + 2 }, 'Enter, Tab and Escape', ['Enter', 'Tab', 'Escape'].map(name => ({ title: name, run: () => { put({ key: name.toLowerCase(), signs: [name] }); input.focus(); } }))); });
		box.append(more); return { box, input, more, get value() { return now; }, put };
	}
	return { box, input, more: undefined, get value() { return now; }, put };
}
/** The field for the first stroke with the box and the field for the second one. */
function createKeymapStrokes(dialogs: GitDialogHost, code: KeymapCode, options: { all?: boolean; changed(): void }) {
	const document = dialogs.root.ownerDocument, first = createKeymapField(dialogs, code, 'Shortcut', options), second = createKeymapField(dialogs, code, 'Second stroke', options), choice = gitChoice(document, 'checkbox', options.all ? 'Second stroke' : 'Second stroke:', false), line = gitPart(document, 'div', 'rb-keymap-second');
	const show = () => { second.input.disabled = !choice.input.checked; if (second.more) second.more.disabled = second.input.disabled; if (options.all) second.box.hidden = second.input.disabled; };
	choice.input.addEventListener('change', () => { show(); options.changed(); (choice.input.checked ? second : first).input.focus(); }); line.append(choice.row, second.box); show();
	return { nodes: [first.box, line], first, get strokes(): KeymapStroke[] | undefined { const list = [first.value, ...choice.input.checked ? [second.value] : []]; return list.every(Boolean) ? list as KeymapStroke[] : undefined; } };
}
const keymapHead = (document: Document, label: string, place: string) => { const head = gitPart(document, 'div', 'rb-keymap-head'); head.append(gitPart(document, 'span', '', label), gitPart(document, 'span', 'rb-keymap-place', ` in ${place}`)); return head; };
function createKeymapTaken(document: Document) {
	const node = gitPart(document, 'div', 'rb-keymap-taken'), list = gitPart(document, 'div', 'rb-keymap-taken-list'), title = gitPart(document, 'div', 'rb-keymap-taken-title'); node.setAttribute('role', 'status'); title.append(gitPart(document, 'span', 'codicon codicon-warning'), gitPart(document, 'span', '', 'Already assigned to:')); node.append(title, list); node.hidden = true;
	return { node, show(rows: readonly { label: string; place: string }[]) { node.hidden = !rows.length; list.replaceChildren(...rows.map(row => keymapHead(document, row.label, row.place))); } };
}
/** Remove, Keep or Cancel, when others have the shortcut. */
function askKeymapTaken(dialogs: GitDialogHost, text: string): Promise<'remove' | 'keep' | undefined> {
	return gitDialog<'remove' | 'keep'>(dialogs, { title: 'Warning', width: 420, ok: 'Remove', mark: 'warning', text: `Other actions have ${text} too. Take it away from them?` }, (_body, frame) => {
		const keep = gitPart(dialogs.root.ownerDocument, 'button', 'rb-dialog-button', 'Keep'); keep.type = 'button'; keep.addEventListener('click', () => frame.finish('keep')); frame.accept.after(keep); return { read: () => 'remove' };
	});
}
export interface KeymapAsk { label: string; place: string; taken(shortcut: string): readonly { label: string; place: string }[] }
export interface KeymapAnswer { shortcut: string; isAlone: boolean }
export function showKeymapKeys(dialogs: GitDialogHost, code: KeymapCode, ask: KeymapAsk): Promise<KeymapAnswer | undefined> {
	const document = dialogs.root.ownerDocument;
	return gitDialog<KeymapAnswer>(dialogs, { title: 'Keyboard Shortcut', width: 316, help: true }, (body, frame) => {
		const others = createKeymapTaken(document), keys = createKeymapStrokes(dialogs, code, { changed: () => { const text = keys.strokes?.map(item => item.key).join(' '); frame.accept.disabled = !text; others.show(text ? ask.taken(text) : []); } });
		body.classList.add('rb-keymap-ask'); body.append(keymapHead(document, ask.label, ask.place), ...keys.nodes, others.node); frame.accept.disabled = true;
		return { focus: keys.first.input, read: () => {
			const { strokes } = keys; if (!strokes) return undefined; const shortcut = strokes.map(item => item.key).join(' '); if (!ask.taken(shortcut).length) return { shortcut, isAlone: false };
			void askKeymapTaken(dialogs, keymapText(strokes.map(item => item.signs))).then(answer => { if (answer) frame.finish({ shortcut, isAlone: answer === 'remove' }); }); return undefined;
		} };
	});
}
/** The area that takes a click or the wheel. */
function createKeymapPad(document: Document, changed: (mouse: string) => void, text: string) {
	const node = gitPart(document, 'div', 'rb-keymap-pad'), words = gitPart(document, 'span', '', text); node.tabIndex = 0; node.setAttribute('role', 'button'); node.setAttribute('aria-label', text); node.append(gitPart(document, 'span', 'codicon codicon-inspect'), words);
	const take = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); const mouse = keymapMouseOf(event); if (mouse) { words.textContent = keymapMouseSigns(mouse).join('+'); changed(mouse); } };
	node.addEventListener('mousedown', take); node.addEventListener('wheel', take, { passive: false }); for (const type of ['contextmenu', 'auxclick', 'click', 'dblclick']) node.addEventListener(type, event => { event.preventDefault(); event.stopPropagation(); });
	return { node, clear: () => { words.textContent = text; } };
}
export function showKeymapMouse(dialogs: GitDialogHost, ask: KeymapAsk): Promise<KeymapAnswer | undefined> {
	const document = dialogs.root.ownerDocument;
	return gitDialog<KeymapAnswer>(dialogs, { title: 'Mouse Shortcut', width: 316, help: true }, (body, frame) => {
		let mouse = ''; const others = createKeymapTaken(document), pad = createKeymapPad(document, next => {
			// A press alone is how the caret is set and a menu opened.
			const isUsual = next === 'click' || next === 'rightclick' || next === 'doubleclick' || next.startsWith('wheel'); mouse = isUsual ? '' : next; frame.accept.disabled = !mouse; frame.say(isUsual ? 'Hold Ctrl, Alt or Shift: the editor needs this one itself.' : undefined); others.show(mouse ? ask.taken(mouse) : []);
		}, 'Click here, double-click or turn the wheel, with Ctrl, Alt and Shift');
		body.classList.add('rb-keymap-ask'); body.append(keymapHead(document, ask.label, ask.place), pad.node, others.node); frame.accept.disabled = true;
		return { focus: pad.node, read: () => {
			if (!mouse) return undefined; const shortcut = mouse; if (!ask.taken(shortcut).length) return { shortcut, isAlone: false };
			void askKeymapTaken(dialogs, keymapMouseSigns(shortcut).join('+')).then(answer => { if (answer) frame.finish({ shortcut, isAlone: answer === 'remove' }); }); return undefined;
		} };
	});
}
export type KeymapFind = { key: string } | { mouse: string };
/** Find Shortcut below its button. A press elsewhere closes it; every key belongs to the field. */
export function showKeymapFind(dialogs: GitDialogHost, code: KeymapCode, button: HTMLElement, changed: (find: KeymapFind | undefined) => void): () => void {
	const document = dialogs.root.ownerDocument, box = gitPart(document, 'div', 'rb-keymap-find'), at = button.getBoundingClientRect(); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Find Shortcut');
	const keys = createKeymapStrokes(dialogs, code, { all: true, changed: () => { const { strokes, first } = keys, text = strokes ?? (first.value ? [first.value] : undefined); if (text) pad.clear(); changed(text && { key: text.map(item => item.key).join(' ') }); } }), pad = createKeymapPad(document, mouse => changed({ mouse }), 'Mouse shortcut');
	const clear = gitPart(document, 'button', 'rb-keymap-more codicon codicon-close'); clear.type = 'button'; clear.title = 'Clear'; clear.setAttribute('aria-label', 'Clear'); clear.addEventListener('click', () => { pad.clear(); keys.first.put(undefined); keys.first.input.focus(); }); keys.first.box.append(clear);
	box.append(gitPart(document, 'div', 'rb-keymap-find-title', 'Find Shortcut'), ...keys.nodes, pad.node); box.style.left = `${Math.max(4, at.right - 234)}px`; box.style.top = `${at.bottom + 4}px`; dialogs.root.append(box);
	const close = () => { document.removeEventListener('mousedown', outside, true); box.remove(); }, outside = (event: MouseEvent) => { if (!box.contains(event.target as Node)) close(); };
	document.addEventListener('mousedown', outside, true); box.addEventListener('keydown', event => event.stopPropagation()); keys.first.input.focus(); return close;
}
/** Whether an action is found by a shortcut. */
export const keymapFinds = (find: KeymapFind, keys: readonly KeymapBinding[], mouse: readonly KeymapMouse[]): boolean => 'mouse' in find ? mouse.some(item => item.mouse === find.mouse) : keys.some(item => item.key === find.key || item.key.startsWith(`${find.key} `));
const keymapBoxes = (document: Document, shortcuts: readonly (readonly (readonly string[])[])[], words: readonly string[]) => {
	const node = gitPart(document, 'span', 'rb-keymap-keys');
	for (const strokes of shortcuts) { if (node.childNodes.length) node.append(gitPart(document, 'span', 'rb-keymap-or', 'or')); strokes.forEach((signs, index) => { if (index) node.append(gitPart(document, 'span', 'rb-keymap-or', ',')); node.append(...signs.map(sign => gitPart(document, 'kbd', '', sign))); }); }
	node.append(...words.map(word => gitPart(document, 'span', 'rb-keymap-word', word))); return node;
};
const keymapWords = (text: string) => text.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
/** The name with the found parts marked. */
export function keymapPieces(label: string, words: readonly string[]): { text: string; className?: string }[] {
	const low = label.toLocaleLowerCase(), marked = new Set<number>(); if (low.length === label.length) for (const word of words) for (let at = low.indexOf(word); at >= 0; at = low.indexOf(word, at + 1)) for (let index = at; index < at + word.length; index++) marked.add(index);
	const pieces: { text: string; className?: string }[] = []; for (let index = 0; index < label.length; index++) { const isOn = marked.has(index), last = pieces.at(-1); if (last && !!last.className === isOn) last.text += label[index]; else pieces.push({ text: label[index], ...isOn ? { className: 'rb-keymap-match' } : {} }); }
	return pieces;
}

// ----- The page
export interface KeymapPageHost extends KeymapHost { content: HTMLElement; plugins(): void; update(message?: string): void }
interface KeymapImportEntry { id: string; command: string; defaultKey: string; key: string; label: string }
interface KeymapImport { token: string; source: string; name: string; skipped: number; entries: KeymapImportEntry[] }
export function createKeymapPage(host: KeymapPageHost) {
	const document = host.content.ownerDocument; let store: KeymapStore | undefined, problem = '', isLoading = false, query = '', find: KeymapFind | undefined, picked: string | undefined, closed = new Set<string>(), before: Set<string> | undefined, naming: { text: string; done(name: string): void } | undefined, closeFind: (() => void) | undefined;
	const load = async () => {
		if (isLoading) return; isLoading = true;
		try { const next = new KeymapStore(host); await next.load(); store = next; problem = ''; const all = (item: KeymapFolder, path: string) => { closed.add(`f:${path}`); item.folders.forEach(child => all(child, `${path}/${child.name}`)); }; closed = new Set(); before = undefined; next.folders().forEach(item => all(item, item.name)); }
		catch (error) { store = undefined; problem = `The file with your shortcuts can't be read: ${error instanceof Error ? error.message : String(error)}`; }
		isLoading = false;
	};
	const touched = () => { render(); host.update(); };
	const ask = (action: KeymapAction, isMouse = false): KeymapAsk => ({ label: action.label, place: store!.placeOf(action.id), taken: text => (isMouse ? store!.takenMouse(text, action.id) : store!.taken(text, action.id)).map(item => ({ label: item.label, place: store!.placeOf(item.id) })) });
	const addKeys = async (action: KeymapAction) => { const answer = await showKeymapKeys(host.dialogs(), store!.code, ask(action)); if (answer && store) { store.add(action, answer.shortcut, answer.isAlone); touched(); } };
	const addMouse = async (action: KeymapAction) => { const answer = await showKeymapMouse(host.dialogs(), ask(action, true)); if (answer && store) { store.addMouse(action, answer.shortcut, answer.isAlone); touched(); } };
	const abbreviate = async (action: KeymapAction) => { const word = await showGitAsk(host.dialogs(), { title: 'Abbreviation', caption: 'Abbreviation:', width: 316, needed: true }); if (word && store) { store.abbreviate(action.id, word); touched(); } };
	const rowMenu = (action: KeymapAction): RecordedMenuEntry[] => {
		const own = store!, words = own.state.abbreviations[action.id] ?? [], put = (run: () => void) => () => { run(); touched(); };
		const gone: RecordedMenuEntry[] = [...own.keys(action.id).map(item => ({ title: `Remove ${keymapText(item.strokes)}`, run: put(() => own.drop(action, item.key)) })), ...own.mouseOf(action).map(item => ({ title: `Remove ${keymapMouseSigns(item.mouse).join('+')}`, run: put(() => own.dropMouse(action, item.mouse)) })), ...words.map(word => ({ title: `Remove Abbreviation '${word}'`, run: put(() => own.forget(action.id, word)) }))];
		return [{ title: 'Add Keyboard Shortcut', run: () => void addKeys(action) }, { title: 'Add Mouse Shortcut', run: () => void addMouse(action) }, { title: 'Add Abbreviation', run: () => void abbreviate(action) }, ...gone.length ? ['-' as const, ...gone] : [], ...own.changedIds().has(action.id) ? ['-' as const, { title: 'Reset Shortcuts', run: put(() => own.reset(action)) }] : []];
	};

	// ----- Shortcuts of another IDE: only those whose action is known here, and only where nothing stands in the way
	const importProblem = (entry: KeymapImportEntry): string | undefined => {
		const own = store!, action = own.actionOf(entry.command); if (!action || !own.code.bind([]).some(item => item.command === entry.command && item.key === entry.defaultKey)) return 'Rocketbrain has no such action now.';
		if (own.code.keyOf(entry.key) !== entry.key) return 'Rocketbrain cannot take these keys.'; if (own.keys(action.id).some(item => item.key === entry.key)) return 'The action has it already.';
		const others = own.taken(entry.key, action.id); return others.length ? `${others[0].label} has it.` : undefined;
	};
	const importKeymap = async (command: string, source?: string) => {
		const dialogs = host.dialogs(); let preview: KeymapImport | undefined;
		try {
			preview = await host.run<KeymapImport | undefined>(command, source); if (!preview || !store) return; const { entries, skipped, token, name } = preview;
			const chosen = await gitDialog<KeymapImportEntry[]>(dialogs, { title: 'Import JetBrains Keymap', width: 480, ok: 'Import' }, (body, frame) => {
				body.classList.add('rb-keymap-import'); const rows = entries.map(entry => { const wrong = importProblem(entry), choice = gitChoice(document, 'checkbox', `${entry.label}: ${entry.key}`, false, '', wrong); choice.input.disabled = !!wrong; return { entry, ...choice }; }), on = () => rows.filter(row => row.input.checked).map(row => row.entry);
				const check = () => { const list = on(), isTwice = new Set(list.map(entry => entry.key)).size !== list.length; frame.accept.disabled = !list.length || isTwice; frame.say(isTwice ? 'Two of the chosen rows have the same keys.' : undefined); }; for (const row of rows) row.input.addEventListener('change', check);
				body.append(gitPart(document, 'div', 'rb-gitd-caption', `${preview!.source}${name ? ` (${name})` : ''}`), ...rows.map(row => row.row), gitPart(document, 'div', 'rb-gitd-note', `Your shortcuts stay. ${skipped} shortcuts of actions without a counterpart are left out.`)); check();
				return { focus: rows.find(row => !row.input.disabled)?.input, read: () => on().length ? on() : undefined };
			});
			if (!chosen || !store) return; await host.run('rocketbrain.desktop.jetbrainsKeymap.validate', token); for (const entry of chosen) { const action = store.actionOf(entry.command); if (action && !importProblem(entry)) store.add(action, entry.key, false); } touched();
		} catch (error) { host.update(`The keymap was not imported: ${error instanceof Error ? error.message : String(error)}`); } finally { if (preview) void host.run('rocketbrain.desktop.jetbrainsKeymap.cancel', preview.token); }
	};
	const chooseImport = async (point: { x: number; y: number }) => {
		const found = await host.run<{ id: string; label: string; older: boolean }[]>('rocketbrain.desktop.jetbrainsKeymap.sources').catch(() => []);
		host.dialogs().menu(point, 'Import JetBrains Keymap', [{ caption: 'Import JetBrains Keymap' }, ...(Array.isArray(found) ? found : []).map(item => ({ title: item.label + (item.older ? ' (older)' : ''), run: () => void importKeymap('rocketbrain.desktop.jetbrainsKeymap.previewProfile', item.id) })), { title: 'Exported Settings ZIP…', run: () => void importKeymap('rocketbrain.desktop.jetbrainsKeymap.chooseArchiveAndPreview') }]);
	};

	const page = {
		render: () => render(),
		changed: (): boolean => !!store?.isChanged,
		revert: (): void => { naming = undefined; store?.revert(); },
		/** Settings closes: nothing is kept. */
		close: (): void => { closeFind?.(); closeFind = undefined; store = undefined; naming = undefined; query = ''; find = undefined; picked = undefined; },
		apply: async (): Promise<void> => { await store?.save(); },
	};
	function render(): void {
		closeFind?.(); closeFind = undefined; const root = gitPart(document, 'div', 'rb-keymap'), old = host.content.querySelector<HTMLElement>('.rb-keymap'), hadFocus = !!old?.contains(document.activeElement), top = old?.querySelector('.rb-gitw-tree')?.scrollTop ?? 0;
		if (old) old.replaceWith(root); else host.content.replaceChildren(gitPart(document, 'h3', 'rb-settings-heading', 'Keymap'), root);
		if (!store) {
			const status = gitPart(document, 'div', 'rb-settings-status', problem || 'Reading the keymap…'); status.setAttribute('role', 'status'); root.append(status);
			if (problem) { const open = gitPart(document, 'button', 'rb-clone-button', 'Read It Again'); open.type = 'button'; open.addEventListener('click', () => { problem = ''; render(); }); root.append(open); }
			else void load().then(() => { if (root.isConnected) touched(); });
			return;
		}
		const own = store, button = (label: string, icon: string, run: (at: HTMLElement) => void, className = '') => { const item = gitPart(document, 'button', `rb-file-colors-tool codicon codicon-${icon}${className ? ' ' + className : ''}`); item.type = 'button'; item.title = label; item.setAttribute('aria-label', label); item.addEventListener('click', () => run(item)); return item; };
		const below = (item: HTMLElement) => { const at = item.getBoundingClientRect(); return { x: at.left, y: at.bottom + 2 }; };

		// ----- The keymap, its menu, and the field that names one
		const head = gitPart(document, 'div', 'rb-keymap-scheme');
		if (naming) {
			const asked = naming, field = gitPart(document, 'input', 'rb-settings-input rb-keymap-name'); field.type = 'text'; field.value = asked.text; field.maxLength = keymapLimits.name; field.setAttribute('aria-label', 'Keymap name');
			const end = (isKept: boolean) => { if (naming !== asked) return; naming = undefined; const name = keymapNamed(field.value); if (isKept && name) asked.done(name); touched(); };
			field.addEventListener('keydown', event => { if (event.key !== 'Enter' && event.key !== 'Escape') return; event.preventDefault(); event.stopPropagation(); end(event.key === 'Enter'); }); field.addEventListener('blur', () => end(false));
			head.append(field, gitPart(document, 'span', 'rb-keymap-hint', 'Enter to save, Esc to cancel')); queueMicrotask(() => { field.focus(); field.select(); });
		} else {
			const choose = gitPart(document, 'select', 'rb-clone-select rb-keymap-choose'); choose.setAttribute('aria-label', 'Keymap');
			for (const name of [keymapUsual, ...own.state.own.map(item => item.name)]) { const option = gitPart(document, 'option', name === keymapUsual ? 'rb-keymap-usual' : '', name === keymapUsual ? name : `\u00a0\u00a0${name}`); option.value = name; choose.append(option); }
			choose.value = own.state.current; choose.addEventListener('change', () => { own.state.current = choose.value; touched(); });
			const name = (text: string, done: (name: string) => void) => () => { naming = { text, done }; render(); };
			const gear = button('Show Scheme Actions', 'gear', at => host.dialogs().menu(below(at), 'Show Scheme Actions', [{ title: 'Duplicate…', ...own.state.own.length < keymapLimits.keymaps && { run: name(freeKeymapName(`${own.state.current} copy`, own.state.own), next => own.duplicate(next)) } },
				...own.own ? [{ title: 'Rename…', run: name(own.state.current, next => own.rename(next)) }, { title: 'Restore Defaults', run: () => { own.restore(); touched(); } }, { title: 'Delete…', run: () => void showGitConfirm(host.dialogs(), { title: 'Delete Scheme', text: `Delete the keymap '${own.state.current}'?`, ok: 'Delete' }).then(yes => { if (yes) { own.remove(); touched(); } }) }] : [],
				'-', { title: 'Import JetBrains Keymap…', run: () => void chooseImport(below(at)) }]), 'rb-keymap-gear');
			gear.setAttribute('aria-haspopup', 'menu'); head.append(choose, gear); if (own.own) head.append(gitPart(document, 'span', 'rb-keymap-hint', `Based on ${keymapUsual} keymap`));
		}
		const more = gitPart(document, 'button', 'rb-settings-link rb-keymap-plugins', 'Get more keymaps in Settings | Plugins'); more.type = 'button'; more.addEventListener('click', () => host.plugins());

		// ----- The toolbar
		const bar = gitPart(document, 'div', 'rb-keymap-bar'), search = gitPart(document, 'input', 'rb-settings-input rb-keymap-search'), field = gitPart(document, 'span', 'rb-keymap-find-field'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Keymap');
		const all = (isClosed: boolean) => { const keys = (rows: readonly GitTreeRow[]): string[] => rows.flatMap(row => row.rows ? [row.key, ...keys(row.rows)] : []); if (isClosed) for (const key of keys(rows)) closed.add(key); else closed.clear(); tree.show(rows); };
		const chosen = () => tree.picked()[0]?.data as KeymapAction | undefined, edit = (at?: HTMLElement) => { const action = chosen(), line = at ?? [...tree.node.querySelectorAll<HTMLElement>('[aria-selected="true"]')].at(-1); if (!action || !line) return; const point = below(line); host.dialogs().menu(at ? point : { x: point.x + 60, y: point.y }, 'Edit Shortcuts', [{ caption: 'Edit Shortcuts' }, ...rowMenu(action)]); };
		const pencil = button('Edit Shortcut', 'edit', at => edit(at)), byKeys = button('Find Actions by Shortcut', 'record-keys', at => { closeFind?.(); closeFind = showKeymapFind(host.dialogs(), own.code, at, next => { find = next; filter(); }); }, 'rb-keymap-by-keys'), clear = button('Clear Filtering', 'close', () => { closeFind?.(); find = undefined; filter(); });
		pencil.setAttribute('aria-haspopup', 'menu'); byKeys.setAttribute('aria-haspopup', 'dialog'); search.type = 'search'; search.value = query; search.setAttribute('aria-label', 'Search actions'); search.addEventListener('input', () => { query = search.value; filter(); });
		search.addEventListener('keydown', event => { if (event.key === 'ArrowDown') { event.preventDefault(); tree.node.focus(); } else if (event.key === 'Escape' && search.value) { event.preventDefault(); event.stopPropagation(); search.value = query = ''; filter(); } });
		field.append(gitPart(document, 'span', 'codicon codicon-search'), search); bar.append(button('Expand All', 'expand-all', () => all(false)), button('Collapse All', 'collapse-all', () => all(true)), pencil, field, byKeys, clear);

		// ----- The tree
		let rows: GitTreeRow[] = [];
		const make = (): GitTreeRow[] => {
			const words = keymapWords(query), changed = own.changedIds(), isFiltered = !!words.length || !!find;
			const fits = (action: KeymapAction) => {
				const keys = own.keys(action.id), mouse = own.mouseOf(action); if (find && !keymapFinds(find, keys, mouse)) return false; if (!words.length) return true;
				const text = [action.label, action.about, action.command, ...keys.map(item => keymapText(item.strokes)), ...own.state.abbreviations[action.id] ?? []].join('\n').toLocaleLowerCase(); return words.every(word => text.includes(word));
			};
			const row = (action: KeymapAction, path: string): GitTreeRow => {
				const keys = own.keys(action.id), mouse = own.mouseOf(action), names = own.state.abbreviations[action.id] ?? [];
				return { key: `a:${path}/${action.id}`, text: action.label, icon: 'blank', data: action, ...words.length ? { pieces: keymapPieces(action.label, words) } : {}, ...changed.has(action.id) ? { className: 'rb-keymap-changed' } : {}, ...keys.length + mouse.length + names.length ? { end: () => keymapBoxes(document, [...keys.map(item => item.strokes), ...mouse.map(item => [keymapMouseSigns(item.mouse)])], names) } : {} };
			};
			const folder = (item: KeymapFolder, path: string): GitTreeRow | undefined => {
				const below = [...item.folders.flatMap(child => folder(child, `${path}/${child.name}`) ?? []), ...item.actions.filter(fits).map(action => row(action, path))]; if (isFiltered && !below.length) return undefined;
				return { key: `f:${path}`, text: item.name, icon: 'folder', ...below.length ? { rows: below } : {}, ...below.some(child => child.className) ? { className: 'rb-keymap-changed' } : {} };
			};
			return own.folders().flatMap(item => folder(item, item.name) ?? []);
		};
		const tree = createGitTree(document, { label: 'Keymap', closed, empty: 'Nothing found', open: () => edit(), menu: (_rows, point) => { const action = chosen(); if (action) host.dialogs().menu(point, 'Edit Shortcuts', rowMenu(action)); },
			select: chosenRows => { picked = chosenRows[0]?.key ?? picked; pencil.disabled = !chosen(); },
			key: event => { if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.code !== 'NumpadAdd' && event.code !== 'NumpadSubtract') return false; all(event.code === 'NumpadSubtract'); return true; } });
		const filter = () => {
			const isFiltered = !!query.trim() || !!find; if (isFiltered && !before) before = new Set(closed); if (isFiltered) closed.clear(); else if (before) { closed.clear(); for (const key of before) closed.add(key); before = undefined; }
			clear.hidden = !find; byKeys.classList.toggle('rb-keymap-by-keys-on', !!find); rows = make(); tree.show(rows); tree.choose(picked ? [picked] : []); if (!tree.picked().length && rows[0]) tree.choose([rows[0].key]); pencil.disabled = !chosen();
		};
		root.append(head, more, bar, tree.node); clear.hidden = !find; byKeys.classList.toggle('rb-keymap-by-keys-on', !!find); rows = make(); tree.show(rows); picked ??= rows[0]?.key; tree.choose(picked ? [picked] : []); pencil.disabled = !chosen(); tree.node.scrollTop = top; if (hadFocus && !naming) tree.node.focus({ preventScroll: true });
	}
	return page;
}
/** The actions that have abbreviations, for Search Everywhere. */
export function keymapAbbreviationRows(setting: unknown, title: (command: string) => string | undefined): { words: string[]; command: string; args: unknown[]; label: string }[] {
	return Object.entries(readKeymapAbbreviations(setting)).flatMap(([id, words]) => {
		const at = id.indexOf(' '), command = at < 0 ? id : id.slice(0, at); let args: unknown[] = []; if (at >= 0) try { args = [JSON.parse(id.slice(at + 1))]; } catch { return []; }
		return [{ words, command, args, label: title(command) ?? keymapNames[command] ?? command }];
	});
}
/** Assign Shortcut of Search Everywhere: the window for the keys, and the shortcut is kept at once. */
export async function assignKeymapKeys(host: KeymapHost, command: string, label: string): Promise<boolean> {
	const store = new KeymapStore(host), target = mainMenuAction(command), id = keymapActionId(target.command, keymapArgs(target.args)); await store.load(); const action = store.actionOf(id) ?? { id, command: target.command, args: keymapArgs(target.args), label, about: '' };
	const answer = await showKeymapKeys(host.dialogs(), store.code, { label: action.label, place: store.placeOf(id), taken: key => store.taken(key, id).map(item => ({ label: item.label, place: store.placeOf(item.id) })) }); if (!answer) return false;
	store.add(action, answer.shortcut, answer.isAlone); await store.save(); return true;
}
// END ROCKETBRAIN KEYMAP PAGE

const keymapSignNames: Record<string, string> = { UpArrow: 'Up', DownArrow: 'Down', LeftArrow: 'Left', RightArrow: 'Right', PageUp: 'Page Up', PageDown: 'Page Down' };
const keymapWord = (value: unknown): string | undefined => { const text = typeof value === 'string' ? value : value && typeof value === 'object' && 'value' in value ? String(value.value) : ''; return text.replace(/&&/g, '').trim() || undefined; };
/** What the page asks of Code OSS. */
function keymapCode(keybindings: IKeybindingService): KeymapCode {
	type Resolved = NonNullable<ResolvedKeybindingItem['resolvedKeybinding']>;
	const signs = (resolved: Resolved) => resolved.getChords().map(({ ctrlKey, altKey, shiftKey, metaKey, keyLabel }) => [...ctrlKey ? ['Ctrl'] : [], ...altKey ? ['Alt'] : [], ...shiftKey ? ['Shift'] : [], ...metaKey ? ['Meta'] : [], keymapSignNames[keyLabel ?? ''] ?? keyLabel ?? '']), usual = new WeakMap<ResolvedKeybindingItem, KeymapBinding | null>();
	const read = (item: ResolvedKeybindingItem, entry?: number): KeymapBinding | undefined => {
		const resolved = item.resolvedKeybinding, key = resolved?.getUserSettingsLabel(); if (!resolved || !key || !item.command || item.when?.substituteConstants()?.type === ContextKeyExprType.False) return undefined; const when = item.when?.serialize();
		return { command: item.command, args: keymapArgs(item.commandArgs ?? undefined), key, strokes: signs(resolved), ...when ? { when } : {}, ...entry !== undefined ? { entry } : {} };
	};
	return {
		parse: text => { const errors: ParseError[] = [], value = text.trim() ? parseKeymapText(text, errors, { allowTrailingComma: true, allowEmptyContent: true }) : []; if (errors.length || value !== undefined && !Array.isArray(value)) throw new Error('it holds no list of shortcuts. Correct keybindings.json first.'); return (value ?? []).map(keymapObject); },
		edit: (text, place, value) => setKeymapProperty(text.trim() ? text : keymapNoText, [place], value, { tabSize: 4, insertSpaces: true, eol: text.includes('\r\n') ? '\r\n' : '\n' }).sort((a, b) => b.offset - a.offset).reduce((now, change) => now.slice(0, change.offset) + change.content + now.slice(change.offset + change.length), text.trim() ? text : keymapNoText),
		bind: entries => {
			const places = new Map<ResolvedKeybindingItem, number>(), own = entries.flatMap((entry, index) => {
				const command = typeof entry.command === 'string' ? entry.command : null, when = typeof entry.when === 'string' ? ContextKeyExpr.deserialize(entry.when) : undefined, resolved = typeof entry.key === 'string' ? keybindings.resolveUserBinding(entry.key) : [];
				return (resolved.length ? resolved : command?.startsWith('-') && entry.key === undefined ? [undefined] : []).map(key => { const item = new ResolvedKeybindingItem(key, command, entry.args, when, false, null, false); places.set(item, index); return item; });
			});
			return KeybindingResolver.handleRemovals([...keybindings.getDefaultKeybindings(), ...own]).flatMap(item => { const place = places.get(item); if (place !== undefined) return read(item, place) ?? []; let known = usual.get(item); if (known === undefined) usual.set(item, known = read(item) ?? null); return known ?? []; });
		},
		stroke: event => { const resolved = keybindings.resolveKeyboardEvent(new StandardKeyboardEvent(event)), key = resolved.getUserSettingsLabel(); return key && resolved.getDispatchChords().every(Boolean) ? { key, signs: signs(resolved)[0] } : undefined; },
		keyOf: text => keybindings.resolveUserBinding(text)[0]?.getUserSettingsLabel() ?? undefined,
		commands: () => [...new Set([...CommandsRegistry.getCommands().keys(), ...MenuRegistry.getCommands().keys()])].filter(id => !/^[_-]|^rocketbrain\.mainMenu\./.test(id)).map(id => { const item = MenuRegistry.getCommand(id); return { id, title: keymapWord(item?.title), about: keymapWord(CommandsRegistry.getCommand(id)?.metadata?.description), source: keymapWord(item?.source?.title) }; }),
	};
}

CommandsRegistry.registerCommand('_rocketbrain.keymap.code', accessor => keymapCode(accessor.get(IKeybindingService)));
CommandsRegistry.registerCommand('_rocketbrain.keymap.read', async accessor => {
	const files = accessor.get(IFileService), resource = accessor.get(IUserDataProfileService).currentProfile.keybindingsResource; return await files.exists(resource) ? (await files.readFile(resource)).value.toString() : '';
});
CommandsRegistry.registerCommand('_rocketbrain.keymap.write', async (accessor, before: string, next: string) => {
	const files = accessor.get(IFileService), resource = accessor.get(IUserDataProfileService).currentProfile.keybindingsResource;
	if (accessor.get(ITextFileService).isDirty(resource)) throw new Error('keybindings.json has changes that are not saved. Save it first.');
	if ((await files.exists(resource) ? (await files.readFile(resource)).value.toString() : '') !== before) throw new Error('keybindings.json has been changed meanwhile. Open the Keymap page again.');
	await files.writeFile(resource, VSBuffer.fromString(next));
});

/** The mouse shortcuts of the keymap in use, in the text of an editor. The clicks that Code OSS knows stay with it until the keymap changes them. */
class KeymapMouseShortcuts extends Disposable {
	static readonly ID = 'workbench.contrib.rocketbrainKeymapMouse';
	private rows = new Map<string, KeymapMouse>();
	private isTaken = false;
	constructor(@IConfigurationService private readonly configuration: IConfigurationService, @ICommandService private readonly commands: ICommandService, @ICodeEditorService private readonly editors: ICodeEditorService) {
		super(); this.read();
		this._register(configuration.onDidChangeConfiguration(event => { if (event.affectsConfiguration(keymapsKey) || event.affectsConfiguration(keymapKey)) this.read(); }));
		this._register(CodeEvent.runAndSubscribe(onDidRegisterWindow, ({ window, disposables }) => {
			disposables.add(addDisposableListener(window, 'mousedown', event => this.press(event), true)); disposables.add(addDisposableListener(window, 'wheel', event => this.press(event), { capture: true, passive: false }));
			for (const type of ['mouseup', 'click', 'auxclick', 'dblclick', 'contextmenu']) disposables.add(addDisposableListener(window, type, (event: MouseEvent) => { if (!this.isTaken) return; event.preventDefault(); event.stopImmediatePropagation(); if (type !== 'mouseup') this.isTaken = false; }, true));
		}, { window: mainWindow, disposables: this._store }));
	}
	private read(): void {
		const name = this.configuration.getValue(keymapKey), own = this.configuration.getValue<unknown>(keymapsKey), now = (Array.isArray(own) ? own : []).find(item => item?.name === name);
		const rows = readKeymapMouse(now?.mouse), isGone = (item: KeymapMouse) => item.command.startsWith('-');
		this.rows = new Map([...rows.filter(isGone), ...rows.filter(item => !isGone(item))].map(item => [item.mouse, item]));
	}
	private press(event: MouseEvent | WheelEvent): void {
		this.isTaken = false; const mouse = keymapMouseOf(event) ?? '', usual = keymapClicks.find(item => item.runs && item.mouse === mouse), row = this.rows.get(mouse) ?? (usual && { mouse, command: usual.runs! }), target = event.target as HTMLElement | null; if (!row || !target?.closest?.('.monaco-editor .view-lines, .monaco-editor .view-overlays')) return;
		const editor = this.editors.listCodeEditors().find(item => item.getContainerDomNode().contains(target)); if (!editor) return;
		event.preventDefault(); event.stopImmediatePropagation(); this.isTaken = event.type !== 'wheel';
		if (event.type !== 'wheel') { const position = editor.getTargetAtClientPoint(event.clientX, event.clientY)?.position; editor.focus(); if (position) editor.setPosition(position); }
		// A click that the keymap takes away from its action sets the caret alone.
		if (!row.command.startsWith('-')) void this.commands.executeCommand(row.command, ...row.args === undefined ? [] : [row.args]);
	}
}
registerWorkbenchContribution2(KeymapMouseShortcuts.ID, KeymapMouseShortcuts, WorkbenchPhase.AfterRestored);
