import { CancellationTokenSource } from '../../base/common/cancellation.js';
import { DisposableStore } from '../../base/common/lifecycle.js';
import { isWindows } from '../../base/common/platform.js';
import { URI } from '../../base/common/uri.js';
import { ICodeEditor } from '../../editor/browser/editorBrowser.js';
import { DiffEditorWidget } from '../../editor/browser/widget/diffEditor/diffEditorWidget.js';
import { EditorOption } from '../../editor/common/config/editorOptions.js';
import { MenuId, MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../platform/instantiation/common/instantiation.js';
import { IListService } from '../../platform/list/browser/listService.js';
import { INotificationService } from '../../platform/notification/common/notification.js';
import { Extensions as QuickAccessExtensions, IQuickAccessRegistry } from '../../platform/quickinput/common/quickAccess.js';
import { IQuickInputService, IQuickPickItem } from '../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { IWorkspaceContextService } from '../../platform/workspace/common/workspace.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import { EditorsOrder } from '../common/editor.js';
import { EditorInput } from '../common/editor/editorInput.js';
import { IViewDescriptorService, ViewContainerLocation } from '../common/views.js';
import { IExplorerService } from '../contrib/files/browser/files.js';
import { IClipboardService } from '../../platform/clipboard/common/clipboardService.js';
import { ISCMResource } from '../contrib/scm/common/scm.js';
import { IEditorGroupsService } from '../services/editor/common/editorGroupsService.js';
import { IEditorService } from '../services/editor/common/editorService.js';
import { IExtensionService } from '../services/extensions/common/extensions.js';
import { IWorkbenchLayoutService, Parts, Position } from '../services/layout/browser/layoutService.js';
import { IViewsService } from '../services/views/common/viewsService.js';
import { IWorkingCopyHistoryEntry, IWorkingCopyHistoryService } from '../services/workingCopy/common/workingCopyHistory.js';

const workingCopyHistory = (accessor: ServicesAccessor) => accessor.get(IWorkingCopyHistoryService);

// BEGIN ROCKETBRAIN WORKBENCH
type WorkspaceMode = 'java' | 'database';
type ToolWindowPart = Parts.SIDEBAR_PART | Parts.AUXILIARYBAR_PART | Parts.PANEL_PART;
type StretchDirection = 'left' | 'right' | 'up' | 'down';

interface WorkbenchAction {
	label: string;
	icon: string;
	command?: string;
	enabled?: () => boolean;
	run?: () => void | Promise<unknown>;
	button?: HTMLButtonElement;
	primary?: boolean;
	compact?: boolean;
	pressed?: () => boolean;
	open?: () => Promise<void>;
}

const shellStyles = ''; // ROCKETBRAIN WORKBENCH CSS
const modeKey = 'rocketbrain.workspaceMode';
const projectContainer = 'workbench.view.extension.rocketbrain';
const filesContainer = 'workbench.view.explorer';
const debugContainer = 'workbench.view.debug';
const resultsContainer = 'workbench.view.extension.rocketbrain-query-panel';
const sourceControlContainer = 'workbench.view.scm';
const toolWindowParts = [Parts.SIDEBAR_PART, Parts.AUXILIARYBAR_PART, Parts.PANEL_PART] as const;
const toolWindowLocations = {
	[Parts.SIDEBAR_PART]: ViewContainerLocation.Sidebar,
	[Parts.AUXILIARYBAR_PART]: ViewContainerLocation.AuxiliaryBar,
	[Parts.PANEL_PART]: ViewContainerLocation.Panel,
};
const stateKeys = new Set([
	modeKey, 'isWorkspaceTrusted', 'workspaceFolderCount', 'inDebugMode',
	'rocketbrain.sqlToolbarRunnable', 'rocketbrain.sqlToolbarPendingTransaction',
]);

// Desktop exposes project, editor and database tools. Keep Code OSS engines available
// to their callers while dropping product-specific commands from native user routes.
const desktopExcludedCommands = new Set([
	'workbench.action.showcommands', 'workbench.action.openview', 'workbench.action.quickopenview',
	'workbench.view.extensions', 'workbench.extensions.installwasm',
	'workbench.action.openaccountsmenu', 'workbench.action.manageaccountpreferences',
	'workbench.action.managetrustedextensionsforaccount', 'workbench.action.configuretrustedextensionauthaccess',
	'workbench.action.configurelayout', 'workbench.action.customizelayout', 'workbench.action.togglecommandcenter',
	'workbench.action.openwalkthrough', 'workbench.action.showwelcomepage', 'workbench.action.openwelcomepage',
	'workbench.action.showreleasenotes', 'workbench.action.openreleasenotes',
	'workbench.action.keybindingsreference', 'workbench.action.openvideotutorialsurl',
	'workbench.action.opentipsandtricksurl', 'workbench.action.opendocumentationurl',
	'workbench.action.opennewslettersignupurl', 'workbench.action.openyoutubeurl', 'workbench.action.askvscode',
	'workbench.action.openrequestfeatureurl', 'workbench.action.openissuereporter',
	'workbench.action.toggledevtools', 'workbench.action.openprocessexplorer',
	'workbench.action.openagentwindow', 'workbench.action.openagentswindow',
]);
const desktopExcludedCommandPrefixes = [
	'extensions.', 'workbench.extensions.', 'workbench.action.extensions.',
	'chat.', 'inlinechat.', 'terminalchat.', 'workbench.action.chat.', 'workbench.action.inlinechat.',
	'workbench.action.edits.', 'workbench.view.chat', 'workbench.panel.chat', 'workbench.views.chat',
	'github.copilot.', 'copilot.', 'workbench.action.copilot',
	'workbench.action.agentsessions.', 'workbench.action.agenthost.', 'workbench.action.agents.',
	'workbench.action.remote.', 'workbench.action.remotetunnel', 'workbench.action.remoteexplorer.',
	'workbench.view.remote', 'workbench.panel.remote', '~remote.',
	'workbench.remote.', 'workbench.remotetunnel.', 'remote-explorer.', 'remote-tunnels.', 'remote-ssh.',
	'workbench.action.ports.', 'tunnel.', 'workbench.action.tunnel',
	'workbench.userdatasync.', 'workbench.action.sync', 'workbench.action.settingssync.',
	'workbench.action.profiles.', 'workbench.profiles.', 'workbench.action.accounts.',
	'mcp.', 'mcpserver.', 'workbench.mcp.', 'workbench.action.mcp.', 'workbench.views.mcp.',
	'welcome.', 'workbench.action.welcomepage.',
	'simplebrowser.', 'workbench.action.browser.',
];
const desktopExcludedSubmenus = new Set([
	'MenubarHomeMenu', 'MenubarShare', 'ExplorerContextShare', 'OpenEditorsContextShare',
	'EditorContextShare', 'EditorTitleContextShare', 'SCMResourceContextShare', 'SCMResourceFolderContextShare',
	'LayoutControlMenu', 'LayoutControlMenuSubmenu', 'ActivityBarPositionMenu',
]);

function desktopCommandAvailable(id: string): boolean {
	const command = id.toLowerCase();
	return !desktopExcludedCommands.has(command) && !desktopExcludedCommandPrefixes.some(prefix => command.startsWith(prefix));
}

// Native workbench commands can run before the restored window contribution.
// Filter at registry lookup so startup calls, listings and late registrations agree.
const nativeCommand = CommandsRegistry.getCommand.bind(CommandsRegistry);
CommandsRegistry.getCommand = id => desktopCommandAvailable(id) ? nativeCommand(id) : undefined;

const nativeMenuItems = MenuRegistry.getMenuItems.bind(MenuRegistry);
MenuRegistry.getMenuItems = menu => nativeMenuItems(menu)
	.filter(item => 'submenu' in item ? !desktopExcludedSubmenus.has(item.submenu.id) : desktopCommandAvailable(item.command.id))
	.map(item => 'command' in item && item.alt && !desktopCommandAvailable(item.alt.id) ? { ...item, alt: undefined } : item);

// File quick search remains available, including ordinary editor navigation providers.
// Resolve the typed prefix itself so a prefix entered into the file picker cannot
// restore disabled native command, view, marketplace or MCP access.
const desktopExcludedQuickAccess = new Set(['>', 'view ', 'ext ', 'ext install ', 'mcpr ', '?']);
const quickAccess = Registry.as<IQuickAccessRegistry>(QuickAccessExtensions.Quickaccess);
const nativeQuickAccess = quickAccess.getQuickAccessProvider.bind(quickAccess);
const nativeQuickAccessList = quickAccess.getQuickAccessProviders.bind(quickAccess);
quickAccess.getQuickAccessProvider = (value, context) => {
	const provider = nativeQuickAccess(value, context);
	return provider && desktopExcludedQuickAccess.has(provider.prefix) ? nativeQuickAccess('', context) : provider;
};
quickAccess.getQuickAccessProviders = context => nativeQuickAccessList(context)
	.filter(provider => !desktopExcludedQuickAccess.has(provider.prefix));

CommandsRegistry.registerCommand('rocketbrain.desktop.moveSelectedFile', accessor => {
	const selection = accessor.get(IExplorerService).getContext(true, true);
	if (selection.length !== 1) {
		return;
	}
	const file = selection[0];
	if (!file.isDirectory && file.resource.scheme === 'file') {
		return accessor.get(ICommandService).executeCommand('rocketbrain.sql.moveFile', file.resource);
	}
});

CommandsRegistry.registerCommand('rocketbrain.desktop.focusFilesTool', accessor => {
	return accessor.get(IViewsService).openViewContainer(filesContainer, true);
});

CommandsRegistry.registerCommand('rocketbrain.desktop.copyEditorSelection', async (accessor, cut: boolean) => {
	const control = accessor.get(IEditorService).activeTextEditorControl;
	const editor = control instanceof DiffEditorWidget
		? [control.getOriginalEditor(), control.getModifiedEditor()].find(part => part.hasTextFocus())
		: control as ICodeEditor | undefined;
	const commands = accessor.get(ICommandService);
	const viewModel = editor?._getViewModel?.();
	const selections = editor?.getSelections?.();
	let text: string | undefined;
	if (viewModel && selections && !(cut === true && editor?.getOption(EditorOption.readOnly))) {
		const { sourceText } = viewModel.getPlainTextToCopy(selections, viewModel.getEditorOption(EditorOption.emptySelectionClipboard), isWindows);
		text = Array.isArray(sourceText) ? sourceText.join(viewModel.model.getEOL()) : sourceText;
	}
	await commands.executeCommand(cut === true ? 'editor.action.clipboardCutAction' : 'editor.action.clipboardCopyAction');
	return text;
});

CommandsRegistry.registerCommand('rocketbrain.desktop.copyActiveFilePath', async accessor => {
	const resource = accessor.get(IEditorService).activeEditor?.resource;
	if (resource?.scheme !== 'file') {
		return;
	}
	const commands = accessor.get(ICommandService);
	await accessor.get(IClipboardService).writeText(resource.fsPath);
	await commands.executeCommand('rocketbrain.editor.rememberClipboardText', resource.fsPath);
});

CommandsRegistry.registerCommand('rocketbrain.desktop.copySelectedFilePath', async accessor => {
	const resources = accessor.get(IExplorerService).getContext(true, true)
		.map(item => item.resource).filter(resource => resource.scheme === 'file');
	if (!resources.length) {
		return;
	}
	const commands = accessor.get(ICommandService);
	const text = resources.map(resource => resource.fsPath).join('\n');
	await accessor.get(IClipboardService).writeText(text);
	await commands.executeCommand('rocketbrain.editor.rememberClipboardText', text);
});

CommandsRegistry.registerCommand('rocketbrain.desktop.copySelectedFileReference', accessor => {
	const control = accessor.get(IEditorService).activeTextEditorControl as ICodeEditor | undefined;
	const resource = control?.getModel?.()?.uri.toString();
	const line = control?.getPosition?.()?.lineNumber;
	const selected = accessor.get(IExplorerService).getContext(true, true)
		.map(item => ({ resource: item.resource, isDirectory: item.isDirectory,
			...(line && resource === item.resource.toString() ? { line: line - 1 } : {}) }));
	return accessor.get(ICommandService).executeCommand('rocketbrain.sql.copyFileReferences', selected);
});

MenuRegistry.appendMenuItems([
	{ id: MenuId.MenubarFileMenu, item: { group: '5_autosave', order: 5, command: { id: 'rocketbrain.java.setup', title: 'Java Setup…' } } },
	{ id: MenuId.MenubarHelpMenu, item: { group: '6_updates', order: 1, command: { id: 'rocketbrain.desktop.checkForUpdates', title: 'Check for Rocketbrain Updates…' } } }
]);

class RocketbrainWorkbench {
	private readonly disposables = new DisposableStore();
	private readonly root: HTMLElement;
	private readonly titleBar: HTMLElement | undefined;
	private readonly commonActions: WorkbenchAction[];
	private readonly javaActions: WorkbenchAction[];
	private readonly databaseActions: WorkbenchAction[];
	private readonly javaMode: HTMLButtonElement;
	private readonly databaseMode: HTMLButtonElement;
	private readonly javaTools: HTMLElement;
	private readonly databaseTools: HTMLElement;
	private readonly javaToolActions: WorkbenchAction[];
	private readonly databaseToolActions: WorkbenchAction[];
	private readonly toolActions: WorkbenchAction[];
	private readonly javaNavigation: HTMLElement;
	private readonly databaseNavigation: HTMLElement;
	private readonly lastTools = new Map<WorkspaceMode, string>();
	private appliedMode: WorkspaceMode | undefined;
	private restoreStructure = false;
	private hiddenToolWindows: { parts: ToolWindowPart[]; maximizedAuxiliaryBar: boolean } | undefined;
	private pending = Promise.resolve();
	private disposed = false;

	constructor(
		@IWorkbenchLayoutService private readonly layout: IWorkbenchLayoutService,
		@ICommandService private readonly commands: ICommandService,
		@IContextKeyService private readonly context: IContextKeyService,
		@IViewDescriptorService private readonly descriptors: IViewDescriptorService,
		@IViewsService private readonly views: IViewsService,
		@IExtensionService private readonly extensions: IExtensionService,
		@INotificationService private readonly notifications: INotificationService,
		@IQuickInputService private readonly quickInput: IQuickInputService,
		@IEditorService private readonly editors: IEditorService,
		@IEditorGroupsService private readonly editorGroups: IEditorGroupsService,
		@IWorkspaceContextService private readonly workspace: IWorkspaceContextService,
		@IListService private readonly lists: IListService,
	) {
		this.root = layout.mainContainer;
		const window = this.root.ownerDocument.defaultView!;
		this.titleBar = layout.getContainer(window, Parts.TITLEBAR_PART)?.querySelector<HTMLElement>('.titlebar-container') ?? undefined;
		const activityBar = layout.getContainer(window, Parts.ACTIVITYBAR_PART);

		const trusted = () => this.context.getContextKeyValue('isWorkspaceTrusted') === true;
		const project = () => trusted() && Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
		const activeDebug = () => this.context.getContextKeyValue('inDebugMode') === true;
		const transaction = () => trusted() && this.context.getContextKeyValue('rocketbrain.sqlToolbarPendingTransaction') === true;

		this.javaActions = [
			{ label: 'Build', icon: 'tools', command: 'rocketbrain.java.workbench.build', enabled: project },
			{ label: 'Run Java', icon: 'play', run: () => this.launchJava(false), enabled: project, primary: true },
			{ label: 'Debug Java', icon: 'debug-alt', run: () => this.launchJava(true), enabled: project },
			{ label: 'Stop', icon: 'debug-stop', command: 'rocketbrain.java.workbench.stop', enabled: activeDebug, compact: true },
			{ label: 'Test', icon: 'beaker', command: 'rocketbrain.java.testing.discover', enabled: project },
			{ label: 'Java Setup', icon: 'gear', command: 'rocketbrain.java.setup' },
		];

		this.databaseActions = [
			{ label: 'New Connection', icon: 'plug', command: 'rocketbrain.connections.add', enabled: trusted },
			{ label: 'Open SQL Console', icon: 'terminal', command: 'rocketbrain.openConsole' },
			{ label: 'Run SQL', icon: 'play', command: 'rocketbrain.runQuery', enabled: () => trusted() && this.context.getContextKeyValue('rocketbrain.sqlToolbarRunnable') === true, primary: true },
			{ label: 'Commit', icon: 'check', command: 'rocketbrain.commit', enabled: transaction, compact: true },
			{ label: 'Rollback', icon: 'discard', command: 'rocketbrain.rollback', enabled: transaction, compact: true },
		];

		this.commonActions = [
			{ label: 'Find File', icon: 'search', command: 'workbench.action.quickOpen', compact: true },
			{ label: 'Settings', icon: 'settings-gear', command: 'workbench.action.openSettings', compact: true },
			{ label: 'Check for Updates', icon: 'cloud-download', command: 'rocketbrain.desktop.checkForUpdates', compact: true },
		];

		const header = this.element('div', 'rb-workbench-header');
		const modes = this.group('Workspace mode', 'rb-workbench-modes');
		this.javaMode = this.button({ label: 'Java Mode', icon: 'symbol-class', run: () => this.switchMode('java') });
		this.databaseMode = this.button({ label: 'Database Mode', icon: 'database', run: () => this.switchMode('database') });
		for (const [button, label] of [[this.javaMode, 'Java'], [this.databaseMode, 'Database']] as const) {
			button.lastElementChild!.textContent = label;
			modes.append(button);
		}

		this.javaNavigation = this.group('Java actions', 'rb-workbench-actions');
		this.javaNavigation.append(...this.javaActions.map(action => this.button(action)));
		this.databaseNavigation = this.group('Database actions', 'rb-workbench-actions');
		this.databaseNavigation.append(...this.databaseActions.map(action => this.button(action)));
		const utilities = this.group('Workspace utilities', 'rb-workbench-utilities');
		utilities.append(...this.commonActions.map(action => this.button(action)));
		header.append(modes, this.javaNavigation, this.databaseNavigation, utilities);

		const rail = this.element('nav', 'rb-workbench-tool-rail');
		rail.setAttribute('aria-label', 'Tool windows');
		this.javaToolActions = [
			this.toolWindow('Project', 'files', projectContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Bookmarks', 'bookmark', 'rocketbrain.bookmarks.view', Parts.SIDEBAR_PART),
			this.toolWindow('Structure', 'symbol-method', 'outline', Parts.AUXILIARYBAR_PART),
			this.toolWindow('Version Control', 'source-control', sourceControlContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Output', 'output', 'workbench.panel.output', Parts.PANEL_PART),
			this.toolWindow('Run', 'play', 'rocketbrain.java.runTool', Parts.PANEL_PART),
			this.toolWindow('Debug', 'debug-alt', debugContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Problems', 'warning', 'workbench.panel.markers.view', Parts.PANEL_PART),
			this.toolWindow('Services', 'server', 'rocketbrain.java.servicesTool', Parts.PANEL_PART),
			this.toolWindow('Terminal', 'terminal', 'terminal', Parts.PANEL_PART),
		];
		this.databaseToolActions = [
			this.toolWindow('Database Explorer', 'database', projectContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Database Output', 'output', resultsContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Files', 'folder', filesContainer, Parts.AUXILIARYBAR_PART, 'container'),
			this.toolWindow('Agent Sessions', 'comment-discussion', 'rocketbrain.agentSessions.view', Parts.PANEL_PART),
		];
		this.toolActions = [...this.javaToolActions, ...this.databaseToolActions];
		this.javaTools = this.group('Java tool windows', 'rb-workbench-tool-group');
		this.javaTools.append(...this.javaToolActions.map(action => this.button(action)));
		this.databaseTools = this.group('Database tool windows', 'rb-workbench-tool-group');
		this.databaseTools.append(...this.databaseToolActions.map(action => this.button(action)));
		rail.append(this.javaTools, this.databaseTools,
			this.button({ label: 'More Tools', icon: 'ellipsis', run: () => this.openMoreTools(), compact: true }));

		const style = this.element('style', 'rb-workbench-style');
		style.textContent = shellStyles;
		this.root.append(style);
		this.titleBar?.append(header);
		activityBar?.append(rail);
		this.root.classList.toggle('rb-workbench', this.titleBar !== undefined);
		this.disposables.add({ dispose: () => {
			this.disposed = true;
			this.root.classList.remove('rb-workbench');
			for (const element of [style, header, rail]) {
				element.remove();
			}
		} });

		this.updateActions();
		this.updateToolButtons();
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.toggleToolWindows', () => this.toggleToolWindows()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.switchEditorOrTool', () => this.switchEditorOrTool()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.recentChanges', accessor => this.recentChanges(workingCopyHistory(accessor))));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.focusLastTool', () => this.focusLastTool()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.stretchTool', (_, direction: StretchDirection) => this.stretchTool(direction)));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.compareOptions', () => this.compareOptions()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.acceptRightDiff', () => this.acceptRightDiff()));
		this.disposables.add(CommandsRegistry.registerCommand('rocketbrain.desktop.showSelectedChange', () => this.showSelectedChange()));
		const recordToolFocus = () => this.recordToolFocus();
		this.root.addEventListener('focusin', recordToolFocus);
		this.disposables.add({ dispose: () => this.root.removeEventListener('focusin', recordToolFocus) });
		this.disposables.add(this.views.onDidChangeViewVisibility(() => this.updateToolButtons()));
		this.disposables.add(this.views.onDidChangeViewContainerVisibility(() => this.updateToolButtons()));
		this.disposables.add(this.layout.onDidChangePartVisibility(({ partId, visible }) => {
			if (visible && toolWindowParts.some(part => part === partId)) {
				this.hiddenToolWindows = undefined;
			}
			this.updateToolButtons();
		}));
		this.disposables.add(this.context.onDidChangeContext(event => {
			if (event.affectsSome(stateKeys)) {
				this.updateActions();
				this.scheduleLayout();
			}
		}));
		this.scheduleLayout();
	}

	private element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
		const element = this.root.ownerDocument.createElement(tag);
		element.className = className;
		return element;
	}

	private group(label: string, className: string): HTMLDivElement {
		const group = this.element('div', className);
		group.setAttribute('role', 'group');
		group.setAttribute('aria-label', label);
		return group;
	}

	private button(action: WorkbenchAction): HTMLButtonElement {
		const button = this.element('button', 'rb-workbench-button');
		const icon = this.element('span', 'codicon codicon-' + action.icon);
		const text = this.element('span', 'rb-workbench-label');
		icon.setAttribute('aria-hidden', 'true');
		text.textContent = action.label;
		button.type = 'button';
		button.title = action.label;
		button.setAttribute('aria-label', action.label);
		button.classList.toggle('rb-workbench-primary', action.primary === true);
		button.classList.toggle('rb-workbench-compact', action.compact === true);
		button.disabled = action.enabled?.() === false;
		button.append(icon, text);
		const click = () => {
			void Promise.resolve().then(() => action.command ?
				this.commands.executeCommand(action.command) : action.run?.()).catch(error => this.notifications.error(error));
		};
		button.addEventListener('click', click);
		this.disposables.add({ dispose: () => button.removeEventListener('click', click) });
		action.button = button;
		return button;
	}

	private currentMode(): WorkspaceMode {
		return this.context.getContextKeyValue(modeKey) === 'datagrip' ? 'database' : 'java';
	}

	private updateActions(): void {
		const database = this.currentMode() === 'database';
		this.root.dataset.rocketbrainMode = database ? 'database' : 'java';
		this.javaMode.setAttribute('aria-pressed', String(!database));
		this.databaseMode.setAttribute('aria-pressed', String(database));
		for (const element of [this.javaNavigation, this.javaTools]) {
			element.hidden = database;
		}
		for (const element of [this.databaseNavigation, this.databaseTools]) {
			element.hidden = !database;
		}
		for (const action of [...this.commonActions, ...this.javaActions, ...this.databaseActions]) {
			action.button!.disabled = action.enabled?.() === false;
		}
	}

	private async switchMode(mode: WorkspaceMode): Promise<void> {
		await this.commands.executeCommand(mode === 'database' ? 'rocketbrain.mode.datagrip' : 'rocketbrain.mode.intellij');
		this.scheduleLayout();
	}

	private scheduleLayout(): void {
		this.pending = this.pending.then(async () => {
			await this.extensions.whenInstalledExtensionsRegistered();
			const mode = this.currentMode();
			if (this.disposed || this.appliedMode === mode) {
				return;
			}
			this.restoreToolWindows(false);
			await this.arrange(mode);
			this.appliedMode = mode;
		}).catch(error => this.notifications.error(error));
	}

	private toggleToolWindows(): Promise<void> {
		this.pending = this.pending.then(() => {
			if (this.disposed) {
				return;
			}
			if (this.hiddenToolWindows) {
				this.restoreToolWindows(true);
				return;
			}
			const maximizedAuxiliaryBar = this.layout.isAuxiliaryBarMaximized();
			if (maximizedAuxiliaryBar) {
				this.layout.toggleMaximizedAuxiliaryBar();
			}
			const parts = toolWindowParts.filter(part => this.layout.isVisible(part));
			if (!parts.length) {
				return;
			}
			// Close the panel before a side bar can transfer focus back to its tool.
			for (const part of [...parts].reverse()) {
				this.layout.setPartHidden(true, part);
			}
			this.hiddenToolWindows = { parts, maximizedAuxiliaryBar };
			this.layout.focusPart(Parts.EDITOR_PART, this.root.ownerDocument.defaultView!);
		}).catch(error => this.notifications.error(error));
		return this.pending;
	}

	private restoreToolWindows(restoreMaximized: boolean): void {
		const previous = this.hiddenToolWindows;
		if (!previous) {
			return;
		}
		this.hiddenToolWindows = undefined;
		// The native layout restores the last active view container for each part.
		for (const part of previous.parts) {
			this.layout.setPartHidden(false, part);
		}
		if (restoreMaximized && previous.maximizedAuxiliaryBar) {
			this.layout.toggleMaximizedAuxiliaryBar();
		}
	}

	private moveContainer(id: string, location: ViewContainerLocation): void {
		const container = this.descriptors.getViewContainerById(id);
		if (container && this.descriptors.getViewContainerLocation(container) !== location) {
			this.descriptors.moveViewContainerToLocation(container, location, undefined, 'rocketbrain-workbench');
		}
	}

	private async arrange(mode: WorkspaceMode): Promise<void> {
		const database = mode === 'database';
		const auxiliaryContainer = this.views.getVisibleViewContainer(ViewContainerLocation.AuxiliaryBar);
		const panelContainer = this.views.getVisibleViewContainer(ViewContainerLocation.Panel);
		const auxiliaryUnavailable = auxiliaryContainer && !desktopCommandAvailable(auxiliaryContainer.id);
		const panelUnavailable = panelContainer && !desktopCommandAvailable(panelContainer.id);
		const auxiliaryBarVisible = this.layout.isVisible(Parts.AUXILIARYBAR_PART);
		const outlineLocation = this.descriptors.getViewLocationById('outline');
		const structureVisible = auxiliaryBarVisible && outlineLocation === ViewContainerLocation.AuxiliaryBar && this.views.isViewVisible('outline');
		const restoredEmptyStructure = !this.appliedMode && structureVisible && !this.context.getContextKeyValue('workspaceFolderCount');
		const files = this.descriptors.getViewContainerById(filesContainer);
		const filesVisible = auxiliaryBarVisible && files && this.descriptors.getViewContainerLocation(files) === ViewContainerLocation.AuxiliaryBar && this.views.isViewContainerVisible(filesContainer);
		if (database && this.appliedMode === 'java') {
			this.restoreStructure = structureVisible;
		}

		if (!this.layout.isVisible(Parts.ACTIVITYBAR_PART)) {
			this.layout.setPartHidden(false, Parts.ACTIVITYBAR_PART);
		}
		if (database || this.layout.isVisible(Parts.PANEL_PART)) {
			this.dockPanelAtBottom();
		}
		this.moveContainer(projectContainer, ViewContainerLocation.Sidebar);
		this.moveContainer(filesContainer, database ? ViewContainerLocation.AuxiliaryBar : ViewContainerLocation.Sidebar);
		this.moveContainer(debugContainer, ViewContainerLocation.Panel);
		this.moveContainer(resultsContainer, ViewContainerLocation.Panel);

		const currentOutline = this.descriptors.getViewDescriptorById('outline');
		if (currentOutline && outlineLocation !== ViewContainerLocation.AuxiliaryBar) {
			this.descriptors.moveViewToLocation(currentOutline, ViewContainerLocation.AuxiliaryBar, 'rocketbrain-workbench');
		}

		await this.views.openViewContainer(projectContainer);
		if (database) {
			await this.views.openViewContainer(filesContainer);
			await this.views.openViewContainer(resultsContainer);
		} else {
			if (panelUnavailable || this.views.isViewContainerVisible(resultsContainer)) {
				this.layout.setPartHidden(true, Parts.PANEL_PART);
			}
			if (this.restoreStructure) {
				await this.views.openView('outline');
			} else if (auxiliaryUnavailable || filesVisible || restoredEmptyStructure) {
				this.layout.setPartHidden(true, Parts.AUXILIARYBAR_PART);
			}
		}
	}

	private dockPanelAtBottom(): void {
		if (this.layout.getPanelPosition() !== Position.BOTTOM) {
			this.layout.setPanelPosition(Position.BOTTOM);
		}
	}

	private async openMoreTools(): Promise<void> {
		const mode = this.currentMode();
		const actions = mode === 'java' ? this.javaToolActions : this.databaseToolActions;
		const selected = await this.quickInput.pick(actions.map(action => ({ label: action.label, action })), {
			placeHolder: 'Select a tool window',
		});
		if (!this.disposed && mode === this.currentMode()) {
			await selected?.action.open?.();
		}
	}

	private switchEditorOrTool(): void {
		type Choice = IQuickPickItem & { open: () => unknown };
		const mode = this.currentMode();
		const editorChoices: Choice[] = this.editors.getEditors(EditorsOrder.MOST_RECENTLY_ACTIVE).map(({ editor, groupId }) => ({
			label: editor.getName(),
			description: editor.getDescription(),
			open: () => {
				const group = this.editorGroups.getGroup(groupId);
				if (group?.contains(editor) && !editor.isDisposed()) {
					return this.editors.openEditor(editor, { revealIfOpened: true }, group);
				}
			}
		}));
		const tools = mode === 'java' ? this.javaToolActions : this.databaseToolActions;
		const toolChoices: Choice[] = tools.map(tool => ({ label: tool.label, open: () => tool.open?.() }));
		const choices = [...editorChoices, ...toolChoices];
		const picker = this.quickInput.createQuickPick<Choice>({ useSeparators: true });
		picker.title = 'Switch Editor or Tool Window';
		picker.placeholder = 'Select an open editor or tool window';
		picker.matchOnDescription = true;
		picker.items = [
			...(editorChoices.length ? [{ type: 'separator' as const, label: 'Open Editors' }, ...editorChoices] : []),
			{ type: 'separator', label: 'Tool Windows' }, ...toolChoices
		];
		const initial = !this.focusedToolPart() && editorChoices.length > 1 ? editorChoices[1] : choices[0];
		if (initial) {
			picker.activeItems = [initial];
		}
		const window = this.root.ownerDocument.defaultView!;
		const lifetime = new DisposableStore();
		const accept = () => {
			const picked = picker.selectedItems[0] ?? picker.activeItems[0];
			picker.hide();
			if (picked && !this.disposed && this.currentMode() === mode) {
				void Promise.resolve().then(() => picked.open()).catch(error => this.notifications.error(error));
			}
		};
		const advance = (event: KeyboardEvent) => {
			if (event.key !== 'Tab' || !event.ctrlKey || event.altKey || event.metaKey) {
				return;
			}
			event.preventDefault();
			event.stopImmediatePropagation();
			// While filtering, the native picker owns movement among visible matches.
			if (picker.value || !choices.length) {
				return;
			}
			const current = choices.indexOf(picker.activeItems[0]);
			picker.activeItems = [choices[(current + choices.length + (event.shiftKey ? -1 : 1)) % choices.length]];
		};
		const release = (event: KeyboardEvent) => {
			if (event.key === 'Control' && !event.ctrlKey) {
				accept();
			}
		};
		const dismiss = () => picker.hide();
		window.addEventListener('keydown', advance, true);
		window.addEventListener('keyup', release, true);
		window.addEventListener('blur', dismiss, false);
		lifetime.add({ dispose: () => {
			window.removeEventListener('keydown', advance, true);
			window.removeEventListener('keyup', release, true);
			window.removeEventListener('blur', dismiss, false);
			picker.dispose();
		} });
		lifetime.add(picker.onDidAccept(accept));
		lifetime.add(picker.onDidHide(() => this.disposables.delete(lifetime)));
		this.disposables.add(lifetime);
		picker.show();
	}

	private async recentChanges(history: IWorkingCopyHistoryService): Promise<void> {
		type WorkingTreeChange = { id: string; label: string; detail: string };
		type Choice = IQuickPickItem & ({ entry: IWorkingCopyHistoryEntry } | { editor: EditorInput; resource: URI } | { externalId: string });
		const picker = this.quickInput.createQuickPick<Choice>();
		const lifetime = new DisposableStore();
		const cancellation = lifetime.add(new CancellationTokenSource());
		const token = cancellation.token;
		const workspaceOpen = Number(this.context.getContextKeyValue('workspaceFolderCount')) > 0;
		const activeResource = this.editors.activeEditor?.resource?.toString();
		const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
		picker.title = 'Recent Changes';
		const inScope = (resource: URI) => workspaceOpen ? this.workspace.isInsideWorkspace(resource) : resource.toString() === activeResource;
		const dirty = new Map<string, Choice>();
		for (const { editor } of this.editors.getEditors(EditorsOrder.MOST_RECENTLY_ACTIVE)) {
			const resource = editor.resource;
			if (dirty.size >= 250) {
				break;
			}
			if (resource?.scheme === 'file' && editor.isDirty() && inScope(resource) && !dirty.has(resource.toString())) {
				dirty.set(resource.toString(), { label: editor.getName(), description: 'Unsaved', detail: resource.path, editor, resource });
			}
		}
		picker.items = [...dirty.values()];
		picker.placeholder = 'Loading recent changes';
		picker.busy = true;
		picker.matchOnDescription = true;
		lifetime.add(picker.onDidAccept(() => {
			const choice = picker.selectedItems[0];
			picker.hide();
			if (choice && 'entry' in choice) {
				const { entry } = choice;
				void this.commands.executeCommand('workbench.action.localHistory.compareWithPrevious', {
					handle: entry.id, uri: entry.workingCopy.resource
				}).catch(error => this.notifications.error(error));
			} else if (choice && 'externalId' in choice) {
				void this.commands.executeCommand('rocketbrain.desktop.compareRecentWorkingTreeChange', choice.externalId)
					.catch(error => this.notifications.error(error));
			} else if (choice?.editor.isDirty() && inScope(choice.resource)) {
				void this.commands.executeCommand('workbench.files.action.compareWithSaved', choice.resource)
					.catch(error => this.notifications.error(error));
			}
		}));
		lifetime.add(picker.onDidHide(() => {
			cancellation.cancel();
			this.disposables.delete(lifetime);
		}));
		lifetime.add(picker);
		this.disposables.add(lifetime);
		picker.show();
		try {
			const external = workspaceOpen
				? this.commands.executeCommand<WorkingTreeChange[]>('rocketbrain.desktop.listRecentWorkingTreeChanges')
					.then(items => items ?? [], () => [])
				: Promise.resolve([]);
			const resources = (await history.getAll(token)).filter(inScope);
			const entries: IWorkingCopyHistoryEntry[] = [];
			for (let index = 0; index < resources.length && !token.isCancellationRequested; index += 12) {
				const batch = await Promise.all(resources.slice(index, index + 12).map(resource => history.getEntries(resource, token)));
				entries.push(...batch.flat());
				entries.sort((left, right) => right.timestamp - left.timestamp);
				entries.length = Math.min(entries.length, 250);
			}
			const workingTree = await external;
			if (!token.isCancellationRequested) {
				picker.items = [...dirty.values(), ...workingTree.map(item => ({
					label: item.label, description: 'Git Working Tree', detail: item.detail, externalId: item.id
				})), ...entries.map(entry => ({
					label: entry.workingCopy.name,
					description: date.format(entry.timestamp),
					detail: entry.workingCopy.resource.path,
					entry
				}))];
				picker.placeholder = picker.items.length ? 'Select a change to compare' : 'No recent changes';
			}
		} catch (error) {
			if (!token.isCancellationRequested) {
				this.notifications.error(error);
			}
		} finally {
			if (!token.isCancellationRequested) {
				picker.busy = false;
			}
		}
	}

	private focusedToolPart(): ToolWindowPart | undefined {
		return toolWindowParts.find(part => this.layout.hasFocus(part));
	}

	private recordToolFocus(): void {
		const part = this.focusedToolPart();
		const id = part && this.views.getVisibleViewContainer(toolWindowLocations[part])?.id;
		if (part && id && desktopCommandAvailable(id)) {
			this.lastTools.set(this.currentMode(), id);
		}
	}

	private async focusLastTool(): Promise<void> {
		const previous = this.lastTools.get(this.currentMode());
		if (previous && this.descriptors.getViewContainerById(previous)) {
			await this.views.openViewContainer(previous, true);
		}
	}

	private stretchTool(direction: StretchDirection): void {
		const part = this.focusedToolPart();
		if (!part || !['left', 'right', 'up', 'down'].includes(direction)) {
			return;
		}
		const increment = 40;
		const sidebar = this.layout.getSideBarPosition();
		const position = part === Parts.PANEL_PART ? this.layout.getPanelPosition() : part === Parts.SIDEBAR_PART
			? sidebar : sidebar === Position.LEFT ? Position.RIGHT : Position.LEFT;
		let width = 0, height = 0;
		if ((direction === 'left' || direction === 'right') && (position === Position.LEFT || position === Position.RIGHT)) {
			width = (direction === 'right') === (position === Position.LEFT) ? increment : -increment;
		} else if ((direction === 'up' || direction === 'down') && (position === Position.TOP || position === Position.BOTTOM)) {
			height = (direction === 'down') === (position === Position.TOP) ? increment : -increment;
		}
		if (width || height) {
			this.layout.resizePart(part, width, height);
		}
	}

	private async showSelectedChange(): Promise<void> {
		if (this.views.getFocusedView()?.id !== 'workbench.scm' || this.context.getContextKeyValue('isWorkspaceTrusted') !== true) {
			return;
		}
		const row = this.lists.lastFocusedList?.getFocus()[0] as ISCMResource | undefined;
		if (!row?.sourceUri || row.resourceGroup?.provider.providerId !== 'git') {
			return;
		}
		const { multiDiffEditorOriginalUri: original, multiDiffEditorModifiedUri: modified } = row;
		if (original && modified) {
			await this.editors.openEditor({ original: { resource: original }, modified: { resource: modified }, options: { pinned: true } });
			return;
		}
		const resource = row.sourceUri.toString();
		const indistinguishable = row.resourceGroup.provider.groups.flatMap(group => group.resources)
			.filter(item => item.sourceUri.toString() === resource);
		if (indistinguishable.length === 1) {
			await this.commands.executeCommand('git.openChange', row.sourceUri);
		}
	}

	private async compareOptions(): Promise<void> {
		const pane = this.editors.activeEditorPane;
		if (!(pane?.getControl() instanceof DiffEditorWidget)) {
			return;
		}
		const choices = [
			{ label: 'Side by Side', id: 'diffEditor.setViewMode.sideBySide' },
			{ label: 'Inline', id: 'diffEditor.setViewMode.inline' },
			{ label: 'Automatic', id: 'diffEditor.setViewMode.automatic' },
			{ label: 'Toggle Ignore Trim Whitespace', id: 'toggle.diff.ignoreTrimWhitespace' },
			{ label: 'Toggle Collapse Unchanged Regions', id: 'diffEditor.toggleCollapseUnchangedRegions' },
			{ label: 'Toggle Moved Code Blocks', id: 'diffEditor.toggleShowMovedCodeBlocks' }
		];
		const choice = await this.quickInput.pick(choices, { placeHolder: 'Diff Settings' });
		if (choice && this.editors.activeEditorPane === pane) {
			await this.commands.executeCommand(choice.id);
		}
	}

	private async acceptRightDiff(): Promise<void> {
		const pane = this.editors.activeEditorPane;
		const diff = pane?.getControl();
		if (!(diff instanceof DiffEditorWidget)) {
			return;
		}
		const original = diff.getOriginalEditor(), modified = diff.getModifiedEditor();
		const originalModel = original.getModel(), modifiedModel = modified.getModel();
		const focused = original.hasTextFocus() ? original : modified;
		const caret = focused.getPosition();
		if (!originalModel || !modifiedModel || originalModel === modifiedModel || original.getOption(EditorOption.readOnly) ||
			originalModel.uri.scheme !== 'file' || !caret || !focused.hasTextFocus() ||
			focused.getSelections()?.length !== 1 || !focused.getSelection()?.isEmpty()) {
			return;
		}
		const originalVersion = originalModel.getVersionId(), modifiedVersion = modifiedModel.getVersionId();
		await diff.waitForDiff();
		if (this.editors.activeEditorPane !== pane || original.getModel() !== originalModel || modified.getModel() !== modifiedModel ||
			originalModel.getVersionId() !== originalVersion || modifiedModel.getVersionId() !== modifiedVersion ||
			!focused.hasTextFocus() || !focused.getPosition()?.equals(caret) || original.getOption(EditorOption.readOnly)) {
			return;
		}
		const computation = diff.getDiffComputationResult();
		const hunk = computation && !computation.quitEarly && computation.changes2.find(change => {
			const lines = focused === original ? change.original : change.modified;
			return lines.isEmpty ? lines.startLineNumber === caret.lineNumber : lines.contains(caret.lineNumber);
		});
		if (!hunk || !hunk.innerChanges?.length) {
			return;
		}
		original.pushUndoStop();
		original.executeEdits('rocketbrain.acceptRightDiff', hunk.innerChanges.map(change => ({
			range: change.originalRange,
			text: modifiedModel.getValueInRange(change.modifiedRange)
		})));
		original.pushUndoStop();
	}

	private toolWindow(label: string, icon: string, id: string, defaultPart: ToolWindowPart, kind: 'view' | 'container' = 'view'): WorkbenchAction {
		const container = kind === 'container';
		const part = () => {
			const descriptor = container ? this.descriptors.getViewContainerById(id) : null;
			const location = container
				? (descriptor && this.descriptors.getViewContainerLocation(descriptor))
				: this.descriptors.getViewLocationById(id);
			switch (location) {
				case ViewContainerLocation.Sidebar: return Parts.SIDEBAR_PART;
				case ViewContainerLocation.AuxiliaryBar: return Parts.AUXILIARYBAR_PART;
				case ViewContainerLocation.Panel: return Parts.PANEL_PART;
				default: return defaultPart;
			}
		};
		const pressed = () => this.layout.isVisible(part()) && (container ? this.views.isViewContainerVisible(id) : this.views.isViewVisible(id));
		const open = async () => {
			if (part() === Parts.PANEL_PART) {
				this.dockPanelAtBottom();
			}
			await (container ? this.views.openViewContainer(id, true) : this.views.openView(id, true));
			this.updateToolButtons();
		};
		return {
			label, icon, pressed, open, compact: true,
			run: async () => {
				if (pressed()) {
					this.layout.setPartHidden(true, part());
					this.updateToolButtons();
				} else {
					await open();
				}
			},
		};
	}

	private updateToolButtons(): void {
		for (const action of this.toolActions) {
			action.button?.setAttribute('aria-pressed', String(action.pressed?.() === true));
		}
	}

	private async launchJava(debug: boolean): Promise<void> {
		this.dockPanelAtBottom();
		if (debug) {
			await this.views.openViewContainer(debugContainer);
		} else {
			await this.views.openView('rocketbrain.java.runTool');
		}
		await this.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run');
	}

	dispose(): void {
		this.disposables.dispose();
	}
}

registerWorkbenchContribution2('rocketbrain.desktop.workbench', RocketbrainWorkbench, WorkbenchPhase.AfterRestored);
// END ROCKETBRAIN WORKBENCH
