import { DisposableStore } from '../../base/common/lifecycle.js';
import { MenuId, MenuRegistry } from '../../platform/actions/common/actions.js';
import { CommandsRegistry, ICommandService } from '../../platform/commands/common/commands.js';
import { IContextKeyService } from '../../platform/contextkey/common/contextkey.js';
import { INotificationService } from '../../platform/notification/common/notification.js';
import { Extensions as QuickAccessExtensions, IQuickAccessRegistry } from '../../platform/quickinput/common/quickAccess.js';
import { IQuickInputService } from '../../platform/quickinput/common/quickInput.js';
import { Registry } from '../../platform/registry/common/platform.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../common/contributions.js';
import { IViewDescriptorService, ViewContainerLocation } from '../common/views.js';
import { IExtensionService } from '../services/extensions/common/extensions.js';
import { IWorkbenchLayoutService, Parts, Position } from '../services/layout/browser/layoutService.js';
import { IViewsService } from '../services/views/common/viewsService.js';

// BEGIN ROCKETBRAIN WORKBENCH
type WorkspaceMode = 'java' | 'database';
type ToolWindowPart = Parts.SIDEBAR_PART | Parts.AUXILIARYBAR_PART | Parts.PANEL_PART;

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
			this.toolWindow('Structure', 'symbol-method', 'outline', Parts.AUXILIARYBAR_PART),
			this.toolWindow('Version Control', 'source-control', sourceControlContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Output', 'output', 'workbench.panel.output', Parts.PANEL_PART),
			this.toolWindow('Run', 'play', 'workbench.panel.repl.view', Parts.PANEL_PART),
			this.toolWindow('Debug', 'debug-alt', debugContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Problems', 'warning', 'workbench.panel.markers.view', Parts.PANEL_PART),
			this.toolWindow('Terminal', 'terminal', 'terminal', Parts.PANEL_PART),
		];
		this.databaseToolActions = [
			this.toolWindow('Database Explorer', 'database', projectContainer, Parts.SIDEBAR_PART, 'container'),
			this.toolWindow('Database Output', 'output', resultsContainer, Parts.PANEL_PART, 'container'),
			this.toolWindow('Files', 'folder', filesContainer, Parts.AUXILIARYBAR_PART, 'container'),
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
			await this.views.openView('workbench.panel.repl.view');
		}
		await this.commands.executeCommand(debug ? 'rocketbrain.java.workbench.debug' : 'rocketbrain.java.workbench.run');
	}

	dispose(): void {
		this.disposables.dispose();
	}
}

registerWorkbenchContribution2('rocketbrain.desktop.workbench', RocketbrainWorkbench, WorkbenchPhase.AfterRestored);
// END ROCKETBRAIN WORKBENCH
