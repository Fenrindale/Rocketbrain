import type { ToolPlaceName } from './rocketbrainToolWindowHalves.js';

// BEGIN ROCKETBRAIN TOOL WINDOW LAYOUTS
// The saved view state is independent of the fixed Code OSS sidebar/panel grid.
// Keep the serialized shape small and validate profile data before applying it.
export type ToolWindowViewMode = 'dock-pinned' | 'dock-unpinned' | 'undock' | 'float' | 'window';
export type ToolWindowId = 'project' | 'run' | 'database';
export interface DetachedToolWindowBounds { x: number; y: number; width: number; height: number }
export interface ToolWindowLayoutState {
	viewMode: ToolWindowViewMode;
	detachedOpen: boolean;
	detachedBounds?: DetachedToolWindowBounds;
}
export type ToolWindowLayouts = Partial<Record<ToolWindowId, ToolWindowLayoutState>>;

// Before 0.449.0 the Documentation tool windows opened in the bottom panel, and a saved layout of a mode kept them there.
// The first start with this code moves them to the right side in that saved layout (ViewContainerLocation.AuxiliaryBar is 2);
// a later move by the user is saved and stays (docs/desktop-04510-java-documentation-tabs.md).
export function moveSavedDocumentationRight(snapshot: { locations: Record<string, unknown>; visible: Record<string, unknown> } | null | undefined,
	storage: { getItem(key: string): string | null; setItem(key: string, value: string): void }, mode: string): void {
	// 0.449.0 to 0.452.0 set the mark to 1 and could leave the old layout in the storage, so the next start opened it at the bottom again.
	const key = `rocketbrain.workbench.documentationRight.${mode}`;
	if (storage.getItem(key) === '2') return;
	for (const id of ['workbench.view.extension.rocketbrain-java-documentation', 'workbench.view.extension.rocketbrain-db-documentation']) {
		if (!snapshot?.locations) break;
		snapshot.locations[id] = 2;
		if (snapshot.visible?.panel === id) delete snapshot.visible.panel;
	}
	try {
		if (snapshot?.locations) storage.setItem(`rocketbrain.workbench.layoutState.${mode}`, JSON.stringify(snapshot));
		storage.setItem(key, '2');
	} catch { /* Move them again at the next start. */ }
}
type CaptureInput = readonly [ToolWindowViewMode, boolean, unknown];
export const projectToolWindowViewModes: readonly { id: ToolWindowViewMode; label: string }[] = [
	{ id: 'dock-pinned', label: 'Dock Pinned' },
	{ id: 'dock-unpinned', label: 'Dock Unpinned' },
	{ id: 'undock', label: 'Undock' },
	{ id: 'float', label: 'Float' },
	{ id: 'window', label: 'Window' },
];
const modes = new Set(projectToolWindowViewModes.map(option => option.id));

function validBounds(value: unknown): DetachedToolWindowBounds | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const bounds = value as Partial<DetachedToolWindowBounds>;
	if (!Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
		!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) ||
		bounds.width! < 200 || bounds.height! < 200 || bounds.width! > 10000 || bounds.height! > 10000) return undefined;
	return { x: bounds.x!, y: bounds.y!, width: bounds.width!, height: bounds.height! };
}

function validState(value: unknown): ToolWindowLayoutState | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const state = value as Partial<ToolWindowLayoutState>;
	if (!modes.has(state.viewMode!)) return undefined;
	return {
		viewMode: state.viewMode!,
		detachedOpen: (state.viewMode === 'undock' || state.viewMode === 'float' || state.viewMode === 'window') && state.detachedOpen === true,
		detachedBounds: validBounds(state.detachedBounds),
	};
}

export function captureToolWindowLayouts(mode: 'java' | 'database', input: (id: ToolWindowId) => CaptureInput): ToolWindowLayouts {
	const result: ToolWindowLayouts = {};
	for (const id of mode === 'java' ? ['project', 'run'] as const : ['database'] as const) {
		const [viewMode, detachedOpen, bounds] = input(id);
		result[id] = { viewMode, detachedOpen, detachedBounds: validBounds(bounds) };
	}
	return result;
}

export function readToolWindowLayouts(mode: 'java' | 'database', snapshot: {
	toolWindows?: ToolWindowLayouts;
	projectViewMode?: ToolWindowViewMode;
	projectDetachedOpen?: boolean;
}): ToolWindowLayouts {
	return mode === 'java' ? {
		project: validState(snapshot.toolWindows?.project ?? (snapshot.projectViewMode
			? { viewMode: snapshot.projectViewMode, detachedOpen: snapshot.projectDetachedOpen } : undefined)),
		run: validState(snapshot.toolWindows?.run),
	} : { database: validState(snapshot.toolWindows?.database) };
}

// Tool window menus follow the ones recorded in IntelliJ IDEA and DataGrip 2026.3 (docs/original-context-menus-20261210.md,
// second and third units): the tool window bar button, the header and the header Options button. A row is a title, '-' or
// [title, rows] for a submenu; 0 keeps the rows Rocketbrain gives that submenu.
export type ToolWindowMenuRow = string | [string, ToolWindowMenuRow[] | 0];
// A tab in the header has a menu of its own where one was recorded; fixedTab is a tab that cannot be closed.
export type ToolWindowMenuPlace = 'stripe' | 'header' | 'options' | 'tab' | 'fixedTab';
type RecordedMenus = { header: ToolWindowMenuRow[]; options: ToolWindowMenuRow[]; tab?: ToolWindowMenuRow[]; fixedTab?: ToolWindowMenuRow[] };
const moveTo: ToolWindowMenuRow = ['Move to', ['Left Top', 'Left Bottom', 'Bottom Left', 'Bottom Right', 'Right Bottom', 'Right Top']];
const resize: ToolWindowMenuRow = ['Resize', ['Stretch to Left', 'Stretch to Right', 'Stretch to Top', 'Stretch to Bottom', 'Maximize Tool Window']];
const shared: ToolWindowMenuRow[] = [['View Mode', 0], moveTo, resize, '-', 'Remove from Sidebar'];
// Most tool windows show their own rows, the shared rows, then Hide in the header; some end both menus with Help.
const recorded = (header: ToolWindowMenuRow[], options = header, help = false): RecordedMenus => ({
	header: [...header, ...shared, '-', 'Hide', ...help ? ['-', 'Help'] : []],
	options: [...options, ...shared, ...help ? ['-', 'Help'] : []],
});
const tabRows = (list: string) => ['Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab', 'Select Previous Tab', list, '-'];
const fileRows = (appearance: ToolWindowMenuRow[] | 0): ToolWindowMenuRow[] => [['Behavior', 0], ['Appearance', appearance], ['Sort By', 0],
	'Edit Scopes…', '-', 'Speed Search', '-', 'Group Tabs'];
const projectRows = fileRows(0);
const treeRows = (...rows: string[]) => [...rows, '-', 'Speed Search', '-'];
// IntelliJ IDEA and DataGrip show the same Bookmarks menus.
const bookmarks = recorded(['Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks', '-', 'Speed Search', '-'],
	['Group Line Bookmarks by File', 'Ask Before Rewriting Mnemonic', 'Ask Before Deleting Multiple Bookmarks', '-',
		'Enable Preview Tab', 'Navigate with Single Click', '-', 'Speed Search', '-'], true);
// The choices of the Maven window (src/java/maven-window.js): a press leaves the menu open.
const mavenOptions = { 'Group Modules': 'group', 'Show Ignored Projects': 'ignored', 'Show Basic Phases Only': 'basic', 'Always Show ArtifactId': 'artifact', 'Maven tool window: Show project version next to name': 'version' };
function mavenMenus(): RecordedMenus {
	const made = recorded(treeRows(...Object.keys(mavenOptions)), undefined, true), names = Object.fromEntries(Object.entries(mavenOptions).map(([title, name]) => [title, 'rocketbrain.java.maven.option.' + name])), keys = { commands: names, checks: names, stays: true as const };
	return { ...made, header: withRowKeys(made.header, keys), options: withRowKeys(made.options, keys) };
}
// DataGrip's Structure shows the same Options and header menus as IntelliJ IDEA's.
const structure = recorded(treeRows('Expand All', 'Collapse All', '-', 'Navigate with Single Click', 'Always Select Opened Element'));
// The Git window has the same menus in IntelliJ IDEA and DataGrip.
const gitRows: ToolWindowMenuRow[] = ['Speed Search', '-', 'Close All', 'Group Tabs'];
const versionControl: RecordedMenus = {
	...recorded(gitRows),
	tab: recorded(['Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Pin Tab', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-', ...gitRows]).header,
	fixedTab: recorded([...tabRows('Show List of Tabs'), ...gitRows]).header,
};
// Rows a menu shows only while the context key is true, by the rows of the menu.
// What a menu's own rows run, mark, enable and show, by the rows of the menu, for menus whose rows the tool window keys
// itself; otherwise the maps by tool window below. shows holds rows that are there only while the context key is true.
// A press on a check mark keeps the menu open where stays is true, or names the row.
type MenuRowKeys = { commands?: Record<string, string>; checks?: Record<string, string>; enables?: Record<string, string>; shows?: Record<string, string>; stays?: true | readonly string[] };
const menuRowKeys = new WeakMap<ToolWindowMenuRow[], MenuRowKeys>();
const withRowKeys = (rows: ToolWindowMenuRow[], keys: MenuRowKeys) => (menuRowKeys.set(rows, keys), rows);
// The Documentation tool window of IntelliJ IDEA and DataGrip, the same in both (docs/desktop-04500-documentation-window-menus.md,
// docs/desktop-04510-java-documentation-tabs.md): the menus of its header, its Options button and its tabs. Keep This Documentation
// is there for the tab that follows the source; some rows only while there are two tabs or more. prefix starts the window's
// commands and context keys.
const documentationRows = ['Show Documentation Popup First', 'Show on Mouse Move', 'Auto-Update from Source'];
// The rows that are about the tab the menu was opened on (rocketbrainDocumentation.ts connectDocumentationTabs).
export const documentationTabPrefix = 'rocketbrain.desktop.documentationTab.';
const aimedDocumentationRows = { 'Keep This Documentation': documentationTabPrefix + 'keep', 'Close Tab': documentationTabPrefix + 'close', 'Close Other Tabs': documentationTabPrefix + 'closeOthers' };
function documentationMenus(prefix: string): RecordedMenus {
	const canKeep = prefix + 'CanKeep', manyTabs = prefix + 'ManyTabs', hasTabs = prefix + 'HasTabs';
	const commands = Object.fromEntries([['Keep This Documentation', 'Pin'], ['Close Tab', 'CloseTab'], ['Close All Tabs', 'CloseAll'], ['Close All', 'CloseAll'],
		['Close Other Tabs', 'CloseOthers'], ['Select Next Tab', 'NextTab'], ['Select Previous Tab', 'PreviousTab'], ['Auto-Update from Source', 'FollowCaret'],
		// The choices of docs/desktop-04530-documentation-options.md (rocketbrainDocumentation.ts).
		['Show Documentation Popup First', 'PopupFirst'], ['Show on Mouse Move', 'MouseMove'], ['Adjust Font Size…', 'FontSize']]
		.map(([title, name]) => [title, prefix + name]));
	commands['Show List of Tabs'] = 'rocketbrain.desktop.tool.tabList';
	const checks = { 'Show Documentation Popup First': prefix + 'PopupFirst', 'Show on Mouse Move': prefix + 'MouseMove', 'Auto-Update from Source': prefix + 'FollowsCaret' };
	const enables = { 'Close Tab': hasTabs, 'Close All Tabs': hasTabs, 'Close Other Tabs': manyTabs, 'Select Next Tab': manyTabs, 'Select Previous Tab': manyTabs };
	const menu = (rows: ToolWindowMenuRow[], shows: Record<string, string>, own = commands) => withRowKeys(rows, { commands: own, checks, enables, shows, stays: true });
	return {
		header: menu(['Keep This Documentation', ...documentationRows, '-', 'Close All', 'Group Tabs', ...shared, '-', 'Hide', '-', 'Help'],
			{ 'Keep This Documentation': canKeep, 'Group Tabs': manyTabs }),
		options: menu([...documentationRows, 'Adjust Font Size…', '-', 'Close All', 'Group Tabs', ...shared, '-', 'Help'], { 'Group Tabs': manyTabs }),
		tab: menu(['Keep This Documentation', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab', 'Select Previous Tab',
			'Show List of Tabs', '-', ...documentationRows, '-', 'Close All', 'Group Tabs', ...shared, '-', 'Hide', '-', 'Help'],
		{ 'Keep This Documentation': documentationTabPrefix + 'following', 'Show List of Tabs': manyTabs, 'Close All': manyTabs, 'Group Tabs': manyTabs }, { ...commands, ...aimedDocumentationRows }),
	};
}
// Find, Build and TODO, the same in both (docs/desktop-04560-tool-window-menus.md). The windows answer the names that start with their
// prefix: any, many, pinned and loose tell of their tabs, the other names are their choices. A row that starts with > stands further in.
export const findTabPrefix = 'rocketbrain.desktop.findTab.';
export const buildTabPrefix = 'rocketbrain.desktop.buildTab.';
const closableTabRows: ToolWindowMenuRow[] = ['Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Pin Tab', 'Unpin Tab', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs', '-'];
function closableTabKeys(prefix: string, choices: Record<string, string> = {}): MenuRowKeys {
	const named = (rows: Record<string, string>) => Object.fromEntries(Object.entries(rows).map(([title, name]) => [title, prefix + name]));
	return {
		commands: { ...named({ 'Close Tab': 'close', 'Close All Tabs': 'closeAll', 'Close All': 'closeAll', 'Close Other Tabs': 'closeOthers', 'Pin Tab': 'pin', 'Unpin Tab': 'pin', 'Select Next Tab': 'next', 'Select Previous Tab': 'previous', ...choices }),
			'Show List of Tabs': 'rocketbrain.desktop.tool.tabList' },
		checks: named({ 'Unpin Tab': 'pinned', ...choices }), enables: named({ 'Close All': 'any', 'Close Other Tabs': 'many', 'Select Next Tab': 'many', 'Select Previous Tab': 'many' }),
		shows: named({ 'Pin Tab': 'loose', 'Unpin Tab': 'pinned', 'Show List of Tabs': 'many', 'Group Tabs': 'many' }), stays: Object.keys(choices),
	};
}
function closableTabMenus(rows: ToolWindowMenuRow[], keys: MenuRowKeys, help: boolean): RecordedMenus {
	const own = [...rows, 'Speed Search', '-', 'Close All', 'Group Tabs'], made = recorded(own, undefined, help);
	return { header: withRowKeys(made.header, keys), options: withRowKeys(made.options, keys), tab: withRowKeys(recorded([...closableTabRows, ...own], undefined, help).header, keys) };
}
const findChoices = { 'Navigate with Single Click': 'singleClick', 'Sort Members Alphabetically': 'sortMembers', 'Open Results in New Tab': 'usagesInNewTab' };
const findMenus = closableTabMenus([['View Options', Object.keys(findChoices)], '-'], closableTabKeys(findTabPrefix, findChoices), true);
const buildMenus = closableTabMenus([], closableTabKeys(buildTabPrefix), false);
const fixedTabCommands = { 'Select Next Tab': 'rocketbrain.desktop.tool.nextTab', 'Select Previous Tab': 'rocketbrain.desktop.tool.previousTab', 'Show List of Tabs': 'rocketbrain.desktop.tool.tabList' };
const todoMenus = ((): RecordedMenus => {
	const choices = { 'Navigate with Single Click': 'rocketbrain.todo.singleClick', Modules: 'rocketbrain.todo.modules', Packages: 'rocketbrain.todo.packages', 'Flatten View': 'rocketbrain.todo.flatten' };
	const keys: MenuRowKeys = { commands: { ...fixedTabCommands, ...choices, 'Speed Search': 'rocketbrain.todo.speedSearch' }, checks: choices, enables: { 'Flatten View': 'rocketbrain.todo.packages' }, stays: Object.keys(choices) };
	const own: ToolWindowMenuRow[] = [['View Options', ['Navigate with Single Click', '-', '#Group By', 'Modules', 'Packages', '>Flatten View']], '-', 'Speed Search', '-', 'Group Tabs'], made = recorded(own, undefined, true);
	return { header: withRowKeys(made.header, keys), options: withRowKeys(made.options, keys), fixedTab: withRowKeys(recorded([...tabRows('Show List of Tabs'), ...own], undefined, true).header, keys) };
})();
// The header of Problems is its tab menu; the tabs of an inspection can be closed. While the preview is there, a click opens nothing above.
export const problemsPrefix = 'rocketbrain.desktop.problems.';
const problemsMenus = ((): RecordedMenus => {
	const made = recorded([...tabRows('Show List of Tabs'), 'Speed Search', '-', 'Group Tabs'], ['Open Files with Single Click', 'Enable Preview Tab', 'Open Editor Preview', '-', 'Speed Search', '-', 'Group Tabs']);
	const choices = { 'Open Files with Single Click': problemsPrefix + 'single', 'Enable Preview Tab': problemsPrefix + 'tab', 'Open Editor Preview': problemsPrefix + 'preview' }, plain = problemsPrefix + 'plain';
	return { ...made, options: withRowKeys(made.options, { commands: choices, checks: choices, enables: { 'Open Editor Preview': problemsPrefix + 'any' }, shows: { 'Open Files with Single Click': plain, 'Enable Preview Tab': plain }, stays: ['Open Files with Single Click', 'Enable Preview Tab'] }) };
})();
// Options of Database Explorer (src/db/explorer-follow.js). The row of the toolbar is there while an editor of a database is in front.
const databaseExplorerMenus = ((): RecordedMenus => {
	const made = recorded(['Speed Search', '-'], ['Autoscroll from Editor', '-', 'Show Query Console Toolbar', '-', 'Speed Search', '-'], true);
	return { ...made, options: withRowKeys(made.options, { commands: { 'Autoscroll from Editor': 'rocketbrain.database.toggleFollowEditor', 'Show Query Console Toolbar': 'rocketbrain.database.toggleConsoleToolbar' },
		checks: { 'Autoscroll from Editor': 'rocketbrain.database.followsEditor', 'Show Query Console Toolbar': 'rocketbrain.database.showsConsoleToolbar' },
		shows: { 'Show Query Console Toolbar': 'rocketbrain.database.isEditorOpen' }, stays: true }) };
})();
const notificationsMenus = recorded(['Find…', '-', 'Clear All Notifications', 'Mark All Notifications as Read', '-']);
// The Commit tool window has the same menus in IntelliJ IDEA and DataGrip (_local/qa-0351/observed.md). A row that starts with #
// is the caption of the rows below it.
const commitMenus = recorded([['Show on Double-Click', ['Diff', 'Source']], ['Configure Local Changes', ['#Display as', 'Staging Area', 'Changelists']], '-', 'Speed Search', '-'], undefined, true);
// The Changes tool window of Show All Affected Files, the same in both (docs/desktop-03780-git-changes-window.md).
const changesMenus = recorded(['Speed Search', '-', 'Close All', '-']);
// Run and Debug: a tab for each program.
const runTabRows: ToolWindowMenuRow[] = ['Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Pin Tab', '-', 'Select Next Tab', 'Select Previous Tab', '-'];
const debugRows: ToolWindowMenuRow[] = ['Customize Toolbar…', 'Add Actions…', '-', 'Speed Search', '-'];
const runMenus: RecordedMenus = { ...recorded(['Close All'], undefined, true), tab: recorded(runTabRows, undefined, true).header };
const debugMenus: RecordedMenus = { ...recorded([...debugRows, 'Close All'], undefined, true), tab: recorded([...runTabRows, ...debugRows], undefined, true).header };
// Services has the same options in both (docs/desktop-05880-services.md).
const servicesMenus = recorded(treeRows('Navigate with Single Click', 'Always Select Opened Element', 'Always Select Active Service',
	'Show Services Tree', 'Configure Services Tool Window', 'Double Click to Run Configuration'), undefined, true);
const stripeMenus: Record<'java' | 'database', ToolWindowMenuRow[]> = {
	java: ['Hide', '-', moveTo, '-', 'Show Tool Window Names'],
	database: ['Unpin', '-', moveTo],
};
// rocketbrainFilesHeader.ts runs the rows that start with own; two of them stand there only with a second session, and Unsplit only in a split.
const terminalRowKeys = ((own: string, native: string): MenuRowKeys => ({
	commands: { 'Rename Session': own + 'rename', 'Open as Editor Tab': native + 'moveToEditor', 'Close Tab': native + 'kill', 'Close All Tabs': native + 'killAll', 'Close All': native + 'killAll', 'Close Other Tabs': own + 'closeOthers', 'Split Right': own + 'splitRight',
		'Split and Move Right': own + 'moveRight', 'Split Down': own + 'splitDown', 'Split and Move Down': own + 'moveDown', Unsplit: own + 'unsplit', 'Select Next Tab': native + 'focusNext', 'Select Previous Tab': native + 'focusPrevious', 'Show List of Tabs': 'rocketbrain.desktop.tool.tabList', Settings: own + 'settings' },
	enables: { 'Close Other Tabs': own + 'many' }, shows: { 'Split and Move Right': own + 'many', 'Split and Move Down': own + 'many', 'Show List of Tabs': own + 'many', Unsplit: own + 'split' },
}))('rocketbrain.desktop.terminalTab.', 'workbench.action.terminal.');
const toolWindowMenus: Record<'java' | 'database', Record<string, RecordedMenus>> = {
	java: {
		Project: recorded([...tabRows('Show List of Views'), ...projectRows], projectRows, true),
		Structure: structure,
		Problems: problemsMenus, Find: findMenus, Build: buildMenus, TODO: todoMenus,
		// The header of a terminal is its tab; the Options button ends with Hide.
		Terminal: {
			header: withRowKeys(['Rename Session', 'Open as Editor Tab', '-', 'Close Tab', 'Close All Tabs', 'Close Other Tabs', '-', 'Split Right', 'Split and Move Right',
				'Split Down', 'Split and Move Down', 'Unsplit', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Tabs'], terminalRowKeys),
			options: withRowKeys([['Terminal Engine', ['Reworked', 'Classic']], 'Settings', '-', 'Close All', ...shared, '-', 'Hide'], terminalRowKeys),
		},
		'Version Control': versionControl, Commit: commitMenus, Changes: changesMenus, Repositories: changesMenus,
		Run: runMenus, Debug: debugMenus, Cover: runMenus,
		Services: servicesMenus,
		Notifications: notificationsMenus,
		Bookmarks: bookmarks,
		Hierarchy: recorded(['Speed Search', '-', 'Close All'], undefined, true),
		Coverage: recorded(['Speed Search', '-', 'Close All'], undefined, true),
		// Endpoints' Options button showed the shared rows and Help (orig-idea/pages-0320, ep-dots).
		Endpoints: recorded([], undefined, true),
		'Evaluate JSONPath': recorded(['Close All'], undefined, true), Messages: recorded(['Close All'], undefined, true),
		'Dependency Viewer': recorded(['Speed Search', '-', 'Close All'], undefined, true), 'Module Dependencies': recorded(['Speed Search', '-', 'Close All'], undefined, true),
		Documentation: documentationMenus('rocketbrain.java.documentation'),
		Gradle: recorded(['Speed Search', '-'], undefined, true),
		Maven: mavenMenus(),
	},
	database: {
		'Database Explorer': databaseExplorerMenus,
		Files: recorded(fileRows(['Excluded Files', 'Scratches and Consoles', 'File Details', '-', 'File Nesting…', '-',
			'Customize Tree Views…']), undefined, true),
		Bookmarks: bookmarks,
		Structure: structure,
		Problems: problemsMenus, Find: findMenus, TODO: todoMenus, Notifications: notificationsMenus,
		'Version Control': versionControl, Commit: commitMenus,
		Run: runMenus, Debug: debugMenus, Services: servicesMenus,
		// The header of Database Output has no menu; its Options button ends with Hide and Help.
		Changes: changesMenus, Repositories: changesMenus,
		'Database Output': { header: [], options: ['Close All', 'Group Tabs', ...shared, '-', 'Hide', '-', 'Help'] },
		// Its Options button had Speed Search and the shared rows, without Help (orig-dg/pages-0398, dc5).
		'Database Changes': recorded(['Speed Search', '-']),
		Documentation: documentationMenus('rocketbrain.sql.documentation'),
	},
};
// Every IntelliJ IDEA bar button has the same menu; in DataGrip the recorded button is a tool window pinned to the main
// toolbar. Tool windows that were not recorded have the rows that all of them share.
const plainMenus = recorded([]);
export function toolWindowMenuFor(mode: 'java' | 'database', place: ToolWindowMenuPlace, label: string, pinned: boolean):
	ToolWindowMenuRow[] | undefined {
	const menus = toolWindowMenus[mode][label] ?? toolWindowMenus.java[label] ?? plainMenus;
	return place === 'stripe' ? mode === 'java' || pinned ? stripeMenus[mode] : undefined : menus?.[place] ?? menus?.header;
}
// Rocketbrain rows whose action a recorded row uses under another title.
const toolWindowMenuAliases: Record<string, string> = {
	'Edit Scopes…': 'Edit Scopes',
};
// Recorded rows that Rocketbrain menus do not build themselves, and the command each one runs, by tool window.
const runTabCommands = (kind: 'run' | 'debug' | 'cover') => Object.fromEntries([['Close Tab', 'close'], ['Close All Tabs', 'closeAll'], ['Close All', 'closeAll'], ['Close Other Tabs', 'closeOthers'],
	['Select Next Tab', 'next'], ['Select Previous Tab', 'previous']].map(([title, name]) => [title, `rocketbrain.desktop.${kind}Tab.${name}`]));
// The options of the Services tool window are kept by the window; its commands end with their names.
export const servicesOptionPrefix = 'rocketbrain.desktop.services.';
// The rows of the Commit tool window's own options run commands with these names, which also tell their marks.
export const gitCommitOptionPrefix = 'rocketbrain.desktop.gitCommit.';
const gitCommitOptions = Object.fromEntries([['Diff', 'diff'], ['Source', 'source'], ['Changelists', 'changelists']].map(([title, name]) => [title, gitCommitOptionPrefix + name]));
// Kept by the extension; the commands and the context keys with the marks have the same names.
const bookmarkOptions = Object.fromEntries([['Group Line Bookmarks by File', 'group'], ['Ask Before Rewriting Mnemonic', 'rewrite'], ['Ask Before Deleting Multiple Bookmarks', 'delete'], ['Enable Preview Tab', 'preview'],
	['Navigate with Single Click', 'single']].map(([title, name]) => [title, `rocketbrain.bookmarks.option.${name}`]));
const toolWindowMenuCommands: Record<string, Record<string, string>> = {
	'': { 'Show Tool Window Names': 'rocketbrain.desktop.toggleToolWindowNames', 'Speed Search': 'list.find' },
	Project: { 'Select Next Tab': 'rocketbrain.project.nextView', 'Select Previous Tab': 'rocketbrain.project.previousView',
		'Show List of Views': 'rocketbrain.desktop.showProjectViewList' },
	// Always Select Opened Element keeps the element at the caret selected, as the Code OSS outline's Follow Cursor does.
	Structure: { 'Expand All': 'rocketbrain.desktop.structure.expandAll', 'Collapse All': 'rocketbrain.desktop.structure.collapseAll', 'Always Select Opened Element': 'outline.followCursor',
		'Navigate with Single Click': 'rocketbrain.desktop.toggleStructureSingleClick' },
	'Version Control': { 'Close Tab': 'rocketbrain.desktop.gitTab.close', 'Close All Tabs': 'rocketbrain.desktop.gitTab.closeAll', 'Close All': 'rocketbrain.desktop.gitTab.closeAll',
		'Close Other Tabs': 'rocketbrain.desktop.gitTab.closeOthers', 'Select Next Tab': 'rocketbrain.desktop.gitTab.next', 'Select Previous Tab': 'rocketbrain.desktop.gitTab.previous',
		'Show List of Tabs': 'rocketbrain.desktop.gitTab.list' },
	Services: { 'Navigate with Single Click': `${servicesOptionPrefix}single`, 'Always Select Opened Element': `${servicesOptionPrefix}opened`, 'Always Select Active Service': `${servicesOptionPrefix}active`,
		'Show Services Tree': `${servicesOptionPrefix}tree`, 'Configure Services Tool Window': `${servicesOptionPrefix}configure`, 'Double Click to Run Configuration': `${servicesOptionPrefix}twice` },
	Run: runTabCommands('run'), Debug: runTabCommands('debug'), Cover: runTabCommands('cover'), Coverage: { 'Close All': 'rocketbrain.desktop.coverage.close' }, Hierarchy: { 'Close All': 'rocketbrain.desktop.hierarchy.closeAll' }, Changes: { 'Close All': 'rocketbrain.desktop.gitChanges.closeAll' }, Repositories: { 'Close All': 'rocketbrain.desktop.gitRepositories.closeAll' },
	'Evaluate JSONPath': { 'Close All': 'rocketbrain.desktop.jsonPath.closeAll' }, Messages: { 'Close All': 'rocketbrain.desktop.messages.closeAll' },
	'Dependency Viewer': { 'Close All': 'rocketbrain.desktop.dependencies.closeAll' }, 'Module Dependencies': { 'Close All': 'rocketbrain.desktop.dependencies.closeModules' },
	'Database Output': { 'Close All': 'rocketbrain.results.closeAllTabs', 'Group Tabs': 'rocketbrain.results.toggleGroupTabs' },
	Commit: gitCommitOptions, Bookmarks: bookmarkOptions, Problems: fixedTabCommands, Notifications: { 'Find…': 'rocketbrain.db.notifications.find', 'Clear All Notifications': 'rocketbrain.desktop.notificationsClearAll', 'Mark All Notifications as Read': 'rocketbrain.desktop.notificationsMarkRead' },
};
// The outline keeps Follow Cursor in its own view; the workbench answers this key from there.
export const structureFollowsCursorKey = 'rocketbrain.structureFollowsCursor';
// Navigate with Single Click is the workbench's own, for the Structure tool window.
export const structureSingleClickKey = 'rocketbrain.structureNavigatesOnSingleClick';
// Recorded rows with a check mark, and the context key that holds the state, by tool window.
const toolWindowMenuChecks: Record<string, Record<string, string>> = {
	'Database Output': { 'Group Tabs': 'rocketbrain.results.groupTabs' },
	Services: Object.fromEntries([['Navigate with Single Click', 'single'], ['Always Select Opened Element', 'opened'], ['Always Select Active Service', 'active'], ['Show Services Tree', 'tree'], ['Double Click to Run Configuration', 'twice']].map(([title, name]) => [title, servicesOptionPrefix + name])),
	Structure: { 'Always Select Opened Element': structureFollowsCursorKey, 'Navigate with Single Click': structureSingleClickKey },
	Commit: gitCommitOptions, Bookmarks: bookmarkOptions,
};
// Maximize Tool Window is Rocketbrain's for every part: the bottom part spans the window, and a side tool window takes
// only the editor's width, where Code OSS would hide the rest of the workbench.
const maximizeCommands: Record<string, string> = {
	'workbench.parts.panel': 'rocketbrain.desktop.toggleMaximizedPanel',
	'workbench.parts.auxiliarybar': 'rocketbrain.desktop.toggleMaximizedAuxiliaryBar',
	'workbench.parts.sidebar': 'rocketbrain.desktop.toggleMaximizedSideBar',
};
// Shortcuts the header and Options menus show. The tool window bar button menu shows none.
const toolWindowMenuKeys: Record<string, string> = {
	'Select Next Tab': 'Alt+Right', 'Select Previous Tab': 'Alt+Left', 'Show List of Views': 'Alt+Down', 'Speed Search': 'Ctrl+F or any symbol',
	'Stretch to Left': 'Ctrl+Alt+Shift+Left', 'Stretch to Right': 'Ctrl+Alt+Shift+Right', 'Stretch to Top': 'Ctrl+Alt+Shift+Up',
	'Stretch to Bottom': 'Ctrl+Alt+Shift+Down', 'Maximize Tool Window': 'Ctrl+Shift+Quote', Hide: 'Shift+Escape',
	'Expand All': 'Ctrl+NumPad +', 'Collapse All': 'Ctrl+NumPad -', 'Show List of Tabs': 'Alt+Down', 'Open as Editor Tab': 'Alt+Shift+Enter',
	'Close Tab': 'Ctrl+Shift+F4', 'Show Services Tree': 'Ctrl+Shift+T', 'Find…': 'Ctrl+F', Modules: 'Ctrl+Alt+M', Packages: 'Ctrl+Alt+P', 'Flatten View': 'Ctrl+Alt+C',
};
// Rows of the Project view's Behavior, Appearance and Sort By submenus, which the Project view fills when it answers.
export const projectOptionRows: Record<'behavior' | 'appearance' | 'sortBy', ToolWindowMenuRow[]> = {
	behavior: ['Enable Preview Tab', 'Open Files with Single Click', 'Open Directories with Single Click', 'Always Select Opened File'],
	appearance: ['Members', 'Excluded Files', 'Visibility Icons', 'Scratches and Consoles', 'File Details', '-', 'Flatten Modules',
		'Flatten Packages', 'Abbreviate Qualified Names', 'Compact Middle Packages', '-', 'File Nesting…', '-', 'Customize Tree Views…'],
	sortBy: ['Name', 'Type', 'Modification Time (Newest First)', 'Modification Time (Oldest First)', '-', 'Folders Always on Top'],
};
const menuRole = (entry: Element) => entry.getAttribute('role') ?? '';
// A row is a menu item, or a parent row holding one and its submenu.
const menuRow = (entry: Element) => menuRole(entry).startsWith('menuitem') ? entry as HTMLButtonElement
	: [...entry.children].find(child => menuRole(child).startsWith('menuitem')) as HTMLButtonElement | undefined;
// The rows of a menu or submenu that can be used, in order.
export function toolWindowMenuItems(container: HTMLElement): HTMLElement[] {
	return [...container.children].map(menuRow).filter((item): item is HTMLButtonElement => !!item && !item.disabled);
}
// keep leaves rows the record does not have in place, after the row they followed.
interface RowContext extends MenuRowKeys { top?: HTMLElement; part?: string; run?: (command: string, stay?: boolean) => void; keyed?: boolean; keep?: boolean;
	contextValue?: (key: string) => unknown }
function placeRows(container: HTMLElement, list: ToolWindowMenuRow[], context: RowContext): void {
	const document = container.ownerDocument;
	const item = (title: string, role = 'menuitem') => {
		const button = document.createElement('button');
		button.className = 'rb-tool-window-context-item';
		button.type = 'button'; button.textContent = title;
		button.setAttribute('role', role);
		return button;
	};
	const children = [...container.children] as HTMLElement[];
	const entries = new Map<string, HTMLElement>();
	for (const entry of children) entries.set(menuRow(entry)?.textContent?.trim() ?? '', entry);
	const next: HTMLElement[] = [];
	for (const listed of list) {
		const inner = typeof listed === 'string' && listed.startsWith('>'), recorded = inner ? listed.slice(1) : listed;
		const shown = typeof recorded === 'string' ? context.shows?.[recorded] : undefined;
		if (shown && context.contextValue?.(shown) !== true) continue;
		if (typeof recorded === 'string' && recorded.startsWith('#')) {
			const caption = document.createElement('div');
			caption.className = 'rb-tool-window-context-caption';
			caption.setAttribute('role', 'presentation');
			caption.textContent = recorded.slice(1);
			next.push(caption);
			continue;
		}
		if (recorded === '-') {
			if (next.length && menuRole(next[next.length - 1]) !== 'separator') {
				const separator = document.createElement('hr');
				separator.className = 'rb-tool-window-context-separator';
				separator.setAttribute('role', 'separator');
				next.push(separator);
			}
			continue;
		}
		const title = typeof recorded === 'string' ? recorded : recorded[0];
		const found = entries.get(title);
		const alias = !found ? entries.get(toolWindowMenuAliases[title]) : undefined;
		const command = title === 'Maximize Tool Window' ? maximizeCommands[context.part ?? '']
			: context.commands?.[title] ?? toolWindowMenuCommands[''][title];
		let entry: HTMLElement;
		if (found && typeof recorded !== 'string') {
			const submenu = [...found.children].find(child => menuRole(child) === 'menu') as HTMLElement | undefined;
			if (submenu && recorded[1]) placeRows(submenu, recorded[1], { ...context, top: undefined });
			entry = found;
		} else if (found) {
			entry = found;
		} else if (alias) {
			// The recorded title runs the Rocketbrain row with the same action.
			const original = menuRow(alias)!;
			const proxy = item(title, menuRole(original) || 'menuitem');
			proxy.disabled = original.disabled;
			proxy.addEventListener('click', () => original.click());
			entry = proxy;
		} else if (typeof recorded !== 'string' && recorded[1] && context.run && recorded[1].some(row => typeof row === 'string' && !!context.commands?.[row])) {
			// A submenu of the tool window's own options, which no Rocketbrain row builds. It opens on the row and closes when
			// another row of the menu is pointed at.
			const top = context.top ?? container, opener = item(title), submenu = document.createElement('div'), parent = document.createElement('div');
			opener.setAttribute('aria-haspopup', 'menu'); opener.setAttribute('aria-expanded', 'false');
			submenu.className = 'rb-tool-window-context-submenu'; submenu.setAttribute('role', 'menu'); submenu.setAttribute('aria-label', title); submenu.hidden = true;
			placeRows(submenu, recorded[1], { ...context, top: undefined });
			const open = (shown: boolean) => {
				if (shown) for (const other of top.querySelectorAll<HTMLElement>('.rb-tool-window-context-submenu')) if (other !== submenu) { other.hidden = true; other.previousElementSibling?.setAttribute('aria-expanded', 'false'); }
				submenu.hidden = !shown; opener.setAttribute('aria-expanded', String(shown));
			};
			opener.addEventListener('click', () => { open(true); toolWindowMenuItems(submenu)[0]?.focus(); });
			opener.addEventListener('mouseenter', () => open(true));
			opener.addEventListener('keydown', event => { if (event.key !== 'ArrowRight') return; event.preventDefault(); event.stopPropagation(); open(true); toolWindowMenuItems(submenu)[0]?.focus(); });
			submenu.addEventListener('keydown', event => {
				const items = toolWindowMenuItems(submenu), at = items.indexOf(event.target as HTMLElement);
				if (event.key === 'ArrowLeft') { open(false); opener.focus(); }
				else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && at >= 0) items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
				else return;
				event.preventDefault(); event.stopPropagation();
			});
			top.addEventListener('mouseover', event => { const row = (event.target as HTMLElement).closest?.('.rb-tool-window-context-parent'); if (!submenu.hidden && row && row !== parent && row.parentElement === top) open(false); });
			parent.className = 'rb-tool-window-context-parent';
			parent.append(opener, submenu);
			entry = parent;
		} else if (command && context.run && typeof recorded === 'string') {
			const run = context.run;
			const names = title === 'Show Tool Window Names', check = context.checks?.[title];
			const action = item(title, names || check ? 'menuitemcheckbox' : 'menuitem');
			if (names) action.setAttribute('aria-checked', String(!!document.querySelector?.('.rb-show-tool-window-names')));
			if (check) action.setAttribute('aria-checked', String(context.contextValue?.(check) === true));
			const enable = context.enables?.[title];
			if (enable) action.disabled = context.contextValue?.(enable) !== true;
			const stay = !!check && (context.stays === true || context.stays?.includes(title) === true);
			if (inner) action.classList.add('rb-tool-window-context-inner');
			action.addEventListener('click', () => { if (stay) action.setAttribute('aria-checked', String(action.getAttribute('aria-checked') !== 'true')); run(command, stay); });
			entry = action;
		} else {
			const placeholder = item(title);
			placeholder.disabled = true;
			if (typeof recorded !== 'string') placeholder.setAttribute('aria-haspopup', 'menu');
			entry = placeholder;
		}
		const shortcut = context.keyed ? toolWindowMenuKeys[title] : undefined;
		if (shortcut) menuRow(entry)?.setAttribute('aria-keyshortcuts', shortcut);
		// Rows sit in a parent row, where the menu looks for the first one to focus.
		if (menuRow(entry) === entry && container === context.top) {
			const parent = document.createElement('div');
			parent.className = 'rb-tool-window-context-parent';
			parent.append(entry);
			entry = parent;
		}
		next.push(entry);
	}
	if (context.keep) {
		let after: HTMLElement | undefined;
		for (const entry of children) {
			if (next.includes(entry)) { after = entry; continue; }
			if (menuRole(entry) === 'separator') continue;
			next.splice(after ? next.indexOf(after) + 1 : 0, 0, entry);
			after = entry;
		}
	}
	while (next.length && menuRole(next[next.length - 1]) === 'separator') next.pop();
	container.replaceChildren(...next);
}
// Put the rows of a built tool window menu in the recorded order. Rows the record does not have leave; recorded rows
// without a Rocketbrain action run their command through run, or stay disabled. part is the id of the workbench part
// showing the tool window, if known.
export function arrangeToolWindowMenu(menu: HTMLElement, rows: ToolWindowMenuRow[] | undefined, part?: string,
	run?: (command: string, stay?: boolean) => void, label = '', contextValue?: (key: string) => unknown): void {
	if (!rows) return;
	const keyed = !Object.values(stripeMenus).includes(rows);
	const own = menuRowKeys.get(rows);
	placeRows(menu, rows, { top: menu, part, run, keyed, commands: keyed ? own?.commands ?? toolWindowMenuCommands[label] : undefined,
		checks: keyed ? own?.checks ?? toolWindowMenuChecks[label] : undefined, enables: own?.enables, shows: own?.shows, stays: own?.stays, contextValue });
}
// DataGrip draws the Database Output title, its tabs and its buttons in one header row, which the results view draws
// itself. While a part shows that tool window, the part hides its own title row and gives the view the height.
const titleHeights = new WeakMap<object, (() => number) | undefined>();
type LaidOutPart = { layout?(width: number, height: number, top?: number, left?: number): void; relayout?(): void; getContainer?(): HTMLElement | undefined };
// What the grid gave each part last. The grid lays out only the parts whose own place or size has changed: one that must take in its title
// or the tool window bar beside it gets the same place once more from here.
const givenPlaces = new WeakMap<object, Parameters<NonNullable<LaidOutPart['layout']>>>();
function layOutAgain(part: LaidOutPart): boolean {
	const given = givenPlaces.get(part); if (given) part.layout?.(...given); else part.relayout?.();
	return !!given || !!part.relayout;
}
export function setTitleInView(layout: unknown, part: string, container: HTMLElement | undefined, inView: boolean): void {
	const host = layout as { parts?: Map<string, LaidOutPart & { options?: { titleHeight?: () => number } }>; layout?(): void };
	const own = host.parts?.get(part), options = own?.options;
	if (!container || !options || container.classList.contains('rb-title-in-view') === inView) return;
	container.classList.toggle('rb-title-in-view', inView);
	if (inView) {
		titleHeights.set(options, options.titleHeight);
		options.titleHeight = () => 0;
	} else {
		options.titleHeight = titleHeights.get(options);
		titleHeights.delete(options);
	}
	if (!layOutAgain(own!)) host.layout?.();
}
// Help opens the page about the window in the documentation of the original.
const helpPages: Record<string, string> = {
	Project: 'project-tool-window', Bookmarks: 'bookmarks', Find: 'find-tool-window', TODO: 'todo-tool-window', Commit: 'commit-and-push-changes', Run: 'run-tool-window', Debug: 'debug-tool-window', Cover: 'code-coverage', Coverage: 'code-coverage', Services: 'services-tool-window', Documentation: 'documentation-tool-window',
	Hierarchy: 'viewing-structure-and-hierarchy-of-the-source-code', Endpoints: 'endpoints-tool-window', 'Evaluate JSONPath': 'json', Messages: 'build-sync-tool-window', 'Dependency Viewer': 'dependencies-analysis', 'Module Dependencies': 'dependencies-analysis', Maven: 'maven-projects-tool-window', Gradle: 'jetgradle-tool-window',
	'Database Explorer': 'database-explorer', Files: 'files-tool-window', 'Database Output': 'data-editor-and-viewer',
};
const dataGripPages = new Set(['Bookmarks', 'Find', 'TODO', 'Commit', 'Run', 'Debug', 'Services', 'Documentation', 'Database Explorer', 'Files', 'Database Output']);
export const toolWindowHelp = (mode: 'java' | 'database', label: string): string | undefined => !helpPages[label] ? undefined : `https://www.jetbrains.com/help/${mode === 'database' && dataGripPages.has(label) ? 'datagrip' : 'idea'}/${mode === 'java' && label === 'Database Explorer' ? 'database-tool-window' : helpPages[label]}.html`;
/**
 * Group Tabs: the header shows the chosen tab alone, and a list has the others. The window draws its tabs as always; the ones that are not chosen
 * are only not to be seen (rocketbrainWorkbench.css).
 */
const groupedLists = new WeakMap<HTMLElement, () => void>();
export function groupHeaderTabs(options: HTMLButtonElement, isOn: boolean, menu: (point: { x: number; y: number }, rows: { title: string; run(): void }[]) => void): void {
	const header = options.parentElement, strip = header?.querySelector<HTMLElement>(':scope > .rb-terminal-tabs, :scope > .rb-problems-tabs'), known = header?.querySelector<HTMLElement>(':scope > .rb-group-tabs'); if (!header) return;
	const tabs = () => strip ? [...strip.querySelectorAll<HTMLElement>('.rb-terminal-tab, .rb-problems-tab')] : [], isGrouped = isOn && !!strip && tabs().length > 1;
	header.classList.toggle('rb-tabs-grouped', isGrouped); if (!isGrouped || !strip) { known?.remove(); return; }
	if (!groupedLists.has(strip)) strip.addEventListener('click', event => {
		const tab = (event.target as HTMLElement).closest<HTMLElement>('.rb-terminal-tab, .rb-problems-tab'), button = (event.target as HTMLElement).closest('button'); if (!event.isTrusted || !tab || !header.classList.contains('rb-tabs-grouped') || button && button !== tab && tab.contains(button)) return;
		event.preventDefault(); event.stopImmediatePropagation(); groupedLists.get(strip)?.();
	}, true);
	const list = () => { const box = strip.getBoundingClientRect(); menu({ x: box.left, y: box.bottom + 2 }, tabs().map(tab => ({ title: tab.getAttribute('aria-label') ?? tab.textContent?.trim() ?? '', run: () => tab.click() }))); };
	groupedLists.set(strip, list); if (known?.previousSibling === strip) return; known?.remove();
	const button = header.ownerDocument.createElement('button'); button.type = 'button'; button.className = 'rb-group-tabs codicon codicon-chevron-down'; button.title = 'Show List of Tabs'; button.setAttribute('aria-label', 'Show List of Tabs'); button.setAttribute('aria-haspopup', 'menu');
	button.addEventListener('click', event => { event.stopPropagation(); groupedLists.get(strip)?.(); });
	strip.after(button);
}
// Put the rows of a filled submenu in the recorded order; see arrangeToolWindowMenu. The record shows the Project view,
// and rows other views add stay.
export function arrangeToolWindowRows(submenu: HTMLElement, rows: ToolWindowMenuRow[]): void {
	placeRows(submenu, rows, { keep: true });
}
// A menu or submenu that would reach below the window moves up, as in the originals; one that is taller than the window scrolls.
export function keepMenuInWindow(menu: HTMLElement, innerHeight: number): void {
	menu.style.marginTop = '';
	const room = innerHeight - 16, height = menu.getBoundingClientRect?.().height ?? 0;
	if (height > room) { menu.style.maxHeight = `${room}px`; menu.style.overflowY = 'auto'; menu.style.boxSizing = 'border-box'; }
	const { top = 0, bottom = 0 } = menu.getBoundingClientRect?.() ?? {};
	if (bottom > room + 8) menu.style.marginTop = `${Math.max(8 - top, room + 8 - bottom)}px`;
}
// Focus the first row that can be used; a recorded menu may start with disabled rows.
export function focusToolWindowMenu(menu: HTMLElement): void {
	toolWindowMenuItems(menu)[0]?.focus();
}
// The right tool window bar lies over the window's right edge. The part beside it, a tool window or the editor,
// lays its content out up to the bar, as the originals keep both clear of their tool window bars.
export function keepClearOfRightToolWindowBar(layout: unknown, bar: HTMLElement): () => void {
	const host = layout as { parts?: Map<string, LaidOutPart>; mainContainerDimension?: { width: number }; layout(): void };
	const restore: (() => void)[] = [], kept: LaidOutPart[] = [];
	for (const id of ['sidebar', 'editor', 'panel', 'auxiliarybar']) {
		const part = host.parts?.get('workbench.parts.' + id), original = part?.layout;
		if (!part || !original) continue;
		kept.push(part);
		part.layout = function (width, height, top, left) {
			givenPlaces.set(part, [width, height, top, left]);
			const edge = host.mainContainerDimension?.width ?? Infinity;
			const covered = bar.hidden || left === undefined || left + width < edge - 1 ? 0 : bar.offsetWidth;
			// The part element keeps the width the grid gives it, so its header, which fills the part, is padded clear too.
			const container = part.getContainer?.();
			if (container) container.style.paddingRight = covered ? covered + 'px' : '';
			return original.call(this, Math.max(0, width - covered), height, top, left);
		};
		restore.push(() => { part.layout = original; givenPlaces.delete(part); const container = part.getContainer?.(); if (container) container.style.paddingRight = ''; });
	}
	const Observer = (globalThis as { MutationObserver?: typeof MutationObserver }).MutationObserver;
	const observer = restore.length && Observer ? new Observer(() => { host.layout(); for (const part of kept) layOutAgain(part); }) : undefined;
	observer?.observe(bar, { attributes: true, attributeFilter: ['hidden'] });
	return () => { observer?.disconnect(); for (const undo of restore) undo(); };
}
// Status bar widgets as IntelliJ IDEA and DataGrip 2026.3 list them: under View > Appearance > Status Bar Widgets,
// and in the status bar's own menu, which leaves out the widgets only some editors or the grid with the focus show. Claude Usage comes from a
// third-party plugin and is left out.
export function statusBarWidgetRows(mode: 'java' | 'database', popup: boolean, grid = !popup): string[] {
	const menu = !popup, database = mode === 'database';
	return ['Status Text', ...(menu ? ['-'] : []), 'File System Sync', ...(grid ? ['Aggregator', 'Grid Position'] : []),
		'Line:Column Number', 'Language Services', 'Line Separator', 'File Encoding', 'Power Save Mode',
		...(menu ? ['Editor Selection Mode'] : []), 'Indentation', 'MCP Server', ...(menu ? ['JSON Schema'] : []),
		// DataGrip has Encoding before Git Branch (docs/desktop-04360-git-branch-widget-datagrip.md).
		...(database ? ['Encoding'] : []), 'Git Branch', 'Read-Only Attribute', ...(database ? ['Notifications'] : []), 'Memory Indicator'];
}
// The status bar entry behind a widget row. Status Text shows Rocketbrain's own status messages. The other rows have
// no widget in Rocketbrain and stay disabled.
export const statusBarWidgetEntries: Record<string, string> = {
	'Status Text': 'rocketbrain-local.rocketbrain', 'Line:Column Number': 'status.editor.selection',
	'Line Separator': 'status.editor.eol', 'File Encoding': 'status.editor.encoding', Indentation: 'status.editor.indentation', 'Editor Selection Mode': 'status.editor.columnSelectionMode',
	'Git Branch': 'rocketbrain.gitBranch', 'Read-Only Attribute': 'rocketbrain-local.rocketbrain.readOnlyAttribute', 'JSON Schema': 'rocketbrain-local.rocketbrain.jsonSchema', Notifications: 'status.notifications',
	'File System Sync': 'rocketbrain.fileSystemSync', Aggregator: 'rocketbrain.aggregator', 'Grid Position': 'rocketbrain.gridPosition', 'Power Save Mode': 'rocketbrain.powerSaveMode', 'Memory Indicator': 'rocketbrain.memoryIndicator',
};
// A popup of recorded rows, such as the status bar's own menu. A row runs, checks or opens a submenu; a row with
// nothing to run is disabled. Returns the function that closes it.
// A row that stays turns its mark and leaves the menu open, as the toggles of a list popup in the originals do.
// A list opens on the row with start, such as the chosen tab.
// number: what stands before the name and chooses the row, as in the Quick Actions popup of IntelliJ IDEA.
export interface RecordedMenuRow { title: string; key?: string; checked?: boolean; run?: () => void; rows?: RecordedMenuEntry[]; stay?: boolean; start?: boolean; number?: string; why?: string }
// A caption names the section of a list popup below it, as Sort, Show and Group in Structure's View Options.
export type RecordedMenuEntry = '-' | RecordedMenuRow | { caption: string };
/** Where the focused row of the tree with the focus stands in the window, for a popup that opens below it. back gives the tree the focus. */
export interface TreeRowPlace { left: number; top: number; bottom: number; back(): void }
export function treeRowPlace(root: HTMLElement): TreeRowPlace | undefined {
	const list = root.ownerDocument.activeElement?.closest<HTMLElement>('.monaco-list'), row = list?.querySelector<HTMLElement>('.monaco-list-row.focused'); if (!list || !row) return undefined;
	const box = row.getBoundingClientRect(), icon = row.querySelector<HTMLElement>('.custom-view-tree-node-item-icon')?.getBoundingClientRect();
	return { left: icon?.width ? icon.left : box.left, top: box.top, bottom: box.bottom, back: () => list.focus({ preventScroll: true }) };
}
export type StructureSort = 'position' | 'name' | 'kind';
/** The statements of an SQL file that Structure shows. ask gives a changed choice to the extension, which tells the outline its rows (src/db/sql-structure-vscode.js); without it the rows of View Options are marks alone. */
export interface SqlStructureShown { ddl: boolean; dml: boolean; other: boolean; select: boolean }
export const sqlStructureShown: { shown: SqlStructureShown; ask?: (shown: SqlStructureShown) => void } = { shown: { ddl: true, dml: true, other: true, select: true } };
/** What the tree of a Java file in Structure answers (rocketbrainStructureWindow.ts): its choices in View Options, and the place of the chosen member. Nothing of it stands here while that module is not connected. */
export const drawnStructure: { choice?(): Record<string, boolean>; choose?(key: string): void; expand?(isOpen: boolean): boolean; focus?(): boolean; range?(): { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number } | undefined } = {};
// Structure's View Options in IntelliJ IDEA 2026.3 (a Java file) and DataGrip 2026.3 (an SQL file), with their marks as
// recorded. A row runs the Code OSS outline option that does the same; the others keep their mark and are disabled. Other
// languages were not recorded and show Alphabetically alone.
export function structureViewOptions(language: string | undefined, state: { sort: StructureSort; fields: boolean },
	sortBy: (sort: StructureSort) => void, showFields: (show: boolean) => void): RecordedMenuEntry[] {
	const toggle = (sort: StructureSort) => ({ checked: state.sort === sort, run: () => sortBy(state.sort === sort ? 'position' : sort) });
	const fixed = (title: string, checked = false) => ({ title, checked });
	const statements = (title: string, group: keyof SqlStructureShown) => { const { shown, ask } = sqlStructureShown; return { ...fixed(title, shown[group]), ...ask && { run: () => ask({ ...shown, [group]: !shown[group] }) } }; };
	if (language && ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'].includes(language)) return [{ caption: 'Sort' }, { title: 'Alphabetically', ...toggle('name') }, '-',
		{ caption: 'Show' }, statements('DDL statements', 'ddl'), statements('DML statements', 'dml'), statements('Other', 'other'), statements('Select statements', 'select'),
		'-', { caption: 'Group' }, fixed('Group by type')];
	const drawn = drawnStructure.choice?.(), own = (title: string, key: string) => ({ title, checked: drawn![key], stay: true, run: () => drawnStructure.choose?.(key) });
	if (language === 'java' && drawn) return [{ caption: 'Sort' }, own('Alphabetically', 'alphabetically'), own('By Kind', 'kind'), own('By Visibility', 'visibility'), '-',
		{ caption: 'Show' }, own('Anonymous Classes', 'anonymous'), own('Fields', 'fields'), own('Inherited', 'inherited'), own('Lambdas', 'lambdas'), own('Non-public', 'nonPublic'), '-',
		{ caption: 'Group' }, own('Members by Defining Type', 'defining'), own('Properties', 'properties')];
	if (language === 'java') return [{ caption: 'Sort' }, { title: 'Alphabetically', ...toggle('name') },
		{ title: 'By Kind', ...toggle('kind') }, fixed('By Visibility'), '-',
		{ caption: 'Show' }, fixed('Anonymous Classes'), { title: 'Fields', checked: state.fields, run: () => showFields(!state.fields) },
		fixed('Inherited'), fixed('Lambdas'), fixed('Non-public', true), '-',
		{ caption: 'Group' }, fixed('Members by Defining Type'), fixed('Properties')];
	return [{ caption: 'Sort' }, { title: 'Alphabetically', ...toggle('name') }];
}
// A separate window refuses to make elements, so the main window makes them for it.
export function elementDocument(own: Document): Document { const main = (own.defaultView?.opener as Window | null | undefined)?.document; return main ?? own; }
/**
 * What is typed after a menu, a list or a dialog of ours has gone must arrive somewhere. A press beside one closes it before the browser
 * moves the focus, and on a place that cannot have the focus, such as a tool window bar, the focus is then on nothing. The same is left
 * when one goes with the focus in it, as the Switcher does at Escape. What had the focus before gets it back in both cases.
 */
export function keepFocusAfterPopups(root: HTMLElement): { dispose(): void } {
	const document = root.ownerDocument, view = document.defaultView!;
	// What had the focus last in the window itself and in each open popup, the newest last. The menus of Code OSS see to it themselves.
	let last: { popup: HTMLElement | undefined; node: HTMLElement }[] = [];
	const popupOf = (node: HTMLElement | null): HTMLElement | undefined => {
		let own: HTMLElement | undefined, menu: HTMLElement | undefined;
		for (let at = node; at && at !== root; at = at.parentElement) { if (at.getAttribute?.('role') === 'menu') menu = at; if (at.parentElement === root && /^rb-/.test(String(at.className))) own = at; }
		return menu ?? own;
	};
	const note = (node: HTMLElement | null) => {
		if (!node?.closest || node === document.body || node.closest('.monaco-menu, .menubar, .shadow-root-host')) return;
		const popup = popupOf(node); last = [...last.filter(each => each.popup !== popup && each.popup?.isConnected !== false), { popup, node }];
	};
	const focused = (event: FocusEvent) => note(event.target as HTMLElement | null);
	const isLost = () => !document.activeElement || document.activeElement === document.body;
	const used = () => {
		// A press on the title of a list has taken the focus from it already, and the list is still open.
		const popup = isLost() ? last.at(-1)?.popup : popupOf(document.activeElement as HTMLElement); if (!popup) return;
		view.setTimeout(() => {
			if (popup.isConnected || !isLost()) return;
			// Never past a dialog that is still open.
			last.filter(each => each.popup?.isConnected !== false).at(-1)?.node.focus({ preventScroll: true });
		});
	};
	// A press in a frame, such as the rows of a result, gives the frame the focus without a word to this page, which only loses it.
	const left = () => { if (document.activeElement?.tagName === 'IFRAME') note(document.activeElement as HTMLElement); used(); };
	// A menu that Code OSS opens over the field of a popup, such as the one with Paste, belongs to the popup, which would close at a press beside
	// itself and take the field away. The scroll bar of a long menu needs the press.
	const pressed = (event: PointerEvent) => {
		const path = (event.composedPath?.() ?? []) as HTMLElement[], isIn = (name: string) => path.some(at => at.classList?.contains(name)); if (isIn('context-view') && !isIn('scrollbar')) event.stopImmediatePropagation();
	};
	document.addEventListener('focusin', focused, true); view.addEventListener('blur', left);
	for (const type of ['pointerdown', 'click', 'keydown', 'keyup']) view.addEventListener(type, used, true);
	view.addEventListener('pointerdown', pressed, true);
	return { dispose() { document.removeEventListener('focusin', focused, true); view.removeEventListener('blur', left); view.removeEventListener('pointerdown', pressed, true); for (const type of ['pointerdown', 'click', 'keydown', 'keyup']) view.removeEventListener(type, used, true); } };
}
export function showRecordedMenu(root: HTMLElement, point: { x: number; y: number }, label: string,
	entries: RecordedMenuEntry[]): () => void {
	const document = root.ownerDocument, view = document.defaultView!, maker = elementDocument(document);
	const create = (tag: string, className: string, role?: string) => {
		const element = maker.createElement(tag);
		element.className = className;
		if (role) element.setAttribute('role', role);
		return element;
	};
	const menu = create('div', 'rb-tool-window-context-menu', 'menu'), previous = document.activeElement as HTMLElement | null;
	menu.setAttribute('aria-label', label);
	const submenus: HTMLElement[] = [];
	// A submenu stays while one of its own is open.
	const showSubmenu = (submenu?: HTMLElement) => {
		const before = submenu?.hidden;
		for (const other of submenus) other.hidden = !submenu || !other.contains(submenu);
		if (submenu && before) keepInWindow(submenu);
	};
	const keepInWindow = (submenu: HTMLElement) => keepMenuInWindow(submenu, view.innerHeight);
	const close = () => {
		// What had the focus before gets it back, when the menu took it.
		const inside = !!document.activeElement && menu.contains(document.activeElement);
		menu.remove();
		document.removeEventListener('pointerdown', outside, true);
		document.removeEventListener('keydown', keydown, true);
		view.removeEventListener('blur', framed);
		if (inside && previous?.isConnected) previous.focus?.({ preventScroll: true });
	};
	const outside = (event: Event) => { if (!menu.contains(event.target as Node)) close(); };
	// A press in a frame, such as the grid of a result, is not told to this page. The frame has the focus then.
	const framed = () => view.setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME') close(); });
	const keydown = (event: KeyboardEvent) => {
		const active = document.activeElement as HTMLElement | null;
		// Escape closes the menu before anything behind it, also when none of its rows can be chosen.
		if (event.key === 'Escape' && active !== null && !menu.contains(active) && menu.isConnected !== false) { close(); event.preventDefault(); event.stopPropagation(); return; }
		if (!active || !menu.contains(active)) return;
		const container = active.closest<HTMLElement>('[role=menu]')!;
		const items = toolWindowMenuItems(container).filter(item => item.closest('[role=menu]') === container);
		const move = (step: number) => items[(items.indexOf(active) + step + items.length) % items.length]?.focus();
		if (event.key === 'Escape') close();
		else if (event.key === 'ArrowDown') move(1);
		else if (event.key === 'ArrowUp') move(-1);
		else if (event.key === 'ArrowRight' && active.getAttribute('aria-haspopup')) active.click();
		else if (!event.ctrlKey && !event.altKey && !event.metaKey && items.some(item => item.dataset?.number === event.key)) items.find(item => item.dataset.number === event.key)!.click();
		else if (event.key === 'ArrowLeft' && container !== menu) {
			const parent = container.parentElement?.closest<HTMLElement>('[role=menu]');
			showSubmenu(parent === menu ? undefined : parent ?? undefined); (container.previousElementSibling as HTMLElement | null)?.focus();
		} else return;
		event.preventDefault(); event.stopPropagation();
	};
	let first: HTMLElement | undefined;
	const fill = (container: HTMLElement, list: RecordedMenuEntry[]) => {
		for (const entry of list) {
			if (entry === '-') {
				container.append(create('hr', 'rb-tool-window-context-separator', 'separator'));
				continue;
			}
			if ('caption' in entry) {
				const caption = create('div', 'rb-tool-window-context-caption', 'presentation');
				caption.textContent = entry.caption;
				container.append(caption);
				continue;
			}
			const item = create('button', 'rb-tool-window-context-item',
				entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox') as HTMLButtonElement;
			item.type = 'button'; item.textContent = entry.title;
			if (entry.checked !== undefined) item.setAttribute('aria-checked', String(entry.checked));
			if (entry.key) item.setAttribute('aria-keyshortcuts', entry.key);
			if (entry.number) { item.dataset.number = entry.number; const number = create('span', 'rb-context-number'); number.textContent = entry.number; item.textContent = ''; item.append(number, entry.title); }
			if (entry.rows) {
				const row = create('div', 'rb-tool-window-context-parent');
				const submenu = create('div', 'rb-tool-window-context-submenu', 'menu');
				submenu.hidden = true;
				submenus.push(submenu);
				fill(submenu, entry.rows);
				item.setAttribute('aria-haspopup', 'menu'); item.disabled = !entry.rows.length;
				const open = () => { showSubmenu(submenu); focusToolWindowMenu(submenu); };
				item.addEventListener('click', open);
				item.addEventListener('mouseenter', () => showSubmenu(submenu));
				row.append(item, submenu);
				container.append(row);
				continue;
			}
			item.disabled = !entry.run; if (!entry.run && entry.why) item.title = entry.why;
			if (entry.start) first = item;
			item.addEventListener('mouseenter', () => showSubmenu(container === menu ? undefined : container));
			item.addEventListener('click', () => {
				if (!entry.stay) { close(); entry.run?.(); return; }
				entry.checked = !entry.checked; item.setAttribute('aria-checked', String(entry.checked)); entry.run?.();
			});
			container.append(item);
		}
	};
	fill(menu, entries);
	root.append(menu);
	// The status bar is at the bottom of the window, so the menu opens above the point when it does not fit below.
	const { width = 0, height = 0 } = menu.getBoundingClientRect?.() ?? {};
	menu.style.left = `${Math.max(8, Math.min(point.x, view.innerWidth - Math.max(240, width + 8)))}px`;
	menu.style.top = `${Math.max(8, point.y + height > view.innerHeight - 8 ? point.y - height : point.y)}px`;
	menu.classList.toggle('rb-tool-window-context-flip', point.x + 420 > view.innerWidth);
	endWithFocus(menu, close, () => previous?.focus?.({ preventScroll: true }));
	document.addEventListener('pointerdown', outside, true);
	document.addEventListener('keydown', keydown, true);
	view.addEventListener('blur', framed);
	if (!toolWindowMenuItems(menu).length) { menu.tabIndex = -1; menu.focus?.(); } else if (first) first.focus?.(); else focusToolWindowMenu(menu);
	return close;
}
// Quick Documentation of a data source, as DataGrip 2026.3 shows it below the row in Database Explorer: what the data source is,
// how many objects of each kind it holds, and a More button at the bottom (docs/desktop-04380-data-source-documentation.md). The
// focus stays in the tree, so Escape or a press elsewhere closes it.
// A table has its definition below and Show table preview, which reads its first rows and can count them (docs/desktop-04390-table-documentation.md).
// A schema has its name after a plain label and lines of plain text below (docs/desktop-04410-schema-and-key-documentation.md).
export type SourceDocumentation = { title: string; heading?: [string, string]; rows: ([string, string] | null)[]; contents: string[]; lines?: string[]; code?: string;
	preview?: { profileId: string; name: string } | { ticket: string } };
export type SourceDocumentationTable = { preview(): Promise<{ columns: string[]; rows: (string | null)[][] } | undefined>; count(): Promise<number | undefined> };
/** The choices of Quick Documentation, and the command that turns one or opens the window of the font size, there. */
export type DocumentationOptions = { popupFirst: boolean; mouseMove: boolean; run(name: 'PopupFirst' | 'MouseMove' | 'FontSize'): void };
/** The rows of the More menu of Quick Documentation, as the originals listed them. Back and Forward need a page to go to. */
export const documentationMore = (open: () => void, { popupFirst, mouseMove, run }: DocumentationOptions, { back, forward }: { back?: () => void; forward?: () => void } = {}): RecordedMenuEntry[] =>
	[{ title: 'Open in Documentation Tool Window', key: 'Ctrl+Q', run: open }, { title: 'Show Documentation Popup First', checked: popupFirst, stay: true, run: () => run('PopupFirst') },
		{ title: 'Show on Mouse Move', checked: mouseMove, stay: true, run: () => run('MouseMove') }, { title: 'Adjust Font Size…', run: () => run('FontSize') }, '-', { title: 'Back', key: 'Ctrl+Alt+Left', run: back }, { title: 'Forward', key: 'Ctrl+Alt+Right', run: forward }];
/** What a Quick Documentation window shows as text for the Documentation tool window, its More menu, and Show table preview with its
 *  count line, which ask the extension again for the table the window shows. */
export function sourceDocumentationParts(found: SourceDocumentation, toolWindow: (text: string) => void,
	ask: (count: boolean) => Promise<{ columns?: string[]; rows?: (string | null)[][]; count?: number } | undefined>,
	options: () => DocumentationOptions) {
	const text = [...found.heading ? [found.heading.join(' ')] : [], ...found.rows.map(entry => entry ? `${entry[0]}: ${entry[1]}` : ''),
		...found.contents.length ? ['', 'Contents:', ...found.contents.map(item => `  ${item}`)] : [], ...(found.lines ?? []).flatMap(item => ['', item]),
		...found.code !== undefined ? ['', found.code] : []].join('\n');
	const open = () => toolWindow(text);
	const more = () => documentationMore(open, options());
	const table: SourceDocumentationTable | undefined = found.preview ? { preview: async () => { const answer = await ask(false); return answer?.columns && answer.rows ? { columns: answer.columns, rows: answer.rows } : undefined; },
		count: async () => (await ask(true))?.count } : undefined;
	return { text, more, table, open };
}
export function showSourceDocumentation(root: HTMLElement, anchor: { left: number; top: number; bottom: number }, documentation: SourceDocumentation,
	more: (point: { x: number; y: number }) => void, table?: SourceDocumentationTable, closed?: () => void, open?: () => void): { close(): void; focus(): boolean } {
	const maker = elementDocument(root.ownerDocument);
	const part = (tag: string, className: string, text?: string) => { const element = maker.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element; };
	const line = (label: string, value?: string) => { const row = part('div', 'rb-source-doc-line'); row.append(part('b', 'rb-source-doc-label', label), ...value === undefined ? [] : [part('span', 'rb-source-doc-value', `: ${value}`)]); return row; };
	const body = part('div', 'rb-source-doc-body');
	if (documentation.heading) {
		const heading = part('div', 'rb-source-doc-line');
		heading.append(part('span', 'rb-source-doc-value', `${documentation.heading[0]} `), part('b', 'rb-source-doc-label', documentation.heading[1]));
		body.append(heading);
	}
	for (const entry of documentation.rows) body.append(entry ? line(entry[0], entry[1]) : part('div', 'rb-source-doc-gap'));
	for (const text of documentation.lines ?? []) body.append(part('div', 'rb-source-doc-gap'), part('div', 'rb-source-doc-line', text));
	if (documentation.contents.length) {
		const list = part('ul', 'rb-source-doc-list');
		for (const item of documentation.contents) list.append(part('li', 'rb-source-doc-item', item));
		body.append(part('div', 'rb-source-doc-gap'), line('Contents:'), list);
	}
	if (documentation.code !== undefined) body.append(part('div', 'rb-source-doc-gap'), part('pre', 'rb-source-doc-code', documentation.code));
	// A press on a link leaves the focus in the tree, as in the original; the pressed link may be replaced (installed 0.439.0).
	const link = (text: string, run: () => Promise<void>) => {
		const item = part('button', 'rb-source-doc-link', text) as HTMLButtonElement;
		item.type = 'button'; item.tabIndex = -1;
		item.addEventListener('mousedown', event => event.preventDefault());
		item.addEventListener('click', () => {
			if (item.disabled) return;
			item.disabled = true;
			void run().finally(() => { item.disabled = false; });
		});
		return item;
	};
	if (table) {
		const shown = link('Show table preview', () => table.preview().then(found => {
			if (!found || !popup.element.parentElement) return;
			const rows = part('div', 'rb-source-doc-line'), count = part('span', 'rb-source-doc-value', ': ?');
			const counting = (text: string) => link(text, () => table.count().then(total => {
				if (total === undefined || !popup.element.parentElement) return;
				count.textContent = `: ${total}`; rows.lastElementChild?.remove(); rows.append(counting('click to refresh'));
			}));
			rows.append(part('b', 'rb-source-doc-label', 'Rows'), count, counting('click to count(*)'));
			const grid = part('table', 'rb-source-doc-table'), head = part('tr', 'rb-source-doc-head');
			for (const name of found.columns) head.append(part('th', 'rb-source-doc-cell', name));
			grid.append(head);
			for (const values of found.rows) {
				const row = part('tr', 'rb-source-doc-row');
				for (const value of values) row.append(part('td', `rb-source-doc-cell${value === null ? ' rb-source-doc-null' : ''}`, value === null ? 'null' : value.slice(0, 200)));
				grid.append(row);
			}
			// The link was the last line; what it read takes its place.
			shown.remove();
			body.append(rows, part('div', 'rb-source-doc-gap'), line(`First ${found.rows.length} rows:`), grid);
			popup.place();
		}));
		body.append(shown);
	}
	const popup = showDocumentationPopup(root, anchor, documentation.title, body, { more, closed, open });
	return popup;
}
/** The window of Quick Documentation around its text: below the anchor, or above it when there is no room below, with the More button at
 *  the bottom. key gets the keys pressed in the window and tells whether it took one. */
export function showDocumentationPopup(root: HTMLElement, anchor: { left: number; top: number; bottom: number }, title: string, body: HTMLElement,
	{ className, more, closed, open, key }: { className?: string; more(point: { x: number; y: number }): void; closed?(): void; open?(): void; key?(event: KeyboardEvent): boolean }): { element: HTMLElement; close(): void; place(): void; focus(): boolean } {
	const document = root.ownerDocument, view = document.defaultView!, maker = elementDocument(document);
	const popup = maker.createElement('div'), button = maker.createElement('button');
	popup.className = `rb-source-doc${className ? ` ${className}` : ''}`; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', `Documentation: ${title}`); popup.tabIndex = -1;
	button.className = 'rb-source-doc-more codicon codicon-kebab-vertical'; button.type = 'button'; button.title = 'More'; button.setAttribute('aria-label', 'More');
	button.addEventListener('click', () => { const box = button.getBoundingClientRect?.(); more({ x: box?.left ?? 0, y: box?.bottom ?? 0 }); });
	popup.append(body, button);
	// The tree had the focus; when a press in the window took it, the tree gets it back.
	const previous = document.activeElement as HTMLElement | null;
	const close = () => {
		const inside = !!document.activeElement && popup.contains(document.activeElement);
		popup.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keydown, true);
		if (inside && previous?.isConnected) previous.focus?.({ preventScroll: true });
		closed?.();
	};
	// A row of the More menu and the window of its font size are no press elsewhere; Escape closes them first.
	const over = '.rb-tool-window-context-menu, .rb-doc-size';
	const outside = (event: Event) => { const target = event.target as Element | null; if (!popup.contains(target) && !target?.closest?.(over)) close(); };
	const focused = () => !!document.activeElement && popup.contains(document.activeElement);
	const keydown = (event: KeyboardEvent) => {
		if (root.querySelector?.(over)) return;
		// Ctrl+Q with the focus in the popup opens the tool window.
		const again = event.ctrlKey && !event.shiftKey && !event.altKey && event.code === 'KeyQ' && !!open && focused();
		if (event.key !== 'Escape' && !again && !(focused() && key?.(event))) return;
		if (again) open(); else if (event.key === 'Escape') close();
		event.preventDefault(); event.stopPropagation();
	};
	root.append(popup);
	// Below the row, or above it when there is no room below; a popup that grew is placed again. One too tall for both takes the
	// room of the larger side and scrolls: over the row it would lie under the mouse and take its wheel.
	const place = () => {
		popup.style.maxHeight = '';
		const { width = 0, height = 0 } = popup.getBoundingClientRect?.() ?? {}, below = view.innerHeight - 8 - anchor.bottom, above = anchor.top - 8;
		const isBelow = height <= below || height > above && below >= above, room = Math.max(0, isBelow ? below : above);
		if (height > room) popup.style.maxHeight = `${room}px`;
		popup.style.left = `${Math.max(8, Math.min(anchor.left, view.innerWidth - width - 8))}px`;
		popup.style.top = `${isBelow ? anchor.bottom : anchor.top - Math.min(height, room)}px`;
	};
	place();
	// What it tells about keeps the focus while it is open, so it goes too when a key leads away from there.
	endWithFocus(popup, close, () => previous?.focus?.({ preventScroll: true }), item => !!item.closest?.(over) || !!previous && previous !== document.body && previous.contains(item));
	document.addEventListener('pointerdown', outside, true);
	document.addEventListener('keydown', keydown, true);
	// false when the focus is in the popup already.
	return { element: popup, close, place, focus: () => { if (focused()) return false; popup.focus?.({ preventScroll: true }); return true; } };
}
// IntelliJ IDEA puts Run, Debug, Find and similar tool windows on the tool window bar only after they were first
// opened in the project, and shows Commit, Maven and Gradle only in projects that use Git, Maven or Gradle. Bookmarks joins
// the left bar below Structure once opened, and TODO the top of the lower left group (orig-idea/todo-toolwindow-hidden-0281.png).
export const toolWindowsShownOnUse: readonly string[] = ['Run', 'Debug', 'Build', 'Find', 'Documentation', 'Bookmarks', 'TODO', 'Hierarchy', 'Cover', 'Coverage', 'Endpoints', 'Evaluate JSONPath', 'Messages', 'Dependency Viewer', 'Module Dependencies'];
const toolWindowProjectKeys: Readonly<Record<string, string>> = {
	Commit: 'gitOpenRepositoryCount', Changes: 'rocketbrain.gitChanges.open', Repositories: 'rocketbrain.gitRepositories.open', Maven: 'rocketbrain.mavenProject', Gradle: 'rocketbrain.gradleProject',
};
export const toolWindowBarStateKeys = new Set(Object.values(toolWindowProjectKeys));
export const usedToolWindowsStorageKey = 'rocketbrain.workbench.usedToolWindows.v1';
type BarAction = { label: string; button?: HTMLElement; pressed?(): boolean };
// Returns true when a tool window was used for the first time, so the caller can save the set.
export function updateToolWindowBarButtons(actions: readonly BarAction[], used: Set<string>, contextValue: (key: string) => unknown): boolean {
	let changed = false;
	for (const action of actions) {
		if (!action.button) continue;
		const pressed = action.pressed?.() === true;
		if (toolWindowsShownOnUse.includes(action.label)) {
			if (pressed && !used.has(action.label)) { used.add(action.label); changed = true; }
			action.button.hidden = !used.has(action.label);
		} else if (Object.hasOwn(toolWindowProjectKeys, action.label)) {
			const value = contextValue(toolWindowProjectKeys[action.label]);
			// Git gives the number of repositories as text.
			action.button.hidden = !pressed && !(value === true || Number(value) > 0);
		}
	}
	return changed;
}
// A button stands with the others of the place that its tool window has: at the upper left and right, where the second place follows the first
// one after a line, and at the lower left and right (docs/desktop-05550-tool-window-places.md). Move to puts it after the others above, and
// above the others below. One that only came back to its own group takes its recorded place again.
type PlacedAction = { button?: HTMLElement; dragTarget?: { id: string } };
export function placeToolWindowButtons<T extends PlacedAction>(actions: readonly T[], bars: Record<ToolPlaceName, HTMLElement>,
	placeOf: (action: T) => ToolPlaceName | undefined, moved: ReadonlySet<string>, home: Map<HTMLElement, { bar: HTMLElement; at: number }>): void {
	// The bar at the right has the groups of its other places after its own buttons.
	const groups = new Set<Element>(Object.values(bars)), own = (bar: HTMLElement) => (Array.from(bar.children) as HTMLElement[]).filter(child => !groups.has(child));
	if (!home.size) for (const bar of Object.values(bars)) own(bar).forEach((button, at) => home.set(button, { bar, at }));
	for (const action of actions) {
		const button = action.button, known = button && home.get(button), place = known && placeOf(action), bar = place && bars[place];
		if (!button || !known || !bar || button.parentElement === bar) continue;
		const buttons = own(bar), recorded = known.bar === bar && !moved.has(action.dragTarget?.id ?? '');
		const next = recorded ? buttons.find(other => { const at = home.get(other); return at?.bar === bar && at.at > known.at; }) : place.startsWith('Bottom') ? buttons[0] : undefined;
		bar.insertBefore(button, next ?? (Array.from(bar.children).find(child => groups.has(child)) as HTMLElement | undefined) ?? null);
	}
}
export function readUsedToolWindows(raw: string | null | undefined, workspace: string): Set<string> {
	try {
		const list: unknown = JSON.parse(raw ?? '{}')?.[workspace];
		return new Set(Array.isArray(list) ? list.filter((label): label is string =>
			typeof label === 'string' && toolWindowsShownOnUse.includes(label)) : []);
	} catch { return new Set(); }
}
// Keeps the 50 most recently changed projects.
export function writeUsedToolWindows(raw: string | null | undefined, workspace: string, used: ReadonlySet<string>): string {
	let saved: Record<string, unknown> = {};
	try {
		const value: unknown = JSON.parse(raw ?? '{}');
		if (value && typeof value === 'object' && !Array.isArray(value)) saved = value as Record<string, unknown>;
	} catch { /* Start again from this project. */ }
	delete saved[workspace];
	const entries: [string, unknown][] = [...Object.entries(saved), [workspace, [...used]]];
	return JSON.stringify(Object.fromEntries(entries.slice(-50)));
}
// The keys of the tool windows in the Switcher of IntelliJ IDEA 2026.3 and DataGrip 2026.3: the digit of an Alt shortcut, then the first
// letter for the first name that begins with it, and for the others the digits that are left (orig-idea, with and without Find, Build
// and Hierarchy on the bars). The lists of both products stand in the order of these keys.
export function switcherKeys(tools: readonly { label: string; shortcut?: string }[]): Map<string, string> {
	const keys = new Map<string, string>(), taken = new Set<string>(), give = (label: string, key: string) => { keys.set(label, key); taken.add(key); }, left: string[] = [];
	for (const { label, shortcut } of tools) { const digit = /^Alt\+(\d)$/.exec(shortcut ?? '')?.[1]; if (digit && !taken.has(digit)) give(label, digit); else left.push(label); }
	const late: string[] = [];
	for (const label of left.sort((a, b) => a < b ? -1 : 1)) { const letter = label[0].toUpperCase(); if (taken.has(letter)) late.push(label); else give(label, letter); }
	for (const label of late) { const digit = [...'0123456789'].find(item => !taken.has(item)); if (digit) give(label, digit); }
	return keys;
}
/** note: the folder of a file whose name is there twice. */
export interface SwitcherRow { label: string; note?: string; icon: string; key?: string; shortcut?: string; detail?: string; open(): unknown; openToSide?(): unknown }
// The Switcher: tool windows with their mnemonic keys on the left, recent files on the right and the selected entry's
// location at the bottom. Arrows move, Left and Right change list, a mnemonic key opens its tool window, Enter opens the
// selection, and with releaseOpens Ctrl+Tab steps through the list and releasing Ctrl opens the selection. Opened with Ctrl
// held (releaseOpens), the original leaves out the tool window shortcuts and the Recent Locations row; opened without it,
// it shows both.
export function showSwitcher(root: HTMLElement, tools: SwitcherRow[], files: SwitcherRow[], selected: number,
	releaseOpens: boolean, recentLocations?: () => unknown, dress?: (row: SwitcherRow, element: HTMLElement, label: HTMLElement) => void): () => void {
	const document = root.ownerDocument, view = document.defaultView!, previous = document.activeElement as HTMLElement | null;
	const create = (tag: string, className: string, text?: string) => {
		const element = document.createElement(tag);
		element.className = className;
		if (text !== undefined) element.textContent = text;
		return element;
	};
	const popup = create('div', 'rb-switcher show-file-icons');
	popup.setAttribute('role', 'dialog');
	popup.setAttribute('aria-label', 'Switcher');
	popup.classList.toggle('rb-switcher-quick', releaseOpens);
	if (releaseOpens) recentLocations = undefined;
	const footer = create('div', 'rb-switcher-footer');
	const lists = { tools: [] as HTMLElement[], files: [] as HTMLElement[] };
	const rows = { tools, files };
	let side: 'tools' | 'files' = files.length ? 'files' : 'tools', index = files.length ? selected : 0;
	const select = (list: 'tools' | 'files', at: number) => {
		if (!lists[list].length) return;
		side = list; index = (at + lists[list].length) % lists[list].length;
		for (const name of ['tools', 'files'] as const) lists[name].forEach((row, position) =>
			row.classList.toggle('rb-selected', name === side && position === index));
		footer.textContent = side === 'tools' ? `Activate tool window: ${rows.tools[index].label}` : rows.files[index]?.detail ?? '';
		lists[side][index].focus();
	};
	const close = () => {
		popup.remove();
		document.removeEventListener('pointerdown', outside, true);
		view.removeEventListener('keydown', keydown, true);
		view.removeEventListener('keyup', keyup, true);
		view.removeEventListener('blur', close);
	};
	const open = (row: SwitcherRow | undefined) => { close(); if (row) void Promise.resolve(row.open()).catch(() => undefined); };
	const outside = (event: Event) => { if (!popup.contains(event.target as Node)) close(); };
	const keydown = (event: KeyboardEvent) => {
		const key = event.key.length === 1 ? event.key.toUpperCase() : '';
		const mnemonic = key && !event.altKey && !event.metaKey ? tools.find(row => row.key === key) : undefined;
		const handled = event.key === 'Tab' && event.ctrlKey ? (select(side, index + (event.shiftKey ? -1 : 1)), true)
			: event.key === 'ArrowDown' || event.key === 'ArrowUp' ? (select(side, index + (event.key === 'ArrowDown' ? 1 : -1)), true)
				: event.key === 'ArrowLeft' || event.key === 'ArrowRight'
					? (select(event.key === 'ArrowLeft' ? 'tools' : 'files', Math.min(index, lists[event.key === 'ArrowLeft' ? 'tools' : 'files'].length - 1)), true)
					: event.key === 'Enter' ? (open(rows[side][index]), true)
						: event.key === 'Escape' ? (close(), true)
							: mnemonic ? (open(mnemonic), true) : false;
		// The window hears keys before the keybinding service, so Ctrl+Tab does not open a second Switcher.
		if (handled) { event.preventDefault(); event.stopImmediatePropagation(); }
	};
	const keyup = (event: KeyboardEvent) => { if (releaseOpens && event.key === 'Control') open(rows[side][index]); };
	const title = create('div', 'rb-switcher-title', 'Switcher');
	const body = create('div', 'rb-switcher-body');
	for (const name of ['tools', 'files'] as const) {
		const list = create('div', `rb-switcher-list rb-switcher-${name}`);
		list.setAttribute('role', 'listbox');
		list.setAttribute('aria-label', name === 'tools' ? 'Tool windows' : 'Files');
		for (const [at, row] of rows[name].entries()) {
			const item = create('button', 'rb-switcher-row');
			(item as HTMLButtonElement).type = 'button';
			item.setAttribute('role', 'option');
			item.setAttribute('aria-label', row.label);
			if (name === 'tools') item.append(create('span', 'rb-switcher-key', row.key ?? ''));
			const label = create('span', 'rb-switcher-label', row.label); if (row.note) label.append(create('span', 'rb-switcher-note', row.note));
			item.append(create('span', `rb-switcher-icon codicon codicon-${row.icon}`), label); if (name === 'files') dress?.(row, item, label);
			if (!releaseOpens) item.append(create('span', 'rb-switcher-shortcut', row.shortcut ?? ''));
			// The selected file row ends with the original's button that opens the file in a split on the right.
			if (name === 'files' && row.openToSide) {
				const split = create('span', 'rb-switcher-split codicon codicon-split-horizontal');
				split.setAttribute('role', 'button');
				split.setAttribute('aria-label', 'Open in Right Split');
				split.title = 'Open in Right Split';
				split.addEventListener('click', event => {
					event.stopPropagation();
					close();
					void Promise.resolve(row.openToSide!()).catch(() => undefined);
				});
				item.append(split);
			}
			item.addEventListener('mouseenter', () => select(name, at));
			item.addEventListener('click', () => open(row));
			lists[name].push(item);
			list.append(item);
		}
		if (name === 'tools' && recentLocations) {
			const recent = create('button', 'rb-switcher-row rb-switcher-recent');
			(recent as HTMLButtonElement).type = 'button';
			recent.setAttribute('aria-label', 'Recent Locations');
			recent.append(create('span', 'rb-switcher-label', 'Recent Locations'), create('span', 'rb-switcher-shortcut', 'Ctrl+Shift+E'));
			recent.addEventListener('click', () => open({ label: 'Recent Locations', icon: '', open: recentLocations }));
			list.append(recent);
		}
		body.append(list);
	}
	popup.append(title, body, footer);
	const height = 42 + Math.max((tools.length + (recentLocations ? 1 : 0)) * 24, files.length * 24, 96) + 8 + 31;
	popup.style.left = `${Math.max(0, Math.round((view.innerWidth - 500) / 2))}px`;
	popup.style.top = `${Math.max(0, Math.round((view.innerHeight - height) / 2))}px`;
	root.append(popup);
	document.addEventListener('pointerdown', outside, true);
	view.addEventListener('keydown', keydown, true);
	view.addEventListener('keyup', keyup, true);
	view.addEventListener('blur', close);
	endWithFocus(popup, close, () => previous?.focus?.({ preventScroll: true }));
	select(side, index);
	return close;
}
/** Where a row holds what was typed into the search box of a tree: the letters as they stand, else as the starts of its
 *  words, so "NuPo" and "npe" both find NullPointerException. Undefined when the row does not fit. */
export function speedSearchRanges(text: string, typed: string): [number, number][] | undefined {
	if (!typed) return [];
	const low = text.toLowerCase(), plain = low.indexOf(typed.toLowerCase());
	if (plain >= 0) return [[plain, plain + typed.length]];
	const want = typed.replace(/\s+/gu, '').toLowerCase(), dead = new Set<number>();
	if (!want || low.length !== text.length) return undefined;
	const letter = (at: number) => /[\p{L}\p{N}]/u.test(text[at] ?? ''), digit = (at: number) => /\p{N}/u.test(text[at] ?? ''), upper = (at: number) => letter(at) && text[at] !== low[at];
	// A word starts after a sign, at a capital after a small letter, at the last capital of a run of them and at a number.
	const starts = (at: number) => letter(at) && (!letter(at - 1) || (digit(at) ? !digit(at - 1) : upper(at) && (!upper(at - 1) || letter(at + 1) && !digit(at + 1) && !upper(at + 1))));
	const walk = (index: number, last: number): number[] | undefined => {
		if (index === want.length) return [];
		const key = index * (text.length + 1) + last + 1;
		if (dead.has(key)) return undefined;
		for (let at = last + 1; at < low.length; at++) {
			if (low[at] !== want[index] || !(last >= 0 && at === last + 1) && !starts(at)) continue;
			const rest = walk(index + 1, at);
			if (rest) return [at, ...rest];
		}
		dead.add(key);
		return undefined;
	};
	const ranges: [number, number][] = [];
	for (const at of walk(0, -1) ?? []) { const range = ranges.at(-1); if (range?.[1] === at) range[1]++; else ranges.push([at, at + 1]); }
	return ranges.length ? ranges : undefined;
}
// A tool window that is drawn here covers the tree view of its pane, and that tree is hidden. A key, a row of a menu and a button of the
// bars all end in the focus() of the tree, and a hidden element takes no focus, so the tree hands it to the drawn window.
const drawnToolViews: readonly string[] = ['rocketbrain.java.findResults', 'rocketbrain.java.runTool', 'rocketbrain.java.debugTool', 'rocketbrain.java.coverTool', 'rocketbrain.java.servicesTool',
	'rocketbrain.java.buildOutput', 'rocketbrain.java.hierarchy', 'rocketbrain.java.coverage', 'rocketbrain.gitLog', 'rocketbrain.gitCommit', 'rocketbrain.gitChanges', 'rocketbrain.gitRepositories', 'rocketbrain.endpoints',
	'rocketbrain.databaseChanges', 'rocketbrain.dbServices', 'rocketbrain.messages', 'rocketbrain.jsonPath', 'rocketbrain.dependencies', 'rocketbrain.moduleDependencies'];
/** Puts the focus into the window drawn in this pane: where the window itself wants it, else into its first list or field, else on the
 *  window, so that an empty one has the focus too. False when nothing is drawn there. */
export function focusDrawnWindow(pane: HTMLElement | undefined, own?: () => unknown): boolean {
	const node = pane?.querySelector<HTMLElement>(':scope > :is(.rb-gitw, .rb-dbg)');
	if (!node) return false;
	const inside = () => node.contains(node.ownerDocument.activeElement);
	if (!inside()) own?.();
	for (const wanted of [':is([role="tree"], [role="treegrid"], [role="grid"], [role="listbox"], [role="log"])', ':is(input, textarea):not([disabled])']) {
		if (inside()) return true;
		// The window stands where it is: a part that is laid out a moment later must not be scrolled over its title.
		Array.from(node.querySelectorAll<HTMLElement>(wanted)).find(item => item.tabIndex >= 0 && item.getClientRects().length > 0)?.focus({ preventScroll: true });
	}
	if (!inside()) { node.tabIndex = -1; node.focus({ preventScroll: true }); }
	return true;
}
/** Closing a tab takes the focused element out of the page. The tool window it stood in keeps the focus then, on what it shows now. */
export function keepToolWindowFocus(tool: HTMLElement): void {
	const document = tool.ownerDocument, active = document.activeElement;
	if (active && active !== document.body) return;
	focusDrawnWindow(Array.from(tool.querySelectorAll<HTMLElement>(':is(.rb-gitw, .rb-dbg)')).find(node => node.getClientRects().length > 0)?.parentElement ?? undefined);
}
type PassingTree = { container?: HTMLElement; focus(...args: unknown[]): void };
/** attach puts the drawn windows into the panes that are open now. own tells the windows that know themselves where their focus belongs. */
export function passTreeFocus(views: { getView(id: string): unknown; onViewsRegistered?(listener: () => void): { dispose(): void } }, attach: () => void, own: Readonly<Record<string, () => unknown>>): { dispose(): void } {
	const passing = new Set<PassingTree>();
	const pass = () => {
		for (const id of drawnToolViews) {
			const tree = (views.getView(id) as { treeView?: PassingTree } | null)?.treeView;
			if (!tree || passing.has(tree)) continue;
			passing.add(tree); const plain = tree.focus.bind(tree);
			tree.focus = (...args) => { if (focusDrawnWindow(tree.container, own[id])) return; attach(); if (!focusDrawnWindow(tree.container, own[id])) plain(...args); };
		}
	};
	pass();
	return views.onViewsRegistered?.(pass) ?? { dispose() { /* Nothing listens. */ } };
}
/**
 * Ends a popup when a key takes the focus out of it, as Alt+1 and Ctrl+Z do: no key reaches it there any more, not even Escape. A press in the
 * page of a tool window does the same, for the popup is not told of it. Where the focus goes without either the popup stays, because a menu
 * that opened it may give the focus back to the editor late, and a press on its own title leaves the focus where it was. The popup stands in
 * its window already when this is called. ended: closes it, chooses nothing and leaves the focus where it went.
 * back: gives the focus to where the popup would have given it. A window that the key opened gives it to the row or the list that had it, and
 * that is gone by then.
 * isOwn: a place outside the popup that belongs to it, such as a list of one of its rows, a question it asks, or the row it tells about. The
 * popup stays while the focus is there, and goes when a key takes the focus from there.
 */
export function endWithFocus(popup: HTMLElement, ended: () => void, back: () => void, isOwn: (place: Element) => boolean = () => false): void {
	const document = popup.ownerDocument, window = document.defaultView; let isPressed = false, isBeside = false, inside: HTMLElement | undefined;
	// The menu of Code OSS over a field, the one with Paste, belongs to the popup too.
	const isIn = (place: Element | null) => !!place && (popup.contains(place) || !!place.closest?.('.context-view') || isOwn(place));
	// What had the focus may still stand somewhere, as an action does that went back into its bar.
	const hand = (had: HTMLElement) => { had.focus = options => { HTMLElement.prototype.focus.call(had, options); if (document.activeElement !== had) back(); }; };
	const stop = () => { document.removeEventListener('keydown', pressed, true); document.removeEventListener('focusout', left, true); window?.removeEventListener('pointerdown', aimed, true); };
	// What a press beside the popup does is up to the popup: one on the button that opened it closes it a moment later.
	const aimed = (event: Event) => { isPressed = false; isBeside = !popup.contains(event.target as Node); };
	const pressed = (event: KeyboardEvent) => { if (!popup.isConnected) stop(); else if (isIn(event.target as Element | null)) isPressed = true; };
	const left = (event: FocusEvent) => {
		if (!popup.isConnected) { stop(); return; }
		const had = event.target as HTMLElement; if (popup.contains(had)) inside = had; else if (!isIn(had)) return;
		const went = (next: Element, isAimed = false) => { if (!isPressed && !isAimed || isIn(next)) return; stop(); if (inside) hand(inside); ended(); if (!had.isConnected) hand(had); };
		if (event.relatedTarget) { went(event.relatedTarget as Element); return; }
		// The page inside a tool window is a document of its own, which is not named here. In another window nothing was chosen instead.
		setTimeout(() => {
			const now = document.activeElement; if (!popup.isConnected || !document.hasFocus() || !now) return;
			// The title and the edge of the popup cannot have the focus, and after a press there it is on nothing.
			if (now === document.body) { if (!isBeside && had.isConnected) had.focus({ preventScroll: true }); } else went(now, now.tagName === 'IFRAME' && now.matches(':hover'));
		}, 0);
	};
	document.addEventListener('keydown', pressed, true); document.addEventListener('focusout', left, true); window?.addEventListener('pointerdown', aimed, true);
}
// END ROCKETBRAIN TOOL WINDOW LAYOUTS
