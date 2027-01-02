import { URI } from '../../base/common/uri.js';
import { CodeEditorWidget } from '../../editor/browser/widget/codeEditor/codeEditorWidget.js';
import { ITextModelService } from '../../editor/common/services/resolverService.js';
import { CommandsRegistry } from '../../platform/commands/common/commands.js';
import { IInstantiationService } from '../../platform/instantiation/common/instantiation.js';
import type { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { datagripMainMenuSpec, intellijMainMenuSpec, mainMenuAction, mainMenuSpecUnavailablePrefix, type MainMenuSpecRow } from './rocketbrainTitlebarMenu.js';
import { previewServices } from './rocketbrainPreviewServices.js';
import { toggledSettingValue } from './rocketbrainSettingsCatalog.js';
import type { SettingField, SettingsPage } from './rocketbrainSettingsCatalog.js';
import { endWithFocus } from './rocketbrainToolWindowLayouts.js';
import { searchCalculation, searchEverywhereChoices, searchGitKinds, searchGitParts, searchWithSlips } from './rocketbrainSearchSources.js';
import type { SearchGitFound, SearchGitKind } from './rocketbrainSearchSources.js';

// BEGIN ROCKETBRAIN SEARCH EVERYWHERE
// Search Everywhere of IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-04590-search-everywhere.md, orig-idea/pages-0459 and
// orig-dg/pages-0459): a window of 700 x 600 at the top of the frame with the tabs of each product, the tools each tab has at the right,
// the field with the searches chosen before and "Type / to see commands", one line for each result, and the path of the chosen row with
// Open In Right Split below. A tab other than All shows only its head while the field is empty.
// Typing / lists the commands of the originals. A command lists the options of its Settings pages with their switches, the run
// configurations, or the objects of one kind of the data sources. An option Rocketbrain has no setting for keeps its row and its switch is off.
// Preview (docs/desktop-04600-search-everywhere-preview.md) shows the file of the chosen row below the list, its place in the middle.

export type SeTab = 'all' | 'classes' | 'files' | 'symbols' | 'actions' | 'text' | 'database' | 'git';
export interface SeFound {
	id: string; type: string; label: string; description: string; preview: string; external: boolean;
	folder?: string; module?: string; container?: string; line?: number; kind?: string; source?: string;
	/** A file that was opened before. */
	recent?: boolean;
	/** The letters of the name that were found, where they are not the text of the field: [from, to] each. */
	marks?: readonly (readonly [number, number])[];
	/** Where the row stands in its file: the preview shows it, marked when mark is true. */
	place?: SePlace;
}
export interface SePlace { uri: string; line: number; column: number; endLine: number; endColumn: number; mark: boolean; whole?: boolean }
/** The editor of the preview: it shows a place, or nothing. */
export interface SePreview { show(place: SePlace | undefined): void; dispose(): void }
export const searchPreviewCommand = 'rocketbrain.desktop.searchEverywherePreview';
const searchPreviewKey = 'rocketbrain.workbench.searchEverywhere.preview';
// The ticked rows of the Filter of the Database tab: DataGrip 2026.3 kept them when its window closed and opened again (2026-12-22).
const searchObjectKindsKey = 'rocketbrain.workbench.searchEverywhere.objectKinds';
// waiting: the Java server is still starting or indexing, and classes and symbols may come later.
interface SeAnswer { revision: number; stale?: boolean; recent?: boolean; waiting?: boolean; partial?: boolean; items: SeFound[] }
/** The data sources for the scope of the Database tab. context: that of the editor in front. */
export interface SeSources { sources: readonly { id: string; name: string; engine: string; label: string; isConnected?: boolean }[]; context?: string }
interface SeConfigurations { sessionId: string; rows: { id: string; label: string; kind: string }[] }
/** A row of the main menu as it stands: a menu, or a command and what it needs to run. */
export interface SeMenuItem { title?: unknown; submenu?: unknown; when?: SeCondition; group?: string; order?: number; command?: { id: string; title?: unknown; precondition?: SeCondition } }
interface SeCondition { evaluate(context: never): boolean }
/**
 * The main menu of the window: its menus, or the rows of one; whether a condition is met now; and whether anything runs a command. `own`: the
 * actions that may be in no main menu.
 */
export interface SeMenu { items(menu?: unknown): readonly SeMenuItem[]; holds(condition: SeCondition | undefined): boolean; runs(command: string): boolean; own?(): readonly { label: string; command: string; path: readonly string[] }[] }
export interface SeHost {
	root: HTMLElement;
	mode(): 'java' | 'database';
	run<T = unknown>(command: string, ...args: unknown[]): Promise<T>;
	/** Wakes the extension that has the command. */
	ready(command: string): Promise<void>;
	storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
	/** The window is the open dialog of the title bar until it closes. */
	hold(close: () => void): void;
	release(close: () => void): void;
	/** A command that no menu has can run now. */
	enabled(command: string): boolean;
	menu: SeMenu;
	/** Puts a text on the clipboard. */
	copy?(text: string): Promise<void>;
	pages(): readonly SettingsPage[];
	setting: { has(key: string): boolean; get(key: string): unknown; set(key: string, value: unknown): Promise<void> };
	/** The actions that Settings > Keymap gave abbreviations. */
	abbreviations?(): readonly { words: readonly string[]; command: string; args: unknown[]; label: string }[];
	/** The window that asks for a shortcut of the action. */
	assign?(command: string, label: string): Promise<unknown>;
}
export type SeRow =
	| { kind: 'found'; item: SeFound }
	| { kind: 'action'; label: string; key?: string; group: string; enabled: boolean; command: string; args: unknown[] }
	| { kind: 'option'; label: string; field?: SettingField }
	| { kind: 'page'; label: string; where: string; page: string }
	| { kind: 'command'; name: string; detail?: string; usable: boolean }
	| { kind: 'configuration'; label: string; id: string; session: string }
	| { kind: 'calculation'; value: string }
	| { kind: 'git'; item: SearchGitFound };
/** What a row is, to find it again when more rows have come. */
const searchRowKey = (row: SeRow | undefined): string => !row ? '' : row.kind === 'found' ? `found ${row.item.type} ${row.item.label} ${row.item.description}` : row.kind === 'git' ? `git ${row.item.repository} ${row.item.kind} ${row.item.name} ${row.item.commit}`
	: row.kind === 'action' ? `action ${row.group} ${row.label}` : row.kind === 'configuration' ? `configuration ${row.id}` : row.kind === 'page' ? `page ${row.page}` : row.kind === 'command' ? `command ${row.name}` : row.kind === 'option' ? `option ${row.label}` : 'calculation';

const searchOptionRows: readonly string[] = ["File Colors enabled", "Use File Colors in Editor Tabs", "Use File Colors in Project View", "Window: Show tool window bars", "Window: Show tool window numbers", "Different tool window background", "Window: Enable mnemonics in menu", "Window: Enable mnemonics in controls", "UI: Smooth scrolling", "Window: Widescreen tool window layout", "Window: Side-by-side layout on the left", "Window: Side-by-side layout on the right", "UI: Use smaller indents", "UI: Show indent guides", "UI: Drag-and-drop with Alt pressed only", "Always show full path in window header", "UI: Use project colors in main toolbar", "Window: Display icons in menu items", "View: Show Main Toolbar", "View: Show Status Bar", "View: Show Navigation Bar", "View: Show Members in Navigation Bar", "Window: Show code lens on scrollbar hover", "UI: Display balloon notifications", "Appearance: Caret blinking", "Appearance: Use block caret", "Appearance: Show right margin", "Appearance: Show method separators", "Appearance: Show whitespaces", "Appearance: Show leading whitespaces", "Appearance: Show inner whitespaces", "Appearance: Show trailing whitespaces", "Appearance: Show vertical indent guides", "Closing Policy: Close unchanged", "Appearance: Show line numbers", "Appearance: Show gutter icons", "Show directory for non-unique file names", "Mark modified", "Show full path on mouse hover", "Show file extension", "Hide tabs if there is no space", "Sort tabs alphabetically", "Open new tabs at the end", "Enable preview tab", "Use small font for labels", "Tab placement | Top", "Tab placement | Left", "Tab placement | Bottom", "Tab placement | Right", "Tab placement | None", "Close button position | Left", "Close button position | Right", "Close button position | None", "Home moves caret to first non-whitespace character", "End on blank line moves caret to indent position", "Insert paired brackets (), [], {}, <>", "Insert pair quote", "Reformat block on typing '}'", "Use \"CamelHumps\" words", "Surround selection on typing quote or brace", "Jump outside closing bracket/quote with Tab when typing", "Add multiple carets on double Ctrl with arrow keys", "Smart indent", "Insert pair '}'", "Close block comment", "Insert documentation comment stub", "Honor \"CamelHumps\" words settings when selecting on double c...", "Automatically insert closing tag in JavaDoc", "Convert pasted Java code to Kotlin", "Don't show Java to Kotlin conversion dialog on paste", "Auto add 'val' keyword to data/value class constructor param...", "Show code folding outline", "Fold by default in General: File header", "Fold by default in General: Imports", "Fold by default in General: Documentation comments", "Fold by default in General: Method bodies", "Fold by default in General: Custom folding regions", "Fold by default in Java: One-line methods", "Fold by default in Java: Simple property accessors", "Fold by default in Java: Inner classes", "Fold by default in Java: Anonymous classes", "Fold by default in Java: Annotations", "Fold by default in Java: \"Closures\" (anonymous classes imple...", "Fold by default in Java: Generic constructor and method para...", "Fold by default in Java: Replace 'var' with inferred type", "Fold by default in Java: I18n strings", "Fold by default in Java: @SuppressWarnings", "Fold by default in Java: End of line comments sequence", "Fold by default in Java: Multiline comments", "Fold by default in JavaScript: One-line functions in JavaScr...", "Fold by default in JavaScript: Object literals", "Fold by default in JavaScript: Array literals", "Fold by default in JavaScript: XML literals", "Show key count in folded JSON", "Show the first key in folded JSON", "Fold by default in Markdown: Collapse front matter", "Fold by default in Markdown: Collapse links", "Fold by default in Markdown: Collapse tables", "Fold by default in Markdown: Collapse code fences", "Fold by default in Markdown: Collapse table of contents", "Fold by default in XML: XML tags", "Fold by default in XML: HTML 'style' attribute", "Fold by default in XML: XML entities", "Fold by default in XML: Data URIs", "Change font size with Ctrl+Mouse Wheel in", "Move code fragments with drag-and-drop", "Allow Caret Placement: After the end of line", "Allow Caret Placement: Inside tabs", "Show virtual space at the bottom of the file", "Highlight on Caret Movement: Matched brace", "Highlight on Caret Movement: Current scope", "Highlight on Caret Movement: Usages of element at caret", "Specify Refactoring Options: In the editor", "Refactorings: Preselect current symbol name for Rename refac...", "Show inline dialog for local variables", "Reopen projects on startup", "Confirm before exiting the IDE", "Move files to the bin instead of deleting permanently", "When switching to the IDE window or opening an editor tab", "Periodically when the IDE is inactive (experimental)", "Save files when switching to a different application or a bu...", "Save files if the IDE is idle for", "Back up files before saving", "Show tips on startup", "Support screen readers", "Start search in background", "Toggle 'File System Sync' Widget", "Language", "Toggle 'Language Services' Widget", "Appearance: Show lines between statements or functions", "Fold by default in SQL: Put underscores inside numeric liter..."];
const searchOptionLists: Record<'java' | 'database', Record<string, readonly number[]>> = { java: { "appearance": [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23], "editor": [24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103], "editor.preferences.folding": [71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103], "editor.preferences.tabs": [36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70], "editor.title.kotlin": [68,69,70], "preferences.editor": [66,104,105,106,107,108,109,110,111,112,113,114], "system": [115,116,117,118,119,120,121,122,123,124,125,126], "language": [127,128] }, database: { "appearance": [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23], "editor": [24,25,26,129,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,71,72,73,74,75,76,93,94,95,96,97,98,99,130,100,101,102,103], "editor.preferences.folding": [71,72,73,74,75,76,93,94,95,96,97,98,99,130,100,101,102,103], "editor.preferences.tabs": [36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66], "preferences.editor": [66,104,105,106,107,108,109,110,111,112,113,114], "system": [115,116,117,118,119,120,121,122,123,124,125,126], "language": [127,128] } };

// The commands of the originals' list, in its order. A command Rocketbrain cannot follow stays in the list and cannot be chosen.
const searchCommands: Record<'java' | 'database', readonly (readonly [string, string?])[]> = {
	java: [['appearance'], ['debug', 'Start Run Configuration in \'Debug\' mode'], ['editor'], ['editor.preferences.folding'], ['editor.preferences.tabs'],
		['editor.title.kotlin'], ['language'], ['PluginAutoUpdate'], ['plugins'], ['preferences.editor'], ['run', 'Start Run Configuration in \'Run\' mode'],
		['system'], ['templates'], ['url', 'Search Endpoints']],
	database: [['appearance'], ['db', 'Go to database object'], ['db.columns', 'Go to Columns'], ['db.constraints', 'Go to Constraints'],
		['db.data-sources', 'Go to Data Sources'], ['db.indices', 'Go to Indexes'], ['db.namespaces', 'Go to Databases, Schemas…'], ['db.roles', 'Go to User, Roles…'],
		['db.scripting', 'Go to Routines, Packages…'], ['db.servers', 'Go to Servers'], ['db.synonyms', 'Go to Synonyms'], ['db.tables', 'Go to Tables, Views…'],
		['db.types', 'Go to Types'], ['debug', 'Start Run Configuration in \'Debug\' mode'], ['editor'], ['editor.preferences.folding'], ['editor.preferences.tabs'],
		['language'], ['PluginAutoUpdate'], ['plugins'], ['preferences.editor'], ['run', 'Start Run Configuration in \'Run\' mode'], ['system'], ['templates']],
};
// The kinds of objects the database search of Rocketbrain gives for a /db command; the other /db commands have no kind here.
const searchDatabaseKinds: Record<string, readonly string[] | undefined> = { db: [], 'db.columns': ['column'], 'db.constraints': ['constraint'], 'db.data-sources': ['data-source'], 'db.indices': ['index'],
	'db.namespaces': ['schema'], 'db.scripting': ['procedure', 'function', 'package', 'package-body'], 'db.tables': ['table', 'view'], 'db.types': ['type'] };
const searchTabs: Record<'java' | 'database', readonly (readonly [SeTab, string])[]> = {
	java: [['all', 'All'], ['classes', 'Classes'], ['files', 'Files'], ['symbols', 'Symbols'], ['actions', 'Actions'], ['text', 'Text']],
	database: [['all', 'All'], ['database', 'Database'], ['files', 'Files'], ['symbols', 'Code'], ['actions', 'Actions'], ['text', 'Text']],
};
// The sources of the All tab's Filter in IntelliJ IDEA, with the modes in which Rocketbrain searches them. The others are there and cannot be cleared.
const searchSources: readonly (readonly [string, 'both' | 'java' | 'none'])[] = [['Actions', 'both'], ['Calculator', 'both'], ['Classes', 'both'], ['Config keys', 'none'], ['Endpoints', 'java'],
	['Files', 'both'], ['Git', 'both'], ['Non-indexable files', 'none'], ['Recent Files', 'both'], ['Run Configurations', 'java'], ['Symbols', 'both'], ['Text', 'both'], ['Top Hit', 'none']];
const searchFileTypes: readonly (readonly [string, string])[] = [['java', 'Java'], ['kotlin', 'Kotlin'], ['sql', 'SQL'], ['other', 'Other']];
const searchSymbolKinds: readonly (readonly [string, string])[] = [['class', 'Classes'], ['method', 'Methods'], ['field', 'Fields'], ['other', 'Other']];
// The Filter of DataGrip's Database tab, in its order and with its first marks (orig-dg/pages-0460), and the kinds of the database search of
// Rocketbrain each row stands for. A row without kinds keeps its mark and cannot change.
const searchObjectKinds: readonly (readonly [string, string, boolean, readonly string[]])[] = [['data-sources', 'Data Sources', true, ['data-source']],
	['schemas', 'Databases, Schemas…', true, ['schema']], ['tables', 'Tables, Views…', true, ['table', 'view']],
	['routines', 'Routines, Packages…', true, ['procedure', 'function', 'package', 'package-body']], ['types', 'Types', true, ['type']], ['synonyms', 'Synonyms', true, []],
	['roles', 'User, Roles…', false, []], ['columns', 'Columns', false, ['column']], ['indexes', 'Indexes', false, ['index']], ['constraints', 'Constraints', false, ['constraint']],
	['servers', 'Servers', false, []], ['other', 'Other objects', false, ['trigger', 'event', 'sequence']]];
/** The rows of the Filter that are ticked when the window opens: those saved, or those DataGrip ticks at first. */
export function savedObjectKinds(saved: string | null): string[] {
	const usable = searchObjectKinds.filter(([, , , kinds]) => kinds.length).map(([id]) => id);
	try { const list = JSON.parse(saved ?? 'null'); if (Array.isArray(list)) return usable.filter(id => list.includes(id)); } catch { /* The first ones then. */ }
	return searchObjectKinds.filter(([, , on, kinds]) => on && kinds.length).map(([id]) => id);
}
/** The kinds of the rows of the Filter that are ticked. */
export function searchKindsOf(rows: ReadonlySet<string>): string[] {
	return searchObjectKinds.filter(([id]) => rows.has(id)).flatMap(([, , , kinds]) => kinds);
}
const searchMasks: readonly (readonly [string, string])[] = [['', 'All file types'], ['java', '*.java'], ['kotlin', '*.kt'], ['sql', '*.sql']];
const searchHistoryKey = 'rocketbrain.workbench.searchEverywhere.history';
// What the field held when the window closed: it is there, chosen, when the window opens again, as in the originals. An empty field leaves it as it was.
const searchRemembered: Record<'java' | 'database', string> = { java: '', database: '' };

const searchPart = <K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, className = '', text?: string) => {
	const made = document.createElement(tag); if (className) made.className = className; if (text !== undefined) made.textContent = text; return made;
};
const seIcon = (document: Document, name: string, className = '') => searchPart(document, 'span', `codicon codicon-${name}${className ? ' ' + className : ''}`);
const searchWords = (text: string) => text.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
const searchPlain = (text: string) => text.toLocaleLowerCase().replace(/\s*\((?:ms|px)\)\s*/gu, ' ').replace(/(?:…|\.\.\.|:)\s*$/u, '').replace(/\s+/gu, ' ').trim();

/** Every word of the query is in the label; labels that start with the query come first. */
export function searchMatches<T>(items: readonly T[], query: string, label: (item: T) => string): T[] {
	const words = searchWords(query), whole = query.trim().toLocaleLowerCase(); if (!words.length) return [...items];
	const found = items.filter(item => { const text = label(item).toLocaleLowerCase(); return words.every(word => text.includes(word)); });
	const rank = (item: T) => { const text = label(item).toLocaleLowerCase(); return text.startsWith(whole) ? 0 : text.split(/[^a-z0-9]+/u).some(word => word.startsWith(words[0])) ? 1 : 2; };
	return found.map((item, index) => ({ item, index, rank: rank(item) })).sort((a, b) => a.rank - b.rank || a.index - b.index).map(entry => entry.item);
}

// What the originals do not have, so that no menu of theirs has a row for it, and nothing else in the window runs it.
const searchOwnRows: Record<'java' | 'database', readonly (readonly [string, string, readonly string[]])[]> = { database: [], java: [
	['Java Tools', 'workbench.view.extension.rocketbrain-java-tools', ['View', 'Tool Windows']],
	['Check React Props', 'rocketbrain.react.checkProps', ['Code']],
	['Build and Index Mixed JVM Sources', 'rocketbrain.java.mixed.build', ['Build']],
	['Restart Java Engine', 'rocketbrain.java.restart', ['File']],
] };
const searchMenuTitle = (title: unknown) => String((typeof title === 'string' ? title : (title as { value?: unknown } | undefined)?.value) ?? '').replace(/&&/gu, '');
/**
 * The rows of the main menu with their keys and the menus they are in. A row that the menu shows runs the command the menu has for it, and
 * is on when it is on there. A recorded row that the menu does not show now, such as those of Git in a project without it, is off.
 */
export function searchActions(mode: 'java' | 'database', menu: SeMenu, enabled: (command: string) => boolean): Extract<SeRow, { kind: 'action' }>[] {
	const found = new Map<string, Extract<SeRow, { kind: 'action' }>>(), shown = new Set<MainMenuSpecRow>(), spec = mode === 'java' ? intellijMainMenuSpec : datagripMainMenuSpec;
	const add = (label: string, path: readonly string[], key: string | undefined, command: string, on: boolean) => {
		const group = path.join(' | '), at = `${label}\n${group}`; if (!found.has(at) || on && !found.get(at)!.enabled) found.set(at, { kind: 'action', label, key, group, enabled: on, command, args: [] });
	};
	const walk = (items: readonly SeMenuItem[], recorded: readonly MainMenuSpecRow[], path: readonly string[]) => {
		for (const item of items) {
			if (!menu.holds(item.when)) continue;
			// The menu keeps the place of a recorded row in its order, also where the row has the name of a file or a configuration.
			const place = item.group?.endsWith('_original') ? recorded[item.order ?? -1] : undefined, row = place === '-' ? undefined : place;
			const label = searchMenuTitle(item.command ? item.command.title : item.title); if (!label) continue;
			if (row) shown.add(row);
			if (item.command) add(label, path, row?.k, item.command.id, menu.runs(item.command.id) && menu.holds(item.command.precondition));
			else if (path.length < 7) walk(menu.items(item.submenu), row?.s ?? [], [...path, label]);
		}
	};
	for (const item of [...menu.items()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
		const title = searchMenuTitle(item.title); if (title && item.submenu !== undefined && menu.holds(item.when)) walk(menu.items(item.submenu), spec.find(own => own.title === title)?.items ?? [], [title]);
	}
	const rest = (rows: readonly MainMenuSpecRow[], path: readonly string[]) => {
		for (const row of rows) if (row !== '-') { if (row.s) rest(row.s, [...path, row.t]); else if (!shown.has(row)) add(row.t, path, row.k, '', false); }
	};
	for (const own of spec) rest(own.items, [own.title]);
	const had = new Set([...found.values()].map(row => row.command)); for (const { label, command, path } of menu.own?.() ?? []) if (!had.has(command)) add(label, path, undefined, command, true);
	for (const [label, command, path] of searchOwnRows[mode]) add(label, path, undefined, command, enabled(command));
	return [...found.values()];
}

/** A check box of the Settings pages that Rocketbrain keeps in a setting of its own, else undefined. */
const searchLiveField = (field: SettingField, mode: 'java' | 'database', has: (key: string) => boolean) => field.kind === 'checkbox' && field.fixed === undefined &&
	field.source !== 'layout' && !field.pairValues && !field.disabled && !field.override && (!field.mode || field.mode === mode) && has(field.key);

/** The check boxes of the Settings pages by their plain labels. */
export function searchFields(pages: readonly SettingsPage[], mode: 'java' | 'database', has: (key: string) => boolean): Map<string, SettingField> {
	const fields = new Map<string, SettingField>();
	for (const page of pages) if (!page.mode || page.mode === mode) for (const field of page.fields) {
		const plain = searchPlain(field.label ?? ''); if (plain && searchLiveField(field, mode, has) && !fields.has(plain)) fields.set(plain, field);
	}
	return fields;
}
/** The field of an option of the originals' lists: its label as it is, or without the name of its group ("Appearance: Show whitespaces"). */
export const searchOptionField = (label: string, fields: ReadonlyMap<string, SettingField>) =>
	fields.get(searchPlain(label)) ?? fields.get(searchPlain(label.replace(/^[A-Za-z ]+:\s+/u, '')));

/** What the field holds when it starts with /: the command it names and the text after it. */
export function searchSlash(text: string): { name: string; rest: string; complete: boolean } {
	const match = /^\/(\S*)(\s+([\s\S]*))?$/u.exec(text);
	return { name: match?.[1] ?? '', rest: (match?.[3] ?? '').trim(), complete: match?.[2] !== undefined };
}

/** The rows a query that starts with / gives, before the searches of the extension. */
export function searchSlashRows(mode: 'java' | 'database', text: string, fields: ReadonlyMap<string, SettingField>, configurations: boolean): SeRow[] {
	const { name, rest, complete } = searchSlash(text), commands = searchCommands[mode], lists = searchOptionLists[mode];
	const usable = (command: string) => Object.hasOwn(lists, command) && command !== 'language' && command !== 'editor.title.kotlin' ||
		(command === 'run' || command === 'debug') && configurations || command === 'url' || mode === 'database' && searchDatabaseKinds[command] !== undefined;
	const options = (indexes: readonly number[]) => indexes.map(index => searchOptionRows[index]).map((label): SeRow => ({ kind: 'option', label, field: searchOptionField(label, fields) }));
	if (complete) {
		const own = lists[commands.find(([command]) => command.toLocaleLowerCase() === name.toLocaleLowerCase())?.[0] ?? ''];
		return own ? searchMatches(options(own), rest, row => (row as { label: string }).label) : [];
	}
	const lower = name.toLocaleLowerCase(), chosen = commands.filter(([command]) => command.toLocaleLowerCase().startsWith(lower));
	const rows: SeRow[] = chosen.map(([command, detail]) => ({ kind: 'command', name: command, detail, usable: usable(command) }));
	if (!lower) return rows;
	// "/sys" also gives the options of the commands it starts and those with the word in them, in the order of the alphabet.
	const labels = new Set<string>();
	for (const [command] of chosen) for (const index of lists[command] ?? []) labels.add(searchOptionRows[index]);
	for (const indexes of Object.values(lists)) for (const index of indexes) if (searchOptionRows[index].toLocaleLowerCase().includes(lower)) labels.add(searchOptionRows[index]);
	return [...rows, ...[...labels].sort((a, b) => a.localeCompare(b)).map((label): SeRow => ({ kind: 'option', label, field: searchOptionField(label, fields) }))];
}

/** Whether an option's switch is on now. */
export function searchOptionOn(field: SettingField | undefined, get: (key: string) => unknown): boolean {
	if (!field) return false;
	const value = get(field.key);
	return field.toggleValues ? value !== undefined && String(value) !== field.toggleValues.disabled : value === true || value === 'true';
}
/** The value an option's switch writes. */
export function searchOptionValue(field: SettingField, on: boolean): unknown {
	const own = field as SettingField & { unsetWhenChecked?: boolean; unsetWhenUnchecked?: boolean };
	if (own.unsetWhenChecked && on || own.unsetWhenUnchecked && !on) return undefined;
	return field.toggleValues ? toggledSettingValue(field, on) : on;
}

// The names the editor opens as SQL (src/inspections/sql-files.js). The extension may say it better: files.associations and Override File Type come before a name.
const searchSqlName = /\.(?:sql|dsql|ddl|fnc|pck|pkb|pks|pls|prc|tpb|tps|trg|vw)$/iu;
/** The label a found row shows, the grey words after it, and what stands at its right. */
export function searchFoundParts(item: SeFound): { icon: string; label: string; after: string; right: string; module: boolean } {
	const path = item.description.replace(/\\/gu, '/'), file = path.split('/').pop() ?? item.label;
	const folder = item.folder ?? (path.includes('/') ? path.split('/').slice(0, -1).join('/') : '.');
	switch (item.type) {
		case 'file': return { icon: /\.(?:java|kt|kts)$/iu.test(item.label) ? 'symbol-class' : (item.kind ? item.kind === 'sql' : searchSqlName.test(item.label)) ? 'database' : 'file', label: item.label, after: folder, right: item.module ?? '', module: !!item.module };
		case 'symbol': {
			const icon = item.kind === 'endpoint' ? 'globe' : item.kind === 'class' ? 'symbol-class' : item.kind === 'method' ? 'symbol-method' : item.kind === 'field' ? 'symbol-field' : 'symbol-misc';
			return { icon, label: item.label, after: item.container ? `of ${item.container}` : '', right: item.module ?? '', module: !!item.module };
		}
		case 'text': return { icon: 'symbol-text', label: item.preview || item.label, after: '', right: `${file.replace(/:\d+$/u, '')}${item.line ? ` ${item.line}` : ''}`, module: false };
		case 'database': return { icon: item.kind === 'table' || item.kind === 'view' ? 'table' : item.kind === 'column' ? 'symbol-field' : item.kind === 'schema' ? 'symbol-namespace' : 'database',
			label: item.label, after: [item.container, item.source ? `[${item.source}]` : ''].filter(Boolean).join(' '), right: '', module: false };
		default: return { icon: 'file', label: item.label, after: item.description, right: '', module: false };
	}
}

/** Opens the window. The tab is the one a key asked for (Go to Class, Find Action); a tab the product does not have opens All. */
export function showSearchEverywhere(host: SeHost, options: { tab?: SeTab; query?: string } = {}): void {
	const document = host.root.ownerDocument, view = document.defaultView!, mode = host.mode(), choices = searchEverywhereChoices(key => host.setting.get(key));
	// The Git tab stands before Text.
	const tabs: (readonly [SeTab, string])[] = [...searchTabs[mode].filter(([id]) => id !== 'text'), ...choices.showGitTab ? [['git', 'Git'] as const] : [], ...choices.showText ? searchTabs[mode].filter(([id]) => id === 'text') : []];
	const previous = document.activeElement as HTMLElement | null, sessionId = `desktop:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
	const box = searchPart(document, 'div', 'rb-se'), head = searchPart(document, 'div', 'rb-se-head'), tabRow = searchPart(document, 'div', 'rb-se-tabs'), tools = searchPart(document, 'div', 'rb-se-tools');
	const fieldRow = searchPart(document, 'div', 'rb-se-field'), historyButton = searchPart(document, 'button', 'rb-se-history'), field = searchPart(document, 'input', 'rb-se-input');
	const hint = searchPart(document, 'span', 'rb-se-hint', 'Type / to see commands'), textToggles = searchPart(document, 'span', 'rb-se-text-toggles');
	const list = searchPart(document, 'div', 'rb-se-list'), foot = searchPart(document, 'div', 'rb-se-foot'), path = searchPart(document, 'span', 'rb-se-path'), link = searchPart(document, 'button', 'rb-se-link');
	const lower = searchPart(document, 'div', 'rb-se-preview'), none = searchPart(document, 'div', 'rb-se-preview-none', 'There is no preview for the selected item'), code = searchPart(document, 'div', 'rb-se-preview-code');
	const nothing = searchPart(document, 'div', 'rb-se-nothing'), nothingText = searchPart(document, 'span', '', 'Nothing found.'), widen = searchPart(document, 'button', 'rb-se-widen', 'Set scope to all places'), instead = searchPart(document, 'button', 'rb-se-widen', 'Use Find in Files (Ctrl+Shift+F)'), note = searchPart(document, 'div', 'rb-se-note');
	widen.type = instead.type = 'button'; nothing.append(nothingText, widen, instead); note.setAttribute('role', 'status'); note.hidden = true;
	box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Search Everywhere'); tabRow.setAttribute('role', 'tablist'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Search Everywhere results');
	field.type = 'text'; field.setAttribute('aria-label', 'Search Everywhere query'); field.spellcheck = false;
	historyButton.type = 'button'; historyButton.setAttribute('aria-label', 'Recent Searches'); historyButton.append(seIcon(document, 'search'), seIcon(document, 'chevron-down', 'rb-se-small'));
	link.type = 'button';
	lower.append(none, code);
	head.append(tabRow, tools); fieldRow.append(historyButton, field, hint, textToggles); foot.append(path, link); box.append(head, fieldRow, note, list, nothing, lower, foot);
	host.root.append(box);
	// The originals place it in the middle of the window, a fifth of the window's height below its top.
	const place = () => { const width = view.innerWidth, height = view.innerHeight; box.style.left = `${Math.max(0, Math.round((width - 700) / 2))}px`; box.style.top = `${Math.round(height * 0.207)}px`; };
	place();

	let tab: SeTab = tabs.some(([id]) => id === options.tab) ? options.tab! : options.tab === 'symbols' ? 'symbols' : 'all';
	let rows: SeRow[] = [], chosen = 0, revision = 0, asked = 0, timer: number | undefined, closed = false, opening = false, lastShift = 0, message = '', isPartial = false;
	// source: 'all', 'connected', 'context' or the id of a data source. without: the kinds of databases that are not ticked.
	let source = 'all', without = new Set<string>(), found: SeSources | undefined;
	let everywhere = false, isByHand = false, widenedFor = '', disabledActions = false, mask = '', popup: HTMLElement | undefined, searched = false;
	// Preview stays as it was left, in every tab that has it.
	let previewOn = host.storage?.getItem(searchPreviewKey) === 'true', preview: SePreview | undefined, previewAsked = false;
	const sources = new Set(searchSources.map(([name]) => name)), gitKinds = new Set<string>(searchGitKinds.map(([id]) => id)), fileTypes = new Set(searchFileTypes.map(([id]) => id)), symbolKinds = new Set(searchSymbolKinds.map(([id]) => id));
	const objectKinds = new Set(savedObjectKinds(host.storage?.getItem(searchObjectKindsKey) ?? null)), textOptions = { matchCase: false, wholeWords: false, regex: false };
	let fields: Map<string, SettingField> | undefined, actions: Extract<SeRow, { kind: 'action' }>[] | undefined, configurations: SeConfigurations | undefined;
	const setPlaces = (value: boolean) => { everywhere = value; isByHand = true; widenedFor = ''; };
	const fieldsNow = () => fields ??= searchFields(host.pages(), mode, key => host.setting.has(key));
	const history = (): string[] => { try { const saved = JSON.parse(host.storage?.getItem(searchHistoryKey) ?? '[]'); return Array.isArray(saved) ? saved.filter(item => typeof item === 'string') : []; } catch { return []; } };
	const remember = (text: string) => { const own = text.trim(); if (!own) return; try { host.storage?.setItem(searchHistoryKey, JSON.stringify([own, ...history().filter(item => item !== own)].slice(0, 20))); } catch { /* The window works without the list. */ } };

	const closePopup = () => { popup?.remove(); popup = undefined; };
	const endSession = () => void host.run('rocketbrain.searchEverywhere.closeSession', sessionId).catch(() => undefined);
	// keep: the session stays until the chosen row has opened, since its results live there.
	const close = (restore = true, keep = false) => {
		if (closed) return; closed = true; ++revision; if (timer) view.clearTimeout(timer); closePopup(); preview?.dispose(); preview = undefined;
		if (field.value.trim()) searchRemembered[mode] = field.value;
		host.release(close); box.remove(); document.removeEventListener('pointerdown', outside, true);
		if (!keep) endSession();
		if (restore) previous?.focus?.();
	};
	const outside = (event: Event) => { const target = event.target as Node; if (popup?.contains(target)) return; if (popup) { closePopup(); if (box.contains(target)) return; } if (!box.contains(target)) close(); };
	document.addEventListener('pointerdown', outside, true); host.hold(close);
	// Only the keys of the preview lead out of the window.
	endWithFocus(box, () => close(false), () => previous?.focus?.(), place => !!popup?.contains(place));
	// A small list under a button: the scope, the Filter, the searches chosen before.
	const openPopup = (under: HTMLElement, fill: (popupBox: HTMLElement) => void) => {
		if (popup) { closePopup(); return; }
		popup = searchPart(document, 'div', 'rb-se-popup'); fill(popup);
		const at = under.getBoundingClientRect(); popup.style.left = `${at.left}px`; popup.style.top = `${at.bottom + 2}px`;
		// Escape in the popup closes it alone and the field takes the keys again, as in DataGrip.
		popup.addEventListener('keydown', event => { if (event.key !== 'Escape') return; event.preventDefault(); event.stopPropagation(); closePopup(); field.focus(); });
		host.root.append(popup);
	};
	// A row that is off keeps its mark (ticked unless it says otherwise) and cannot change.
	const checkList = (target: HTMLElement, choices: readonly (readonly [string, string, boolean?, boolean?])[], selection: Set<string>, changed: () => void) => {
		const boxes: HTMLInputElement[] = [];
		const listBox = searchPart(document, 'div', 'rb-se-checks');
		for (const [id, label, off, mark] of choices) {
			const line = searchPart(document, 'label', 'rb-se-check'), check = searchPart(document, 'input'); check.type = 'checkbox'; check.checked = off ? mark ?? true : selection.has(id); check.disabled = !!off;
			check.addEventListener('change', () => { if (check.checked) selection.add(id); else selection.delete(id); changed(); });
			boxes.push(check); line.append(check, searchPart(document, 'span', '', label)); listBox.append(line);
		}
		const buttons = searchPart(document, 'div', 'rb-se-check-buttons');
		for (const [label, apply] of [['All', () => true], ['None', () => false], ['Invert', (check: HTMLInputElement) => !check.checked]] as const) {
			const button = searchPart(document, 'button', 'rb-dialog-button', label); button.type = 'button';
			button.addEventListener('click', () => { choices.forEach(([id, , off], index) => { if (off) return; const check = boxes[index]; check.checked = apply(check); if (check.checked) selection.add(id); else selection.delete(id); }); changed(); });
			buttons.append(button);
		}
		target.append(listBox, buttons);
	};

	const toolButton = (icon: string, label: string, run?: () => void) => {
		const button = searchPart(document, 'button', 'rb-se-tool'); button.type = 'button'; button.title = label; button.setAttribute('aria-label', label); button.append(seIcon(document, icon));
		if (run) button.addEventListener('click', run); else button.disabled = true; return button;
	};
	// The data sources that the Database tab looks into. The originals begin with all of them each time the window opens.
	const drawSourceScope = () => {
		const names: Record<string, string> = { context: 'Context Data Sources', connected: 'Connected Data Sources', all: 'All Data Sources' };
		const button = searchPart(document, 'button', 'rb-se-scope'), one = found?.sources.find(item => item.id === source); button.type = 'button'; button.setAttribute('aria-haspopup', 'listbox');
		button.append(seIcon(document, 'database', source === 'connected' ? 'rb-se-connected' : ''), searchPart(document, 'span', '', names[source] ?? one?.name ?? names.all), seIcon(document, 'chevron-down', 'rb-se-small')); button.classList.toggle('rb-se-scope-on', source !== 'all');
		button.addEventListener('click', () => void askSources().then(() => { if (!closed && tab === 'database') openPopup(button, target => {
			target.classList.add('rb-se-sources'); target.setAttribute('role', 'listbox'); target.setAttribute('aria-label', 'Data sources to search');
			const lines = [...['context', 'connected', 'all'].map(id => [id, names[id], false] as const), ...(found?.sources ?? []).map(item => [item.id, item.name, true] as const)].map(([id, label, own]) => {
				const line = searchPart(document, 'button', `rb-se-popup-row${own ? ' rb-se-popup-own' : ''}`); line.type = 'button'; line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(id === source)); line.classList.toggle('rb-se-popup-chosen', id === source);
				line.append(seIcon(document, 'database', id === 'connected' ? 'rb-se-connected' : ''), searchPart(document, 'span', '', label));
				line.addEventListener('click', () => { source = id; closePopup(); drawHead(); search(true); field.focus(); }); target.append(line); return line;
			});
			target.addEventListener('keydown', event => {
				const at = lines.indexOf(document.activeElement as HTMLButtonElement), to = event.key === 'ArrowDown' ? at + 1 : event.key === 'ArrowUp' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? lines.length - 1 : undefined;
				if (to === undefined) return; event.preventDefault(); event.stopPropagation(); lines[(to + lines.length) % lines.length].focus();
			});
			view.setTimeout(() => lines.find(line => line.classList.contains('rb-se-popup-chosen'))?.focus(), 0);
		}); }));
		return button;
	};
	const askSources = async () => { try { found = await host.run<SeSources | undefined>('rocketbrain.db.searchedSources'); } catch { /* The three names stay. */ } };
	// The kinds of databases among the sources, all of them at first.
	const enginesButton = () => {
		const button = toolButton('server-environment', 'Data Source Types', () => void askSources().then(() => { if (closed || tab !== 'database') return; const engines = new Map((found?.sources ?? []).map(item => [item.label, item.label] as const));
			const on = new Set([...engines.keys()].filter(engine => !without.has(engine)));
			openPopup(button, target => { if (!engines.size) { target.append(searchPart(document, 'div', 'rb-se-popup-empty', 'No data sources')); return; }
				checkList(target, [...engines].sort((a, b) => a[1].localeCompare(b[1])), on, () => { without = new Set([...engines.keys()].filter(engine => !on.has(engine))); button.classList.toggle('rb-se-tool-on', without.size > 0); search(true); }); }); }));
		button.classList.toggle('rb-se-tool-on', without.size > 0); return button;
	};
	const scopeLink = () => {
		const button = searchPart(document, 'button', 'rb-se-scope'); button.type = 'button'; button.append(searchPart(document, 'span', '', everywhere ? 'All Places' : 'Project Files'), seIcon(document, 'chevron-down', 'rb-se-small'));
		button.addEventListener('click', () => openPopup(button, target => {
			for (const [value, label] of [[false, 'Project Files'], [true, 'All Places']] as const) {
				const item = searchPart(document, 'button', 'rb-se-popup-row', label); item.type = 'button'; item.classList.toggle('rb-se-popup-chosen', everywhere === value);
				item.addEventListener('click', () => { setPlaces(value); closePopup(); drawHead(); search(true); field.focus(); }); target.append(item);
			}
		}));
		return button;
	};
	const filterButton = (choices: readonly (readonly [string, string, boolean?, boolean?])[], selection: Set<string>, saved?: () => void) => {
		const button = toolButton('filter', 'Filter', () => openPopup(button, target => checkList(target, choices, selection, () => { saved?.(); search(true); })));
		return button;
	};
	const findButton = (usable: boolean) => toolButton('link-external', 'Open in Find Tool Window', usable ? () => {
		const text = field.value.trim(); if (!text) return; close(false);
		const masks: Record<string, string> = { java: '*.java', kotlin: '*.kt, *.kts', sql: '*.sql' };
		void host.run('rocketbrain.desktop.findWindow.show', tab === 'text' ? { text, matchCase: textOptions.matchCase, words: textOptions.wholeWords, regex: textOptions.regex, ...mask ? { mask: masks[mask] } : {} } : { text });
	} : undefined);
	const drawHead = () => {
		tabRow.replaceChildren(...tabs.map(([id, label]) => {
			const button = searchPart(document, 'button', 'rb-se-tab', label); button.type = 'button'; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(tab === id));
			button.classList.toggle('rb-se-tab-chosen', tab === id); button.addEventListener('click', () => { turn(id); field.focus(); }); return button;
		}));
		tools.replaceChildren();
		const preview = toolButton('layout-panel', 'Preview', () => {
			previewOn = !previewOn; try { host.storage?.setItem(searchPreviewKey, String(previewOn)); } catch { /* It is on for this window only. */ }
			preview.setAttribute('aria-pressed', String(previewOn)); preview.classList.toggle('rb-se-tool-on', previewOn); drawFoot(); field.focus();
		});
		preview.setAttribute('aria-pressed', String(previewOn)); preview.classList.toggle('rb-se-tool-on', previewOn);
		if (tab === 'all') {
			const label = searchPart(document, 'label', 'rb-se-check-tool'), check = searchPart(document, 'input'); check.type = 'checkbox'; check.checked = everywhere;
			check.addEventListener('change', () => { setPlaces(check.checked); search(true); field.focus(); }); label.append(check, searchPart(document, 'span', '', 'Include non-project items'));
			tools.append(label, preview, filterButton(searchSources.filter(([name]) => name !== 'Text' || choices.showText).map(([name, own]) => [name, name, own !== 'both' && own !== mode] as const), sources), findButton(true));
		} else if (tab === 'git') tools.append(filterButton(searchGitKinds, gitKinds), findButton(false));
		else if (tab === 'actions') {
			const label = searchPart(document, 'label', 'rb-se-check-tool'), check = searchPart(document, 'input'); check.type = 'checkbox'; check.checked = disabledActions;
			check.addEventListener('change', () => { disabledActions = check.checked; search(true); field.focus(); }); label.append(check, searchPart(document, 'span', '', 'Include disabled actions'));
			tools.append(label, findButton(false));
		} else if (tab === 'text') {
			const types = searchPart(document, 'select', 'rb-se-mask'); types.setAttribute('aria-label', 'File mask');
			for (const [value, label] of searchMasks) { const option = searchPart(document, 'option', '', label); option.value = value; types.append(option); }
			types.value = mask; types.addEventListener('change', () => { mask = types.value; search(true); });
			tools.append(scopeLink(), types, preview, findButton(true));
		} else if (tab === 'database') {
			tools.append(drawSourceScope(), preview, enginesButton(), filterButton(searchObjectKinds.map(([id, label, on, kinds]) => [id, label, !kinds.length, on] as const), objectKinds,
				() => { try { host.storage?.setItem(searchObjectKindsKey, JSON.stringify([...objectKinds])); } catch { /* They stay for this window only. */ } }), findButton(false));
		} else tools.append(scopeLink(), preview, tab === 'files' ? filterButton(searchFileTypes, fileTypes) : filterButton(searchSymbolKinds, symbolKinds), findButton(true));
		hint.hidden = tab !== 'all' && tab !== 'database';
		textToggles.replaceChildren(); textToggles.hidden = tab !== 'text';
		for (const [key, label, title] of [['matchCase', 'Cc', 'Match Case'], ['wholeWords', 'W', 'Words'], ['regex', '.*', 'Regex']] as const) {
			const toggle = searchPart(document, 'button', 'rb-se-text-toggle', label); toggle.type = 'button'; toggle.title = title; toggle.setAttribute('aria-pressed', String(textOptions[key]));
			toggle.addEventListener('click', () => { textOptions[key] = !textOptions[key]; toggle.setAttribute('aria-pressed', String(textOptions[key])); search(true); field.focus(); }); textToggles.append(toggle);
		}
	};
	const turn = (id: SeTab) => { if (tab === id) return; tab = id; closePopup(); drawHead(); search(true); };

	// ---- The rows
	const marked = (text: string, query: string, marks?: readonly (readonly [number, number])[]) => {
		const span = searchPart(document, 'span', 'rb-se-name'), word = query.trim().toLocaleLowerCase(), at = word ? text.toLocaleLowerCase().indexOf(word) : -1;
		if (marks?.length) { let from = 0; for (const [start, end] of marks) { if (start > from) span.append(searchPart(document, 'span', '', text.slice(from, start))); span.append(searchPart(document, 'span', 'rb-se-hit', text.slice(start, end))); from = end; } if (from < text.length) span.append(searchPart(document, 'span', '', text.slice(from))); return span; }
		if (at < 0) span.textContent = text;
		else span.append(searchPart(document, 'span', '', text.slice(0, at)), searchPart(document, 'span', 'rb-se-hit', text.slice(at, at + word.length)), searchPart(document, 'span', '', text.slice(at + word.length)));
		return span;
	};
	const switchOf = (row: Extract<SeRow, { kind: 'option' }>) => {
		const own = searchPart(document, 'span', 'rb-se-switch'), on = searchOptionOn(row.field, key => host.setting.get(key));
		own.classList.toggle('rb-se-switch-on', on); own.classList.toggle('rb-se-switch-off', !row.field); own.setAttribute('role', 'switch'); own.setAttribute('aria-checked', String(on)); own.setAttribute('aria-disabled', String(!row.field));
		return own;
	};
	const drawRow = (row: SeRow, index: number, query: string) => {
		const line = searchPart(document, 'div', 'rb-se-row'); line.setAttribute('role', 'option'); line.setAttribute('aria-selected', String(index === chosen)); line.classList.toggle('rb-se-row-chosen', index === chosen);
		const icon = (name: string) => line.append(seIcon(document, name, 'rb-se-icon'));
		const blank = () => line.append(searchPart(document, 'span', 'rb-se-icon'));
		const right = (text: string) => line.append(searchPart(document, 'span', 'rb-se-right', text));
		if (row.kind === 'found') {
			const parts = searchFoundParts(row.item); icon(parts.icon); line.append(marked(parts.label, query.startsWith('/') ? searchSlash(query).rest : query, row.item.marks));
			if (parts.after) line.append(searchPart(document, 'span', 'rb-se-after', parts.after));
			if (parts.right) { right(parts.right); if (parts.module) line.append(seIcon(document, row.item.external ? 'library' : 'folder', 'rb-se-module')); }
			line.classList.toggle('rb-se-external', row.item.external);
		} else if (row.kind === 'action') {
			blank(); line.append(marked(row.label, query)); if (row.key) line.append(searchPart(document, 'span', 'rb-se-key', row.key)); right(row.group); line.classList.toggle('rb-se-off', !row.enabled);
		} else if (row.kind === 'option') {
			blank(); line.append(marked(row.label, searchSlash(query).complete ? searchSlash(query).rest : query.startsWith('/') ? '' : query));
			if (!row.label.startsWith('Toggle ')) line.append(switchOf(row)); line.classList.toggle('rb-se-off', !row.field);
		}
		else if (row.kind === 'page') { blank(); line.append(marked(row.label, query)); right(row.where); }
		else if (row.kind === 'command') { blank(); line.append(searchPart(document, 'span', 'rb-se-name', `/${row.name}`)); if (row.detail) line.append(searchPart(document, 'span', 'rb-se-after', row.detail)); line.classList.toggle('rb-se-off', !row.usable); }
		else if (row.kind === 'calculation') { icon('symbol-operator'); line.append(searchPart(document, 'span', 'rb-se-name', `Result: ${row.value}`)); }
		else if (row.kind === 'git') { const parts = searchGitParts(row.item); icon(parts.icon); line.append(marked(parts.label, query)); if (parts.right) right(parts.right); }
		else { icon('run'); line.append(marked(row.label, query.startsWith('/') ? searchSlash(query).rest : query)); right('Debug(Enter) / Run(Shift+Enter)'); }
		line.addEventListener('mousedown', event => event.preventDefault());
		line.addEventListener('click', event => { chosen = index; mark(); void activate(event.shiftKey); });
		return line;
	};
	const drawFoot = () => {
		const row = rows[chosen], empty = !field.value.trim() && (tab !== 'all' || searched && !rows.length), isBare = !empty && !rows.length && !!field.value.trim() && !message, lost = isBare && searched;
		// "Nothing found." takes the place of the list and of the preview, but only when the search has ended.
		box.classList.toggle('rb-se-short', empty); list.hidden = empty || isBare; nothing.hidden = !isBare; nothingText.textContent = searched ? 'Nothing found.' : 'Searching…'; widen.hidden = !searched || everywhere || !hasPlaces(); instead.hidden = !searched || tab === 'all' || !hasPlaces(); foot.hidden = empty;
		note.hidden = empty || !choices.showNotifications || waiting !== revision; note.textContent = note.hidden ? '' : 'The Java files are still being read. More is found when that has ended.';
		path.textContent = message || (lost && isPartial ? 'Some files are too large, or too many, to be searched here. Find in Files searches all of them.' : row?.kind === 'found' ? row.item.type === 'text' ? row.item.description.replace(/:\d+$/u, '') : row.item.type === 'database' ? [row.item.container, row.item.label].filter(Boolean).join('.') : row.item.description : '');
		// A sum, a configuration and what is of Git have neither a path nor a link.
		link.hidden = tab === 'git' || !!row && ['calculation', 'configuration', 'git'].includes(row.kind);
		// An action row has Assign Shortcut in every tab, as in the originals.
		if (row && ['action', 'option', 'page'].includes(row.kind) || tab === 'actions' && !row) { link.textContent = 'Assign Shortcut Alt+Enter'; link.disabled = !canAssign(row); }
		else { link.textContent = 'Open In Right Split'; link.disabled = row?.kind !== 'found' || row.item.type === 'database'; }
		showPreview(empty || isBare);
	};
	// The preview of the chosen row: its file with the place in the middle, or the words of the originals when the row has no file.
	const showPreview = (hide: boolean) => {
		const shown = previewOn && tab !== 'actions' && tab !== 'git' && !hide;
		box.classList.toggle('rb-se-previewing', shown); lower.hidden = !shown;
		if (!shown) { preview?.show(undefined); return; }
		const row = rows[chosen], place = row?.kind === 'found' ? row.item.place : undefined;
		none.hidden = !!place; code.hidden = !place;
		if (!preview && place && !previewAsked) {
			previewAsked = true;
			void host.run<SePreview | undefined>(searchPreviewCommand, code).then(made => { if (closed) { made?.dispose(); return; } preview = made; drawFoot(); }).catch(() => undefined);
			return;
		}
		preview?.show(place);
	};
	const mark = () => { [...list.children].forEach((line, index) => { line.classList.toggle('rb-se-row-chosen', index === chosen); line.setAttribute('aria-selected', String(index === chosen)); }); (list.children[chosen] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' }); drawFoot(); };
	const draw = () => { const query = field.value; list.replaceChildren(...rows.map((row, index) => drawRow(row, index, query))); drawFoot(); };
	const choose = (index: number) => { if (!rows.length) return; chosen = Math.max(0, Math.min(rows.length - 1, index)); mark(); };

	// ---- The searches
	const localRows = (query: string): SeRow[] => {
		actions ??= searchActions(mode, host.menu, host.enabled);
		const own = searchMatches(actions.filter(action => action.enabled || disabledActions), query, action => action.label);
		const options = searchMatches([...fieldsNow().entries()].map(([, field]): SeRow => ({ kind: 'option', label: field.label.replace(/:\s*$/u, ''), field })), query, row => (row as { label: string }).label);
		const pages = searchMatches(host.pages().filter(page => !page.mode || page.mode === mode).map((page): SeRow => ({ kind: 'page', label: page.path.at(-1) ?? page.id, where: 'Settings', page: page.id })), query, row => (row as { label: string }).label);
		// An abbreviation brings its action to the top, also one that no menu has.
		const word = query.trim().toLocaleLowerCase(), named = (word ? host.abbreviations?.() ?? [] : []).filter(item => item.words.some(text => text.toLocaleLowerCase() === word)).map(item => {
			const isOf = (action: { command: string }) => { const target = mainMenuAction(action.command); return target.command === item.command && JSON.stringify(target.args) === JSON.stringify(item.args[0]); };
			return actions!.find(action => action.enabled && isOf(action)) ?? { kind: 'action' as const, label: item.label, group: '', enabled: host.enabled(item.command), command: item.command, args: item.args };
		});
		// The Actions tab forgives a slip when little has the word as it stands.
		const near = tab === 'actions' && choices.typoTolerant && own.length < 5 ? searchWithSlips(actions.filter(action => (action.enabled || disabledActions) && !own.includes(action)), query, action => action.label).slice(0, 20) : [];
		return [...named, ...own.filter(row => !named.includes(row)), ...near.filter(row => !named.includes(row)), ...options, ...pages];
	};
	const extensionTab = (): string | undefined => tab === 'actions' ? undefined : tab === 'symbols' && mode === 'database' ? 'symbols' : tab;
	const collect = async (query: string, now: number, more: Record<string, unknown> = {}, as = extensionTab()): Promise<SeFound[]> => {
		if (!as) return [];
		await host.ready('rocketbrain.searchEverywhere'); if (closed || now !== revision) return [];
		const answer = await host.run<SeAnswer>('rocketbrain.searchEverywhere.collect', { sessionId, revision: ++asked, query, tab: as, scope: everywhere ? 'all' : 'project',
			...as === 'all' ? { isBrief: true, withText: choices.showText && sources.has('Text'), withRecent: sources.has('Recent Files'), recentFirst: choices.recentFilesFirst && sources.has('Recent Files'), withEndpoints: mode === 'java' && sources.has('Endpoints') } : {},
			fileTypes: tab === 'text' && mask ? [mask] : [...fileTypes], symbolKinds: [...symbolKinds], textOptions: { ...textOptions }, ...as === 'database' || as === 'all' && mode === 'database' ? { databaseKinds: searchKindsOf(objectKinds) } : {},
			...as === 'database' ? { databaseSource: source, databaseWithout: [...without] } : {}, ...more });
		if (answer?.waiting === true && now === revision) waiting = now;
		if (now === revision) isPartial = answer?.partial === true;
		return closed || now !== revision || answer?.stale || !Array.isArray(answer?.items) ? [] : answer.items;
	};
	const configurationRows = async (word: string): Promise<SeRow[]> => {
		if (!configurations) { await host.ready('rocketbrain.java.workbench.runAnything'); configurations = await host.run<SeConfigurations>('rocketbrain.java.workbench.runAnythingCatalog').catch(() => undefined); }
		return searchMatches(configurations?.rows.filter(row => row.kind === 'configuration') ?? [], word, row => row.label).map((row): SeRow => ({ kind: 'configuration', label: row.label, id: row.id, session: configurations!.sessionId }));
	};
	const gitRows = async (word: string, kinds: readonly string[]): Promise<SeRow[]> => {
		if (word.length < 2 || !kinds.length) return [];
		await host.ready('rocketbrain.gitWindow.request');
		const answer = await host.run<{ value?: SearchGitFound[]; error?: string }>('rocketbrain.gitWindow.request', { op: 'searchEverywhere', text: word, kinds: kinds as SearchGitKind[] });
		if (answer?.error) throw Error(answer.error); return (Array.isArray(answer?.value) ? answer.value : []).map((item): SeRow => ({ kind: 'git', item }));
	};
	const slashRows = async (query: string, now: number): Promise<SeRow[]> => {
		const { name, rest, complete } = searchSlash(query);
		if (complete && (name === 'run' || name === 'debug')) {
			if (mode !== 'java') return [];
			return configurationRows(rest);
		}
		// The endpoints of the project; without a word all of them.
		if (complete && name === 'url' && mode === 'java') return (await collect(rest, now, {}, 'endpoints')).map(item => ({ kind: 'found', item }));
		if (complete && mode === 'database' && searchDatabaseKinds[name] !== undefined) {
			if (!rest) return [];
			const kinds = searchDatabaseKinds[name]!;
			return (await collect(rest, now, { databaseKinds: kinds.length ? kinds : searchObjectKinds.flatMap(([, , , own]) => own) }, 'database')).map(item => ({ kind: 'found', item }));
		}
		if (mode === 'java' && !complete) await configurationRows('');
		const own = searchSlashRows(mode, query, fieldsNow(), !!configurations?.rows.some(row => row.kind === 'configuration'));
		// An address such as /books/{id} is no command: the endpoints with it follow, as the ordinary results do in the originals.
		return mode === 'java' && tab === 'all' && query.trim().length > 2 && sources.has('Endpoints') ? [...own, ...(await collect(query.trim(), now, {}, 'endpoints').catch(() => [])).map((item): SeRow => ({ kind: 'found', item }))] : own;
	};
	let waiting = -1;
	// Whether the tab looks into the project alone and can look beyond it.
	const hasPlaces = () => tab !== 'actions' && tab !== 'database' && tab !== 'git';
	const foundRow = (item: SeFound): SeRow => ({ kind: 'found', item });
	// The rows of All: the value of a sum, files and symbols, three actions, the configurations, the other actions, Git and the texts.
	const allRows = (term: string, parts: { items: readonly SeFound[]; runs: readonly SeRow[]; git: readonly SeRow[] }): SeRow[] => {
		const isShown = (item: SeFound) => item.type === 'file' ? sources.has('Files') || !!item.recent : item.type === 'text' ? sources.has('Text') : item.type === 'symbol' ? sources.has(item.kind === 'endpoint' ? 'Endpoints' : item.kind === 'class' ? 'Classes' : 'Symbols') : true;
		const own = parts.items.filter(item => ['file', 'symbol', 'text', 'database'].includes(item.type) && isShown(item)), value = sources.has('Calculator') ? searchCalculation(term) : undefined;
		const actions = term.length >= 2 && sources.has('Actions') ? localRows(term).slice(0, 30) : [];
		return [...value === undefined ? [] : [{ kind: 'calculation' as const, value }], ...own.filter(item => item.type !== 'text').map(foundRow), ...actions.slice(0, 3), ...parts.runs, ...actions.slice(3), ...parts.git, ...own.filter(item => item.type === 'text').map(foundRow)];
	};
	// drawnFor: the search whose rows stand in the list. Rows that come later leave the chosen one chosen.
	let drawnFor = -1;
	const put = (now: number, made: readonly SeRow[], ended: boolean) => {
		const before = drawnFor === now && chosen ? searchRowKey(rows[chosen]) : ''; drawnFor = now; rows = made.slice(0, 120); chosen = Math.max(0, before ? rows.findIndex(row => searchRowKey(row) === before) : 0); searched = ended && waiting !== now; draw();
	};
	const collectAll = async (term: string, now: number): Promise<SeRow[]> => {
		const parts: { items: readonly SeFound[]; runs: readonly SeRow[]; git: readonly SeRow[] } = { items: [], runs: [], git: [] }, none = (): SeRow[] => [];
		const works: Promise<unknown>[] = [collect(term, now).then(items => { parts.items = items; })]; let left = 0;
		if (term.length >= 2) {
			if (mode === 'java' && sources.has('Run Configurations')) works.push(configurationRows(term).catch(none).then(list => { parts.runs = list; }));
			if (sources.has('Git')) works.push(gitRows(term, [...gitKinds]).catch(none).then(list => { parts.git = list; }));
		}
		const show = () => { if (!closed && now === revision && left) put(now, allRows(term, parts), false); };
		left = works.length; for (const work of works) void work.then(() => { left--; if (!choices.waitForAll) show(); }, () => { left = 0; });
		// What has not answered by then comes later.
		const late = term ? view.setTimeout(show, choices.waitTimeout) : undefined;
		try { await Promise.all(works); } finally { left = 0; if (late !== undefined) view.clearTimeout(late); }
		return allRows(term, parts);
	};
	const run = async (now: number) => {
		const query = field.value, term = query.trim();
		let found: SeRow[] = []; isPartial = false;
		if (widenedFor && !term.includes(widenedFor)) { widenedFor = ''; if (everywhere) { everywhere = false; drawHead(); } }
		try {
			if (term.startsWith('/') && (tab === 'all' || tab === 'database' || tab === 'actions')) found = await slashRows(query.trimStart(), now);
			else if (tab === 'actions') found = term ? localRows(term) : [];
			else if (tab === 'git') found = await gitRows(term, [...gitKinds]);
			else if (tab === 'all') found = await collectAll(term, now);
			else if (term) found = (await collect(term, now)).map(foundRow);
			// What only the libraries have is looked for there, and the box says so then.
			if (!found.length && term && !term.startsWith('/') && hasPlaces() && !everywhere && !isByHand && !closed && now === revision && waiting !== now) {
				const items = await collect(term, now, { scope: 'all' }), beyond = tab === 'all' ? allRows(term, { items, runs: [], git: [] }) : items.map(foundRow);
				if (beyond.length && !closed && now === revision) { found = beyond; everywhere = true; widenedFor = term; drawHead(); }
			}
			message = '';
		} catch (error) { if (closed || now !== revision) return; message = `Search failed: ${String(error instanceof Error ? error.message : error)}`; }
		if (closed || now !== revision) return;
		put(now, found, true);
		// Asks again while the Java server is not ready, as the list of the originals fills in when indexing ends.
		if (waiting === now) view.setTimeout(() => { if (!closed && now === revision) search(true); }, 2000);
	};
	const search = (now = false) => { if (closed) return; const own = ++revision; searched = false; if (timer) view.clearTimeout(timer); timer = view.setTimeout(() => { timer = undefined; void run(own); }, now ? 0 : tab === 'text' || tab === 'database' ? 260 : 120); drawFoot(); };

	// ---- Choosing a row
	// A result that did not open has taken no focus.
	const giveBack = () => { if (!document.activeElement || document.activeElement === document.body) previous?.focus?.(); };
	const activate = async (shift = false) => {
		const row = rows[chosen]; if (!row || opening || closed) return;
		if (row.kind === 'command') { if (!row.usable) return; field.value = `/${row.name} `; search(true); field.focus(); return; }
		if (row.kind === 'option') {
			if (!row.field) return;
			const on = !searchOptionOn(row.field, key => host.setting.get(key));
			try { await host.setting.set(row.field.key, searchOptionValue(row.field, on)); } catch (error) { message = `The option could not change: ${String(error instanceof Error ? error.message : error)}`; }
			draw(); return;
		}
		if (row.kind === 'action' && !row.enabled) return;
		// What is opened takes the focus itself. For the rest it goes back first: Settings and the dialogs return it where they found it.
		remember(field.value); opening = true; close(row.kind !== 'found' && row.kind !== 'git', true);
		try {
			if (row.kind === 'found') await host.run('rocketbrain.searchEverywhere.openResult', { sessionId, id: row.item.id });
			else if (row.kind === 'action') await host.run(row.command, ...row.args);
			else if (row.kind === 'page') await host.run('rocketbrain.desktop.settingsDialog', { page: row.page });
			else if (row.kind === 'configuration') await host.run('rocketbrain.java.workbench.runAnythingExecute', { sessionId: row.session, rowId: row.id, debug: !shift });
			else if (row.kind === 'calculation') await host.copy?.(row.value);
			// The Git window opens with the Log at the commit, that of a branch or a tag too.
			else if (row.kind === 'git') await host.run('rocketbrain.vcs.log.show', { commit: row.item.commit, root: row.item.repository });
		} catch { /* The command says what went wrong itself. */ } finally { opening = false; endSession(); giveBack(); }
	};
	const openSide = async () => {
		const row = rows[chosen]; if (row?.kind !== 'found' || row.item.type === 'database' || closed) return;
		remember(field.value); close(false, true);
		await host.run('rocketbrain.searchEverywhere.openResult', { sessionId, id: row.item.id, side: true }).catch(() => undefined);
		endSession(); giveBack();
	};
	// The window comes in the place of this one; a row that nothing runs yet has no action to give the keys to.
	const canAssign = (row: SeRow | undefined): row is Extract<SeRow, { kind: 'action' }> => row?.kind === 'action' && !!host.assign && !!row.command && !row.command.startsWith(mainMenuSpecUnavailablePrefix);
	const assign = async () => {
		const row = rows[chosen]; if (!canAssign(row) || closed) return;
		remember(field.value); close(false, true); await host.assign!(row.command, row.label); endSession(); giveBack();
	};
	link.addEventListener('click', () => { if (!link.disabled) void (rows[chosen]?.kind === 'action' ? assign() : openSide()); });
	historyButton.addEventListener('click', () => openPopup(historyButton, target => {
		const saved = history(); if (!saved.length) target.append(searchPart(document, 'div', 'rb-se-popup-empty', 'No recent searches'));
		for (const text of saved) { const item = searchPart(document, 'button', 'rb-se-popup-row', text); item.type = 'button'; item.addEventListener('click', () => { field.value = text; closePopup(); search(true); field.focus(); }); target.append(item); }
	}));
	widen.addEventListener('click', () => { setPlaces(true); drawHead(); search(true); field.focus(); });
	instead.addEventListener('click', () => { const text = field.value.trim(); close(false); void host.run('rocketbrain.desktop.findInFilesDialog', { text }); });
	field.addEventListener('input', () => search());
	box.addEventListener('keydown', event => {
		// The keys typed in the preview are the editor's.
		if (lower.contains(event.target as Node) && event.key !== 'Escape') return;
		if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (popup) closePopup(); else close(); return; }
		if (event.key === 'Shift' && !event.ctrlKey && !event.altKey) {
			// Shift twice is Search Everywhere: on All it takes in all places or leaves them out, and from another tab it goes to All.
			const now = Date.now(), isTwice = now - lastShift < 550; lastShift = isTwice ? 0 : now; if (!isTwice || event.repeat) return;
			event.preventDefault(); if (tab === 'all') { setPlaces(!everywhere); drawHead(); search(true); } else turn('all'); return;
		}
		if (event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); const index = tabs.findIndex(([id]) => id === tab); turn(tabs[(index + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length][0]); return; }
		if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') { event.preventDefault(); event.stopPropagation(); turn('actions'); return; }
		if (event.ctrlKey && event.key.toLowerCase() === 'n') { event.preventDefault(); event.stopPropagation(); turn(event.altKey ? 'symbols' : event.shiftKey ? 'files' : mode === 'java' ? 'classes' : 'database'); return; }
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); choose(event.ctrlKey ? event.key === 'ArrowDown' ? rows.length - 1 : 0 : chosen + (event.key === 'ArrowDown' ? 1 : -1)); return; }
		if (event.key === 'PageDown' || event.key === 'PageUp') { event.preventDefault(); choose(chosen + (event.key === 'PageDown' ? 20 : -20)); return; }
		if (event.key === 'Enter' && event.altKey && canAssign(rows[chosen])) { event.preventDefault(); event.stopPropagation(); void assign(); return; }
		if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); void activate(event.shiftKey); }
	});
	field.value = options.query ?? searchRemembered[mode]; drawHead(); search(true); field.focus(); if (options.query === undefined) field.select?.();
}

/** The editor of Preview: the file of a row, its place marked and in the middle. It can be edited, as the preview of the Find window. */
export function connectSearchPreview(): { dispose(): void } {
	return CommandsRegistry.registerCommand(searchPreviewCommand, (accessor: ServicesAccessor, into: HTMLElement): SePreview | undefined => {
		const texts = accessor.get(ITextModelService), make = accessor.get(IInstantiationService);
		if (!into?.ownerDocument || !texts || !make) return undefined;
		let services: IInstantiationService | undefined, editor: CodeEditorWidget | undefined, held: { uri: string; dispose(): void } | undefined, turn = 0, gone = false, shown = '';
		let marks: ReturnType<CodeEditorWidget['createDecorationsCollection']> | undefined;
		const put = (place: SePlace) => {
			const model = editor?.getModel(); if (!editor || !model) return;
			const last = model.getLineCount(), line = Math.min(Math.max(1, place.line), last), endLine = Math.min(Math.max(line, place.endLine), last);
			const range = { startLineNumber: line, startColumn: Math.max(1, place.column), endLineNumber: endLine, endColumn: Math.min(Math.max(1, place.endColumn), model.getLineMaxColumn(endLine)) };
			// A mark over the whole text (the definition of a table) colors its lines to the edge, without the empty line after its end, and starts at the top.
			const whole = place.whole === true, wholeEnd = whole && range.endColumn === 1 && endLine > 1 ? endLine - 1 : endLine;
			marks?.clear(); marks = editor.createDecorationsCollection(!place.mark ? [] : whole
				? [{ range: { ...range, endLineNumber: wholeEnd, endColumn: 1 }, options: { description: 'rocketbrain-search-preview', isWholeLine: true, className: 'rb-se-preview-found' } }]
				: [{ range, options: { description: 'rocketbrain-search-preview', inlineClassName: 'rb-se-preview-found' } }]);
			editor.setPosition({ lineNumber: line, column: range.startColumn });
			if (whole) editor.setScrollTop(0); else editor.revealRangeInCenter(range);
		};
		return {
			show: place => {
				const own = ++turn, key = place ? JSON.stringify(place) : '';
				if (!place) { shown = ''; marks?.clear(); editor?.setModel(null); held?.dispose(); held = undefined; return; }
				if (key === shown) return; shown = key;
				if (held?.uri === place.uri) { put(place); return; }
				void texts.createModelReference(URI.parse(place.uri)).then((found: { object: { textEditorModel: Parameters<CodeEditorWidget['setModel']>[0] }; dispose(): void }) => {
					if (gone || own !== turn) { found.dispose(); return; }
					editor ??= (services ??= previewServices(make)).createInstance(CodeEditorWidget, into, { minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, lineNumbersMinChars: 3, folding: false, glyphMargin: false,
						codeLens: false, inlayHints: { enabled: 'off' }, overviewRulerLanes: 0, stickyScroll: { enabled: false }, fixedOverflowWidgets: true, renderLineHighlight: 'gutter' }, {});
					marks?.clear(); editor.setModel(found.object.textEditorModel); held?.dispose(); held = { uri: place.uri, dispose: () => found.dispose() }; put(place);
				}).catch(() => { if (!gone && own === turn) { shown = ''; editor?.setModel(null); held?.dispose(); held = undefined; } });
			},
			dispose: () => { gone = true; marks?.clear(); editor?.setModel(null); editor?.dispose(); services?.dispose(); held?.dispose(); held = undefined; },
		};
	});
}
// END ROCKETBRAIN SEARCH EVERYWHERE
