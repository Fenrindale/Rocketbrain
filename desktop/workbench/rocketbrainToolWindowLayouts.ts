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
// second unit): the tool window bar button, the header and the header Options button. A row is a title, '-' or
// [title, rows] for a submenu; 0 keeps the rows Rocketbrain gives that submenu.
export type ToolWindowMenuRow = string | [string, ToolWindowMenuRow[] | 0];
export type ToolWindowMenuPlace = 'stripe' | 'header' | 'options';
const moveTo: ToolWindowMenuRow = ['Move to', ['Left Top', 'Left Bottom', 'Bottom Left', 'Bottom Right', 'Right Bottom', 'Right Top']];
const resize: ToolWindowMenuRow = ['Resize', ['Stretch to Left', 'Stretch to Right', 'Stretch to Top', 'Stretch to Bottom', 'Maximize Tool Window']];
const projectOptions: ToolWindowMenuRow[] = [['Behavior', 0], ['Appearance', 0], ['Sort By', 0], 'Edit Scopes…', '-', 'Speed Search', '-',
	'Group Tabs', ['View Mode', 0], moveTo, resize, '-', 'Remove from Sidebar', '-'];
const databaseTail: ToolWindowMenuRow[] = ['Speed Search', '-', ['View Mode', 0], moveTo, resize, '-', 'Remove from Sidebar', '-'];
export const toolWindowMenus: Record<'java' | 'database', Record<ToolWindowMenuPlace, ToolWindowMenuRow[]>> = {
	java: {
		stripe: ['Hide', '-', moveTo, '-', 'Show Tool Window Names'],
		header: ['Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab', 'Select Previous Tab', 'Show List of Views', '-',
			...projectOptions, 'Hide', '-', 'Help'],
		options: [...projectOptions, 'Help'],
	},
	database: {
		stripe: ['Unpin', '-', moveTo],
		header: [...databaseTail, 'Hide', '-', 'Help'],
		options: ['Autoscroll from Editor', '-', 'Show Query Console Toolbar', '-', ...databaseTail, 'Help'],
	},
};
// Only the recorded tool windows follow the recorded header and Options menus. Every IntelliJ IDEA bar button has the
// same menu; in DataGrip the recorded button is a tool window pinned to the main toolbar.
export function toolWindowMenuFor(mode: 'java' | 'database', place: ToolWindowMenuPlace, label: string, pinned: boolean):
	ToolWindowMenuRow[] | undefined {
	const recorded = mode === 'java' ? place === 'stripe' || label === 'Project' : place === 'stripe' ? pinned : label === 'Database Explorer';
	return recorded ? toolWindowMenus[mode][place] : undefined;
}
// Rocketbrain rows whose action a recorded row uses under another title.
const toolWindowMenuAliases: Record<string, string> = {
	'Left Top': 'Left', 'Left Bottom': 'Left', 'Bottom Left': 'Bottom', 'Bottom Right': 'Bottom',
	'Right Bottom': 'Right', 'Right Top': 'Right', 'Edit Scopes…': 'Edit Scopes',
};
// Recorded rows that Rocketbrain menus do not build themselves, and the command each one runs.
const toolWindowMenuCommands: Record<string, string> = {
	'Select Next Tab': 'rocketbrain.project.nextView', 'Select Previous Tab': 'rocketbrain.project.previousView',
	'Show List of Views': 'rocketbrain.desktop.showProjectViewList', 'Show Tool Window Names': 'rocketbrain.desktop.toggleToolWindowNames',
};
// Maximize Tool Window has a Code OSS action for the bottom and right parts only.
const maximizeCommands: Record<string, string> = {
	'workbench.parts.panel': 'workbench.action.toggleMaximizedPanel',
	'workbench.parts.auxiliarybar': 'workbench.action.toggleMaximizedAuxiliaryBar',
};
// Shortcuts the header and Options menus show. The tool window bar button menu shows none.
const toolWindowMenuKeys: Record<string, string> = {
	'Select Next Tab': 'Alt+Right', 'Select Previous Tab': 'Alt+Left', 'Show List of Views': 'Alt+Down', 'Speed Search': 'Ctrl+F',
	'Stretch to Left': 'Ctrl+Alt+Shift+Left', 'Stretch to Right': 'Ctrl+Alt+Shift+Right', 'Stretch to Top': 'Ctrl+Alt+Shift+Up',
	'Stretch to Bottom': 'Ctrl+Alt+Shift+Down', 'Maximize Tool Window': "Ctrl+Shift+'", Hide: 'Shift+Escape',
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
interface RowContext { top?: HTMLElement; here?: string; part?: string; run?: (command: string) => void; keyed?: boolean; keep?: boolean }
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
	for (const recorded of list) {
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
		const command = title === 'Maximize Tool Window' ? maximizeCommands[context.part ?? ''] : toolWindowMenuCommands[title];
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
			proxy.disabled = original.disabled || title === context.here;
			proxy.addEventListener('click', () => original.click());
			entry = proxy;
		} else if (command && context.run && typeof recorded === 'string') {
			const run = context.run;
			const names = command === toolWindowMenuCommands['Show Tool Window Names'];
			const action = item(title, names ? 'menuitemcheckbox' : 'menuitem');
			if (names) action.setAttribute('aria-checked', String(!!document.querySelector?.('.rb-show-tool-window-names')));
			action.addEventListener('click', () => run(command));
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
	run?: (command: string) => void): void {
	if (!rows) return;
	const document = menu.ownerDocument;
	const box = part ? document.getElementById?.(part)?.getBoundingClientRect() : undefined;
	// The original disables the place the tool window is at.
	const here = !box ? undefined : part!.includes('panel') ? 'Bottom Left'
		: box.left + box.width / 2 < (document.defaultView?.innerWidth ?? 0) / 2 ? 'Left Top' : 'Right Top';
	const keyed = !Object.values(toolWindowMenus).some(menus => menus.stripe === rows);
	placeRows(menu, rows, { top: menu, here, part, run, keyed });
}
// Put the rows of a filled submenu in the recorded order; see arrangeToolWindowMenu. The record shows the Project view,
// and rows other views add stay.
export function arrangeToolWindowRows(submenu: HTMLElement, rows: ToolWindowMenuRow[]): void {
	placeRows(submenu, rows, { keep: true });
}
// Focus the first row that can be used; a recorded menu may start with disabled rows.
export function focusToolWindowMenu(menu: HTMLElement): void {
	toolWindowMenuItems(menu)[0]?.focus();
}
// END ROCKETBRAIN TOOL WINDOW LAYOUTS
