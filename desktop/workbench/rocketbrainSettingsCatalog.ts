import { colorSchemePageOrder } from './rocketbrainColorSchemeData.js';
import { languageStyleCatalog } from './rocketbrainCodeStyleLanguagePages.js';
import { inlayHintSettingKeys, inlayHintsText } from './rocketbrainInlayHintsPage.js';
import { inspectionsText } from './rocketbrainInspectionsPage.js';
import { disabledIntentionsKey, intentionsText } from './rocketbrainIntentionsPage.js';
import { recordedPageId, recordedPageSettings, recordedPageText, recordedSettingsPages } from './rocketbrainRecordedPages.js';
import { sqlCodeStyleSearchText } from './rocketbrainSqlCodeStylePage.js';
import { readerModeKeys, renderAllCommentsKey } from './rocketbrainSystemSettingsPages.js';
// BEGIN ROCKETBRAIN SETTINGS CATALOG
export interface RocketbrainQuickListItem { command?: string; separator?: true }
export interface RocketbrainQuickList { id: string; name: string; description: string; items: RocketbrainQuickListItem[] }
export const quickListsSetting = 'rocketbrain.workbench.quickLists';
export const quickListCommandPrefix = 'rocketbrain.quickList.open.';
export type FileColorAssociation = { scopeId: string; color: string };
export type FileColorsState = { enabled: boolean; editorTabs: boolean; projectView: boolean; associations: FileColorAssociation[] };
// The colors and scopes the originals offer (orig-idea/settings-file-colors-color-popup-0286.png and -add-0286.png,
// orig-dg/settings-file-colors-add-0287.png). A color is one of these names or a color of the user's own as #rrggbb.
export const fileColorNames: readonly { id: string; label: string }[] = ['Blue', 'Gray', 'Green', 'Orange', 'Rose', 'Violet', 'Yellow']
	.map(label => ({ id: label.toLowerCase(), label }));
export const fileColorBuiltInScopes: readonly { id: string; label: string; icon: string; indent?: boolean; mode?: 'java' }[] = [
	{ id: 'project-files', label: 'Project Files', icon: 'folder', mode: 'java' },
	{ id: 'all', label: 'All', icon: 'target' },
	{ id: 'non-project', label: 'Non-Project Files', icon: 'target' },
	{ id: 'scratches', label: 'Scratches and Consoles', icon: 'list-flat' },
	{ id: 'production', label: 'Production', icon: 'folder-library', indent: true, mode: 'java' },
	{ id: 'tests', label: 'Tests', icon: 'beaker', indent: true, mode: 'java' },
	{ id: 'markdown', label: 'Markdown', icon: 'target' },
	{ id: 'open-files', label: 'Open Files', icon: 'files' },
];
// The rows a new project starts with: IntelliJ IDEA also colors Tests (orig-idea and orig-dg/settings-file-colors-0227.png).
export const defaultFileColors = (mode: 'java' | 'database' = 'java'): FileColorsState => ({ enabled: true, editorTabs: true, projectView: true,
	associations: [{ scopeId: 'non-project', color: 'yellow' }, ...(mode === 'java' ? [{ scopeId: 'tests', color: 'green' }] : [])] });
export function readFileColors(value: string | null | undefined, mode: 'java' | 'database' = 'java'): FileColorsState {
	if (!value || value.length > 8192) return defaultFileColors(mode);
	let raw: unknown;
	try { raw = JSON.parse(value); } catch { return defaultFileColors(mode); }
	if (!raw || typeof raw !== 'object') return defaultFileColors(mode);
	const state = raw as Partial<FileColorsState>;
	if (typeof state.enabled !== 'boolean' || typeof state.editorTabs !== 'boolean' ||
		!Array.isArray(state.associations) || state.associations.length > 64) return defaultFileColors(mode);
	const associations: FileColorAssociation[] = [];
	for (const item of state.associations) {
		// Before 0.287.0 the one scope of the page was called Files.
		const scopeId = item?.scopeId === 'files' ? 'project-files' : item?.scopeId;
		if (typeof scopeId !== 'string' || typeof item.color !== 'string' ||
			!(fileColorBuiltInScopes.some(scope => scope.id === scopeId) || /^scope:[A-Za-z0-9_-]{1,80}$/.test(scopeId)) ||
			!(fileColorNames.some(name => name.id === item.color) || /^#[0-9a-fA-F]{6}$/.test(item.color))) return defaultFileColors(mode);
		associations.push({ scopeId, color: item.color.toLowerCase() });
	}
	return { enabled: state.enabled, editorTabs: state.editorTabs, projectView: state.projectView !== false, associations };
}
export const copyFileColors = (state: FileColorsState): FileColorsState => ({ ...state,
	associations: state.associations.map(item => ({ ...item })) });
export const quickListActionNumber = (index: number): string => index < 10 ? String(index) : String.fromCharCode(65 + index - 10);
export function readQuickLists(value: unknown): RocketbrainQuickList[] {
	if (!Array.isArray(value)) return [];
	const lists: RocketbrainQuickList[] = [], ids = new Set<string>();
	for (const entry of value.slice(0, 32)) {
		if (!entry || typeof entry !== 'object') continue;
		const raw = entry as Partial<RocketbrainQuickList>;
		if (typeof raw.id !== 'string' || !/^ql-[a-z0-9-]{8,60}$/.test(raw.id) || ids.has(raw.id) ||
			typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 80 ||
			typeof raw.description !== 'string' || raw.description.length > 200 || !Array.isArray(raw.items)) continue;
		const items: RocketbrainQuickListItem[] = [];
		for (const item of raw.items.slice(0, 36)) {
			if (!item || typeof item !== 'object') continue;
			if ((item as RocketbrainQuickListItem).separator === true) items.push({ separator: true });
			else if (typeof (item as RocketbrainQuickListItem).command === 'string' &&
				/^[A-Za-z0-9_.-]{1,180}$/.test((item as RocketbrainQuickListItem).command!) &&
				!(item as RocketbrainQuickListItem).command!.startsWith(quickListCommandPrefix)) {
				items.push({ command: (item as RocketbrainQuickListItem).command });
			}
		}
		ids.add(raw.id);
		lists.push({ id: raw.id, name: raw.name.trim(), description: raw.description.trim(), items });
	}
	return lists;
}
export interface SettingField {
	key: string; label: string; kind: 'checkbox' | 'number' | 'select' | 'text' | 'button' | 'caption' | 'list';
	description?: string; options?: { value: string; label: string; disabled?: boolean; description?: string }[];
	min?: number; max?: number;
	source?: 'layout' | 'application'; valueType?: 'boolean' | 'number'; disabled?: boolean;
	section?: string;
	// With valueType boolean the two are "true" and "false": a row that is on while the setting is off.
	toggleValues?: { enabled: string; disabled: string };
	// A select shown as radio buttons; a parent places the row under one choice of another radio row.
	radio?: boolean; parent?: { key: string; value: string };
	// The explanation stays under the row, as the original shows it, and may end with a link (Code Style).
	showDescription?: boolean; descriptionLink?: string;
	// A row without Rocketbrain behavior shows the value recorded in the original and is disabled; it has no stored setting.
	fixed?: boolean | string;
	// Layout as in the original form: the right column of a two-column group, on the line of the row before, indented under the
	// row before, the name kept for screen readers only, and a help mark with the original tooltip.
	column?: 'right'; inline?: boolean; indent?: boolean; bare?: boolean; help?: string;
	// Radio buttons on the line of their name, and a word after the value (seconds).
	horizontal?: boolean; suffix?: string;
	// The attribute of Editor > Color Scheme that the link behind a caption shows: the page and the row in its tree.
	colors?: { page: string; row: string };
	// A row that only one original shows (DataGrip names a row differently or leaves it out).
	mode?: 'java' | 'database';
	// Rows that share a group and sit under no heading are laid out in two columns (Notifications: the group list on the left,
	// its options on the right). A list shows the buttons of its own toolbar.
	group?: string; tools?: { label: string; icon: string }[];
	// A list whose entries each have their own rows beside it (Query Execution: Execute, Execute (2), Execute (3)); entry
	// names the entry a row belongs to. A line goes before a row with a separator.
	items?: { label: string; hint?: string }[]; entry?: number; separator?: boolean;
	// A list of check boxes under centered group titles, each after its icon (Gutter Icons). A row with a key stages that setting;
	// the others show the recorded mark and are disabled.
	checks?: { group: string; label: string; checked: boolean; icon?: string; key?: string }[];
	// The template tree of Postfix Completion, drawn by rocketbrainPostfixPage.ts; the field's key holds the templates turned off.
	templates?: boolean;
	// The template tree of Live Templates, drawn by rocketbrainLiveTemplatesPage.ts; the key holds what differs from the built-in ones.
	liveTemplates?: boolean;
	// The groups and tools of External Tools, drawn by rocketbrainExternalTools.ts.
	externalTools?: boolean;
	csvFormats?: boolean;
	// The patterns of User Parameters, drawn by rocketbrainUserParameters.ts.
	userParameters?: boolean;
	// The aliases somebody has set for tables, drawn by rocketbrainAliasTable.ts in the place of those patterns.
	aliases?: boolean;
	// The names of Exclude from auto-import and completion, drawn by rocketbrainImportHint.ts.
	excludedNames?: boolean;
	// The original's name has no colon after it (Postfix Completion: Expand templates with).
	unpunctuated?: boolean;
	// A Reset link after the value puts this value back (Query Files and Consoles: Default file name, Template).
	reset?: string;
	// Buttons under the value, each putting its word in at the caret (Template: $NAME$, $DATASOURCE$), with the help mark after them.
	variables?: string[];
	// A caption that shows the template of the field with this key filled in with sample values, as the editor tab would show it.
	preview?: string;
	// The select also lists the current value when it is not one of the options (a theme from elsewhere).
	addCurrent?: boolean;
	// The first two families of terminal.integrated.fontFamily share one draft.
	terminalFont?: 0 | 1;
	// The width of the value box or list in the original form, in pixels; rows that follow each other with align put their values
	// in one column after the longest name (Editor > General: Scroll Offset).
	width?: number; align?: boolean;
	// The outer height of a list box in the original form, in pixels (Custom aliases).
	height?: number;
	// The space between a row on the line of the row before and that row, in pixels, where the original puts it closer than the
	// usual 16 px (Soft-wrap these files: [*.md; *.txt]).
	gap?: number;
	// A list whose entries are the setting's strings: Add asks for one more, Remove drops the selected one (Auto Import: static
	// members in completion).
	editable?: boolean;
	// What an empty list shows in its middle (Output Console: Fold nothing).
	emptyText?: string;
	// The original number field is a spinner with up and down buttons; the other number fields of the originals are plain text
	// fields (orig-dg/settings-editor-appearance-0229.json: Levels to highlight and Opacity).
	spinner?: boolean;
	// An empty value removes the setting, so the value it inherits applies (File Encodings: <Default>).
	unsetWhenEmpty?: boolean;
	// Checking the row removes the setting, so the default applies again (Show suggestions as you type: on in code, off in
	// comments and strings); clearing it stores false.
	unsetWhenChecked?: boolean;
	// The language the value applies to: the row reads and writes the setting for that language only, and is on unless the
	// language turns it off (Sticky Lines: Java), or off unless the language turns it on when the setting is off by default
	// (Breadcrumbs: Java).
	override?: string;
	// Clearing the row removes the setting, so the default applies again (Breadcrumbs: a language box).
	unsetWhenUnchecked?: boolean;
	// What a pattern gives stands behind the value (rocketbrainFormatSample.ts); fonts offers the fonts of a grid.
	sample?: 'number' | 'date' | 'time' | 'timeZone' | 'datetime' | 'datetimeZone'; fonts?: boolean;
	// The check box on the page the row depends on: the row is usable only while that box is checked (Maximum number of lines).
	// With "key=value" it is a list, and the row is usable only while that value is chosen (Apply to files created outside).
	requires?: string;
	// Rows that follow each other with cells share one grid, filled column by column with this many rows (the language boxes).
	cells?: number;
	// A caption drawn as the originals' comment text, smaller and dimmed (Configure a custom model in).
	comment?: boolean;
	// Space in px above the group heading this row starts, where the original keeps a group closer or further than usual.
	sectionGap?: number;
	// The group heading this row starts is indented under the caption before it, and its rows one step further (Code Folding:
	// Fold by default:, then General).
	sectionIndent?: boolean;
	// Extra space in px above the row, where the original ends a nested group before it (Mark position changes). The spacer is a
	// row of its own, so even 0 moves the row down by the gap between rows (Postfix Completion starts 6 px lower).
	spaceBefore?: number;
	// Space in px taken off above the line this row starts, where the original keeps a check box and the list on its line as close
	// to the row before as two plain rows (Tools > Terminal: Show completion popup with: [Ctrl+Space]). A row on a line of its own
	// moves up by itself (Terminal engine, closer to the page title than other first rows).
	lift?: number;
	// A second check box of the value a check box with toggleValues writes: while the first is checked, this one picks between two
	// of its values (Version Control > Confirmation: in the gutter, and also in the error stripe).
	pairValues?: { checked: string; unchecked: string };
	// A button at the right end of its line (Version Control > Changelists: Clear under the ignored list).
	end?: boolean;
}
export interface SettingsPage {
	id: string; path: string[]; fields: SettingField[]; note?: string; mode?: 'java' | 'database';
	newProjectOnly?: boolean; desktopOnly?: boolean;
	// Space in px under the page note, where the original's note is a label row rather than a comment (Inline).
	noteGap?: number;
	// The names of rows a page draws itself, for the search field.
	searchText?: () => string;
}
const colorSchemePaths = (mode: 'java' | 'database') => colorSchemePageOrder[mode].map(name => `Editor > Color Scheme > ${name}`);
// The Settings tree as recorded in IntelliJ IDEA 2026.3 (java) and DataGrip 2026.3 (database), every row expanded
// (orig-idea and orig-dg/sweep-0287/index.json). Pages are listed in this order.
export const settingsTreeOrder: Record<'java' | 'database', readonly string[]> = {
	java: [
		'Appearance & Behavior', 'Appearance & Behavior > Appearance', 'Appearance & Behavior > Accessibility',
		'Appearance & Behavior > Menus and Toolbars', 'Appearance & Behavior > System Settings',
		'Appearance & Behavior > System Settings > Data Sharing', 'Appearance & Behavior > System Settings > Date Formats',
		'Appearance & Behavior > System Settings > HTTP Proxy', 'Appearance & Behavior > System Settings > Language and Region',
		'Appearance & Behavior > System Settings > Passwords', 'Appearance & Behavior > System Settings > Process Elevation',
		'Appearance & Behavior > System Settings > Server Certificates', 'Appearance & Behavior > System Settings > Updates',
		'Appearance & Behavior > File Colors', 'Appearance & Behavior > Scopes', 'Appearance & Behavior > Notifications',
		'Appearance & Behavior > Data Editor and Viewer', 'Appearance & Behavior > Quick Lists',
		'Appearance & Behavior > Required Plugins', 'Appearance & Behavior > Trusted Locations',
		'Appearance & Behavior > Path Variables', 'Appearance & Behavior > Presentation Assistant', 'Keymap', 'Editor',
		'Editor > General', 'Editor > General > Auto Import', 'Editor > General > Appearance', 'Editor > General > Breadcrumbs',
		'Editor > General > Code Completion', 'Editor > General > Code Completion > Popup',
		'Editor > General > Code Completion > Inline', 'Editor > General > Code Folding', 'Editor > General > Console',
		'Editor > General > Editor Tabs', 'Editor > General > Gutter Icons', 'Editor > General > Postfix Completion',
		'Editor > General > Smart Keys', 'Editor > General > Smart Keys > YAML', 'Editor > General > Smart Keys > JSON',
		'Editor > General > Smart Keys > Markdown', 'Editor > General > Smart Keys > HTML/CSS',
		'Editor > General > Smart Keys > JavaScript', 'Editor > General > Sticky Lines', 'Editor > Code Editing', 'Editor > Font',
		'Editor > Color Scheme', ...colorSchemePaths('java'), 'Editor > Code Style', 'Editor > Code Style > Java',
		'Editor > Code Style > Kotlin', 'Editor > Code Style > EditorConfig',
		'Editor > Code Style > Gradle Declarative Configuration', 'Editor > Code Style > Groovy', 'Editor > Code Style > HTML',
		'Editor > Code Style > HTTP Request', 'Editor > Code Style > JavaScript', 'Editor > Code Style > JSON',
		'Editor > Code Style > Markdown', 'Editor > Code Style > Mermaid', 'Editor > Code Style > Properties',
		'Editor > Code Style > Shell Script', 'Editor > Code Style > Style Sheets', 'Editor > Code Style > Style Sheets > CSS',
		'Editor > Code Style > TOML', 'Editor > Code Style > TypeScript', 'Editor > Code Style > XML',
		'Editor > Code Style > YAML', 'Editor > Code Style > Other File Types', 'Editor > Inspections',
		'Editor > File and Code Templates', 'Editor > File Encodings', 'Editor > Live Templates', 'Editor > File Types',
		'Editor > Copyright', 'Editor > Copyright > Copyright Profiles', 'Editor > Copyright > Formatting',
		'Editor > Copyright > Formatting > CSS', 'Editor > Copyright > Formatting > DTD',
		'Editor > Copyright > Formatting > Groovy', 'Editor > Copyright > Formatting > HTML',
		'Editor > Copyright > Formatting > Java', 'Editor > Copyright > Formatting > JavaScript',
		'Editor > Copyright > Formatting > Kotlin', 'Editor > Copyright > Formatting > Properties',
		'Editor > Copyright > Formatting > Shell Script', 'Editor > Copyright > Formatting > SPI',
		'Editor > Copyright > Formatting > SVG', 'Editor > Copyright > Formatting > TypeScript',
		'Editor > Copyright > Formatting > XHTML', 'Editor > Copyright > Formatting > XML', 'Editor > Inlay Hints',
		'Editor > Emmet', 'Editor > Emmet > CSS', 'Editor > Emmet > HTML', 'Editor > Emmet > JSX', 'Editor > Intentions',
		'Editor > Language Injections', 'Editor > Language Injections > Advanced', 'Editor > Natural Languages',
		'Editor > Natural Languages > Grammar and Style', 'Editor > Natural Languages > Spelling', 'Editor > Reader Mode',
		'Editor > TextMate Bundles', 'Editor > TODO', 'Plugins', 'Version Control', 'Version Control > Changelists',
		'Version Control > Commit', 'Version Control > Confirmation', 'Version Control > Directory Mappings',
		'Version Control > File Status Colors', 'Version Control > Issue Navigation', 'Version Control > Shelf',
		'Version Control > Git', 'Version Control > GitHub', 'Version Control > GitLab', 'Build, Execution, Deployment',
		'Build, Execution, Deployment > Build Tools', 'Build, Execution, Deployment > Build Tools > Maven',
		'Build, Execution, Deployment > Build Tools > Maven > Archetype Catalogs',
		'Build, Execution, Deployment > Build Tools > Maven > Ignored Files',
		'Build, Execution, Deployment > Build Tools > Maven > Importing',
		'Build, Execution, Deployment > Build Tools > Maven > Repositories',
		'Build, Execution, Deployment > Build Tools > Maven > Runner',
		'Build, Execution, Deployment > Build Tools > Maven > Running Tests',
		'Build, Execution, Deployment > Build Tools > Gradle', 'Build, Execution, Deployment > Build Tools > Gant',
		'Build, Execution, Deployment > Compiler', 'Build, Execution, Deployment > Compiler > Annotation Processors',
		'Build, Execution, Deployment > Compiler > Excludes', 'Build, Execution, Deployment > Compiler > Groovy Compiler',
		'Build, Execution, Deployment > Compiler > Java Compiler', 'Build, Execution, Deployment > Compiler > Kotlin Compiler',
		'Build, Execution, Deployment > Compiler > RMI Compiler', 'Build, Execution, Deployment > Compiler > Validation',
		'Build, Execution, Deployment > Coverage', 'Build, Execution, Deployment > Debugger',
		'Build, Execution, Deployment > Debugger > Async Stack Traces', 'Build, Execution, Deployment > Debugger > Data Views',
		'Build, Execution, Deployment > Debugger > Data Views > Java',
		'Build, Execution, Deployment > Debugger > Data Views > Java Type Renderers',
		'Build, Execution, Deployment > Debugger > Data Views > JavaScript', 'Build, Execution, Deployment > Debugger > HotSwap',
		'Build, Execution, Deployment > Debugger > Stepping', 'Build, Execution, Deployment > Docker',
		'Build, Execution, Deployment > Docker > Console', 'Build, Execution, Deployment > Docker > Docker Compose',
		'Build, Execution, Deployment > Docker > Docker Registry', 'Build, Execution, Deployment > Remote Jar Repositories',
		'Languages & Frameworks', 'Languages & Frameworks > JavaFX', 'Languages & Frameworks > JavaScript',
		'Languages & Frameworks > JavaScript > Code Quality Tools',
		'Languages & Frameworks > JavaScript > Code Quality Tools > ESLint',
		'Languages & Frameworks > JavaScript > Code Quality Tools > JSHint', 'Languages & Frameworks > JavaScript > Libraries',
		'Languages & Frameworks > JavaScript > Prettier', 'Languages & Frameworks > JavaScript > Storybook',
		'Languages & Frameworks > JavaScript > Vite', 'Languages & Frameworks > JavaScript > Webpack',
		'Languages & Frameworks > JavaScript Runtime', 'Languages & Frameworks > JVM Logging', 'Languages & Frameworks > Kotlin',
		'Languages & Frameworks > Kotlin > Kotlin Scripting', 'Languages & Frameworks > Ktor',
		'Languages & Frameworks > Language Servers', 'Languages & Frameworks > Lombok', 'Languages & Frameworks > Markdown',
		'Languages & Frameworks > Mermaid', 'Languages & Frameworks > OpenAPI Specifications',
		'Languages & Frameworks > Schemas and DTDs', 'Languages & Frameworks > Schemas and DTDs > Default XML Schemas',
		'Languages & Frameworks > Schemas and DTDs > JSON Schema Mappings',
		'Languages & Frameworks > Schemas and DTDs > Remote JSON Schemas',
		'Languages & Frameworks > Schemas and DTDs > XML Catalog', 'Languages & Frameworks > Style Sheets',
		'Languages & Frameworks > Style Sheets > Stylelint', 'Languages & Frameworks > Template Data Languages',
		'Languages & Frameworks > TypeScript', 'Languages & Frameworks > TypeScript > TSLint', 'Languages & Frameworks > XSLT',
		'Languages & Frameworks > XSLT File Associations', 'AI', 'AI > Air', 'AI > Air > Accounts', 'AI > Air > Sessions',
		'AI > Air > Agent UI', 'AI > Air > Chat', 'AI > Air > MCP Servers', 'AI > Air > Code Notes', 'AI > Air > Commit Message',
		'AI > Air > Worktree', 'AI > MCP Server', 'AI > MCP Server > Exposed Tools', 'AI > Skills', 'Tools',
		'Tools > Actions on Save', 'Tools > Compose Resources', 'Tools > CSV Formats', 'Tools > Diagrams', 'Tools > Diff & Merge',
		'Tools > Diff & Merge > External Diff Tools', 'Tools > External Tools', 'Tools > Features Suggester',
		'Tools > Features Trainer', 'Tools > HTTP Client', 'Tools > Qodana', 'Tools > Shared Indexes', 'Tools > Startup Tasks',
		'Tools > Terminal', 'Tools > Web Browsers and Preview', 'Tools > XPath Viewer', 'Backup and Sync', 'Advanced Settings',
	],
	database: [
		'Database', 'Database > Query Execution', 'Database > Query Execution > Output and Results',
		'Database > Query Execution > User Parameters', 'Database > Data Editor and Viewer', 'Database > Database Explorer',
		'Database > CSV Formats', 'Database > AI Tools', 'Database > Query Files and Consoles', 'Database > SQL Dialects',
		'Database > SQL Resolution Scopes', 'Database > Other', 'Appearance & Behavior', 'Appearance & Behavior > Appearance',
		'Appearance & Behavior > Accessibility', 'Appearance & Behavior > Menus and Toolbars',
		'Appearance & Behavior > System Settings', 'Appearance & Behavior > System Settings > Data Sharing',
		'Appearance & Behavior > System Settings > Date Formats', 'Appearance & Behavior > System Settings > HTTP Proxy',
		'Appearance & Behavior > System Settings > Kerberos Authentication',
		'Appearance & Behavior > System Settings > Language and Region', 'Appearance & Behavior > System Settings > Passwords',
		'Appearance & Behavior > System Settings > Server Certificates', 'Appearance & Behavior > System Settings > Updates',
		'Appearance & Behavior > File Colors', 'Appearance & Behavior > Scopes', 'Appearance & Behavior > Notifications',
		'Appearance & Behavior > Data Editor and Viewer', 'Appearance & Behavior > Quick Lists',
		'Appearance & Behavior > Required Plugins', 'Appearance & Behavior > Trusted Locations',
		'Appearance & Behavior > Path Variables', 'Appearance & Behavior > Presentation Assistant', 'Keymap', 'Editor',
		'Editor > General', 'Editor > General > Auto Import', 'Editor > General > Appearance', 'Editor > General > Breadcrumbs',
		'Editor > General > Code Completion', 'Editor > General > Code Completion > Popup',
		'Editor > General > Code Completion > Inline', 'Editor > General > Code Folding', 'Editor > General > Editor Tabs',
		'Editor > General > Gutter Icons', 'Editor > General > Output Console', 'Editor > General > Postfix Completion',
		'Editor > General > Smart Keys', 'Editor > General > Smart Keys > YAML', 'Editor > General > Smart Keys > JSON',
		'Editor > General > Smart Keys > Markdown', 'Editor > General > Smart Keys > HTML/CSS',
		'Editor > General > Smart Keys > SQL', 'Editor > General > Sticky Lines', 'Editor > Code Editing', 'Editor > Font',
		'Editor > Color Scheme', ...colorSchemePaths('database'), 'Editor > Code Style', 'Editor > Code Style > SQL',
		'Editor > Code Style > SQL > General', 'Editor > Code Style > SQL > SQL:2016, Generic',
		'Editor > Code Style > SQL > Apache Derby', 'Editor > Code Style > SQL > Db2', 'Editor > Code Style > SQL > H2',
		'Editor > Code Style > SQL > HSQLDB', 'Editor > Code Style > SQL > MS SQL Server, MS Azure',
		'Editor > Code Style > SQL > MySQL, MariaDB', 'Editor > Code Style > SQL > Oracle',
		'Editor > Code Style > SQL > PostgreSQL, Greenplum, Redshift', 'Editor > Code Style > SQL > SQLite',
		'Editor > Code Style > SQL > Sybase ASE', 'Editor > Code Style > HTML', 'Editor > Code Style > JSON',
		'Editor > Code Style > Markdown', 'Editor > Code Style > Mermaid', 'Editor > Code Style > XML',
		'Editor > Code Style > YAML', 'Editor > Code Style > Other File Types', 'Editor > Inspections',
		'Editor > File and Code Templates', 'Editor > File Encodings', 'Editor > Live Templates', 'Editor > File Types',
		'Editor > Inlay Hints', 'Editor > Duplicates', 'Editor > Intentions', 'Editor > Language Injections',
		'Editor > Natural Languages', 'Editor > Natural Languages > Grammar and Style', 'Editor > Natural Languages > Spelling',
		'Editor > Reader Mode', 'Editor > TextMate Bundles', 'Editor > TODO', 'Plugins', 'Version Control',
		'Version Control > Changelists', 'Version Control > Commit', 'Version Control > Confirmation',
		'Version Control > Directory Mappings', 'Version Control > File Status Colors', 'Version Control > Issue Navigation',
		'Version Control > Shelf', 'Version Control > Git', 'Languages', 'Languages > Markdown', 'Languages > Mermaid',
		'Languages > Schemas and DTDs', 'Languages > Schemas and DTDs > Default XML Schemas',
		'Languages > Schemas and DTDs > JSON Schema Mappings', 'Languages > Schemas and DTDs > Remote JSON Schemas',
		'Languages > Schemas and DTDs > XML Catalog', 'Languages > XSLT', 'Languages > XSLT File Associations', 'AI', 'AI > Air',
		'AI > Air > Accounts', 'AI > Air > Sessions', 'AI > Air > Agent UI', 'AI > Air > Chat', 'AI > Air > MCP Servers',
		'AI > Air > Code Notes', 'AI > Air > Commit Message', 'AI > Air > Worktree', 'AI > MCP Server',
		'AI > MCP Server > Exposed Tools', 'AI > Skills', 'Tools', 'Tools > Build Tools', 'Tools > Actions on Save',
		'Tools > Coverage', 'Tools > Debugger', 'Tools > Debugger > Data Views', 'Tools > Debugger > Stepping', 'Tools > Diagrams',
		'Tools > Diff & Merge', 'Tools > Diff & Merge > External Diff Tools', 'Tools > External Tools',
		'Tools > Features Suggester', 'Tools > Features Trainer', 'Tools > Rsync', 'Tools > SSH Configurations',
		'Tools > Terminal', 'Tools > Web Browsers and Preview', 'Tools > XPath Viewer', 'Backup and Sync', 'Advanced Settings',
	],
};
// Sorts pages into the recorded tree order. A page the original does not have goes after everything the original lists
// under the nearest group it has, or to the end when the original has none of its groups.
export function orderSettingsPages<T extends { path: string[] }>(pages: readonly T[], mode: 'java' | 'database'): T[] {
	const order = settingsTreeOrder[mode];
	const rank = (path: string[]): number => {
		for (let length = path.length; length > 0; length--) {
			const prefix = path.slice(0, length).join(' > ');
			const exact = order.indexOf(prefix);
			if (exact < 0) continue;
			if (length === path.length) return exact;
			let last = exact;
			order.forEach((entry, index) => { if (entry.startsWith(`${prefix} > `)) last = index; });
			return last + 0.5;
		}
		return order.length;
	};
	return pages.map((page, index) => ({ page, index, rank: rank(page.path) }))
		.sort((a, b) => a.rank - b.rank || a.index - b.index).map(item => item.page);
}
// Advanced Settings as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-advanced-rows-0237.txt with
// orig-dg/advanced-0237/*.png; orig-idea/settings-advanced-rows-0237.txt with orig-idea/advanced-0237/*.png). Rows are in the
// recorded order; a row only one original lists names its product. A row with a key acts; the others keep the
// recorded value and are disabled. A section the original lists without rows (Container Environments) is a heading only.
type AdvancedRow = [section: string, label: string, value: boolean | string, extra?: {
	kind?: 'number' | 'text' | 'select'; note?: string; suffix?: string; mode?: 'java' | 'database'; key?: string;
	min?: number; max?: number; options?: readonly (readonly [value: string, label: string])[]; toggles?: { enabled: string; disabled: string } }];
const advancedOpposite = { enabled: 'false', disabled: 'true' };
const advancedSettingsRows = (hideToolWindowsKey: string): AdvancedRow[] => {
	const java = { mode: 'java' as const }, database = { mode: 'database' as const };
	const num = (extra: AdvancedRow[3] = {}) => ({ kind: 'number' as const, ...extra });
	const text = (extra: AdvancedRow[3] = {}) => ({ kind: 'text' as const, ...extra });
	const pick = (extra: AdvancedRow[3] = {}) => ({ kind: 'select' as const, ...extra });
	return [
		['Appearance', 'Enable Islands UI for custom themes', false, { note: 'Takes effect after a restart' }],
		['Bookmarks', 'Show only line bookmarks in popup', true],
		['Bookmarks', 'Restore bookmark context on branch switching', true],
		['Build Tools. Gradle', 'Run using Gradle', true, { ...java, note: 'Builds and run tasks go through Gradle unless this is cleared; then application configurations are started by the IDE itself.' }],
		['Build Tools. Gradle', 'Download sources', true, { ...java, note: 'Fetches the source archives of project dependencies while the project is imported. Sync the project again after turning this on.' }],
		['Build Tools. Gradle', 'Attach scripts dependencies sources', false, { ...java, note: 'Attaches the sources of the build script dependencies while the project is imported. Sync the project again after turning this on.' }],
		['Code Completion', 'Enable code completion indicator for cloud models', true, { note: 'Marks the caret while a completion is being worked out' }],
		['Code Completion', 'Enable automatic completion on typing', true, { note: 'Completion still opens from its shortcut when this is cleared' }],
		['Code Completion', 'Suggest formatting-only edits', false, { note: 'Also offer edits that only change indents, spaces or empty lines' }],
		['Code Review Tools', 'All-in-one Diff for Code Reviews', false, { note: 'Shows every changed file of a code review one after another in one Diff view you scroll through' }],
		['Code Review Tools', 'Keep increased margins for Diff threads', true],
		['Compiler', 'Allow auto-make to start even if developed application is currently running', false, { ...java, note: 'A build that starts by itself can remove classes the running application still needs' }],
		['Compiler', 'Run compilation with lower priority', true, { ...java, note: 'Starts the external build process at a low priority so the rest of the system stays responsive' }],
		['Compiler', 'Enable unified Java/Kotlin incremental compilation implementation', true, { ...java, note: 'The external build process uses one incremental compiler for bytecode that came from Java sources and from Kotlin sources alike' }],
		['Compiler', 'Collect a detailed debug log report in case of build failures', false, { ...java, note: 'Keeps a detailed log of each failed build to help find the cause. The logs are kept in the same place as the other build logs' }],
		['Container Environments: WSL, Docker', '', ''],
		['Database', 'Show Database tab in Search Everywhere', false, database],
		['Database', 'Reset details of objects above the schema introspection level', true, { ...database, note: 'Objects below a schema keep no more detail than the level that schema is introspected at; deeper details are dropped' }],
		['Database', 'Show Classes tab in Search Everywhere', false, { ...database, note: 'Adds a Classes tab, as other IDEs have' }],
		['Database', 'Open file as table if detected by scripted loader', 'All', pick({ ...database, note: 'Opens a Data tab with the file shown as a table when a scripted loader can read that kind of file' })],
		['Database', 'Open file as table if detected by scripted loader', 'Table-first formats', pick({ ...java, note: 'Opens a Data tab with the file shown as a table when a scripted loader can read that kind of file' })],
		['Database', 'Related Rows action behavior', 'Navigate and filter all', pick(database)],
		['Debugger', 'Maximum number of recent expressions', '50', num({ key: 'rocketbrain.debugger.recentExpressions' })],
		['Debugger', 'Show inlay Run to Cursor popup', true, { note: 'The Run to Cursor mark beside the line works in the new UI only. In the classic UI a click on a line number runs to that line.' }],
		['Debugger', 'Highlight the current element in browser on caret change', true, { ...java, note: 'Hover an element while holding Shift to highlight it whenever you like' }],
		['Dev Containers', 'Open devcontainer projects natively', false, java],
		['Docker', 'Connect to Docker automatically at restart', true, java],
		['Docker', 'Image registry entities loading limit', '100', num(java)],
		['Docker', 'The log tab should be the first tab for the docker container.', true, java],
		['Docker', 'The delay between periodic Docker status checks for automatic reconnection', '3000', num({ ...java, suffix: 'milliseconds', note: '0 turns off the regular check of the Docker connection.' })],
		['Docker', 'Apply :z mount option to almost any bind volume for SELinux systems.', false, { ...java, note: 'Take care with this, and know what relabeling does first; the Docker discussion is at https://github.com/moby/moby/issues/30934' }],
		['Documentation Components', 'Basic syntax highlighting of inline code', 'As plain code', pick()],
		['Documentation Components', 'Basic syntax highlighting of multiline code blocks', true],
		['Documentation Components', 'Syntax highlighting of links on code elements', false],
		['Documentation Components', 'Add background to inline and multiline code blocks', true],
		['Documentation Components', 'Show QuickDoc automatically during code completion in modal dialogs', false],
		['Editor', 'Use undo transparent caret movement', false],
		['Editor', 'Don\'t copy/cut the current line when invoking the Copy or Cut action with no selection', false, { key: 'editor.emptySelectionClipboard', toggles: advancedOpposite }],
		['Editor', 'Don\'t select the copied line after invoking the Copy action with no selection', false],
		['Editor', 'When pasting a line copied with no selection', 'Paste above the caret line', pick({ key: 'rocketbrain.editor.pasteCopiedLine', options: [['above', 'Paste above the caret line'], ['caret', 'Paste at the caret position'], ['trim', 'Trim if pasted middle line']] })],
		['Editor', 'Render special characters, such as control codes, using their Unicode name abbreviations', true, { key: 'editor.renderControlCharacters' }],
		['Editor', 'Show zoom indicator', true, { key: 'rocketbrain.editor.showZoomIndicator' }],
		['Editor', 'Tab character rendering', 'Horizontal line', pick({ key: 'rocketbrain.editor.tabCharacter', options: [['arrow', 'Long arrow'], ['chevron', '> symbol'], ['line', 'Horizontal line']] })],
		['Editor', 'Left margin in distraction free mode', '-1', num({ suffix: 'pixels', note: '-1 works the margin out by itself and keeps the editor in the middle' })],
		['Editor', 'Line number\'s font delta', '-1', num({ key: 'rocketbrain.editor.lineNumberFontDelta', min: -20, max: 20, suffix: 'points', note: 'How much larger or smaller the line numbers are drawn than the text of the editor, in points' })],
		['Editor', 'Force soft wrap in documents with lines longer than', '100000', num({ key: 'rocketbrain.editor.softWrapLinesLongerThan', max: 100000000, suffix: 'characters', note: 'A higher limit makes the editor slower on such files' })],
		['Editor', 'Select whitespace characters with \'Extend Selection\'', true, { key: 'editor.smartSelect.selectLeadingAndTrailingWhitespace' }],
		['Editor', 'Move caret down after Comment with Line Comment action', true, { key: 'rocketbrain.editor.moveCaretAfterLineComment' }],
		['Editor', 'Hide floating toolbar for code editing', false],
		['Editor Tabs', 'When navigating to a file, prefer selecting existing tab in inactive split pane', true, { key: 'workbench.editor.revealIfOpen' }],
		['Editor Tabs', 'Open declaration source in the same tab', false, { key: 'rocketbrain.editor.openDeclarationInSameTab', note: 'Going to a declaration of a method, class or variable opens its file in the current tab when that tab has no unsaved changes' }],
		['Editor Tabs', 'Open declaration source called from a detached window in the main IDE window', false, { key: 'rocketbrain.editor.openDeclarationInMainWindow', note: 'Going to a declaration from a tab of a detached window opens the new tab in the main window instead. This wins over Open declaration source in the same tab.' }],
		['Editor Tabs', 'Perform \'Hide All Tool Windows\' / \'Restore Windows\' with double-click on editor tab', true, { key: hideToolWindowsKey }],
		['Editor Tabs', 'Perform \'Maximize Editor\' / \'Normalize Splits\' with double-click on editor tab', false, { key: 'workbench.editor.doubleClickTabToToggleEditorGroupSizes', toggles: { enabled: 'maximize', disabled: 'off' } }],
		['Editor Tabs', 'Equalize proportions in nested splits', false, { key: 'workbench.editor.splitSizing', toggles: { enabled: 'distribute', disabled: 'split' }, note: 'Keeps the space shared evenly between splitters after a split or unsplit.' }],
		['Editor Tabs', 'Keep pinned tabs on the left', true],
		['Find/Replace', 'Enable similar usages clustering in Find Usages view', true],
		['Find/Replace', 'Maximum number of results to show in Find in Files/Show Usages preview', '100', num({ key: 'rocketbrain.workbench.findPreviewMaxResults', note: 'A higher limit can make the IDE use much more memory' })],
		['Find/Replace', 'Limit at which the "Too many results found" warning is shown', '1000', num()],
		['Frameworks. Ktor', 'Run using Gradle', false, { ...java, note: 'Ktor configurations run through Gradle unless this is cleared; then the IDE starts them by itself.' }],
		['GitHub', 'GitHub host aliases', 'github.com', text({ ...java, note: 'Host aliases separated by commas. alias=server points the alias at a GitHub server address or host name; an alias alone points at github.com. For example: work=github.example.com, legacy=https://git.example.com:8443/github, mine' })],
		['GitLab', 'GitLab host aliases', 'gitlab.com', text({ ...java, note: 'Host aliases separated by commas. alias=server points the alias at a GitLab server address or host name; an alias alone points at gitlab.com. For example: work=gitlab.example.com, legacy=http://git.example.com:8080/gitlab, mine' })],
		['IDE', 'Maximum number of recent projects', '50', num({ key: 'rocketbrain.workbench.recentProjectsLimit' })],
		['IDE', 'Maximum number of recent files', '50', num({ key: 'rocketbrain.workbench.recentFilesLimit' })],
		['IDE', 'Maximum number of recent locations', '25', num({ key: 'rocketbrain.workbench.recentLocationsLimit' })],
		['IDE', 'Duration of storing changes in Local History', '5', num({ key: 'rocketbrain.localHistory.days', suffix: 'days', note: 'Local History is no replacement for version control: it can be damaged when the IDE stops responding' })],
		['IDE', 'Show Home window when the last project is closed', true, { note: 'The Welcome screen opens when cleared' }],
		['JVM languages', 'Process terminal output to find class names and highlight them', true, java],
		['Java', 'Suggest creating Java sources in irrelevant source roots', false, java],
		['Java', 'Code Vision: Minimum usages required to show inlay hints', '0', num({ ...java, key: 'rocketbrain.java.codeVision.minimumUsages', min: 0 })],
		['Java', 'Enable completion for static methods, which uses qualifier as a first argument', true, java],
		['Java', 'Configure JDK with external tool files on project opening (\'.sdkmanrc\', \'.tool-versions\', …)', true, java],
		['Java', 'Show irrelevant New File templates in Java source roots', false, java],
		['Java Bytecode Decompiler', 'Max count of direct nodes', '20000', num(java)],
		['Java Bytecode Decompiler', 'Max count of variable nodes', '30000', num(java)],
		['JavaScript and TypeScript', 'Semantic highlighting accuracy', 'Normal', pick({ ...java, note: 'Gives locals and globals, functions and objects their own colors. A higher accuracy looks deeper into the code and can take more processor time.' })],
		['JavaScript and TypeScript', 'Advanced JavaScript annotator', true, { ...java, note: 'The basic annotator reports simple semantic errors in JavaScript and JSX. The advanced one finds more of them and can take more processor time.' }],
		['JavaScript and TypeScript', 'Highlight JSX client components', true, { ...java, note: 'Colors JSX server components and client components apart, which can take more processor time' }],
		['JavaScript and TypeScript', 'Advanced JSX annotator', true, { ...java, note: 'Checks the JSX tags of JSX and TSX files. The advanced annotator finds more problems and can take more processor time. You may turn it off when the TypeScript language service is in use.' }],
		['JavaScript and TypeScript', 'Search in library files when "Directory" is selected in Find in Files', false, java],
		['JavaScript and TypeScript', 'Fallback to IDE type evaluator for files outside the current import graph when using types from server.', true, { ...java, note: 'Types from files outside the import graph of the current TypeScript project (tsconfig.json) can make the language service read and parse many more files. Working those types out in the IDE instead is much faster on large projects.' }],
		['JavaScript and TypeScript', 'TypeScript language service startup timeout', '20', num({ ...java, suffix: 'seconds', note: 'How long to wait for the TypeScript language service to start, which also covers the framework services built on it such as the Angular service. Raise it when the service starts slowly, for example on a large project or with antivirus software scanning files. Default: 20 s.' })],
		['Kotlin', 'Enable Kotlin autoconfiguration', true, java],
		['Kotlin', 'Compiler reference index', true, { ...java, note: 'Finds usages with the references the compiler indexes' }],
		['Markdown', 'Hide floating toolbar', false],
		['Markdown', 'Squash multiple dashes in header anchors', false],
		['Maven', 'Delegated build lifecycle phase', 'process-test-classes', pick({ ...java, note: 'Experimental. The Maven lifecycle phase run when the IDE hands its build to Maven.' })],
		['Mermaid', 'Additional code fence info string regex pattern', '', text()],
		['Other', 'Maximum amount of requests in HTTP Client requests log', '50', num({ ...java, key: 'rocketbrain.http.requestsLogLimit' })],
		['Project View', 'Increase font size in Project view', false, { note: 'Takes effect after the IDE restarts' }],
		['Project View', 'Move focus to editor when Enter is pressed', true, { key: 'rocketbrain.project.enterFocusesEditor' }],
		['Project View', 'When collapsing a node, also collapse all expanded nodes under it', true, { key: 'rocketbrain.project.collapseNestedRows' }],
		['Project View', 'When navigating to a library class, do not select it in the project tree', false, java],
		['Project View', 'Enable Scratches and Consoles in the Project view', true, { key: 'rocketbrain.project.showScratchesAndConsoles' }],
		['Run/Debug', 'Temporary configurations limit', '5', num({ key: 'rocketbrain.run.temporaryConfigurationsLimit' })],
		['Run/Debug', 'Confirm rerun with process termination', true, { key: 'rocketbrain.run.confirmRerun' }],
		['Run/Debug', 'Make configurations pinned by default', false],
		['Run/Debug', 'Maximum number of recent run configurations', '5', num()],
		['SSH', 'Configuration files parser', 'OpenSSH', pick({ note: 'Legacy reads ~/.ssh/config as releases up to 2021.3 did. OpenSSH reads it with the ssh -G command, which needs OpenSSH installed on this computer.' })],
		['SSH', 'Custom path to an OpenSSH tool', 'ssh', text()],
		['SSH', 'Preferred SSH session backend', 'Legacy', pick({ note: 'Legacy uses the older SSHJ backend and OpenSSH the newer OpenSSH library backend. Remote Development always uses the OpenSSH library backend, whichever is chosen here.' })],
		['Search Everywhere', 'Wait for all contributors to finish before showing results', true, { key: 'rocketbrain.workbench.searchEverywhere.waitForAll', note: 'Keeps results in place once they appear instead of moving them as more contributors answer. Results can show up a little later.' }],
		['Search Everywhere', 'Show notifications above search results', true, { key: 'rocketbrain.workbench.searchEverywhere.showNotifications' }],
		['Search Everywhere', 'Contributors waiting timeout (ms)', '2000', num({ key: 'rocketbrain.workbench.searchEverywhere.waitTimeout' })],
		['Search Everywhere', 'Show recent files at the top of results list', true, { key: 'rocketbrain.workbench.searchEverywhere.recentFilesFirst', note: 'Recently opened files stay first in the list of results, even when other files match the search better than they do.' }],
		['Search Everywhere', 'Show text search results in Search Everywhere', true, { key: 'rocketbrain.workbench.searchEverywhere.showText', note: 'Adds text matches to the All tab and shows a Text tab in Search Everywhere' }],
		['Search Everywhere', 'Sort results in the Actions tab based on machine learning', true],
		['Search Everywhere', 'Sort results in the Files tab based on machine learning', true],
		['Search Everywhere', 'Sort results in the Classes tab based on machine learning', true],
		['Search Everywhere', 'Enable typo-tolerant search in the Search Everywhere Action tab', true, { key: 'rocketbrain.workbench.searchEverywhere.typoTolerantActions' }],
		['Search Scopes in Find, Replace, Rename', 'Keep last selected search scope', false, { key: 'rocketbrain.find.keepScope' }],
		['Startup', 'Open README.md file if there are no open files on the first project startup', true, { key: 'rocketbrain.workbench.openReadmeOnFirstStart' }],
		['Suggested refactoring', 'Show a hint for suggested refactoring in the editor', false],
		['Terminal', 'Terminal scrollback buffer size', '5000', num({ key: 'terminal.integrated.scrollback', min: 0, max: 1000000, suffix: 'lines' })],
		['Terminal', 'Typeahead', true, { key: 'terminal.integrated.localEchoEnabled', toggles: { enabled: 'on', disabled: 'off' } }],
		['Terminal', 'Typeahead latency threshold', '100', num({ key: 'terminal.integrated.localEchoLatencyThreshold', min: 0, max: 10000, suffix: 'ms' })],
		['Terminal', 'Use 1.0 line spacing for alternative screen buffer (mc, vim, nano, etc.)', true],
		['Terminal', 'Fill character background including line spacing', false],
		['Terminal', 'Terminal character encoding', 'UTF-8', text()],
		['Terminal', 'New terminal output capacity', '1024', num({ suffix: 'KB' })],
		['Terminal', 'Send Esc+CR on Shift+Enter', true, { key: 'rocketbrain.terminal.shiftEnterSendsEscape', note: 'Sends Esc and a carriage return for Shift+Enter so command-line programs can tell it from Enter. This is for the JediTerm emulator; the Ghostty emulator sends its own xterm sequence.' }],
		['Tool Windows', 'Always show tool window header icons', false, { key: 'rocketbrain.workbench.alwaysShowHeaderIcons', note: 'When cleared, the icons of a tool window header show only while the pointer is over it or the tool window has focus' }],
		['Tool Windows', 'Allow dragging tool windows by header to move to another location', true],
		['User Interface', 'Use native file chooser dialog on Windows/macOS', true, { key: 'files.simpleDialog.enable', toggles: advancedOpposite, note: 'Uses the file chooser of the operating system to open files and folders instead of the IDE\'s own chooser.' }],
		['User Interface', 'Merge main menu with window title', true, { note: 'Takes effect after a restart' }],
		['User Interface', 'Show file type icon in IDE frame header', false, { note: 'On macOS you can drag the file from the icon to another application' }],
		['User Interface', 'Use words instead of symbols for macOS keyboard shortcuts', false, { note: 'Writes Esc, Backspace, Option and the like instead of key symbols' }],
		['User Interface', 'Activate menu items on right mouse button release', true, { note: 'On macOS and Linux' }],
		['User Interface', 'Cyclic scrolling in lists and trees', true, { key: 'rocketbrain.workbench.cyclicLists', note: 'Up on the first item goes to the last one, and Down on the last to the first' }],
		['User Interface', 'Position mouse cursor on default button in dialogs', false],
		['User Interface', 'Disable double modifier key shortcuts', false, { key: 'rocketbrain.workbench.disableDoubleModifiers', note: 'Shift twice opens Search Everywhere, Ctrl twice Run Anything' }],
		['User Interface', 'Show settings in a non-modal dialog', true, { note: 'The Settings dialog stays open beside the editor and other actions keep working.' }],
		['User Interface', 'Use simplified splash screen', false, java],
		['Version Control', 'Open Diff as Editor Tab', true, { note: 'Opens a Diff in an editor tab rather than in a window of its own' }],
		['Version Control', 'All-in-One Diff', false, { note: 'Shows every changed file one after another in one Diff view to scroll' }],
		['Version Control', 'Load file annotations from VCS when file is opened in editor', false, { note: 'Shows them sooner when asked for' }],
		['Version Control', 'Highlight ignored files', true, { note: 'Asks the version control system which files it ignores and marks them in the IDE' }],
		['Version Control', 'Enable Commit tool window', true, { note: 'Moves the Local Changes and Shelf tabs to a Commit tool window of their own' }],
		['Version Control', 'Toggle commit controls', false, { note: 'Hides the commit panel and its check boxes once a commit is done; Local Changes can show them again' }],
		['Version Control', 'Automatically close the Commit tool window in Window/Float mode after committing', true],
		['Version Control', 'Select all repositories with new commits for push', false, { note: 'Every repository with commits to push starts selected' }],
		['Version Control', 'Do not show a warning when force pushing', false, { key: 'rocketbrain.git.warnForcePush', toggles: advancedOpposite, note: 'Force pushing to a branch that is not protected asks for no confirmation' }],
		['Version Control', 'Use modal commit interface for Git and Mercurial', false],
		['Version Control. Git', 'Recursively clone submodules in the project', true, { key: 'rocketbrain.git.cloneSubmodules', note: 'Cloning from Git also clones every submodule of the repository (git clone --recurse-submodules)' }],
		['Version Control. Git', 'Apply content transformation when reading from Git', 'Filters', pick({ note: 'Reads file contents from Git with git cat-file --filters or --textconv, so the content transformations apply' })],
		['Version Control. Git', 'Use Safe Force Push', true, { key: 'rocketbrain.git.safeForcePush', note: 'A force push from the IDE uses --force-with-lease rather than a plain --force' }],
		['Version Control. Git', 'Check for incoming and outgoing commits', true, { note: 'Marks branches that have commits to pull or push' }],
		['Version Control. Git', 'Automatically open the \'Update Info\' tab after updating the project', true, { key: 'rocketbrain.git.openUpdateInfo' }],
		['Version Control. Git', 'Do not run Git commit hooks', false, { key: 'rocketbrain.git.skipHooks', note: 'Commits are always made with --no-verify, so hooks don\'t run' }],
		['Version Control. Git', 'Use Windows certificate store', false, { key: 'rocketbrain.git.windowsCertificates', note: 'Git checks SSL connections against the Windows certificate store. Needs Git 2.14 or later.' }],
		['Version Control. Git', 'Branch name cleanup symbol', '-', text({ key: 'rocketbrain.git.branchNameSymbol', note: 'The character put in place of characters a Git branch name can\'t have' })],
		['Version Control. Git', 'Show branch names in the list of recent projects', 'All projects', pick({ note: 'Recent projects on the Welcome screen and in the main menu also show their current branch name' })],
		['Version Control. Git', 'Show Git tab in Search Everywhere', false, { key: 'rocketbrain.workbench.searchEverywhere.showGitTab' }],
		['Welcome Screen', 'Show the Quick Tour banner on the non-modal Welcome screen', true, { ...database, note: 'When cleared, the non-modal Welcome screen has no Quick Tour banner' }],
	];
};
const advancedSettingsFields = (hideToolWindowsKey: string): SettingField[] =>
	advancedSettingsRows(hideToolWindowsKey).map(([section, label, value, extra = {}]): SettingField => {
		const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
		const common = { label, section, description: extra.note ?? '', showDescription: Boolean(extra.note),
			...(extra.suffix ? { suffix: extra.suffix } : {}), ...(extra.mode ? { mode: extra.mode } : {}) };
		// A section without rows of its own: only its heading.
		if (!label) return { ...common, key: `fixed:advanced.${slug(section)}`, kind: 'caption', fixed: true };
		const kind = extra.kind ?? 'checkbox';
		if (extra.key === hideToolWindowsKey) return { ...common, key: hideToolWindowsKey, kind, source: 'layout' };
		if (extra.key) return { ...common, key: extra.key, kind, source: 'application', min: extra.min ?? 1, max: extra.max ?? 10000,
			...(extra.options ? { options: extra.options.map(([value, name]) => ({ value, label: name })) } : {}),
			...(extra.toggles ? { toggleValues: extra.toggles, ...(extra.toggles === advancedOpposite ? { valueType: 'boolean' as const } : {}) } : {}) };
		return { ...common, key: `fixed:advanced.${slug(section)}.${slug(label)}${extra.mode ? `.${extra.mode}` : ''}`, kind,
			fixed: value, ...(kind === 'select' ? { options: [] } : {}) };
	});
const advancedStopWords = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'if', 'in', 'is', 'it', 'of', 'on', 'or', 'the',
	'to', 'with']);
// Advanced Settings search as observed in the originals: every word of the query, cut to its stem (terminal finds
// termination, windows finds window), is part of the row's name, or every word is part of its section's name, which
// shows the whole section.
/** What a check box with toggleValues writes. */
export function toggledSettingValue(field: Pick<SettingField, 'toggleValues' | 'valueType'>, on: boolean): string | boolean {
	const value = on ? field.toggleValues!.enabled : field.toggleValues!.disabled; return field.valueType === 'boolean' ? value === 'true' : value;
}
export function advancedSettingsQueryStems(query: string): string[] {
	const suffixes = ['ations', 'ation', 'ments', 'ment', 'ings', 'ing', 'ers', 'er', 'als', 'al', 'ies', 'es', 's', 'ed', 'e'];
	return query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word && !advancedStopWords.has(word)).map(word => {
		const suffix = suffixes.find(end => word.endsWith(end) && word.length - end.length >= 3);
		return suffix ? word.slice(0, -suffix.length) : word;
	});
}
export function advancedSettingsMatch(query: string, field: Pick<SettingField, 'label' | 'section'>): boolean {
	const stems = advancedSettingsQueryStems(query);
	if (!stems.length) return true;
	const name = field.label.toLowerCase(), section = (field.section ?? '').toLowerCase();
	return Boolean(name) && stems.every(stem => name.includes(stem)) || stems.every(stem => section.includes(stem));
}
// The language boxes of Sticky Lines and Breadcrumbs: each original lists the same languages in the same columns
// (orig-idea/settings-sticky-lines-0251.json, orig-idea/settings-breadcrumbs-0251.json, orig-dg/settings-sticky-lines-0251.json,
// orig-dg/settings-breadcrumbs-b-0252.json). There is no XHTML language here, so that box keeps the recorded mark and is disabled.
// Kotlin is the language Rocketbrain registers for .kt files.
const editorLanguageBoxes = (key: string, fixedPrefix: string, fields: Partial<SettingField>, fixedChecked: boolean): SettingField[] =>
	([['java', 4, [['CSS', 'css'], ['Groovy', 'groovy'], ['HTML', 'html'], ['Java', 'java'], ['JavaScript', 'javascript'],
		['JSON', 'json'], ['Kotlin', 'kotlin'], ['Markdown', 'markdown'], ['TypeScript', 'typescript'], ['XHTML'], ['XML', 'xml'], ['YAML', 'yaml']]],
		['database', 3, [['HTML', 'html'], ['JSON', 'json'], ['Markdown', 'markdown'], ['SQL', 'sql'], ['XHTML'], ['XML', 'xml'],
			['YAML', 'yaml']]]] as const).flatMap(([mode, cells, languages]) => languages.map(([label, language]): SettingField =>
		language ? { key, override: language, label, kind: 'checkbox', source: 'application', indent: true, cells, mode, description: '',
			...fields }
		: { key: `fixed:${fixedPrefix}.${label.toLowerCase()}`, label, kind: 'checkbox', description: '', fixed: fixedChecked, indent: true,
			cells, mode, requires: fields.requires }));
// Editor > General > Auto Import as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-auto-import-0252.json,
// orig-idea/settings-auto-import-t-0254.json, orig-dg/settings-auto-import-0252.json). DataGrip shows only the XML group. The
// JavaScript and TypeScript boxes are Code OSS's completion imports, the Java Classes box turns the auto-import hint on and off, and the
// first Java list is the static members the Java engine offers in completion; the other rows keep the recorded marks, and the exclusion
// list is empty as recorded.
const autoImportFields = (): SettingField[] => {
	const row = (section: string, key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:autoImport.${key}`, label, kind: 'checkbox', description: '', section, fixed: value, ...more });
	const java = { mode: 'java' } as const;
	const script = 'TypeScript / JavaScript', javaGroup = 'Java';
	const tools = [{ label: 'Add', icon: 'add' }, { label: 'Remove', icon: 'remove' }];
	return [
		row('XML', 'xmlTooltip', 'Show auto-import tooltip', true),
		{ key: 'javascript.suggest.autoImports', label: 'Add JavaScript imports automatically', kind: 'checkbox', source: 'application',
			section: script, ...java, showDescription: true, description: 'The rest of the import settings are under', descriptionLink: 'Code Style' },
		row(script, 'javascriptCompletion', 'On code completion', true, { indent: true, requires: 'javascript.suggest.autoImports', ...java }),
		row(script, 'javascriptTooltip', 'With auto-import tooltip', true, { indent: true, requires: 'javascript.suggest.autoImports', ...java }),
		{ key: 'typescript.suggest.autoImports', label: 'Add TypeScript imports automatically', kind: 'checkbox', source: 'application',
			section: script, ...java, showDescription: true, description: 'The rest of the import settings are under', descriptionLink: 'Code Style' },
		row(script, 'typescriptCompletion', 'On code completion', true, { indent: true, requires: 'typescript.suggest.autoImports', ...java }),
		row(script, 'typescriptTooltip', 'With auto-import tooltip', true, { indent: true, requires: 'typescript.suggest.autoImports', ...java }),
		row(script, 'typescriptOnTheFly', 'Unambiguous imports on the fly', false, { indent: true, requires: 'typescript.suggest.autoImports',
			help: 'Add an import as soon as a name has only one possible source, without asking', ...java }),
		row(javaGroup, 'tooltipFor', 'Show auto-import tooltip for:', true, { kind: 'caption', ...java }),
		{ key: 'rocketbrain.java.autoImport.tooltipClasses', label: 'Classes', kind: 'checkbox', source: 'application', section: javaGroup, inline: true, description: '', ...java },
		{ key: 'rocketbrain.java.autoImport.tooltipStatics', label: 'Static methods and fields', kind: 'checkbox', source: 'application', section: javaGroup, inline: true, description: '', ...java },
		// The list sits 35 px under the line of boxes, 2 px lower than a list under a check box.
		{ key: 'rocketbrain.java.autoImport.insertOnPaste', label: 'Insert imports on paste:', kind: 'select', source: 'application', section: javaGroup, description: '', spaceBefore: 2, ...java,
			options: [{ value: 'always', label: 'Always' }, { value: 'never', label: 'Never' }, { value: 'ask', label: 'Ask' }] },
		{ key: 'rocketbrain.java.autoImport.unambiguous', label: 'Add unambiguous imports on the fly', kind: 'checkbox', source: 'application', section: javaGroup, description: '', ...java,
			help: 'Add an import as soon as a class name has only one possible source, without asking' },
		{ key: 'rocketbrain.java.autoImport.optimize', label: 'Optimize imports on the fly', kind: 'checkbox', source: 'application', section: javaGroup, description: '', ...java,
			help: 'Remove unused imports and reorder the rest while you edit' },
		row(javaGroup, 'staticCaption', 'Include auto-import of static members in completion:', true, { kind: 'caption', ...java }),
		{ key: 'rocketbrain.java.staticImport.favorites', label: 'Static members in completion', kind: 'list', source: 'application',
			section: javaGroup, bare: true, editable: true, height: 115, tools, ...java,
			emptyText: 'Classes, or single members of a class, that completion offers and imports',
			description: 'Static methods and fields the Java engine offers in completion and imports when one is chosen.' },
		row(javaGroup, 'staticNote', 'A class name offers all its static members, and a member name only that one, for example java.util.Objects or java.util.Objects.requireNonNull. A name after a minus sign is left out.', true,
			{ kind: 'caption', comment: true, ...java }),
		// The originals keep the second list's caption 7 px further from the comment above it, and Kotlin 2 px further.
		row(javaGroup, 'excludeCaption', 'Exclude from auto-import and completion:', true, { kind: 'caption', spaceBefore: 7, ...java }),
		{ key: 'rocketbrain.java.autoImport.exclude', label: 'Excluded from auto-import and completion', kind: 'list', source: 'application', section: javaGroup, bare: true, excludedNames: true, height: 115, description: '', ...java },
		row(javaGroup, 'excludeNote', 'End a class or package name with * to leave out everything in it', true, { kind: 'caption', comment: true,
			...java }),
		row('Kotlin', 'kotlinOnTheFly', 'Add unambiguous imports on the fly', false, { sectionGap: 32, ...java }),
		row('Kotlin', 'kotlinOptimize', 'Optimize imports on the fly', false, java),
		row('Ktor', 'ktorModules', 'Add imports for Ktor modules automatically', false, java),
	];
};
// Editor > General > Gutter Icons as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-gutter-icons-tables-0256.json
// with the scrolled list in orig-idea/settings-gutter-icons-scroll450-0256.png and -scroll900-0256.png; orig-dg/settings-gutter-icons-0252.png,
// and orig-dg/settings-gutter-icons-off-0256.png with Show gutter icons cleared): Show gutter icons over one list of check boxes
// under centered group titles, each row after its icon. Clearing the box disables the list. Show gutter icons and Run line marker
// have Rocketbrain behavior, the run marker beside a Java main method, and so have the five rows of the Java group whose marks
// desktop/workbench/rocketbrainGutterMarks.ts draws; the other rows keep the recorded marks.
type GutterRow = [label: string, checked: boolean, icon?: string, key?: string];
const gutterIconsFields = (): SettingField[] => {
	const run: GutterRow = ['Run line marker', true, 'play', 'rocketbrain.editor.gutterRunLineMarker'];
	const air: GutterRow[] = [['Code Notes in Diffs', true, 'comment'], ['Code Notes in Source Files', false, 'comment']];
	const common: GutterRow[] = [['Color preview', true, 'symbol-color'], ['Documentation comments in-place rendering', true, 'list-flat'],
		['LSP Overridden and Implemented Declarations', true, 'symbol-interface'], run];
	const markdown: GutterRow[] = [['Alerts', true, 'info'], ['Configure HTML image', true, 'file-media'],
		['Configure Markdown image', true, 'file-media'], ['Install Mermaid plugin', true, 'desktop-download'],
		['Install PlantUML', true, 'desktop-download']];
	const natural: GutterRow[] = [['AI agent specifications analysis', true, 'sparkle']];
	const checks = (groups: [string, GutterRow[]][]) => groups.flatMap(([group, rows]) =>
		rows.map(([label, checked, icon, key]) => ({ group, label, checked, icon, key })));
	const list = (mode: 'java' | 'database', groups: [string, GutterRow[]][]): SettingField => ({ key: `fixed:gutterIcons.${mode}`,
		label: 'Gutter icons', kind: 'list', description: '', fixed: '', bare: true, height: 511, requires: 'rocketbrain.editor.gutterIcons', mode,
		checks: checks(groups) });
	return [
		{ key: 'rocketbrain.editor.gutterIcons', label: 'Show gutter icons', kind: 'checkbox', source: 'application',
			description: 'Show the icons beside the line numbers, such as the run marker of a Java main method.' },
		list('java', [['Air', air], ['Common', common], ['Compose Multiplatform', [['Color preview', true, 'symbol-color']]],
			['Docker', [['Version control ignored directories', true, 'folder']]], ['EditorConfig', [['Code preview', true]]],
			['HTTP Client', [['HTTP Client line markers', true], ['HTTP response diff', true], ['Retrofit open in httpClient', true, 'globe'],
				['Run HTTP Request', true, 'play'], ['Set certificate passphrase', true, 'edit']]],
			['Java', [['External annotations', true, 'mention'], ['Icon preview', true], ['Implemented method', true, 'arrow-down', 'rocketbrain.editor.gutterImplementedMethod'],
				['Implementing method', true, 'arrow-up', 'rocketbrain.editor.gutterImplementingMethod'], ['Inferred contract annotations', false, 'mention'],
				['Inferred nullability annotations', true, 'mention'], ['Lambda', false, 'symbol-function'],
				['Overridden method', true, 'arrow-circle-down', 'rocketbrain.editor.gutterOverriddenMethod'], ['Overriding method', true, 'arrow-circle-up', 'rocketbrain.editor.gutterOverridingMethod'],
				['Recursive call', true, 'sync', 'rocketbrain.editor.gutterRecursiveCall'], ['Service', true, 'plug'], ['Sibling inherited method', true, 'arrow-swap']]],
			['JavaScript and TypeScript', [['Implemented', true, 'arrow-down'], ['Implementing', true, 'arrow-up'],
				['JavaScript source', true, 'symbol-file'], ['Overridden', true, 'arrow-circle-down'], ['Overriding', true, 'arrow-circle-up'],
				['Recursive call', true, 'sync']]],
			['Kotlin', [['DSL markers', true, 'symbol-namespace'], ['Implemented declaration', true, 'arrow-down'],
				['Implementing declaration', true, 'arrow-up'], ['Kotlin script definition', true, 'file-code'],
				['Multiplatform actual declaration', true, 'symbol-enum-member'], ['Multiplatform expect declaration', true, 'symbol-enum'],
				['Overridden declaration', true, 'arrow-circle-down'], ['Overriding declaration', true, 'arrow-circle-up'],
				['Recursive call', true, 'sync'], ['Suspend call', true, 'arrow-right']]],
			['Markdown', markdown], ['Natural Languages', natural]]),
		list('database', [['Air', air], ['Common', common], ['Database Tools and SQL', [['Recursive call', true, 'sync']]],
			['Git', [['Version control ignored directories', true, 'folder']]], ['Markdown', markdown], ['Natural Languages', natural]]),
	];
};
// Editor > General > Postfix Completion as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-postfix-0257.png and
// .json, orig-idea/settings-postfix-off-0257.png with the first box cleared; orig-dg/settings-postfix-0257.png and .json): Enable
// postfix completion, in IntelliJ IDEA the command completion box under it, Expand templates with, and the template tree that
// rocketbrainPostfixPage.ts draws. Clearing the first box disables the two rows under it and leaves the tree usable. The first box
// turns the templates of the current mode on and off. Each mode keeps its own list of disabled keys.
const postfixFields = (): SettingField[] => [
	{ key: 'rocketbrain.java.postfixCompletion', label: 'Enable postfix completion', kind: 'checkbox', source: 'application',
		mode: 'java', spaceBefore: 0, description: 'Offer templates such as .if and .for after a Java expression.' },
	{ key: 'rocketbrain.sql.postfixCompletion', label: 'Enable postfix completion', kind: 'checkbox', source: 'application', mode: 'database',
		spaceBefore: 0, description: 'Offer postfix templates after SQL expressions in SQLite editors.' },
	{ key: 'rocketbrain.java.postfixAsCommands', label: 'Show postfix completions as command completions', kind: 'checkbox', source: 'application',
		indent: true, mode: 'java', requires: 'rocketbrain.java.postfixCompletion', description: 'Offer the Java postfix templates in the list of commands too.' },
	{ key: 'fixed:postfix.expandWith', label: 'Expand templates with', kind: 'select', fixed: 'tab', unpunctuated: true,
		requires: 'rocketbrain.java.postfixCompletion', description: '',
		options: [{ value: 'tab', label: 'Tab' }, { value: 'space', label: 'Space' }, { value: 'enter', label: 'Enter' }] },
	{ key: 'rocketbrain.java.postfixDisabled', label: 'Postfix templates', kind: 'list', templates: true, bare: true, source: 'application', mode: 'java',
		description: '' },
	{ key: 'rocketbrain.sql.postfixDisabled', label: 'Postfix templates', kind: 'list', templates: true, bare: true, source: 'application', mode: 'database',
		description: '' },
];
// Editor > Live Templates in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-live-templates-0261.json, orig-dg/
// settings-live-templates-0261.json): the default expand key over the template tree. Rocketbrain's live templates are accepted from
// the completion list, so the key keeps the recorded Tab.
// Leave an unfamiliar CSS font stack alone. For a normal list preserve quotes, order and every family after the fallback.
export function terminalFontStack(value: unknown, editor: unknown) {
	const saved = typeof value === 'string' ? value : '';
	const source = saved.trim() || (typeof editor === 'string' && editor.trim()) || 'Consolas, monospace';
	const chunks = source.split(',').map(name => name.trim());
	const names = chunks.map(chunk => /^(['"])([^'"]+)\1$/.exec(chunk)?.[2] ?? chunk);
	const safe = (name: string) => /^[\p{L}\p{N} _.-]{1,128}$/u.test(name) && !!name.trim();
	const supported = names.every(safe);
	const pair = [names[0], names[1] || 'monospace'];
	return {
		supported, pair,
		change(primary: string, fallback: string): string {
			if (!supported || !safe(primary) || !safe(fallback) || primary === pair[0] && fallback === pair[1]) return saved;
			const result = [...chunks];
			for (const [index, next] of [primary, fallback].entries()) {
				if (next !== pair[index]) result[index] = /^(?:monospace|serif|sans-serif|system-ui)$/i.test(next) ? next : `"${next}"`;
			}
			return result.join(', ');
		}
	};
}

// Tools > Terminal as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-terminal-0263.json with the rows under
// the dialog's height in -lower-0263.json, orig-dg/settings-terminal-0263.json; the Terminal engine and Cursor shape lists in
// orig-idea/settings-terminal-engine-0263.png and -cursor-0263.png). The engine, then four groups: Command Completion, Project
// Settings, Font Settings and Application Settings. DataGrip has neither the JDK nor the node_modules row. The rows with
// Rocketbrain behavior are the editor's terminal settings and the name of a new session; the others keep the recorded marks.
const terminalFields = (): SettingField[] => {
	const fixed = (key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:terminal.${key}`, label, kind: 'checkbox', description: '', fixed: value, ...more });
	const choice = (value: string, label = value) => ({ value, label });
	const completion = 'Command Completion', project = 'Project Settings', font = 'Font Settings', application = 'Application Settings';
	return [
		fixed('engine', 'Terminal engine:', 'reworked', { kind: 'select', lift: 2.4, width: 104, options: [choice('reworked', 'Reworked'), choice('classic', 'Classic')] }),
		fixed('completion', 'Show a completion popup as you type:', true, { section: completion, sectionGap: 25 }),
		fixed('completionWhen', 'Show a completion popup', 'parameters', { kind: 'select', radio: true, bare: true, indent: true,
			section: completion, options: [choice('always', 'Always'), choice('parameters', 'Only for parameters')] }),
		fixed('completionKey', 'Show completion popup with:', true, { section: completion, lift: 6.6 }),
		fixed('completionShortcut', 'Completion popup shortcut', 'Ctrl+Space', { kind: 'select', inline: true, bare: true, width: 111,
			section: completion, options: [choice('Ctrl+Space')] }),
		fixed('insertWith', 'Insert suggestion with:', 'Enter', { kind: 'select', indent: true, width: 103, spaceBefore: 1.6, section: completion, options: [choice('Enter')] }),
		{ key: 'terminal.integrated.cwd', label: 'Start directory:', kind: 'text', section: project, unsetWhenEmpty: true, width: 512, align: true,
			description: 'The folder a new terminal session starts in. Leave it empty to start in the project folder.' },
		fixed('environment', 'Environment variables:', '', { kind: 'text', section: project, width: 512, align: true,
			description: 'Shift+Enter: Set variables for new local terminal sessions in this trusted project.' }),
		{ key: 'terminal.integrated.fontFamily', label: 'Font:', kind: 'select', section: font, source: 'application', width: 272,
			terminalFont: 0, addCurrent: true, description: 'The first font used by the terminal.' },
		{ key: 'terminal.integrated.fontFamily', label: 'Fallback:', kind: 'select', section: font, source: 'application', width: 272,
			terminalFont: 1, addCurrent: true, inline: true, description: 'Used for characters missing from the first font.' },
		{ key: 'terminal.integrated.fontSize', label: 'Size:', kind: 'number', section: font, min: 6, max: 100, width: 50,
			description: 'The size of the terminal text in pixels.' },
		{ key: 'terminal.integrated.lineHeight', label: 'Line height:', kind: 'number', inline: true, section: font, min: 1, max: 3, width: 50,
			description: 'The height of a terminal line as a multiple of the text size.' },
		fixed('columnWidth', 'Column width:', '1.0', { kind: 'number', inline: true, section: font, width: 50 }),
		{ key: 'fixed:terminal.colors', label: '', kind: 'caption', description: '', fixed: true, suffix: 'Configure colors…', section: font },
		{ key: 'terminal.integrated.defaultProfile.windows', label: 'Shell path:', kind: 'select', section: application, addCurrent: true, width: 536, align: true,
			unsetWhenEmpty: true, description: 'The shell a new terminal session runs.',
			options: [choice('', 'PowerShell'), choice('Command Prompt'), choice('Git Bash')] },
		{ key: 'rocketbrain.terminal.defaultTabName', label: 'Default tab name:', kind: 'text', section: application, source: 'application', width: 536, align: true,
			description: 'The name of a new terminal session that was not started from a named shell.' },
		fixed('applicationTitle', 'Use application title as tab name:', true, { section: application }),
		fixed('applicationTitleWhen', 'Use application title', 'running', { kind: 'select', radio: true, bare: true, indent: true,
			section: application, options: [choice('running', 'When command is running'), choice('always', 'Always')] }),
		{ key: 'terminal.integrated.minimumContrastRatio', label: 'Enforce minimum contrast ratio:', kind: 'checkbox', section: application,
			valueType: 'number', toggleValues: { enabled: '4.5', disabled: '1' }, lift: 8.5,
			description: 'Change the colors of terminal text that is too close to its background.' },
		{ key: 'terminal.integrated.minimumContrastRatio', label: 'Minimum contrast ratio', kind: 'number', inline: true, bare: true, width: 50,
			section: application, min: 1, max: 21, requires: 'terminal.integrated.minimumContrastRatio',
			description: 'The contrast ratio from 1 to 21 that terminal text keeps.' },
		fixed('separators', 'Show separators between executed commands', true, { section: application }),
		{ key: 'accessibility.signals.terminalBell', label: 'Audible bell', kind: 'checkbox', source: 'application', section: application,
			description: 'Play the terminal bell sound. Screen reader announcements keep their own setting.' },
		{ key: 'rocketbrain.terminal.closeSessionWhenItEnds', label: 'Close session when it ends', kind: 'checkbox', source: 'application',
			section: application, description: 'Clear to keep a finished interactive shell in the Terminal window until you close its tab.' },
		fixed('mouseReporting', 'Mouse reporting', true, { section: application }),
		fixed('focusEditor', 'Move focus to the Editor with:', false, { section: application, spaceBefore: 1 }),
		fixed('focusEditorKey', 'Move focus to the Editor shortcut', 'Escape', { kind: 'select', inline: true, bare: true, width: 103,
			section: application, options: [choice('Escape')] }),
		{ key: 'terminal.integrated.copyOnSelection', label: 'Copy to clipboard on selection', kind: 'checkbox', section: application,
			description: 'Put text selected in the terminal on the clipboard.' },
		{ key: 'terminal.integrated.middleClickBehavior', label: 'Paste on middle mouse button click', kind: 'checkbox',
			section: application, toggleValues: { enabled: 'paste', disabled: 'default' },
			description: 'Paste the clipboard when the middle mouse button is clicked in the terminal.' },
		{ key: 'terminal.integrated.sendKeybindingsToShell', label: 'Override IDE shortcuts', kind: 'checkbox', section: application,
			description: 'Send the keys pressed in the terminal to the shell before Rocketbrain\'s shortcuts.' },
		{ key: 'fixed:terminal.keybindings', label: '', kind: 'caption', description: '', fixed: true, suffix: 'Configure terminal keybindings', inline: true,
			section: application },
		{ key: 'terminal.integrated.shellIntegration.enabled', label: 'Shell integration', kind: 'checkbox', section: application,
			description: 'Let the terminal follow the commands the shell runs and where they start and end.' },
		fixed('hyperlinks', 'Highlight hyperlinks', true, { section: application }),
		fixed('jdk', 'Add project JDK to PATH', true, { section: application, mode: 'java' }),
		fixed('nodeModules', "Add 'node_modules/.bin' from the project root to %PATH%", true, { section: application, mode: 'java' }),
		{ key: 'terminal.integrated.cursorStyle', label: 'Cursor shape:', kind: 'select', section: application, width: 103, spaceBefore: 1.6,
			description: 'The shape of the terminal cursor.',
			options: [choice('block', 'Block'), choice('underline', 'Underline'), choice('line', 'Vertical')] },
	];
};
// Version Control > Confirmation as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-confirmation-0266.png and
// .json, orig-dg/settings-vcs-confirmation-0266.png and .json; the three lists in orig-dg/settings-vcs-confirmation-created-,
// -deleted- and -patch-list-0266.png). The same rows in both, and the first box, which names the IDE there. Only the first two Gutter boxes
// are the editor's scm.diffDecorations together (all with both, gutter with the first alone, none without the first). What Git is told of
// new and deleted files is src/vcs/file-tracking-vscode.js; Update, dropped commits, patches and the limit of History are read by src/vcs/git-settings.js.
// The other rows keep the recorded marks.
const confirmationFields = (mode: 'java' | 'database'): SettingField[] => {
	const fixed = (key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:vcsConfirmation.${key}`, label, kind: 'checkbox', description: '', fixed: value, ...more });
	const choice = (value: string, label = value) => ({ value, label });
	const confirmation = 'Confirmation', changes = 'Changes', gutter = 'Gutter';
	return [
		{ key: 'rocketbrain.vcs.confirm.created', label: 'When files are created:', description: '', kind: 'select', section: confirmation, width: 115, sectionGap: 13, spaceBefore: 1.6,
			options: [choice('ask', 'Ask'), choice('none', 'Do not add'), choice('silent', 'Add silently')] },
		{ key: 'rocketbrain.vcs.confirm.createdOutside', label: 'Apply to files created outside Rocketbrain', kind: 'checkbox', inline: true, section: confirmation, requires: 'rocketbrain.vcs.confirm.created=silent', description: 'A file that another program makes in the project is added to Git as well.' },
		{ key: 'rocketbrain.vcs.confirm.deleted', label: 'When files are deleted:', description: '', kind: 'select', section: confirmation, width: 136, spaceBefore: 1,
			options: [choice('ask', 'Ask'), choice('none', 'Do not remove'), choice('silent', 'Remove silently')] },
		fixed('optionsBefore', 'Show options before:', true, { kind: 'caption', section: confirmation, lift: 1.8 }),
		{ key: 'rocketbrain.vcs.confirm.update', label: 'Update', kind: 'checkbox', inline: true, section: confirmation, description: 'Update Project asks how the changes of the remote come in.' },
		{ key: 'rocketbrain.vcs.confirm.dropCommits', label: 'Ask for confirmation to drop commits', kind: 'checkbox', section: confirmation, spaceBefore: 1.2, showDescription: true, description: 'Git only' },
		fixed('conflicts', 'Check for conflicts with the server every', false, { section: changes }),
		fixed('conflictsMinutes', 'Minutes between checks', '60', { kind: 'number', inline: true, bare: true, spinner: true, width: 99,
			suffix: 'minutes', section: changes }),
		fixed('recent', 'Highlight files changed in the last', false, { section: changes }),
		fixed('recentDays', 'Days a file stays highlighted', '31', { kind: 'number', inline: true, bare: true, spinner: true, width: 88,
			suffix: 'days', section: changes }),
		fixed('recentNote', 'Such files are shown in another color in stack traces that come from outside the IDE and while debugging.', true,
			{ kind: 'caption', comment: true, indent: true, width: 420, lift: 4.8, section: changes }),
		fixed('directories', 'Highlight directories that contain modified files in the Project tree', false, { section: changes, spaceBefore: 6.1 }),
		{ key: 'rocketbrain.vcs.confirm.patch', label: 'When patch is created:', description: '', kind: 'select', width: 140, spaceBefore: 21.6,
			options: [choice('ask', 'Ask'), choice('nothing', 'Do nothing'), choice('explorer', 'Show in Explorer')] },
		fixed('restoreWorkspace', 'Restore workspace when switching branches', true, { showDescription: true,
			description: 'Each branch keeps its own open files, run configuration and breakpoints, and switching to it brings them back.' }),
		{ key: 'rocketbrain.vcs.history.limit', label: 'Limit history to', kind: 'checkbox', description: 'The History of a file shows so many of its newest commits.' },
		{ key: 'rocketbrain.vcs.history.rows', label: 'History rows', kind: 'number', inline: true, bare: true, spinner: true, width: 121, suffix: 'rows', min: 1, max: 50000, requires: 'rocketbrain.vcs.history.limit', description: '' },
		{ key: 'scm.diffDecorations', label: 'Highlight modified lines in the gutter', kind: 'checkbox', section: gutter,
			toggleValues: { enabled: 'all', disabled: 'none' }, description: 'Mark added, changed and removed lines beside the line numbers.' },
		{ key: 'scm.diffDecorations', label: 'Highlight modified lines in error stripe on the scrollbar', kind: 'checkbox', section: gutter,
			indent: true, pairValues: { checked: 'all', unchecked: 'gutter' }, requires: 'scm.diffDecorations',
			description: 'Mark the changed lines on the scrollbar as well.' },
		fixed('whitespace', 'Highlight lines with whitespace-only modifications with a different color', true, { section: gutter, indent: true }),
	];
};
// Version Control > Git: rocketbrainGitPage.ts draws the page; these name its rows for the search of Settings and take what is changed there.
const gitFields = (): SettingField[] => {
	const fixed = (key: string, label: string, value: boolean): SettingField => ({ key: `fixed:git.${key}`, label, kind: 'checkbox', description: '', fixed: value });
	const box = (key: string, label: string, description = ''): SettingField => ({ key, label, kind: 'checkbox', description }), own = (name: string) => `rocketbrain.git.${name}`;
	const choice = (key: string, label: string, options: [string, string][]): SettingField => ({ key, label, kind: 'select', description: '', options: options.map(([value, name]) => ({ value, label: name })) });
	return [
		{ key: own('executablePath'), label: 'Path to Git executable', kind: 'text', source: 'application', description: 'Leave blank to use the Git on the path. A Git inside WSL is used by Clone for WSL projects only.' },
		{ key: own('projectExecutablePaths'), label: 'Set this path only for the current project', kind: 'text', source: 'application', description: '' },
		fixed('excludeIgnored', 'Automatically exclude ignored directories from the analysis', false), fixed('staging', 'Enable staging area', false),
		box(own('warnCrlf'), 'Warn if CRLF line separators are about to be committed'), box(own('warnDetachedHead'), 'Warn when committing in detached HEAD or during rebase'),
		box(own('warnLargeFiles'), 'Warn when committing files larger than'), { key: own('largeFileSize'), label: 'Size of a large file in MB', kind: 'number', min: 1, max: 100000, description: '' },
		box(own('warnFileNames'), 'Warn when committing files with names that might cause issues on other systems'),
		box(own('cherryPickSuffix'), "Add the 'cherry-picked from <hash>' suffix when picking commits pushed to protected branches"),
		box(own('updateRejectedPush'), 'Auto-update if push of the current branch was rejected'), box(own('showPushDialog'), 'Show Push dialog for Commit and Push'),
		box(own('showPushDialogForProtected'), 'Show Push dialog only when committing to protected branches'), { key: own('protectedBranches'), label: 'Protected branches', kind: 'text', description: 'Names or regular expressions, with ; between them.' },
		fixed('githubRules', 'Load branch protection rules from GitHub', false), choice(own('updateMethod'), 'Update method', [['merge', 'Merge'], ['rebase', 'Rebase']]),
		choice(own('cleanWorkingTree'), 'Clean working tree using', [['stash', 'Stash'], ['shelve', 'Shelve']]), box('git.autofetch', 'Fetch remote changes automatically'), fixed('incoming', 'Check remote for incoming changes', false),
		choice(own('fetchTags'), 'Fetch tags', [['auto', 'Auto'], ['sync', 'Sync'], ['always', 'Always'], ['never', 'Never']]), fixed('credentialHelper', 'Use credential helper', false),
		fixed('combineStashes', 'Combine stashes and shelves in one tab', false), choice(own('stashDiff'), 'Show Diff compares a stashed file', [['local', 'With the local version of a file'], ['parent', 'With the parent commit']]),
	];
};
// Version Control > Changelists as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-changelists-0267.png and
// .json with the list of the inactive changelist row in -inactive-list-0267.png, orig-dg/settings-vcs-changelists-0267.png and .json).
// The same rows in both. Rocketbrain's changelists hold whole files and none of these choices has behavior yet, so every row keeps the recorded
// mark and is disabled.
const changelistsFields = (): SettingField[] => {
	const fixed = (key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:vcsChangelists.${key}`, label, kind: 'checkbox', description: '', fixed: value, ...more });
	const choice = (value: string, label = value) => ({ value, label });
	const inactive = 'Inactive Changelist', conflicts = 'Conflicts';
	return [
		fixed('automatic', 'Create changelists automatically', false, { spaceBefore: 0, lift: 4 }),
		fixed('partial', 'Allow putting changes within one file into different changelists', true),
		fixed('highlightInactive', 'Highlight files from inactive changelists', false, { section: inactive, sectionGap: 26 }),
		fixed('editInactive', 'Show dialog on attempt to edit file from inactive changelist', false, { section: inactive }),
		fixed('emptyInactive', 'When an empty changelist becomes inactive:', 'options', { kind: 'select', section: inactive, width: 136, spaceBefore: 1.6,
			options: [choice('options', 'Show options'), choice('nothing', 'Do nothing'), choice('remove', 'Remove silently')] }),
		fixed('highlightConflicts', 'Highlight files with changelist conflicts', true, { section: conflicts }),
		fixed('ignoredCaption', 'Files with ignored conflicts:', true, { kind: 'caption', section: conflicts, spaceBefore: 7.6 }),
		fixed('ignoredConflicts', 'Files with ignored conflicts', '', { kind: 'list', bare: true, section: conflicts, height: 184,
			emptyText: 'No ignored files' }),
		{ key: 'fixed:vcsChangelists.clear', label: 'Clear', kind: 'button', fixed: true, section: conflicts, end: true, description: '' },
	];
};
// Version Control > Shelf as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-vcs-shelf-0267.png and .json,
// orig-dg/settings-vcs-shelf-0267.png and .json). The first box has Rocketbrain behavior: a restored Git Shelf is removed from the
// list once Git has applied it. Rocketbrain keeps the shelves with the project's workspace state rather than in a folder, so the
// location button stays off and the line after it says where they are.
const shelfFields = (): SettingField[] => [
	{ key: 'rocketbrain.vcs.shelf.removeApplied', label: 'Remove successfully applied files from the shelf', kind: 'checkbox', spaceBefore: 0, lift: 4,
		description: 'Remove a shelf from the list once Git has restored all of it.' },
	{ key: 'fixed:vcsShelf.baseRevisions', label: 'Shelve base revisions of files under distributed version control systems', kind: 'checkbox',
		fixed: true, showDescription: true, description: 'Files over 500K keep only their changes, without the content they started from.' },
	{ key: 'fixed:vcsShelf.location', label: 'Change Shelves Location…', kind: 'button', fixed: true, description: '' },
	{ key: 'fixed:vcsShelf.where', label: 'Shelves are kept with this project\'s workspace state', kind: 'caption', fixed: true, inline: true,
		comment: true, description: '' },
];
const liveTemplatesFields = (): SettingField[] => [
	// Both belong to one setting and are drawn together.
	{ key: 'rocketbrain.liveTemplates', label: 'By default expand with', kind: 'list', liveTemplates: true, bare: true, spaceBefore: 0,
		source: 'application', description: '' },
];
// The encodings that src/java/console-encoding.js reads and writes, in the order of Java.
const consoleEncodingNames = ('GB18030 GBK IBM866 ISO-8859-1 ISO-8859-13 ISO-8859-15 ISO-8859-16 ISO-8859-2 ISO-8859-4 ISO-8859-5 ISO-8859-7 ISO-8859-9 ' +
	'KOI8-R KOI8-U Shift_JIS US-ASCII UTF-16 UTF-16BE UTF-16LE UTF-8 windows-1250 windows-1251 windows-1252 windows-1253 windows-1254 windows-1255 windows-1256 windows-1257 windows-1258 windows-31j x-windows-874 x-windows-949 x-windows-950').split(' ');
// Editor > General > Console in IntelliJ IDEA and Output Console in DataGrip 2026.3 (orig-idea/settings-console-t-0255.json,
// orig-dg/settings-output-console-0252.json): the same rows in both, and IntelliJ IDEA adds Java Stack Trace under the lists. Each
// original keeps lists of its own, so each mode has its own two settings (rocketbrainConsoleFolds.ts reads them). DataGrip starts no
// program whose text would need another encoding; its row keeps the recorded value.
const consoleFields = (mode: 'java' | 'database'): SettingField[] => {
	const row = (key: string, label: string, kind: SettingField['kind'], description: string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `rocketbrain.editor.${key}`, label, kind, source: 'application', description, ...more });
	const java = mode === 'java', list: Partial<SettingField> = { editable: true, spaceBefore: 2, tools: [{ label: 'Add', icon: 'add' }, { label: 'Remove', icon: 'remove' }, { label: 'Edit', icon: 'edit' }] };
	const system = { value: 'system', label: '<System Default: UTF-8>' };
	const fields: SettingField[] = [
		row('consoleSoftWraps', 'Use soft wraps in console', 'checkbox', 'Wrap long lines in the query Output pane and the Java Run output.'),
		row('consoleHistorySize', 'Console commands history size:', 'number', 'How many statements the query history keeps.', { min: 1, max: 10000, width: 72 }),
		row('consoleOverrideBuffer', 'Override console cycle buffer size (1024 KB)', 'checkbox', 'Keep more or less text in a console than usual.'),
		row('consoleBufferSize', 'Console cycle buffer size', 'number', 'When a console is full, its oldest lines go.', { inline: true, bare: true, min: 1, max: 102400, width: 72, suffix: 'KB', requires: 'rocketbrain.editor.consoleOverrideBuffer' }),
		java ? row('consoleEncoding', 'Default Encoding:', 'select', 'The encoding of what programs write to the console and read from it.', { options: [system, ...consoleEncodingNames.map(name => ({ value: name, label: name }))] })
			: { key: 'fixed:console.encoding', label: 'Default Encoding:', kind: 'select', description: '', fixed: 'system', options: [system] },
		// Each list is a bordered box under its title, as the originals' titled list panels.
		row(java ? 'consoleFoldLines' : 'outputConsoleFoldLines', 'Fold console lines that contain:', 'list', 'Lines with one of these texts are folded.', { ...list, height: 239, emptyText: 'Fold nothing' }),
		row(java ? 'consoleFoldExceptions' : 'outputConsoleFoldExceptions', 'Exceptions:', 'list', 'Lines with one of these texts are never folded.', { ...list, height: java ? 227 : 239, emptyText: 'No exceptions' }),
	];
	if (java) fields.push(
		row('consoleFoldStackTraces', 'Fold stack trace longer than', 'checkbox', 'Show only the first frames of a stack trace.', { section: 'Java Stack Trace', sectionGap: 26 }),
		row('consoleStackTraceLines', 'Stack trace lines', 'number', 'So many frames are shown.', { inline: true, bare: true, min: 0, max: 100000, width: 50, suffix: 'lines',
			section: 'Java Stack Trace', requires: 'rocketbrain.editor.consoleFoldStackTraces' }));
	return fields;
};
// Editor > General > Code Folding as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-code-folding-0252.json,
// orig-dg/settings-code-folding-0253.json): the arrows box with its list on one line, Show bottom arrows under it, then
// Fold by default: with one titled group per language, indented under it. Clearing the arrows box disables Show bottom arrows
// and leaves the list usable (orig-dg/settings-code-folding-off-0253.json). Rows without an implementation keep the recorded marks.
const codeFoldingFields = (): SettingField[] => {
	const fold = (section: string, key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:folding.${key}`, label, kind: 'checkbox', description: '', section, sectionIndent: true, fixed: value, ...more });
	const java = { mode: 'java' } as const, database = { mode: 'database' } as const;
	const live = (section: string, key: string, label: string, description: string): SettingField =>
		({ key: `rocketbrain.editor.folding.${key}`, label, kind: 'checkbox', source: 'application', description, section, sectionIndent: true,
			...(section === 'Java' || section === 'General' ? java : section === 'SQL' ? database : {}) });
	return [
		{ key: 'editor.showFoldingControls', label: 'Show code folding arrows', kind: 'checkbox', source: 'application',
			description: 'Show folding arrows in the editor gutter.', toggleValues: { enabled: 'mouseover', disabled: 'never' } },
		{ key: 'editor.showFoldingControls', label: 'Show code folding arrows mode', kind: 'select', source: 'application', inline: true,
			bare: true, gap: 6, description: 'Show the arrows all the time or only while the pointer is over the gutter.',
			options: [{ value: 'always', label: 'Always' }, { value: 'mouseover', label: 'On mouse hover' }] },
		{ key: 'fixed:folding.bottomArrows', label: 'Show bottom arrows', kind: 'checkbox', description: '', fixed: false, indent: true,
			requires: 'editor.showFoldingControls' },
		// The originals keep 49 px between Show bottom arrows and Fold by default:, and only 29 px from there to General.
		{ key: 'fixed:folding.caption', label: 'Fold by default:', kind: 'caption', description: '', fixed: true, spaceBefore: 21 },
		{ ...live('General', 'fileHeader', 'File header', 'Fold the leading comment of a Java file unless the caret is in it.'), sectionGap: 9 },
		fold('General', 'fileHeader', 'File header', true, { sectionGap: 9, ...database }),
		{ key: 'editor.foldingImportsByDefault', label: 'Imports', kind: 'checkbox', source: 'application', section: 'General',
			sectionIndent: true, description: 'Fold the import section when a file opens.' },
		// These three fold Java files only, so the rows of DataGrip keep their marks.
		live('General', 'documentationComments', 'Documentation comments', 'Fold the documentation comments of a Java file when it opens.'),
		fold('General', 'documentationComments', 'Documentation comments', false, database),
		live('General', 'methodBodies', 'Method bodies', 'Fold the bodies of the methods of a Java file when it opens.'),
		fold('General', 'methodBodies', 'Method bodies', false, database),
		live('General', 'customRegions', 'Custom folding regions', 'Fold the places between // region and // endregion of a Java file when it opens.'),
		fold('General', 'customRegions', 'Custom folding regions', false, database),
		live('Java', 'oneLineMethods', 'One-line methods', 'Show a method with one short statement on one line.'),
		live('Java', 'propertyAccessors', 'Simple property accessors', 'Fold a getter that reads a field or a setter that assigns its parameter.'),
		live('Java', 'innerClasses', 'Inner classes', 'Fold the classes inside a class when a file opens.'),
		live('Java', 'anonymousClasses', 'Anonymous classes', 'Fold the bodies of anonymous classes when a file opens.'),
		live('Java', 'annotations', 'Annotations', 'Fold multiline annotation arguments when a Java file opens.'),
		live('Java', 'closures', '"Closures" (anonymous classes implementing one method, before Java 8)', 'Show a single-method anonymous class with an arrow in a Java 7 or earlier module.'),
		live('Java', 'genericParameters', 'Generic constructor and method parameters', 'Show the type arguments of a constructor as <~> where they repeat those of the declared type.'),
		fold('Java', 'inferredVar', "Replace 'var' with inferred type", false, java),
		fold('Java', 'i18nStrings', 'I18n strings', true, java),
		live('Java', 'suppressWarnings', '@SuppressWarnings', 'Show @SuppressWarnings as the names it lists.'),
		live('Java', 'lineComments', 'End of line comments sequence', 'Fold line comments that follow each other when a file opens.'),
		live('Java', 'multilineComments', 'Multiline comments', 'Fold comments of several lines when a file opens.'),
		fold('JavaScript', 'oneLineFunctions', 'One-line functions in JavaScript and TypeScript', false, java),
		fold('JavaScript', 'objectLiterals', 'Object literals', false, java),
		fold('JavaScript', 'arrayLiterals', 'Array literals', false, java),
		fold('JavaScript', 'xmlLiterals', 'XML literals', false, java),
		live('JSON', 'jsonKeyCount', 'Show key count in folded JSON', 'Show the number of keys in folded objects. Arrays always show their element count.'),
		{ ...live('JSON', 'jsonFirstKey', 'Show the first key in folded JSON',
			'When key counts are off, show the first simple property. Clear this option to prefer "id" or "name".'), showDescription: true },
		fold('Markdown', 'frontMatter', 'Collapse front matter', true),
		fold('Markdown', 'links', 'Collapse links', true),
		fold('Markdown', 'tables', 'Collapse tables', false),
		fold('Markdown', 'codeFences', 'Collapse code fences', false),
		fold('Markdown', 'tableOfContents', 'Collapse table of contents', true),
		live('SQL', 'numericUnderscores', 'Put underscores inside numeric literals (6-digit or longer)', 'Display underscores in long SQL integers.'),
		live('XML', 'xmlTags', 'XML tags', 'Fold XML tags when a file opens.'),
		fold('XML', 'styleAttribute', "HTML 'style' attribute", true),
		live('XML', 'xmlEntities', 'XML entities', 'Show common XML entities as characters when a file opens.'),
		fold('XML', 'dataUris', 'Data URIs', true),
		fold('YAML', 'yamlLimit', 'Limit folded keys and values to', true),
		fold('YAML', 'yamlLimitLength', 'Folded key and value length', '20', { kind: 'number', inline: true, bare: true,
			width: 72, suffix: 'characters' }),
	];
};
export function createSettingsPages(keys: { mainMenuPlacementStorageKey: string;
  keepPopupsOpenForToggleItemsStorageKey: string; hideToolWindowsOnEditorTabDoubleClickStorageKey: string }): SettingsPage[] {
  const { mainMenuPlacementStorageKey, keepPopupsOpenForToggleItemsStorageKey,
    hideToolWindowsOnEditorTabDoubleClickStorageKey } = keys;
  // Editor > General > Appearance as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-editor-appearance-0229.png,
  // orig-dg/settings-editor-appearance-0229.png and the -2 shots of the lower half). DataGrip names the separators row for
  // statements and has no CSS color preview row.
  const editorAppearanceFields = (): SettingField[] => {
	const fixed = (section: string, key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}):
		SettingField => ({ key: `fixed:editor.${key}`, label, kind: 'checkbox', description: '', section, fixed: value, ...more });
	const caret = 'Caret', structure = 'Code Structure', presentation = 'Presentation', assistance = 'Code Assistance';
	return [
		{ key: 'editor.cursorBlinking', label: 'Caret blinking (ms):', kind: 'checkbox', section: caret,
			description: 'Blink the caret.', toggleValues: { enabled: 'blink', disabled: 'solid' } },
		// Code OSS blinks the caret every 500 ms.
		fixed(caret, 'caretBlinkPeriod', 'Caret blinking period', '500', { kind: 'number', inline: true, bare: true }),
		fixed(caret, 'smoothCaretBlinking', 'Use smooth caret blinking', false),
		{ key: 'editor.cursorStyle', label: 'Use block caret', kind: 'checkbox', section: caret,
			description: 'Show the caret as a block.', toggleValues: { enabled: 'block', disabled: 'line' } },
		fixed(caret, 'fullLineHeightCaret', 'Use full line height caret', false),
		{ key: 'editor.cursorSmoothCaretAnimation', label: 'Use smooth caret movement', kind: 'checkbox', section: caret,
			description: 'Animate the caret when it moves.', toggleValues: { enabled: 'on', disabled: 'off' } },
		fixed(caret, 'smoothCaretMovementStyle', 'Smooth caret movement style', 'snappy', { kind: 'select', inline: true, bare: true,
			options: [{ value: 'snappy', label: 'Snappy' }, { value: 'gliding', label: 'Gliding' }] }),
		fixed(structure, 'hardWrapGuides', 'Show hard wrap and visual guides (configured in Code Style options)', true),
		// The check box turns the numbers on or off; the list beside it picks how they are numbered.
		{ key: 'editor.lineNumbers', label: 'Show line numbers:', kind: 'checkbox', section: structure,
			description: 'Show line numbers in the gutter.', toggleValues: { enabled: 'on', disabled: 'off' } },
		{ key: 'editor.lineNumbers', label: 'Line numbering', kind: 'select', section: structure, inline: true, bare: true,
			description: 'Absolute and relative numbering are available. Hybrid numbering is not available yet.',
			options: [{ value: 'on', label: 'Absolute' }, { value: 'relative', label: 'Relative' },
				{ value: 'hybrid', label: 'Hybrid', disabled: true }] },
		fixed(structure, 'methodSeparators', 'Show method separators', false, { mode: 'java' }),
		fixed(structure, 'statementSeparators', 'Show lines between statements or functions', false, { mode: 'database' }),
		{ key: 'editor.guides.indentation', label: 'Show indent guides', kind: 'checkbox', section: structure,
			description: 'Display vertical indentation guides in the editor.' },
		{ key: 'editor.selectionHighlight', label: 'Highlight occurrences of selected text', kind: 'checkbox', section: presentation,
			description: 'Highlight other occurrences of the selected text in the active file.' },
		{ key: 'editor.renderWhitespace', label: 'Show whitespaces', kind: 'checkbox', section: presentation,
			description: 'Show whitespace characters.', toggleValues: { enabled: 'all', disabled: 'selection' } },
		...['Leading', 'Inner', 'Trailing', 'Selection'].map(name =>
			fixed(presentation, `whitespace${name}`, name, true, { indent: true })),
		{ key: renderAllCommentsKey, label: 'Render documentation comments', kind: 'checkbox', section: presentation, suffix: 'Reader mode uses it too',
			description: 'Draw the documentation comments of Java files in place of their text.' },
		fixed(presentation, 'inlayHintsEditorFont', 'Use editor font for inlay hints', false),
		fixed(presentation, 'tagTreeHighlighting', 'Enable HTML/XML tag tree highlighting', true),
		fixed(presentation, 'tagTreeLevels', 'Levels to highlight', '6', { kind: 'number', indent: true, spinner: true }),
		fixed(presentation, 'tagTreeOpacity', 'Opacity', '0.1', { kind: 'number', indent: true, spinner: true }),
		fixed(presentation, 'cssColorPreview', 'Show CSS color preview as background', false, { mode: 'java' }),
		{ key: 'editor.lightbulb.enabled', label: 'Show intention bulb', kind: 'checkbox', section: assistance,
			description: 'Show the bulb beside code that has quick fixes.', toggleValues: { enabled: 'onCode', disabled: 'off' } },
		fixed(assistance, 'intentionPreview', 'Show preview for intention actions when available', true),
		fixed(assistance, 'codeLensOnScrollbar', 'Show code lens on scrollbar hover', true),
	];
  };
  // Database > Query Execution as recorded in DataGrip 2026.3 (orig-dg/settings-query-execution-0232.png, -e2-0232.png and
  // -e3-0232.png): the three Execute actions in a list, the options of the chosen one beside it, and under a line the options
  // for every action. Execute (2) and Execute (3) have no key until Keymap gives them one.
  const queryExecutionFields = (): SettingField[] => {
	const inside = ['Ask what to execute', 'Smallest subquery or statement', 'Smallest statement', 'Largest statement',
		'Largest statement or batch', 'Whole script', 'Everything from caret'];
	const outside = ['Nothing', 'Whole script', 'Everything below caret'];
	const selection = ['Exactly as a single statement', 'Exactly as separate statements', 'Smart expand to script'];
	const options = (values: string[], supported: string[] = values) =>
		values.map(value => ({ value, label: value, ...(supported.includes(value) ? {} : { disabled: true }) }));
	const execute = (entry: number): SettingField[] => {
		const row = { group: 'execute', column: 'right' as const, entry };
		const shortcut: SettingField = { key: `fixed:database.execute${entry + 1}.shortcut`, label: 'Shortcut:', kind: 'caption',
			description: '', fixed: '', suffix: entry ? 'Assign' : 'Ctrl+Enter', ...row };
		const key = (first: string, later: string) => 'rocketbrain.database.' + (entry ? `execute${entry + 1}.${later}` : first), named = entry ? `Execute (${entry + 1})` : 'Ctrl+Enter';
		return [shortcut,
			{ key: key('executeCaretInside', 'caretInside'), label: 'When caret inside statement execute:', kind: 'select',
				source: 'application', description: `${named} runs the selected scope.`, options: options(inside), ...row },
			{ key: key('executeCaretOutside', 'caretOutside'), label: 'When caret outside statement execute:', kind: 'select',
				source: 'application', description: `Choose whether ${named} does nothing or runs a larger scope.`, options: options(outside), ...row },
			{ key: key('executeSelection', 'selection'), label: 'For selection execute:', kind: 'select', source: 'application',
				description: 'Choose how selected SQL statements are grouped.', options: options(selection), ...row },
			{ key: key('openResultsInNewTab', 'openResultsInNewTab'), label: 'Open results in new tab', kind: 'checkbox',
				source: 'application', description: 'Keep each query result in a separate tab.', ...row }];
	};
	const split = 'Split a script for execution in Generic and ANSI SQL dialects';
	return [
		{ key: 'fixed:database.executeActions', label: 'Execute actions', kind: 'list', description: '', fixed: '', bare: true,
			group: 'execute', items: [{ label: 'Execute', hint: 'Ctrl+Enter' }, { label: 'Execute (2)' }, { label: 'Execute (3)' }] },
		...execute(0), ...execute(1), ...execute(2),
		{ key: 'fixed:database.splitCaption', label: `${split}:`, kind: 'caption', description: '', fixed: '', separator: true },
		{ key: 'rocketbrain.database.splitGenericAnsi', label: split, kind: 'select', bare: true,
			source: 'application', description: 'Choose how a script is divided in these dialects.', options: options([
				'Into valid ANSI SQL statements or by separator', 'Into ANSI SQL statements', 'By statement separator']) },
		{ key: 'rocketbrain.database.reviewParameters', label: 'Review parameters before execution', kind: 'checkbox',
			source: 'application',
			description: 'Review values of named SQL parameters before running a statement.' },
		{ key: 'rocketbrain.database.showExecutionTime', label: 'Show query execution time in the editor after query completion',
			kind: 'checkbox', source: 'application', description: 'Display the elapsed time near the executed statement.' },
		{ key: 'rocketbrain.database.warnUnsafeQueries', label: 'Show warning before running potentially unsafe queries',
			kind: 'checkbox', source: 'application',
			description: 'Ask before an UPDATE or DELETE without WHERE runs.' },
	];
  };
  // System Settings as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-system-0222.png,
  // orig-dg/settings-system-0222.png); both originals show the same rows.
  const systemSettingsFields = (mode: 'java' | 'database'): SettingField[] => {
	const directory = 'This directory is preselected in "Open..." and "New | Project..." dialogs.';
	return [
		{ key: 'window.confirmBeforeClose', label: 'Confirm before exiting the IDE', kind: 'checkbox', source: 'application',
			toggleValues: { enabled: 'keyboardOnly', disabled: 'never' } },
		// "Don't ask again" of the question about a running program chooses Terminate process here (exitProgramsKey of rocketbrainExitQuestion.ts).
		{ key: 'rocketbrain.workbench.runQuestions.v1', label: 'When closing a tool window with a running process:', kind: 'select', source: 'layout',
			radio: true, horizontal: true, options: [{ value: 'terminate', label: 'Terminate process' },
				{ value: 'disconnect', label: 'Disconnect', disabled: true }, { value: 'ask', label: 'Ask' }] },
		{ key: 'window.restoreWindows', label: 'Reopen projects on startup', kind: 'checkbox',
			section: 'Project', source: 'application', toggleValues: { enabled: 'all', disabled: 'none' } },
		{ key: mode === 'java' ? 'rocketbrain.java.openProjectIn' : 'rocketbrain.datagrip.openProjectIn', label: 'Open project in',
			kind: 'select', section: 'Project', source: 'application', radio: true, horizontal: true,
			options: [{ value: 'newWindow', label: 'New window' }, { value: 'thisWindow', label: 'Current window' },
				{ value: 'ask', label: 'Ask' }] },
		mode === 'java'
			? { key: 'rocketbrain.java.newProject.defaultParent', label: 'Default project directory', kind: 'text',
				section: 'Project', source: 'application', description: directory, showDescription: true }
			: { key: 'rocketbrain.datagrip.newProject.defaultParent', label: 'Default project directory', kind: 'text',
				section: 'Project', source: 'application', description: directory, showDescription: true },
		{ key: 'files.enableTrash', label: 'Move files to the bin instead of deleting permanently', kind: 'checkbox',
			section: 'Files', source: 'application' },
		{ key: 'rocketbrain.workbench.saveWhenIdle', label: 'Save files if the IDE is idle for', kind: 'checkbox', section: 'Files',
			source: 'application' },
		{ key: 'rocketbrain.workbench.saveWhenIdleSeconds', label: 'Idle time in seconds', kind: 'number', section: 'Files', source: 'application',
			min: 1, max: 86400, requires: 'rocketbrain.workbench.saveWhenIdle', inline: true, bare: true, suffix: 'seconds' },
		{ key: 'files.autoSave', label: 'Save files when switching to a different application or a built-in terminal',
			kind: 'checkbox', section: 'Files', source: 'application', toggleValues: { enabled: 'onWindowChange', disabled: 'off' } },
		{ key: 'fixed:system.backup', label: 'Back up files before saving', kind: 'checkbox', section: 'Files', fixed: true },
		{ key: 'fixed:system.syncCaption', label: 'Sync external changes:', kind: 'caption', section: 'Files', fixed: true },
		{ key: 'fixed:system.syncOnActivation', label: 'When switching to the IDE window or opening an editor tab',
			kind: 'checkbox', section: 'Files', fixed: true, indent: true },
		{ key: 'fixed:system.syncPeriodically', label: 'Periodically when the IDE is inactive (experimental)',
			kind: 'checkbox', section: 'Files', fixed: true, indent: true },
	];
  };
  // Editor > General as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-editor-general-0245.json with the
  // scrolled shots settings-editor-general-0/-420/-840-0245.png, and the same in orig-idea). The two forms differ only in the
  // product named in the Caret Movement values. Rows without Rocketbrain behavior keep the recorded value and are disabled.
  const editorGeneralFields: SettingField[] = [
		{ key: 'editor.mouseWheelZoom', label: 'Change font size with Ctrl+Mouse Wheel in:', kind: 'checkbox', section: 'Mouse Control',
			source: 'application' },
		// The rows with rocketbrain.editor keys are those of rocketbrainEditorSettings.ts and rocketbrainCaretStops.ts.
		{ key: 'rocketbrain.editor.wheelZoomEditors', label: 'Change the font size in', kind: 'select', section: 'Mouse Control', source: 'application',
			radio: true, horizontal: true, bare: true, indent: true, requires: 'editor.mouseWheelZoom',
			options: [{ value: 'active', label: 'Active editor' }, { value: 'all', label: 'All editors' }] },
		{ key: 'editor.dragAndDrop', label: 'Move code fragments with drag-and-drop', kind: 'checkbox', section: 'Mouse Control',
			source: 'application', suffix: 'Hold Ctrl while dragging to copy instead' },
		{ key: 'rocketbrain.editor.softWrapFiles', label: 'Soft-wrap these files:', kind: 'checkbox', section: 'Soft Wraps', source: 'application' },
		{ key: 'rocketbrain.editor.softWrapFilePatterns', label: 'Soft-wrap file patterns', kind: 'text', section: 'Soft Wraps',
			source: 'application', requires: 'rocketbrain.editor.softWrapFiles', inline: true, bare: true, showDescription: true, width: 402, gap: 6,
			description: '* and ? match any text and one character; put ; between patterns' },
		{ key: 'editor.wrappingIndent', label: "Use the original line's indent for wrapped fragments", kind: 'checkbox',
			section: 'Soft Wraps', source: 'application', toggleValues: { enabled: 'same', disabled: 'none' } },
		{ key: 'rocketbrain.editor.softWrapAdditionalIndent', label: 'Add additional indent:', kind: 'number', section: 'Soft Wraps',
			source: 'application', min: 0, max: 40, requires: 'editor.wrappingIndent', indent: true, suffix: 'symbols', width: 49 },
		{ key: 'rocketbrain.editor.softWrapSignsOnCaretLineOnly', label: 'Only show soft-wrap indicators for the current line',
			kind: 'checkbox', section: 'Soft Wraps', source: 'application' },
		// The caret of Code OSS has no place behind the end of a line or inside a tab (docs/desktop-05820-editor-settings.md).
		{ key: 'fixed:editorGeneral.caretPlacement', label: 'Allow caret placement:', kind: 'caption', section: 'Virtual Space', fixed: true },
		{ key: 'fixed:editorGeneral.caretAfterLineEnd', label: 'After the end of line', kind: 'checkbox', section: 'Virtual Space',
			fixed: false, inline: true },
		{ key: 'fixed:editorGeneral.caretInsideTabs', label: 'Inside tabs', kind: 'checkbox', section: 'Virtual Space', fixed: false,
			inline: true },
		{ key: 'editor.scrollBeyondLastLine', label: 'Show virtual space at the bottom of the file', kind: 'checkbox',
			section: 'Virtual Space', source: 'application' },
		{ key: 'editor.cursorSurroundingLines', label: 'Vertical scroll offset:', kind: 'number', section: 'Scroll Offset',
			source: 'application', min: 0, max: 100, align: true, width: 72 },
		{ key: 'rocketbrain.editor.verticalScrollJump', label: 'Vertical scroll jump:', kind: 'number', section: 'Scroll Offset', source: 'application', min: 0, max: 100,
			align: true, width: 72 },
		{ key: 'rocketbrain.editor.horizontalScrollOffset', label: 'Horizontal scroll offset:', kind: 'number', section: 'Scroll Offset',
			source: 'application', min: 0, max: 100, align: true, width: 72 },
		{ key: 'rocketbrain.editor.horizontalScrollJump', label: 'Horizontal scroll jump:', kind: 'number', section: 'Scroll Offset',
			source: 'application', min: 0, max: 200, align: true, width: 72 },
		{ key: 'rocketbrain.editor.caretStopWords', label: 'When moving by words:', kind: 'select', section: 'Caret Movement', mode: 'database',
			source: 'application', align: true, width: 374, options: [{ value: 'current', label: 'Jump to the current word boundaries (DataGrip default)' }, { value: 'start', label: 'Always jump to the word start (Windows default)' },
			{ value: 'end', label: 'Always jump to the word end' }, { value: 'neighbor', label: 'Jump to the next/previous word boundaries' }, { value: 'both', label: 'Stop at both word boundaries' }] },
		{ key: 'rocketbrain.editor.caretStopLines', label: 'Upon line break:', kind: 'select', section: 'Caret Movement', mode: 'database',
			source: 'application', align: true, width: 374, options: [{ value: 'neighbor', label: 'Jump to the next/previous line boundaries (DataGrip default)' }, { value: 'none', label: 'Ignore line breaks (Unix default)' },
			{ value: 'both', label: 'Stop at both line boundaries (Windows default)' }, { value: 'current', label: 'Jump to the current line boundaries' }, { value: 'start', label: 'Always jump to the line start' }, { value: 'end', label: 'Always jump to the line end' }] },
		{ key: 'rocketbrain.editor.caretStopWords', label: 'When moving by words:', kind: 'select', section: 'Caret Movement', mode: 'java',
			source: 'application', align: true, width: 374, options: [{ value: 'current', label: 'Jump to the current word boundaries (IDE default)' }, { value: 'start', label: 'Always jump to the word start (Windows default)' },
			{ value: 'end', label: 'Always jump to the word end' }, { value: 'neighbor', label: 'Jump to the next/previous word boundaries' }, { value: 'both', label: 'Stop at both word boundaries' }] },
		{ key: 'rocketbrain.editor.caretStopLines', label: 'Upon line break:', kind: 'select', section: 'Caret Movement', mode: 'java',
			source: 'application', align: true, width: 374, options: [{ value: 'neighbor', label: 'Jump to the next/previous line boundaries (IDE default)' }, { value: 'none', label: 'Ignore line breaks (Unix default)' },
			{ value: 'both', label: 'Stop at both line boundaries (Windows default)' }, { value: 'current', label: 'Jump to the current line boundaries' }, { value: 'start', label: 'Always jump to the line start' }, { value: 'end', label: 'Always jump to the line end' }] },
		{ key: 'editor.smoothScrolling', label: 'Enable smooth scrolling', kind: 'checkbox', section: 'Scrolling', source: 'application' },
		{ key: 'rocketbrain.editor.caretBehavior', label: 'Caret behavior:', kind: 'select', section: 'Scrolling', radio: true,
			source: 'application', options: [{ value: 'keep', label: 'Keep the caret in place, scroll editor canvas' },
				{ value: 'move', label: 'Move caret, minimize editor scrolling' }] },
		{ key: 'editor.copyWithSyntaxHighlighting', label: 'Copy (Ctrl+C) as rich text', kind: 'checkbox', section: 'Rich-Text Copy',
			source: 'application', suffix: 'The copy keeps the look of the text: font, colors and styles' },
		{ key: 'fixed:editorGeneral.copyScheme', label: 'Color scheme for copied fragment:', kind: 'select', section: 'Rich-Text Copy',
			fixed: 'active', width: 185, options: [{ value: 'active', label: 'Active scheme' }] },
		{ key: 'files.trimTrailingWhitespace', label: 'Remove trailing spaces on:', kind: 'checkbox', section: 'On Save',
			source: 'application' },
		{ key: 'rocketbrain.editor.trailingSpacesLines', label: 'Lines to remove trailing spaces on', kind: 'select', section: 'On Save',
			source: 'application', requires: 'files.trimTrailingWhitespace', inline: true, bare: true, width: 128, gap: 6,
			options: [{ value: 'changed', label: 'Modified lines' }, { value: 'all', label: 'All lines' }] },
		{ key: 'rocketbrain.editor.keepTrailingSpacesOnCaretLine', label: 'Keep trailing spaces on caret line', kind: 'checkbox',
			section: 'On Save', source: 'application', requires: 'files.trimTrailingWhitespace', indent: true },
		{ key: 'files.trimFinalNewlines', label: 'Remove trailing blank lines at the end of saved files', kind: 'checkbox',
			section: 'On Save', source: 'application' },
		{ key: 'files.insertFinalNewline', label: 'Ensure every saved file ends with a line break', kind: 'checkbox', section: 'On Save',
			source: 'application' },
  ];
  // Editor > General > Code Completion with its Popup and Inline pages as recorded in IntelliJ IDEA and DataGrip 2026.3
  // (orig-idea/settings-code-completion-0250.png, -popup-0250.json and -popup-b-0250.png, -inline-0250.json;
  // orig-dg/settings-code-completion-popup-0250.json with the -567 and -1020 shots and -popup-combos-0250.json,
  // -inline-0250.json with -inline-b-0250.png). IntelliJ IDEA adds the single suggestion rows, Command Completion and
  // JavaScript; DataGrip adds Sort Suggestions with ML and SQL. Rows without Rocketbrain behavior keep the recorded value and are
  // disabled; Rocketbrain has no language model for inline completion.
  const codeCompletionPages = (): SettingsPage[] => {
	const fixed = (key: string, label: string, value: boolean | string, more: Partial<SettingField> = {}): SettingField =>
		({ key: `fixed:completion.${key}`, label, kind: 'checkbox', description: '', fixed: value, ...more });
	const java = { mode: 'java' as const }, database = { mode: 'database' as const };
	const levels = [['always', 'Always'], ['collisions', 'On collisions'], ['never', 'Never']].map(([value, label]) => ({ value, label }));
	const qualified = (key: string, label: string, value: string, more: Partial<SettingField> = {}) =>
		fixed(key, label, value, { kind: 'select', section: 'SQL', indent: true, align: true, width: 121, options: levels, ...database, ...more });
	const qualify = (key: string, label: string, description: string): SettingField => ({ key: `rocketbrain.sql.completion.${key}`, label, description, kind: 'select', source: 'application', section: 'SQL', indent: true, align: true, width: 121, options: levels, ...database });
	const choice = (key: string, label: string, description: string): SettingField => ({ key: `rocketbrain.sql.completion.${key}`, label, description, kind: 'checkbox', source: 'application', section: 'SQL', indent: true, ...database });
	const command = 'Command Completion', html = 'HTML', javascript = 'JavaScript', parameters = 'Parameter Info';
	const ml = 'Sort Suggestions with ML', sql = 'SQL', next = 'Next Edit Suggestions', languages = 'Display Suggestions For';
	const behavior = 'Behavior';
	return [
		{ id: 'code-completion', path: ['Editor', 'General', 'Code Completion'], fields: [],
			note: 'Suggests code while you type, in a popup or inline in the editor' },
		{ id: 'code-completion-popup', path: ['Editor', 'General', 'Code Completion', 'Popup'],
			note: 'Shows suggestions in a popup while you type, from what the code contains', fields: [
			{ key: 'rocketbrain.editor.completion.matchCase', label: 'Match case:', kind: 'checkbox', source: 'application', ...java, description: 'Suggest a name only where the typed letters are written as in it.' },
			fixed('matchCaseSql', 'Match case:', true, { ...database, description: 'Names of SQL are found whichever way they are written.' }),
			{ key: 'rocketbrain.editor.completion.matchCaseLetters', label: 'Match case letters', kind: 'select', source: 'application', ...java, description: 'The letters that have to be written alike.', radio: true, horizontal: true, inline: true,
				bare: true, requires: 'rocketbrain.editor.completion.matchCase', options: [{ value: 'first', label: 'First letter only' }, { value: 'all', label: 'All letters' }] },
			fixed('matchCaseLettersSql', 'Match case letters', 'first', { kind: 'select', radio: true, horizontal: true, inline: true, ...database,
				bare: true, options: [{ value: 'first', label: 'First letter only' }, { value: 'all', label: 'All letters' }] }),
			fixed('singleCaption', 'Automatically insert single suggestions for:', true, { kind: 'caption', ...java }),
			{ key: 'rocketbrain.editor.completion.insertSingle', label: 'Basic Completion', kind: 'checkbox', source: 'application', indent: true, suffix: 'Ctrl+Space', ...java, description: 'Ctrl+Space writes the only suggestion at once.' },
			fixed('singleSmart', 'Type-Matching Completion', true, { indent: true, suffix: 'Ctrl+Shift+Space', ...java }),
			{ key: 'rocketbrain.editor.completion.sortAlphabetically', label: 'Sort suggestions alphabetically', kind: 'checkbox', source: 'application', ...java, description: 'Sort the suggestions by their names.' },
			{ key: 'rocketbrain.sql.completion.sortAlphabetically', label: 'Sort suggestions alphabetically', kind: 'checkbox', source: 'application', ...database, description: 'Sort the suggestions by their names.' },
			{ key: 'editor.quickSuggestions', label: 'Show suggestions as you type', kind: 'checkbox', source: 'application', unsetWhenChecked: true,
				description: 'Show suggestions while typing.' },
			{ key: 'editor.acceptSuggestionOnCommitCharacter', label: 'Insert selected suggestion by pressing space, dot, or other context-dependent keys',
				kind: 'checkbox', source: 'application', indent: true, description: 'Accept a suggestion with its commit characters.' },
			fixed('documentationPopup', 'Show the documentation popup in', false),
			fixed('documentationDelay', 'Documentation popup delay', '500', { kind: 'number', inline: true, bare: true, suffix: 'ms', width: 50 }),
			{ key: 'rocketbrain.editor.completion.insertParentheses', label: 'Insert parentheses automatically when applicable', kind: 'checkbox', source: 'application', ...java, description: 'A completed method brings its parentheses.' },
			{ key: 'rocketbrain.sql.completion.parentheses', label: 'Insert parentheses automatically when applicable', kind: 'checkbox', source: 'application', ...database, description: 'A completed function brings its parentheses.' },
			fixed('excludedClasses', '', true, { kind: 'caption', suffix: 'Configure classes excluded from completion', ...java }),
			{ key: 'rocketbrain.java.commandCompletion', label: 'Enable command completion', kind: 'checkbox', source: 'application', section: command, ...java, description: 'List the commands that fit the code before a dot.' },
			fixed('commandGroup', 'Show command completion as a separate group', true, { section: command, indent: true, ...java }),
			fixed('commandReadOnly', 'Enable command completion for read-only files', true, { section: command, indent: true, ...java }),
			fixed('mlSort', 'Sort completion suggestions based on machine learning', true, { section: ml, sectionGap: 6, ...database }),
			fixed('mlSql', 'SQL', true, { section: ml, indent: true, ...database }),
			fixed('mlPositions', 'Mark position changes in the completion popup', false, { section: ml, spaceBefore: 8, ...database }),
			fixed('mlRelevant', 'Mark the most relevant item in the completion popup', false, { section: ml, ...database }),
			fixed('htmlTags', 'Enable auto-popup of tag name code completion when typing in HTML text', true, { section: html }),
			fixed('typeBased', 'Only type-based completion', false, { section: javascript, showDescription: true, ...java,
				description: 'Shows fewer suggestions, picked by what the types allow. This can make completion a good deal faster.' }),
			{ key: 'javascript.suggest.includeAutomaticOptionalChainCompletions', label: 'Suggest items with optional chaining for nullable types',
				kind: 'checkbox', section: javascript, source: 'application', ...java, description: 'Suggest members through ?. on values that may be null.' },
			{ key: 'javascript.suggest.classMemberSnippets.enabled', label: 'Expand method bodies in completion for overrides',
				kind: 'checkbox', section: javascript, source: 'application', ...java, description: 'Complete overridden methods with their bodies.' },
			fixed('namesCaption', 'Completion of names', true, { kind: 'caption', section: javascript, ...java }),
			fixed('variableNames', 'Suggest variable and parameter names', false, { section: javascript, ...java }),
			fixed('fieldNames', 'Suggest names for class fields', false, { section: javascript, ...java }),
			fixed('parameterTypes', 'Add type annotations for suggested parameter names', false, { section: javascript, ...java }),
			fixed('parameterNameHints', 'Show parameter name hints on completion', false, { section: parameters, ...java }),
			{ key: 'editor.parameterHints.enabled', label: 'Show the parameter info popup in', kind: 'checkbox', section: parameters,
				source: 'application', description: 'Show the parameters of a call while typing it.' },
			{ key: 'rocketbrain.java.parameterInfoDelay', label: 'Parameter info popup delay', kind: 'number', section: parameters, inline: true,
				bare: true, suffix: 'ms', width: 50, min: 0, max: 60000, requires: 'editor.parameterHints.enabled', ...java,
				source: 'application', description: 'Wait before showing Java parameters automatically.' },
			{ key: 'rocketbrain.sql.parameterInfoDelay', label: 'Parameter info popup delay', kind: 'number', section: parameters, inline: true, bare: true, suffix: 'ms', width: 50, min: 0, max: 60000,
				requires: 'editor.parameterHints.enabled', ...database, source: 'application', description: 'Wait before showing the parameters of a SQL call automatically.' },
			fixed('fullSignatures', 'Show full method signatures', false, { section: parameters }),
			{ key: 'rocketbrain.sql.completion.objectsFrom', label: 'Suggest objects from:', kind: 'select', source: 'application', radio: true, section: sql, ...database, description: 'The schemas whose tables and names are listed.', options: [
				{ value: 'path', label: 'The current search path only' }, { value: 'scope', label: 'The current scope' },
				{ value: 'all', label: 'All available schemas' }] },
			fixed('qualifyWith', 'Qualify object with:', true, { kind: 'caption', section: sql, ...database }),
			qualified('qualifyDatabase', 'Database:', 'always', { description: 'A console works in one database, so its name is not written.' }), qualify('schema', 'Schema:', 'Write the schema before the name of a table.'),
			qualify('table', 'Table/View:', 'Write the table before the name of a column.'), qualify('alias', 'Table/view alias:', 'Write the alias before the name of a column.'),
			fixed('qualifyIn', 'Qualify object in:', true, { kind: 'caption', section: sql, ...database }),
			qualify('basic', 'Basic completion', 'When names are written with what they belong to.'), qualify('join', 'JOIN completion', 'When the names of a completed JOIN are written with what they belong to.'),
			qualified('qualifyRefactoring', 'Refactoring', 'collisions', { description: 'A refactoring writes names as they stand in the statement.' }), qualified('qualifyTemplates', 'Live templates', 'collisions', { description: 'The templates of SQL write no names of their own.' }),
			qualify('dragDrop', 'Drag-n-Drop', 'When names dragged out of Database Explorer are written with what they belong to.'),
			fixed('joinCaption', 'JOIN clauses:', true, { kind: 'caption', section: sql, separator: true, ...database }),
			choice('joinAliases', 'Use aliases in completion for JOIN', 'A completed JOIN gives its table an alias.'), choice('invertJoin', 'Invert order of operands in auto-generated ON clause', 'The joined table stands first in the condition.'),
			choice('looseKeys', 'Suggest non-strict foreign keys based on the name matching', 'Tables can be joined by columns of the same name as well.'),
			fixed('aliasCaption', 'Table aliases:', true, { kind: 'caption', section: sql, ...database }),
			choice('addAliases', 'Automatically add aliases when completing table names', 'A completed table gets an alias at once.'), choice('suggestAliases', 'Suggest alias names in completion after table names', 'List an alias behind the name of a table.'),
			{ key: 'rocketbrain.sql.completion.customAliases', label: 'Custom aliases', kind: 'list', userParameters: true, aliases: true, bare: true, section: sql, ...database, source: 'application', description: '' },
			{ key: 'rocketbrain.sql.completion.acceptCharacters', label: 'Additional characters to accept completion:', kind: 'text', section: sql, width: 204, ...database, source: 'application', description: 'Each of them writes the chosen suggestion and then itself.' },
		] },
		{ id: 'code-completion-inline', path: ['Editor', 'General', 'Code Completion', 'Inline'],
			note: 'Shows suggestions as gray text in the editor while you type', noteGap: 5, fields: [
			fixed('inlineModels', 'Enable inline completion using language models:', true),
			fixed('inlineSource', 'Language models', 'local', { kind: 'select', radio: true, bare: true, indent: true, options: [
				{ value: 'local', label: 'Local' }, { value: 'both', label: 'Cloud and local', disabled: true },
				{ value: 'cloud', label: 'Cloud', disabled: true }] }),
			fixed('customModel', 'Configure a custom model in', true, { kind: 'caption', indent: true, comment: true,
				suffix: 'AI Assistant | Providers & API Keys' }),
			fixed('nextEdits', 'Enable next edit suggestions', false, { section: next, sectionGap: 11, showDescription: true,
				description: 'Only with cloud completion.' }),
			fixed('nextPreview', 'Preview instantly', false, { section: next, indent: true, showDescription: true,
				description: 'Fewer confirmations before a suggestion is shown.' }),
			fixed('nextChain', 'Chain suggestions', false, { section: next, indent: true, showDescription: true,
				description: 'Ask for the next suggestion after one is accepted.' }),
			fixed('languageKotlin', 'Kotlin', true, { section: languages, ...java }),
			...['Java', 'CSS-like', 'HTML', 'JavaScript / TypeScript'].map(name =>
				fixed(`language${name.replace(/[^A-Za-z]/g, '')}`, name, false, { section: languages, ...java })),
			fixed('languagesNote', 'Local inline completion covers only Python, JavaScript and TypeScript, and each of them needs a plugin that this edition does not include.', true,
				{ kind: 'caption', section: languages, comment: true, ...database }),
			fixed('multiLine', 'Enable multi-line suggestions', true, { section: behavior, showDescription: true,
				description: 'Otherwise suggestions stay on one line.' }),
			fixed('syncPopup', 'Synchronize inline and popup completion', false, { section: behavior, showDescription: true,
				description: 'Inline suggestions are also listed in the completion popup, so the two kinds of suggestion do not fight over keys.' }),
			fixed('downloadModels', 'Download models:', 'ask', { kind: 'select', section: behavior, width: 183, options: [
				{ value: 'ask', label: 'Ask before downloading' }, { value: 'auto', label: 'Automatically' }, { value: 'manual', label: 'Manually' }] }),
		] },
	];
  };
  return [
	// Appearance as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-appearance-0222.png,
	// orig-dg/settings-appearance-0222.png). Rows without Rocketbrain behavior keep the recorded value and are disabled.
	{ id: 'appearance', path: ['Appearance & Behavior', 'Appearance'], fields: [
		{ key: 'workbench.colorTheme', label: 'Theme', kind: 'select', source: 'application', addCurrent: true, options: [
			{ value: 'Dark 2026', label: 'Dark 2026' }, { value: 'Light 2026', label: 'Light 2026' },
			{ value: 'Dark Modern', label: 'Dark Modern' }, { value: 'Light Modern', label: 'Light Modern' },
			{ value: 'Default High Contrast', label: 'Dark High Contrast' },
			{ value: 'Default High Contrast Light', label: 'Light High Contrast' }] },
		{ key: 'window.autoDetectColorScheme', label: 'Sync with OS', kind: 'checkbox', source: 'application', inline: true },
		{ key: 'fixed:appearance.editorColorScheme', label: 'Editor color scheme', kind: 'select', fixed: 'Theme default', indent: true },
		{ key: 'fixed:appearance.differentToolWindowBackground', label: 'Different tool window background', kind: 'checkbox',
			fixed: false, indent: true, showDescription: true,
			description: 'The background is a shade lighter in dark themes and a shade darker in light ones' },
		{ key: 'fixed:appearance.customFont', label: 'Use custom font:', kind: 'checkbox', fixed: false },
		{ key: 'fixed:appearance.font', label: 'Font', kind: 'select', fixed: 'Malgun Gothic', inline: true, bare: true },
		{ key: 'fixed:appearance.fontSize', label: 'Size', kind: 'select', fixed: '12', inline: true },
		{ key: 'rocketbrain.workbench.compactMode', label: 'Compact mode', kind: 'checkbox', source: 'layout', section: 'UI Options',
			description: 'Controls are drawn smaller and closer together', showDescription: true },
		{ key: 'window.title', label: 'Always show full path in window header', kind: 'checkbox', source: 'application',
			toggleValues: { enabled: '${rootNameShort}${separator}${activeEditorLong}', disabled: '${rootNameShort}${separator}${activeEditorShort}' }, section: 'UI Options' },
		{ key: 'fixed:appearance.projectColors', label: 'Use project colors in main toolbar', kind: 'checkbox', fixed: true,
			section: 'UI Options', description: 'Each project gets its own main toolbar color, so windows of different projects can be told apart at a glance.', showDescription: true },
		{ key: keepPopupsOpenForToggleItemsStorageKey, label: 'Keep popups open for toggle items',
			kind: 'checkbox', source: 'layout', section: 'UI Options' },
		{ key: mainMenuPlacementStorageKey, label: 'Main menu', kind: 'select', source: 'layout', section: 'UI Options',
			options: [
				{ value: 'hamburger', label: 'Hide under Hamburger Button' },
				{ value: 'merge', label: 'Merge with Main Toolbar' },
				{ value: 'above', label: 'Show above Main Toolbar' },
			] },
		{ key: 'fixed:appearance.backgroundImage', label: 'Background Image…', kind: 'button', fixed: true, section: 'UI Options' },
		{ key: 'fixed:appearance.dragWithAlt', label: 'Drag-and-drop with Alt pressed only', kind: 'checkbox', fixed: false,
			section: 'UI Options', column: 'right' },
		{ key: 'workbench.list.smoothScrolling', label: 'Smooth scrolling', kind: 'checkbox', source: 'application',
			section: 'UI Options', column: 'right',
			help: 'The mouse wheel and the touchpad move every view in small, even steps rather than a line at a time' },
		{ key: 'fixed:appearance.mnemonicsInControls', label: 'Enable mnemonics in controls', kind: 'checkbox', fixed: true,
			section: 'UI Options', column: 'right' },
		{ key: 'fixed:appearance.mnemonicsInMenu', label: 'Enable mnemonics in menu', kind: 'checkbox', fixed: true,
			section: 'UI Options', column: 'right' },
		{ key: 'fixed:appearance.menuIcons', label: 'Display icons in menu items', kind: 'checkbox', fixed: true,
			section: 'UI Options', column: 'right' },
		{ key: 'workbench.tree.renderIndentGuides', label: 'Show indent guides', kind: 'checkbox', source: 'application',
			section: 'Tree Views', toggleValues: { enabled: 'always', disabled: 'none' } },
		{ key: 'fixed:appearance.smallerIndents', label: 'Use smaller indents', kind: 'checkbox', fixed: false,
			section: 'Tree Views', column: 'right' },
		{ key: 'rocketbrain.workbench.toolWindowBarsVisible', label: 'Show tool window bars', kind: 'checkbox', source: 'layout',
			section: 'Tool Windows' },
		{ key: 'rocketbrain.workbench.toolWindowNames', label: 'Show tool window names', kind: 'checkbox', source: 'layout',
			section: 'Tool Windows' },
		{ key: 'rocketbrain.toolWindows.sideBySideLeft', label: 'Side-by-side layout on the left', kind: 'checkbox', source: 'application',
			section: 'Tool Windows' },
		{ key: 'rocketbrain.toolWindows.sideBySideRight', label: 'Side-by-side layout on the right', kind: 'checkbox', source: 'application',
			section: 'Tool Windows' },
		{ key: 'rocketbrain.toolWindows.widescreen', label: 'Widescreen tool window layout', kind: 'checkbox', source: 'application',
			section: 'Tool Windows',
			help: 'Side tool windows take the full height, and the bottom ones end where the side ones begin' },
		{ key: 'rocketbrain.toolWindows.rememberSize', label: 'Remember size for each tool window', kind: 'checkbox', source: 'application',
			section: 'Tool Windows' },
		{ key: 'fixed:appearance.presentationZoom', label: 'Zoom', kind: 'select', fixed: '175%', section: 'Presentation Mode' },
		{ key: 'fixed:appearance.ideAntialiasing', label: 'IDE', kind: 'select', fixed: 'Subpixel', section: 'Antialiasing' },
		{ key: 'fixed:appearance.editorAntialiasing', label: 'Editor', kind: 'select', fixed: 'Subpixel', section: 'Antialiasing',
			column: 'right' },
	] },
	// Accessibility draws its own rows (rocketbrainSystemSettingsPages.ts): Zoom stages window.zoomLevel, Support screen readers stages
	// editor.accessibilitySupport and each sound box stages the sound of its Code OSS signal; the rest keep the recorded values.
	{ id: 'accessibility', path: ['Appearance & Behavior', 'Accessibility'], fields: [
		{ key: 'window.zoomLevel', label: 'Zoom:', kind: 'select', description: '' },
		{ key: 'fixed:accessibility.contrastScrollbars', label: 'Use contrast scrollbars', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:accessibility.redGreen', label: 'Adjust colors for red-green vision deficiency', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'editor.accessibilitySupport', label: 'Support screen readers', kind: 'checkbox', description: '' },
		{ key: 'fixed:accessibility.announceNotifications', label: 'Announce notifications with screen reader', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:accessibility.announcementMode', label: 'Announcement mode:', kind: 'select', fixed: 'After the current output finishes', description: '' },
		{ key: 'accessibility.signals.onDebugBreak', label: 'Breakpoint hit', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.progress', label: 'Status bar progress', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.lineHasError', label: 'Error on current line', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.positionHasError', label: 'Error under caret', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.lineHasWarning', label: 'Warning on current line', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.positionHasWarning', label: 'Warning under caret', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.diffLineInserted', label: 'Line added', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.diffLineDeleted', label: 'Line removed above', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.diffLineModified', label: 'Line changed', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.lineHasBreakpoint', label: 'Breakpoint on current line', kind: 'checkbox', description: '' },
		{ key: 'accessibility.signals.lineHasFoldedArea', label: 'Folded code on current line', kind: 'checkbox', description: '' },
	] },
	// Editor pages drawn by rocketbrainSystemSettingsPages.ts; their rows keep the originals' first values except the TextMate list.
	{ id: 'reader-mode', path: ['Editor', 'Reader Mode'], fields: [
		{ key: readerModeKeys.enabled, label: "Enable Reader mode", kind: 'checkbox', description: '' },
		{ key: readerModeKeys.documentation, label: "Rendered documentation comments", kind: 'checkbox', description: '' },
		{ key: readerModeKeys.highlighting, label: "Error and warning highlighting, inspection widget", kind: 'checkbox', description: '' },
		{ key: readerModeKeys.ligatures, label: "Font ligatures", kind: 'checkbox', description: '' },
		{ key: readerModeKeys.lineHeight, label: "Increased line height", kind: 'checkbox', description: '' },
		{ key: readerModeKeys.codeVision, label: "Code vision hints for usages, inheritors, and related problems", kind: 'checkbox', mode: 'java', description: '' },
		{ key: 'fixed:readerMode.format', label: "Format code according to preferred style", kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'emmet', path: ['Editor', 'Emmet'], mode: 'java', fields: [
		{ key: 'emmet.triggerExpansionOnTab', label: 'Expand abbreviation with', kind: 'select', description: '' },
	] },
	{ id: 'emmet-css', path: ['Editor', 'Emmet', 'CSS'], mode: 'java', fields: [
		{ key: 'emmet.excludeLanguages', label: 'Enable CSS Emmet', kind: 'checkbox', description: '' },
		{ key: 'fixed:emmet.css.fuzzySearch', label: 'Enable fuzzy search among CSS abbreviations', kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:emmet.css.unknownProperties', label: 'Enable expansion of unknown properties', kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:emmet.css.vendorPrefixes', label: 'Auto insert css vendor prefixes', kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'emmet-html', path: ['Editor', 'Emmet', 'HTML'], mode: 'java', fields: [
		{ key: 'emmet.excludeLanguages', label: 'Enable XML/HTML Emmet', kind: 'checkbox', description: '' },
		{ key: 'fixed:emmet.html.preview', label: 'Enable abbreviation preview', kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:emmet.html.urls', label: 'Enable automatic URL recognition while wrapping text with <a> tag', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:emmet.html.editPoint', label: 'Add edit point at the end of template', kind: 'checkbox', fixed: false, description: '' },
		{ key: 'emmet.preferences', label: 'Element separator in class names:', kind: 'text', description: '' },
		{ key: 'emmet.syntaxProfiles', label: 'Comment tags', kind: 'checkbox', description: '' },
	] },
	{ id: 'emmet-jsx', path: ['Editor', 'Emmet', 'JSX'], mode: 'java', fields: [
		{ key: 'emmet.excludeLanguages', label: 'Enable JSX Emmet', kind: 'checkbox', description: '' },
	] },
	{ id: 'copyright', path: ['Editor', 'Copyright'], mode: 'java', fields: [
		{ key: 'fixed:copyright.default', label: 'Default project copyright:', kind: 'select', fixed: 'No copyright', description: '' },
	] },
	{ id: 'copyright-formatting', path: ['Editor', 'Copyright', 'Formatting'], mode: 'java', fields: [
		{ key: 'fixed:copyright.prefixEachLine', label: "Prefix each line", kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:copyright.separatorBefore', label: "Separator before", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:copyright.separatorAfter', label: "Separator after", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:copyright.box', label: "Box", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:copyright.blankBefore', label: "Add blank line before", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:copyright.blankAfter', label: "Add blank line after", kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'duplicates', path: ['Editor', 'Duplicates'], mode: 'database', fields: [
		{ key: 'fixed:duplicates.names', label: "Tag or attribute names", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:duplicates.values', label: "Attribute values", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:duplicates.texts', label: "Texts", kind: 'checkbox', fixed: false, description: '' },
	] },
	{ id: 'grammar-style', path: ['Editor', 'Natural Languages', 'Grammar and Style'], fields: [
		{ key: 'fixed:grammar.stringLiterals', label: "String literals", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:grammar.comments', label: "Comments", kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:grammar.documentation', label: "Documentation", kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:grammar.commitMessages', label: "Commit messages", kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'language-injections', path: ['Editor', 'Language Injections'], fields: [
		{ key: 'fixed:languageInjections.list', label: 'Language injections', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'textmate-bundles', path: ['Editor', 'TextMate Bundles'], fields: [
		{ key: 'fixed:textmate.bundles', label: 'TextMate bundles', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'natural-languages', path: ['Editor', 'Natural Languages'], fields: [
		{ key: 'fixed:naturalLanguages.languages', label: 'Languages:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:naturalLanguages.download', label: "Download language updates automatically", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:naturalLanguages.autofix', label: "Automatically fix simple issues as you type", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:naturalLanguages.oxford', label: "Use Oxford Spelling for British English", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:naturalLanguages.specification', label: "Enable AI agent specification analysis", kind: 'checkbox', fixed: false, description: '' },
	] },
	{ id: 'spelling', path: ['Editor', 'Natural Languages', 'Spelling'], fields: [
		{ key: 'fixed:spelling.singleDictionary', label: "Use single dictionary for saving words:", kind: 'checkbox', fixed: false, description: '' },
		{ key: 'fixed:spelling.dictionaries', label: 'Custom dictionaries (plain text word lists, hunspell):', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:spelling.accepted', label: 'Accepted words:', kind: 'caption', fixed: true, description: '' },
	] },
	// Data Editor and Viewer under Appearance & Behavior draws its own rows and preview (rocketbrainSystemSettingsPages.ts).
	{ id: 'data-editor-appearance', path: ['Appearance & Behavior', 'Data Editor and Viewer'], fields: [
		{ key: 'rocketbrain.database.dataEditor.customFont', label: 'Use custom font:', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.database.dataEditor.fontFamily', label: 'Font:', kind: 'select', description: '' },
		{ key: 'rocketbrain.database.dataEditor.fontSize', label: 'Size:', kind: 'number', min: 6, max: 72, description: '' },
		{ key: 'rocketbrain.database.dataEditor.lineHeight', label: 'Line height:', kind: 'number', min: 0.6, max: 3, description: '' },
		{ key: 'rocketbrain.database.dataEditor.alternateRowColors', label: 'Alternate row colors', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.database.dataEditor.booleanDisplay', label: 'Show boolean values as:', kind: 'select', description: '' },
	] },
	// The action tree renders these as the Quick Actions Popup Toolbar rows.
	{ id: 'menus-toolbars', path: ['Appearance & Behavior', 'Menus and Toolbars'], fields: [
		{ key: 'rocketbrain.database.dataEditor.quickActionRelatedRows', label: 'Related Rows', kind: 'checkbox',
			description: 'Show the Related Rows action for a supported selected row.' },
		{ key: 'rocketbrain.database.dataEditor.quickActionOpenUrl', label: 'Open URL', kind: 'checkbox',
			description: 'Show Open URL for an HTTP or HTTPS value in the selected cell.' },
		{ key: 'rocketbrain.database.dataEditor.quickActionOpenFile', label: 'Open File URI', kind: 'checkbox',
			description: 'Show Open File URI for a local file URI in the selected cell.' },
	] },
	{ id: 'quick-lists', path: ['Appearance & Behavior', 'Quick Lists'], fields: [] },
	// Appearance & Behavior > Required Plugins, Trusted Locations, Path Variables (rocketbrainAppearancePages.ts) and Presentation Assistant
	// (rocketbrainDatabaseMiscPages.ts), in both modes; the fields name their rows for Settings search.
	{ id: 'required-plugins', path: ['Appearance & Behavior', 'Required Plugins'], fields: [
		{ key: 'fixed:requiredPlugins.list', label: 'Required plugins', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'trusted-locations', path: ['Appearance & Behavior', 'Trusted Locations'], fields: [
		{ key: 'fixed:trustedLocations.list', label: 'Trusted locations', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'path-variables', path: ['Appearance & Behavior', 'Path Variables'], fields: [
		{ key: 'fixed:pathVariables.ignored', label: 'Ignored Variables:', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'presentation-assistant', path: ['Appearance & Behavior', 'Presentation Assistant'], fields: [
		{ key: 'fixed:presentation.show', label: 'Show action names and shortcuts in popup', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:presentation.size', label: 'Popup size:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:presentation.duration', label: 'Display for:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:presentation.position', label: 'Position:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:presentation.keymaps', label: 'Keymaps', kind: 'caption', fixed: true, description: '' },
	] },
	// Notifications as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-dg/settings-notifications-0228.png,
	// orig-idea/settings-notifications-0228.png); both originals show the same page.
	{ id: 'notifications', path: ['Appearance & Behavior', 'Notifications'], fields: [
		{ key: 'rocketbrain.database.displayBalloonNotifications', label: 'Display balloon notifications',
			kind: 'checkbox', source: 'application',
			description: 'Notifications remain in the Notifications tool window when balloons are hidden.' },
		{ key: 'fixed:notifications.system', label: 'Enable system notifications', kind: 'checkbox', fixed: true },
		{ key: 'workbench.notifications.position', label: 'Notification location', kind: 'select', source: 'application',
			options: [{ value: 'bottom-right', label: 'Bottom Right' },
				{ value: 'bottom-left', label: 'Bottom Left' }, { value: 'top-right', label: 'Top Right' }] },
		// Rocketbrain has no notification groups; the list and the options for a group keep the recorded values.
		{ key: 'fixed:notifications.groups', label: 'Notifications', kind: 'list', fixed: true, bare: true, group: 'groups' },
		{ key: 'fixed:notifications.popupType', label: 'Popup type', kind: 'select', fixed: 'Balloon', group: 'groups',
			column: 'right', options: [{ value: 'Balloon', label: 'Balloon' }] },
		{ key: 'fixed:notifications.showInToolWindow', label: 'Show in tool window', kind: 'checkbox', fixed: true,
			group: 'groups', column: 'right' },
		{ key: 'fixed:notifications.playSound', label: 'Play sound', kind: 'checkbox', fixed: false, group: 'groups',
			column: 'right' },
		{ key: 'fixed:notifications.dontAskAgain', label: "Don't ask again notifications", kind: 'list', fixed: true,
			tools: [{ label: 'Remove', icon: 'remove' }] },
	] },
	// Scopes and File Colors in both modes (orig-idea/settings-scopes-0283.png, settings-file-colors-0227.png and the same in orig-dg).
	{ id: 'file-scopes', path: ['Appearance & Behavior', 'Scopes'], fields: [] },
	{ id: 'file-colors', path: ['Appearance & Behavior', 'File Colors'], fields: [] },
	{ id: 'system-settings-datagrip', path: ['Appearance & Behavior', 'System Settings'], mode: 'database',
		fields: systemSettingsFields('database') },
	{ id: 'system-settings-java', path: ['Appearance & Behavior', 'System Settings'], mode: 'java',
		fields: systemSettingsFields('java') },
	// Appearance & Behavior > System Settings > HTTP Proxy (rocketbrainHttpProxyPage.ts draws it from the editor's proxy settings).
	// System Settings children (rocketbrainSystemSettingsPages.ts); the fields name their rows for Settings search. Server Certificates
	// stages http.proxyStrictSSL, turned off when non-trusted certificates are accepted.
	{ id: 'data-sharing', path: ['Appearance & Behavior', 'System Settings', 'Data Sharing'], fields: [
		{ key: 'fixed:dataSharing.errors', label: 'Send error reports automatically', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:dataSharing.statistics', label: 'Send anonymous usage statistics', kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'date-formats', path: ['Appearance & Behavior', 'System Settings', 'Date Formats'], fields: [
		{ key: 'fixed:dateFormats.override', label: 'Override system date and time format', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:dateFormats.format', label: 'Date format:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:dateFormats.hours', label: 'Use 24-hour time', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:dateFormats.pretty', label: 'Use pretty formatting', kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'kerberos', path: ['Appearance & Behavior', 'System Settings', 'Kerberos Authentication'], mode: 'database', fields: [
		{ key: 'fixed:kerberos.config', label: 'Krb5 config:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:kerberos.debug', label: 'Kerberos debug logging', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:kerberos.jgss', label: 'JGSS debug logging', kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'language-region', path: ['Appearance & Behavior', 'System Settings', 'Language and Region'], fields: [
		{ key: 'fixed:language.language', label: 'Language:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:language.region', label: 'Region:', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'passwords', path: ['Appearance & Behavior', 'System Settings', 'Passwords'], fields: [
		{ key: 'fixed:passwords.save', label: 'Save passwords:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:passwords.keepass', label: 'In KeePass', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:passwords.forget', label: 'Do not save, forget passwords after restart', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'process-elevation', path: ['Appearance & Behavior', 'System Settings', 'Process Elevation'], mode: 'java', fields: [
		{ key: 'fixed:elevation.keep', label: 'Keep UAC authorization for', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:elevation.extend', label: 'Extend the time limit when starting a new process', kind: 'checkbox', fixed: true, description: '' },
	] },
	{ id: 'server-certificates', path: ['Appearance & Behavior', 'System Settings', 'Server Certificates'], fields: [
		{ key: 'http.proxyStrictSSL', label: 'Accept non-trusted certificates automatically', kind: 'checkbox', description: '' },
		{ key: 'fixed:certificates.accepted', label: 'Accepted certificates:', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'http-proxy', path: ['Appearance & Behavior', 'System Settings', 'HTTP Proxy'], fields: [
		{ key: 'http.proxySupport', label: 'No proxy', kind: 'text', unsetWhenEmpty: true, description: '' },
		{ key: 'http.proxy', label: 'Host name:', kind: 'text', unsetWhenEmpty: true, description: '' },
		{ key: 'http.noProxy', label: 'No proxy for:', kind: 'text', description: '' },
	] },
	{ id: 'updates', path: ['Appearance & Behavior', 'System Settings', 'Updates'], desktopOnly: true, fields: [
		{ key: 'rocketbrain.desktop.autoCheckUpdates', label: 'Check IDE updates automatically', kind: 'checkbox',
			source: 'application', description: 'Notify when a newer Rocketbrain Desktop release is available.' },
		{ key: 'rocketbrain.desktop.updateChannel', label: 'Check IDE updates for', kind: 'select',
			source: 'application', description: 'Choose which GitHub release channel is checked.',
			options: [{ value: 'installed', label: 'Installed release channel' },
				{ value: 'stable', label: 'Stable Releases' },
				{ value: 'development', label: 'Development Releases' }] },
	] },
	// Editor > File Types, drawn by rocketbrainFileTypes.ts in both modes.
	{ id: 'file-types', path: ['Editor', 'File Types'], fields: [], note: 'File name patterns' },
	{ id: 'editor-general', path: ['Editor', 'General'], fields: editorGeneralFields },
	// Editor > Code Editing as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-code-editing-0247.png with the
	// scrolled shot -200-0247.png, the same in orig-idea, and the Next Error list in settings-code-editing-next-error-0247.json).
	// IntelliJ IDEA adds Suppress with @SuppressWarnings. Rows without Rocketbrain behavior keep the recorded value and are disabled.
	{ id: 'editor-code-editing', path: ['Editor', 'Code Editing'], fields: [
		{ key: 'editor.matchBrackets', label: 'Matched brace', kind: 'checkbox', section: 'Highlight on Caret Movement',
			source: 'application', toggleValues: { enabled: 'always', disabled: 'never' } },
		{ key: 'rocketbrain.editor.currentScope', label: 'Current scope', kind: 'checkbox', section: 'Highlight on Caret Movement',
			source: 'application' },
		{ key: 'editor.occurrencesHighlight', label: 'Usages of element at caret', kind: 'checkbox', section: 'Highlight on Caret Movement',
			source: 'application', toggleValues: { enabled: 'singleFile', disabled: 'off' } },
		// Problems show on hover either way, so the row is not the hover switch of Code OSS (docs/desktop-04530-documentation-options.md).
		{ key: 'rocketbrain.editor.documentationOnHover', label: 'Show quick documentation on hover', kind: 'checkbox', section: 'Quick Documentation',
			source: 'application' },
		{ key: 'rocketbrain.editor.refactoringOptions', label: 'Specify refactoring options:', kind: 'select', section: 'Refactorings',
			radio: true, source: 'application', options: [{ value: 'editor', label: 'In the editor' }, { value: 'dialog', label: 'In modal dialogs' }] },
		{ key: 'rocketbrain.editor.preselectRename', label: 'Preselect current symbol name for Rename refactoring', kind: 'checkbox',
			section: 'Refactorings', source: 'application' },
		{ key: 'rocketbrain.editor.inlineDialogForLocals', label: 'Show inline dialog for local variables', kind: 'checkbox',
			section: 'Refactorings', source: 'application' },
		{ key: 'rocketbrain.editor.errorStripeMarkHeight', label: 'Error stripe mark min height:', kind: 'number', section: 'Error Highlighting',
			source: 'application', min: 1, max: 50, suffix: 'pixels', width: 50 },
		{ key: 'rocketbrain.editor.autoreparseDelay', label: 'Autoreparse delay:', kind: 'number', section: 'Error Highlighting',
			source: 'application', min: 0, max: 60000, suffix: 'milliseconds', width: 50 },
		// The same choice as in the popup of the inspection widget (nextProblemKey of rocketbrainInspectionWidget.ts).
		{ key: 'rocketbrain.workbench.nextProblem', label: "The 'Next Error' action goes through:", kind: 'select', section: 'Error Highlighting',
			source: 'layout', width: 258,
			options: [{ value: 'highest', label: 'The problems with the highest priority' }, { value: 'all', label: 'All problems' }] },
		{ key: 'rocketbrain.java.suppressWithAnnotation', label: 'Suppress with @SuppressWarnings', kind: 'checkbox', section: 'Error Highlighting',
			mode: 'java', source: 'application' },
		{ key: 'editor.hover.delay', label: 'Tooltip delay:', kind: 'number', section: 'Editor Tooltips', source: 'application',
			min: 0, max: 10000, suffix: 'milliseconds', width: 50 },
	] },
	// Editor > Font (rocketbrainFontPage.ts draws it). The font and its fallback are the first two families of editor.fontFamily.
	{ id: 'editor-font', path: ['Editor', 'Font'], fields: [
		{ key: 'editor.fontFamily', label: 'Font', kind: 'text', description: '' },
		{ key: 'editor.fontSize', label: 'Size', kind: 'number', description: '' },
		{ key: 'editor.lineHeight', label: 'Line height', kind: 'number', description: '' },
		{ key: 'editor.fontLigatures', label: 'Enable ligatures', kind: 'checkbox', description: '' },
		{ key: 'editor.fontWeight', label: 'Main weight', kind: 'select', description: '' },
	] },
	// Editor > Color Scheme and its pages (rocketbrainColorSchemePages.ts draws them). The colors go to the three customization settings.
	{ id: 'color-scheme:', path: ['Editor', 'Color Scheme'], fields: [
		{ key: 'editor.tokenColorCustomizations', label: 'Scheme:', kind: 'text', unsetWhenEmpty: true, description: '' },
		{ key: 'editor.semanticTokenColorCustomizations', label: 'Colors of code', kind: 'text', unsetWhenEmpty: true, description: '' },
	] },
	...[...new Set([...colorSchemePageOrder.java, ...colorSchemePageOrder.database])].map((name): SettingsPage => ({
		id: `color-scheme:${name}`, path: ['Editor', 'Color Scheme', name], fields: [],
		...!colorSchemePageOrder.database.includes(name) ? { mode: 'java' as const } : !colorSchemePageOrder.java.includes(name) ? { mode: 'database' as const } : {},
	})),
	// Pages drawn from the recordings (rocketbrainRecordedPages.ts). Their settings are written on Apply like every other row's.
	...recordedSettingsPages.map((page): SettingsPage => ({
		id: recordedPageId(page), path: page.path.split(' > '), searchText: () => recordedPageText(page), ...page.mode ? { mode: page.mode } : {},
		fields: (recordedPageSettings[page.path] ?? []).map(({ key, label }) => ({ key, label, kind: 'text' as const, description: '' })),
	})),
	// Tools > CSV Formats of IntelliJ IDEA is the page DataGrip has under Database.
	{ id: 'csv-formats-java', path: ['Tools', 'CSV Formats'], mode: 'java', searchText: () => 'Formats:\nValue separator:\nRow separator:\nNull value text:\nAdd row prefix/suffix\nQuotation:\nQuote values:\nTrim whitespaces\nFirst row is header\nFirst column is header', fields: [
		{ key: 'rocketbrain.database.csvFormats', label: 'CSV Formats', kind: 'list', csvFormats: true, bare: true, spaceBefore: 0, source: 'application', description: '' },
	] },
	// Editor > File Encodings (rocketbrainFileEncodingsPage.ts draws it): files.encoding for the user (Global Encoding), for the
	// workspace (Project Encoding) and for the workspace's properties files.
	{ id: 'file-encodings', path: ['Editor', 'File Encodings'], fields: [
		{ key: 'files.encoding', label: 'File Encodings', kind: 'select', description: '', unsetWhenEmpty: true },
	] },
	// Editor > File and Code Templates (rocketbrainFileTemplatesPage.ts draws it): the changed and added templates, and the scheme in use.
	{ id: 'file-templates', path: ['Editor', 'File and Code Templates'], fields: [
		{ key: 'rocketbrain.fileTemplates', label: 'File and Code Templates', kind: 'text', description: '' },
		{ key: 'rocketbrain.fileTemplateScheme', label: 'Scheme:', kind: 'text', description: '' },
	] },
	{ id: 'editor-live-templates', path: ['Editor', 'Live Templates'], fields: liveTemplatesFields() },
	{ id: 'external-tools', path: ['Tools', 'External Tools'], fields: [
		{ key: 'rocketbrain.externalTools', label: 'External Tools', kind: 'list', externalTools: true, bare: true, spaceBefore: 0, source: 'application', description: '' },
	] },
	// Editor > TODO in both modes, after TextMate Bundles as both originals place it (orig-{idea,dg}/settings-todo-0281).
	{ id: 'todo', path: ['Editor', 'TODO'], fields: [
		{ key: 'rocketbrain.database.todoMultiline',
			label: 'Treat indented text on the following lines as part of the same TODO',
			kind: 'checkbox', source: 'application' },
	] },
	// Smart Keys as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-smart-keys-0230.png with combo1-popup and
	// combo2-popup, orig-idea/settings-smart-keys-0230.png and -2). IDEA adds a documentation stub row and the JavaDoc and Kotlin groups.
	...codeCompletionPages(),
	// Editor > General > Breadcrumbs as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-breadcrumbs-0251.json,
	// orig-dg/settings-breadcrumbs-b-0252.json): Show breadcrumbs is checked, Bottom is chosen and every language box is clear, so
	// no editor shows breadcrumbs until its language is checked. The SQL console toolbar keeps its row above the editor.
	{ id: 'editor-breadcrumbs', path: ['Editor', 'General', 'Breadcrumbs'], fields: [
		{ key: 'breadcrumbs.enabled', label: 'Show breadcrumbs', kind: 'checkbox', source: 'application',
			description: 'Show where the caret is in the code structure, in editors of the languages checked below.' },
		{ key: 'rocketbrain.editor.breadcrumbsPlacement', label: 'Placement:', kind: 'select', source: 'application', radio: true,
			horizontal: true, indent: true, requires: 'breadcrumbs.enabled', options: [{ value: 'top', label: 'Top' },
				{ value: 'bottom', label: 'Bottom' }], description: 'Show breadcrumbs above or below the editor.' },
		{ key: 'fixed:breadcrumbs.languages', label: 'Languages:', kind: 'caption', description: '', fixed: true, indent: true,
			requires: 'breadcrumbs.enabled' },
		...editorLanguageBoxes('rocketbrain.editor.breadcrumbs', 'breadcrumbs', { unsetWhenUnchecked: true,
			requires: 'breadcrumbs.enabled' }, false),
		{ key: 'fixed:breadcrumbs.colors', label: '', kind: 'caption', description: '', fixed: true, suffix: 'Manage colors', colors: { page: 'General', row: 'Editor > Breadcrumbs > Default' } },
	] },
	// Editor > General > Sticky Lines as recorded in IntelliJ IDEA and DataGrip 2026.3 (orig-idea/settings-sticky-lines-0251.json,
	// orig-dg/settings-sticky-lines-0251.json). Clearing the first box disables the rows under it
	// (orig-idea/settings-sticky-lines-off-0251.json).
	{ id: 'editor-sticky-lines', path: ['Editor', 'General', 'Sticky Lines'], fields: [
		{ key: 'editor.stickyScroll.enabled', label: 'Show sticky lines while scrolling', kind: 'checkbox', source: 'application',
			description: 'Keep the first lines of the scopes around the top line at the top of the editor.' },
		{ key: 'editor.stickyScroll.maxLineCount', label: 'Maximum number of lines:', kind: 'number', source: 'application', min: 1,
			max: 20, width: 49, indent: true, requires: 'editor.stickyScroll.enabled', description: 'The most lines kept at the top.' },
		{ key: 'fixed:stickyLines.languages', label: 'Languages:', kind: 'caption', description: '', fixed: true, indent: true,
			requires: 'editor.stickyScroll.enabled' },
		...editorLanguageBoxes('editor.stickyScroll.enabled', 'stickyLines', { unsetWhenChecked: true,
			requires: 'editor.stickyScroll.enabled' }, true),
		{ key: 'fixed:stickyLines.colors', label: '', kind: 'caption', description: '', fixed: true, suffix: 'Manage colors', colors: { page: 'General', row: 'Editor > Sticky Lines > Background' } },
	] },
	{ id: 'editor-smart-keys', path: ['Editor', 'General', 'Smart Keys'], fields: [
		{ key: 'rocketbrain.editor.smartKeys.homeFirstNonWhitespace', label: 'Home moves caret to first non-whitespace character', kind: 'checkbox', source: 'application', description: 'Home goes to the first word of a line, and from there to its start.' },
		{ key: 'rocketbrain.editor.smartKeys.endBlankLineIndent', label: 'End on blank line moves caret to indent position', kind: 'checkbox', source: 'application', description: 'End fills an empty line up to the depth its code would have.' },
		{ key: 'editor.autoClosingBrackets', label: 'Insert paired brackets (), [], {}, <>', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the SQL language configuration to close supported brackets. Angle brackets are not included.' },
		{ key: 'editor.autoClosingQuotes', label: 'Insert pair quote', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the language configuration to close single and double quotes where allowed.' },
		{ key: 'rocketbrain.java.reformatBlockOnBrace', label: "Reformat block on typing '}'", kind: 'checkbox', source: 'application', mode: 'java', description: 'Lay out a Java block when its closing brace is typed.' },
		{ key: 'fixed:smartKeys.reformatBlockOnBrace', label: "Reformat block on typing '}'", kind: 'checkbox', description: '', fixed: true, mode: 'database' },
		{ key: 'rocketbrain.editor.smartKeys.camelHumps', label: 'Use "CamelHumps" words', kind: 'checkbox', source: 'application', description: 'Moving, selecting and deleting by words stop at the parts of a name.' },
		{ key: 'rocketbrain.editor.smartKeys.camelHumpsDoubleClick', label: 'Honor "CamelHumps" words settings when selecting on double click', kind: 'checkbox', source: 'application', description: 'Two clicks take a part of a name.' },
		{ key: 'editor.autoSurround', label: 'Surround selection on typing quote or brace', kind: 'checkbox',
			source: 'application', toggleValues: { enabled: 'languageDefined', disabled: 'never' },
			description: 'Use the language configuration to wrap a selection with supported quotes or brackets.' },
		{ key: 'rocketbrain.editor.smartKeys.doubleCtrlCarets', label: 'Add multiple carets on double Ctrl with arrow keys', kind: 'checkbox', source: 'application', description: 'Ctrl pressed twice and held adds a caret with the up and down arrows.' },
		{ key: 'rocketbrain.editor.smartKeys.tabOutOfBrackets', label: 'Jump outside closing bracket/quote with Tab when typing', kind: 'checkbox', source: 'application', description: 'Tab goes behind a bracket or quote that came with the typed one.' },
		{ key: 'rocketbrain.editor.smartKeys.enterSmartIndent', label: 'Smart indent', kind: 'checkbox', source: 'application', description: 'Enter puts the caret where the code of the new line belongs.', section: 'Enter' },
		{ key: 'rocketbrain.editor.smartKeys.enterPairBrace', label: "Insert pair '}'", kind: 'checkbox', source: 'application', description: 'Enter behind an open brace adds the one that closes it.', section: 'Enter' },
		{ key: 'rocketbrain.editor.smartKeys.enterCloseBlockComment', label: 'Close block comment', kind: 'checkbox', source: 'application', description: 'Enter in a new block comment adds its end.', section: 'Enter' },
		{ key: 'rocketbrain.editor.smartKeys.enterDocumentationStub', label: 'Insert documentation comment stub', kind: 'checkbox', source: 'application', description: 'Enter behind /** adds the tags of the declaration below.', section: 'Enter', mode: 'java' },
		{ key: 'rocketbrain.editor.smartKeys.unindentOnBackspace', label: 'Unindent on Backspace', kind: 'select', source: 'application', description: 'How far Backspace goes before the first word of a line.',
			options: [{ value: 'disabled', label: 'Disabled' }, { value: 'proper', label: 'To proper indent position' },
				{ value: 'nearest', label: 'To nearest indent position' }] },
		{ key: 'rocketbrain.editor.smartKeys.reformatOnPaste', label: 'Reformat on paste', kind: 'select', source: 'application', description: 'What becomes of pasted code.',
			options: [{ value: 'none', label: 'None' }, { value: 'indentBlock', label: 'Indent block' },
				{ value: 'indentEachLine', label: 'Indent each line' }, { value: 'reformatBlock', label: 'Reformat block' }] },
		{ key: 'rocketbrain.editor.smartKeys.reformatAgain', label: 'Reformat again to remove custom line breaks', kind: 'checkbox', source: 'application', description: 'Reformat Code run a second time leaves out the line breaks that are not needed.' },
		{ key: 'rocketbrain.editor.smartKeys.javadocClosingTag', label: 'Automatically insert closing tag in JavaDoc', kind: 'checkbox', source: 'application', description: 'Close HTML tags in Java documentation comments.', section: 'JavaDoc', mode: 'java' },
		{ key: 'fixed:smartKeys.kotlinConvertPaste', label: 'Convert pasted Java code to Kotlin', kind: 'checkbox', description: '', fixed: true, section: 'Kotlin', mode: 'java' },
		{ key: 'fixed:smartKeys.kotlinNoConversionDialog', label: "Don't show Java to Kotlin conversion dialog on paste", kind: 'checkbox', description: '', fixed: false, section: 'Kotlin', mode: 'java' },
		{ key: 'fixed:smartKeys.kotlinAutoVal', label: "Auto add 'val' keyword to data/value class constructor parameters", kind: 'checkbox', description: '', fixed: true, section: 'Kotlin', mode: 'java' },
	] },
	// Editor > Inlay Hints (rocketbrainInlayHintsPage.ts draws it): the settings behind its rows.
	...(['java', 'database'] as const).map((mode): SettingsPage => ({ id: `editor-inlay-hints-${mode}`, path: ['Editor', 'Inlay Hints'], mode, searchText: () => inlayHintsText(mode === 'java'),
		fields: inlayHintSettingKeys[mode].map(key => ({ key, label: 'Inlay Hints', kind: 'text' as const, description: '' })) })),
	// Editor > Inspections (rocketbrainInspectionsPage.ts draws it): the profiles are files that src/inspections reads and writes.
	{ id: 'editor-inspections', path: ['Editor', 'Inspections'], fields: [], searchText: inspectionsText },
	// Editor > Intentions (rocketbrainIntentionsPage.ts draws it).
	...(['java', 'database'] as const).map((mode): SettingsPage => ({ id: `editor-intentions-${mode}`, path: ['Editor', 'Intentions'], mode, searchText: () => intentionsText(mode === 'java'),
		fields: [{ key: disabledIntentionsKey, label: 'Intentions', kind: 'text', description: '' }] })),
	{ id: 'editor-auto-import', path: ['Editor', 'General', 'Auto Import'], fields: autoImportFields() },
	{ id: 'editor-code-folding', path: ['Editor', 'General', 'Code Folding'], fields: codeFoldingFields() },
	{ id: 'editor-console', path: ['Editor', 'General', 'Console'], mode: 'java', fields: consoleFields('java') },
	{ id: 'editor-gutter-icons', path: ['Editor', 'General', 'Gutter Icons'], fields: gutterIconsFields() },
	{ id: 'editor-postfix-completion', path: ['Editor', 'General', 'Postfix Completion'], fields: postfixFields() },
	{ id: 'editor-output-console', path: ['Editor', 'General', 'Output Console'], mode: 'database', fields: consoleFields('database') },
	{ id: 'editor-appearance', path: ['Editor', 'General', 'Appearance'], fields: editorAppearanceFields() },
	{ id: 'editor-tabs', path: ['Editor', 'General', 'Editor Tabs'], fields: [
		{ key: 'rocketbrain.workbench.editorTabPlacement', label: 'Tab placement', kind: 'select', source: 'application',
			section: 'Appearance', description: 'Place the tab strip above, below, left, or right of the editor, or hide it.',
			options: [{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' },
				{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'none', label: 'None' }] },
		{ key: 'rocketbrain.workbench.editorSideTabWidth', label: 'Side tab width', kind: 'number', source: 'application',
			section: 'Appearance', description: 'Width of the left or right editor tab list in pixels.', min: 120, max: 480 },
		{ key: 'workbench.editor.wrapTabs', label: 'Show tabs in', kind: 'select', valueType: 'boolean', radio: true,
			section: 'Appearance', description: 'Arrange editor tabs in one row or multiple rows.',
			options: [{ value: 'false', label: 'One row, and if tabs don\'t fit:' }, { value: 'true', label: 'Multiple rows' }] },
		{ key: 'workbench.editor.tabSizing', label: 'When one row does not fit', kind: 'select', radio: true,
			section: 'Appearance', parent: { key: 'workbench.editor.wrapTabs', value: 'false' },
			description: 'Scroll the tab row or squeeze tabs to fit.',
			options: [{ value: 'fit', label: 'Scroll the tabs panel' }, { value: 'shrink', label: 'Squeeze tabs' }] },
		{ key: 'workbench.editor.pinnedTabsOnSeparateRow', label: 'Show pinned tabs in a separate row', kind: 'checkbox',
			section: 'Appearance', description: 'Keep pinned editor tabs above other tabs.' },
		{ key: 'workbench.editor.showIcons', label: 'Show file icon', kind: 'checkbox',
			section: 'Appearance', description: 'Display file type icons in editor tabs.' },
		{ key: 'rocketbrain.workbench.editorTabExtension', label: 'Show file extension', kind: 'checkbox', source: 'application', description: '', section: 'Appearance' },
		{ key: 'rocketbrain.workbench.editorTabFolder', label: 'Show directory for non-unique file names', kind: 'checkbox', source: 'application', description: '', section: 'Appearance' },
		{ key: 'rocketbrain.workbench.editorTabMarkModified', label: 'Mark modified', kind: 'checkbox', source: 'application', description: '', section: 'Appearance' },
		{ key: 'rocketbrain.workbench.editorTabPathOnHover', label: 'Show full path on mouse hover', kind: 'checkbox', source: 'application', description: '', section: 'Appearance' },
		{ key: 'workbench.editor.tabActionLocation', label: 'Close button position', kind: 'select',
			section: 'Appearance', description: 'Show the close button on the left or right of each tab.',
			options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }] },
		{ key: 'rocketbrain.workbench.editorTabSort', label: 'Sort tabs alphabetically', kind: 'checkbox', source: 'application', description: '', section: 'Tab Order' },
		{ key: 'workbench.editor.openPositioning', label: 'Open new tabs at the end', kind: 'checkbox',
			section: 'Tab Order', toggleValues: { enabled: 'last', disabled: 'right' },
			description: 'Open new tabs after all other tabs instead of next to the current tab.' },
		{ key: 'workbench.editor.enablePreview', label: 'Enable preview tab', kind: 'checkbox', section: 'Opening Policy',
			showDescription: true, description: 'A file picked with a single click in the Project tool window opens in one preview tab, which the next picked file takes over.' },
		{ key: 'workbench.editor.limit.value', label: 'Tab limit', kind: 'number',
			section: 'Closing Policy', min: 1, max: 10000,
			description: 'Maximum number of ordinary tabs in each editor group.' },
		{ key: 'rocketbrain.workbench.editorTabLimitPolicy', label: 'When tabs exceed the limit',
			kind: 'select', source: 'application', section: 'Closing Policy', radio: true,
			description: 'Choose which clean tab closes when a new tab exceeds the limit.',
			options: [{ value: 'close-unchanged', label: 'Close unchanged' },
				{ value: 'close-unused', label: 'Close unused', disabled: true }] },
		{ key: 'rocketbrain.workbench.editorTabCloseSelection', label: 'When the current tab is closed, activate',
			kind: 'select', source: 'application', section: 'Closing Policy', radio: true,
			description: 'Choose the adjacent or recently used editor in the same group after closing the active tab.',
			options: [{ value: 'left', label: 'The tab on the left' },
				{ value: 'right', label: 'The tab on the right' },
				{ value: 'recent', label: 'Most recently opened tab' }] },
		// DataGrip only.
		{ key: 'rocketbrain.database.editorTabs.qualifiedNames', label: 'Always show qualified names for database objects in tab titles', kind: 'checkbox', source: 'application', description: '', section: 'Database', mode: 'database' },
		{ key: 'rocketbrain.database.editorTabs.shortenNames', label: 'Shorten datasource and object names in tab titles', kind: 'checkbox', source: 'application', description: '', section: 'Database', mode: 'database' },
	] },
	// Editor > Code Style and its Other File Types page (rocketbrainCodeStylePage.ts draws both) with the editor settings
	// that do what their rows do.
	{ id: 'editor-code-style', path: ['Editor', 'Code Style'], fields: [
		{ key: 'files.eol', label: 'Line separator', kind: 'select', description: '' },
		{ key: 'editor.wordWrapColumn', label: 'Hard wrap at', kind: 'number', description: '' },
		{ key: 'editor.rulers', label: 'Visual guides', kind: 'text', description: '' },
		{ key: 'editor.detectIndentation', label: 'Detect and use existing file indents for editing', kind: 'checkbox', description: '' },
	] },
	{ id: 'code-style-other', path: ['Editor', 'Code Style', 'Other File Types'], fields: [
		{ key: 'editor.insertSpaces', label: 'Use tab character', kind: 'checkbox', description: '' },
		{ key: 'editor.tabSize', label: 'Tab size', kind: 'number', description: '' },
		{ key: 'editor.indentSize', label: 'Indent', kind: 'number', description: '' },
	] },
	// The language pages of Code Style (rocketbrainCodeStyleLanguagePages.ts). Tabs and Indents belongs to the page's languages.
	...languageStyleCatalog().map((page): SettingsPage => ({
		id: page.id, path: page.path, searchText: () => page.text, ...page.mode ? { mode: page.mode } : {}, fields: [
			...page.language ? [{ key: 'editor.insertSpaces', label: 'Use tab character', kind: 'checkbox' as const }, { key: 'editor.tabSize', label: 'Tab size', kind: 'number' as const },
				{ key: 'editor.indentSize', label: 'Indent', kind: 'number' as const }].map(field => ({ ...field, override: page.language, description: '' })) : [],
			...page.settings.map(({ key, label }) => ({ key, label, kind: 'text' as const, description: '' })),
		],
	})),
	{ id: 'java', path: ['Languages & Frameworks', 'Java'], mode: 'java', fields: [
		{ key: 'rocketbrain.java.enabled', label: 'Enable Java language engine', kind: 'checkbox',
			description: 'Start the Java language engine in trusted projects.' },
	] },
	{ id: 'new-project-defaults', path: ['Project Defaults', 'New Project'], mode: 'java', newProjectOnly: true,
		fields: [
			{ key: 'rocketbrain.java.newProject.defaultParent', label: 'Default project directory', kind: 'text',
				source: 'application', description: 'Leave blank to use IdeaProjects or your home directory.' },
			{ key: 'rocketbrain.java.newProject.defaultBuildSystem', label: 'Build system', kind: 'select',
				source: 'application', description: 'Initial build system in the New Project dialog.',
				options: [{ value: 'intellij', label: 'IntelliJ' }, { value: 'maven', label: 'Maven' },
					{ value: 'gradle', label: 'Gradle' }] },
			{ key: 'rocketbrain.java.newProject.defaultGradleDsl', label: 'Gradle DSL', kind: 'select',
				source: 'application', description: 'Initial Gradle DSL for new Gradle projects.',
				options: [{ value: 'kotlin', label: 'Kotlin' }, { value: 'groovy', label: 'Groovy' }] },
			{ key: 'rocketbrain.java.newProject.defaultGroupId', label: 'GroupId', kind: 'text',
				source: 'application', description: 'Initial Maven or Gradle group identifier.' },
			{ key: 'rocketbrain.java.newProject.defaultCreateGitRepository', label: 'Create Git repository',
				kind: 'checkbox', source: 'application', description: 'Initial Git repository choice for new projects.' },
			{ key: 'rocketbrain.java.newProject.defaultAddSampleCode', label: 'Add sample code',
				kind: 'checkbox', source: 'application', description: 'Initial sample code choice for new projects.' },
		], note: 'These defaults initialize future New Project dialogs. Changes to an existing project stay separate.' },
	{ id: 'build-tools-maven', path: ['Build, Execution, Deployment', 'Build Tools', 'Maven'], mode: 'java', fields: [
		{ key: 'rocketbrain.java.maven.showSettingsDialogForNewProjects', label: 'Show settings dialog for new Maven projects',
			kind: 'checkbox', source: 'application',
			description: 'Review Maven user settings before each new Maven project import.' },
		{ key: 'rocketbrain.java.maven.userSettings', label: 'User settings file', kind: 'text',
			description: 'Absolute path to settings.xml used by the JDT Maven importer.' },
		{ key: 'rocketbrain.java.maven.localRepository', label: 'Local repository', kind: 'text',
			description: 'Existing absolute directory for Maven dependencies used during Java import.' },
		{ key: 'rocketbrain.java.mavenDistribution', label: 'Build task distribution', kind: 'select',
			description: 'Use a local Maven installation or the project wrapper for explicit build tasks.',
			options: [{ value: 'local', label: 'Specified location' }, { value: 'wrapper', label: 'Project Maven wrapper' }] },
		{ key: 'rocketbrain.java.mavenHome', label: 'Maven home path', kind: 'text',
			description: 'Apache Maven distribution for explicit build tasks; JDT import uses its embedded Maven runtime.' },
	], note: 'Build task distribution does not change JDT import. Importing configures the shared JDT/m2e JVM.' },
	{ id: 'build-tools-maven-importing', path: ['Build, Execution, Deployment', 'Build Tools', 'Maven', 'Importing'],
		mode: 'java', fields: [
			{ key: 'rocketbrain.java.maven.importerVmOptions', label: 'VM options for importer', kind: 'text',
				description: 'One line of supported -Xmx, -Xms, -XX:MaxMetaspaceSize and -D options. Applies to JDT LS and its embedded Maven importer.' },
			{ key: 'rocketbrain.java.maven.importerJdkSource', label: 'JDK for importer', kind: 'select',
				description: 'JDT runs Maven import inside the language server JVM; selecting another JDK also restarts that server.',
				options: [{ value: 'engine', label: 'Java engine JDK' },
					{ value: 'project-default', label: 'Default project JDK' },
					{ value: 'environment', label: 'JAVA_HOME' }, { value: 'custom', label: 'Custom JDK path' }] },
			{ key: 'rocketbrain.java.maven.importerJavaHome', label: 'Custom JDK path', kind: 'text',
				description: 'Absolute JDK 25+ home. Used only with Custom JDK path.' },
		], note: 'The embedded JDT/m2e importer cannot run in a separate JVM. These settings select the shared JDT LS JVM; project JDKs and Maven Runner JRE remain separate. Unsupported JDKs or VM options are rejected before Apply.' },
	{ id: 'build-tools-maven-runner', path: ['Build, Execution, Deployment', 'Build Tools', 'Maven', 'Runner'],
		mode: 'java', fields: [
		{ key: 'rocketbrain.java.mavenRunnerJavaHome', label: 'JRE', kind: 'text',
			description: 'Absolute path to an independent JDK for Maven goals. Leave blank to use the project JDK.' },
	], note: 'This selection applies to explicit Maven goals. The JDT Maven importer still runs in the Java language engine JVM.' },
	{ id: 'build-tools-gradle', path: ['Build, Execution, Deployment', 'Build Tools', 'Gradle'], mode: 'java', fields: [
		{ key: 'rocketbrain.java.gradleDistribution', label: 'Distribution', kind: 'select',
			description: 'Use the project wrapper or a configured local Gradle distribution for Java import.',
			options: [{ value: 'wrapper', label: 'Wrapper properties' }, { value: 'local', label: 'Specified location' }] },
		{ key: 'rocketbrain.java.gradleImportHome', label: 'Gradle import home', kind: 'text',
			description: 'Absolute path to the installed Gradle distribution when specified location is selected.' },
		{ key: 'rocketbrain.java.gradleJavaHome', label: 'Gradle JVM', kind: 'text',
			description: 'Absolute JDK path for Gradle import. Leave blank for automatic compatible JDK selection.' },
		{ key: 'rocketbrain.java.gradleUserHome', label: 'Gradle user home', kind: 'text',
				description: 'Existing absolute directory for Gradle import caches and configuration. Leave blank for GRADLE_USER_HOME or the Gradle default.' },
	], note: 'Wrapper task distribution and automatic external project reload are not available in this import flow.' },
	{ id: 'database-query-execute', path: ['Database', 'Query Execution'], fields: queryExecutionFields() },
	// Output and Results as recorded in DataGrip 2026.3 (orig-dg/settings-output-results-0232.png and -2-0232.png). The New mark
	// beside Database Output tool window is left out.
	{ id: 'database-output-results', path: ['Database', 'Query Execution', 'Output and Results'], mode: 'database', fields: [
		{ key: 'rocketbrain.database.showTimestampForQueryOutput', label: 'Show timestamp for query output', kind: 'checkbox',
			source: 'application', section: 'Output', description: 'Show the local date and time in the Database Output log.' },
		{ key: 'fixed:database.enableDbmsOutput', label: 'Enable DBMS_OUTPUT', kind: 'checkbox', description: '', fixed: false,
			section: 'Output', suffix: 'Used with Oracle and IBM Db2 LUW' },
		{ key: 'rocketbrain.database.showResultsIn', label: 'Show results in:', kind: 'select', radio: true, showDescription: true,
			source: 'application', section: 'Results', description: 'Where the results of a query appear', options: [
				{ value: 'editor', label: 'Editor', description: 'Results open under the query in the editor' },
				{ value: 'services', label: 'Services tool window', description: 'Results open in Services, next to the sessions and consoles' },
				{ value: 'databaseOutput', label: 'Database Output tool window', description: 'Results open in a tool window used only for them' },
			] },
		{ key: 'rocketbrain.database.openToolWindowAfterQueryExecution', label: 'Open tool window after query execution:',
			kind: 'select', source: 'application', section: 'Results', showDescription: true,
			description: 'When running a query brings the tool window up by itself', options: [
				{ value: 'allOutput', label: 'All output' },
				{ value: 'queryOutputErrorsAndResultSets', label: 'Query output, errors, and result sets' },
				{ value: 'errorsAndResultSets', label: 'Errors and result sets' },
				{ value: 'resultSets', label: 'Result sets' },
				{ value: 'never', label: 'Never' },
			] },
		{ key: 'rocketbrain.database.moveFocusToToolWindowInWindowMode', label: 'Move focus to the tool window in window mode',
			kind: 'checkbox', source: 'application', section: 'Results',
			description: 'After running a statement, focus the result tool window only when its View Mode is Window.' },
		{ key: 'rocketbrain.database.activateOutputOnlyForSelectedFile', label: 'Activate the output pane only for the selected file',
			kind: 'checkbox', source: 'application', section: 'Results',
			description: 'Keep the selected SQL console in Database Output while another query finishes.' },
		{ key: 'fixed:database.resultTitleMarker', label: 'Result title marker in comments:', kind: 'text', fixed: '',
			section: 'Results', showDescription: true,
			description: 'A comment above the query that starts with this prefix names the result tab' },
		{ key: 'rocketbrain.database.newServicesTabPerSession', label: 'Open a new Services tab for each session', kind: 'checkbox',
			source: 'application', section: 'Sessions', description: 'Give a session that comes while Services is open a tab of its own there.' },
		{ key: 'rocketbrain.database.showInternalSessionsInServices', label: 'Show internal sessions in the Services tool window',
			kind: 'checkbox', source: 'application', section: 'Sessions',
			description: 'Include the introspection connection in Services when it has its own session.' },
	] },
	// User Parameters as recorded in DataGrip 2026.3 (docs/desktop-05570-user-parameters.md); rocketbrainUserParameters.ts draws the list.
	{ id: 'database-user-parameters', path: ['Database', 'Query Execution', 'User Parameters'], mode: 'database', searchText: () => 'Parameter patterns:\nPattern:\nIn scripts\nIn literals', fields: [
		{ key: 'rocketbrain.database.userParameters.inConsoles', label: 'Enable in query consoles and SQL files', kind: 'checkbox', source: 'application',
			description: 'Ask for the values of the patterns below when SQL runs.' },
		{ key: 'rocketbrain.database.userParameters.inLiterals', label: 'Enable in string literals with SQL injection', kind: 'checkbox', source: 'application',
			description: 'Show the patterns below as parameters in the SQL of a Java string.' },
		{ key: 'rocketbrain.database.userParameters.inStrings', label: 'Substitute inside SQL strings', kind: 'checkbox', source: 'application',
			description: 'Look for the patterns below between single quotes too.' },
		{ key: 'rocketbrain.database.userParameters.patterns', label: 'Parameter patterns:', kind: 'list', userParameters: true, bare: true, source: 'application', description: '' },
	] },
	// Query Files and Consoles as recorded in DataGrip 2026.3 (orig-dg/settings-query-files-0258.png and .json; -chip-0258 and
	// -chips-0258 after pressing $SCHEMA$, $DATABASE$ and $SEARCH_PATH$, which went in at the caret and changed the preview at once;
	// -reset-0258 after Reset; -noquery-0258 with the last box cleared, which left the preview as it was). The default file name
	// names new query consoles; the template names the editor tabs of query consoles and of SQL files attached to a data source.
	{ id: 'database-query-files', path: ['Database', 'Query Files and Consoles'], mode: 'database', fields: [
		{ key: 'fixed:queryFiles.dataSourceName', label: 'Show data source name in file tree', kind: 'checkbox', fixed: true,
			section: 'Query Files Presentation', description: '' },
		{ key: 'fixed:queryFiles.searchPathColor', label: 'Use attached search path color in file tree', kind: 'checkbox', fixed: true,
			section: 'Query Files Presentation', description: '' },
		{ key: 'fixed:queryFiles.dataSourceIcon', label: 'Use attached data source icon for query files', kind: 'checkbox', fixed: true,
			section: 'Query Files Presentation', description: '' },
		{ key: 'rocketbrain.database.console.defaultFileName', label: 'Default file name:', kind: 'text', source: 'application',
			section: 'Query Consoles', reset: 'console', description: 'New query consoles are named after this, then _1, _2 and so on.' },
		{ key: 'fixed:queryFiles.tabNamesNote', label: 'Choose what the editor tab of a query console shows', kind: 'caption', fixed: '',
			section: 'Editor Tab Display Names', description: '' },
		{ key: 'rocketbrain.database.console.tabTemplate', label: 'Template:', kind: 'text', source: 'application',
			section: 'Editor Tab Display Names', reset: '$NAME$ [$DATASOURCE$]',
			variables: ['$NAME$', '$DATASOURCE$', '$SEARCH_PATH$', '$DATABASE$', '$SCHEMA$'],
			help: 'Each word in dollar signs is replaced by the file name, the data source, or the current database or schema.',
			description: '' },
		{ key: 'fixed:queryFiles.preview', label: 'Preview:', kind: 'caption', fixed: '', preview: 'rocketbrain.database.console.tabTemplate',
			section: 'Editor Tab Display Names', description: '' },
		{ key: 'rocketbrain.database.console.tabTemplateForQueryFiles', label: 'Use this template for query files', kind: 'checkbox',
			source: 'application', section: 'Editor Tab Display Names',
			description: 'SQL files attached to a data source are named by the template too, with their extension.' },
	] },
	{ id: 'vcs-changelists', path: ['Version Control', 'Changelists'], fields: changelistsFields() },
	// Version Control > Commit (rocketbrainCommitPage.ts draws it; the two limits are the Git commit message checks).
	{ id: 'vcs-commit', path: ['Version Control', 'Commit'], fields: [
		{ key: 'rocketbrain.vcs.commit.clearMessage', label: 'Clear initial commit message', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.blankLine', label: 'Blank line between subject and body', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.severity', label: 'Severity:', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.showMargin', label: 'Show right margin', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.wrap', label: 'Wrap when typing reaches right margin', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.reformat', label: 'Reformat code', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.rearrange', label: 'Rearrange code', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.optimizeImports', label: 'Optimize imports', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.cleanup', label: 'Cleanup', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.cleanupProfile', label: 'Cleanup: Choose profile', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.analyze', label: 'Analyze code', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.analyzeProfile', label: 'Analyze code: Choose profile', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.todo', label: 'Check TODO', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.todoFilter', label: 'Check TODO: Configure', kind: 'text', description: '' },
		{ key: 'rocketbrain.vcs.commit.afterCommit', label: 'Run advanced checks after a commit is done', kind: 'text', description: '' },
		{ key: 'git.inputValidation', label: 'Limit body line', kind: 'text', description: '' },
		{ key: 'git.inputValidationLength', label: 'Right margin:', kind: 'text', description: '' },
		{ key: 'git.inputValidationSubjectLength', label: 'Limit subject line', kind: 'text', description: '' },
	] },
	{ id: 'vcs-confirmation-java', path: ['Version Control', 'Confirmation'], mode: 'java', fields: confirmationFields('java') },
	{ id: 'vcs-confirmation-datagrip', path: ['Version Control', 'Confirmation'], mode: 'database', fields: confirmationFields('database') },
	{ id: 'version-control', path: ['Version Control', 'Directory Mappings'], fields: [],
		note: 'Attached directories can be mapped to their Git repositories here.' },
	// Version Control > File Status Colors (rocketbrainFileStatusColorsPage.ts draws it; Git's file colors go to the color customizations).
	{ id: 'vcs-file-status-colors', path: ['Version Control', 'File Status Colors'], fields: [
		{ key: 'workbench.colorCustomizations', label: 'File Status Color:', kind: 'text', unsetWhenEmpty: true, description: '' },
	] },
	// Version Control > Issue Navigation (rocketbrainIssueNavigationPage.ts draws it; the Git log turns matching text into links).
	{ id: 'vcs-issue-navigation', path: ['Version Control', 'Issue Navigation'], fields: [
		{ key: 'rocketbrain.vcs.issueNavigation', label: 'Issue navigation patterns', kind: 'text', description: '' },
	] },
	{ id: 'vcs-shelf', path: ['Version Control', 'Shelf'], fields: shelfFields() },
	{ id: 'git', path: ['Version Control', 'Git'], fields: gitFields() },
	{ id: 'github-accounts', path: ['Version Control', 'GitHub'], mode: 'java', fields: [
		{ key: 'rocketbrain.github.cloneUsingSsh', label: 'Clone git repositories using ssh',
			kind: 'checkbox', source: 'application',
			description: 'Use SSH when cloning repositories selected from a GitHub account.' },
	] },
	// Data Editor and Viewer as recorded in DataGrip 2026.3 (orig-dg/settings-data-editor-0230.png, -p1-0230 to -p4-0230, .json).
	// The documentation links (Number patterns, Date patterns) and the format previews are left out.
	// Database > Database Explorer and Database > Other (rocketbrainDatabaseMiscPages.ts draws them with DataGrip's values, disabled);
	// the fields name their rows for Settings search.
	{ id: 'database-explorer', path: ['Database', 'Database Explorer'], mode: 'database', fields: [
		{ key: 'fixed:databaseExplorer.filter', label: 'Remember whether the filter is ON', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'rocketbrain.database.colors.show', label: 'Show database colors', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.database.colors.databaseExplorer', label: 'Database Explorer', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.database.colors.editorTabs', label: 'Editor tab headers', kind: 'checkbox', description: '' },
		{ key: 'fixed:databaseExplorer.backgrounds', label: 'Editor backgrounds', kind: 'checkbox', fixed: false, description: '' },
		{ key: 'rocketbrain.database.colors.editorToolbars', label: 'Editor toolbars', kind: 'checkbox', description: '' },
	] },
	// Database > AI Tools, SQL Dialects and SQL Resolution Scopes, drawn by rocketbrainDatabaseMiscPages.ts like the two pages around them.
	{ id: 'database-csv-formats', path: ['Database', 'CSV Formats'], mode: 'database', searchText: () => 'Formats:\nValue separator:\nRow separator:\nNull value text:\nAdd row prefix/suffix\nQuotation:\nQuote values:\nTrim whitespaces\nFirst row is header\nFirst column is header', fields: [
		{ key: 'rocketbrain.database.csvFormats', label: 'CSV Formats', kind: 'list', csvFormats: true, bare: true, spaceBefore: 0, source: 'application', description: '' },
	] },
	{ id: 'database-ai-tools', path: ['Database', 'AI Tools'], mode: 'database', fields: [
		{ key: 'fixed:databaseAiTools.readSchemas', label: 'Read database schemas', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseAiTools.introspect', label: 'Introspect unselected database schemas', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseAiTools.modifySchemas', label: 'Modify database schemas', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseAiTools.readData', label: 'Read database data', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseAiTools.modifyData', label: 'Modify database data', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'database-sql-dialects', path: ['Database', 'SQL Dialects'], mode: 'database', fields: [
		{ key: 'fixed:databaseDialects.global', label: 'Global SQL Dialect:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseDialects.project', label: 'Project SQL Dialect:', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'database-sql-resolution-scopes', path: ['Database', 'SQL Resolution Scopes'], mode: 'database', fields: [
		{ key: 'fixed:databaseScopes.project', label: 'Project mapping:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseScopes.table', label: 'Resolution Scope', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'database-other', path: ['Database', 'Other'], mode: 'database', fields: [
		{ key: 'fixed:databaseOther.confirm', label: 'Confirm cancellation for dialogs that modify schema', kind: 'checkbox', fixed: true, description: '' },
		{ key: 'fixed:databaseOther.templates', label: 'Generate context templates:', kind: 'caption', fixed: true, description: '' },
		{ key: 'rocketbrain.database.virtualForeignKeys', label: 'Virtual Foreign Keys', kind: 'list', bare: true, source: 'application', description: '' },
		{ key: 'fixed:databaseOther.resolve', label: 'Default resolve mode for consoles:', kind: 'caption', fixed: true, description: '' },
		{ key: 'fixed:databaseOther.delimiter', label: 'Statement delimiter:', kind: 'caption', fixed: true, description: '' },
	] },
	{ id: 'data-editor-viewer', path: ['Database', 'Data Editor and Viewer'], fields: [
		{ key: 'rocketbrain.database.dataEditor.pageSize', label: 'Limit page size to:', kind: 'checkbox', valueType: 'number', section: 'Limitations',
			toggleValues: { enabled: '500', disabled: '0' },
			description: 'Whether a table or a query result opens with a page of rows. Without a limit all rows are read.' },
		{ key: 'rocketbrain.database.dataEditor.pageSize', label: 'Page size', kind: 'number', section: 'Limitations', inline: true, bare: true,
			min: 0, max: 2147483647, requires: 'rocketbrain.database.dataEditor.pageSize',
			description: 'Rows of a page when a table or a query result opens. Changes apply to the ones that open next.' },
		{ key: 'rocketbrain.database.dataEditor.prefetchSize', label: 'Result set prefetch size', kind: 'number', min: 1, max: 100000, section: 'Limitations',
			description: 'Rows that a JDBC driver fetches at a time. SQLite, MySQL and MariaDB send the rows of a page in their own way.' },
		{ key: 'rocketbrain.database.dataEditor.filterHistorySize', label: 'Filter history size', kind: 'number', min: 0, max: 100,
			section: 'Limitations',
			description: 'Maximum recently used WHERE and ORDER BY conditions retained per table in this result view. Zero clears its history.' },
		{ key: 'rocketbrain.database.dataEditor.maxBytesPerValue', label: 'Maximum number of bytes loaded per value', kind: 'number', min: 1, max: 16777216, section: 'Limitations',
			description: 'Of a longer value a grid shows the beginning with its size. Applies to rows that are read next. Values of MySQL and MariaDB are always read whole.' },
		{ key: 'rocketbrain.database.dataEditor.showFirstRows', label: 'Show first', kind: 'checkbox', section: 'Limitations', description: 'Offer Show table preview in the Quick Documentation of a table.' },
		{ key: 'rocketbrain.database.dataEditor.previewRows', label: 'Rows in preview', kind: 'number', min: 1, max: 200, description: '', section: 'Limitations', inline: true, bare: true, suffix: 'data rows in preview', requires: 'rocketbrain.database.dataEditor.showFirstRows' },
		{ key: 'rocketbrain.database.dataEditor.inEditorPagingByDefault', label: 'Enable paging in in-editor results by default',
			kind: 'checkbox', section: 'Controls Customization',
			description: 'Show captured-row page controls on each newly opened in-editor query result grid. Existing results retain their paging choice.' },
		{ key: 'rocketbrain.database.dataEditor.paginationPosition', label: 'Position of the grid pagination control',
			kind: 'select', section: 'Controls Customization', description: 'Place table and query result page controls in the selected location.',
			options: [
				{ value: 'gridBottom', label: 'Grid bottom (floating)' },
				{ value: 'gridBottomLeft', label: 'Grid bottom left (floating)' },
				{ value: 'gridBottomRight', label: 'Grid bottom right (floating)' },
				{ value: 'toolbar', label: 'Data editor toolbar' },
			] },
		{ key: 'rocketbrain.database.dataEditor.showQuickActionsPopupToolbar', label: 'Show the quick actions popup toolbar for cells',
			kind: 'checkbox', section: 'Controls Customization', description: 'Show context actions beside the selected grid cell.' },
		{ key: 'rocketbrain.database.dataEditor.customizeQuickActionsPopupToolbar', label: 'Enable customization of the quick actions popup toolbar',
			kind: 'checkbox', section: 'Controls Customization', indent: true,
			description: 'Offer Customize This Toolbar from the popup. Configure the actions under Appearance & Behavior > Menus and Toolbars.' },
		{ key: 'rocketbrain.database.dataEditor.customFont', label: 'Use custom font:', kind: 'checkbox', description: '', section: 'Data Presentation' },
		{ key: 'rocketbrain.database.dataEditor.fontFamily', label: 'Font', kind: 'select', description: '', section: 'Data Presentation', indent: true, bare: true, fonts: true, addCurrent: true, requires: 'rocketbrain.database.dataEditor.customFont' },
		{ key: 'rocketbrain.database.dataEditor.fontSize', label: 'Size', kind: 'number', min: 6, max: 72, description: '', section: 'Data Presentation', inline: true, requires: 'rocketbrain.database.dataEditor.customFont' },
		{ key: 'rocketbrain.database.dataEditor.lineHeight', label: 'Line height', kind: 'number', min: 0.6, max: 3, description: '', section: 'Data Presentation', inline: true, requires: 'rocketbrain.database.dataEditor.customFont' },
		{ key: 'rocketbrain.database.dataEditor.alternateRowColors', label: 'Alternate row colors', kind: 'checkbox', description: '', section: 'Data Presentation' },
		{ key: 'rocketbrain.database.dataEditor.booleanDisplay', label: 'Show boolean values as', kind: 'select', description: '', section: 'Data Presentation', options: [{ value: 'text', label: 'Text' }, { value: 'checkboxes', label: 'Checkboxes' }] },
		{ key: 'rocketbrain.database.dataEditor.transposeTables', label: 'Automatically transpose tables', kind: 'select', section: 'Data Presentation', description: 'Applies to tables and views that open next. Query results are not transposed.',
			options: [{ value: 'never', label: 'Never' }, { value: 'oneRow', label: 'If a table has one record' }, { value: 'always', label: 'Always' }] },
		{ key: 'fixed:dataEditor.detectBinary', label: 'Automatically detect binary values:', kind: 'caption', description: '', section: 'Data Presentation', fixed: true },
		{ key: 'rocketbrain.database.dataEditor.detectBinaryText', label: 'Text', kind: 'checkbox', description: '', section: 'Data Presentation', inline: true },
		{ key: 'rocketbrain.database.dataEditor.detectBinaryUuid', label: 'UUID', kind: 'checkbox', description: '', section: 'Data Presentation', inline: true },
		{ key: 'rocketbrain.database.dataEditor.localFilterByDefault', label: 'Enable local filter by default', kind: 'checkbox',
			section: 'Data Presentation',
			description: 'Turn on the loaded-row filter for each newly opened grid. Already open grids keep their selected state.' },
		{ key: 'rocketbrain.database.dataEditor.immediateCompletion', label: 'Enable immediate completion in grid text cells', kind: 'checkbox', section: 'Data Presentation', description: 'Offer the values of the column while a cell is typed. Ctrl+Space shows them in any case.' },
		{ key: 'fixed:dataEditor.geometryHex', label: 'Show geometry values as hex strings', kind: 'checkbox', description: '', section: 'Data Presentation', fixed: false },
		{ key: 'fixed:dataEditor.arrayAsText', label: 'Edit array values as text', kind: 'checkbox', description: '', section: 'Data Presentation', fixed: false },
		{ key: 'rocketbrain.database.dataEditor.timeZone', label: 'Display temporal data in time zone', kind: 'text', section: 'Data Presentation', description: 'A name such as Asia/Seoul or UTC, for values that have a time zone. Empty shows them as the server gives them.' },
		{ key: 'rocketbrain.database.dataEditor.decimalSeparator', label: 'Decimal separator', kind: 'text', description: '', section: 'Custom Number Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.groupingSeparatorEnabled', label: 'Grouping separator:', kind: 'checkbox', description: '', section: 'Custom Number Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.groupingSeparator', label: 'Grouping separator value', kind: 'text', description: '', section: 'Custom Number Formats', indent: true, bare: true, requires: 'rocketbrain.database.dataEditor.groupingSeparatorEnabled' },
		{ key: 'rocketbrain.database.dataEditor.infinity', label: 'Infinity', kind: 'text', description: '', section: 'Custom Number Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.nan', label: 'NaN', kind: 'text', description: '', section: 'Custom Number Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.numberPatternEnabled', label: 'Number pattern', kind: 'checkbox', description: '', section: 'Custom Number Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.numberPattern', label: 'Number pattern value', kind: 'text', description: '', section: 'Custom Number Formats', indent: true, bare: true, sample: 'number', requires: 'rocketbrain.database.dataEditor.numberPatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.dateTimePatternEnabled', label: 'Datetime/timestamp', kind: 'checkbox', description: '', section: 'Custom Date/Time Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.dateTimePattern', label: 'Datetime/timestamp pattern', kind: 'text', description: '', section: 'Custom Date/Time Formats', indent: true, bare: true, sample: 'datetime', requires: 'rocketbrain.database.dataEditor.dateTimePatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.dateTimeZonePatternEnabled', label: 'Datetime/timestamp with time zone', kind: 'checkbox', description: '', section: 'Custom Date/Time Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.dateTimeZonePattern', label: 'Datetime/timestamp with time zone pattern', kind: 'text', description: '', section: 'Custom Date/Time Formats', indent: true, bare: true, sample: 'datetimeZone', requires: 'rocketbrain.database.dataEditor.dateTimeZonePatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.timePatternEnabled', label: 'Time', kind: 'checkbox', description: '', section: 'Custom Date/Time Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.timePattern', label: 'Time pattern', kind: 'text', description: '', section: 'Custom Date/Time Formats', indent: true, bare: true, sample: 'time', requires: 'rocketbrain.database.dataEditor.timePatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.timeZonePatternEnabled', label: 'Time with time zone', kind: 'checkbox', description: '', section: 'Custom Date/Time Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.timeZonePattern', label: 'Time with time zone pattern', kind: 'text', description: '', section: 'Custom Date/Time Formats', indent: true, bare: true, sample: 'timeZone', requires: 'rocketbrain.database.dataEditor.timeZonePatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.datePatternEnabled', label: 'Date', kind: 'checkbox', description: '', section: 'Custom Date/Time Formats', indent: true },
		{ key: 'rocketbrain.database.dataEditor.datePattern', label: 'Date pattern', kind: 'text', description: '', section: 'Custom Date/Time Formats', indent: true, bare: true, sample: 'date', requires: 'rocketbrain.database.dataEditor.datePatternEnabled' },
		{ key: 'rocketbrain.database.dataEditor.sortViaOrderBy', label: 'Sort via ORDER BY', kind: 'checkbox', section: 'Data Sorting',
			description: 'Use server ORDER BY when a new table grid starts. Turn off to sort loaded rows locally until changed in that grid.' },
		{ key: 'rocketbrain.database.dataEditor.sortByPrimaryKey', label: 'Sort tables by numeric primary key:', kind: 'checkbox', section: 'Data Sorting', description: 'Applies to tables that open next and have no order of their own.' },
		{ key: 'rocketbrain.database.dataEditor.primaryKeyOrder', label: 'Primary key sort order', kind: 'select', description: '', section: 'Data Sorting', radio: true, horizontal: true, bare: true, indent: true, requires: 'rocketbrain.database.dataEditor.sortByPrimaryKey', options: [{ value: 'ascending', label: 'Ascending' }, { value: 'descending', label: 'Descending' }] },
		{ key: 'fixed:dataEditor.addColumns', label: 'Add columns to sorting:', kind: 'caption', description: '', section: 'Data Sorting', fixed: true },
		{ key: 'rocketbrain.database.dataEditor.addColumnsToSorting', label: 'Add columns to sorting with', kind: 'select', description: '', section: 'Data Sorting', radio: true, horizontal: true, bare: true, indent: true, options: [{ value: 'altClick', label: 'Alt+Click' }, { value: 'click', label: 'Click' }] },
		{ key: 'rocketbrain.database.dataEditor.submitChangesImmediately', label: 'Submit changes immediately', kind: 'checkbox',
			section: 'Data Modification',
			description: 'Submit a completed single-cell edit when no other local changes are pending. Manual Tx still needs Commit.' },
		{ key: 'rocketbrain.database.dataEditor.editJoins', label: 'Enable editing for queries with JOIN clauses', kind: 'checkbox', section: 'Data Modification', description: 'A table can be changed when its whole primary key is in the result. Applies to queries that run next.' },
		{ key: 'rocketbrain.database.dataEditor.joinDmlPreview', label: 'Show DML preview before submitting changes for queries with JOIN clauses', kind: 'checkbox', description: '', section: 'Data Modification', requires: 'rocketbrain.database.dataEditor.editJoins' },
		{ key: 'fixed:dataEditor.allowOpening', label: 'Allow opening:', kind: 'caption', description: '', section: 'URL Click Settings', fixed: true },
		{ key: 'rocketbrain.database.dataEditor.openHttpsLinks', label: 'Secure links (HTTPS)', kind: 'checkbox', description: '', section: 'URL Click Settings', indent: true },
		{ key: 'rocketbrain.database.dataEditor.openHttpLinks', label: 'Standard links (HTTP)', kind: 'checkbox', description: '', section: 'URL Click Settings', indent: true },
		{ key: 'rocketbrain.database.dataEditor.openFileLinks', label: 'Local file links', kind: 'checkbox', description: '', section: 'URL Click Settings', indent: true },
		{ key: 'rocketbrain.database.dataEditor.assumeHttp', label: 'If no protocol is specified, assume HTTP for URLs', kind: 'checkbox', section: 'URL Click Settings', description: 'For a text that begins with www. or goes on behind the name of a server, such as example.com/help.' },
	] },
	// Editor > Code Style > SQL > General: rocketbrainSqlCodeStylePage.ts draws the page. Its tables are one setting, and Tabs and Indents belongs to the languages of SQL.
	{ id: 'sql-code-style', path: ['Editor', 'Code Style', 'SQL', 'General'], mode: 'database', searchText: sqlCodeStyleSearchText, fields: [
		{ key: 'rocketbrain.sql.codeStyle', label: 'Code style of SQL', kind: 'text', description: '' },
		{ key: 'editor.insertSpaces', override: 'sql', label: 'Use tab character', kind: 'checkbox', description: '' },
		{ key: 'editor.tabSize', override: 'sql', label: 'Tab size', kind: 'number', description: '' },
		{ key: 'editor.indentSize', override: 'sql', label: 'Indent', kind: 'number', description: '' },
	] },
	{ id: 'keymap', path: ['Keymap'], fields: [] },
	// Tools > Actions on Save (rocketbrainActionsOnSavePage.ts draws it); IntelliJ IDEA adds Optimize imports among its rows.
	{ id: 'actions-on-save-datagrip', path: ['Tools', 'Actions on Save'], mode: 'database', fields: [
		{ key: 'editor.formatOnSave', label: 'Reformat code', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.actionsOnSave.fileTypes', label: 'File types', kind: 'text', description: '' },
	] },
	{ id: 'actions-on-save-java', path: ['Tools', 'Actions on Save'], mode: 'java', fields: [
		{ key: 'editor.formatOnSave', label: 'Reformat code', kind: 'checkbox', description: '' },
		{ key: 'rocketbrain.actionsOnSave.fileTypes', label: 'File types', kind: 'text', description: '' },
		{ key: 'editor.codeActionsOnSave', label: 'Optimize imports', kind: 'text', description: '' },
		{ key: 'rocketbrain.java.cleanupOnSaveProfile', label: 'Cleanup profile', kind: 'text', description: '' },
	] },
	{ id: 'tools-terminal', path: ['Tools', 'Terminal'], fields: terminalFields() },
	{ id: 'advanced-settings', path: ['Advanced Settings'], fields: advancedSettingsFields(hideToolWindowsOnEditorTabDoubleClickStorageKey) },
	{ id: 'plugins', path: ['Plugins'], fields: [] },
];
}

// END ROCKETBRAIN SETTINGS CATALOG
